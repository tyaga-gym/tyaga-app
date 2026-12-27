import assert from "node:assert/strict";
import test from "node:test";
import { exerciseById, makeExerciseEntry, makeSets } from "@tyaga-app/core/lib/model";
import {
  computeLiveSetTelemetry,
  describeRir,
  formatPlatesPerSide,
  restChronographState,
} from "../src/features/workout/gymTelemetry";

test("computeLiveSetTelemetry computes live e1RM, barbell plates per side, RIR zone, and exercise volume", () => {
  const benchDef = exerciseById("bench");
  const entry = {
    ...makeExerciseEntry("bench"),
    sets: [
      { ...makeSets(1, 85, 6)[0], rir: 2, done: true },
      { ...makeSets(1, 85, 6)[0], rir: 1, done: false },
      { ...makeSets(1, 85, 6)[0], rir: 0, done: false },
    ],
  };

  const t = computeLiveSetTelemetry(entry, entry.sets[1], benchDef, { barWeightKg: 20 });
  assert.equal(t.isBarbell, true);
  assert.ok(t.liveE1rmKg && t.liveE1rmKg > 95, "expected realistic e1RM > 95 kg for 85x6@RIR1");
  assert.equal(t.setVolumeKg, 510);
  assert.equal(t.exerciseDoneSets, 1);
  assert.equal(t.exerciseTotalSets, 3);
  assert.equal(t.exerciseProgressPct, 33);
  assert.equal(t.exerciseDoneVolumeKg, 510);
  assert.deepEqual(t.platesPerSide, [25, 5, 2.5]);
  assert.equal(t.platesLabel, "25 + 5 + 2,5");
  assert.deepEqual(t.rirMeta, { value: 1, label: "Тяжело", tone: "hard" });
});

test("formatPlatesPerSide collapses duplicate plates cleanly", () => {
  assert.equal(formatPlatesPerSide([20, 20, 5, 2.5]), "2×20 + 5 + 2,5");
  assert.equal(formatPlatesPerSide([]), null);
});

test("describeRir maps 0..4 to plain Russian effort zones", () => {
  assert.equal(describeRir(0)?.tone, "max");
  assert.equal(describeRir(2)?.label, "Рабочий");
  assert.equal(describeRir(null), null);
});

test("restChronographState computes ring ratio and urgency phase", () => {
  assert.deepEqual(restChronographState(8, 120, false).urgency, "urgent");
  assert.deepEqual(restChronographState(20, 120, false).urgency, "soon");
  assert.deepEqual(restChronographState(60, 120, false), { ratio: 0.5, urgency: "calm" });
  assert.deepEqual(restChronographState(5, 120, true).urgency, "calm");
});
