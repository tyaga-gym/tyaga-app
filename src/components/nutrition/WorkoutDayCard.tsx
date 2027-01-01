import { CalendarOff, Dumbbell, Flame, RotateCcw } from "lucide-react";
import type { DupDayType } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import { DAY_TYPE_META } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import type { TodayWorkoutContext } from "../../services/MiniAppClient";

interface WorkoutDayCardProps {
  workout: TodayWorkoutContext;
  busy?: boolean;
  onCancelWorkout: () => void;
  onRestoreWorkout: () => void;
  onPickTrainingDay: (dayType: DupDayType) => void;
}

const TRAINING_PICKS: readonly DupDayType[] = ["legs", "pull", "push"];

/**
 * Automatic Workout-to-Nutrition Bridge card (shared on Website & Telegram Mini App):
 *   - Displays today's detected Tyaga workout (or rest day)
 *   - Shows exact kcal boost/reduction relative to rest day + actionable protein/carb tip
 *   - 1-tap "Отменить тренировку на сегодня" -> drops calories immediately to Rest day (−18%)
 *   - 1-tap "Вернуть тренировку" or "Пойду в зал сегодня"
 */
export function WorkoutDayCard({
  workout,
  busy = false,
  onCancelWorkout,
  onRestoreWorkout,
  onPickTrainingDay,
}: WorkoutDayCardProps) {
  const isTrainingActive = workout.activeDayType !== "rest";
  const isCancelled = workout.status === "cancelled";
  const meta = DAY_TYPE_META[workout.activeDayType];
  const autoMeta = DAY_TYPE_META[workout.autoDayType];

  const badgeText =
    workout.status === "completed"
      ? "Тренировка записана"
      : workout.status === "planned"
        ? "По плану на сегодня"
        : workout.status === "cancelled"
          ? "Тренировка отменена"
          : workout.status === "manual_training"
            ? "Внеплановая тренировка"
            : "День отдыха";

  const titleText = isCancelled
    ? workout.name
      ? `Отменена: «${workout.name}»`
      : `Отменён ${autoMeta.labelRu.toLowerCase()}`
    : isTrainingActive
      ? workout.name
        ? `${meta.labelRu} · «${workout.name}»`
        : meta.labelRu
      : "Сегодня без тренировки";

  const deltaDiff = Math.max(0, workout.trainingKcalIfActive - workout.restKcalIfCancelled);

  return (
    <article
      className={`nut-wk-card${isTrainingActive ? " is-training" : isCancelled ? " is-cancelled" : " is-rest"}`}
      aria-label="Тренировка и план питания на сегодня"
    >
      <div className="nut-wk-top">
        <span className="nut-wk-badge">
          {isTrainingActive ? <Flame size={13} aria-hidden="true" /> : <Dumbbell size={13} aria-hidden="true" />}
          {badgeText}
        </span>
        {isTrainingActive && workout.kcalDeltaFromRest > 0 ? (
          <span className="nut-wk-delta is-plus">+{workout.kcalDeltaFromRest} ккал к отдыху</span>
        ) : isCancelled && deltaDiff > 0 ? (
          <span className="nut-wk-delta is-minus">−{deltaDiff} ккал · режим отдыха</span>
        ) : (
          <span className="nut-wk-delta">Отдых −18% угл.</span>
        )}
      </div>

      <h3 className="nut-wk-title">{titleText}</h3>
      <p className="nut-wk-tip">{workout.coachingTipRu}</p>

      <div className="nut-wk-actions">
        {isTrainingActive && workout.status !== "completed" && (
          <button
            type="button"
            disabled={busy}
            className="nut-wk-btn is-cancel"
            onClick={onCancelWorkout}
          >
            <CalendarOff size={14} aria-hidden="true" />
            <span>
              Отменить тренировку на сегодня
              {deltaDiff > 0 ? ` (−${deltaDiff} ккал)` : ""}
            </span>
          </button>
        )}

        {isCancelled && (
          <button
            type="button"
            disabled={busy}
            className="nut-wk-btn is-restore"
            onClick={onRestoreWorkout}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>
              Вернуть тренировку
              {deltaDiff > 0 ? ` (+${deltaDiff} ккал)` : ""}
            </span>
          </button>
        )}

        {workout.status === "rest" && (
          <div className="nut-wk-rest-pick">
            <span className="nut-wk-pick-label">Пойдёшь в зал сегодня?</span>
            <div className="nut-chip-row">
              {TRAINING_PICKS.map((dt) => (
                <button
                  key={dt}
                  type="button"
                  disabled={busy}
                  className="nut-chip"
                  onClick={() => onPickTrainingDay(dt)}
                >
                  {DAY_TYPE_META[dt].shortRu}
                  {DAY_TYPE_META[dt].modifierPct > 0 ? ` +${DAY_TYPE_META[dt].modifierPct}%` : ""}
                </button>
              ))}
            </div>
          </div>
        )}

        {workout.overridden && !isCancelled && (
          <button
            type="button"
            disabled={busy}
            className="nut-chip"
            onClick={onRestoreWorkout}
          >
            <RotateCcw size={13} aria-hidden="true" />
            Авто-режим
          </button>
        )}
      </div>
    </article>
  );
}
