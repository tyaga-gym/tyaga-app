import { expect, test, type Page } from "@playwright/test";
import { mark, round01Fixture, startWith } from "./fixtures/round01";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";

test("Открытая тренировка: подсказка следует за вариантом тяги при выборе упражнения и смене режима", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await round01Fixture(page, { workoutView: "gym" });
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ longLevers: true })), BiomechanicsProfileStore.key(fixture.profile.id));
  const cable = "Тяга горизонтального блока";
  const dumbbell = "Тяга гантели одной рукой с опорой";
  await startWith(page, cable, dumbbell);
  const cue = page.locator(".lever-cue");
  await expect(cue).toContainText("без раскачивания");
  await page.getByRole("button", { name: "Упражнения", exact: true }).click();
  await page.getByRole("button", { name: dumbbell, exact: true }).click();
  await expect(cue).toContainText("свободной рукой");
  await page.getByRole("button", { name: "Весь список", exact: true }).click();
  await expect(cue).toHaveText([/без раскачивания/, /свободной рукой/]);
  expect(fixture.errors).toEqual([]);
});

async function withShoulderLog(page: Page, red = false) {
  await page.setViewportSize({ width: 360, height: 800 });
  const fixture = await round01Fixture(page, { workoutView: "gym" });
  await page.evaluate(({ key, red }) => {
    localStorage.setItem(key, JSON.stringify([{ zone: "shoulder_anterior", severity: 2, timestamp: Date.now(), isAcuteNightOrRadiating: red }]));
  }, { key: JointPainStore.key(fixture.profile.id), red });
  return fixture;
}

test("Ограничение плеча в зале и в списке: быстрые замены не переписывают сделанный подход", async ({ page }) => {
  const fixture = await withShoulderLog(page);
  const bench = "Жим штанги лёжа";
  await startWith(page, bench);
  const notice = page.locator(".wv-jg-banner");
  await expect(notice).toContainText("Переднее плечо");
  await expect(notice.getByRole("button", { name: /^Заменить →/ })).toHaveCount(2);
  await mark(page, 1, bench, "60", "8");
  await expect(notice).toContainText("добавь другое упражнение отдельно");
  await page.getByRole("button", { name: "Весь список", exact: true }).click();
  await expect(notice).toContainText("Переднее плечо");
  await expect(notice.getByRole("button")).toHaveCount(0);
  await expect(page.getByLabel(`${bench}, подход 1, вес`, { exact: true })).toHaveValue("60");
  await expect(page.getByRole("button", { name: `Снять отметку: ${bench}, подход 1` })).toBeVisible();
  expect(fixture.errors).toEqual([]);
});

test("При сильной боли предупреждение остаётся на экране даже на упражнении для ног", async ({ page }) => {
  const fixture = await withShoulderLog(page, true);
  await startWith(page, "Жим ногами", "Жим штанги лёжа");
  const alert = page.getByRole("alert").filter({ hasText: "обратись к врачу" });
  await expect(alert).toContainText("Переднее плечо");
  await page.getByRole("button", { name: "Весь список", exact: true }).click();
  await expect(alert).toHaveCount(1);
  await expect(page.locator(".wv-jg-swap-btn, .wv-jg-warmup")).toHaveCount(0);
  expect(fixture.errors).toEqual([]);
});

test("Сбой записи замера не меняет прежний ориентир и не подтверждается как успех", async ({ page }) => {
  const fixture = await round01Fixture(page);
  const key = BiomechanicsProfileStore.key(fixture.profile.id);
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({ longLevers: true, biacromialCm: 40 }));
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v) {
      if (k === key) throw new DOMException("quota", "QuotaExceededError");
      write.call(this, k, v);
    };
  }, key);
  const section = await openSettings(page);
  await section.getByRole("textbox", { name: /^Ширина плеч/ }).fill("42");
  await section.getByRole("button", { name: "Сохранить ширину плеч" }).click();
  await expect(section.getByRole("alert")).toContainText("Не удалось сохранить");
  await expect(section.getByRole("status")).toHaveCount(0);
  await expect(section).toContainText("около 60 см");
  expect(fixture.errors).toEqual([]);
});

test("Замена в зале очищает вес, повторы и RIR, не подставляет расчётный вес гантели", async ({ page }) => {
  const fixture = await withShoulderLog(page);
  await startWith(page, "Жим штанги лёжа");
  const old = "Жим штанги лёжа, подход 1";
  const next = "Жим гантелей лёжа на горизонтальной скамье";
  await page.getByLabel(`${old}, вес`, { exact: true }).fill("80");
  await page.getByLabel(`${old}, повторы`, { exact: true }).fill("8");
  await page.getByLabel(`${old}, RIR`, { exact: true }).fill("2");
  await page.getByRole("button", { name: `Заменить → ${next}`, exact: true }).click();
  for (const field of ["вес", "повторы", "RIR"]) {
    await expect(page.getByLabel(`${next}, подход 1, ${field}`, { exact: true })).toHaveValue("");
  }
  expect(fixture.errors).toEqual([]);
});

test("Снизить нагрузку в гравитроне — увеличить помощь, не уменьшать число килограммов", async ({ page }) => {
  const fixture = await withShoulderLog(page);
  await startWith(page, "Подтягивания с помощью тренажёра");
  const notice = page.locator(".wv-jg-banner");
  await expect(notice).toContainText("увеличь помощь");
  await expect(notice).not.toContainText("% обычного веса");
  expect(fixture.errors).toEqual([]);
});

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Ещё", exact: true }).last().click();
  await page.getByRole("button", { name: /^Мои цели/ }).click();
  return page.getByRole("region", { name: "Антропометрия и длинные рычаги" });
}

test("shoulder measurement is saved explicitly and shows a flat-bench reference, not a safety claim", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const fixture = await round01Fixture(page);
  const section = await openSettings(page);
  const toggle = section.getByRole("checkbox", { name: /^Учитывать длинные конечности/ });
  await toggle.check();

  const shoulder = section.getByRole("textbox", { name: /^Ширина плеч/ });
  const save = section.getByRole("button", { name: "Сохранить ширину плеч" });
  await expect(save).toBeDisabled();
  await shoulder.fill("40,5");
  await expect(section).not.toContainText("61 см");
  await shoulder.press("Enter");
  await expect(section.getByRole("status")).toHaveText("Ширина плеч сохранена.");
  await expect(section).toContainText(/горизонтальной скамье около 61 см/);
  await expect(section).toContainText(/не персональная норма и не гарантия безопасности/);

  await shoulder.fill("62");
  await save.click();
  await expect(shoulder).toHaveAttribute("aria-invalid", "true");
  await expect(section.getByRole("alert")).toBeVisible();
  await expect(section).toContainText(/По сохранённому замеру:.*61 см/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

  await page.reload();
  await openSettings(page);
  await expect(shoulder).toHaveValue("40,5");
  await shoulder.clear();
  await save.click();
  await expect(section.getByRole("status")).toHaveText("Ширина плеч удалена.");
  await expect(section).not.toContainText("61 см");
  await page.reload();
  await openSettings(page);
  await expect(shoulder).toHaveValue("");
  expect(fixture.errors).toEqual([]);
});
