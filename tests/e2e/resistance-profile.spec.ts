import { expect, test, type Page, type Locator } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { nav, round01Fixture, startWith, mark } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
const curl = "Сгибание рук с гантелями";
const lateral = "Махи гантелями в стороны";
const machine = "Разгибания ног в тренажёре";
const panel = (page: Page) => page.getByRole("region", { name: "Разбор сопротивления" });
const input = (root: Locator, name: string) => root.getByRole("textbox", { name, exact: true });
const compare = (page: Page) => panel(page).getByRole("combobox", { name: "Сравнить с упражнением" });
const graph = (page: Page) => panel(page).getByRole("img");
const open = (page: Page) => page.getByText("Профиль сопротивления", { exact: true }).press("Enter");
async function profile(page: Page, id: string, armCm: number) {
  await page.evaluate(({ key, armCm }) => {
    localStorage.setItem(key, JSON.stringify({ longLevers: false, biacromialCm: 40, measurements: { armCm, upperArmCm: 32, forearmCm: 27, torsoCm: 60 } }));
    window.dispatchEvent(new Event("tyaga:biomechanics-profile-change"));
  }, { key: BiomechanicsProfileStore.key(id), armCm });
}
async function library(page: Page, name: string) {
  await nav(page, "Упражнения").tap();
  await page.getByLabel("Поиск упражнений").fill(name);
  await page.getByRole("button", { name: `Техника и мышцы: ${name}`, exact: true }).tap();
  await open(page);
  await expect(panel(page).getByText(name, { exact: true }).first()).toBeVisible();
}
async function fits(page: Page) {
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await panel(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const nodes = panel(page).locator("input:visible,select:visible,button:visible,summary:visible");
    expect(await nodes.evaluateAll(all => all.filter(el => el.getBoundingClientRect().height < 44).map(el => el.outerHTML.slice(0, 100)))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = "100%"; });
}

test("Свободный вес и нижний блок: угол, профиль, общая шкала, смена знака и управление с клавиатуры", async ({ page }) => {
  const fixture = await round01Fixture(page, { workouts: [] });
  await profile(page, fixture.profile.id, 67);
  await library(page, curl);
  const first = panel(page).getByRole("region", { name: curl });
  await expect(graph(page)).toBeVisible();
  await expect(panel(page)).toContainText("Пример расчёта");
  await first.getByText("Параметры расчёта").tap();
  const radius = input(first, "От локтя до хвата, см");
  await expect(radius).toHaveValue("35");
  await expect(radius).toHaveAccessibleDescription("Из профиля");
  await input(first, "Угол в конце, °").fill("120");
  await expect(panel(page)).toContainText("Пик ≈ 34,32 Н·м · на 75% участка");
  await input(first, "Одна гантель, кг").fill("-10");
  await expect(graph(page)).toHaveCount(0);
  await expect(first.getByRole("status")).toContainText("укажи число");
  await input(first, "Одна гантель, кг").fill("12,5");
  await expect(panel(page)).toContainText("Пик ≈ 42,9 Н·м");
  await profile(page, fixture.profile.id, 70);
  await expect(radius).toHaveValue("38");
  await expect(input(first, "Одна гантель, кг")).toHaveValue("12,5");
  await compare(page).selectOption("curl-preacher-ez");
  await expect(panel(page)).toContainText("Пик раньше у варианта «Сгибания с EZ-штангой на скамье Скотта»: 38% против 75% пути.");
  await compare(page).selectOption("curl-cable");
  await expect(graph(page).locator("polyline")).toHaveCount(2);
  await expect(panel(page)).toContainText("сила помогает");
  const slider = panel(page).getByRole("slider", { name: "Положение в повторе" });
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", /0%.*0 Н·м.*0 Н·м/);
  await slider.press("End");
  await expect(slider).toHaveValue("100");
  await panel(page).getByRole("button", { name: "Плечо силы", exact: true }).tap();
  await expect(graph(page)).toHaveAccessibleName(/Плечо силы.*см.*пунктирная/);
  await expect(slider).toHaveAttribute("aria-valuetext", /100%.*см/);
  await fits(page);
  await first.getByRole("button", { name: "Сбросить параметры" }).tap();
  await expect(input(first, "Одна гантель, кг")).toHaveValue("10");
  await compare(page).selectOption("");
  await expect(graph(page).locator("polyline")).toHaveCount(1);
  expect(fixture.errors).toEqual([]);
});

test("Тренажёр: неизвестный профиль, рычаг с дисками и три измерения на одной оси", async ({ page }) => {
  const fixture = await round01Fixture(page);
  await library(page, machine);
  await expect(panel(page)).toContainText("Без численной кривой");
  await expect(graph(page)).toHaveCount(0);
  const mode = panel(page).getByRole("combobox", { name: "Механизм тренажёра" });
  await mode.selectOption("lever");
  await expect(graph(page)).toHaveCount(0);
  for (const [label, value] of [["Диски с одной стороны, кг", "10"], ["От оси до центра дисков, см", "45"],
    ["Начальный угол рычага, °", "30"], ["Конечный угол рычага, °", "150"]]) await input(panel(page), label).fill(value);
  await expect(panel(page)).toContainText("Пик ≈ 44,13 Н·м · на 50% участка");
  await mode.selectOption("measured");
  await expect(graph(page)).toHaveCount(0);
  for (const label of ["Начало", "Середина", "Конец"]) await input(panel(page), `${label}, Н·м`).fill("40");
  await expect(panel(page)).toContainText("момент постоянный: 40 Н·м");
  await expect(panel(page).getByRole("button", { name: "Плечо силы" })).toHaveCount(0);
  await input(panel(page), "Середина, Н·м").fill("45");
  await expect(panel(page)).toContainText("Максимум из трёх точек ≈ 45 Н·м");
  await fits(page);
  await mode.selectOption("unknown");
  await expect(graph(page)).toHaveCount(0);
  expect(fixture.errors).toEqual([]);
});

test("Смена рабочего подхода и эксперименты не переписывают запись, вес и частичную амплитуду", async ({ page }) => {
  const fixture = await round01Fixture(page, { workouts: [] });
  await profile(page, fixture.profile.id, 67);
  await startWith(page, lateral);
  await expect(page.getByLabel(`${lateral}, подход 1, вес`, { exact: true })).toBeVisible();
  await mark(page, 1, lateral, "10");
  await page.getByLabel(`${lateral}, подход 2, вес`, { exact: true }).fill("15");
  await mark(page, 2, lateral, "15");
  await page.getByRole("button", { name: /Подходы и мышцы:/ }).tap();
  const dialog = page.getByRole("dialog", { name: "Нагрузка по мышцам" });
  await dialog.getByText("Амплитуда по подходам", { exact: true }).tap();
  await dialog.getByRole("combobox", { name: `${lateral} · подход 2` }).selectOption("shortened_partial");
  await open(page);
  await expect(panel(page)).toContainText("Пик ≈ 65,7 Н·м · в конце");
  const row = panel(page).getByRole("combobox", { name: "Рабочий подход" });
  await expect(row.locator("option")).toHaveCount(2);
  await row.selectOption({ index: 1 });
  await expect(graph(page)).toHaveCount(0);
  const weight = input(panel(page), "Одна гантель, кг");
  await expect(weight).toHaveValue("15");
  await expect(weight).toHaveAccessibleDescription("Из записи");
  await input(panel(page), "Угол в начале, °").fill("60");
  await input(panel(page), "Угол в конце, °").fill("90");
  await weight.fill("20");
  await expect(panel(page)).toContainText("Пик ≈ 131,41 Н·м");
  await compare(page).selectOption("lateral-machine");
  await expect(panel(page)).toContainText("Показана одна кривая");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  await expect.poll(() => fixture.savedBodies.length).toBe(1);
  const sets = fixture.savedBodies[0].exercises[0].sets;
  expect(sets[0].weight).toBe(10);
  expect(sets[1].weight).toBe(15);
  expect(sets[1].execution).toEqual({ rom: "shortened_partial" });
  expect(JSON.stringify(fixture.savedBodies)).not.toMatch(/armCm|upperArmCm|resistance|measurements|torque|radius/);
  expect(fixture.errors).toEqual([]);
});

test("Программа: для тяги берём угол плана, пример не затрагивает сохранённую программу", async ({ page }) => {
  const { exercises } = makeWorkout(["rdl"]);
  exercises[0].execution = { torsoAngle: 60 };
  exercises[0].sets.forEach(set => { set.weight = 55; });
  const routines: Routine[] = [{ id: "rdl-profile", name: "Моя тяга", revision: 1, notes: "", exercises, days: [1],
    progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 }];
  const fixture = await round01Fixture(page, { routines });
  await profile(page, fixture.profile.id, 67);
  await nav(page, "Программы").tap();
  await page.getByRole("button", { name: "Редактировать программу Моя тяга" }).tap();
  const editor = page.getByRole("dialog", { name: "Редактировать программу" });
  await editor.locator(".routine-more > summary").tap();
  await open(page);
  await panel(page).getByText("Параметры расчёта").tap();
  await expect(input(panel(page), "Угол в начале, °")).toHaveValue("60");
  await expect(input(panel(page), "От таза до плеча, см")).toHaveValue("60");
  const weight = input(panel(page), "Штанга вместе с грифом, кг");
  await expect(weight).toHaveValue("55");
  await expect(weight).toHaveAccessibleDescription("Из записи");
  await weight.fill("80");
  await weight.press("Enter");
  await expect(editor.getByLabel("Начальный вес, кг", { exact: true })).toHaveValue("55");
  await expect(panel(page)).toContainText("Пик ≈ 235,36 Н·м · в начале");
  await input(panel(page), "Угол в начале, °").fill("30");
  await expect(editor.getByRole("combobox", { name: "Угол корпуса к полу" })).toBeHidden();
  await editor.getByText("Техника по умолчанию", { exact: true }).tap();
  await expect(editor.getByRole("combobox", { name: "Угол корпуса к полу" })).toHaveValue("60");
  await fits(page);
  expect(fixture.errors).toEqual([]);
});

test.describe("Сопротивление без сети", () => {
  test.use({ serviceWorkers: "allow" });
  test("Модуль сравнения впервые открывается в офлайне после перезагрузки", async ({ page, context }) => {
    const fixture = await round01Fixture(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    await library(page, lateral);
    await compare(page).selectOption("lateral-cable-single");
    await expect(graph(page).locator("polyline")).toHaveCount(2);
    await expect(panel(page)).toContainText("Когда мышца длиннее");
    expect(fixture.errors).toEqual([]);
  });
});
