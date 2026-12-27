import { MUSCLES, type Muscle } from "@tyaga-app/core/data/muscles";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { SessionTelemetry } from "@tyaga-app/core/domain/SessionTelemetry";
import { TrainingCalendar, type ScheduledTraining } from "@tyaga-app/core/domain/TrainingCalendar";
import { calendarWeekday, DAY_NAMES, TrainingProgram } from "@tyaga-app/core/domain/TrainingProgram";
import { VolumeLandmarksCalculator, type VolumePhase } from "@tyaga-app/core/domain/VolumeLandmarks";
import type { WorkoutPreviewAnalysis } from "@tyaga-app/core/domain/WorkoutPreview";
import { dateLabel } from "@tyaga-app/core/lib/calendar";
import { entryName, exerciseForEntry, fmt } from "@tyaga-app/core/lib/model";
import type { Routine, Workout } from "@tyaga-app/core/lib/types";

export type SplitAuditScope = "scheduled" | "all";
export type SplitMuscleTone = "zero" | "low" | "optimal" | "high" | "over";

export interface SplitMuscleAudit {
  muscle: Muscle;
  name: string;
  directSets: number;
  indirectSets: number;
  effectiveSets: number;
  mev: number;
  mavLow: number;
  mavHigh: number;
  mrv: number;
  phase: VolumePhase;
  phaseLabel: string;
  phaseShort: string;
  progressPct: number;
  tone: SplitMuscleTone;
}

export interface SplitAuditInsight {
  tone: "good" | "warn" | "info";
  text: string;
}

export interface NextTrainingSummary {
  routine: Routine;
  slot?: ScheduledTraining;
  date: string;
  isToday: boolean;
  dayLabel: string;
  workingSets: number;
  etaLabel: string | null;
  laidSummary?: string;
}

export interface SplitAuditReport {
  scope: SplitAuditScope;
  hasScheduled: boolean;
  hasUnscheduled: boolean;
  activeRoutineCount: number;
  totalRoutineCount: number;
  trainingDaysPerWeek: number;
  totalWeeklySets: number;
  totalWeeklyMinutes: number;
  avgSessionMinutes: number;
  pushSets: number;
  pullSets: number;
  upperSets: number;
  lowerSets: number;
  pushPullStatus: "balanced" | "push-dominant" | "pull-dominant" | "no-data";
  upperLowerStatus: "balanced" | "upper-dominant" | "lower-dominant" | "no-data";
  muscles: SplitMuscleAudit[];
  bodyMap: WorkoutPreviewAnalysis["bodyMap"];
  optimalCount: number;
  undertrained: SplitMuscleAudit[];
  overloaded: SplitMuscleAudit[];
  insights: SplitAuditInsight[];
  nextTraining: NextTrainingSummary | null;
}

export interface RoutineLiveTelemetry {
  exerciseCount: number;
  workingSets: number;
  warmupSets: number;
  expectedMin: number;
  etaLabel: string | null;
  compoundPct: number;
  bodyMap: WorkoutPreviewAnalysis["bodyMap"];
  topMuscles: Array<{ muscle: Muscle; name: string; sets: number }>;
  warnings: string[];
}

export type RoutineFilterKind = "all" | "scheduled" | "unscheduled";

export interface TemplateGalleryItem {
  id: Parameters<typeof TrainingProgram.starter>[0] | "v2" | "laid" | "adaptive";
  name: string;
  note: string;
  tag: string;
  daysLabel: string;
  durationLabel: string;
  accent: "terracotta" | "obsidian" | "emerald" | "amber";
  highlights: string[];
  featured?: boolean;
}

export const TEMPLATE_GALLERY: readonly TemplateGalleryItem[] = [
  {
    id: "laid",
    name: "Дэвид Лейд · DUP · 9 недель · 6 дней",
    note: "Веса от 1ПМ · три волны",
    tag: "Периодизация",
    daysLabel: "6 дн/нед",
    durationLabel: "60–75 мин",
    accent: "obsidian",
    highlights: ["Авторасчёт от 1ПМ", "Волны 1–3 + разгрузка", "Умный DUP v2"],
    featured: true,
  },
  {
    id: "adaptive",
    name: "Тяга · Adaptive",
    note: "4 или 5 дней в неделю · 6 тренировок за 8 дней",
    tag: "Адаптивный сплит",
    daysLabel: "4–6 дн",
    durationLabel: "45–60 мин",
    accent: "terracotta",
    highlights: ["Balanced / Express / Classic", "Двойная прогрессия", "Суперсеты в Express"],
    featured: true,
  },
  {
    id: "v2",
    name: "Программа v2 · 5 дней",
    note: "Разгрузка каждую пятую неделю",
    tag: "Гипертрофия",
    daysLabel: "5 дн/нед",
    durationLabel: "50–65 мин",
    accent: "emerald",
    highlights: ["5-недельный цикл", "Авторазгрузка на 5-й", "Фокус на верх и руки"],
  },
  {
    id: "split",
    name: "Верх / низ",
    note: "Две программы · 4 дня",
    tag: "Баланс",
    daysLabel: "4 дн/нед",
    durationLabel: "45–55 мин",
    accent: "terracotta",
    highlights: ["2× частота мышц", "Оптимум объёма", "Пн / Вт / Чт / Пт"],
  },
  {
    id: "ppl",
    name: "Жимы / тяги / ноги",
    note: "Три программы · 3 дня",
    tag: "Классика PPL",
    daysLabel: "3 дн/нед",
    durationLabel: "45–55 мин",
    accent: "amber",
    highlights: ["Чёткое разделение", "Свежие синергисты", "Удобно масштабировать"],
  },
  {
    id: "full",
    name: "Всё тело",
    note: "Одна программа · 3 дня",
    tag: "Универсал",
    daysLabel: "3 дн/нед",
    durationLabel: "45–50 мин",
    accent: "emerald",
    highlights: ["Высокая частота", "Минимум дней", "Быстрый прогресс"],
  },
  {
    id: "strength",
    name: "База 5 × 5",
    note: "Три движения · 3 дня",
    tag: "Сила",
    daysLabel: "3 дн/нед",
    durationLabel: "40–50 мин",
    accent: "obsidian",
    highlights: ["Присед · Жим · Тяга", "Линейный рост весов", "Ничего лишнего"],
  },
];

const PUSH_MUSCLES = new Set<Muscle>(["chest", "shoulders", "triceps"]);
const PULL_MUSCLES = new Set<Muscle>(["back", "biceps"]);
const UPPER_MUSCLES = new Set<Muscle>(["chest", "back", "shoulders", "biceps", "triceps"]);
const LOWER_MUSCLES = new Set<Muscle>(["quads", "hamstrings", "glutes", "calves"]);

const round1 = (n: number) => Math.round(n * 10) / 10;

function phaseTone(phase: VolumePhase): SplitMuscleTone {
  switch (phase) {
    case "no_sets":
      return "zero";
    case "below_mv":
    case "maintenance":
      return "low";
    case "min_growth":
    case "optimal_growth":
      return "optimal";
    case "high_volume":
      return "high";
    case "overreaching":
      return "over";
  }
}

export function formatDurationCompact(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `~${mins} мин`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `~${h} ч ${rem} м` : `~${h} ч`;
}

function routineWeeklyMultiplier(routine: Routine, scope: SplitAuditScope): number {
  if (scope === "scheduled") {
    if (routine.eightDayCycle) return 7 / 8;
    return routine.days.length;
  }
  if (routine.eightDayCycle) return 7 / 8;
  return Math.max(1, routine.days.length);
}

export function isRoutineScheduled(routine: Routine): boolean {
  return routine.days.length > 0 || Boolean(routine.eightDayCycle);
}

export function analyzeProgramSplit(
  routines: readonly Routine[],
  workouts: readonly Workout[],
  today: string,
  requestedScope?: SplitAuditScope,
): SplitAuditReport {
  const hasScheduled = routines.some(isRoutineScheduled);
  const hasUnscheduled = routines.some((r) => !isRoutineScheduled(r));
  const scope: SplitAuditScope =
    requestedScope === "all" || !hasScheduled ? "all" : "scheduled";

  const activeRoutines =
    scope === "scheduled" ? routines.filter(isRoutineScheduled) : [...routines];

  const timingProfile = SessionTelemetry.computeUserTimingProfile(workouts as Workout[]);
  const direct = new Map<Muscle, number>();
  const indirect = new Map<Muscle, number>();
  for (const m of MUSCLES) {
    direct.set(m.id, 0);
    indirect.set(m.id, 0);
  }

  let totalWeeklySets = 0;
  let totalWeeklyMinutes = 0;
  let totalSessionsPerWeek = 0;
  let pushSets = 0;
  let pullSets = 0;
  let upperSets = 0;
  let lowerSets = 0;
  const distinctWeekdays = new Set<number>();
  let eightDayOccurrences = 0;

  for (const routine of activeRoutines) {
    const mult = routineWeeklyMultiplier(routine, scope);
    if (mult <= 0) continue;

    if (routine.days.length > 0) {
      for (const d of routine.days) distinctWeekdays.add(d);
    } else if (routine.eightDayCycle) {
      eightDayOccurrences += 7 / 8;
    }

    const routineSets = routine.exercises.reduce(
      (sum, entry) => sum + entry.sets.filter((s) => !s.warmup).length,
      0,
    );
    totalWeeklySets += routineSets * mult;
    totalSessionsPerWeek += mult;

    if (routine.exercises.length > 0) {
      const est = SessionTelemetry.estimateWorkoutDuration(routine.exercises, timingProfile, {
        fallbackRestSec: routine.restSeconds,
      });
      totalWeeklyMinutes += est.expectedMin * mult;
    }

    for (const entry of routine.exercises) {
      const workCount = entry.sets.filter((s) => !s.warmup).length;
      if (workCount <= 0) continue;
      const weighted = workCount * mult;
      const def = exerciseForEntry(entry);
      if (!def) continue;

      for (const zone of def.primary) {
        direct.set(zone, (direct.get(zone) ?? 0) + weighted);
      }
      for (const zone of def.secondary) {
        indirect.set(zone, (indirect.get(zone) ?? 0) + weighted);
      }

      if (def.primary.some((p) => PUSH_MUSCLES.has(p))) pushSets += weighted;
      if (def.primary.some((p) => PULL_MUSCLES.has(p))) pullSets += weighted;
      if (def.primary.some((p) => UPPER_MUSCLES.has(p))) upperSets += weighted;
      if (def.primary.some((p) => LOWER_MUSCLES.has(p))) lowerSets += weighted;
    }
  }

  const pushRounded = Math.round(pushSets);
  const pullRounded = Math.round(pullSets);
  const upperRounded = Math.round(upperSets);
  const lowerRounded = Math.round(lowerSets);

  const pushPullStatus: SplitAuditReport["pushPullStatus"] =
    pushRounded === 0 && pullRounded === 0
      ? "no-data"
      : pullRounded === 0
        ? "push-dominant"
        : pushRounded === 0
          ? "pull-dominant"
          : pushRounded / pullRounded > 1.35
            ? "push-dominant"
            : pushRounded / pullRounded < 0.75
              ? "pull-dominant"
              : "balanced";

  const upperLowerStatus: SplitAuditReport["upperLowerStatus"] =
    upperRounded === 0 && lowerRounded === 0
      ? "no-data"
      : lowerRounded === 0
        ? "upper-dominant"
        : upperRounded === 0
          ? "lower-dominant"
          : upperRounded / lowerRounded > 1.85
            ? "upper-dominant"
            : upperRounded / lowerRounded < 0.75
              ? "lower-dominant"
              : "balanced";

  const bodyMap: WorkoutPreviewAnalysis["bodyMap"] = {};
  const muscles: SplitMuscleAudit[] = MUSCLES.map((m) => {
    const dSets = round1(direct.get(m.id) ?? 0);
    const iSets = round1(indirect.get(m.id) ?? 0);
    const effective = round1(dSets + iSets * 0.5);
    const assessment = VolumeLandmarksCalculator.assessMuscleVolume(m.id, effective);
    const tone = phaseTone(assessment.phase);

    if (effective > 0) {
      const intensity = Math.min(1, Math.max(0.32, effective / Math.max(1, assessment.bracket.mavLow)));
      bodyMap[m.id] = {
        level: dSets >= iSets * 0.5 && dSets > 0 ? "primary" : "secondary",
        intensity,
      };
    }

    return {
      muscle: m.id,
      name: m.name,
      directSets: dSets,
      indirectSets: iSets,
      effectiveSets: effective,
      mev: assessment.bracket.mev,
      mavLow: assessment.bracket.mavLow,
      mavHigh: assessment.bracket.mavHigh,
      mrv: assessment.bracket.mrv,
      phase: assessment.phase,
      phaseLabel: assessment.phaseLabel,
      phaseShort: assessment.phaseShort,
      progressPct: Math.min(130, Math.round((effective / Math.max(1, assessment.bracket.mrv)) * 100)),
      tone,
    };
  });

  const optimalCount = muscles.filter((m) => m.tone === "optimal" || m.tone === "high").length;
  const undertrained = muscles
    .filter((m) => m.tone === "zero" || m.tone === "low")
    .sort((a, b) => a.effectiveSets - b.effectiveSets);
  const overloaded = muscles
    .filter((m) => m.tone === "over")
    .sort((a, b) => b.effectiveSets - a.effectiveSets);

  const insights: SplitAuditInsight[] = [];
  if (activeRoutines.length > 0) {
    if (optimalCount >= 7) {
      insights.push({
        tone: "good",
        text: `${optimalCount} из ${MUSCLES.length} групп мышц попадают в продуктивный недельный объём (MEV–MAV).`,
      });
    } else if (optimalCount >= 4) {
      insights.push({
        tone: "info",
        text: `${optimalCount} из ${MUSCLES.length} групп мышц в продуктивной зоне роста.`,
      });
    }

    if (overloaded.length > 0) {
      const top = overloaded
        .slice(0, 2)
        .map((m) => `${m.name.toLowerCase()} (${fmt(m.effectiveSets)} подх.)`)
        .join(", ");
      insights.push({
        tone: "warn",
        text: `Выше ориентира MRV: ${top} — при росте усталости стоит срезать 2–4 подхода или включить разгрузку.`,
      });
    }

    if (undertrained.length > 0 && insights.length < 3) {
      const zeroOrLow = undertrained
        .filter((m) => m.muscle !== "core" && m.muscle !== "calves")
        .slice(0, 3);
      const list = (zeroOrLow.length > 0 ? zeroOrLow : undertrained.slice(0, 2))
        .map((m) => m.name.toLowerCase())
        .join(", ");
      insights.push({
        tone: "info",
        text: `Ниже минимума роста (MEV): ${list}. Можно добрать 2–4 подхода в неделю, если это приоритет.`,
      });
    }

    if (pushPullStatus === "push-dominant" && insights.length < 3) {
      insights.push({
        tone: "warn",
        text: `Жимы перевешивают тяги (${pushRounded} против ${pullRounded}) — добавь горизонтальные или вертикальные тяги для баланса плечевого пояса.`,
      });
    } else if (pushPullStatus === "pull-dominant" && insights.length < 3) {
      insights.push({
        tone: "info",
        text: `Тяг заметно больше, чем жимов (${pullRounded} против ${pushRounded}) — хороший запас для осанки, проверь приоритет жимов.`,
      });
    } else if (upperLowerStatus === "upper-dominant" && insights.length < 3) {
      insights.push({
        tone: "info",
        text: `Сплит смещён в верх тела (${upperRounded} против ${lowerRounded} подх. на низ).`,
      });
    }
  }

  const todaySlot = TrainingCalendar.onDate(routines, today).find(
    (item) => !TrainingCalendar.completed(item, workouts),
  );
  const upcomingSlot = todaySlot ?? TrainingCalendar.next(routines, today, workouts) ?? null;

  let nextTraining: NextTrainingSummary | null = null;
  if (upcomingSlot) {
    const routine = upcomingSlot.routine;
    const isToday = upcomingSlot.date === today;
    const prog = new TrainingProgram(routine);
    const est =
      routine.exercises.length > 0
        ? SessionTelemetry.estimateWorkoutDuration(routine.exercises, timingProfile, {
            fallbackRestSec: routine.restSeconds,
          })
        : null;
    const laidCycle = LaidDupPlan.cycleOf(routines as Routine[], routine);
    const laidPlan = laidCycle.length
      ? LaidDupPlan.planFor(routine, upcomingSlot.originalDate, {
          workouts: workouts as Workout[],
          cycle: laidCycle,
          today,
        })
      : null;
    nextTraining = {
      routine,
      slot: upcomingSlot,
      date: upcomingSlot.date,
      isToday,
      dayLabel: isToday
        ? "Сегодня по плану"
        : `${DAY_NAMES[calendarWeekday(upcomingSlot.date)]}, ${dateLabel(upcomingSlot.date)}`,
      workingSets: prog.workingSets,
      etaLabel: est
        ? est.minMin === est.maxMin
          ? `~${est.expectedMin} мин`
          : `~${est.minMin}–${est.maxMin} мин`
        : null,
      laidSummary: laidPlan
        ? laidPlan.isDeload
          ? "Разгрузка DUP"
          : `Нед. ${Math.max(1, laidPlan.position.raw + 1)} · В${laidPlan.position.wave} · ${LaidDupPlan.compactLine(laidPlan)}`
        : undefined,
    };
  } else if (routines.length > 0) {
    const first = routines[0];
    const prog = new TrainingProgram(first);
    const est =
      first.exercises.length > 0
        ? SessionTelemetry.estimateWorkoutDuration(first.exercises, timingProfile, {
            fallbackRestSec: first.restSeconds,
          })
        : null;
    nextTraining = {
      routine: first,
      date: today,
      isToday: false,
      dayLabel: "Готова к запуску",
      workingSets: prog.workingSets,
      etaLabel: est ? `~${est.expectedMin} мин` : null,
    };
  }

  const trainingDaysPerWeek =
    scope === "scheduled"
      ? Math.min(7, distinctWeekdays.size + Math.round(eightDayOccurrences))
      : Math.min(7, activeRoutines.length);

  return {
    scope,
    hasScheduled,
    hasUnscheduled,
    activeRoutineCount: activeRoutines.length,
    totalRoutineCount: routines.length,
    trainingDaysPerWeek,
    totalWeeklySets: Math.round(totalWeeklySets),
    totalWeeklyMinutes: Math.round(totalWeeklyMinutes),
    avgSessionMinutes:
      totalSessionsPerWeek > 0 ? Math.round(totalWeeklyMinutes / totalSessionsPerWeek) : 0,
    pushSets: pushRounded,
    pullSets: pullRounded,
    upperSets: upperRounded,
    lowerSets: lowerRounded,
    pushPullStatus,
    upperLowerStatus,
    muscles,
    bodyMap,
    optimalCount,
    undertrained,
    overloaded,
    insights: insights.slice(0, 3),
    nextTraining,
  };
}

export function analyzeRoutineDraft(
  routine: Routine,
  workouts: readonly Workout[],
  deload = false,
): RoutineLiveTelemetry {
  const timingProfile = SessionTelemetry.computeUserTimingProfile(workouts as Workout[]);
  let workingSets = 0;
  let warmupSets = 0;
  let compoundWorking = 0;
  const muscleTotals = new Map<Muscle, { direct: number; indirect: number }>();
  const seenIds = new Map<string, number>();

  for (const entry of routine.exercises) {
    seenIds.set(entry.exerciseId, (seenIds.get(entry.exerciseId) ?? 0) + 1);
    const work = entry.sets.filter((s) => !s.warmup).length;
    const warm = entry.sets.length - work;
    workingSets += work;
    warmupSets += warm;
    const def = exerciseForEntry(entry);
    if (!def) continue;

    if (def.primary.length + def.secondary.length >= 2) {
      compoundWorking += work;
    }

    for (const z of def.primary) {
      const cur = muscleTotals.get(z) ?? { direct: 0, indirect: 0 };
      cur.direct += work;
      muscleTotals.set(z, cur);
    }
    for (const z of def.secondary) {
      const cur = muscleTotals.get(z) ?? { direct: 0, indirect: 0 };
      cur.indirect += work;
      muscleTotals.set(z, cur);
    }
  }

  const est =
    routine.exercises.length > 0
      ? SessionTelemetry.estimateWorkoutDuration(routine.exercises, timingProfile, {
          fallbackRestSec: routine.restSeconds || 90,
          inDeload: deload,
        })
      : null;

  const bodyMap: WorkoutPreviewAnalysis["bodyMap"] = {};
  const ranked: Array<{ muscle: Muscle; name: string; sets: number }> = [];
  for (const m of MUSCLES) {
    const t = muscleTotals.get(m.id);
    if (!t) continue;
    const eff = round1(t.direct + t.indirect * 0.5);
    if (eff <= 0) continue;
    ranked.push({ muscle: m.id, name: m.name, sets: eff });
    bodyMap[m.id] = {
      level: t.direct > 0 ? "primary" : "secondary",
      intensity: Math.min(1, Math.max(0.4, eff / 8)),
    };
  }
  ranked.sort((a, b) => b.sets - a.sets);

  const warnings: string[] = [];
  if (workingSets > 24) {
    warnings.push(
      `${workingSets} рабочих подходов за одну тренировку — качество последних упражнений может просесть.`,
    );
  }
  if (est && est.expectedMin >= 90) {
    warnings.push(
      `Оценка длительности ~${est.expectedMin} мин — проверь отдых или вынеси часть объёма на другой день.`,
    );
  }
  const duplicates = [...seenIds.entries()].filter(([, count]) => count > 1);
  if (duplicates.length > 0) {
    warnings.push("В программе есть повторяющиеся упражнения — проверь, нужно ли два слота.");
  }

  return {
    exerciseCount: routine.exercises.length,
    workingSets,
    warmupSets,
    expectedMin: est?.expectedMin ?? 0,
    etaLabel: est
      ? est.minMin === est.maxMin
        ? `~${est.expectedMin} мин`
        : `~${est.minMin}–${est.maxMin} мин`
      : null,
    compoundPct: workingSets > 0 ? Math.round((compoundWorking / workingSets) * 100) : 0,
    bodyMap,
    topMuscles: ranked.slice(0, 5),
    warnings,
  };
}

export function routinePrimaryMuscles(routine: Routine): Muscle[] {
  const counts = new Map<Muscle, number>();
  for (const entry of routine.exercises) {
    const def = exerciseForEntry(entry);
    if (!def) continue;
    const work = Math.max(1, entry.sets.filter((s) => !s.warmup).length);
    for (const m of def.primary) {
      counts.set(m, (counts.get(m) ?? 0) + work);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([m]) => m);
}

export function routineMatchesFilter(
  routine: Routine,
  filter: RoutineFilterKind,
  query: string,
  muscle: Muscle | "all",
): boolean {
  if (filter === "scheduled" && !isRoutineScheduled(routine)) return false;
  if (filter === "unscheduled" && isRoutineScheduled(routine)) return false;

  if (muscle !== "all") {
    const hitsMuscle = routine.exercises.some((entry) => {
      const def = exerciseForEntry(entry);
      return def ? def.primary.includes(muscle) || def.secondary.includes(muscle) : false;
    });
    if (!hitsMuscle) return false;
  }

  const q = query.trim().toLowerCase().replace(/ё/g, "е");
  if (q) {
    const inName = routine.name.toLowerCase().replace(/ё/g, "е").includes(q);
    const inExercises = routine.exercises.some((entry) =>
      entryName(entry).toLowerCase().replace(/ё/g, "е").includes(q),
    );
    if (!inName && !inExercises) return false;
  }

  return true;
}
