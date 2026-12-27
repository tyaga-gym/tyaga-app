import { TrainingProgram } from "@tyaga-app/core/domain/TrainingProgram";
import { exerciseCatalog, makeExerciseEntry, makeSets } from "@tyaga-app/core/lib/model";
import type { Routine } from "@tyaga-app/core/lib/types";

const normalizeQuery = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9\s]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

export function resolveExerciseIdByName(rawName: string): string | null {
  const q = normalizeQuery(rawName);
  if (!q) return null;
  const catalog = exerciseCatalog.all();
  const words = q.split(" ").filter((w) => w.length >= 3);
  let bestId: string | null = null;
  let bestScore = 0;

  for (const ex of catalog) {
    const hay = normalizeQuery(`${ex.name} ${ex.id.replace(/[-_]+/g, " ")}`);
    if (hay === q) {
      return ex.id;
    }
    if (hay.includes(q) || q.includes(hay)) {
      if (60 > bestScore) {
        bestScore = 60;
        bestId = ex.id;
      }
      continue;
    }
    if (words.length > 0) {
      const hits = words.filter((w) => hay.includes(w)).length;
      const score = Math.round((hits / words.length) * 50);
      if (score > bestScore && hits >= Math.min(2, words.length)) {
        bestScore = score;
        bestId = ex.id;
      }
    }
  }
  return bestId;
}

export function resolveExerciseIdsByName(exerciseNames: readonly string[], limit = 10): string[] {
  const matched: string[] = [];
  for (const raw of exerciseNames.slice(0, limit)) {
    const id = resolveExerciseIdByName(raw);
    if (id && !matched.includes(id)) matched.push(id);
  }
  return matched;
}

export interface AiRoutineDayInput {
  name: string;
  days?: number[];
  restSeconds?: number;
  exercises: Array<{
    name: string;
    sets?: number;
    repMin?: number;
    repMax?: number;
  }>;
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function buildRoutineFromAiDay(day: AiRoutineDayInput): {
  routine: Routine;
  matchedCount: number;
  unmatchedNames: string[];
} {
  const base = TrainingProgram.empty();
  const cleanName = (day.name || "Программа от ИИ-коуча").trim().slice(0, 120);
  const validDays = Array.isArray(day.days)
    ? [...new Set(day.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : [];
  const restSeconds = clampInt(day.restSeconds, 120, 30, 300);

  const exercises: Routine["exercises"] = [];
  const seenIds = new Set<string>();
  const unmatchedNames: string[] = [];

  for (const item of day.exercises.slice(0, 12)) {
    const id = resolveExerciseIdByName(item.name);
    if (!id) {
      unmatchedNames.push(item.name);
      continue;
    }
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const setsCount = clampInt(item.sets, 3, 1, 8);
    const repMin = clampInt(item.repMin, 6, 1, 50);
    const repMax = Math.max(repMin, clampInt(item.repMax, Math.max(repMin, 10), repMin, 60));
    const entry = makeExerciseEntry(id);
    exercises.push({
      ...entry,
      repMin,
      repMax,
      sets: makeSets(setsCount, 0, repMin),
    });
  }

  return {
    routine: {
      ...base,
      id: crypto.randomUUID(),
      name: cleanName,
      days: validDays,
      restSeconds,
      progression: "double",
      repMin: 6,
      repMax: 12,
      incrementKg: 2.5,
      exercises,
    },
    matchedCount: exercises.length,
    unmatchedNames,
  };
}
