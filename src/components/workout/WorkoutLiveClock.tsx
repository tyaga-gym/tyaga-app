import { memo } from "react";
import { Clock, Pause, Play } from "lucide-react";
import type { Draft } from "@tyaga-app/core/lib/draft";
import { useWorkoutClock } from "../../hooks/useWorkoutClock";

export const WorkoutAutoDuration = memo(function WorkoutAutoDuration({
  draft,
  manualClock,
  retro,
  estimatedMinutes,
}: {
  draft: Draft;
  manualClock: boolean;
  retro: boolean;
  estimatedMinutes: number;
}) {
  const { autoMin, formatted } = useWorkoutClock(draft, manualClock || retro);
  const isHistoricalEdit = draft.editing;
  const displayMin = isHistoricalEdit
    ? draft.workout.duration
    : retro || manualClock
      ? estimatedMinutes
      : autoMin;
  const detail = isHistoricalEdit
    ? "Из сохранённой записи"
    : retro || manualClock
      ? "Расчёт по подходам"
      : draft.clock.runningSince === null
        ? `На паузе · ${formatted}`
        : `Идёт таймер · ${formatted}`;

  return (
    <div className="workout-auto-duration" role="status" aria-live="off">
      <div className="workout-auto-duration-head">
        <span className="workout-auto-duration-label">
          <Clock size={14} aria-hidden="true" />
          Длительность
        </span>
        <span className="workout-auto-pill">Авто</span>
      </div>
      <div className="workout-auto-duration-val">
        <strong>{displayMin}</strong>
        <span>мин</span>
        <small>{detail}</small>
      </div>
    </div>
  );
});

/** Изолированный живой таймер тренировки в шапке — тикает сам, не перерисовывая список упражнений. */
export const WorkoutLiveClock = memo(function WorkoutLiveClock({
  draft,
  manualClock,
  saving,
  onTogglePause,
}: {
  draft: Draft;
  manualClock: boolean;
  saving: boolean;
  onTogglePause: () => void;
}) {
  const { running, formatted } = useWorkoutClock(draft, manualClock);
  const labelText = manualClock
    ? "Длительность"
    : draft.clock.runningSince === null
      ? "Счётчик · пауза"
      : "Счётчик";

  const content = (
    <>
      <b>
        <span
          aria-hidden="true"
          className={`live-rec-dot ${running ? "recording" : "paused"}`}
        />
        {formatted}
        {!draft.editing && !manualClock ? (
          <span className="clock-action-icon" aria-hidden="true">
            {running ? <Pause size={12} /> : <Play size={12} />}
          </span>
        ) : null}
      </b>
      <span className="hud-label">{labelText}</span>
    </>
  );

  if (draft.editing || manualClock) {
    return <span className="live-clock-badge">{content}</span>;
  }

  return (
    <button
      type="button"
      className="live-clock-badge is-interactive"
      disabled={saving}
      aria-label={
        running
          ? "Пауза таймера тренировки"
          : "Возобновить таймер тренировки"
      }
      title={running ? "Нажми, чтобы поставить на паузу" : "Нажми, чтобы продолжить таймер"}
      onClick={onTogglePause}
    >
      {content}
    </button>
  );
});
