import { expect, test, type Page } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { leverFields, type LeverMeasurements } from "@tyaga-app/core/domain/LeverMeasurements";
import { round01Fixture, startWith } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });

const title = "Пропорции и подвижность";
async function openMeasurements(page: Page) {
  await page.getByRole("button", { name: "Ещё", exact: true }).last().click();
  await page.getByRole("button", { name: /^Мои цели/ }).click();
  const section = page.getByRole("region", { name: "Антропометрия и длинные рычаги" });
  const summary = section.getByText(title, { exact: true });
  await summary.tap();
  const form = section.getByRole("form", { name: title, exact: true });
  await expect(form.getByRole("textbox")).toHaveCount(8);
  await expect(section.getByRole("textbox", { name: /^Ширина плеч/ })).toHaveCount(1);
  return {
    section, form, summary,
    toggle: section.getByRole("checkbox", { name: /^Учитывать длинные конечности/ }),
    input: (key: keyof LeverMeasurements) => form.getByRole("textbox", { name: `${leverFields[key].label}, см`, exact: true }),
    save: form.getByRole("button", { name: "Сохранить замеры", exact: true }),
    clear: form.getByRole("button", { name: "Очистить замеры", exact: true }),
  };
}

test("Замеры без режима длинных конечностей: черновик, десятичная запятая, ноль, перезагрузка и очистка", async ({ page }) => {
  const fixture = await round01Fixture(page);
  const key = BiomechanicsProfileStore.key(fixture.profile.id);
  const stored = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "{}"), key);
  const { section, form, toggle, input, save, clear } = await openMeasurements(page);
  await expect(toggle).not.toBeChecked();
  await expect(save).toBeDisabled();
  await expect(clear).toBeDisabled();
  await expect(form).toContainText("синхронизируются с твоим аккаунтом и входят в резервную копию. Напарники их не видят.");
  await input("femurCm").fill("45,5");
  await input("ankleLeftCm").fill("0");
  await toggle.check();
  const shoulder = section.getByRole("textbox", { name: /^Ширина плеч/ });
  await shoulder.fill("40,5");
  await shoulder.press("Enter");
  await toggle.uncheck();
  await expect(input("femurCm")).toHaveValue("45,5");
  await expect(input("ankleLeftCm")).toHaveValue("0");
  expect((await stored()).measurements).toBeUndefined();
  await input("tibiaCm").fill("40");
  await input("ankleRightCm").fill("8.5");
  await save.tap();
  await expect(form.getByRole("status")).toHaveText("Замеры сохранены на устройстве.");
  await expect(form).toContainText("Бедро / голень: 1,14");
  await expect(form).toContainText("слева 0 см, справа 8,5 см");
  expect(await stored()).toMatchObject({ longLevers: false, biacromialCm: 40.5 });
  expect((await stored()).measurements).toEqual({ femurCm: 45.5, tibiaCm: 40, ankleLeftCm: 0, ankleRightCm: 8.5 });

  await page.reload();
  await openMeasurements(page);
  await expect(toggle).not.toBeChecked();
  await expect(input("femurCm")).toHaveValue("45,5");
  await expect(input("ankleLeftCm")).toHaveValue("0");
  await expect(input("ankleRightCm")).toHaveValue("8,5");
  await input("tibiaCm").clear();
  await input("tibiaCm").press("Enter");
  expect((await stored()).measurements).toEqual({ femurCm: 45.5, ankleLeftCm: 0, ankleRightCm: 8.5 });
  await clear.tap();
  await expect(form.getByRole("status")).toHaveText("Замеры удалены с устройства.");
  await expect(form).not.toContainText("По сохранённым замерам");
  await expect(clear).toBeDisabled();
  await page.reload();
  await openMeasurements(page);
  await expect(toggle).not.toBeChecked();
  expect(await form.getByRole("textbox").evaluateAll(inputs => inputs.every(el => (el as HTMLInputElement).value === ""))).toBe(true);
  await toggle.check();
  await expect(shoulder).toHaveValue("40,5");
  expect(fixture.errors).toEqual([]);
});

test("Ширина плеч и сегменты руки сохраняются раздельно, ориентир жима включается только вручную", async ({ page }) => {
  const fixture = await round01Fixture(page);
  const key = BiomechanicsProfileStore.key(fixture.profile.id);
  const stored = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "{}"), key);
  const { section, form, input, toggle, save, clear } = await openMeasurements(page);
  const shoulder = section.getByRole("textbox", { name: /^Ширина плеч/ });
  const saveShoulder = section.getByRole("button", { name: "Сохранить ширину плеч" });
  await expect(toggle).not.toBeChecked();
  await expect(shoulder).toHaveValue("");
  await expect(shoulder).toHaveAccessibleDescription(/30–60 см/);
  for (const raw of ["29,9", "60.1", "40,51"]) {
    await shoulder.fill(raw);
    await saveShoulder.tap();
    await expect(shoulder).toHaveAttribute("aria-invalid", "true");
    await expect(toggle).not.toBeChecked();
    expect((await stored()).biacromialCm ?? null).toBeNull();
  }
  await input("upperArmCm").fill("34,5");
  await input("forearmCm").fill("27.1");
  await shoulder.fill("40,5");
  await saveShoulder.tap();
  await expect(section.getByRole("status")).toHaveText("Ширина плеч сохранена.");
  expect(await stored()).toEqual({ longLevers: false, biacromialCm: 40.5 });
  await expect(input("armCm")).toHaveValue("");
  await expect(section).not.toContainText("ориентир хвата");
  await save.tap();
  await expect(form).toContainText("Плечо на 7,4 см длиннее предплечья");
  await expect(toggle).not.toBeChecked();
  expect(await stored()).toEqual({ longLevers: false, biacromialCm: 40.5, measurements: { upperArmCm: 34.5, forearmCm: 27.1 } });
  await page.reload();
  await openMeasurements(page);
  await expect(shoulder).toHaveValue("40,5");
  await expect(input("upperArmCm")).toHaveValue("34,5");
  await expect(input("forearmCm")).toHaveValue("27,1");
  await expect(input("armCm")).toHaveValue("");
  await toggle.check();
  await expect(shoulder).toHaveCount(1);
  await expect(section).toContainText("горизонтальной скамье около 61 см");
  await toggle.uncheck();
  await expect(section).not.toContainText("ориентир хвата");
  await expect(shoulder).toHaveValue("40,5");
  await input("armCm").fill("69,5");
  await input("upperArmCm").clear();
  await save.tap();
  await expect(form).toContainText("длину плеча той же руки");
  expect((await stored()).measurements).toEqual({ armCm: 69.5, forearmCm: 27.1 });
  await shoulder.clear();
  await shoulder.press("Enter");
  expect(await stored()).toEqual({ longLevers: false, biacromialCm: null, measurements: { armCm: 69.5, forearmCm: 27.1 } });
  await clear.tap();
  expect(await stored()).toEqual({ longLevers: false, biacromialCm: null, measurements: null });
  expect(fixture.errors).toEqual([]);
});

test("Ошибки замеров не стирают сохранённое и не подтверждают запись при нехватке места", async ({ page }) => {
  const fixture = await round01Fixture(page);
  const key = BiomechanicsProfileStore.key(fixture.profile.id);
  const { form, input, save, clear } = await openMeasurements(page);
  await input("ankleLeftCm").fill("0");
  await save.tap();
  await expect(form.getByRole("status")).toBeVisible();
  await input("torsoCm").fill("0");
  await input("armCm").fill("55,25");
  await input("upperArmCm").fill("9,9");
  await input("forearmCm").fill("65.1");
  await input("ankleLeftCm").fill("31");
  await save.tap();
  await expect(input("torsoCm")).toBeFocused();
  for (const field of ["torsoCm", "armCm", "upperArmCm", "forearmCm", "ankleLeftCm"] as const) {
    await expect(input(field)).toHaveAttribute("aria-invalid", "true");
    await expect(input(field)).toHaveAccessibleDescription(/Укажи от/);
  }
  await expect(form.getByRole("status")).toHaveCount(0);
  await expect(form).toContainText("слева 0 см");
  await expect(input("upperArmCm")).toHaveAccessibleDescription(/от 10 до 65 см/);
  await expect(input("forearmCm")).toHaveAccessibleDescription(/от 10 до 65 см/);
  await input("torsoCm").fill("51");
  await input("armCm").fill("65,5");
  await input("upperArmCm").fill("10");
  await input("forearmCm").fill("65");
  await input("ankleLeftCm").fill("7");
  await expect(form.getByRole("alert")).toHaveCount(0);
  await page.evaluate(k => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(name, value) {
      if (name === k) throw new DOMException("quota", "QuotaExceededError");
      write.call(this, name, value);
    };
  }, key);
  for (const action of [save, clear]) {
    await action.tap();
    await expect(form.getByRole("alert")).toContainText("Не удалось записать");
    await expect(form.getByRole("status")).toHaveCount(0);
    await expect(input("armCm")).toHaveValue("65,5");
    await expect(input("ankleLeftCm")).toHaveValue("7");
    await expect(form).toContainText("слева 0 см");
  }
  await page.reload();
  await openMeasurements(page);
  await expect(input("ankleLeftCm")).toHaveValue("0");
  await expect(input("armCm")).toHaveValue("");
  expect(fixture.errors).toEqual([]);
});

test("Замер в соседней вкладке обновляет подсказку в открытой тренировке, не трогая введённый вес", async ({ page, context }) => {
  const settings = await context.newPage();
  const workout = await round01Fixture(page, { workoutView: "gym" });
  const account = await round01Fixture(settings);
  const { input, save, clear } = await openMeasurements(settings);
  const squat = "Приседания со штангой";
  await startWith(page, squat);
  const weight = page.getByLabel(`${squat}, подход 1, вес`, { exact: true });
  await weight.fill("60");
  const cue = page.locator(".lever-cue");
  await expect(cue).toHaveCount(0);
  await input("ankleLeftCm").fill("5");
  await input("ankleRightCm").fill("8");
  await save.tap();
  await expect(cue).toContainText("левую пятку");
  await clear.tap();
  await expect(cue).toHaveCount(0);
  await expect(weight).toHaveValue("60");
  expect([...workout.errors, ...account.errors]).toEqual([]);
});

test("Два устройства: поздняя загрузка не стирает ввод, очистка доходит на первое устройство", async ({ page, browser, baseURL }) => {
  const second = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, serviceWorkers: "block", viewport: { width: 360, height: 780 } });
  try {
    const other = await second.newPage();
    const first = await round01Fixture(page);
    const next = await round01Fixture(other);
    const key = BiomechanicsProfileStore.key(first.profile.id);
    const read = (p: Page) => p.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "{}").measurements, key);
    let delay = false;
    let unlock = () => {};
    const gate = new Promise<void>(resolve => { unlock = resolve; });
    const remote: Record<string, unknown> = {};
    for (const p of [page, other]) {
      await p.route("**/api/preferences", async route => {
        const request = route.request();
        if (request.method() === "PUT") {
          const { accountId, preferences } = request.postDataJSON();
          expect(accountId).toBe(first.profile.id);
          Object.assign(remote, preferences);
        } else if (p === other && delay) await gate;
        await route.fulfill({ json: { accountId: first.profile.id, preferences: remote, updatedAt: Date.now() } });
      });
    }
    const a = await openMeasurements(page);
    await a.input("ankleLeftCm").fill("0");
    await a.input("tibiaCm").fill("40");
    await a.save.tap();
    await expect.poll(() => remote.leverMeasurements).toEqual({ ankleLeftCm: 0, tibiaCm: 40 });
    delay = true;
    await other.reload();
    const b = await openMeasurements(other);
    await b.input("femurCm").fill("45,5");
    await expect(b.input("ankleLeftCm")).toHaveValue("");
    unlock();
    await expect(b.input("ankleLeftCm")).toHaveValue("0");
    await expect(b.input("tibiaCm")).toHaveValue("40");
    await expect(b.input("femurCm")).toHaveValue("45,5");
    await b.save.tap();
    await expect.poll(() => remote.leverMeasurements).toEqual({ femurCm: 45.5, ankleLeftCm: 0, tibiaCm: 40 });
    await b.clear.tap();
    await expect.poll(() => remote.leverMeasurements).toBeNull();
    await page.reload();
    await expect.poll(() => read(page)).toBeNull();
    await openMeasurements(page);
    await expect(a.input("tibiaCm")).toHaveValue("");
    expect([...first.errors, ...next.errors]).toEqual([]);
  } finally { await second.close(); }
});

test("Пропорции и подвижность: подсказки, клавиатура и ширина 320 px при увеличении текста до 200%", async ({ page }) => {
  const fixture = await round01Fixture(page);
  const { form, input, summary, save } = await openMeasurements(page);
  await input("armCm").fill("65");
  await input("torsoCm").fill("50");
  await summary.press("Enter");
  await expect(form).toBeHidden();
  await summary.press("Enter");
  await expect(input("armCm")).toHaveValue("65");
  await save.tap();
  await expect(form).toContainText("угол корпуса");
  for (const field of Object.keys(leverFields) as (keyof LeverMeasurements)[]) {
    await expect(input(field)).toHaveAccessibleDescription(leverFields[field].hint);
  }
  for (const percent of [100, 200]) {
    await page.evaluate(zoom => { document.documentElement.style.fontSize = `${zoom}%`; }, percent);
    const fits = await form.evaluate(el => {
      const details = el.closest("details")!;
      const dialog = el.closest("dialog")!.getBoundingClientRect();
      return details.scrollWidth <= details.clientWidth + 1 &&
        [...details.querySelectorAll("summary, button, input")].every(control => {
          const box = control.getBoundingClientRect();
          return box.height >= 44 && box.left >= dialog.left && box.right <= dialog.right + 1 &&
            control.scrollWidth <= control.clientWidth + 1;
        });
    });
    expect(fits, `Подписи и поля замеров при ${percent}%`).toBe(true);
  }
  expect(fixture.errors).toEqual([]);
});
