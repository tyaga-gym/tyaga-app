import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, BellOff, CheckCircle2, Copy, ExternalLink, Link2, Send, ShieldCheck, Unlink } from "lucide-react";
import { NutritionV2Sync, type TelegramLinkStatus } from "../services/NutritionV2Sync";
import { NutritionApiV2, type WebToTgLinkResponse } from "../services/NutritionApiV2";
import { generateQrSvgPath } from "../lib/qrSvg";

interface TelegramNutritionCardProps {
  accountId: string;
  /** Sleek inline horizontal bar for the website Nutrition command center (replaces right sidebar box). */
  compactBar?: boolean;
}

/**
 * Telegram Linking & Notification Control (compact horizontal bar or standalone card):
 *   - Shows live @username status, tactile reminders switch, safe unlink/relink, and 1-tap @TyagaFitBot launch
 *   - 3-way linking flow when unlinked: QR SVG + 6-digit anti-phishing code + deep link
 */
export function TelegramNutritionCard({ accountId, compactBar = false }: TelegramNutritionCardProps) {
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
      setMsg("Telegram отвязан. Можно подключить другой аккаунт.");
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
    if (ok) {
      setMsg(!status.notificationsOptIn ? `Напоминания включены (${status.reminderLocalHhmm})` : "Напоминания выключены");
      await refresh();
    }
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
    <section
      className={compactBar ? "nut-tg-bar" : "nut-card nut-tg-card"}
      aria-label="Синхронизация с Telegram-ботом"
    >
      <div className="nut-tg-bar-main">
        <div className="nut-tg-bar-info">
          <span className={`nut-tg-bar-icon${status?.linked ? " is-linked" : ""}`} aria-hidden="true">
            <Send size={15} />
          </span>
          <div className="nut-tg-bar-copy">
            <div className="nut-tg-bar-title-row">
              <strong>Telegram-трекер @TyagaFitBot</strong>
              {status?.linked ? (
                <span className="nut-tg-status">
                  <CheckCircle2 size={13} />
                  {status.username ? `@${status.username}` : "Подключён"}
                </span>
              ) : (
                <span className="nut-tg-status is-off">Не привязан</span>
              )}
            </div>
            <p>
              Фото блюд, голосовые, добавки и ИИ-чат работают в боте и мгновенно синхронизируются с этим экраном.
            </p>
          </div>
        </div>

        <div className="nut-tg-bar-controls">
          {status?.linked ? (
            <>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(status.notificationsOptIn)}
                disabled={busy}
                onClick={() => void handleToggleNotify()}
                className={`nut-tg-switch${status.notificationsOptIn ? " is-on" : ""}`}
              >
                {status.notificationsOptIn ? <Bell size={14} /> : <BellOff size={14} />}
                <span>
                  {status.notificationsOptIn
                    ? `Напоминания · ${status.reminderLocalHhmm}`
                    : "Напоминания выкл."}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUnlink()}
                className="nut-tg-ghost-btn"
              >
                <Unlink size={14} />
                <span>Отвязать</span>
              </button>
              <a
                href="https://t.me/TyagaFitBot"
                target="_blank"
                rel="noreferrer"
                className="button primary nut-btn-sm nut-web-tg-btn"
              >
                Записать еду
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLink()}
              className="button primary nut-btn-sm"
            >
              <Link2 size={14} />
              <span>Подключить Telegram</span>
            </button>
          )}
        </div>
      </div>

      {status?.isShadowAccount && (
        <div className="nut-backup-prompt">
          <p>
            <ShieldCheck size={14} aria-hidden="true" />
            Временный Telegram-профиль. Чтобы объединить с основным аккаунтом «Тяги», войди по почте или добавь резервную почту:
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
              <button
                type="button"
                disabled={busy}
                className="button primary nut-btn-sm"
                onClick={() => void handleAttachBackup()}
              >
                Сохранить
              </button>
            </div>
          )}
        </div>
      )}

      {!status?.linked && linkInfo && (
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
              className="button secondary nut-btn-sm"
            >
              Открыть в Telegram
              <ExternalLink size={12} />
            </a>
          </div>
        </div>
      )}

      {msg && <p className="nut-tg-bar-msg">{msg}</p>}
    </section>
  );
}
