import { expect, test, type Locator, type Page } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
const profile = { biacromialCm: 40, longLevers: false, measurements: { upperArmCm: 32, forearmCm: 24, torsoCm: 60, femurCm: 48, tibiaCm: 40, armCm: 65 } };
const lab = (page: Page) => page.getByRole("dialog", { name: "Симулятор рычагов" });
const lever = (page: Page) => lab(page).getByRole("region", { name: "Внешние плечи силы" });
const slider = (page: Page, name: string) => lab(page).getByRole("slider", { name, exact: true });
const button = (where: Locator, name: string) => where.getByRole("button", { name, exact: true });
async function open(page: Page) {
  await nav(page, "Прогресс").tap();
  await page.locator(".progress-disclosure > summary").filter({ hasText: "Биомеханический паспорт" }).press("Enter");
  return page.getByRole("region", { name: "Мой биомеханический паспорт" });
}
async function install(page: Page) {
  const w = doneWorkout("Техника", "2026-11-09", [["bench", 60, 8, 2], ["squat", 90, 8, 1], ["rdl", 70, 8, 1]]);
  const [bench, squat, hinge] = w.exercises;
  bench.execution = { gripWidthCm: 65, elbowFlexionDeg: 90 };
  bench.sets[1].execution = { gripWidthCm: 50 };
  squat.execution = { torsoAngle: 60, squatDepth: "parallel" };
  hinge.execution = { torsoAngle: 60 };
  const f = await round01Fixture(page, { workouts: [w] });
  const key = BiomechanicsProfileStore.key(f.profile.id);
  await page.evaluate(({ key, profile }) => {
    localStorage.setItem(key, JSON.stringify(profile));
    window.dispatchEvent(new Event("tyaga:biomechanics-profile-change"));
  }, { key, profile });
  return { ...f, key };
}
async function launch(view: Locator, text: string) {
  const move = view.locator(".bio-move").filter({ hasText: text });
  await move.locator(":scope > summary").tap();
  const start = button(move, "Разобрать в симуляторе");
  await start.press("Enter");
  return start;
}
async function setValue(control: Locator, value: number) {
  await control.fill(String(value));
  await expect(control).toHaveValue(String(value));
}
async function layout(page: Page) {
  for (const zoom of [100, 200]) {
    await page.evaluate(zoom => { document.documentElement.style.fontSize = `${zoom}%`; }, zoom);
    expect(await lab(page).evaluate(el => [el, ...el.querySelectorAll<HTMLElement>("section, div, figure, h2, h3, p, dl, dt, dd, button, summary, label, input, small")]
      .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => [x.className, x.textContent?.slice(0, 40), x.clientWidth, x.scrollWidth]))).toEqual([]);
    expect(await lab(page).locator("button, summary, input").evaluateAll(els => els.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width && (r.height < 44 || r.width < 44 || r.left < 0 || r.right > innerWidth + 1);
    }).map(x => x.outerHTML.slice(0, 140)))).toEqual([]);
    expect(await lab(page).locator("svg.lever-diagram").evaluate(svg => {
      const r = svg.getBoundingClientRect();
      return r.width > 230 && r.height > 120 && !/NaN|Infinity/.test(svg.outerHTML) && Array.from(svg.querySelectorAll("path, circle, line, polyline")).every(x => {
        const box = x.getBoundingClientRect();
        return box.top >= r.top - 1 && box.bottom <= r.bottom + 1 && box.left >= r.left - 1 && box.right <= r.right + 1;
      });
    })).toBe(true);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function capture(page: Page, kind: string) {
  if (!process.env.SIM_SHOTS) return;
  await page.setViewportSize({ width: 1080, height: 1320 });
  await page.evaluate(() => document.fonts.ready);
  const dialog = lab(page);
  await dialog.evaluate(el => el.scrollTo({ top: 0, behavior: "instant" }));
  expect(await dialog.evaluate(el => el.clientHeight + 1 >= el.scrollHeight && el.clientWidth >= 700)).toBe(true);
  await dialog.screenshot({ path: `../../tyaga-simulator-${kind}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Симулятор: хват выбранного подхода, две проекции, закрепление и сброс не изменяют журнал или профиль", async ({ page }) => {
  const f = await install(page);
  const view = await open(page);
  const start = await launch(view, "Хват 50 см");
  const dialog = lab(page);
  const grip = slider(page, "Ширина хвата");
  const angle = slider(page, "Сгибание локтя");
  await expect(grip).toHaveValue("50");
  await expect(dialog).toContainText("Твои замеры");
  await expect(dialog).toContainText("Из подхода");
  await expect(lever(page)).toContainText("32 см");
  await expect(dialog).toContainText("31,6 см");
  await grip.press("ArrowRight");
  await expect(grip).toHaveValue("50.1");
  await setValue(grip, 80);
  await expect(lever(page)).toContainText("32 см");
  await expect(dialog).toContainText("25 см");
  await expect(dialog.locator(".lever-diagram [stroke-dasharray]")).toHaveCount(2);
  await setValue(angle, 60);
  await expect(lever(page)).toContainText("27,7 см");
  await expect(lever(page)).toContainText("−4,3 см");
  await layout(page);
  await capture(page, "bench");
  await button(dialog, "Закрепить позу").tap();
  await expect(dialog).toContainText("с закреплённой позой");
  await setValue(angle, 90);
  await expect(lever(page)).toContainText("+4,3 см");
  await angle.press("Home");
  await expect(dialog.getByRole("alert")).toContainText("вертикальных предплечьях");
  await expect(button(dialog, "Закрепить позу")).toBeDisabled();
  await expect(dialog.locator(".lever-diagram")).toHaveCount(0);
  await expect(lever(page)).toHaveCount(0);
  await button(dialog, "Сбросить").tap();
  await expect(grip).toHaveValue("50");
  await expect(angle).toHaveValue("90");
  await expect(dialog.locator(".lever-diagram [stroke-dasharray]")).toHaveCount(0);
  await setValue(grip, 75);
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await start.tap();
  await expect(grip).toHaveValue("50");
  await button(dialog, "Закрыть окно").tap();
  await expect(view).toContainText("Хват 50 см");
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), f.key)).toEqual(profile);
  expect(f.savedBodies).toEqual([]);
  expect(f.profileBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Симулятор: сравнение рычагов приседа, отдельное положение тяги и возврат без потери эксперимента", async ({ page }) => {
  const f = await install(page);
  await launch(await open(page), "Приседания со штангой");
  const dialog = lab(page);
  await expect(button(dialog, "Присед")).toHaveAttribute("aria-pressed", "true");
  await expect(lever(page)).toContainText("30 смвпереди");
  await expect(lever(page)).toContainText("18 смпозади");
  const bar = slider(page, "Гриф от плеча");
  await bar.evaluate(el => el.scrollIntoView({ block: "end", behavior: "instant" }));
  await expect(bar).toBeInViewport({ ratio: 0.95 });
  await expect(dialog.locator(".lever-diagram")).toBeInViewport({ ratio: 0.95 });
  expect(await dialog.evaluate(el => [".lever-diagram", ".lever-control:last-child input"].every(selector => {
    const item = el.querySelector(selector)!;
    const r = item.getBoundingClientRect();
    return [r.top + 2, r.bottom - 2].every(y => item.contains(document.elementFromPoint(r.left + r.width / 2, y)));
  }))).toBe(true);
  await button(dialog, "Увеличить: Гриф от плеча").tap();
  await expect(lever(page)).toContainText("31 смвпереди+1 см");
  await setValue(slider(page, "Корпус к полу"), 50);
  await setValue(slider(page, "Бедро к полу"), 15);
  await setValue(slider(page, "Наклон голени"), 28);
  await expect(lever(page)).toContainText("39,6 см");
  await layout(page);
  await capture(page, "squat");
  await button(dialog, "Румынская тяга").tap();
  await expect(slider(page, "Корпус к полу")).toHaveValue("30");
  await expect(dialog).toContainText("Поза для примера");
  await expect(dialog).not.toContainText("Из подхода");
  await setValue(slider(page, "Корпус к полу"), 60);
  await setValue(slider(page, "Наклон руки"), -10);
  await expect(lever(page)).toContainText("18,7 см");
  await expect(lever(page)).toContainText("11,3 смпозади");
  await layout(page);
  await capture(page, "rdl");
  await button(dialog, "Присед").tap();
  await expect(slider(page, "Наклон голени")).toHaveValue("28");
  await expect(slider(page, "Корпус к полу")).toHaveValue("50");
  await dialog.locator("summary").press("Space");
  await expect(dialog).toContainText("Корпус к полу: 60° · из подхода");
  await expect(dialog).toContainText("Бедро к полу: 0° · пример");
  await layout(page);
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Симулятор: без записей и замеров доступны все движения с пометкой примера", async ({ page }) => {
  const f = await round01Fixture(page);
  const view = await open(page);
  await button(view, "Симулятор").tap();
  const dialog = lab(page);
  for (const name of ["Жим лёжа", "Присед", "Румынская тяга"]) {
    await button(dialog, name).tap();
    await expect(dialog).toContainText("Пример пропорций");
    await expect(dialog).toContainText("Для своей схемы добавь в паспорт");
    await expect(dialog.locator(".lever-diagram")).toBeVisible();
  }
  await expect(dialog).toContainText("Корпус, Рука до хвата");
  await slider(page, "Корпус к полу").press("End");
  await expect(lever(page).locator("strong")).toHaveText(["0 см", "0 см"]);
  await button(dialog, "Закрыть окно").tap();
  await expect(view).toContainText("Замеры · 0");
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test.describe("Автономное приложение", () => {
  test.use({ serviceWorkers: "allow" });
  test("Симулятор: первый запуск после перезагрузки офлайн с персональными длинами и углом из подхода", async ({ page, context }) => {
    const f = await install(page);
    await open(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    await launch(await open(page), "Румынская тяга");
    await expect(slider(page, "Корпус к полу")).toHaveValue("60");
    await expect(lever(page)).toContainText("30 см");
    await slider(page, "Корпус к полу").press("Home");
    await expect(lever(page)).toContainText("60 см");
    await expect(lab(page)).toContainText("65 см ниже");
    expect(f.savedBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});
