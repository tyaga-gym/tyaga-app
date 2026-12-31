import { expect, test, type Page } from "@playwright/test";
import { SeriesGoals } from "@tyaga-app/core/domain/SeriesGoals";
import { ExerciseAvoidStore } from "@tyaga-app/core/domain/SubstitutionPolicy";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";
import { clipped, smallTargets } from "./fixtures/touch";

const dates = ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"];
const cases = (third = [4, 5, 6, 7, 8, 9], weights?: number[]) => third.map((n, i) => {
  const w = doneWorkout("Жим", dates[i], [["bench", weights?.[i] ?? 60, weights ? 8 : 12, 3]]);
  w.exercises[0].sets[2].reps = n;
  w.exercises[0].sets.forEach(s => { s.rir = 2; });
  return w;
});
const card = (p: Page) => p.getByRole("region", { name: "Цель на серию", exact: true });
const forecast = (p: Page) => p.getByRole("region", { name: "Прогноз серии", exact: true });
const overview = (p: Page) => p.getByRole("region", { name: "Цели на серии", exact: true });
const windowText = "30 нояб. – 7 дек. 2026";
async function open(page: Page) {
  await nav(page, "Прогресс").tap();
  await page.getByRole("tab", { name: "Сила", exact: true }).tap();
}
async function change(page: Page, kg = "60", n = 12) {
  const goal = card(page);
  await goal.getByRole("button", { name: /^(Задать|Изменить) цель$/ }).press("Enter");
  await goal.getByLabel("Нагрузка, кг").fill(kg);
  await goal.getByLabel("Подходы").fill("3");
  await goal.getByLabel("Повторы в каждом").fill(String(n));
  const response = page.waitForResponse(r => r.url().endsWith("/api/preferences") && r.request().method() === "PUT" && r.ok());
  await goal.getByRole("button", { name: "Сохранить цель" }).press("Enter");
  const prefs = (await response).request().postDataJSON().preferences;
  expect(Object.keys(prefs.seriesGoals[0]).sort()).toEqual(["context", "count", "load", "name", "reps", "unit"]);
  expect(JSON.stringify(prefs)).not.toMatch(/forecast|"(?:samples|checks|early|late|pace|behind|typical|interval|few|many)":|"behind"/i);
  await expect(goal.getByRole("button", { name: "Изменить цель" })).toBeFocused();
}
async function layout(page: Page) {
  expect(await smallTargets(page)).toEqual([]);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    for (const scale of [100, 200]) {
      await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, scale);
      expect(await clipped(page, ".series-goal")).toEqual({ wide: [], overlaps: [] });
      expect(await forecast(page).evaluate(el => [el, ...el.querySelectorAll("p, b, dd, dt, summary")]
        .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => x.tagName))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.setViewportSize({ width: 320, height: 740 });
}
async function capture(page: Page, name: string) {
  if (!process.env.PACE_SHOTS) return;
  await page.setViewportSize({ width: 456, height: 2100 });
  await page.evaluate(() => document.fonts.ready);
  const item = card(page);
  await item.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await item.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await item.screenshot({ path: `../../tyaga-pace-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test.use({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", locale: "ru-RU" });

test("Срок по третьему подходу: свои даты, история, фильтр, клавиатура и переход из сводки без записи прогноза", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: cases().reverse() });
  await open(page);
  await expect(forecast(page)).toHaveCount(0);
  await change(page);
  const writes: string[] = [];
  page.on("request", r => { if (/\/api\//.test(r.url()) && r.method() !== "GET") writes.push(r.url()); });
  const r = forecast(page);
  await expect(r).toContainText("Ещё 3–4 тренировки");
  await expect(r).toContainText(windowText);
  await expect(r).toContainText("Подход №3: 9 повт. · цель 12 повт.");
  await expect(r.locator(".pace-plot circle")).toHaveCount(6);
  await expect(r.locator(".pace-plot polygon")).toHaveCount(1);
  await capture(page, "reps");
  await r.locator("summary").press("Enter");
  await expect(r.locator("dt")).toHaveCount(6);
  await expect(r.locator("dd").last()).toContainText("60 кг · 12 + 12 + 9 повт.");
  await expect(r).toContainText("+1 повт. в подходе №3");
  await layout(page);
  await page.getByRole("group", { name: "Период динамики" }).getByText("4 нед.", { exact: true }).tap();
  await expect(card(page)).toContainText("График попыток · 4");
  await expect(r).toContainText(windowText);
  await expect(r.locator("dt")).toHaveCount(6);
  await page.reload();
  await nav(page, "Прогресс").tap();
  await expect(overview(page)).toContainText(`Ориентир: ${windowText}`);
  await overview(page).getByRole("button", { name: /Жим штанги/ }).tap();
  await expect(r).toContainText(windowText);
  expect(writes).toEqual([]);
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Целевой вес без попытки: сравниваем полные серии, меняем цель, не выдаём зачёт за прогноз", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: cases([8, 8, 8, 8, 8, 8], [50, 52.5, 55, 57.5, 60, 62.5]) });
  await open(page);
  await change(page, "70", 8);
  const r = forecast(page);
  await expect(r).toContainText(windowText);
  await expect(r).toContainText("Рабочий вес: 62,5 кг · цель 70 кг");
  await expect(card(page)).toContainText("ещё нет подходов");
  await capture(page, "weight");
  await r.locator("summary").tap();
  await expect(r).toContainText("+2,5 кг");
  await expect(r).toContainText("50 кг · 8 + 8 + 8");
  await change(page, "66", 8);
  await expect(r).toContainText("инвентарь");
  await expect(r.locator(".pace-date")).toHaveCount(0);
  await page.evaluate(id => {
    localStorage.setItem(`tyaga-gym-inventory-v1:${id}`, JSON.stringify({ barWeightKg: 20, minPlateKg: .5 }));
    window.dispatchEvent(new Event("tyaga:gym-inventory-change"));
  }, f.profile.id);
  await expect(r).toContainText("Ещё 2–3 тренировки");
  await change(page, "70", 10);
  await expect(r).toContainText("Одновременно менять вес и повторы");
  await expect(r.locator("svg")).toHaveCount(0);
  await change(page, "110", 8);
  await expect(r).toContainText("Цель пока далеко");
  await change(page, "62,5", 8);
  await expect(card(page)).toContainText("Цель выполнена");
  await expect(r).toHaveCount(0);
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Два результата ниже прежнего темпа, исправление и удаление записи меняют оценку без сохранения статуса", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: cases([5, 6, 7, 8, 8, 8]) });
  await open(page);
  await change(page);
  const r = forecast(page);
  await expect(r).toContainText("Темп снизился");
  await expect(r.locator(".pace-date")).toHaveCount(0);
  await capture(page, "behind");
  await r.locator("summary").tap();
  await expect(r).toContainText("2 нояб. 2026 · около 9 повт., факт — 8 повт.");
  await expect(r).toContainText("9 нояб. 2026 · около 10 повт., факт — 8 повт.");
  await layout(page);
  await page.reload();
  await nav(page, "Прогресс").tap();
  await expect(overview(page)).toContainText("Две тренировки ниже прежнего темпа");
  f.workouts[5].exercises[0].sets[2].reps = 10;
  f.workouts[5].revision = 2;
  await page.reload();
  await open(page);
  await expect(r).toContainText("Ещё 2–3 тренировки");
  f.workouts.splice(0, 3);
  await page.reload();
  await open(page);
  await expect(r).toContainText("Сопоставимых тренировок: 3");
  await expect(r).not.toContainText("Темп снизился");
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Боль имеет приоритет; данные чужого аккаунта не влияют, при выходе прогноз не остаётся", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: cases() });
  const pain = (account: string) => page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ exerciseId: "bench", reason: "pain" }]));
    window.dispatchEvent(new Event("tyaga:avoid-exercises-change"));
  }, ExerciseAvoidStore.key(account));
  await open(page);
  await change(page);
  await pain("other");
  await expect(forecast(page)).toContainText(windowText);
  await pain(f.profile.id);
  await expect(forecast(page)).toContainText("Прогноз на паузе");
  await expect(forecast(page)).not.toContainText(windowText);
  await page.reload();
  await nav(page, "Прогресс").tap();
  await expect(overview(page)).toContainText("Цели на серии");
  await expect(overview(page)).not.toContainText(windowText);
  await page.locator(".profile-button").tap();
  await page.getByRole("button", { name: "Редактировать", exact: true }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Выйти из аккаунта", exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Снова в зале" })).toBeVisible();
  expect(await page.evaluate(k => localStorage.getItem(k), SeriesGoals.key(f.profile.id))).toBeNull();
  await page.getByLabel("Почта").fill("other@example.test");
  await page.getByLabel("Пароль", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Войти в Тягу", exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Сегодня", exact: true })).toBeVisible();
  await nav(page, "Прогресс").tap();
  await expect(overview(page)).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(windowText);
  expect(f.errors).toEqual([]);
});

test("Календарь видит сегодняшний день в поясе профиля, а прогноз не опережает часы", async ({ page }) => {
  const later = doneWorkout("Поздний жим", "2026-11-10", [["bench", 60, 12, 3]]);
  const f = await round01Fixture(page, { workouts: [...cases(), later] });
  await page.clock.setFixedTime(new Date("2026-11-10T00:30:00Z"));
  await open(page);
  await expect(page.getByLabel("Выбрать запись")).toContainText("10 нояб. 2026");
  await change(page);
  await expect(forecast(page)).toContainText(windowText);
  await expect(card(page)).not.toContainText("Цель выполнена");
  await page.clock.setFixedTime(new Date("2026-11-10T12:15:00Z"));
  await page.reload();
  await open(page);
  await expect(card(page)).toContainText("Цель выполнена");
  await expect(forecast(page)).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test.describe("Установленная оболочка", () => {
  test.use({ serviceWorkers: "allow" });
  test("После перезагрузки без сети прогноз доступен с пояснениями и исчезает при паузе в тренировках", async ({ page, context }) => {
    const f = await round01Fixture(page, { workouts: cases() });
    await open(page);
    await change(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    await open(page);
    await expect(forecast(page)).toContainText(windowText);
    await forecast(page).locator("summary").press("Enter");
    await expect(forecast(page).locator("dt")).toHaveCount(6);
    await page.clock.setFixedTime(new Date("2026-11-25T12:00Z"));
    await page.reload();
    await open(page);
    await expect(forecast(page)).toContainText(/Прогноз на паузе|Нужна свежая/);
    await expect(forecast(page)).not.toContainText(windowText);
    expect(f.savedBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});
