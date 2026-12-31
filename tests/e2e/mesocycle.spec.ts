import { expect, test, type Page } from "@playwright/test";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { DeloadPlan } from "@tyaga-app/core/domain/DeloadPlan";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { DELOAD_CYCLE } from "@tyaga-app/core/domain/TrainingProgram";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "Europe/Saratov" });
const panel = (p: Page) => p.getByRole("region", { name: "План мезоцикла", exact: true });
function fixture(ids = ["bench"], reps = [8, 8, 10, 10], fatigue = false) {
  const day: Routine = { id: "A", revision: 1, name: "День А", days: fatigue ? [0, 3] : [5], exercises: makeWorkout(ids).exercises, notes: "",
    repMin: 8, repMax: 12, progression: "double", incrementKg: 2.5, restSeconds: 100 };
  const workouts = reps.map((n, i) => {
    const w = doneWorkout("День А", addCalendarDays("2026-11-07", -7 * (reps.length - i - 1)), ids.map(id => [id, id === "fly-db-flat" ? 16 : 60, n, 3]));
    w.routineId = "A";
    if (fatigue && i < 2) w.exercises.forEach(e => e.sets.forEach(s => { s.rir = 3; }));
    return w;
  });
  return { routines: [day], workouts };
}
async function open(page: Page) {
  await nav(page, "Программы").tap();
  await page.locator(".plan-review > summary").press("Enter");
  await page.locator(".meso-review > summary").press("Space");
  await expect(panel(page)).toBeVisible();
  return panel(page);
}
async function mobile(page: Page) {
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await panel(page).evaluate(el => [el.closest(".plan-review")!, el, ...el.querySelectorAll("details[open], summary, button, div, strong, p, small, ul")]
      .filter(e => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName))).toEqual([]);
    expect(await panel(page).locator("summary:visible,button:visible").evaluateAll(all => all.filter(el => {
      const b = el.getBoundingClientRect(); return b.width < 44 || b.height < 44;
    }).map(el => el.textContent))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function picture(page: Page, name: string) {
  if (!process.env.MESO_SHOTS) return;
  await page.setViewportSize({ width: 456, height: 2100 });
  const card = page.locator(".meso-review");
  await page.evaluate(() => document.fonts.ready);
  await card.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await card.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 320 && [top + 9, (top + bottom) / 2, bottom - 9].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await card.screenshot({ path: `../../tyaga-meso-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Сверка после четырёх недель роста, сравнение длины и нового старта без записи", async ({ page }) => {
  const f = await round01Fixture(page, fixture());
  const writes: string[] = [];
  page.on("request", r => { if (/\/api\//.test(r.url()) && r.method() !== "GET") writes.push(r.url()); });
  const b = await open(page);
  await expect(b).toHaveAttribute("data-mode", "work");
  await expect(b.locator(".meso-check")).toContainText("09.11–15.11");
  await expect(b.locator(".meso-next")).toContainText("21 нояб");
  await b.getByRole("button", { name: "5 нед." }).press("Enter");
  await expect(b.locator(".meso-check")).toContainText("16.11–22.11");
  await b.getByRole("button", { name: "Считать эту неделю первой" }).tap();
  await b.getByRole("button", { name: "3 нед." }).tap();
  await expect(b.locator(".meso-week")).toHaveCount(5);
  await expect(b.locator(".meso-next")).toContainText("12 дек");
  await picture(page, "plan");
  await b.locator("[data-stage=work] > summary").press("Space");
  await expect(b.getByText(/Повтори движения/)).toBeVisible();
  await b.locator(".meso-history > summary").tap();
  await expect(b.locator(".meso-proof")).toContainText("24 → 24 → 30 → 30");
  await mobile(page);
  await page.locator(".weekly-review > summary").press("Enter");
  await expect(b).toHaveCount(0);
  await page.locator(".meso-review > summary").press("Enter");
  await expect(b.getByRole("button", { name: "4 нед." })).toHaveAttribute("aria-pressed", "true");
  await expect(b.locator(".meso-check")).toContainText("09.11–15.11");
  expect(writes).toEqual([]);
  expect(f.savedBodies).toEqual([]);
  expect(f.unexpected).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Общая разгрузка через границу недели: факты, округление 12 → 8 и следующая дата; боль выключает предложение", async ({ page }) => {
  const f = await round01Fixture(page, fixture(["bench", "squat"], [8, 8, 8, 8], true));
  const b = await open(page);
  await expect(b).toHaveAttribute("data-mode", "deload");
  await expect(b.locator(".meso-step")).toContainText("10.11–16.11");
  await expect(b.locator(".meso-step")).toContainText("12 → 8 рабочих подх.");
  await expect(b.locator(".meso-next")).toContainText("19 нояб");
  await expect(b.getByRole("button")).toHaveCount(0);
  await b.locator(".meso-week > summary").last().tap();
  await expect(b.locator(".meso-week").last().locator("p").filter({ hasText: /16 нояб/ })).toContainText("6 → 4 подх. · вариант облегчения");
  await expect(b.locator(".meso-week").last().locator("p").filter({ hasText: /19 нояб/ })).not.toContainText("вариант облегчения");
  await mobile(page);
  await picture(page, "lighter");
  await b.locator(".meso-history > summary").press("Enter");
  await expect(b.locator(".meso-proof")).toHaveCount(2);
  await expect(b.locator(".meso-proof").first()).toContainText("Минимальный запас (RIR): 3 → 3 → 1 → 1");
  expect(await page.evaluate(key => localStorage.getItem(key), DeloadPlan.key(f.profile.id))).toBeNull();
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ zone: "elbow", severity: 3, timestamp: Date.now() }]));
    window.dispatchEvent(new Event("tyaga:joint-pain-change"));
  }, JointPainStore.key(f.profile.id));
  await expect(b).toHaveAttribute("data-mode", "pause");
  await expect(b.getByRole("status")).toContainText("обратись к врачу");
  await expect(b.locator(".meso-next,.meso-step")).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("Местный спад переносит сверку на сейчас, а не включает разгрузку всего блока", async ({ page }) => {
  const f = await round01Fixture(page, fixture(["bench"], [10, 10, 7, 7]));
  const b = await open(page);
  await expect(b).toHaveAttribute("data-mode", "local");
  await expect(b.locator(".meso-check")).toContainText("Не жди конца блока");
  await expect(b.locator(".meso-step")).toHaveCount(0);
  await page.getByRole("button", { name: "Нужен отдых" }).tap();
  await expect(b).toHaveAttribute("data-mode", "pause");
  await expect(b.locator(".meso-next")).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("Перенос через пустую неделю сохраняет запланированную разгрузку дня, не создавая новый цикл", async ({ page }) => {
  const p = fixture();
  p.routines[0].cycle = DELOAD_CYCLE;
  p.routines[0].occurrenceOverrides = [{ from: "2026-11-14", to: "2026-11-19" }];
  const f = await round01Fixture(page, p);
  const b = await open(page);
  await expect(b).toHaveAttribute("data-mode", "cycle");
  await expect(b.locator(".meso-week").first()).toContainText("Нет занятий");
  await b.locator(".meso-week > summary").nth(1).press("Enter");
  await expect(b.locator(".meso-week").nth(1)).toContainText(/1 подх.*перенос с 14 нояб.*разгрузка по программе/);
  await expect(b.locator(".meso-options,.meso-step,.meso-next")).toHaveCount(0);
  await mobile(page);
  expect(f.errors).toEqual([]);
});

test.describe("Планирование без связи", () => {
  test.use({ serviceWorkers: "allow" });
  test("Первое открытие после офлайн-перезагрузки: тот же пробный подход, календарь и пауза", async ({ page, context }) => {
    const f = await round01Fixture(page, fixture(["bench", "fly-db-flat"], [10, 10, 10, 10]));
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    const b = await open(page);
    await expect(b.locator(".meso-step")).toContainText("3 → 4 рабочих подх.");
    await expect(b.locator(".meso-next")).toContainText("двух сопоставимых");
    await b.getByRole("button", { name: "5 нед." }).tap();
    await expect(b.locator(".meso-week")).toHaveCount(3);
    await mobile(page);
    expect(f.savedBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});
