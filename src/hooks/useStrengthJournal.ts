import { useMemo } from "react";
import { browserTimeZone } from "@tyaga-app/core/lib/calendar";
import type { Routine, Workout } from "@tyaga-app/core/lib/types";
import type { DeloadPlanRecord } from "@tyaga-app/core/domain/DeloadPlan";
import { forecastJournal } from "@tyaga-app/core/domain/SeriesForecast";
import type { SeriesGoal } from "@tyaga-app/core/domain/SeriesGoals";
import { GymInventoryStore } from "@tyaga-app/core/domain/GymInventory";
import { SmartCoach } from "@tyaga-app/core/domain/SmartCoach";
import { useLiveClock, useStorageRevision } from "../lib/useNow";
import { useSeriesGoals } from "./useSeriesGoals";

export type StrengthInput = {
  workouts: Workout[]; routines: Routine[]; today: string; timeZone?: string; accountId: string;
  bodyMassKg: number | null; deload?: DeloadPlanRecord | null; demo?: boolean; minorMode?: boolean;
};

// В сводке без целей не строим заново историю упражнений и отчёт тренера.
export function useStrengthJournal({ workouts, routines, today, timeZone, accountId, bodyMassKg, deload, demo, minorMode }: StrengthInput,
  scope: "overview" | "strength", key?: string) {
  const goals = useSeriesGoals(demo ? undefined : accountId);
  const active = scope === "overview" ? !!goals.length : !!key;
  const now = useLiveClock(60_000, active);
  const revision = useStorageRevision(["tyaga:biomechanics-profile-change", "tyaga:joint-pain-change", "tyaga:nutrition-change",
    "tyaga:avoid-exercises-change", "tyaga:gym-inventory-change", "tyaga:feel", "storage"]);
  const gear = useMemo(() => {
    void revision;
    return GymInventoryStore.read(accountId);
  }, [revision, accountId]);
  const book = useMemo(() => active ? forecastJournal(workouts, {
    now, timeZone: timeZone ?? browserTimeZone(), through: today, bodyMassKg, inventory: gear,
  }, key) : null, [active, workouts, now, timeZone, today, bodyMassKg, key, gear]);
  const coach = useMemo(() => {
    void revision;
    return book && SmartCoach.analyze(book.journal, routines, today, timeZone, now, accountId, deload,
      { seriesGoals: goals, currentBodyweightKg: bodyMassKg ?? undefined }).v2;
  }, [book, routines, today, timeZone, now, accountId, deload, goals, bodyMassKg, revision]);
  function predict(goal: SeriesGoal) {
    const row = book?.byContext.get(goal.context);
    if (!book || !row || !coach || demo || minorMode) return;
    return book.predict(goal, coach.silenceActive || coach.painExerciseIds.has(row.entry.exerciseId));
  }
  return { goals, book, predict, coach, now, gear };
}
