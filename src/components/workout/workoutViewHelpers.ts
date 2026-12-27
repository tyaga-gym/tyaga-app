export const inputNumber = (n: number) => String(n).replace(".", ",");
import { exerciseForEntry, fmt, type SetEntry, type WorkoutExercise } from "@tyaga-app/core/lib/model";

export const GYM_MODE_KEY = "tyaga_workout_view_mode";
export const WAKE_LOCK_KEY = "tyaga_wake_lock";
const LEGACY_WAKE_LOCK_KEY = "tyaga-wake-lock";

export const UNILATERAL_SIDE_OPTIONS = [
  { value: "both", label: "Обе стороны" },
  { value: "left", label: "Только левая" },
  { value: "right", label: "Только правая" },
];

export type EditingNoteState = {
  key: string;
  exerciseId: string;
  machineInstanceId?: string;
  name: string;
  value: string;
};

export type LaidWeightHint = {
  label: string;
  source: "plan" | "history" | "deload" | "none";
};

export const gymSelectionKey = (workoutId: string) => `${GYM_MODE_KEY}:set:${workoutId}`;

export const cardIdentityKey = (entry: WorkoutExercise, ei: number) =>
  entry.sets[0]?.id ?? `${entry.exerciseId}-${ei}`;

export function cycleSetKind(s: SetEntry): { kind: "normal" | "warmup" | "dropset" | "myorep"; warmup: boolean } {
  const cur = s.kind || (s.warmup ? "warmup" : "normal");
  if (cur === "normal") return { kind: "warmup", warmup: true };
  if (cur === "warmup" || cur === "reactivation") return { kind: "dropset", warmup: false };
  if (cur === "dropset") return { kind: "myorep", warmup: false };
  return { kind: "normal", warmup: false };
}

export function workoutViewMode(saved: string | null, touchPhone: boolean) {
  return saved === "gym" || (saved !== "list" && touchPhone);
}
export function savedGymMode(): boolean {
  let saved: string | null = null;
  try { saved = localStorage.getItem(GYM_MODE_KEY); } catch { /* use the device default */ }
  return workoutViewMode(saved, typeof matchMedia === "function" && matchMedia("(max-width: 700px) and (pointer: coarse)").matches);
}

export function readWakeLock(): boolean {
  try {
    const modern = localStorage.getItem(WAKE_LOCK_KEY);
    if (modern !== null) return modern === "1";
    return localStorage.getItem(LEGACY_WAKE_LOCK_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeWakeLock(next: boolean): void {
  try {
    localStorage.setItem(WAKE_LOCK_KEY, next ? "1" : "0");
    localStorage.removeItem(LEGACY_WAKE_LOCK_KEY);
  } catch {
    /* ignore storage errors */
  }
}

/** "80 × 8" for the set at the same position (working or warm-up) last time. */
export function previousLabel(entry: WorkoutExercise, previous?: SetEntry): string {
  if (!previous) return "—";
  const spec = exerciseForEntry(entry)!.recording;
  if (spec.type === "duration") return `${previous.durationSeconds ?? 0} с`;
  if (spec.loadMode === "bodyweight") return `× ${previous.reps}`;
  if (spec.loadMode === "assisted_bodyweight") {
    return `${fmt(previous.assistanceKg ?? 0)} × ${previous.reps}`;
  }
  return `${fmt(previous.weight)} × ${previous.reps}`;
}

/** Narrow cells wrap "100 × 8" across lines before "×" instead of truncating with ellipsis. */
export const wrapSafe = (label: string) => label.replace(" × ", " ×\u00a0");
