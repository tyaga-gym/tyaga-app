import { detectExerciseEquipment } from "@tyaga-app/core/domain/ExerciseAlternatives";
import { OneRepMaxFormulas } from "@tyaga-app/core/domain/OneRepMaxFormulas";
import { PlateLoadingCalculator } from "@tyaga-app/core/domain/PlateLoadingCalculator";
import { fmt } from "@tyaga-app/core/lib/model";
import type { Exercise, SetEntry, WorkoutExercise } from "@tyaga-app/core/lib/types";

export type RirTone = "max" | "hard" | "target" | "reserve" | "easy";

export interface RirMeta {
  value: number;
  label: string;
  tone: RirTone;
}

export interface LiveSetTelemetry {
  liveE1rmKg: number | null;
  setVolumeKg: number;
  exerciseDoneSets: number;
  exerciseTotalSets: number;
  exerciseProgressPct: number;
  exerciseDoneVolumeKg: number;
  isBarbell: boolean;
  platesPerSide: number[] | null;
  platesLabel: string | null;
  rirMeta: RirMeta | null;
}

export function describeRir(rir: number | null | undefined): RirMeta | null {
  if (rir === null || rir === undefined || !Number.isFinite(rir)) return null;
  const rounded = Math.max(0, Math.min(5, Math.round(rir)));
  switch (rounded) {
    case 0:
      return { value: 0, label: "Отказ", tone: "max" };
    case 1:
      return { value: 1, label: "Тяжело", tone: "hard" };
    case 2:
      return { value: 2, label: "Рабочий", tone: "target" };
    case 3:
      return { value: 3, label: "Запас", tone: "reserve" };
    default:
      return { value: rounded, label: "Лёгкий", tone: "easy" };
  }
}

export function formatPlatesPerSide(plates: readonly number[]): string | null {
  if (!plates.length) return null;
  const counts = new Map<number, number>();
  for (const p of plates) {
    counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([kg, qty]) => (qty > 1 ? `${qty}×${fmt(kg)}` : fmt(kg)))
    .join(" + ");
}

export function computeLiveSetTelemetry(
  entry: WorkoutExercise,
  set: SetEntry,
  exercise: Exercise | undefined,
  options?: { barWeightKg?: number; availablePlates?: readonly number[] },
): LiveSetTelemetry {
  const spec = exercise?.recording;
  const timed = spec?.type === "duration";
  const loadMode = spec?.loadMode ?? "total_external";
  const noLoad = loadMode === "bodyweight";
  const isBarbell = Boolean(
    exercise && !timed && !noLoad && detectExerciseEquipment(exercise) === "barbell",
  );
  const multiplier = loadMode === "per_implement" ? (spec?.implementCount ?? 2) : 1;

  const setVolumeKg =
    !timed && set.weight > 0 && set.reps > 0 ? Math.round(set.weight * set.reps * multiplier) : 0;

  let exerciseDoneSets = 0;
  let exerciseDoneVolumeKg = 0;
  for (const s of entry.sets) {
    if (!s.done) continue;
    exerciseDoneSets++;
    if (!s.warmup && !timed && s.weight > 0 && s.reps > 0) {
      exerciseDoneVolumeKg += Math.round(s.weight * s.reps * multiplier);
    }
  }
  const exerciseTotalSets = entry.sets.length;
  const exerciseProgressPct =
    exerciseTotalSets > 0 ? Math.round((exerciseDoneSets / exerciseTotalSets) * 100) : 0;

  let liveE1rmKg: number | null = null;
  if (
    exercise &&
    !set.warmup &&
    !timed &&
    set.weight > 0 &&
    set.reps >= 1 &&
    set.reps <= 15 &&
    (loadMode === "total_external" || loadMode === "per_implement" || loadMode === "machine_stack")
  ) {
    const est = OneRepMaxFormulas.estimateV2({
      weight: set.weight,
      reps: set.reps,
      rir: set.rir ?? null,
      loadMode,
      implementCount: spec?.implementCount,
      isWarmup: false,
      e1rmEligible: true,
      exerciseId: exercise.id,
    });
    if (est.e1rm > 0) {
      liveE1rmKg = Math.round(est.e1rm * 2) / 2;
    }
  }

  let platesPerSide: number[] | null = null;
  let platesLabel: string | null = null;
  if (isBarbell && set.weight > 0) {
    const barKg = options?.barWeightKg ?? 20;
    if (set.weight > barKg) {
      const calc = PlateLoadingCalculator.calculate(
        set.weight,
        barKg,
        options?.availablePlates,
      );
      if (calc.plates.length > 0) {
        platesPerSide = calc.plates;
        platesLabel = formatPlatesPerSide(calc.plates);
      }
    } else if (set.weight === barKg) {
      platesPerSide = [];
      platesLabel = `Пустой гриф ${fmt(barKg)} кг`;
    }
  }

  return {
    liveE1rmKg,
    setVolumeKg,
    exerciseDoneSets,
    exerciseTotalSets,
    exerciseProgressPct,
    exerciseDoneVolumeKg,
    isBarbell,
    platesPerSide,
    platesLabel,
    rirMeta: timed ? null : describeRir(set.rir),
  };
}

export type RestUrgency = "calm" | "soon" | "urgent";

export function restChronographState(
  remainingSec: number,
  plannedSec: number,
  paused: boolean,
): { ratio: number; urgency: RestUrgency } {
  const denom = Math.max(plannedSec, remainingSec, 1);
  const ratio = Math.max(0, Math.min(1, remainingSec / denom));
  if (paused) return { ratio, urgency: "calm" };
  if (remainingSec <= 10) return { ratio, urgency: "urgent" };
  if (remainingSec <= 25) return { ratio, urgency: "soon" };
  return { ratio, urgency: "calm" };
}
