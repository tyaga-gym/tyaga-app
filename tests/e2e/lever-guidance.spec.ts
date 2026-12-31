import { expect, test, type Page } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { mark, nav, round01Fixture } from "./fixtures/round01";

const measurements = { femurCm: 48, tibiaCm: 40, torsoCm: 50, armCm: 65, ankleLeftCm: 0, ankleRightCm: 8.5 };
const hinge = "Румынская тяга со штангой";
const angle = "Угол корпуса к полу";
test.use({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });

async function setup(page: Page, routines: Routine[] = []) {
  const fixture = await round01Fixture(page, { routines });
  await page.evaluate(({ key, measurements }) => {
    localStorage.setItem(key, JSON.stringify({ longLevers: false, biacromialCm: null, measurements }));
    window.dispatchEvent(new Event("tyaga:biomechanics-profile-change"));
  }, { key: BiomechanicsProfileStore.key(fixture.profile.id), measurements });
  return fixture;
}

test("Румынская тяга: угол плана, изменение и сброс в подходе, история без личных замеров", async ({ page }) => {
  const { exercises } = makeWorkout(["rdl"]);
  exercises[0].sets = exercises[0].sets.slice(0, 2).map(s => ({ ...s, weight: 40, reps: 8 }));
  exercises[0].execution = { rdlKnee: "bent" };
  const routines: Routine[] = [{ id: "reach", name: "Моя тяга", revision: 1, notes: "", exercises, days: [1],
    progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 }];
  const fixture = await setup(page, routines);
  await page.route("**/api/routines", route => {
    const body = route.request().postDataJSON() as Routine;
    routines[0] = { ...body, revision: body.revision + 1 };
    return route.fulfill({ json: { routine: routines[0] } });
  });
  await nav(page, "Программы").tap();
  await page.getByRole("button", { name: "Редактировать программу Моя тяга" }).tap();
  const editor = page.getByRole("dialog", { name: "Редактировать программу" });
  await editor.locator(".routine-more > summary").tap();
  await editor.getByText("Техника по умолчанию", { exact: true }).press("Enter");
  const select = editor.getByRole("combobox", { name: angle });
  await expect(select).toHaveValue("");
  await expect(editor).toContainText("укажи угол корпуса");
  await select.selectOption("30");
  await expect(editor).toContainText("40 см ниже таза");
  await editor.getByRole("button", { name: "Сохранить программу", exact: true }).tap();
  await expect(editor).toHaveCount(0);
  expect(routines[0].exercises[0].execution).toEqual({ rdlKnee: "bent", torsoAngle: 30 });
  expect(JSON.stringify(routines[0])).not.toMatch(/armCm|torsoCm|leverMeasurements/);
  await page.reload();
  await page.getByRole("button", { name: "Начать тренировку", exact: true }).first().tap();
  await expect(page.locator(".lever-cue")).toContainText("Сохрани выбранное сгибание");
  for (const n of [1, 2]) await mark(page, n, hinge);
  await page.getByRole("button", { name: /Подходы и мышцы:/ }).tap();
  const modal = page.getByRole("dialog", { name: "Нагрузка по мышцам" });
  await modal.getByText("Техника по подходам", { exact: true }).tap();
  const row = (n: number) => modal.getByRole("group", { name: `${hinge} · подход ${n}`, exact: true });
  for (const n of [1, 2]) await row(n).getByText("Что меняется", { exact: true }).tap();
  const override = row(1).getByRole("combobox", { name: angle });
  await expect(override.locator("option:checked")).toHaveText("Как в упражнении: 30°");
  await override.selectOption("0");
  await expect(row(1)).toContainText("65 см ниже таза");
  await expect(row(2)).toContainText("40 см ниже таза");
  await override.selectOption("");
  await expect(row(1)).toContainText("40 см ниже таза");
  await override.selectOption("60");
  await expect(row(1)).toContainText("22 см ниже таза");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await modal.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.evaluate(() => { document.documentElement.style.fontSize = "100%"; });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  await expect.poll(() => fixture.savedBodies.length).toBe(1);
  const saved = fixture.savedBodies[0];
  expect(saved.exercises[0].execution?.torsoAngle).toBe(30);
  expect(saved.exercises[0].sets.map(s => s.execution?.torsoAngle)).toEqual([60, undefined]);
  expect(JSON.stringify(saved)).not.toMatch(/armCm|torsoCm|leverMeasurements/);
  await page.reload();
  await nav(page, "История").tap();
  await page.getByTestId("session-item").filter({ hasText: routines[0].name }).tap();
  const sets = page.getByRole("dialog", { name: routines[0].name, exact: true }).locator(".detail-set");
  await expect(sets.nth(0)).toContainText("Корпус 60°");
  await expect(sets.nth(1)).toContainText("Корпус 30°");
  expect(fixture.errors).toEqual([]);
});

test("Библиотека: оценки только на устройстве, угол свободного приседа не переходит к платформе", async ({ page }) => {
  const fixture = await setup(page);
  const bodies: string[] = [];
  await page.route("**/api/v4/biomechanics/resolve", route => {
    bodies.push(route.request().postData() ?? "");
    return route.fulfill({ status: 503 });
  });
  await nav(page, "Упражнения").tap();
  await page.getByRole("button", { name: "Биомеханика", exact: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Биомеханика упражнения" });
  const query = dialog.getByLabel("Описание тренажёра или упражнения для ИИ-агента");
  const select = dialog.getByRole("combobox", { name: angle });
  await query.fill("Приседания со штангой");
  await query.press("Enter");
  await expect(dialog).toContainText("бедро на 8 см длиннее голени");
  await select.selectOption("60");
  await expect(dialog).toContainText("25 см впереди таза");
  await select.selectOption("");
  await expect(dialog).not.toContainText("впереди таза");
  await query.fill("Жим ногами, стопы низко");
  await query.press("Enter");
  await expect(dialog).toContainText("проверь левую пятку");
  await expect(select).toHaveCount(0);
  await query.fill("Гакк-присед");
  await query.press("Enter");
  await expect(dialog.getByRole("button", { name: "До параллели", exact: true })).toBeVisible();
  await expect(select).toHaveCount(0);
  await expect(dialog).not.toContainText("По твоим замерам");
  await query.fill(hinge);
  await query.press("Enter");
  await expect(select).toHaveValue("");
  await select.selectOption("30");
  await expect(dialog).toContainText("40 см ниже таза");
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(bodies.length).toBeGreaterThan(0);
  for (const raw of bodies) expect(raw).not.toMatch(/ankleLeftCm|torsoCm|armCm|femurCm|tibiaCm|measurements/i);
  expect(fixture.errors).toEqual([]);
});
