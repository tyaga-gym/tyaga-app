import { expect, test } from "@playwright/test";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test("empty journal reports no readiness instead of certifying healthy muscles", async ({ page }) => {
  const fixture = await round01Fixture(page);
  const today = page.getByRole("region", { name: "Готовность мышц", exact: true });
  await expect(today).toContainText(/нет данных/i);
  await today.locator("summary").click();
  await expect(today).not.toContainText("100%");

  await nav(page, "Прогресс").click();
  await page.getByText("Дополнительный анализ", { exact: true }).click();
  const fatigue = page.getByRole("region", { name: "Контроль усталости" });
  await expect(fatigue).toContainText("Нет недавних записей");
  await expect(fatigue).not.toContainText("ЦНС");
  const groups = page.getByRole("region", { name: "Готовность 12 мышечных групп" });
  await expect(groups).toContainText(/нет данных/i);
  await expect(groups).not.toContainText("100%");
  expect(fixture.errors).toEqual([]);
});

test("ordinary bench: Today and coach show the same chest and triceps indices and the time of the entry", async ({ page }) => {
  const bench = doneWorkout("Жим", "2026-11-10", [["bench", 80, 8, 3]]);
  bench.createdAt = "2026-11-10T12:00:00Z";
  bench.exercises[0].sets.forEach((s) => { s.rir = 2; });
  await round01Fixture(page, { workouts: [bench] });
  const today = page.getByRole("region", { name: "Недавняя нагрузка на мышцы", exact: true });
  await today.locator("summary").click();
  const chest = today.locator(".readiness-tile").filter({ hasText: "Грудь" });
  await expect(chest).toContainText("19,5 усл. ед.");
  await expect(chest).toContainText("прямые: 3");
  await expect(chest).toContainText("Из индекса: в растяжении 19,5 усл. ед. (по каталогу)");
  await expect(today.locator(".readiness-tile").filter({ hasText: "Трицепс" })).not.toContainText("в растяжении");
  await expect(chest).toContainText("менее часа назад");
  await expect(today.locator(".readiness-tile").filter({ hasText: "Трицепс" })).toContainText("8,8 усл. ед.");
  await nav(page, "Прогресс").click();
  await page.getByText("Дополнительный анализ", { exact: true }).click();
  const fatigue = page.getByRole("region", { name: "Контроль усталости" });
  await expect(fatigue).toContainText(/не измерение/i);
  await expect(fatigue).toContainText("Осевая нагрузка");
  const groups = page.getByRole("region", { name: "Готовность 12 мышечных групп" });
  await expect(groups.locator(".coach-readiness-chip").filter({ hasText: "Грудь" })).toContainText(/\d+%/);
  await expect(groups.locator(".coach-readiness-chip").filter({ hasText: "Икры" })).toContainText("Нет данных");
});

test("Smart Coach warns when most recent working sets lack explicit RIR and preserves pain-flag banner", async ({ page }) => {
  const workout = doneWorkout("Жим", "2026-11-09", [["bench", 80, 6, 3]]);
  workout.exercises = workout.exercises.map((exercise) => ({
    ...exercise,
    sets: [
      ...exercise.sets,
      { ...exercise.sets[0], id: "missing-rir-fourth-set" },
    ].map((set) => ({ ...set, rir: null })),
  }));
  const cycle = LaidDupPlan.routines({
    version: "v2",
    maxes: { squat: 120, bench: 100, deadlift: 150, ohp: 65 },
    extras: true,
    light: false,
    startMonday: "2026-11-09",
    painFlags: ["deadlift"],
  });
  await round01Fixture(page, { workouts: [workout], routines: cycle });
  await nav(page, "Прогресс").click();
  await page.getByText("Дополнительный анализ", { exact: true }).click();

  const painBanner = page.locator(".coach-pain-banner", { hasText: "Ограничения (боль)" });
  await expect(painBanner).toBeVisible();
  await expect(painBanner).toContainText(/Становая/i);

  const warning = page.getByRole("status", { name: "Покрытие RIR" });
  await expect(warning).toContainText("Мало замеров RIR");
  await expect(warning).toContainText("0 из 4");
});
