import { expect, test } from "@playwright/test";
import { doneWorkout, mark, nav, round01Fixture, startWith } from "./fixtures/round01";
import { clipped, smallTargets } from "./fixtures/touch";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, locale: "ru-RU", timezoneId: "Europe/Saratov" });

test("Итоги: сверка каждой строки, совпадающий тоннаж, недельная цель и личная оценка", async ({ page }) => {
  const bench = "Жим штанги лёжа";
  const a = doneWorkout("Вчера", "2026-11-09", [["bench", 80, 8, 3], ["squat", 100, 8, 1]]);
  a.exercises[0].sets[1].reps = 7;
  a.exercises[0].sets[2].reps = 6;
  a.exercises[0].sets[2].laidV2 = { rest: { source: "measured", sameSeconds: 115 } };
  const app = await round01Fixture(page, { workouts: [a] });
  await startWith(page, bench);
  for (const [i, reps] of [8, 8, 7].entries()) {
    await page.getByLabel(`${bench}, подход ${i + 1}, вес`, { exact: true }).fill("80");
    await page.getByLabel(`${bench}, подход ${i + 1}, повторы`, { exact: true }).fill(String(reps));
    await mark(page, i + 1, bench);
  }
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  const summary = page.getByRole("region", { name: "Итоги тренировки" });
  await summary.locator(".session-compare > summary").press("Enter");
  await expect(summary).toContainText("+160 кг");
  await expect(summary.getByRole("heading", { name: "Следующий шаг" })).toBeVisible();
  await summary.getByRole("button", { name: "По подходам" }).tap();
  const sets = summary.locator(".session-pairs li");
  await expect(sets).toHaveCount(3);
  await expect(sets.nth(1)).toContainText("+1 повт.");
  await expect(sets.last()).toContainText("отдых 115 с");
  await summary.locator(".insights-more > summary").tap();
  await expect(summary.locator(".session-load-row").filter({ hasText: "Грудь" })).toContainText("За неделю: 6");
  const low = summary.getByRole("button", { name: "2 из 5 · Тяжело" });
  await low.tap();
  await expect(low).toHaveAttribute("aria-pressed", "true");
  await expect(summary.locator(".session-advice")).toContainText(/Тренировка далась тяжело|Прибавку пока не предлагаем/);
  expect(await smallTargets(page)).toEqual([]);
  expect(await clipped(page, ".session-pairs")).toEqual({ overlaps: [], wide: [] });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await summary.getByRole("button", { name: "Скрыть итог" }).tap();
  await expect(summary).toHaveCount(0);
  await page.getByTestId("session-item").first().tap();
  await page.locator(".detail-insights > summary").tap();
  await page.locator(".insights-more > summary").tap();
  await expect(low).toHaveAttribute("aria-pressed", "true");
  await summary.getByRole("button", { name: "Убрать оценку" }).tap();
  await expect(low).toHaveAttribute("aria-pressed", "false");
  expect(app.savedBodies).toHaveLength(1);
  expect(app.errors).toEqual([]);
});

test("Свободный жим: измеряем отдых до старта, а не до галочки; отмена сбрасывает паузу", async ({ page }) => {
  const bench = "Жим штанги лёжа";
  const app = await round01Fixture(page, { workouts: [] });
  await startWith(page, bench);
  const start = page.getByRole("button", { name: `Начать подход: ${bench}, подход 2`, exact: true });
  await expect(start).toHaveCount(0);
  await mark(page, 1, bench, "80", "8");
  const at = (seconds: number) => page.clock.setFixedTime(new Date(Date.parse("2026-11-10T12:00:00Z") + seconds * 1000));
  await at(65);
  await start.tap();
  await page.getByRole("button", { name: "Отменить начало" }).tap();
  await at(86);
  await start.tap();
  await at(115);
  await mark(page, 2, bench, "80", "7");
  await at(239);
  await mark(page, 3, bench, "80", "6");
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  const summary = page.getByRole("region", { name: "Итоги тренировки" });
  await summary.locator(".insights-more > summary").tap();
  await expect(summary).toContainText("Средняя пауза: 86 с · 1 замер");
  expect(app.savedBodies).toHaveLength(1);
  expect(app.errors).toEqual([]);
});

test("Прогресс: закрытая неделя не захватывает сегодняшний жим, периоды 30/90 дней", async ({ page }) => {
  const w = doneWorkout("Отчёт", "2026-11-08", [["bench", 70, 9, 2]]);
  w.exercises[0].sets[1].laidV2 = { rest: { source: "measured", sameSeconds: 95 } };
  const app = await round01Fixture(page, { workouts: [
    doneWorkout("Текущая неделя", "2026-11-10", [["bench", 70, 14, 2]]), w,
    doneWorkout("Ранее", "2026-11-01", [["bench", 70, 8, 2]]),
  ] });
  await page.evaluate(id => localStorage.setItem(`tyaga-session-feel-v1:round01-user:${id}`, "4"), w.id);
  await nav(page, "Прогресс").tap();
  await page.getByText("Недельный отчёт", { exact: true }).tap();
  const table = page.getByRole("table", { name: "Сравнение недель" });
  await expect(table).toBeVisible();
  await expect(table).toContainText("95 с");
  await expect(table).toContainText("4 из 5");
  await page.getByRole("button", { name: "Сопоставимые серии" }).tap();
  const series = page.locator(".week-in-review .review-series").first();
  await expect(series).toContainText("16 повт.");
  await expect(series).toContainText("18 повт.");
  await expect(series).not.toContainText("28 повт.");
  for (const [days, start] of [[30,"2026-10-12"],[90,"2026-08-13"]] as const) {
    await page.getByRole("group", { name: "Период прогресса" }).getByRole("button", { name: `${days} дней` }).tap();
    await expect(page.locator(".overview-period time").first()).toHaveAttribute("datetime", start);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await series.getByRole("button").first().tap();
  const strength = page.getByRole("tabpanel", { name: "Сила" });
  for (const days of [30, 90]) {
    const period = strength.getByRole("button", { name: `${days} дней`, exact: true });
    await period.tap();
    await expect(period).toHaveAttribute("aria-pressed", "true");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(app.errors).toEqual([]);
});
