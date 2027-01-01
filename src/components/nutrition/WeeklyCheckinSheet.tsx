import { Check, Scale, Sparkles, X } from "lucide-react";

export interface WeeklyCheckinSheetProps {
  trendWeightKg: number;
  ratePctPerWeek: number;
  targetRatePctPerWeek: number;
  creatineWaterKg?: number;
  tdeeKcal: number;
  tdeeSdKcal: number;
  accurateDays14d: number;
  currentTargetKcal: number;
  proposedTargetKcal: number;
  tdeeStatusLabel: string;
  dietBreakRecommended: boolean;
  neatPlateauDetected: boolean;
  redsFloorHit: boolean;
  onAccept: () => void;
  onKeep: () => void;
  onAdjustGoal: () => void;
  onClose: () => void;
}

/**
 * 4-block flagship Weekly Check-in sheet (Spec §3.1):
 *   1. Weight trend + creatine water mask
 *   2. Real TDEE ± σ + 14-day diary trust status
 *   3. Proposal + honest diet break / NEAT plateau / RED-S guardrail
 *   4. Three equal explicit actions (never silent mutation!)
 */
export function WeeklyCheckinSheet({
  trendWeightKg,
  ratePctPerWeek,
  targetRatePctPerWeek,
  creatineWaterKg = 0,
  tdeeKcal,
  tdeeSdKcal,
  accurateDays14d,
  currentTargetKcal,
  proposedTargetKcal,
  tdeeStatusLabel,
  dietBreakRecommended,
  neatPlateauDetected,
  redsFloorHit,
  onAccept,
  onKeep,
  onAdjustGoal,
  onClose,
}: WeeklyCheckinSheetProps) {
  const delta = Math.round(proposedTargetKcal - currentTargetKcal);
  return (
    <div className="nut-sheet-backdrop" role="dialog" aria-modal="true" aria-label="Недельный чек-ин">
      <div className="nut-sheet">
        <div className="nut-sheet-head">
          <h3>Недельный чек-ин</h3>
          <button type="button" className="nut-icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>

        <div className="nut-ck-sections">
          <section className="nut-ck-block">
            <h4>
              <Scale size={14} aria-hidden="true" /> 1. Тренд веса и водные маски
            </h4>
            <p>
              Метаболический тренд: <strong>{trendWeightKg.toFixed(1)} кг</strong> ({ratePctPerWeek >= 0 ? "+" : ""}
              {ratePctPerWeek.toFixed(2)}%/нед при цели {targetRatePctPerWeek >= 0 ? "+" : ""}
              {targetRatePctPerWeek.toFixed(2)}%/нед).
              {creatineWaterKg > 0.15
                ? ` Задержка воды ~+${creatineWaterKg.toFixed(1)} кг от креатина отделена от тренда.`
                : ""}
            </p>
          </section>

          <section className="nut-ck-block">
            <h4>
              <Sparkles size={14} aria-hidden="true" /> 2. Реальный расход (TDEE) и доверие данным
            </h4>
            <p>
              Оценка расхода: <strong>{Math.round(tdeeKcal)} ± {Math.round(tdeeSdKcal)} ккал/сут</strong> ({tdeeStatusLabel}).
              Учтено точных дней за 14 суток: <strong>{accurateDays14d}/14</strong>.
            </p>
          </section>

          <section className="nut-ck-block">
            <h4>3. Предложение на неделю</h4>
            <p className="nut-ck-diff">
              {Math.round(currentTargetKcal)} ккал → <strong>{Math.round(proposedTargetKcal)} ккал</strong>{" "}
              ({delta >= 0 ? `+${delta}` : delta})
            </p>
            {dietBreakRecommended && (
              <p className="nut-ck-note">
                Предлагаем неделю на уровне поддержания ({Math.round(tdeeKcal)} ккал): это не «разгон» обмена,
                а проверенный способ сохранить приверженность, белок и качество тренировок.
              </p>
            )}
            {neatPlateauDetected && (
              <p className="nut-ck-note">
                Расход вырос выше стартового, а темп набора замедлился — уместна плавная прибавка калорий.
              </p>
            )}
            {redsFloorHit && (
              <p className="nut-ck-note">
                Сработал защитный пол энергии: цель не снижается ниже безопасного ориентира доступности энергии.
              </p>
            )}
          </section>

          <div className="nut-ck-actions">
            <button type="button" className="nut-btn-primary" onClick={onAccept}>
              <Check size={15} />
              Принять обновление ({Math.round(proposedTargetKcal)} ккал)
            </button>
            <button type="button" className="nut-btn-secondary" onClick={onKeep}>
              Оставить текущие цели ({Math.round(currentTargetKcal)} ккал)
            </button>
            <button type="button" className="nut-btn-ghost" onClick={onAdjustGoal}>
              Изменить темп или цель
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
