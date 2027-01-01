import { expect, test, type Locator, type Page } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });

const sample = { biacromialCm: 40, longLevers: false, measurements: { femurCm: 48, tibiaCm: 40, armCm: 65,
  torsoCm: 60, upperArmCm: 32, forearmCm: 24, ankleLeftCm: 0, ankleRightCm: 7.5 } };
const bench = "Жим штанги лёжа";
const history = () => ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"].map((date, index) => {
  const w = doneWorkout("Грудь и ноги", date, [["bench", 60, 8, 3], ["squat", 90, 8, 1], ["rdl", 70, 8, 1]]);
  const [press, squat, hinge] = w.exercises;
  press.execution = { gripWidthCm: 60, elbowFlexionDeg: 90 };
  press.sets[0].warmup = true;
  press.sets[1].hardestPhase = index === 1 ? undefined : "early";
  press.sets[1].reps = 7;
  press.sets[2].execution = { gripWidthCm: 50 };
  squat.execution = { torsoAngle: 60, squatDepth: "parallel" };
  squat.sets[0].hardestPhase = "even";
  hinge.execution = { torsoAngle: 30 };
  return w;
}).reverse();
const card = (page: Page) => page.getByRole("region", { name: "Мой биомеханический паспорт" });
const disclosure = (page: Page) => page.locator(".progress-disclosure > summary").filter({ hasText: "Биомеханический паспорт" });
async function open(page: Page) {
  await nav(page, "Прогресс").tap();
  await expect(card(page)).toHaveCount(0);
  await disclosure(page).press("Enter");
  await expect(card(page)).toBeVisible();
  return card(page);
}
async function install(page: Page) {
  const fixture = await round01Fixture(page, { workouts: history() });
  await page.evaluate(({ key, data }) => {
    localStorage.setItem(key, JSON.stringify(data));
    window.dispatchEvent(new Event("tyaga:biomechanics-profile-change"));
  }, { key: BiomechanicsProfileStore.key(fixture.profile.id), data: sample });
  return fixture;
}
async function layout(page: Page, view: Locator) {
  for (const zoom of [100, 200]) {
    await page.evaluate(size => { document.documentElement.style.fontSize = `${size}%`; }, zoom);
    expect(await view.evaluate(el => [el, ...el.querySelectorAll("button,summary,h3,small,dt,dd,p,span,div,section,figure")]
      .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => [x.className, x.textContent?.slice(0, 50), x.clientWidth, x.scrollWidth]))).toEqual([]);
    expect(await view.locator("button,summary").evaluateAll(els => els.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width && (r.height < 44 || r.width < 44 || r.left < 0 || r.right > innerWidth + 1);
    }).map(x => x.textContent))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function capture(page: Page, name: string) {
  if (!process.env.PASSPORT_SHOTS) return;
  await page.setViewportSize({ width: 450, height: 2120 });
  await page.evaluate(() => document.fonts.ready);
  const box = disclosure(page).locator("..");
  await box.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await box.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.width > 330 && [r.top + 10, r.top + r.height / 2, r.bottom - 10].every(y => el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
  })).toBe(true);
  await box.screenshot({ path: `../../tyaga-passport-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Паспорт: личная техника и четыре из пяти дней, переход к точному подходу и тому же варианту в Силе", async ({ page }) => {
  const f = await install(page);
  const view = await open(page);
  await expect(view).toContainText("Варианты с повторяющимся трудным участком: 1 из 4.");
  const row = view.locator(".bio-move").first();
  await expect(row).toContainText("При отрыве от груди · 4 из 5 дней");
  await row.locator(":scope > summary").press("Space");
  await expect(row).toContainText("1,50× ширины плеч");
  await expect(row.locator("figure")).toContainText("≈ 40 см");
  await expect(row.locator("figure")).toContainText("≈ 56 см");
  await capture(page, "bench");
  await row.getByText("Отметки по дням", { exact: false }).tap();
  await expect(row.getByRole("button", { name: /Без отметки/ })).toHaveCount(1);
  await layout(page, disclosure(page).locator(".."));
  const first = row.getByRole("button", { name: /При отрыве от груди/ }).first();
  await first.press("Enter");
  const source = page.getByRole("group", { name: `Исходный подход: ${bench}` });
  await expect(source).toBeFocused();
  await expect(source).toContainText("60 кг × 7");
  await expect(source).toContainText("Усилие: При отрыве от груди");
  await expect(page.locator(".detail-set")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(first).toBeFocused();
  await row.getByRole("button", { name: "Открыть в «Силе»" }).tap();
  await expect(page.getByRole("tab", { name: "Сила", exact: true })).toHaveAttribute("aria-selected", "true");
  const report = page.getByRole("region", { name: "Трудный участок повтора" });
  await expect(report).toContainText("При отрыве от груди · 4 из 5");
  await expect(report).toContainText("Хват 60 см");
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("Паспорт: редактирование и очистка не меняют журнал, подвижность и геометрия меняются на месте", async ({ page }) => {
  const f = await install(page);
  const view = await open(page);
  const squat = view.locator(".bio-move").filter({ hasText: "Приседания со штангой" });
  const hinge = view.locator(".bio-move").filter({ hasText: "Румынская тяга" });
  await squat.locator(":scope > summary").tap();
  await hinge.locator(":scope > summary").tap();
  await expect(squat).toContainText("Слева на 7,5 см меньше");
  await expect(squat).toContainText("30 см впереди таза");
  await expect(hinge).toContainText("35 см ниже таза");
  await capture(page, "legs");
  await view.getByRole("button", { name: "Замеры · 9" }).tap();
  await expect(view).toContainText("Ширина плеч40 см");
  await expect(view).toContainText("Бедро / голень · 1,20");
  await expect(view.getByText("0 см", { exact: true })).toHaveCount(1);
  await layout(page, view);
  await capture(page, "measures");
  const edit = view.getByRole("button", { name: "Изменить замеры" });
  await edit.press("Enter");
  const modal = page.getByRole("dialog", { name: "Мои замеры" });
  const torso = modal.getByLabel("Корпус, см", { exact: true });
  await expect(torso).toHaveValue("60");
  await torso.fill("50");
  await modal.getByRole("button", { name: "Сохранить замеры" }).tap();
  await expect(modal.getByRole("status")).toContainText("Замеры сохранены");
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await view.getByRole("button", { name: /Движения/ }).tap();
  await hinge.locator(":scope > summary").tap();
  await expect(hinge).toContainText("40 см ниже таза");
  await edit.tap();
  await modal.getByRole("button", { name: "Очистить замеры" }).tap();
  await page.keyboard.press("Escape");
  await expect(view).toContainText("Замеры · 1");
  await expect(hinge).not.toContainText("40 см ниже таза");
  await expect(hinge).toContainText("добавь длину корпуса");
  await expect(view).toContainText("При отрыве от груди · 4 из 5 дней");
  expect(f.savedBodies).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("Паспорт: пустой журнал, отдельное сохранение ширины, нулевая сторона, изоляция другого аккаунта", async ({ page }) => {
  const f = await round01Fixture(page);
  const view = await open(page);
  await expect(view).toContainText("Начни с пары замеров");
  await view.getByRole("button", { name: "Добавить замеры" }).tap();
  const modal = page.getByRole("dialog", { name: "Мои замеры" });
  const shoulder = modal.getByRole("textbox", { name: /^Ширина плеч/ });
  await shoulder.fill("41,5");
  await shoulder.press("Enter");
  await modal.getByLabel("Колено к стене · слева, см").fill("0");
  await modal.getByRole("button", { name: "Сохранить замеры" }).tap();
  await modal.getByRole("button", { name: "Закрыть окно" }).tap();
  await expect(view).toContainText("41,5 см");
  await expect(view).toContainText("Для сравнения добавь «Колено к стене · справа»");
  await view.getByRole("button", { name: /Движения/ }).tap();
  await expect(view).toContainText("Пока нет записей");
  await page.locator(".profile-button").tap();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Редактировать", exact: true }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Выйти из аккаунта", exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Снова в зале" })).toBeVisible();
  await page.getByLabel("Почта").fill("other@example.test");
  await page.getByLabel("Пароль", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Войти в Тягу", exact: true }).tap();
  await expect(page.getByRole("heading", { name: "Сегодня", exact: true })).toBeVisible();
  const other = await open(page);
  await expect(other).toContainText("Замеры · 0");
  await expect(other).not.toContainText("41,5 см");
  expect(f.profileBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test.describe("Установленное приложение", () => {
  test.use({ serviceWorkers: "allow" });
  test("Паспорт: после перезапуска без сети доступны замеры, варианты и полная тренировка", async ({ page, context }) => {
    const f = await install(page);
    await open(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    const view = await open(page);
    const narrow = view.locator(".bio-move").filter({ hasText: "Хват 50 см" });
    await narrow.locator(":scope > summary").tap();
    await expect(narrow).toContainText("1,25× ширины плеч");
    await narrow.getByRole("button", { name: /^Подход ·/ }).tap();
    const selected = page.getByRole("group", { name: `Исходный подход: ${bench}` });
    await expect(selected).toBeFocused();
    await expect(selected).toContainText("60 кг × 8");
    await expect(page.locator(".detail-set")).toHaveCount(5);
    expect(f.savedBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});
