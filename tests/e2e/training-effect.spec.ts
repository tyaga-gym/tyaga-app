import { expect, test, type Page } from "@playwright/test";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { makeSets, makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "Europe/Saratov" });
const panel = (p: Page) => p.getByRole("region", { name: "Эффективность тренировок", exact: true });
function fixture(blocks = false) {
  const ids = blocks ? ["bench", "squat"] : ["bench", "squat", "db-row"];
  const day: Routine = { id: "A", revision: 1, name: "День А", days: [5], exercises: makeWorkout(ids).exercises, notes: "",
    repMin: 8, repMax: 12, progression: "double", incrementKg: 2.5, restSeconds: 100 };
  const reps = blocks ? [8, 8, 8, 8, 5, 8, 8, 10, 10, 5] : [8, 8, 8, 8, 8, 9, 8, 9, 9, 10, 10, 11];
  const workouts = reps.map((n, i) => {
    const easy = blocks && i % 5 === 4;
    const count = i < (blocks ? 4 : 6) ? 4 : 3;
    const w = doneWorkout(easy ? "День А [Разгрузка]" : "День А", addCalendarDays("2026-11-07", -7 * (reps.length - i - 1)), ids.map(id => [id, 60, n, 3]));
    w.routineId = "A";
    w.notes = "приватная заметка";
    w.exercises.forEach((e, j) => {
      e.sets = makeSets(count, 60, !blocks && j === 1 ? 14 - Math.ceil(i / 2) : n, j === 2 ? null : 2).map(s => ({ ...s, done: true }));
    });
    return w;
  });
  return { routines: [day], workouts };
}
async function open(page: Page) {
  await nav(page, "Программы").tap();
  await page.locator(".plan-review > summary").press("Enter");
  await page.locator(".effect-review > summary").press("Space");
  await expect(panel(page)).toBeVisible();
  return panel(page);
}
async function mobile(page: Page) {
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await panel(page).evaluate(el => [el.closest(".plan-review")!, el, ...el.querySelectorAll("details[open], summary, button, div, strong, p, small, table, td, th")]
      .filter(e => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName))).toEqual([]);
    expect(await panel(page).locator("summary:visible,button:visible").evaluateAll(all => all.filter(el => {
      const b = el.getBoundingClientRect(); return b.width < 44 || b.height < 44;
    }).map(el => el.textContent))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function picture(page: Page, name: string) {
  if (!process.env.EFFECT_SHOTS) return;
  await page.setViewportSize({ width: 456, height: 2400 });
  const card = page.locator(".effect-review");
  await page.evaluate(() => document.fonts.ready);
  await card.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await card.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 320 && [top + 9, (top + bottom) / 2, bottom - 9].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await card.screenshot({ path: `../../tyaga-effect-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Отчёт не пишет в журнал: 3 против 4 подходов, проверка веса, запаса, фильтров и клавиатуры", async ({ page }) => {
  const f = await round01Fixture(page, fixture());
  const writes: string[] = [];
  page.on("request", r => { if (/\/api\//.test(r.url()) && r.method() !== "GET") writes.push(r.url()); });
  const b = await open(page);
  const rows = b.locator(".effect-item");
  await expect(rows).toHaveCount(3);
  await b.getByRole("button", { name: "Рост · 1" }).press("Enter");
  await expect(rows).toHaveCount(1);
  await rows.locator("> summary").press("Space");
  await expect(b.locator(".effect-note")).toContainText("Рост чаще при 3 подх.");
  await expect(b.locator(".effect-bar").first()).toContainText("Рост: 3 из 3");
  await expect(b.locator(".effect-bar").last()).toContainText("Рост: 1 из 3");
  await picture(page, "sets");
  await b.locator(".effect-pairs > summary").tap();
  await expect(b.locator(".effect-pair").first()).toContainText(/7 нояб.*60 кг.*11 \/ 11 \/ 11.*Запас: 2 \/ 2 \/ 2/);
  await b.getByRole("button", { name: "Все пары (6)" }).tap();
  await expect(b.locator(".effect-pair")).toHaveCount(6);
  await expect(b).not.toContainText("приватная заметка");
  await mobile(page);
  await b.getByRole("button", { name: "Спад · 1" }).tap();
  await expect(rows).toContainText("Повторный спад");
  await b.getByRole("button", { name: "Мало данных · 1" }).tap();
  await rows.locator("> summary").press("Enter");
  await expect(rows).toContainText("записанным запасом");
  await page.locator(".meso-review > summary").press("Space");
  await expect(b).toHaveCount(0);
  await page.locator(".effect-review > summary").press("Space");
  await expect(rows).toHaveCount(3);
  expect(writes).toEqual([]);
  expect(f.savedBodies).toEqual([]);
  expect(f.unexpected).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Сравнение перед разгрузками: от 0 до 2 движений с ростом, 32 → 24 подхода и неполные периоды", async ({ page }) => {
  const f = await round01Fixture(page, fixture(true));
  const b = await open(page);
  await b.getByRole("button", { name: "Блоки" }).press("Enter");
  const t = b.getByRole("table");
  await expect(t).toBeVisible();
  await expect(b.getByRole("status")).toContainText(/31.08–27.09.*05.10–01.11/);
  await expect(t.getByRole("row").filter({ hasText: "С ростом" })).toContainText(/0 из 2.*2 из 2/);
  await expect(t.getByRole("row").filter({ hasText: "Рабочие подходы" })).toContainText(/32.*24/);
  await b.locator("summary").filter({ hasText: "Какие движения вошли" }).tap();
  await expect(b.locator(".effect-pair")).toHaveCount(2);
  await expect(b.locator(".effect-pair").first()).toContainText("4 → 3 подх.");
  await picture(page, "blocks");
  await mobile(page);
  for (const n of [3, 5, 4]) {
    await b.getByRole("button", { name: `По ${n} нед.` }).tap();
    await expect(b.getByRole("status")).toContainText("не заполняем пропуск нулями");
    await expect(t).toHaveCount(0);
  }
  await b.getByRole("button", { name: "До разгрузок" }).press("Space");
  await expect(t).toBeVisible();
  expect(f.errors).toEqual([]);
});

test("Пустой журнал не порождает оптимум подходов, индексы и автоматические назначения", async ({ page }) => {
  const f = await round01Fixture(page, { ...fixture(), workouts: [] });
  const b = await open(page);
  await expect(b).toContainText("минимум шесть обычных занятий");
  await b.locator(".effect-item > summary").first().tap();
  await expect(b).toContainText("Нет обычных серий");
  await expect(b.locator(".effect-bar")).toHaveCount(0);
  await b.getByRole("button", { name: "Блоки" }).tap();
  await expect(b).toContainText("не подтверждённые мезоциклы");
  await expect(b.getByRole("table")).toHaveCount(0);
  await b.locator("summary").filter({ hasText: "Как сравниваем блоки" }).press("Enter");
  await mobile(page);
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test.describe("История без сети", () => {
  test.use({ serviceWorkers: "allow" });
  test("Первое открытие после офлайн-перезагрузки: одинаковые пары и сравнение соседних недель", async ({ page, context }) => {
    const f = await round01Fixture(page, fixture());
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    const b = await open(page);
    await b.locator(".effect-item > summary").first().press("Enter");
    await expect(b).toContainText("Рост чаще при 3 подх.");
    await b.getByRole("button", { name: "Блоки" }).tap();
    await b.getByRole("button", { name: "По 3 нед." }).tap();
    await expect(b.getByRole("status")).toContainText("Два соседних периода");
    await expect(b.getByRole("table")).toContainText("Общих движений: 2");
    expect(f.savedBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});
