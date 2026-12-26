import { useState, type RefObject } from "react";
import { AnimatePresence, m } from "motion/react";
import { Bell, Clock, RotateCcw, Trash2, X } from "lucide-react";
import { WorkoutRestTimer } from "@tyaga-app/core/domain/WorkoutRestTimer";
import { WorkoutUndo } from "@tyaga-app/core/domain/WorkoutUndo";
import type { Draft } from "@tyaga-app/core/lib/draft";
import type { RestTimerState } from "../../services/RestTimerService";
import { WorkoutRestBar } from "./WorkoutRestBar";

export type IdleGapToastNotice = {
  setId: string;
  totalGapMin: number;
  idleMin: number;
};

type Props = {
  dockRef: RefObject<HTMLDivElement | null>;
  draft: Draft;
  removalKey: string;
  restSeconds: number;
  restLabel?: string | null;
  nextUpLabel?: string | null;
  isNewExercise?: boolean;
  soundEnabled: boolean;
  reducedMotion: boolean | null;
  toastPaused: boolean;
  setToastPaused: (paused: boolean) => void;
  idleToast?: IdleGapToastNotice | null;
  onOverrideIdleAsRest?: (setId: string) => void;
  onDismissIdleToast?: () => void;
  notificationState?: RestTimerState | null;
  onEnableNotifications?: () => void;
  onUpdate: (draft: Draft) => void;
  onUndoError: (msg: string) => void;
  onAnnounce: (text: string) => void;
};

/** Одна нижняя стопка: «Отменить удаление» и таймер отдыха идут друг под другом в одном липком блоке. */
export function WorkoutUndoDock({
  dockRef,
  draft,
  removalKey,
  restSeconds,
  restLabel,
  nextUpLabel,
  isNewExercise,
  soundEnabled,
  reducedMotion,
  toastPaused,
  setToastPaused,
  idleToast,
  onOverrideIdleAsRest,
  onDismissIdleToast,
  notificationState,
  onEnableNotifications,
  onUpdate,
  onUndoError,
  onAnnounce,
}: Props) {
  const [notifyBusy, setNotifyBusy] = useState(false);
  const lastRemoval = draft.removals?.at(-1);

  return (
    <>
      {/* Предложение остаётся в потоке, не закрывая кнопки подходов над таймером. */}
      {(draft.restUntil != null || draft.pausedRest != null) &&
      notificationState?.supported &&
      !(notificationState.enabled && notificationState.permission) &&
      onEnableNotifications ? (
        <div className="rest-notify-strip">
          <button
            type="button"
            className="rest-notify-cta"
            disabled={notifyBusy}
            onClick={() => {
              setNotifyBusy(true);
              Promise.resolve(onEnableNotifications()).finally(() => setNotifyBusy(false));
            }}
          >
            <Bell size={14} aria-hidden="true" />
            <span>
              {notifyBusy ? "Подключаем уведомления…" : "Включить уведомление на телефон"}
            </span>
          </button>
        </div>
      ) : null}
      <div className="workout-dock" ref={dockRef}>
        <div className="workout-toast-region" role="region" aria-label="Уведомления тренировки">
          <AnimatePresence initial={false}>
            {lastRemoval ? (
              <m.div
                className={`workout-undo${toastPaused ? " is-paused" : ""}`}
                key={removalKey}
                initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, y: 10, scale: 0.97 }}
                transition={{ type: "spring", stiffness: 460, damping: 34 }}
                role="status"
                onMouseEnter={() => setToastPaused(true)}
                onMouseLeave={() => setToastPaused(false)}
                onFocusCapture={() => setToastPaused(true)}
                onBlurCapture={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setToastPaused(false);
                  }
                }}
              >
                <span className="workout-undo-icon" aria-hidden="true">
                  <Trash2 size={16} />
                </span>
                <div className="workout-undo-copy">
                  <strong className="workout-undo-title">
                    {lastRemoval.kind === "set" ? "Подход удалён" : "Упражнение убрано"}
                  </strong>
                  <span className="workout-undo-sub">
                    {draft.removals!.length > 1
                      ? `В очереди ещё ${draft.removals!.length - 1} · можно вернуть`
                      : "Исчезнет через 3 с · можно вернуть"}
                  </span>
                </div>
                <div className="workout-undo-actions">
                  <button
                    type="button"
                    className="workout-undo-btn"
                    aria-label="Отменить удаление"
                    onClick={() => {
                      try {
                        setToastPaused(false);
                        onUpdate(WorkoutUndo.restore(draft));
                        onUndoError("");
                      } catch (e) {
                        onUndoError((e as Error).message);
                      }
                    }}
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    <span>Вернуть</span>
                  </button>
                  <button
                    type="button"
                    className="workout-undo-close"
                    aria-label="Скрыть уведомление"
                    onClick={() => {
                      setToastPaused(false);
                      onUpdate({ ...draft, removals: [] });
                    }}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>
                <span className="workout-undo-timer" aria-hidden="true" />
              </m.div>
            ) : null}
            {idleToast && !lastRemoval ? (
              <m.div
                className="workout-undo workout-idle-toast"
                key={`idle:${idleToast.setId}`}
                initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, y: 10, scale: 0.97 }}
                transition={{ type: "spring", stiffness: 460, damping: 34 }}
                role="status"
              >
                <span className="workout-undo-icon" aria-hidden="true">
                  <Clock size={16} />
                </span>
                <div className="workout-undo-copy">
                  <strong className="workout-undo-title">
                    Пауза {idleToast.totalGapMin} мин учтена как простой
                  </strong>
                  <span className="workout-undo-sub">
                    +{idleToast.idleMin} мин вычтено из активного времени
                  </span>
                </div>
                <div className="workout-undo-actions">
                  {onOverrideIdleAsRest ? (
                    <button
                      type="button"
                      className="workout-undo-btn"
                      onClick={() => onOverrideIdleAsRest(idleToast.setId)}
                    >
                      <span>Засчитать как отдых</span>
                    </button>
                  ) : null}
                  {onDismissIdleToast ? (
                    <button
                      type="button"
                      className="workout-undo-close"
                      aria-label="Скрыть уведомление о простое"
                      onClick={onDismissIdleToast}
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </m.div>
            ) : null}
          </AnimatePresence>
        </div>
        <WorkoutRestBar
          restUntil={draft.restUntil}
          pausedRest={draft.pausedRest}
          restStartedAt={draft.restStartedAt}
          restPlannedSec={draft.restPlannedSec}
          restSeconds={restSeconds}
          restLabel={restLabel}
          nextUpLabel={nextUpLabel}
          isNewExercise={isNewExercise}
          soundEnabled={soundEnabled}
          reducedMotion={reducedMotion}
          onShift={(seconds) => onUpdate(WorkoutRestTimer.shift(draft, seconds, Date.now()))}
          onTogglePause={() => onUpdate(WorkoutRestTimer.togglePause(draft, Date.now()))}
          onSkip={() => onUpdate(WorkoutRestTimer.stop(draft))}
          onAnnounce={onAnnounce}
        />
      </div>
    </>
  );
}
