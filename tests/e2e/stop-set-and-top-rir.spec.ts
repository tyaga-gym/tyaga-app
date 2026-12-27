import { expect, test } from "@playwright/test";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { makeSets, makeWorkout } from "@tyaga-app/core/lib/model";
import type { Workout } from "@tyaga-app/core/lib/types";
import { nav, round01Fixture } from "./fixtures/round01";

test("DUP v2 top-set optional RIR picker records explicit RIR and saving without RIR never fabricates it", async ({ page }) => {
  const cycle = LaidDupPlan.routines({
    version: "v2",
    maxes: { squat: 100, bench: 108, deadlift: 140, ohp: 60 },
    extras: true,
    light: true,
    startMonday: "2026-11-09",
  });
  await round01Fixture(page, { routines: cycle });

  await nav(page, "Программы").click();
  await page.locator("details.laid-routines-disclosure").first().evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await page
    .locator("article.routine-card")
    .filter({ has: page.getByRole("heading", { name: cycle[1].name, exact: true }) })
    .getByRole("button", { name: "Начать", exact: true })
    .click();

  const top = page.locator(".set-row-wrapper").filter({
    has: page.getByLabel("Жим штанги лёжа, подход 1, вес", { exact: true }),
  });
  await top.getByRole("button", { name: /Отметить выполненным/ }).click();

  const rirPicker = top.getByRole("combobox", { name: "Фактический RIR топ-сета: Жим штанги лёжа, подход 1" });
  await expect(rirPicker).toHaveValue("");

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(rirPicker).toBeVisible();
  const baseOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(baseOverflow).toBeLessThanOrEqual(1);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expect(rirPicker).toBeVisible();
  const contextOverflow = await top.locator(".v2-set-context").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(contextOverflow).toBeLessThanOrEqual(1);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
  await page.setViewportSize({ width: 390, height: 844 });

  await rirPicker.selectOption("3");
  await expect(rirPicker).toHaveValue("3");
  await rirPicker.selectOption("");
  await expect(rirPicker).toHaveValue("");

  const sentWithoutRir = page.waitForRequest((req) => req.method() === "PUT" && req.url().endsWith("/api/workouts"));
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).click();
  const savedWithoutRir = (await sentWithoutRir).postDataJSON() as Workout;
  const savedTop = savedWithoutRir.exercises.find((e) => e.exerciseId === "bench")!.sets[0];
  expect(savedTop.rir).toBeNull();
  expect(savedTop.laidV2?.rirSource).toBeUndefined();
});

test("Intra-session Stop-Set marks dropped future set with droppedBy='stop_set' and explains it in workout and history", async ({ page }) => {
  const base = makeWorkout(["bench"]);
  const bench = base.exercises[0];
  bench.sets = [
    { id: "w-1", weight: 60, reps: 5, rir: null, warmup: true, done: false },
    ...makeSets(3, 100, 5, 2),
  ];
  const routine = {
    id: "r-stop-set",
    name: "Жим Stop-Set",
    notes: "",
    days: [1],
    exercises: [bench],
    restSeconds: 90,
    progression: "double" as const,
    repMin: 5,
    repMax: 8,
    incrementKg: 2.5,
    revision: 1,
  };
  await round01Fixture(page, { routines: [routine] });

  await nav(page, "Программы").click();
  await page
    .locator("article.routine-card")
    .filter({ has: page.getByRole("heading", { name: "Жим Stop-Set", exact: true }) })
    .getByRole("button", { name: "Начать", exact: true })
    .click();

  // Complete warmup and miss target reps on first working set to trigger severe_drop + Stop-Set
  const warmupRow = page.locator(".set-row-wrapper").filter({
    has: page.getByLabel("Жим штанги лёжа, подход 1, вес", { exact: true }),
  });
  await warmupRow.getByRole("button", { name: /Отметить выполненным/ }).click();

  const firstWorking = page.locator(".set-row-wrapper").filter({
    has: page.getByLabel("Жим штанги лёжа, подход 2, вес", { exact: true }),
  });
  await firstWorking.getByLabel("Жим штанги лёжа, подход 2, повторы", { exact: true }).fill("2");
  await firstWorking.getByLabel("Жим штанги лёжа, подход 2, RIR", { exact: true }).fill("0");
  await firstWorking.getByRole("button", { name: /Отметить выполненным/ }).click();

  const bar = page.locator(".intra-autoreg-bar.status-severe_drop");
  await expect(bar).toContainText("убрать 1 подход");
  await bar.getByRole("button", { name: "Применить" }).click();

  await expect(page.locator(".set-dropped-stop-set")).toContainText("снят (Stop-Set)");
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.locator(".main-content")).toHaveCSS("margin-left", "0px");
  const stopSetBaseOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(stopSetBaseOverflow).toBeLessThanOrEqual(1);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await expect(page.locator(".set-dropped-stop-set")).toBeVisible();
  const stopSetElOverflow = await page.locator(".set-dropped-stop-set").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(stopSetElOverflow).toBeLessThanOrEqual(1);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
  await page.setViewportSize({ width: 390, height: 844 });

  const secondWorking = page.locator(".set-row-wrapper").filter({
    has: page.getByLabel("Жим штанги лёжа, подход 3, вес", { exact: true }),
  });
  await secondWorking.getByRole("button", { name: /Отметить выполненным/ }).click();

  const sent = page.waitForRequest((req) => req.method() === "PUT" && req.url().endsWith("/api/workouts"));
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).click();
  const saved = (await sent).postDataJSON() as Workout;
  const savedSets = saved.exercises[0].sets;
  expect(savedSets.map((s) => [s.warmup, s.done, s.droppedBy ?? null])).toEqual([
    [true, true, null],
    [false, true, null],
    [false, true, null],
    [false, false, "stop_set"],
  ]);

  await nav(page, "История").click();
  await page.getByTestId("session-item").filter({ hasText: "Жим Stop-Set" }).click();
  const exercise = page.getByRole("dialog").locator(".detail-exercise").filter({
    has: page.getByRole("heading", { name: "Жим штанги лёжа", exact: true }),
  });
  await expect(exercise.getByText("Снято по Stop-Set: 1 подх.", { exact: true })).toBeVisible();
  await expect(exercise.locator(".detail-set.is-warmup")).toHaveCount(1);
  await expect(exercise.locator(".detail-set:not(.is-warmup)")).toHaveCount(2);
});
