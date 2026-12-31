import { expect, test } from "@playwright/test";
import { lowerLabels } from "@tyaga-app/core/domain/SetTechnique";
import { makeWorkout } from "@tyaga-app/core/lib/model";
import type { Routine } from "@tyaga-app/core/lib/types";
import { doneWorkout, mark, nav, openExerciseSwap, round01Fixture } from "./fixtures/round01";

const squat = "Приседания со штангой";
const press = "Жим ногами";
const hinge = "Румынская тяга со штангой";
const calf = "Подъём на носки стоя в тренажёре";
const seated = "Сгибание ног сидя";
const prone = "Сгибание ног лёжа";

test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

test("Техника ног: независимые подходы, наследование, история и мобильная вёрстка", async ({ page }) => {
  const { exercises } = makeWorkout(["squat", "legpress", "rdl", "calf-standing-machine", "legcurl-seated", "legcurl-prone"]);
  for (const [i, entry] of exercises.entries()) {
    entry.sets = entry.sets.slice(0, i < 2 || i === 4 ? 2 : 1).map(set => ({ ...set, weight: 40, reps: 8 }));
  }
  exercises[1].execution = { footHeight: "mid" };
  const routine: Routine = {
    id: "lower-routine", revision: 1, name: "Техника ног", notes: "", days: [1], exercises,
    progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5,
  };
  const fixture = await round01Fixture(page, { routines: [routine], workoutView: "list" });
  await page.getByRole("button", { name: "Начать тренировку", exact: true }).tap();
  for (const name of [squat, press, hinge, calf, seated, prone]) {
    for (const number of [squat, press, seated].includes(name) ? [1, 2] : [1]) {
      await page.getByLabel(`${name}, подход ${number}, повторы`, { exact: true }).fill("9");
      await mark(page, number, name);
      await expect(page.getByRole("button", { name: `Снять отметку: ${name}, подход ${number}`, exact: true })).toBeVisible();
    }
  }
  await expect(page.getByRole("button", { name: /Подходы и мышцы: 9 из 9/ })).toBeVisible();

  const modal = page.getByRole("dialog", { name: "Нагрузка по мышцам" });
  const row = (name: string, n: number) => modal.getByRole("group", { name: `${name} · подход ${n}`, exact: true });
  const depth1 = row(squat, 1).getByRole("combobox", { name: "Глубина приседа", exact: true });
  const depth2 = row(squat, 2).getByRole("combobox", { name: "Глубина приседа", exact: true });
  const pressDepth = row(press, 1).getByRole("combobox", { name: "Глубина жима ногами", exact: true });
  const foot1 = row(press, 1).getByRole("combobox", { name: "Высота стоп на платформе", exact: true });
  const foot2 = row(press, 2).getByRole("combobox", { name: "Высота стоп на платформе", exact: true });
  const rdlKnee = row(hinge, 1).getByRole("combobox", { name: "Сгибание коленей в тяге", exact: true });
  const calfKnee = row(calf, 1).getByRole("combobox", { name: "Положение коленей в подъёме на носки", exact: true });
  const open = async () => {
    await page.getByRole("button", { name: /Подходы и мышцы:/ }).tap();
    await modal.getByText("Техника по подходам", { exact: true }).tap();
  };

  await open();
  await modal.getByText("Амплитуда по подходам", { exact: true }).tap();
  await modal.getByRole("combobox", { name: `${press} · подход 1`, exact: true }).selectOption("lengthened_partial");
  await modal.getByRole("combobox", { name: `${seated} · подход 2`, exact: true }).selectOption("shortened_partial");
  await modal.getByText("Амплитуда по подходам", { exact: true }).tap();
  await depth1.selectOption("below");
  await depth2.selectOption("above");
  await rdlKnee.selectOption("bent");
  await calfKnee.selectOption("straight");
  await pressDepth.selectOption("deep");
  await expect(foot1.locator("option:checked")).toHaveText(`Как в упражнении: ${lowerLabels.footHeight.mid}`);
  await foot1.selectOption("high");
  await foot2.selectOption("low");
  await foot1.selectOption("");
  await expect(foot1.locator("option:checked")).toHaveText(`Как в упражнении: ${lowerLabels.footHeight.mid}`);
  await expect(foot2).toHaveValue("low");
  await expect(pressDepth).toHaveValue("deep");

  for (const number of [1, 2]) await row(squat, number).getByText("Что меняется", { exact: true }).tap();
  const guide1 = row(squat, 1).locator(".session-technique-guide");
  const guide2 = row(squat, 2).locator(".session-technique-guide");
  await expect(guide1.locator("dt")).toHaveText(["Акцент", "Длина мышцы", "Пик сопротивления"]);
  await expect(guide1.locator("dd")).toHaveText([/\S/, /\S/, /\S/]);
  expect(await guide2.locator("dd").allTextContents()).not.toEqual(await guide1.locator("dd").allTextContents());
  await row(press, 1).getByText("Что меняется", { exact: true }).tap();
  await expect(row(press, 1).locator(".session-technique-guide")).toContainText("Отмечена работа в растянутой части движения.");
  const curls = modal.locator(".session-technique-guide").filter({ hasText: /Сгибание ног (сидя|лёжа)/ });
  await expect(curls).toHaveCount(2);
  await expect(modal.getByRole("group", { name: /^Сгибание ног/ })).toHaveCount(0);
  for (const name of [seated, prone]) await curls.getByText(name, { exact: true }).tap();
  await expect(curls.locator("dd")).toHaveCount(6);
  await expect(curls.filter({ hasText: seated })).toContainText("длиннее, чем лёжа");
  await expect(curls.filter({ hasText: prone })).toContainText("короче, чем сидя");

  for (const zoom of [100, 150, 200]) {
    await page.evaluate(percent => { document.documentElement.style.fontSize = `${percent}%`; }, zoom);
    expect(await modal.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const targets = await modal.locator(".session-technique-fields select, .session-technique-guide > summary").evaluateAll(els => {
      const dialog = els[0].closest("dialog")!.getBoundingClientRect();
      return els.every(el => {
        const box = el.getBoundingClientRect();
        return box.height >= 44 && box.left >= dialog.left && box.right <= dialog.right + 1;
      });
    });
    expect(targets, `Настройки и памятки помещаются в диалог при ${zoom}%`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("button", { name: "Продолжить тренировку", exact: true }).first().tap();
  await open();
  await expect(depth1).toHaveValue("below");
  await expect(depth2).toHaveValue("above");
  await expect(rdlKnee).toHaveValue("bent");
  await expect(calfKnee).toHaveValue("straight");
  await expect(pressDepth).toHaveValue("deep");
  await expect(foot1.locator("option:checked")).toHaveText(`Как в упражнении: ${lowerLabels.footHeight.mid}`);
  await expect(foot2).toHaveValue("low");
  await modal.getByText("Амплитуда по подходам", { exact: true }).tap();
  await expect(modal.getByRole("combobox", { name: `${press} · подход 1`, exact: true })).toHaveValue("lengthened_partial");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  await expect.poll(() => fixture.savedBodies.length).toBe(1);
  const [savedSquat, savedPress, savedHinge, savedCalf] = fixture.savedBodies[0].exercises;
  expect(savedSquat.sets.map(set => set.execution?.squatDepth)).toEqual(["below", "above"]);
  expect(savedPress.execution?.footHeight).toBe("mid");
  expect(savedPress.sets.map(set => set.execution)).toEqual([
    { pressDepth: "deep", rom: "lengthened_partial" },
    { footHeight: "low" },
  ]);
  expect(savedHinge.sets[0].execution?.rdlKnee).toBe("bent");
  expect(savedCalf.sets[0].execution?.calfKnee).toBe("straight");

  await page.reload();
  await nav(page, "История").tap();
  await page.getByTestId("session-item").filter({ hasText: routine.name }).tap();
  const detail = page.getByRole("dialog", { name: routine.name, exact: true });
  const loggedSets = (name: string) => detail.locator(".detail-exercise").filter({
    has: page.getByRole("heading", { name, exact: true }),
  }).locator(".detail-set");
  await expect(loggedSets(squat).nth(0)).toContainText(lowerLabels.squatDepth.below);
  await expect(loggedSets(squat).nth(1)).toContainText(lowerLabels.squatDepth.above);
  await expect(loggedSets(press).nth(0)).toContainText(`Стопы: ${lowerLabels.footHeight.mid.toLowerCase()}`);
  await expect(loggedSets(press).nth(1)).toContainText(`Стопы: ${lowerLabels.footHeight.low.toLowerCase()}`);
  await page.keyboard.press("Escape");
  await nav(page, "Прогресс").tap();
  await page.locator(".progress-disclosure > summary").filter({ hasText: "Аудит гипертрофии" }).tap();
  const card = page.getByRole("region", { name: "Аудит гипертрофии" });
  await expect(card).toContainText("Учтено 9 из 9 рабочих подходов");
  await card.getByRole("button", { name: "Все зоны (22)" }).tap();
  const adductors = card.locator('[data-region="adductor_magnus"]');
  await adductors.locator("summary").tap();
  await expect(adductors).toContainText("Прямые: 2 · Косвенные: 3");
  await expect(adductors).toContainText("Не входит в оценку покрытия");
  await expect(adductors).toContainText("Ниже параллели");
  await expect(adductors).toContainText("Выше параллели");
  await expect(card.locator('[data-region="hams_hinge"]')).toContainText("Прямые: 1 · Косвенные: 0");
  await expect(card.locator('[data-region="hams_knee_flexion"]')).toContainText("Прямые: 3 · Косвенные: 0");
  expect(fixture.errors).toEqual([]);
});

test("Техника в программе: сохранение по умолчанию и разные подходы в аудите плана", async ({ page }) => {
  const { exercises } = makeWorkout(["legpress"]);
  exercises[0].execution = { tempo: "3-0-1" };
  exercises[0].sets[0].execution = { pressDepth: "shallow" };
  const routines: Routine[] = [{ id: "leg-defaults", revision: 1, name: "Платформа", notes: "", days: [1], exercises,
    progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 }];
  const { errors } = await round01Fixture(page, { routines });
  await page.route("**/api/routines", route => {
    const body = route.request().postDataJSON() as Routine;
    routines[0] = { ...body, revision: body.revision + 1 };
    return route.fulfill({ json: { routine: routines[0] } });
  });
  await nav(page, "Программы").tap();
  await page.getByRole("button", { name: "Редактировать программу Платформа" }).tap();
  const dialog = page.getByRole("dialog", { name: "Редактировать программу" });
  await dialog.locator(".routine-more > summary").tap();
  await expect(dialog.getByLabel("Глубина жима ногами")).toBeHidden();
  const technique = dialog.getByText("Техника по умолчанию", { exact: true });
  expect(await technique.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await technique.tap();
  await dialog.getByLabel("Глубина жима ногами").selectOption("deep");
  await dialog.getByLabel("Высота стоп на платформе").selectOption("high");
  await expect(dialog.getByRole("group", { name: "Техника: Жим ногами" })).toContainText("Квадрицепс продолжает работать");
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await dialog.getByRole("button", { name: "Сохранить программу", exact: true }).tap();
  await expect(dialog).toHaveCount(0);
  expect(routines[0].exercises[0].execution).toEqual({ tempo: "3-0-1", pressDepth: "deep", footHeight: "high" });
  expect(routines[0].exercises[0].sets[0].execution).toEqual({ pressDepth: "shallow" });
  await page.reload();
  await nav(page, "Прогресс").tap();
  await page.locator(".progress-disclosure > summary").filter({ hasText: "Аудит гипертрофии" }).tap();
  const card = page.getByRole("region", { name: "Аудит гипертрофии" });
  await card.getByRole("button", { name: "План", exact: true }).tap();
  const glutes = card.locator('[data-region="glutes_stretched"]');
  await glutes.locator("summary").tap();
  await expect(glutes).toContainText("Прямые: 2 · Косвенные: 1");
  await expect(glutes.locator(".ha-source small")).toHaveText(["Неглубоко · Стопы: высоко", "Глубоко · Стопы: высоко"]);
  expect(errors).toEqual([]);
});

test("Замена приседа тягой: прежняя глубина не меняет порядок подстановки рабочих весов", async ({ page }) => {
  const old = doneWorkout("Тяга", "2026-11-03", [["rdl", 60, 8, 3]]);
  old.exercises[0].sets.forEach((s, i) => { s.weight += i * 5; });
  const { exercises } = makeWorkout(["squat"]);
  exercises[0].sets.forEach((s, i) => {
    s.weight = 0;
    s.execution = { squatDepth: i === 1 ? "below" : "above" };
  });
  const routine: Routine = { id: "leg-swap", revision: 1, name: "Ноги", notes: "", days: [1], exercises,
    progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 };
  const fixture = await round01Fixture(page, { workouts: [old], routines: [routine] });
  await page.getByRole("button", { name: "Начать тренировку", exact: true }).tap();
  const swap = await openExerciseSwap(page, squat);
  await swap.getByRole("searchbox").fill(hinge);
  await swap.getByRole("button", { name: new RegExp(`^${hinge}`) }).first().tap();
  for (const n of [1, 2, 3]) {
    await expect(page.getByLabel(`${hinge}, подход ${n}, вес`, { exact: true })).toHaveValue(String(55 + 5 * n));
  }
  await mark(page, 1, hinge);
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  await expect.poll(() => fixture.savedBodies.length).toBe(1);
  expect(fixture.savedBodies[0].exercises[0].sets[0].execution?.squatDepth).toBeUndefined();
  expect(fixture.errors).toEqual([]);
});

test("Библиотека: глубина и положение стоп пересчитываются отдельно, а у приседа нет платформы", async ({ page }) => {
  const { errors } = await round01Fixture(page);
  await page.route("**/api/v4/biomechanics/resolve", route => route.fulfill({ status: 503 }));
  await nav(page, "Упражнения").tap();
  await page.getByRole("button", { name: "Биомеханика", exact: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Биомеханика упражнения" });
  const query = dialog.getByLabel("Описание тренажёра или упражнения для ИИ-агента");
  await query.fill("Жим ногами, стопы высоко");
  await query.press("Enter");
  await dialog.getByRole("button", { name: "Неглубоко", exact: true }).tap();
  await expect(dialog).toContainText("Растяж. 1/3");
  await dialog.getByRole("button", { name: "Низко", exact: true }).tap();
  await dialog.getByRole("button", { name: "Глубоко", exact: true }).tap();
  await expect(dialog.getByRole("button", { name: "Низко", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog).toContainText("Растяж. 3/3");
  await expect(dialog).toContainText("нужна кривая конкретного тренажёра");
  await page.route("**/api/v4/biomechanics/clarify", route => route.fulfill({ json: { ok: true } }));
  await query.fill("Жим ногами");
  await query.press("Enter");
  await expect(dialog).toContainText("Постановка стоп на платформе?");
  const shallow = dialog.getByRole("button", { name: "Неглубоко", exact: true });
  await shallow.tap();
  await dialog.getByRole("button", { name: "Высоко", exact: true }).tap();
  await expect(shallow).toHaveAttribute("aria-pressed", "true");
  await expect(dialog).toContainText("Растяж. 1/3");
  await query.fill("Приседания со штангой");
  await query.press("Enter");
  await dialog.getByRole("button", { name: "Ниже параллели" }).tap();
  await expect(dialog.getByRole("group", { name: "Высота стоп на платформе" })).toHaveCount(0);
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
