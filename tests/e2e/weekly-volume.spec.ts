import { expect, test, type Locator, type Page } from "@playwright/test";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "Europe/Saratov" });
const panel = (p: Page) => p.getByRole("region", { name: "Недельный объём по мышцам", exact: true });
const group = (p: Page, id = "chest") => panel(p).locator(`[data-muscle=${id}]`);
const review = (p: Page) => p.getByRole("region", { name: "Разбор плана", exact: true });
function history(ids = ["bench", "fly-db-flat"], reps = [10, 10, 10, 10]) {
  const day: Routine = { id: "A", revision: 1, name: "Верх", days: [5], exercises: makeWorkout(ids).exercises, notes: "",
    repMin: 8, repMax: 12, progression: "double", incrementKg: 2.5, restSeconds: 100 };
  const workouts = reps.map((n, i) => {
    const w = doneWorkout("Верх", addCalendarDays("2026-11-07", -7 * (reps.length - i - 1)), ids.map(id => [id, id === "bench" ? 60 : 16, n, 3]));
    w.routineId = "A";
    return w;
  });
  return { routines: [day], workouts };
}
async function open(page: Page) {
  await nav(page, "Программы").tap();
  await page.locator(".plan-review > summary").press("Enter");
  await review(page).locator(".weekly-review > summary").press("Enter");
  await expect(panel(page)).toBeVisible();
  await group(page).locator("summary").tap();
  await expect(group(page).locator(".weekly-data")).toBeVisible();
}
async function mobile(page: Page) {
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await panel(page).evaluate(el => [el.closest(".plan-review")!, el, ...el.querySelectorAll("details[open], .weekly-data, .weekly-chart, .weekly-step")]
      .filter(e => e.clientWidth > 0 && e.scrollWidth > e.clientWidth).map(e => e.className))).toEqual([]);
    expect(await panel(page).locator("summary:visible").evaluateAll(all => all.filter(el => {
      const b = el.getBoundingClientRect(); return b.width < 44 || b.height < 44;
    }).map(el => el.textContent))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function shot(page: Page, card: Locator, name: string) {
  if (!process.env.WEEKLY_SHOTS) return;
  await page.setViewportSize({ width: 440, height: 1750 });
  await page.evaluate(() => document.fonts.ready);
  await card.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await card.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await card.screenshot({ path: `../../tyaga-weekly-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Два плато: один шаг на дату, четыре недели, косвенная нагрузка и пауза без изменения программы", async ({ page }) => {
  const f = await round01Fixture(page, history());
  const writes: string[] = [];
  page.on("request", r => { if (/\/api\//.test(r.url()) && r.method() !== "GET") writes.push(r.url()); });
  await open(page);
  const card = group(page);
  await expect(card).toHaveAttribute("data-volume", "add");
  await expect(card).toContainText("Добавить 1 подход");
  await expect(card).toContainText("Разведения гантелей лёжа");
  await expect(card).toContainText("3 → 4 рабочих подх.");
  await expect(card.locator(".weekly-step")).toContainText("14 нояб");
  await expect(card.locator("li")).toHaveCount(4);
  await expect(card.locator("li").last()).toContainText("02.11–08.11");
  await expect(card).toContainText("В диапазоне 8–12 с запасом: 6 из 6");
  await expect(card.locator(".weekly-series > div")).toHaveCount(2);
  await expect(card).toContainText("Ориентир: 8–22");
  await mobile(page);
  await shot(page, card, "add");
  await panel(page).locator("summary").filter({ hasText: "Без прямой работы в плане" }).press("Enter");
  const tri = group(page, "triceps");
  await tri.locator("summary").press("Enter");
  await expect(tri).toContainText("Прошлая неделя: 1,5 · План: 1,5 экв.");
  await expect(tri).toContainText("0 прям. + 3 косв.");
  await expect(tri).toContainText("только косвенная работа");
  await review(page).getByRole("button", { name: "Нужен отдых" }).tap();
  await expect(card).toHaveAttribute("data-volume", "observe");
  await expect(panel(page).locator(".weekly-step")).toHaveCount(0);
  await review(page).getByRole("button", { name: "Нужен отдых" }).tap();
  await expect(card).toHaveAttribute("data-volume", "add");
  await mobile(page);
  expect(writes).toEqual([]);
  expect(f.savedBodies).toEqual([]);
  expect(f.unexpected).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Единое снижение на четверг при двух днях расписания, без дублирования совета по прогрессии", async ({ page }) => {
  const data = history(["bench"], [12, 12, 9, 9]);
  data.routines[0].days = [0, 3];
  data.workouts.push(doneWorkout("Дополнительно", "2026-11-05", [["fly-db-flat", 16, 10, 3]]));
  const f = await round01Fixture(page, data);
  await open(page);
  const card = group(page);
  await expect(card).toHaveAttribute("data-volume", "reduce");
  await expect(card).toContainText("3 → 2 рабочих подх.");
  await expect(card).toContainText("План на 7 дней: 6 прям.");
  await expect(card).toContainText("не убирай второй подход");
  await expect(card).toContainText("Тяжёлые: 6 экв. (ранее в среднем 3)");
  await mobile(page);
  await shot(page, card, "reduce");
  await review(page).locator(".adaptation > summary").press("Enter");
  await expect(review(page).locator("[data-step=reduce]")).toContainText("Рабочие подходы: 3 → 2");
  await expect(panel(page)).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("Когда повторы растут, сохраняем объём. Сильная боль ставит назначения на паузу", async ({ page }) => {
  const f = await round01Fixture(page, history(["bench"], [8, 8, 10, 10]));
  await open(page);
  const card = group(page);
  await expect(card).toContainText("Сохранить объём");
  await expect(card).toContainText("Больше повторов без снижения запаса");
  await shot(page, card, "hold");
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ zone: "elbow", severity: 3, timestamp: Date.now() }]));
    window.dispatchEvent(new Event("tyaga:joint-pain-change"));
  }, JointPainStore.key(f.profile.id));
  await expect(panel(page).getByRole("status")).toContainText("обратись к врачу");
  await expect(card).toHaveAttribute("data-volume", "observe");
  await expect(panel(page).locator("[data-volume]:not([data-volume=observe])")).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("Пустой журнал не означает отсутствие усталости, вкладка доступна с клавиатуры", async ({ page }) => {
  const f = await round01Fixture(page, history(["bench"], []));
  await open(page);
  await expect(group(page)).toHaveAttribute("data-volume", "observe");
  await expect(group(page)).toContainText("Нет недавних данных");
  await expect(group(page).getByText("нет записей", { exact: true })).toHaveCount(4);
  await panel(page).locator("summary").filter({ hasText: "Как читать объём" }).press("Space");
  await expect(panel(page).getByText(/Неделя — с понедельника/)).toBeVisible();
  await mobile(page);
  expect(f.errors).toEqual([]);
});

test.describe("Сохранённый журнал без сети", () => {
  test.use({ serviceWorkers: "allow" });
  test("Первое раскрытие после перезагрузки офлайн: данные на устройстве, нет записи в журнал", async ({ page, context }) => {
    const f = await round01Fixture(page, history());
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    await open(page);
    await expect(group(page)).toHaveAttribute("data-volume", "add");
    await expect(group(page)).toContainText("Среднее за первые три: 6 экв.");
    await mobile(page);
    expect(f.savedBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});
