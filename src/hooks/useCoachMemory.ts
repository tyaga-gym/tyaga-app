import { useMemo } from "react";
import { coachMemory, type MemoryInput } from "@tyaga-app/core/domain/CoachMemory";
import { browserTimeZone } from "@tyaga-app/core/lib/calendar";
import { readTrials, trialEvent } from "../lib/coachTrialStore";
import { useStorageRevision } from "../lib/useNow";

export function useCoachMemory(account: string | undefined, { routines, workouts, nowMs, timeZone }: Omit<MemoryInput, "timeZone"> & { timeZone?: string }) {
  const rev = useStorageRevision([trialEvent, "storage"]);
  const snapshot = useMemo(() => {
    void rev;
    return account ? readTrials(account) : { raw: null, trials: [] };
  }, [account, rev]);
  const memory = useMemo(() => coachMemory({ routines, workouts, nowMs, timeZone: timeZone ?? browserTimeZone() }, snapshot.trials),
    [routines, workouts, nowMs, timeZone, snapshot]);
  return { memory, snapshot, lesson: memory.history.length ? memory.lesson : undefined };
}
