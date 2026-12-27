import { memo, useEffect, useRef, useState } from "react";
import { m } from "motion/react";
import { ChevronDown, Clock, Pause, Play, X } from "lucide-react";
import type { DraftRestRecommendation } from "@tyaga-app/core/lib/draft";
import { audioHaptics } from "../../lib/audioHaptics";
import { WorkoutRestTimer } from "@tyaga-app/core/domain/WorkoutRestTimer";
import { restChronographState } from "../../features/workout/gymTelemetry";
import { formatWorkoutClock } from "./formatWorkoutClock";

/**
 * Изолированный таймер отдыха внизу экрана:
 * - Во время обратного отсчёта рендерит компактный Obsidian dock (`aria-label="Таймер отдыха"`).
 * - После 00:00 бесшовно переходит в тихий счётчик овертайма (`+01:24`, фазы mild / long / idle_detected),
 *   чтобы атлет сразу видел реальную паузу и не терял время на болталку.
 */
export const WorkoutRestBar = memo(function WorkoutRestBar({
  restUntil,
  pausedRest,
  restStartedAt,
  restPlannedSec,
  restSeconds,
  recommendation,
  sourceSetId,
  restLabel,
  nextUpLabel,
  isNewExercise = false,
  soundEnabled,
  reducedMotion,
  onShift,
  onTogglePause,
  onSkip,
  onAnnounce,
}: {
  restUntil: number | null;
  pausedRest: number | null;
  restStartedAt?: number | null;
  restPlannedSec?: number | null;
  restSeconds: number;
  recommendation?: DraftRestRecommendation;
  sourceSetId?: string;
  restLabel?: string | null;
  nextUpLabel?: string | null;
  isNewExercise?: boolean;
  soundEnabled: boolean;
  reducedMotion: boolean | null;
  onShift: (seconds: number) => void;
  onTogglePause: () => void;
  onSkip: () => void;
  onAnnounce: (text: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const announcedTimer = useRef<number | null>(null);
  const lastTickSecond = useRef<number | null>(null);
  const paused = pausedRest !== null;

  useEffect(() => {
    announcedTimer.current = null;
    lastTickSecond.current = null;
    if (paused || restUntil === null) return;
    const deadline = restUntil;
    let timer: number | undefined;
    function sync() {
      const time = Date.now();
      setNow(time);
      // Draw only at changes to the displayed second. Keep an expired
      // deadline in the draft for the notification's +30 action.
      const left = deadline - time;
      if (left > 0) timer = window.setTimeout(sync, left % 1000 || 1000);
      else if (left > -3601_000) timer = window.setTimeout(sync, 1000 + (left % 1000));
    }
    function onVis() {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      // Do not play a second alarm on return from a native notification,
      // or chime when opening a previously finished rest from history.
      if (deadline <= Date.now()) announcedTimer.current = deadline;
      sync();
    }
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [paused, restUntil]);

  const timerSlice = {
    restUntil,
    pausedRest,
    restStartedAt,
    restPlannedSec: restPlannedSec ?? restSeconds,
  };
  const remaining = WorkoutRestTimer.remaining(timerSlice, now);
  const overtimeSec = WorkoutRestTimer.overtime(timerSlice, now);
  const phase = WorkoutRestTimer.phase(timerSlice, now, isNewExercise);

  useEffect(() => {
    const visible = document.visibilityState === "visible";
    if (!paused && restUntil !== null && remaining === 0 && announcedTimer.current !== restUntil) {
      announcedTimer.current = restUntil;
      onAnnounce("Отдых завершён");
      if (visible) audioHaptics.playTimerAlert();
    } else if (remaining > 0) {
      onAnnounce("");
      if (!paused && remaining <= 3 && visible && soundEnabled && lastTickSecond.current !== remaining) {
        lastTickSecond.current = remaining;
        audioHaptics.playCountdownTick();
      }
    }
  }, [restUntil, paused, remaining, soundEnabled, onAnnounce]);

  // После 00:00 — бесшовный тихий счётчик овертайма без 1-секундного пропадания
  if (remaining <= 0) {
    if (paused || restUntil === null || overtimeSec > 3600) {
      return null;
    }
    const elapsedTotal = WorkoutRestTimer.elapsedSinceStart(timerSlice, now);
    const phaseLabel =
      phase === "idle_detected"
        ? "Похоже на паузу · лишнее уйдёт в простои"
        : phase === "overtime_long"
          ? "Долгая пауза сверх плана"
          : "Сверх плана отдыха";
    return (
      <div
        className={`rest-overtime-pill phase-${phase}`}
        role="status"
        aria-live="off"
        aria-label="Сверх плана отдыха"
      >
        <Clock size={14} aria-hidden="true" />
        <div className="rest-overtime-copy">
          <span>{phaseLabel}</span>
          <b>
            +{formatWorkoutClock(overtimeSec)}
            {elapsedTotal > overtimeSec ? <small> · всего {formatWorkoutClock(elapsedTotal)}</small> : null}
          </b>
        </div>
        <button
          type="button"
          className="rest-overtime-dismiss"
          aria-label="Скрыть счётчик овертайма"
          onClick={onSkip}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    );
  }

  const chrono = restChronographState(remaining, restSeconds, paused);
  const ringRadius = 15;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - chrono.ratio);

  return (
    <m.section
      className="rest-bar"
      aria-label="Таймер отдыха"
      data-paused={paused}
      data-urgency={chrono.urgency}
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.16, ease: "easeOut" }}
    >
      <div className="rest-progress">
        <span
          style={{
            transform: `scaleX(${chrono.ratio})`,
          }}
        />
      </div>
      {recommendation?.reason && (
        <details key={sourceSetId} className="rest-advice">
          <summary>
            <span>{recommendation.label}</span>
            <span>Почему?<ChevronDown size={16} aria-hidden="true" /></span>
          </summary>
          <p>{recommendation.reason}</p>
        </details>
      )}
      <div className="rest-body">
        <div className="rest-dial-wrap">
          <svg className="rest-dial" viewBox="0 0 38 38" width="38" height="38" aria-hidden="true">
            <circle className="rest-dial-track" cx="19" cy="19" r={ringRadius} />
            <circle
              className="rest-dial-fill"
              cx="19"
              cy="19"
              r={ringRadius}
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
            />
          </svg>
          <div className="rest-copy">
            {(paused || !recommendation?.reason) && (
              <span className="rest-status">{paused ? "Отдых на паузе" : recommendation?.label || restLabel || "Отдых"}</span>
            )}
            <span className="rest-digits active" aria-live="off">
              {formatWorkoutClock(remaining)}
            </span>
            {nextUpLabel ? <small className="rest-next-hint">{nextUpLabel}</small> : null}
          </div>
        </div>
        <button type="button" aria-label="Минус 15 секунд" onClick={() => onShift(-15)}>
          −15
        </button>
        <button
          type="button"
          className="timer-plus"
          aria-label="Плюс 30 секунд"
          onClick={() => onShift(30)}
        >
          +30
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={
            paused
              ? "Продолжить таймер"
              : "Приостановить таймер"
          }
          onClick={onTogglePause}
        >
          {paused ? <Play size={20} /> : <Pause size={20} />}
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Пропустить отдых"
          onClick={onSkip}
        >
          <X size={20} />
        </button>
      </div>
    </m.section>
  );
});
