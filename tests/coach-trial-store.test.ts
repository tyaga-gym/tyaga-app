import assert from "node:assert/strict";
import test from "node:test";
import { UserPreferences } from "@tyaga-app/core/domain/UserPreferences";
import type { CoachTrial } from "@tyaga-app/core/domain/CoachTrials";
import { DeviceAccountData } from "../src/lib/deviceAccountData";
import { readTrials, trialKey, updateTrials } from "../src/lib/coachTrialStore";

function storage() {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
}
const choose: CoachTrial = { at: Date.parse("2026-11-10T12:00Z"), chosen: "2026-11-10", routine: "A", exercise: "bench", base: "private-id",
  baseDate: "2026-11-07", revision: 1, count: 3, min: 8, max: 12, change: { kind: "reps", reps: 10, set: 1 },
  first: { date: "2026-11-14", original: "2026-11-14" }, check: { date: "2026-11-21", original: "2026-11-21" } };

test("Личный тренер: чтение ничего не пишет, выбор не попадает в облачные настройки, очистка изолирована", () => {
  const s = storage();
  const read = (id: string) => readTrials(id, s);
  assert.deepEqual(read("a").trials, []);
  assert.equal(s.length, 0);
  assert.equal(updateTrials("a", read("a"), { choose }, s), undefined);
  assert.deepEqual(read("a").trials, [choose]);
  assert.deepEqual(read("b").trials, []);
  assert.doesNotMatch(JSON.stringify(UserPreferences.readLocal("a", s)), /private-id|coach-trials|baseDate/);
  assert.equal(updateTrials("b", read("b"), { choose }, s), undefined);
  assert.deepEqual(DeviceAccountData.installation(s).owners, new Set(["a", "b"]));
  const device = new DeviceAccountData(() => s);
  device.wipeCaches();
  assert.equal(s.length, 2);
  device.purgeOthers("a");
  assert.deepEqual(read("b").trials, []);
  assert.deepEqual(read("a").trials, [choose]);
  device.wipe();
  assert.equal(s.length, 0);
});

test("Повреждение, закрытый доступ, квота, анонимный id и двойное нажатие не стирают память", () => {
  const s = storage();
  const read = () => readTrials("a", s);
  const empty = read();
  for (const raw of ["{", "{}", '[{"at":0}]', "null"]) {
    s.setItem(trialKey("a"), raw);
    assert.ok(read().issue);
    assert.ok(updateTrials("a", read(), { choose }, s));
    assert.equal(s.getItem(trialKey("a")), raw);
  }
  assert.equal(updateTrials("a", read(), "clear", s), undefined);
  const denied = () => { throw new Error("denied"); };
  assert.ok(readTrials("a", { ...s, getItem: denied }).issue);
  assert.ok(updateTrials("a", empty, { choose }, { ...s, setItem: denied }));
  assert.ok(updateTrials("", empty, { choose }, s));
  assert.ok(updateTrials("a:b", empty, { choose }, s));
  assert.equal(s.length, 0);
  assert.equal(updateTrials("a", empty, { choose }, s), undefined);
  assert.ok(updateTrials("a", empty, "clear", s));
  assert.ok(updateTrials("a", read(), { choose }, s));
  assert.ok(updateTrials("a", read(), "clear", { ...s, removeItem: denied }));
  assert.deepEqual(read().trials, [choose]);
  assert.equal(updateTrials("a", read(), { forget: choose.at }, s), undefined);
  assert.equal(s.length, 0);
});

test("Старые наблюдения удаляются только при явной записи, не при просмотре", () => {
  const s = storage();
  const prior = { ...choose, chosen: "2026-01-10", baseDate: "2026-01-07", at: Date.parse("2026-01-10T12:00Z"),
    first: { date: "2026-01-14", original: "2026-01-14" }, check: { date: "2026-01-21", original: "2026-01-21" } };
  const read = () => readTrials("a", s);
  assert.equal(updateTrials("a", read(), { choose: prior }, s), undefined);
  assert.deepEqual(read().trials, [prior]);
  assert.equal(updateTrials("a", read(), { choose }, s), undefined);
  assert.deepEqual(read().trials, [choose]);
});
