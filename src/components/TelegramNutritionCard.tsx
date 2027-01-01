import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCircle2, ExternalLink, Link2, Unlink } from "lucide-react";
import { NutritionV2Sync, type TelegramLinkStatus } from "../services/NutritionV2Sync";

interface TelegramNutritionCardProps {
  accountId: string;
}

export function TelegramNutritionCard({ accountId }: TelegramNutritionCardProps) {
  const syncV2 = useMemo(() => new NutritionV2Sync(accountId), [accountId]);
  const [status, setStatus] = useState<TelegramLinkStatus | null>(null);
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const next = await syncV2.getTelegramStatus();
    if (next) setStatus(next);
  }, [syncV2]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleLink = async () => {
    setBusy(true);
    const created = await syncV2.createTelegramLink();
    setBusy(false);
    if (created) {
      setDeepLink(created.deepLink);
    }
  };

  const handleUnlink = async () => {
    setBusy(true);
    const ok = await syncV2.unlinkTelegram();
    setBusy(false);
    if (ok) {
      setDeepLink(null);
      await refresh();
    }
  };

  const handleToggleNotify = async () => {
    if (!status) return;
    setBusy(true);
    const ok = await syncV2.setTelegramNotifications(!status.notificationsOptIn, status.reminderLocalHhmm);
    setBusy(false);
    if (ok) await refresh();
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
        Пиши еду текстом, кидай голосовые, фото блюд или этикеток — записи синхронизируются с дневником без перезаписи.
      </p>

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
        <div className="nut-tg-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLink()}
            className="nut-btn-primary"
          >
            <Link2 size={14} />
            Подключить Telegram
          </button>
          {deepLink && (
            <a
              href={deepLink}
              target="_blank"
              rel="noreferrer"
              className="nut-btn-secondary"
            >
              Открыть бота
              <ExternalLink size={12} />
            </a>
          )}
        </div>
      )}
    </article>
  );
}
