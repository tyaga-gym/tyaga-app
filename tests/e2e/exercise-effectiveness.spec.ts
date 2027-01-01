import { expect, test, type Locator, type Page } from "@playwright/test";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", timezoneId: "Europe/Saratov" });
const bench = "Жим штанги лёжа";
const report = (page: Page) => page.getByRole("region", { name: "Моя динамика за 12 недель" });
const trigger = (page: Page) => page.locator(".progress-disclosure > summary").filter({ hasText: "Эффективность упражнений" });
const dates = ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"];
function history() {
  const days = dates.map((date, i) => {
    const w = doneWorkout(`Жим и ноги ${i + 1}`, date, [["bench", 60, 8, 2], ["squat", 90, 8, 3], ["rdl", 70, 8, 1]]);
    const [press, squat, hinge] = w.exercises;
    press.execution = { gripWidthCm: 50 };
    press.sets[1].reps = [8,8,8,9,10,10,11][i];
    press.sets[1].hardestPhase = "early";
    press.sets.unshift({ ...press.sets[0], id: `warm-${i}`, weight: 20, warmup: true, rir: null });
    squat.execution = { squatDepth: "parallel" };
    if (i === 4) hinge.sets[0].rir = null;
    return w;
  });
  const other = dates.slice(1).map((date, i) => {
    const w = doneWorkout(`Широкий хват ${i + 1}`, addCalendarDays(date, -2), [["bench", 60, 8, 2]]);
    w.exercises[0].sets.forEach(s => { s.execution = { gripWidthCm: 65 }; });
    w.exercises[0].sets[1].reps = [8,9,8,10,8,10][i];
    return w;
  });
  return [...days, ...other].reverse();
}
async function open(page: Page) {
  await nav(page, "Прогресс").tap();
  await expect(report(page)).toHaveCount(0);
  await trigger(page).press("Enter");
  await expect(report(page)).toBeVisible();
  return report(page);
}
async function layout(page: Page, view: Locator) {
  for (const zoom of [100, 200]) {
    await page.evaluate(size => { document.documentElement.style.fontSize = `${size}%`; }, zoom);
    expect(await view.evaluate(el => [el, ...el.querySelectorAll("button,summary,h3,small,p,span,div,section,details,article")]
      .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => [x.className, x.textContent?.slice(0, 60), x.clientWidth, x.scrollWidth]))).toEqual([]);
    expect(await view.locator("button,summary").evaluateAll(els => els.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width && (r.height < 44 || r.width < 44 || r.left < 0 || r.right > innerWidth + 1);
    }).map(x => x.textContent))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function capture(page: Page, name: string) {
  if (!process.env.EFFECT_SHOTS) return;
  await page.setViewportSize({ width: 450, height: 2120 });
  await page.evaluate(() => document.fonts.ready);
  const box = trigger(page).locator("..");
  await box.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await box.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.width > 330 && [r.top + 10, r.top + r.height / 2, r.bottom - 10].every(y => el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
  })).toBe(true);
  await box.screenshot({ path: `../../tyaga-effect-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Эффективность: рост, шесть недель плато и нехватка RIR, источник и точный хват в Силе", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: history() });
  const view = await open(page);
  await expect(view).toContainText("Сопоставимых вариантов: 3 из 4");
  await expect(view).toContainText("Прибавка удержалась: 1. Возможное плато: 1.");
  const cards = view.getByRole("article");
  await expect(cards.first()).toContainText("16 → 19 повт.");
  await expect(cards.first()).toContainText("Прибавок: 3 из 5");
  await expect(cards.nth(1)).toContainText("42 дн. · 7 тренировок");
  await expect(cards.last()).toContainText("Не хватает RIR");
  await capture(page, "overview");
  await cards.last().getByRole("button").tap();
  await expect(cards.last()).toContainText("Пропуск не означает отказ");
  await expect(cards.last().getByRole("button", { name: /26 окт. 2026, №1 .*RIR не указан/ })).toHaveCount(1);
  await cards.nth(1).getByRole("button").tap();
  await expect(cards.nth(1).locator("time")).toHaveCount(7);
  await cards.first().getByRole("button").press("Space");
  await expect(cards.first().locator("time")).toHaveCount(6);
  await view.getByText("Как читать отчёт", { exact: true }).tap();
  await layout(page, trigger(page).locator(".."));
  const source = cards.first().getByRole("button", { name: /^Открыть подход: 9 нояб. 2026, №2/ });
  await source.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Жим и ноги 7" });
  const selected = dialog.getByRole("group", { name: `Исходный подход: ${bench}` });
  await expect(selected).toBeFocused();
  await expect(selected).toContainText("60 кг × 11");
  await expect(dialog).toContainText("20 кг");
  await expect(dialog).toContainText("Румынская тяга");
  await page.keyboard.press("Escape");
  await expect(source).toBeFocused();
  await cards.first().getByRole("button", { name: "Открыть в «Силе»" }).tap();
  await expect(page.getByRole("tabpanel", { name: "Сила" })).toBeFocused();
  await expect(page.getByRole("region", { name: "Трудный участок повтора" })).toContainText("Хват 50 см");
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Эффективность: два хвата при одном весе, сравнение без потери повторов и раскрытие источников", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: history() });
  const view = await open(page);
  const button = view.getByRole("button", { name: "Техника", exact: true });
  await button.press("Enter");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  const compare = view.getByRole("region", { name: `Сравнение: ${bench}` });
  await expect(compare).toContainText("Ширина хвата · 60 кг");
  await expect(compare).toContainText("Хват 50 см: на 2 тренировки больше без потери повторов");
  await expect(compare).toContainText("Без потери повторов: 5 из 5");
  await expect(compare).toContainText("Без потери повторов: 3 из 5");
  await capture(page, "grips");
  const wide = compare.locator(".pt-group").filter({ hasText: "Хват 65 см" });
  await wide.locator("summary").tap();
  await layout(page, trigger(page).locator(".."));
  const source = wide.getByRole("button", { name: /7 нояб. 2026, №2/ });
  await source.tap();
  await expect(page.getByRole("dialog", { name: "Широкий хват 6" })).toBeVisible();
  await expect(page.getByRole("group", { name: `Исходный подход: ${bench}` })).toContainText("60 кг × 10");
  await page.keyboard.press("Escape");
  await trigger(page).press("Space");
  await expect(view).toHaveCount(0);
  await trigger(page).press("Enter");
  await expect(view.getByRole("button", { name: "Результаты", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Эффективность: выбор третьего хвата, разные нагрузки, изоляция при смене аккаунта", async ({ page }) => {
  const workouts = history();
  for (const date of dates.slice(1)) {
    const w = doneWorkout("Другой вес", addCalendarDays(date, -1), [["bench", 70, 8, 2]]);
    w.exercises[0].execution = { gripWidthCm: 75 };
    workouts.push(w);
  }
  const f = await round01Fixture(page, { workouts });
  const view = await open(page);
  await view.getByRole("button", { name: /Показать ещё/ }).tap();
  await expect(view.getByRole("article")).toHaveCount(5);
  await view.getByRole("button", { name: "Техника", exact: true }).tap();
  await view.locator("summary").filter({ hasText: "Вариант Б" }).tap();
  await view.getByRole("button", { name: "Хват 75 см", exact: true }).tap();
  await expect(view).toContainText("один вес или уровень помощи");
  await expect(view).not.toContainText("Без потери повторов");
  await layout(page, trigger(page).locator(".."));
  await page.locator(".profile-button").tap();
  await page.getByRole("button", { name: "Редактировать", exact: true }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Выйти из аккаунта", exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Снова в зале" })).toBeVisible();
  await page.getByLabel("Почта").fill("other@example.test");
  await page.getByLabel("Пароль", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Войти в Тягу", exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Сегодня", exact: true })).toBeVisible();
  const other = await open(page);
  await expect(other).toContainText("Пока нет рабочих серий");
  await expect(other).not.toContainText("Хват 75 см");
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test.describe("Установленное приложение", () => {
  test.use({ serviceWorkers: "allow" });
  test("Эффективность: после перезапуска без сети показываем расчёт и открываем полную тренировку", async ({ page, context }) => {
    const f = await round01Fixture(page, { workouts: history() });
    await open(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    const view = await open(page);
    await expect(view).toContainText("Сопоставимых вариантов: 3 из 4");
    const card = view.getByRole("article").first();
    await card.getByRole("button").tap();
    await card.getByRole("button", { name: /^Открыть подход: 9 нояб. 2026, №2/ }).tap();
    await expect(page.getByRole("group", { name: `Исходный подход: ${bench}` })).toBeFocused();
    await expect(page.locator(".detail-set")).toHaveCount(7);
    expect(f.savedBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});
