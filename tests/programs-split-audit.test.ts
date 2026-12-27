import assert from "node:assert/strict";
import test from "node:test";
import { TrainingProgram } from "@tyaga-app/core/domain/TrainingProgram";
import { makeExerciseEntry, makeSets } from "@tyaga-app/core/lib/model";
import {
  analyzeProgramSplit,
  analyzeRoutineDraft,
  formatDurationCompact,
  routineMatchesFilter,
  TEMPLATE_GALLERY,
} from "../src/features/programs/splitAudit";
import {
  buildRoutineFromAiDay,
  resolveExerciseIdsByName,
} from "../src/features/ai-coach/resolveAiExercises";

test("analyzeProgramSplit aggregates weekly sets, MEV/MAV/MRV audit, push/pull balance, and next training", () => {
  const split = TrainingProgram.starter("split");
  const report = analyzeProgramSplit(split, [], "2026-11-10");

  assert.equal(report.scope, "scheduled");
  assert.equal(report.hasScheduled, true);
  assert.equal(report.activeRoutineCount, 2);
  assert.equal(report.trainingDaysPerWeek, 4);
  assert.ok(report.totalWeeklySets > 40, "expected >40 weekly working sets in Upper/Lower 4-day split");
  assert.ok(report.totalWeeklyMinutes > 100, "expected positive weekly duration");
  assert.equal(report.muscles.length, 10);
  assert.ok(report.pushSets > 0 && report.pullSets > 0);
  assert.ok(report.upperSets > 0 && report.lowerSets > 0);
  assert.ok(report.nextTraining, "expected next training slot");
  assert.ok(report.insights.length > 0, "expected plain-Russian insights");
});

test("analyzeProgramSplit falls back to all saved routines when none are scheduled", () => {
  const unscheduled = {
    ...TrainingProgram.empty(),
    name: "Свободный день верха",
    days: [],
    exercises: [
      { ...makeExerciseEntry("bench"), sets: makeSets(4, 80, 8) },
      { ...makeExerciseEntry("row-bent-bar"), sets: makeSets(4, 70, 10) },
    ],
  };

  const report = analyzeProgramSplit([unscheduled], [], "2026-11-10");
  assert.equal(report.scope, "all");
  assert.equal(report.hasScheduled, false);
  assert.equal(report.totalWeeklySets, 8);
  assert.equal(report.nextTraining?.routine.name, "Свободный день верха");
});

test("analyzeRoutineDraft computes live ETA, top muscles, and high-volume/duplicate warnings", () => {
  const heavy = {
    ...TrainingProgram.empty(),
    name: "Марафон",
    restSeconds: 180,
    exercises: [
      { ...makeExerciseEntry("bench"), sets: makeSets(10, 80, 8) },
      { ...makeExerciseEntry("bench"), sets: makeSets(10, 70, 10) },
      { ...makeExerciseEntry("squat"), sets: makeSets(8, 100, 6) },
    ],
  };

  const telemetry = analyzeRoutineDraft(heavy, []);
  assert.equal(telemetry.exerciseCount, 3);
  assert.equal(telemetry.workingSets, 28);
  assert.ok(telemetry.expectedMin > 60);
  assert.ok(telemetry.topMuscles.some((m) => m.muscle === "chest"));
  assert.ok(
    telemetry.warnings.some((w) => w.includes("28 рабочих подходов")),
    "expected high-volume warning",
  );
  assert.ok(
    telemetry.warnings.some((w) => w.includes("повторяющиеся упражнения")),
    "expected duplicate exercise warning",
  );
});

test("routineMatchesFilter filters by schedule, search query, and target muscle", () => {
  const [upper, lower] = TrainingProgram.starter("split");
  assert.equal(routineMatchesFilter(upper, "scheduled", "", "all"), true);
  assert.equal(routineMatchesFilter(upper, "unscheduled", "", "all"), false);
  assert.equal(routineMatchesFilter(upper, "all", "жим", "all"), true);
  assert.equal(routineMatchesFilter(lower, "all", "", "quads"), true);
  assert.equal(routineMatchesFilter(upper, "all", "", "quads"), false);
  assert.equal(formatDurationCompact(135), "~2 ч 15 м");
  assert.equal(formatDurationCompact(45), "~45 мин");
  assert.equal(TEMPLATE_GALLERY.length, 7);
});

test("buildRoutineFromAiDay resolves catalog exercises into a save-ready Tyaga Routine", () => {
  const ids = resolveExerciseIdsByName(["Жим штанги лёжа", "Тяга верхнего блока"]);
  assert.ok(ids.length >= 2);

  const built = buildRoutineFromAiDay({
    name: "Верх A · от ИИ-коуча",
    days: [0, 3],
    restSeconds: 120,
    exercises: [
      { name: "Жим штанги лёжа", sets: 4, repMin: 6, repMax: 8 },
      { name: "Тяга верхнего блока", sets: 3, repMin: 8, repMax: 10 },
    ],
  });

  assert.equal(built.matchedCount, 2);
  assert.deepEqual(built.routine.days, [0, 3]);
  assert.equal(built.routine.exercises.length, 2);
  assert.equal(built.routine.exercises[0].sets.length, 4);
  assert.equal(built.routine.exercises[0].repMin, 6);
  assert.equal(built.routine.exercises[0].repMax, 8);
  assert.doesNotThrow(() => TrainingProgram.validateRanges(built.routine));
});
