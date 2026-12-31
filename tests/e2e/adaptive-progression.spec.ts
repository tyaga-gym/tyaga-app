import { expect, test, type Locator, type Page } from "@playwright/test";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { makeWorkout, type Routine, type Workout } from "@tyaga-app/core/lib/model";
import { exerciseResults } from "@tyaga-app/core/domain/ExerciseResults";
import { SeriesGoals } from "@tyaga-app/core/domain/SeriesGoals";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { doneWorkout, nav, NOW, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "Europe/Saratov" });
const scope = (p: Page) => p.getByRole("region", { name: "Прогрессия по журналу", exact: true });
const parent = (p: Page) => p.getByRole("region", { name: "Разбор плана", exact: true });
const summary = (root: Locator, text: string) => root.locator("summary").filter({ hasText: text });
const move = (page: Page, step: string) => scope(page).locator(`[data-step="${step}"]`);
function history(ids = ["bench"], reps = [8, 9, 12, 12], rir = 2, age = 3) {
  const day: Routine = { id: "A", revision: 1, name: "Верх", days: [1, 4], exercises: makeWorkout(ids).exercises, notes: "",
    repMin: 8, repMax: 12, progression: "double", incrementKg: 2.5, restSeconds: 100 };
  const workouts = reps.map((n, i) => {
    const date = addCalendarDays("2026-11-10", -age - 7 * (reps.length - i - 1));
    const w = doneWorkout("Занятие", date, ids.map(id => [id, id === "bench" ? 60 : 25, n, 3]));
    w.routineId = day.id;
    for (const e of w.exercises) for (const s of e.sets) s.rir = rir;
    return w;
  });
  return { routines: [day], workouts };
}
async function open(page: Page) {
  await nav(page, "Программы").tap();
  await page.locator(".plan-review > summary").press("Enter");
  await summary(parent(page), "Прогрессия по журналу").press("Enter");
  await expect(scope(page)).toBeVisible();
}
async function mobile(page: Page) {
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await scope(page).evaluate(el => [el, el.closest(".plan-review")!].map(e => e.scrollWidth - e.clientWidth))).toEqual([0, 0]);
    const small = await scope(page).locator("summary:visible,button:visible").evaluateAll(all => all.filter(el => {
      const box = el.getBoundingClientRect(); return box.width < 44 || box.height < 44;
    }).map(el => el.outerHTML.slice(0, 90)));
    expect(small).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function shot(page: Page, item: Locator, name: string) {
  if (!process.env.ADAPT_SHOTS) return;
  await page.setViewportSize({ width: 440, height: 1600 });
  await page.evaluate(() => document.fonts.ready);
  await item.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await item.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await item.screenshot({ path: `../../tyaga-adaptive-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Серии и сравнение групп: две подтверждённые верхние границы, инвентарь и фильтр действий без сохранения", async ({ page }) => {
  const data = history(["bench", "flat-db-press"]);
  data.routines[0].exercises.push(makeWorkout(["squat"]).exercises[0]);
  const f = await round01Fixture(page, data);
  const writes: string[] = [];
  page.on("request", r => { if (/\/api\//.test(r.url()) && r.method() !== "GET") writes.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await open(page);
  await expect(move(page, "weight")).toHaveCount(1);
  const card = move(page, "weight");
  await expect(card).toContainText("62,5 кг · 3 × 8");
  await card.locator("summary").tap();
  await expect(card.locator("li")).toHaveCount(4);
  await expect(card.locator("li").last()).toContainText("12 · 12 · 12");
  await expect(card.locator("li").last()).toContainText("2 · 2 · 2");
  await expect(card).toContainText("Больше повторов без снижения запаса");
  await shot(page, card, "weight");
  await summary(scope(page), "Динамика мышечных групп").tap();
  await summary(scope(page), "Грудь").tap();
  const groups = scope(page).locator(".adapt-groups");
  await expect(groups).toContainText("Прямые: 6 → 6");
  await expect(groups).toContainText("Минимум два основных движения улучшились");
  await shot(page, groups, "groups");
  await mobile(page);
  await scope(page).getByRole("button", { name: "Прибавить · 1" }).tap();
  await expect(scope(page).locator(".adapt-move")).toHaveCount(1);
  expect(writes).toEqual([]);
  // Это уже правка настройки зала вне разбора. Её синхронизирует usePreferencesSync.
  const inventoryChange = page.waitForRequest(r => r.url().endsWith("/api/preferences") && r.method() === "PUT");
  await page.evaluate(account => {
    localStorage.setItem(`tyaga-gym-inventory-v1:${account}`, JSON.stringify({ barWeightKg: 20, minPlateKg: 1.25, dumbbellStepsKg: [25, 27.5] }));
    window.dispatchEvent(new Event("tyaga:gym-inventory-change"));
  }, f.profile.id);
  await expect(move(page, "weight")).toHaveCount(2);
  await expect(scope(page)).toContainText("27,5 кг одной гантели");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const request = await inventoryChange;
  expect(request.postDataJSON()).toMatchObject({ accountId: f.profile.id, preferences: { gymInventory: { dumbbellStepsKg: [25, 27.5] } } });
  expect(request.postData()).not.toMatch(/samples|advice|primary|routines|workouts|adaptation/);
  expect(writes).toEqual(["PUT /api/preferences"]);
  expect(f.errors).toEqual([]);
});

test("Нужен отдых и отметка боли отключают шаг; личная цель учитывается только для своего аккаунта", async ({ page }) => {
  const data = history(["bench"], [8, 8, 9, 9]);
  const f = await round01Fixture(page, data);
  const [series] = exerciseResults(data.workouts, { now: NOW, timeZone: "Europe/Saratov" });
  const value = JSON.stringify([{ context: series.context, name: "Жим", unit: "кг", load: 60, count: 4, reps: 12 }]);
  await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [SeriesGoals.key("other"), value]);
  await open(page);
  await expect(move(page, "reps")).toContainText("подход №1: 9 → 10");
  const rest = parent(page).getByRole("button", { name: "Нужен отдых" });
  await rest.tap();
  await expect(move(page, "reps")).toHaveCount(0);
  await rest.tap();
  await expect(move(page, "reps")).toHaveCount(1);
  await page.evaluate(([key, raw]) => {
    localStorage.setItem(key, raw);
    window.dispatchEvent(new Event("tyaga:preferences-change"));
  }, [SeriesGoals.key(f.profile.id), value]);
  await expect(move(page, "hold")).toContainText("Личная цель и программа различаются");
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ zone: "elbow", severity: 3, timestamp: Date.now() }]));
    window.dispatchEvent(new Event("tyaga:joint-pain-change"));
  }, JointPainStore.key(f.profile.id));
  await expect(parent(page).getByRole("alert")).toBeVisible();
  await expect(move(page, "observe")).toContainText("Только наблюдение");
  await expect(move(page, "reps")).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("Отметка тяжёлого занятия сегодня блокирует прибавку даже для других групп", async ({ page }) => {
  const data = history();
  const other = doneWorkout("Ноги", "2026-11-10", [["legcurl-prone", 20, 10, 1]]);
  data.workouts.push(other);
  const f = await round01Fixture(page, data);
  await open(page);
  await expect(move(page, "weight")).toHaveCount(1);
  await page.evaluate(key => {
    localStorage.setItem(key, "2");
    window.dispatchEvent(new Event("tyaga:feel"));
  }, `tyaga-session-feel-v1:${f.profile.id}:${encodeURIComponent(other.id)}`);
  await expect(scope(page)).toContainText("Тренировка далась тяжело");
  await expect(move(page, "weight")).toHaveCount(0);
  await expect(move(page, "recover")).toHaveCount(1);
  expect(f.errors).toEqual([]);
});

test("Повторный спад и рост тяжёлого объёма: меньше подходов только на одно занятие", async ({ page }) => {
  const data = history(["bench"], [12, 12, 9, 9], 1);
  data.workouts.push(doneWorkout("Дополнительно", "2026-11-05", [["flat-db-press", 18, 8, 3]]));
  const f = await round01Fixture(page, data);
  await open(page);
  const card = move(page, "reduce");
  await expect(card).toContainText("Рабочие подходы: 3 → 2");
  await card.locator("summary").press("Enter");
  await expect(card).toContainText("только на следующем занятии");
  await expect(card).toContainText("Выросло число прямых и тяжёлых подходов");
  await shot(page, card, "reduce");
  await mobile(page);
  expect(f.errors).toEqual([]);
});

test("Длительная остановка в изоляции даёт альтернативу, а фильтры инвентаря не обходятся", async ({ page }) => {
  const data = history(["curl-bar"], Array(7).fill(10), 1);
  const f = await round01Fixture(page, data);
  await open(page);
  await expect(move(page, "rotate")).toBeVisible();
  await move(page, "rotate").locator("summary").tap();
  await expect(move(page, "rotate")).toContainText("не менее 6 недель");
  await expect(move(page, "rotate")).toContainText("Вес подбери заново");
  await summary(parent(page), "Инвентарь ·").tap();
  await parent(page).getByRole("button", { name: "Без инвентаря", exact: true }).tap();
  await expect(move(page, "rotate")).toHaveCount(0);
  await expect(move(page, "observe")).toBeVisible();
  expect(f.errors).toEqual([]);
});

test.describe("Первое раскрытие прогрессии без сети", () => {
  test.use({ serviceWorkers: "allow" });
  test("После офлайн-перезагрузки видны RIR и пропуски, без запроса к тренеру", async ({ page, context }) => {
    const data = history();
    const last: Workout = data.workouts.at(-1)!;
    last.exercises[0].sets[1].rir = null;
    const f = await round01Fixture(page, data);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    await open(page);
    const card = move(page, "observe");
    await expect(card).toContainText("Неизвестный запас не равен нулю");
    await card.locator("summary").tap();
    await expect(card.locator("li").last()).toContainText("2 · — · 2");
    await expect(move(page, "weight")).toHaveCount(0);
    await mobile(page);
    expect(f.errors).toEqual([]);
  });
});
