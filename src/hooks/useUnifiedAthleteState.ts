import { useMemo } from "react";
import {
  buildUnifiedAthleteState,
  type UnifiedAthleteState,
} from "@tyaga-app/core/domain/UnifiedAthleteState";
import type { BodyweightEntry } from "@tyaga-app/core/domain/BodyweightTracker";
import type { SupplementsState } from "@tyaga-app/core/domain/Supplements";
import type { Routine, Workout } from "@tyaga-app/core/lib/model";
import { useStorageRevision } from "../lib/useNow";

const ATHLETE_STORAGE_EVENTS = [
  "tyaga:biomechanics-profile-change",
  "tyaga:joint-pain-change",
  "tyaga:nutrition-change",
  "tyaga:avoid-exercises-change",
  "tyaga:gym-inventory-change",
  "tyaga:body-measurements-change",
  "tyaga:supplements-change",
] as const;

export interface UseUnifiedAthleteStateOptions {
  workouts: readonly Workout[];
  routines: readonly Routine[];
  today: string;
  timeZone?: string;
  now?: Date;
  accountId?: string;
  bodyweightEntries?: readonly BodyweightEntry[];
  supplements?: SupplementsState | null;
  isDeloadActive?: boolean;
  enabled?: boolean;
}

/**
 * Единый реактивный снимок `UnifiedAthleteState` (L0 -> L1 -> L2 -> L3).
 * Подписывается на все локальные хранилища и исключает рассинхрон между экранами.
 */
export function useUnifiedAthleteState(
  options: UseUnifiedAthleteStateOptions,
): UnifiedAthleteState | null {
  const rev = useStorageRevision(ATHLETE_STORAGE_EVENTS);
  const {
    workouts,
    routines,
    today,
    timeZone,
    now,
    accountId,
    bodyweightEntries,
    supplements,
    isDeloadActive,
    enabled = true,
  } = options;

  return useMemo(() => {
    if (!enabled) return null;
    void rev;
    return buildUnifiedAthleteState({
      workouts,
      routines,
      today,
      timeZone,
      now,
      accountId,
      ...(bodyweightEntries ? { bodyweightEntries } : {}),
      ...(supplements !== undefined ? { supplements } : {}),
      isDeloadActive,
    });
  }, [
    enabled,
    rev,
    workouts,
    routines,
    today,
    timeZone,
    now,
    accountId,
    bodyweightEntries,
    supplements,
    isDeloadActive,
  ]);
}
