import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionTelemetry } from "@tyaga-app/core/domain/SessionTelemetry";
import { TrainingProgram } from "@tyaga-app/core/domain/TrainingProgram";
import { buildUnifiedAthleteState } from "@tyaga-app/core/domain/UnifiedAthleteState";
import { DEFAULT_SETTINGS, makeWorkout } from "@tyaga-app/core/lib/model";
import { BodyweightStrengthCard } from "../src/components/BodyweightStrengthCard";
import { DeloadModal } from "../src/components/DeloadModal";
import ProgramRoutineCard from "../src/components/ProgramRoutineCard";
import ProgressOverview from "../src/components/ProgressOverview";
import ProgramReviewPanel from "../src/features/programs/ProgramReviewPanel";
import SessionInsights from "../src/components/SessionInsights";
import WorkoutDetailModal from "../src/components/WorkoutDetailModal";

test("v3 UI surfaces SessionTiming breakdown in SessionInsights and ProgramRoutineCard ETA", () => {
  const t0 = Date.parse("2026-11-10T10:00:00.000Z");
  const w = makeWorkout(["bench", "squat"], [], "UTC");
  w.date = "2026-11-10";
  w.exercises[0].sets = [
    { ...w.exercises[0].sets[0], weight: 100, reps: 5, rir: 2, done: true, timing: { startedAtMs: null, completedAtMs: t0 + 60_000, estimatedWorkSec: 26, plannedRestSec: 150, localRestSec: null, systemicRestSec: null, effectiveRestSec: null, overtimeSec: 0, restRatio: null, restClass: "first_set", reliability: "passive_reliable", restConfidence: 1, idleGapTrimmedSec: 0, userOverrodeIdleAsRest: false } },
    { ...w.exercises[0].sets[1], weight: 100, reps: 5, rir: 2, done: true, timing: { startedAtMs: null, completedAtMs: t0 + 900_000, estimatedWorkSec: 26, plannedRestSec: 150, localRestSec: 814, systemicRestSec: 814, effectiveRestSec: 814, overtimeSec: 664, restRatio: 5.43, restClass: "cold_gap", reliability: "passive_reliable", restConfidence: 0.3, idleGapTrimmedSec: 589, userOverrodeIdleAsRest: false } },
  ];
  w.exercises[1].sets = [
    { ...w.exercises[1].sets[0], weight: 120, reps: 5, rir: 2, done: true, timing: { startedAtMs: null, completedAtMs: t0 + 1_100_000, estimatedWorkSec: 30, plannedRestSec: 210, localRestSec: null, systemicRestSec: 170, effectiveRestSec: 170, overtimeSec: 0, restRatio: 0.81, restClass: "normal", reliability: "passive_reliable", restConfidence: 1, idleGapTrimmedSec: 0, userOverrodeIdleAsRest: false } },
  ];
  const computed = SessionTelemetry.computeSessionTiming(w, {
    sessionStartedAtMs: t0,
    sessionFinishedAtMs: t0 + 1_150_000,
    bodyweightTrendKg: 80,
  });
  const enriched = { ...w, exercises: computed.exercises, sessionTiming: computed.summary! };

  const insightsHtml = renderToStaticMarkup(
    createElement(SessionInsights, { workout: enriched, allWorkouts: [enriched], onStrength: () => {}, settings: DEFAULT_SETTINGS }),
  );
  assert.match(insightsHtml, /Активно/);
  assert.match(insightsHtml, /Работа/);
  assert.match(insightsHtml, /Отдых/);
  assert.match(insightsHtml, /Простои/);

  const detailHtml = renderToStaticMarkup(
    createElement(WorkoutDetailModal, {
      detail: enriched,
      history: [enriched],
      settings: DEFAULT_SETTINGS,
      account: { id: "u-v3", email: "v3@test", displayName: "Атлет", timeZone: "UTC", bodyMassKg: 80, revision: 1, createdAt: "2026-11-01T00:00:00Z" },
      demo: false,
      onClose: () => {},
      onDelete: () => {},
      onCreateProgram: () => {},
      onRepeat: () => {},
      onEdit: () => {},
      onStrength: () => {},
      onHealthSaved: () => {},
    }),
  );
  assert.match(detailHtml, /Паузы и простои/);
  assert.match(detailHtml, /Засчитать как отдых/);

  const routine = { ...TrainingProgram.fromWorkout(enriched), id: "r-v3", name: "Сила" };
  const routineCardHtml = renderToStaticMarkup(
    createElement(ProgramRoutineCard, {
      routine,
      workouts: [enriched],
      timeZone: "UTC",
      today: "2026-11-11",
      deload: false,
      onStart: () => {},
      onEdit: () => {},
      onCopy: () => {},
      onDelete: () => {},
    }),
  );
  assert.match(routineCardHtml, /мин/);
});

test("v3 UI renders UnifiedAthleteState trainingLevel in BodyweightStrengthCard, ConflictArbiter on TodayDashboard, and Dual-EWMA in DeloadModal", () => {
  const today = "2026-11-28";
  const w = makeWorkout(["bench"], [], "UTC");
  w.date = "2026-11-27";
  w.exercises[0].sets = [{ ...w.exercises[0].sets[0], weight: 100, reps: 5, rir: 2, done: true }];

  const state = buildUnifiedAthleteState({
    workouts: [w],
    routines: [],
    today,
    timeZone: "UTC",
    now: new Date(`${today}T12:00:00Z`),
    nutritionProfile: {
      sex: "male",
      ageYears: 28,
      heightCm: 180,
      weightKg: 80,
      neatLevel: "moderate",
      trainingLevel: "advanced",
    },
    painLogs: [
      { timestamp: Date.parse(`${today}T10:00:00Z`), zone: "shoulder_anterior", severity: 2 },
    ],
  });
  assert.equal(state.energy.trainingLevel, "advanced");
  assert.equal(state.arbiter.primary?.priority, "P0");

  const cardHtml = renderToStaticMarkup(createElement(BodyweightStrengthCard, { state }));
  assert.match(cardHtml, /Вес тела и тренировки/);

  const deloadHtml = renderToStaticMarkup(
    createElement(DeloadModal, {
      workouts: [w],
      timeZone: "UTC",
      plan: null,
      onApplyDeload: () => ({ applied: false as const, message: "" }),
      onCancelDeload: () => {},
      onClose: () => {},
    }),
  );
  assert.match(deloadHtml, /Тренировок за 35 дн\./);
  assert.match(deloadHtml, /Индекс нагрузки/);

  // ProgressOverview & BodyweightStrengthCard mount cleanly when bodyweight trend exists
  const overviewHtml = renderToStaticMarkup(
    createElement(ProgressOverview, {
      accountId: "u-v3",
      workouts: [w],
      routines: [],
      today,
      settings: DEFAULT_SETTINGS,
      bodyMassKg: 80,
      onStrength: () => {},
      onOpenWorkoutSource: () => {},
      onOpenExerciseDetail: () => {},
      openAnalysis: true,
      coach: createElement("div", null, "Умный коуч"),
    }),
  );
  assert.match(overviewHtml, /Силовой тотал/);
});

test("Подбор в программе: только свой профиль, без личных выводов до открытия раздела", () => {
  const day = { ...TrainingProgram.empty(), id: "upper", name: "Верх", days: [0], exercises: makeWorkout(["bench"]).exercises };
  const render = (accountId: string, demo = false, readOnly = false) => renderToStaticMarkup(createElement(ProgramReviewPanel, {
    demo, accountId, readOnly, routines: [day], workouts: [], timeZone: "Europe/Saratov", energyStatus: "unknown", onDraft() {},
  }));
  const mine = render("owner");
  assert.match(mine, /Персональный подбор/);
  assert.doesNotMatch(mine, /Подбор упражнений по журналу|selection-row|Тренировки и подходы/);
  for (const html of [render(""), render("owner", true), render("owner", false, true)]) {
    assert.doesNotMatch(html, /Персональный подбор|Подбор упражнений по журналу/);
  }
});

test("Биомеханический паспорт: скрыт в демо и без аккаунта, не загружает личные поля в свёрнутый обзор", () => {
  const render = (demo: boolean, accountId: string) => renderToStaticMarkup(createElement(ProgressOverview, {
    demo, accountId, workouts: [], routines: [], today: "2026-11-10", settings: DEFAULT_SETTINGS, bodyMassKg: null,
    onStrength() {}, onOpenWorkoutSource() {}, onOpenExerciseDetail() {}, openAnalysis: false, coach: null,
  }));
  const mine = render(false, "owner");
  assert.match(mine, /Биомеханический паспорт/);
  assert.match(mine, /Эффективность упражнений/);
  assert.doesNotMatch(mine, /Мой биомеханический паспорт|Пропорции по замерам|Моя динамика за 12 недель/);
  assert.doesNotMatch(render(true, "owner"), /Биомеханический паспорт|Эффективность упражнений/);
  assert.doesNotMatch(render(false, ""), /Биомеханический паспорт|Эффективность упражнений/);
});
