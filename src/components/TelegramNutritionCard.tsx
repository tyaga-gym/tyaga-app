import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCircle2, Copy, ExternalLink, Link2, ShieldCheck, Unlink } from "lucide-react";
import { NutritionV2Sync, type TelegramLinkStatus } from "../services/NutritionV2Sync";
import { NutritionApiV2, type WebToTgLinkResponse } from "../services/NutritionApiV2";
import { generateQrSvgPath } from "../lib/qrSvg";

interface TelegramNutritionCardProps {
  accountId: string;
}

/**
 * Upgraded 3-way Telegram Linking card (Spec §2.1 Path A & Path D):
 *   1. Mobile deep link button ("Открыть в Telegram")
 *   2. Offline CSP-safe QR SVG (desktop -> phone camera)
 *   3. 6-digit single-use short code (anti-phishing confirmed in bot)
 *   + Backup email prompt for Telegram-shadow accounts + safe unlink guard
 */
export function TelegramNutritionCard({ accountId }: TelegramNutritionCardProps) {
  const syncV2 = useMemo(() => new NutritionV2Sync(accountId), [accountId]);
  const [status, setStatus] = useState<(TelegramLinkStatus & { isShadowAccount?: boolean }) | null>(null);
  const [linkInfo, setLinkInfo] = useState<WebToTgLinkResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [backupEmail, setBackupEmail] = useState("");
  const [backupPassword, setBackupPassword] = useState("");
  const [showBackupForm, setShowBackupForm] = useState(false);

  const refresh = useCallback(async () => {
    const next = await syncV2.getTelegramStatus();
    if (next) setStatus(next as TelegramLinkStatus & { isShadowAccount?: boolean });
  }, [syncV2]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const qr = useMemo(
    () => (linkInfo ? generateQrSvgPath(linkInfo.deepLink) : null),
    [linkInfo],
  );

  const handleLink = async () => {
    setBusy(true);
    setMsg("");
    try {
      const created = await NutritionApiV2.createWebToTgLink();
      setLinkInfo(created);
    } catch {
      const fallback = await syncV2.createTelegramLink();
      if (fallback) {
        setLinkInfo({ ...fallback, token: "", shortCode: "" });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async () => {
    setBusy(true);
    setMsg("");
    try {
      await NutritionApiV2.unlinkTelegram(Boolean(status?.isShadowAccount));
      setLinkInfo(null);
      setMsg("Telegram отвязан. Теперь можно подключить другой аккаунт.");
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Не удалось отвязать Telegram.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleNotify = async () => {
    if (!status) return;
    setBusy(true);
    const ok = await syncV2.setTelegramNotifications(!status.notificationsOptIn, status.reminderLocalHhmm);
    setBusy(false);
    if (ok) await refresh();
  };

  const handleAttachBackup = async () => {
    setBusy(true);
    setMsg("");
    try {
      const res = await NutritionApiV2.attachBackupCredentials(backupEmail, backupPassword);
      setMsg(`Резервная почта подключена. Код восстановления: ${res.recoveryCode}`);
      setShowBackupForm(false);
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Не удалось привязать почту");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="nut-card nut-tg-card">
      <div className="nut-card-head">
        <div className="nut-tg-title">
          <Link2 size={16} />
          <span>Telegram-бот питания</span>
        </div>
        {status?.linked && (
          <span className="nut-tg-status">
            <CheckCircle2 size={14} />
            {status.username ? `@${status.username}` : "Подключён"}
          </span>
        )}
      </div>

      <p className="nut-tg-copy">
        Пиши еду текстом, кидай голосовые, фото блюд или этикеток — записи мгновенно появляются на сайте.
      </p>

      {status?.isShadowAccount && (
        <div className="nut-backup-prompt">
          <p>
            <ShieldCheck size={14} aria-hidden="true" />
            Ты вошёл во временный Telegram-профиль. Если у тебя уже есть аккаунт «Тяги», выйди в профиле и войди по своей почте — либо привяжи почту к этому дневнику:
          </p>
          {!showBackupForm ? (
            <button type="button" className="nut-chip" onClick={() => setShowBackupForm(true)}>
              Добавить почту и пароль
            </button>
          ) : (
            <div className="nut-backup-form">
              <input
                type="email"
                className="nut-input"
                placeholder="you@example.com"
                value={backupEmail}
                onChange={(e) => setBackupEmail(e.target.value)}
              />
              <input
                type="password"
                className="nut-input"
                placeholder="Пароль (от 10 символов)"
                value={backupPassword}
                onChange={(e) => setBackupPassword(e.target.value)}
              />
              <button type="button" disabled={busy} className="nut-btn-primary nut-btn-sm" onClick={() => void handleAttachBackup()}>
                Сохранить
              </button>
            </div>
          )}
        </div>
      )}

      {status?.linked ? (
        <div className="nut-tg-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleNotify()}
            className="nut-btn-secondary"
          >
            <Bell size={14} />
            {status.notificationsOptIn ? `Напоминание ${status.reminderLocalHhmm}` : "Напоминания выкл."}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleUnlink()}
            className="nut-btn-secondary"
          >
            <Unlink size={14} />
            Отвязать
          </button>
        </div>
      ) : (
        <div className="nut-tg-link-flow">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLink()}
            className="nut-btn-primary"
          >
            <Link2 size={14} />
            Подключить Telegram
          </button>

          {linkInfo && (
            <div className="nut-tg-3way">
              {qr && (
                <svg
                  viewBox={`0 0 ${qr.size} ${qr.size}`}
                  className="nut-qr-svg"
                  role="img"
                  aria-label="QR-код для подключения Telegram"
                >
                  <rect width={qr.size} height={qr.size} fill="#ffffff" />
                  <path d={qr.path} fill="#191815" />
                </svg>
              )}
              <div className="nut-tg-3way-meta">
                {linkInfo.shortCode && (
                  <div className="nut-short-code-box">
                    <span>Код для бота (5 мин)</span>
                    <button
                      type="button"
                      className="nut-short-code-btn"
                      onClick={() => {
                        void navigator.clipboard?.writeText(linkInfo.shortCode);
                        setMsg("Код скопирован");
                      }}
                    >
                      <strong>
                        {linkInfo.shortCode.slice(0, 3)} {linkInfo.shortCode.slice(3)}
                      </strong>
                      <Copy size={13} />
                    </button>
                  </div>
                )}
                <a
                  href={linkInfo.deepLink}
                  target="_blank"
                  rel="noreferrer"
                  className="nut-btn-secondary nut-btn-sm"
                >
                  Открыть в Telegram
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {msg && <p className="nut-ma-muted">{msg}</p>}
    </article>
  );
}
