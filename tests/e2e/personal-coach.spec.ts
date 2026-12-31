import { expect, test, type Page } from "@playwright/test";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { makeWorkout, type Routine, type Workout } from "@tyaga-app/core/lib/model";
import { trialKey } from "../../src/lib/coachTrialStore";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "Europe/Saratov" });
const date = (d: number) => addCalendarDays("2026-11-10", d);
const region = (page: Page) => page.getByRole("region", { name: "Личный тренер", exact: true });
const saved = (page: Page, id: string) => page.evaluate(k => localStorage.getItem(k), trialKey(id));
function visit(offset: number, reps: number[], rir = 2, ids = ["bench"]): Workout {
  const w = doneWorkout("Верх", date(offset), ids.map(id => [id, 60, 9, 3]));
  w.notes = "приватная заметка";
  w.routineId = "A";
  w.revision = 1;
  for (const e of w.exercises) e.sets.forEach((s, i) => { s.rir = rir; s.reps = reps[i]; });
  return w;
}
function data(reps = [8, 8, 9, 9], ids = ["bench"]) {
  const day: Routine = { id: "A", revision: 1, name: "Верх", days: [5], exercises: makeWorkout(ids).exercises, notes: "",
    repMin: 8, repMax: 12, progression: "double", incrementKg: 2.5, restSeconds: 100 };
  return { routines: [day], workouts: reps.map((n, i) => visit(-3 - (reps.length - 1 - i) * 7, [n, n, n], 2, ids)) };
}
async function open(page: Page) {
  await nav(page, "Программы").tap();
  const outer = page.locator(".plan-review");
  if (!await outer.evaluate(e => e.hasAttribute("open"))) await outer.locator("> summary").press("Enter");
  await page.locator(".personal-review > summary").press("Space");
  await expect(region(page)).toBeVisible();
  return region(page);
}
async function next(page: Page, d: number) {
  await page.clock.setFixedTime(new Date(`${date(d)}T12:00Z`));
  await page.reload();
  await page.waitForLoadState("networkidle");
  return open(page);
}
async function fit(page: Page) {
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await region(page).evaluate(el => [el, el.closest(".plan-review")!].map(e => e.scrollWidth - e.clientWidth))).toEqual([0, 0]);
    expect(await region(page).locator("summary:visible,button:visible,select:visible").evaluateAll(all => all.filter(el => {
      const box = el.getBoundingClientRect(); return box.width < 44 || box.height < 44;
    }).map(el => el.outerHTML.slice(0, 90)))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function picture(page: Page, name: string) {
  if (!process.env.COACH_SHOTS) return;
  await page.setViewportSize({ width: 456, height: 2600 });
  const item = page.locator(".personal-review");
  await page.evaluate(() => document.fonts.ready);
  await item.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await item.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await item.screenshot({ path: `../../tyaga-learn-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("От выбора до двух тренировок: пересчёт по журналу, удаление и никакой записи на сервер", async ({ page }) => {
  const f = await round01Fixture(page, data());
  const writes: string[] = [];
  page.on("request", r => { if (/\/api\//.test(r.url()) && r.method() !== "GET") writes.push(r.url()); });
  const b = await open(page);
  await expect(b).toContainText("Подход №1: 9 → 10");
  await expect(b).toContainText(/14 нояб.*Проба.*21 нояб.*Проверка/);
  await fit(page);
  expect(await saved(page, f.profile.id)).toBeNull();
  await picture(page, "offer");
  await b.getByRole("button", { name: "Проверить на себе" }).press("Enter");
  await expect(b).toContainText("Совет выбран");
  await expect(b).not.toContainText("Шаг подтверждён");
  const raw = await saved(page, f.profile.id);
  expect(JSON.parse(raw!)).toHaveLength(1);
  expect(raw).not.toMatch(/заметка|status|workouts|samples|machineInstanceId|profile|bodyMass|Верх/);
  await page.locator(".adaptation > summary").tap();
  await expect(page.locator(".adapt-move")).toContainText("Идёт проверка у личного тренера");
  await expect(b).toHaveCount(0);
  f.workouts.push(visit(4, [10, 9, 9]));
  await next(page, 4);
  await expect(b).toContainText("Проба записана");
  await expect(b).toContainText("10 / 9 / 9");
  await fit(page);
  f.workouts.push(visit(11, [10, 10, 9]));
  await next(page, 11);
  await expect(b).toContainText("Шаг подтверждён");
  await b.getByText("Сверить с журналом").press("Enter");
  await expect(b.locator(".trial-log li")).toHaveCount(3);
  await expect(b.locator(".trial-log")).toContainText("10 / 10 / 9");
  await picture(page, "verified");
  await fit(page);
  expect(await saved(page, f.profile.id)).toBe(raw);
  f.workouts.at(-1)!.exercises[0].sets[2].rir = 0;
  f.workouts.at(-1)!.revision = 2;
  await next(page, 13);
  await expect(b).toContainText("Нагрузка далась тяжело");
  await expect(b).toContainText("До 05.12.2026 не повторяем");
  await expect(b).not.toContainText("Шаг подтверждён");
  await b.getByRole("button", { name: "Забыть проверку" }).tap();
  await expect(b).toContainText("Проверка удалена");
  expect(await saved(page, f.profile.id)).toBeNull();
  expect(f.savedBodies).toEqual([]);
  expect(writes).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Две выбранные пробы меняют приоритет, одинаковый прогресс без выбора — нет", async ({ page }) => {
  const ids = ["bench", "squat"];
  const f = await round01Fixture(page, data([8, 8, 9, 9], ids));
  const b = await open(page);
  const select = b.locator("select");
  const offer = b.locator(".trial-offer");
  for (const [i, reps] of [[10, 9, 9], [10, 10, 9]].entries()) {
    await expect(offer).toContainText("Жим");
    await select.selectOption({ index: 1 });
    await expect(offer).toContainText(/Присед/);
    await expect(offer).toContainText(`Подход №${i + 1}: 9 → 10`);
    await offer.getByText("Проверить на себе").press("Enter");
    await expect(b).toContainText("Совет выбран");
    for (const d of [4, 11]) f.workouts.push(visit(d + i * 14, reps, 2, ids));
    await next(page, (i + 1) * 14);
    await expect(b.locator('[data-status="confirmed"]')).toHaveCount(i + 1);
  }
  await expect(offer).toContainText("Твой приоритет");
  await expect(offer).toContainText("2 из 2");
  await expect(offer).toContainText(/Присед/);
  await expect(offer).toContainText("Подход №3: 9 → 10");
  await picture(page, "learned");
  await fit(page);
  await b.getByText("Забыть проверку").last().tap();
  await expect(offer).toContainText("Жим");
  await expect(b).not.toContainText("Твой приоритет");
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("На дате проверки экран силы и запуск из Сегодня не предлагают вторую прибавку", async ({ page }) => {
  const p = data([9, 9, 12, 12]);
  p.workouts.slice(-2).forEach(w => { w.exercises[0].sets[2].reps = 11; });
  const f = await round01Fixture(page, { ...p, workoutView: "list" });
  const b = await open(page);
  await expect(b).toContainText("Подход №3: 11 → 12");
  await b.getByText("Проверить на себе").tap();
  await expect(b).toContainText("Совет выбран");
  f.workouts.push(visit(4, [12, 12, 12]));
  const step = page.getByRole("region", { name: "Следующая тренировка" });
  for (const [d, reason] of [[5, "Идёт проверка у личного тренера"], [11, "Возврат после паузы"]] as const) {
    await next(page, d);
    await expect(b).toContainText("Проба записана");
    await nav(page, "Прогресс").tap();
    await page.getByRole("tab", { name: "Сила", exact: true }).tap();
    await expect(step).toContainText(reason);
    await expect(step).not.toContainText("62,5");
  }
  await nav(page, "Сегодня").tap();
  await page.getByRole("button", { name: "Начать тренировку", exact: true }).first().tap();
  const field = (label: string) => page.getByLabel(`Жим штанги лёжа, подход 1, ${label}`, { exact: true });
  await expect(field("вес")).toHaveValue("60");
  await expect(field("повторы")).toHaveValue("12");
  await expect(field("RIR")).toHaveValue("");
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Ограничения, чужая память, выбор варианта, отмена и явный сброс", async ({ page }) => {
  const f = await round01Fixture(page, data([8, 9, 12, 12], ["bench", "squat"]));
  await page.evaluate(k => localStorage.setItem(k, "broken"), trialKey("other"));
  const b = await open(page);
  await expect(b).toContainText("62,5 кг · 3 × 8");
  await b.locator("select").selectOption({ index: 1 });
  await expect(b.locator(".trial-offer")).toContainText(/Присед/);
  await fit(page);
  const rest = page.getByRole("button", { name: "Нужен отдых" });
  await rest.tap();
  await expect(b.getByText("Проверить на себе")).toHaveCount(0);
  await rest.tap();
  await b.getByText("Проверить на себе").tap();
  await expect(b).toContainText("Совет выбран");
  expect(JSON.parse((await saved(page, f.profile.id))!)[0].exercise).toBe("squat");
  await b.getByText("Отменить проверку").tap();
  await expect(b).toContainText("Проверка удалена");
  await b.getByText("Проверить на себе").tap();
  await b.getByText("Очистить память тренера").press("Enter");
  await b.getByText("Оставить", { exact: true }).press("Space");
  await expect(b).toContainText("Совет выбран");
  await b.getByText("Очистить память тренера").tap();
  await b.getByRole("button", { name: "Удалить все проверки" }).tap();
  await expect(b).toContainText("Память тренера очищена");
  expect(await saved(page, f.profile.id)).toBeNull();
  expect(await saved(page, "other")).toBe("broken");
  expect(f.errors).toEqual([]);
});

test("Повреждённая память и переполнение устройства: нет ложного подтверждения, данные журнала не затронуты", async ({ page }) => {
  const f = await round01Fixture(page, data());
  const key = trialKey(f.profile.id);
  await page.evaluate(k => localStorage.setItem(k, "["), key);
  const b = await open(page);
  await expect(b.getByRole("alert")).toContainText("Не удалось прочитать");
  expect(await saved(page, f.profile.id)).toBe("[");
  await b.getByText("Очистить память тренера").tap();
  await b.getByRole("button", { name: "Удалить все проверки" }).tap();
  await page.evaluate(k => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, v) { if (key === k) throw new DOMException("quota", "QuotaExceededError"); set.call(this, key, v); };
  }, key);
  await b.getByText("Проверить на себе").tap();
  await expect(b.getByRole("alert")).toContainText("Не удалось сохранить");
  await expect(b).not.toContainText("Совет выбран");
  expect(await saved(page, f.profile.id)).toBeNull();
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Нет журнала — нет выдуманных проверок или прибавок", async ({ page }) => {
  const f = await round01Fixture(page, data([]));
  const b = await open(page);
  await expect(b.getByText("Проверить на себе")).toHaveCount(0);
  await b.getByText("Как тренер учится").press("Enter");
  await expect(b).toContainText("не доказательство причины");
  await fit(page);
  expect(await saved(page, f.profile.id)).toBeNull();
  expect(f.errors).toEqual([]);
});

test.describe("Проверка без сети", () => {
  test.use({ serviceWorkers: "allow" });
  test("Первый выбор офлайн и повторное открытие из установленной оболочки", async ({ page, context }) => {
    const f = await round01Fixture(page, data());
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    const b = await open(page);
    await b.getByText("Проверить на себе").tap();
    await expect(b).toContainText("Совет выбран");
    await page.reload();
    await open(page);
    await expect(b).toContainText("Совет выбран");
    await b.getByText("Отменить проверку").tap();
    expect(await saved(page, f.profile.id)).toBeNull();
    expect(f.savedBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});
