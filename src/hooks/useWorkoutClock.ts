import { useEffect, useState } from "react";
import { elapsedMs, type Draft } from "@tyaga-app/core/lib/draft";
import { formatWorkoutClock } from "../components/workout/formatWorkoutClock";

/**
 * Единый хук живого счётчика тренировки — заменяет три дублирующих setInterval-таймера
 * в WorkoutLiveClock, TodayDashboard и AppChrome.
 */
export function useWorkoutClock(draft: Draft, manualClock: boolean) {
  const running = !manualClock && draft.clock.runningSince !== null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const sync = () => setNow(Date.now());
    const id = setInterval(sync, 1000);
    const onVis = () => {
      if (document.visibilityState === "visible") sync();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", sync);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", sync);
    };
  }, [running]);

  const elapsedSec = Math.floor(elapsedMs(draft, now) / 1000);
  const formatted = manualClock ? `${draft.workout.duration} мин` : formatWorkoutClock(elapsedSec);
  const autoMin = Math.max(0, Math.round(elapsedSec / 60));

  return {
    running,
    now,
    elapsedSec,
    autoMin,
    formatted,
  };
}
