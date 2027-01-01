import { expect, test, type Locator, type Page } from "@playwright/test";
import { exerciseById } from "@tyaga-app/core/lib/catalog";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { doneWorkout, mark, nav, round01Fixture, startWith } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", locale: "ru-RU", timezoneId: "Europe/Saratov" });
const name = (id: string) => exerciseById(id)!.name;
const summary = (card: Locator) => card.locator(":scope > summary");
const row = (card: Locator, kind: string) => card.locator(`.pair-row[data-kind="${kind}"]`);
const week = (page: Page) => page.locator(".mv-controls > .pair-journal");
async function openWeek(page: Page) {
  await nav(page, "Прогресс").tap();
  await page.getByRole("tab", { name: "Мышцы", exact: true }).tap();
  const card = week(page);
  await expect(summary(card)).toContainText("Механика упражнений за неделю");
  await summary(card).press("Enter");
  await expect(card.locator(".pair-body")).toBeVisible();
  return card;
}
async function fits(page: Page, card: Locator) {
  for (const zoom of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, zoom);
    expect(await card.evaluate(node => [node, ...node.querySelectorAll("button,summary,p,.pair-evidence,.pair-columns,.pair-kind,.pair-names")]
      .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => `${el.className} ${el.scrollWidth} > ${el.clientWidth}`))).toEqual([]);
    expect(await card.locator("button:visible,summary:visible").evaluateAll(els => els.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width < 44 || r.height < 44 || r.left < -1 || r.right > innerWidth + 1;
    }).map(el => el.outerHTML.slice(0, 110)))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function shot(page: Page, card: Locator, key: string) {
  if (!process.env.PAIR_SHOTS) return;
  await page.setViewportSize({ width: 440, height: 2300 });
  await page.evaluate(() => document.fonts.ready);
  await card.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await card.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await card.screenshot({ path: `../../tyaga-pairs-${key}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Механика за неделю: три типа пар, фильтр RIR и переход к исходной строке без обрезки истории", async ({ page }) => {
  const chest = doneWorkout("Грудь", "2026-11-09", [["bench", 70, 8, 2], ["flat-db-press", 20, 10, 2]]);
  chest.exercises[0].sets[0].rir = 4;
  chest.exercises[0].sets[1].reps = 7;
  chest.exercises[1].sets[1].rir = null;
  const arms = doneWorkout("Руки и ноги", "2026-11-10", [["curl-incline-db", 10, 8, 3], ["curl-preacher-ez", 20, 10, 2], ["legpress", 100, 10, 1], ["hack-squat", 50, 8, 1]]);
  const f = await round01Fixture(page, { workouts: [arms, chest] });
  const card = await openWeek(page);
  await expect(card.getByRole("status")).toHaveText("Рабочих подходов: 11 · Пар: 3");
  await expect(card.locator(".pair-kind")).toHaveText(["Возможный дубль", "Разные условия", "Мало данных"]);
  await shot(page, card, "week");
  const different = card.getByRole("button", { name: "Разные условия 1" });
  await different.tap();
  await expect(different).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".pair-row")).toHaveCount(1);
  await summary(row(card, "different")).press("Space");
  await expect(card.locator(".pair-area b")).toHaveText(["Бицепс · Длиннее", "Бицепс · Короче"]);
  await expect(card).toContainText("плечо за корпусом");
  await fits(page, card);
  await shot(page, card, "contrast");
  await card.getByRole("button", { name: "Мало данных 1" }).tap();
  await summary(row(card, "unknown")).tap();
  await expect(card).toContainText("кривая конкретной машины");
  const filter = page.getByRole("checkbox", { name: "Только RIR ≤ 3" });
  await filter.check();
  await expect(card.getByRole("status")).toHaveText("Рабочих подходов: 9 · RIR 0–3 · Пар: 3");
  await summary(row(card, "similar")).press("Enter");
  const match = row(card, "similar");
  await expect(match).toContainText("гантели движутся независимо");
  await expect(match.locator("button.length-source")).toHaveCount(2);
  const source = match.getByRole("button", { name: /Жим штанги лёжа.*Подход 2/ });
  await source.press("Enter");
  const origin = page.getByRole("group", { name: `Исходный подход: ${name("bench")}` });
  await expect(origin).toBeFocused();
  await expect(origin).toContainText("× 7");
  const full = page.getByRole("dialog").locator(".pair-journal");
  await summary(full).tap();
  await expect(full.getByRole("status")).toHaveText("Рабочих подходов: 4 · Пар: 1");
  await summary(row(full, "similar")).tap();
  await expect(full.locator(".length-source")).toHaveCount(4);
  await expect(full.locator("button.length-source")).toHaveCount(0);
  await summary(full.locator(".pair-force").first()).tap();
  await expect(full.locator(".pair-force p").first()).toBeVisible();
  await fits(page, full);
  await shot(page, full, "session");
  await page.keyboard.press("Escape");
  await expect(source).toBeFocused();
  await page.getByRole("button", { name: "Предыдущая неделя" }).tap();
  await expect(card).toContainText("Нет подходов с подтверждённым RIR");
  await expect(card.locator(".pair-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Следующая неделя" }).tap();
  await expect(card.locator(".pair-row")).toHaveCount(3);
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("Механика в зале: нет сравнения с невыполненным, правка ROM меняет результат и сохраняется в черновике", async ({ page }) => {
  const f = await round01Fixture(page);
  const bench = name("bench"), db = name("flat-db-press");
  await startWith(page, bench, db);
  const trigger = page.getByRole("button", { name: /Подходы и мышцы:/ });
  const dialog = page.getByRole("dialog", { name: "Нагрузка по мышцам" });
  const card = dialog.locator(".pair-journal");
  await mark(page, 1, bench);
  await trigger.tap();
  await summary(card).tap();
  await expect(card).toContainText("Нет пар для сравнения");
  await page.keyboard.press("Escape");
  await mark(page, 1, db, "20", "10");
  await trigger.tap();
  await summary(card).press("Enter");
  await expect(row(card, "similar")).toHaveCount(1);
  await dialog.getByText("Амплитуда по подходам", { exact: true }).tap();
  const first = dialog.locator(".session-load-rom select").first();
  await first.selectOption("custom");
  await expect(row(card, "unknown")).toHaveCount(1);
  await expect(row(card, "similar")).toHaveCount(0);
  await summary(row(card, "unknown")).tap();
  await expect(card).toContainText("Своя амплитуда");
  await first.selectOption("shortened_partial");
  await expect(row(card, "different")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("button", { name: "Продолжить тренировку", exact: true }).first().tap();
  await trigger.tap();
  await summary(card).tap();
  await expect(row(card, "different")).toHaveCount(1);
  await expect(card.getByRole("status")).toHaveText("Рабочих подходов: 2 · Пар: 1");
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("Механика в программе: станок не приравнивается по мышце, повтор недели не увеличивает число пар", async ({ page }) => {
  const routine: Routine = { id: "Низ", name: "Низ", revision: 1, notes: "", exercises: makeWorkout(["hack-squat", "legpress"]).exercises,
    days: [1, 4], progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 };
  const f = await round01Fixture(page, { routines: [routine] });
  await nav(page, "Программы").tap();
  await page.locator(".plan-review > summary").filter({ hasText: "Разбор программы" }).press("Enter");
  const review = page.getByRole("region", { name: "Разбор плана" });
  await expect(review.locator(".review-stats b")).toHaveText(["2", "12", "0"]);
  const panel = review.locator(".pair-plan");
  await summary(panel).press("Enter");
  await expect(panel.locator(".pair-row")).toHaveCount(1);
  await summary(row(panel, "unknown")).tap();
  await expect(panel).toContainText("Встречались вместе · 12 подх. за период");
  await expect(panel).toContainText("кривая конкретной машины");
  await expect(panel.locator(".pair-evidence small").first()).toContainText("Низ · 6 подх.");
  await fits(page, panel);
  expect(await panel.locator(".pair-kind").evaluate(el => el.clientWidth)).toBeGreaterThan(120);
  await shot(page, panel, "machines");
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("Механика за неделю: повтор одного движения в разные дни не создаёт дубль", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: ["2026-11-09", "2026-11-10"].map(d => doneWorkout("Жим", d, [["bench", 65, 8, 3]])) });
  const card = await openWeek(page);
  await expect(card.getByRole("status")).toHaveText("Рабочих подходов: 6 · Пар: 0");
  await expect(card).toContainText("Повтор в другие дни сам по себе не дубль");
  expect(f.errors).toEqual([]);
});
