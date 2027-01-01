import { useEffect, useRef, useState } from "react";
import { Barcode, Camera, MessageCircle, Search, X } from "lucide-react";
import { parseGs1DataMatrixToEan13 } from "@tyaga-app/core/domain/PhotoAnalysisEngine";

interface BarcodeScannerSheetProps {
  inTelegramMiniApp?: boolean;
  onDetected: (ean13: string, isChestnyZnak: boolean) => void;
  onFallbackChatCamera?: () => void;
  onClose: () => void;
}

/**
 * 3-level resilient barcode scanner (Spec §1.3):
 *   Level 1: Live getUserMedia + native BarcodeDetector (EAN-13/8/UPC + GS1 DataMatrix «Честный ЗНАК»)
 *   Level 2: Telegram native chat camera fallback (for Android WebView restrictions)
 *   Level 3: Manual EAN / GS1 string input
 */
export function BarcodeScannerSheet({
  inTelegramMiniApp = false,
  onDetected,
  onFallbackChatCamera,
  onClose,
}: BarcodeScannerSheetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState<"starting" | "active" | "unsupported">("starting");
  const [manualCode, setManualCode] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    let timerId: number | null = null;

    const start = async () => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia ||
        !("BarcodeDetector" in window)
      ) {
        setCameraState("unsupported");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState("active");

        const BD = (window as unknown as {
          BarcodeDetector: new (opts: { formats: string[] }) => {
            detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
          };
        }).BarcodeDetector;
        const detector = new BD({ formats: ["ean_13", "ean_8", "upc_a", "data_matrix"] });

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const found = await detector.detect(videoRef.current);
            for (const item of found) {
              const parsed = parseGs1DataMatrixToEan13(item.rawValue);
              if (parsed.valid) {
                stream.getTracks().forEach((t) => t.stop());
                onDetected(parsed.ean13, parsed.isChestnyZnak);
                return;
              }
            }
          } catch {
            // keep scanning
          }
          timerId = window.setTimeout(() => void tick(), 200);
        };
        timerId = window.setTimeout(() => void tick(), 250);
      } catch {
        if (!cancelled) setCameraState("unsupported");
      }
    };

    void start();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  const handleManualSubmit = () => {
    const parsed = parseGs1DataMatrixToEan13(manualCode);
    if (!parsed.valid) {
      setErrorMsg("Неверная контрольная цифра штрихкода или кода «Честный ЗНАК».");
      return;
    }
    setErrorMsg("");
    onDetected(parsed.ean13, parsed.isChestnyZnak);
  };

  return (
    <div className="nut-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Сканер штрихкода">
      <div className="nut-sheet">
        <div className="nut-sheet-head">
          <h3>Штрихкод и Честный ЗНАК</h3>
          <button type="button" className="nut-icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>

        {cameraState === "active" && (
          <div className="nut-scanner-box">
            <video ref={videoRef} playsInline muted className="nut-scanner-video" />
            <div className="nut-scanner-reticle" aria-hidden="true" />
          </div>
        )}

        {cameraState === "unsupported" && (
          <div className="nut-photo-empty">
            <Barcode size={26} aria-hidden="true" />
            <p>
              Живое сканирование в этом браузере недоступно — введите цифры под штрихами
              {inTelegramMiniApp ? " или снимите упаковку через камеру чата." : "."}
            </p>
            {inTelegramMiniApp && onFallbackChatCamera && (
              <button type="button" className="nut-btn-primary" onClick={onFallbackChatCamera}>
                <MessageCircle size={16} />
                Снять через камеру чата
              </button>
            )}
          </div>
        )}

        {cameraState === "starting" && (
          <div className="nut-photo-empty">
            <Camera size={24} aria-hidden="true" />
            <p>Запускаю камеру…</p>
          </div>
        )}

        <div className="nut-scanner-manual">
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="EAN-13 (460...) или код DataMatrix"
            className="nut-input"
            inputMode="text"
          />
          <button type="button" className="nut-btn-secondary" onClick={handleManualSubmit}>
            <Search size={15} />
            Найти
          </button>
        </div>
        {errorMsg && <p className="nut-photo-reshoot-msg">{errorMsg}</p>}
      </div>
    </div>
  );
}
