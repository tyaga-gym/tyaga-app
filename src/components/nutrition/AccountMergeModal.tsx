import { useState } from "react";
import { ArrowRightLeft, Check, ShieldCheck, X } from "lucide-react";
import type { MergePreviewResponse } from "../../services/NutritionApiV2";
import { NutritionApiV2 } from "../../services/NutritionApiV2";

interface AccountMergeModalProps {
  preview: MergePreviewResponse;
  onMerged: (mergedEntries: number) => void;
  onRefreshPreview: () => void;
  onClose: () => void;
}

/**
 * 2-column account merge preview & atomic commit dialog (Spec §2.1 Path C).
 * Guarantees 30-day archive backup of replaced duplicates + 409 snapshot drift recovery.
 */
export function AccountMergeModal({
  preview,
  onMerged,
  onRefreshPreview,
  onClose,
}: AccountMergeModalProps) {
  const [keepGoalFrom, setKeepGoalFrom] = useState<"web" | "telegram">("web");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleCommit = async () => {
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await NutritionApiV2.commitMerge({
        sourceUserId: preview.sourceUserId,
        snapshotHash: preview.snapshotHash,
        keepGoalFrom,
      });
      onMerged(res.mergedEntries);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Не удалось объединить аккаунты";
      setErrorMsg(msg);
      if (/изменились|409/i.test(msg)) {
        onRefreshPreview();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="nut-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Слияние аккаунтов">
      <div className="nut-sheet">
        <div className="nut-sheet-head">
          <h3>
            <ArrowRightLeft size={16} aria-hidden="true" /> Объединение истории
          </h3>
          <button type="button" className="nut-icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>

        <div className="nut-merge-grid">
          <div className={`nut-merge-col${keepGoalFrom === "web" ? " is-selected" : ""}`}>
            <h4>Сайт ({preview.web.emailMasked})</h4>
            <ul>
              <li>Тренировок: {preview.web.workoutsCount}</li>
              <li>Дней питания: {preview.web.foodDaysCount}</li>
              <li>Записей еды: {preview.web.foodEntriesCount}</li>
              <li>Взвешиваний: {preview.web.weighInsCount}</li>
              <li>Рецептов: {preview.web.recipesCount}</li>
            </ul>
            <button type="button" className="nut-chip" onClick={() => setKeepGoalFrom("web")}>
              Оставить цель сайта
            </button>
          </div>
          <div className={`nut-merge-col${keepGoalFrom === "telegram" ? " is-selected" : ""}`}>
            <h4>История из Telegram</h4>
            <ul>
              <li>Дней питания: {preview.telegram.foodDaysCount}</li>
              <li>Записей еды: {preview.telegram.foodEntriesCount}</li>
              <li>Взвешиваний: {preview.telegram.weighInsCount}</li>
              <li>Рецептов: {preview.telegram.recipesCount}</li>
            </ul>
            <button type="button" className="nut-chip" onClick={() => setKeepGoalFrom("telegram")}>
              Оставить цель Telegram
            </button>
          </div>
        </div>

        <p className="nut-merge-note">
          <ShieldCheck size={14} aria-hidden="true" />
          <span>
            {preview.hasConflict
              ? `Пересекающихся дат: ${preview.overlappingDates.length}. Дубликаты не удаляются — они сохраняются в архиве 30 дней.`
              : "Конфликтов по датам нет. Заменённые копии хранятся в архиве 30 дней."}
          </span>
        </p>

        {errorMsg && <p className="nut-photo-reshoot-msg">{errorMsg}</p>}

        <div className="nut-sheet-actions">
          <button type="button" disabled={busy} className="nut-btn-primary" onClick={() => void handleCommit()}>
            <Check size={16} />
            Объединить без потерь
          </button>
          <button type="button" disabled={busy} className="nut-btn-secondary" onClick={onClose}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}
