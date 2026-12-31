import { expect, test } from "@playwright/test";
import { doneWorkout, mark, nav, round01Fixture, startWith } from "./fixtures/round01";

const press = "Жим штанги лёжа";
const row = "Тяга штанги в наклоне";

test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

test("Техника строки: нулевой угол, смена акцента, независимые локти, черновик, история и отчёт", async ({ page }) => {
  const fixture = await round01Fixture(page, { workouts: [] });
  await startWith(page, press, row);
  for (const n of [1, 2, 3]) await mark(page, n, press);
  await mark(page, 1, row, "40");
  const trigger = page.getByRole("button", { name: /Подходы и мышцы:/ });
  const dialog = page.getByRole("dialog", { name: "Нагрузка по мышцам" });
  const technique = dialog.getByText("Техника по подходам", { exact: true });
  await trigger.tap();
  await technique.press("Enter");
  const angles = dialog.getByRole("combobox", { name: "Угол скамьи" });
  await expect(angles).toHaveCount(3);
  await angles.nth(0).selectOption("0");
  await angles.nth(1).selectOption("30");
  await angles.nth(2).selectOption("60");
  await expect(dialog.getByText(/Возможен акцент на верх груди/)).toBeVisible();
  await expect(dialog.getByText(/Акцент смещается к передней дельте/)).toBeVisible();
  const torso = dialog.getByRole("combobox", { name: "Угол корпуса к полу" });
  const elbows = dialog.getByRole("combobox", { name: "Траектория локтей" });
  await torso.selectOption("45");
  await elbows.selectOption("flared");
  await expect(dialog.getByText(/больший акцент на верх спины/)).toBeVisible();
  await elbows.selectOption("");
  await expect(torso).toHaveValue("45");
  await expect(dialog.getByText(/Наклон отличает вариант тяги/)).toBeVisible();
  await elbows.selectOption("tucked");
  await expect(dialog.getByText(/больший акцент на широчайшие/)).toBeVisible();
  await expect(dialog).toContainText("Рабочие подходы: 4 из 6");
  for (const zoom of [100, 150, 200]) {
    await page.evaluate(percent => { document.documentElement.style.fontSize = `${percent}%`; }, zoom);
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await dialog.locator(".session-technique-row select").evaluateAll(els => els.every(el => el.getBoundingClientRect().height >= 44))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("button", { name: "Продолжить тренировку", exact: true }).first().tap();
  await trigger.tap();
  await technique.tap();
  for (const [i, value] of ["0", "30", "60"].entries()) await expect(angles.nth(i)).toHaveValue(value);
  await expect(torso).toHaveValue("45");
  await expect(elbows).toHaveValue("tucked");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  await page.getByTestId("session-item").first().tap();
  const [chest, back] = fixture.savedBodies[0].exercises;
  expect(chest.sets.map(s => s.execution?.benchAngle)).toEqual([0, 30, 60]);
  expect(back.sets[0].execution).toEqual({ elbowPath: "tucked", torsoAngle: 45 });
  const detail = page.getByRole("dialog");
  await expect(detail.locator(".detail-set").first()).toContainText("Скамья 0°");
  await expect(detail.locator(".detail-set").last()).toContainText("Локти ближе к корпусу · Корпус 45°");
  await page.keyboard.press("Escape");
  await nav(page, "Прогресс").tap();
  await page.locator(".progress-disclosure > summary").filter({ hasText: "Аудит гипертрофии" }).tap();
  const card = page.getByRole("region", { name: "Аудит гипертрофии" });
  await expect(card).toContainText("Учтено 4 из 4 рабочих подходов");
  await card.getByRole("button", { name: "Все зоны (22)" }).tap();
  const upper = card.locator('[data-region="chest_upper"]');
  await upper.locator("summary").tap();
  await expect(upper).toContainText("Прямые: 1 · Косвенные: 2");
  await expect(upper.locator(".ha-source small")).toHaveText(["Скамья 0°", "Скамья 30°", "Скамья 60°"]);
  await expect(card.locator('[data-region="delt_front"]')).toContainText("Прямые: 1 · Косвенные: 2");
  await card.locator(".ha-model summary").tap();
  await expect(card).toContainText("Без оценки: 3 из 4");
  expect(await card.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(fixture.errors).toEqual([]);
});

test("Своя амплитуда оставляет подход в отчёте без ложного нуля растяжения", async ({ page }) => {
  const w = doneWorkout("Частичная", "2026-11-09", [["bench", 55, 10, 1]]);
  w.exercises[0].execution = { rom: "custom" };
  const fixture = await round01Fixture(page, { workouts: [w] });
  await nav(page, "Прогресс").tap();
  await page.locator(".progress-disclosure > summary").filter({ hasText: "Аудит гипертрофии" }).tap();
  const card = page.getByRole("region", { name: "Аудит гипертрофии" });
  await expect(card).toContainText("Учтено 1 из 1 рабочих подходов");
  await card.locator(".ha-model summary").tap();
  await expect(card.locator(".ha-sub-meta").filter({ hasText: "растяжении" }).locator("b")).toHaveText("Нет данных");
  await expect(card).toContainText("Без оценки: 1 из 1");
  expect(fixture.errors).toEqual([]);
});

test("Факты и оценка: три укороченных жима не теряются и не считаются растяжением", async ({ page }) => {
  const w = doneWorkout("Три угла", "2026-11-09", [["bench", 50, 8, 3]]);
  w.exercises[0].sets.forEach((s, i) => { s.execution = { benchAngle: i * 30, rom: "shortened_partial" }; });
  const fixture = await round01Fixture(page, { workouts: [w] });
  await nav(page, "Прогресс").tap();
  await page.locator(".progress-disclosure > summary").filter({ hasText: "Аудит гипертрофии" }).tap();
  const card = page.getByRole("region", { name: "Аудит гипертрофии" });
  await expect(card).toContainText("Учтено 3 из 3 рабочих подходов");
  const upper = card.locator('[data-region="chest_upper"]');
  await expect(upper).toContainText("Прямые: 1 · Косвенные: 2");
  await upper.locator("summary").tap();
  await expect(upper).toContainText("По модели: 1,3 усл. ед.");
  await card.locator(".ha-model summary").tap();
  await expect(card.locator(".ha-total-sub")).toContainText("Объём: 2 усл. ед.");
  await expect(card.locator(".ha-sub-meta").filter({ hasText: "растяжении" }).locator("b")).toHaveText("0%");
  expect(fixture.errors).toEqual([]);
});
