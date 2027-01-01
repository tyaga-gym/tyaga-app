import { expect, test, type Locator, type Page } from "@playwright/test";
import { ExerciseAvoidStore } from "@tyaga-app/core/domain/SubstitutionPolicy";
import { doneWorkout, mark, nav, round01Fixture, startWith } from "./fixtures/round01";

const bench = "Жим штанги лёжа";
const report = (page: Page) => page.getByRole("region", { name: "Трудный участок повтора" });
const dates = ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"];
const log = () => dates.map((date, index) => {
  const w = doneWorkout("Жим", date, [["bench", 60, 8, 3]]);
  w.exercises[0].sets[1].hardestPhase = index === 2 ? "even" : "early";
  w.exercises[0].sets[1].reps = 7;
  return w;
});
async function open(page: Page) {
  await nav(page, "Прогресс").tap();
  await page.getByRole("tab", { name: "Сила", exact: true }).tap();
}
async function layout(page: Page, view: Locator) {
  for (const zoom of [100, 200]) {
    await page.evaluate(percent => { document.documentElement.style.fontSize = `${percent}%`; }, zoom);
    expect(await view.evaluate(el => [el, ...el.querySelectorAll("button, summary, dt, dd, p, h2, h3")]
      .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => x.tagName))).toEqual([]);
    expect(await view.locator("button, summary, select").evaluateAll(els => els.every(el => {
      const r = el.getBoundingClientRect();
      return !r.width || (r.height >= 44 && r.width >= 44 && r.left >= 0 && r.right <= innerWidth + 1);
    }))).toBe(true);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function capture(page: Page, view: Locator, name: string) {
  if (!process.env.PHASE_SHOTS) return;
  await page.setViewportSize({ width: 440, height: 1900 });
  await page.evaluate(() => document.fonts.ready);
  await view.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await view.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await view.screenshot({ path: `../../tyaga-phase-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}
test.use({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", locale: "ru-RU" });

test("Отметка после подхода: исправление, снятие, черновик, история и правка исходной записи", async ({ page }) => {
  const fixture = await round01Fixture(page);
  await startWith(page, bench);
  const picker = page.locator("main .phase-picker");
  const choice = (label: string) => picker.getByRole("button", { name: label, exact: true });
  await expect(picker).toHaveCount(0);
  await page.getByLabel(`${bench}, подход 1, RIR`, { exact: true }).fill("2");
  await mark(page, 1);
  await picker.locator("summary").tap();
  await choice("У груди").tap();
  await choice("При отрыве от груди").press("Space");
  await expect(choice("У груди")).toHaveAttribute("aria-pressed", "false");
  await expect(choice("При отрыве от груди")).toHaveAttribute("aria-pressed", "true");
  await picker.locator("summary").tap();
  await mark(page, 2);
  await page.getByRole("button", { name: "Приостановить таймер" }).tap();
  const rest = page.locator(".rest-digits");
  const time = await rest.textContent();
  await picker.locator("summary").press("Enter");
  await expect(choice("Снять выбор")).toBeDisabled();
  await choice("Равномерно").tap();
  await choice("Снять выбор").tap();
  await expect(choice("Равномерно")).toHaveAttribute("aria-pressed", "false");
  await choice("На дожиме").tap();
  await picker.getByRole("combobox").selectOption({ index: 0 });
  await expect(choice("При отрыве от груди")).toHaveAttribute("aria-pressed", "true");
  await layout(page, picker);
  await capture(page, picker, "input");
  await expect(rest).toHaveText(time!);
  await page.reload();
  await page.getByRole("button", { name: "Продолжить тренировку", exact: true }).first().tap();
  await picker.locator("summary").tap();
  await expect(choice("На дожиме")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  await expect.poll(() => fixture.savedBodies.length).toBe(1);
  const first = fixture.savedBodies[0];
  expect(first.exercises[0].sets.map(s => s.hardestPhase)).toEqual(["early", "finish"]);
  await page.reload();
  await nav(page, "История").tap();
  await page.getByTestId("session-item").first().tap();
  await expect(page.locator(".detail-set").first()).toContainText("Усилие: При отрыве от груди");
  await page.getByRole("button", { name: "Редактировать", exact: true }).tap();
  await picker.locator("summary").tap();
  await choice("Снять выбор").tap();
  await page.getByRole("button", { name: "Сохранить изменения", exact: true }).tap();
  await expect.poll(() => fixture.savedBodies.length).toBe(2);
  const edited = fixture.savedBodies[1];
  expect(edited.id).toBe(first.id);
  expect(edited.exercises[0].sets.map(s => s.hardestPhase)).toEqual(["early", undefined]);
  expect(fixture.errors).toEqual([]);
});

test("Режим зала: уточнение в мышцах без сброса отдыха, снятие галочки убирает старую отметку", async ({ page }) => {
  const name = "Подтягивания с дополнительным весом";
  const fixture = await round01Fixture(page, { workoutView: "gym", workouts: [doneWorkout("Тяга", dates[0], [["pullup-weighted", 15, 6, 3]])] });
  await startWith(page, name);
  await mark(page, 1, name);
  await page.getByRole("button", { name: "Приостановить таймер" }).tap();
  const rest = page.locator(".rest-digits");
  const time = await rest.textContent();
  await page.getByRole("button", { name: /Подходы и мышцы:/ }).tap();
  const modal = page.getByRole("dialog", { name: "Нагрузка по мышцам" });
  await modal.getByText("Где было тяжелее?", { exact: true }).tap();
  await modal.getByRole("button", { name: "У перекладины" }).tap();
  await expect(modal).toContainText("Отметка останется в журнале");
  await layout(page, modal.locator(".phase-picker"));
  await page.keyboard.press("Escape");
  await expect(rest).toHaveText(time!);
  await page.getByRole("button", { name: "Весь список", exact: true }).tap();
  const picker = page.locator("main .phase-picker");
  await picker.locator("summary").tap();
  const top = picker.getByRole("button", { name: "У перекладины" });
  await expect(top).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: `Снять отметку: ${name}, подход 1` }).tap();
  await expect(picker).toHaveCount(0);
  await mark(page, 1, name);
  await picker.locator("summary").tap();
  await expect(top).toHaveAttribute("aria-pressed", "false");
  expect(fixture.errors).toEqual([]);
});

test("Жим: четыре совпадения из пяти, фильтр, клавиатура и точный подход-источник", async ({ page }) => {
  const fixture = await round01Fixture(page, { workouts: log().reverse() });
  await open(page);
  const r = report(page);
  await expect(r).toContainText("При отрыве от груди · 4 из 5");
  await expect(r).toContainText("паузу у груди");
  await expect(r.locator("dd")).toHaveText(["0", "4", "0", "0", "1"]);
  await capture(page, r, "report");
  await r.locator("summary").press("Enter");
  await layout(page, r);
  const source = r.getByRole("button", { name: /При отрыве/ }).first();
  await source.press("Enter");
  const selected = page.getByRole("group", { name: `Исходный подход: ${bench}` });
  await expect(selected).toBeFocused();
  await expect(selected).toContainText("60 кг × 7");
  await expect(selected).toContainText("Усилие: При отрыве от груди");
  await page.keyboard.press("Escape");
  await expect(source).toBeFocused();
  await page.getByRole("group", { name: "Период динамики" }).getByText("4 нед.", { exact: true }).tap();
  await expect(r).toContainText("При отрыве от груди · 3 из 4");
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ exerciseId: "bench", reason: "pain" }]));
    window.dispatchEvent(new Event("tyaga:avoid-exercises-change"));
  }, ExerciseAvoidStore.key(fixture.profile.id));
  await expect(r).toContainText("Показываем только наблюдения");
  await expect(r).not.toContainText("паузу у груди");
  expect(fixture.savedBodies).toHaveLength(0);
  expect(fixture.errors).toEqual([]);
});

test("Проверка по трём новым дням не подменяет итог пяти последних, шестой источник доступен", async ({ page }) => {
  const records = [doneWorkout("Жим", "2026-10-05", [["bench", 60, 8, 3]]), ...log()];
  records.forEach((w, index) => {
    const set = w.exercises[0].sets[1];
    set.reps = 7;
    set.hardestPhase = index < 3 ? "early" : "even";
  });
  await round01Fixture(page, { workouts: records });
  await open(page);
  const r = report(page);
  await expect(r).toContainText("в первые три дня — 3 из 3, в последние — 0 из 3");
  await expect(r).toContainText("Дни с отметкой: 5 из 5");
  await r.locator("summary").tap();
  await expect(r.getByRole("button")).toHaveCount(6);
  await expect(r.locator("time").last()).toHaveAttribute("datetime", "2026-10-05");
});

test("Пропущенный RIR и разный ответ за один день не создают сигнал", async ({ page }) => {
  const records = log().slice(-3);
  records[1].exercises[0].sets[0].hardestPhase = "start";
  records[2].exercises[0].sets[1].rir = null;
  await round01Fixture(page, { workouts: records });
  await open(page);
  const r = report(page);
  await expect(r).toContainText("Пока мало отметок");
  await expect(r).toContainText("Дни с разными ответами: 1");
  await expect(r).not.toContainText("Что проверить");
  await r.locator("summary").tap();
  await expect(r).toContainText("Без отметки");
  await expect(r).toContainText("вне диапазона RIR 0–3 за период: 1");
});
