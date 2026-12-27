import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import BiomechanicalAgentPanel from "../src/components/BiomechanicalAgentPanel";
import { LaidDupSchedule } from "../src/components/LaidDupScheduleModal";
import LaidWeekOrderEditor from "../src/components/LaidWeekOrderEditor";
import SessionInsights from "../src/components/SessionInsights";
import StrengthForecastCard from "../src/components/StrengthForecastCard";
import WorkoutView from "../src/components/WorkoutView";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { ExerciseAlternativesFinder } from "@tyaga-app/core/domain/ExerciseAlternatives";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { PeriodizationRules } from "@tyaga-app/core/domain/PeriodizationRules";
import { SmartCoach } from "@tyaga-app/core/domain/SmartCoach";
import { WorkoutPreview } from "@tyaga-app/core/domain/WorkoutPreview";
import { EXERCISES } from "@tyaga-app/core/lib/catalog";
import { newDraft } from "@tyaga-app/core/lib/draft";
import { DEFAULT_SETTINGS, exerciseById, makeWorkout } from "@tyaga-app/core/lib/model";
import type { AccountProfile } from "@tyaga-app/core/lib/account";
import type { LaidMaxes, Routine, Workout } from "@tyaga-app/core/lib/types";

function withMockStorage(run: (store: Map<string, string>) => void) {
  const orig = (globalThis as { localStorage?: unknown }).localStorage;
  const map = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
  try {
    run(map);
  } finally {
    if (orig === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = orig;
  }
}

const MAXES: LaidMaxes = { squat: 140, bench: 100, deadlift: 160, ohp: 80 };

function doneSetWorkout(
  id: string,
  date: string,
  items: Array<{ exerciseId: string; weight: number; reps: number; rir?: number | null }>,
): Workout {
  const w = makeWorkout(items.map((x) => x.exerciseId), [], "UTC", true);
  w.id = id;
  w.date = date;
  w.exercises = w.exercises.map((e, idx) => ({
    ...e,
    sets: [
      {
        id: `${id}-${idx}-0`,
        weight: items[idx].weight,
        reps: items[idx].reps,
        rir: items[idx].rir === undefined ? 2 : items[idx].rir,
        warmup: false,
        done: true,
      },
    ],
  }));
  return w;
}

test("Account-scoped BiomechanicsProfileStore propagates through WorkoutPreview, SessionInsights, and StrengthForecastCard", () => {
  withMockStorage(() => {
    const accountId = "acc-ll-check";
    BiomechanicsProfileStore.save({ longLevers: true, biacromialCm: 42 }, undefined, accountId);

    // 1. WorkoutPreview.analyze honors accountId -> longLevers axial multiplier (1.2x on squat)
    const plannedSquat = makeWorkout(["squat"], [], "UTC", true);
    plannedSquat.exercises[0].sets = Array.from({ length: 5 }, (_, i) => ({
      id: `sq-${i}`,
      weight: 100,
      reps: 5,
      rir: 2,
      warmup: false,
      done: false,
    }));
    const previewAcc = WorkoutPreview.analyze(plannedSquat, [], "2026-11-28", "UTC", { accountId });
    const previewPlain = WorkoutPreview.analyze(plannedSquat, [], "2026-11-28", "UTC", { isLongLimbed: false });
    assert.ok(
      previewAcc.axialAfter > previewPlain.axialAfter,
      `Expected account-scoped longLevers to raise axialAfter (${previewAcc.axialAfter} > ${previewPlain.axialAfter})`,
    );

    // 3. SessionInsights honors account.id for longLevers in DeloadEngine.evaluateV2
    const account: AccountProfile = {
      id: accountId,
      email: "ll@test.local",
      displayName: "Атлет",
      timeZone: "UTC",
      bodyMassKg: 80,
      revision: 1,
      createdAt: "2026-01-01T00:00:00Z",
    };
    const sqHistory = Array.from({ length: 4 }, (_, i) => {
      const w = doneSetWorkout(`sq-${i}`, `2026-11-${20 + i}`, [{ exerciseId: "squat", weight: 130, reps: 5, rir: 1 }]);
      w.exercises[0].sets = Array.from({ length: 4 }, (_, j) => ({
        id: `s-${i}-${j}`,
        weight: 130,
        reps: 5,
        rir: 1,
        warmup: false,
        done: true,
      }));
      return w;
    });
    const insightsHtmlLL = renderToStaticMarkup(
      createElement(SessionInsights, {
        workout: sqHistory[3],
        settings: DEFAULT_SETTINGS,
        account,
        allWorkouts: sqHistory,
      }),
    );
    const insightsHtmlStd = renderToStaticMarkup(
      createElement(SessionInsights, {
        workout: sqHistory[3],
        settings: DEFAULT_SETTINGS,
        account: { ...account, id: "acc-other" },
        allWorkouts: sqHistory,
      }),
    );
    assert.notEqual(insightsHtmlLL, insightsHtmlStd, "SessionInsights must reflect account-scoped longLevers axial scaling");

    // 4. Anthropometry affects load estimates, but not official DOTS.
    const benchHistory = [
      doneSetWorkout("b1", "2026-10-01", [{ exerciseId: "bench", weight: 90, reps: 5, rir: 2 }]),
      doneSetWorkout("b2", "2026-11-20", [{ exerciseId: "bench", weight: 95, reps: 5, rir: 2 }]),
    ];
    const forecastHtml = renderToStaticMarkup(
      createElement(StrengthForecastCard, {
        accountId,
        workouts: benchHistory,
        timeZone: "UTC",
        weighIns: [{ date: "2026-10-01", weightKg: 80 }],
      }),
    );
    assert.doesNotMatch(forecastHtml, /при длинных рычагах|рычаги ≈/i);

    // 5. BiomechanicalAgentPanel accepts accountId without crashing and passes longLevers
    const agentHtml = renderToStaticMarkup(
      createElement(BiomechanicalAgentPanel, { accountId, initialQuery: "bench" }),
    );
    assert.ok(agentHtml.length > 0);
  });
});

test("DUP v2 catalogSlots, withSubstitutions, SmartCoach painFlags & LaidDupSchedule handle trap-bar, disabled deloads & day names", () => {
  withMockStorage(() => {
    // 1. catalogSlots on v2 maps legs2/legs1 to squat and pull1 trap-bar to deadlift
    const v2Slots = LaidDupPlan.catalogSlots(true, undefined, "v2");
    const trapSlot = v2Slots.find((s) => s.originalId === "trap-bar-deadlift");
    assert.equal(trapSlot?.lift, "deadlift", `Expected v2 trap-bar slot lift='deadlift', got ${trapSlot?.lift}`);
    assert.equal(LaidDupPlan.liftForDay("legs2"), "squat");

    // 2. withSubstitutions preserves disabled week 7 deload on v2
    const v2 = LaidDupPlan.routines({
      version: "v2",
      maxes: MAXES,
      extras: true,
      light: true,
      startMonday: "2026-10-05",
    });
    const noDeload = LaidDupPlan.withDeloadWeek(v2, 6, false);
    const subbedOnWeek7 = LaidDupPlan.withSubstitutions(noDeload, { lateral: "lateral-cable-single" }, { fromWeek: 6 });
    assert.equal(subbedOnWeek7[0].periodization?.deloadWeeks, undefined);
    assert.equal(PeriodizationRules.check(subbedOnWeek7[0].periodization!).ok, true);
    const push1OnW7 = subbedOnWeek7.find((r) => r.periodization!.day === "push1")!;
    assert.equal(push1OnW7.exercises[0].sets.length, 4, "Normal v2 push1 keeps 4 sets (1 heavy + 3 work)");

    // 3. SmartCoach uses liftLabel and suppresses weight increases on v2 pain-flagged lifts
    const v2WithPain: Routine[] = v2.map((r) => ({
      ...r,
      periodization: { ...r.periodization!, painFlags: ["deadlift", "ohp"] },
    }));
    const trapHist = doneSetWorkout("dl-1", "2026-11-26", [{ exerciseId: "trap-bar-deadlift", weight: 140, reps: 8, rir: 2 }]);
    const nonLaidRoutine: Routine = {
      id: "r-ddp",
      name: "DDP",
      notes: "",
      days: [0],
      exercises: [
        {
          exerciseId: "trap-bar-deadlift",
          repMin: 6,
          repMax: 8,
          sets: [{ id: "s1", weight: 140, reps: 8, rir: 2, warmup: false, done: false }],
        },
      ],
      restSeconds: 120,
      progression: "double",
      repMin: 6,
      repMax: 8,
      incrementKg: 2.5,
      revision: 1,
    };
    const coach = SmartCoach.analyze([trapHist], [...v2WithPain, nonLaidRoutine], "2026-11-28", "UTC", new Date("2026-11-28T12:00:00Z"), "u1");
    assert.ok(
      coach.painFlagsSummary.names.some((n) => /станов/i.test(n)),
      `Expected v2 deadlift painFlag label, got ${JSON.stringify(coach.painFlagsSummary.names)}`,
    );
    assert.equal(
      coach.v2.weightIncreaseRecommendations.some((r) => r.exerciseId === "trap-bar-deadlift"),
      false,
      "v2 painFlag on deadlift must block trap-bar-deadlift weight increase recommendation",
    );

    // 4. LaidDupSchedule composition uses v2 main lift label for Pull 1 & Pull 2
    const schedHtml = renderToStaticMarkup(
      createElement(LaidDupSchedule, {
        cycle: v2,
        workouts: [],
        today: "2026-10-07",
        busy: false,
        onClose: () => {},
        onEditDays: () => {},
        onEditSubstitutions: () => {},
        onUpdate: () => {},
        onRecalc: () => {},
      }),
    );
    assert.match(schedHtml, /Тяга 1/);
    assert.match(schedHtml, /Тяга 2/);
  });
});

test("LaidWeekOrderEditor keeps unique rest keys while preserving data-slot='rest' for selectors", () => {
  const html = renderToStaticMarkup(
    createElement(LaidWeekOrderEditor, {
      slots: ["legs1", "push1", "pull1", null, "push2", "legs2", null],
      onChange: () => {},
    }),
  );
  const restDataSlots = html.match(/data-slot="rest"/g) ?? [];
  assert.equal(restDataSlots.length, 2, "Rest rows must use data-slot='rest' even with multiple rest days");
});

test("ExerciseAlternativesFinder excludes unrelated primary zones when anatomical movers exist and flags zone-only fallbacks", () => {
  const rearDelt = exerciseById("rear-delt-fly")!;
  const rearAlts = ExerciseAlternativesFinder.findAlternatives(rearDelt, EXERCISES, 22);
  const rearIds = rearAlts.map((a) => a.exercise.id);
  assert.ok(rearIds.includes("facepull-er"));
  for (const wrong of ["ohp", "ohp-bar", "push-press", "shoulder-press-machine", "lateral", "lateral-cable-single"]) {
    assert.equal(rearIds.includes(wrong), false, `rear-delt-fly must not recommend ${wrong} as alternative`);
  }

  const backExt = exerciseById("back-extension")!;
  const backIds = ExerciseAlternativesFinder.findAlternatives(backExt, EXERCISES, 22).map((a) => a.exercise.id);
  assert.ok(backIds.includes("deadlift-bar"));
  for (const wrong of ["lat-pulldown", "row", "db-row", "pullup", "shrug-bar"]) {
    assert.equal(backIds.includes(wrong), false, `back-extension must not recommend ${wrong} as alternative`);
  }

  const lat = exerciseById("lateral")!;
  const latIds = ExerciseAlternativesFinder.findAlternatives(lat, EXERCISES, 22).map((a) => a.exercise.id);
  assert.equal(latIds.includes("rear-delt-fly"), false);
  assert.equal(latIds.includes("facepull-er"), false);

  const woodchopper = exerciseById("woodchopper-cable")!;
  const woodAlts = ExerciseAlternativesFinder.findAlternatives(woodchopper, EXERCISES, 22);
  assert.ok(woodAlts.length > 0 && woodAlts.every((a) => a.matchKind === "zone"));

  // Ensure WorkoutView reads account-scoped JointPainStore and BiomechanicsProfileStore
  withMockStorage(() => {
    const now = Date.now();
    const accountId = "acc-wv-1";
    JointPainStore.setZoneStatus("shoulder_anterior", 2, false, now, undefined, accountId);
    BiomechanicsProfileStore.save({ longLevers: true, biacromialCm: 42 }, undefined, accountId);
    assert.equal(JointPainStore.read(undefined, now).length, 0);
    assert.equal(JointPainStore.read(undefined, now, accountId).length, 1);

    const draft = newDraft(makeWorkout(["bench"], [], "UTC"));
    const htmlWithAccount = renderToStaticMarkup(
      createElement(WorkoutView, {
        commitSet: () => "saved" as const,
        canEdit: () => true,
        draft,
        update: () => {},
        settings: DEFAULT_SETTINGS,
        history: [],
        saving: false,
        error: "",
        persistence: "saved",
        onPick: () => {},
        onSave: () => {},
        onDiscard: () => {},
        onExport: () => {},
        onMinimize: () => {},
        onOpenTogether: () => {},
        accountId,
      }),
    );
    assert.match(htmlWithAccount, /lever-cue/, "WorkoutView must render account-scoped long-lever cue");
    assert.match(htmlWithAccount, /wv-jg-banner/, "WorkoutView must render account-scoped JointGuard pain banner");
  });
});
