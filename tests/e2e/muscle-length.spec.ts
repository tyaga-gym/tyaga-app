import { expect, test, type Locator, type Page } from "@playwright/test";
import { exerciseById } from "@tyaga-app/core/lib/catalog";
import { doneWorkout, mark, nav, round01Fixture, startWith } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", locale: "ru-RU" });
const name = (id: string) => exerciseById(id)!.name;
const summary = (card: Locator) => card.locator(":scope > summary");
const counts = (card: Locator) => card.locator(".length-counts b");
const row = (card: Locator, label: string) => card.locator(".length-row").filter({ has: card.page().getByText(label, { exact: true }) });
async function openWeek(page: Page) {
  await nav(page, "Прогресс").tap();
  await page.getByRole("tab", { name: "Мышцы", exact: true }).tap();
  const card = page.locator(".length-map");
  await expect(summary(card)).toContainText("Длина мышц за неделю");
  await summary(card).press("Enter");
  await expect(card.locator(".length-body")).toBeVisible();
  return card;
}
async function fits(page: Page, card: Locator) {
  for (const zoom of [100, 200]) {
    await page.evaluate(z => { document.documentElement.style.fontSize = `${z}%`; }, zoom);
    expect(await card.evaluate(node => [node, ...node.querySelectorAll("button,summary,p,.length-counts,.length-condition,.length-key")]
      .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => `${el.className} ${el.scrollWidth} > ${el.clientWidth}`))).toEqual([]);
    expect(await card.locator("button:visible,select:visible,summary:visible").evaluateAll(els => els.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width < 44 || r.height < 44 || r.left < -1 || r.right > innerWidth + 1;
    }).map(el => el.outerHTML.slice(0, 100)))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}
async function shot(page: Page, card: Locator, key: string) {
  if (!process.env.LENGTH_SHOTS) return;
  await page.setViewportSize({ width: 440, height: 2100 });
  await page.evaluate(() => document.fonts.ready);
  await card.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await card.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await card.screenshot({ path: `../../tyaga-length-${key}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Карта: неделя, упражнение, RIR, переход на исходный подход и вся тренировка без фильтра", async ({ page }) => {
  const a = doneWorkout("Руки", "2026-11-09", [["curl-incline-db", 10, 8, 3], ["curl-preacher-ez", 20, 10, 2]]);
  const b = doneWorkout("Ноги", "2026-11-10", [["rdl", 70, 8, 3], ["barbell-hip-thrust", 80, 10, 2], ["curl", 10, 9, 1]]);
  const rows = a.exercises[0].sets;
  rows[0].rir = 4;
  rows[1].reps = 7;
  rows[2].rir = null;
  b.exercises[2].sets[0].rir = 5;
  const f = await round01Fixture(page, { workouts: [b, a] });
  const card = await openWeek(page);
  const arm = row(card, "Бицепс");
  await expect(card.getByRole("status")).toHaveText("Рабочих подходов: 11");
  await expect(counts(arm)).toHaveText(["3", "1", "2", "0"]);
  await expect(counts(row(card, "Ягодицы"))).toHaveText(["3", "0", "2", "0"]);
  await shot(page, card, "week");
  await summary(arm).press("Space");
  await expect(arm.locator("button.length-source")).toHaveCount(6);
  await expect(arm).toContainText("плечо за корпусом");
  await fits(page, card);
  const filter = card.getByLabel("Упражнение для карты");
  await filter.selectOption({ label: name("curl-incline-db") });
  await expect(counts(arm)).toHaveText(["3", "0", "0", "0"]);
  await expect(card.locator(".length-row")).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Только RIR ≤ 3" }).check();
  await expect(counts(arm)).toHaveText(["1", "0", "0", "0"]);
  const link = arm.locator("button.length-source");
  await expect(link).toContainText("Подход 2");
  await link.press("Enter");
  const source = page.getByRole("group", { name: `Исходный подход: ${name("curl-incline-db")}` });
  await expect(source).toBeFocused();
  await expect(source).toContainText("× 7");
  const session = page.getByRole("dialog").locator(".length-map");
  await summary(session).tap();
  await expect(session.getByRole("status")).toHaveText("Рабочих подходов: 5");
  await expect(counts(row(session, "Бицепс"))).toHaveText(["3", "0", "2", "0"]);
  await summary(row(session, "Бицепс")).tap();
  await expect(session.locator(".length-source")).toHaveCount(5);
  await shot(page, session, "session");
  await page.keyboard.press("Escape");
  await expect(link).toBeFocused();
  await filter.selectOption({ label: name("curl") });
  await expect(card.getByRole("status")).toHaveText("Рабочих подходов: 0 · RIR 0–3");
  await expect(card).toContainText("В этом выборе нет подходов");
  await expect(card.locator(".length-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Предыдущая неделя" }).tap();
  await expect(card).toContainText("Нет рабочих подходов с подтверждённым RIR");
  await expect(card.locator(".length-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Следующая неделя" }).tap();
  await expect(card.getByRole("status")).toHaveText("Рабочих подходов: 8 · RIR 0–3");
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("В зале: текущая карта сразу отражает настройку одной строки, не меняет таймер и восстанавливается после перезапуска", async ({ page }) => {
  const f = await round01Fixture(page, { workoutView: "gym", workouts: [doneWorkout("Жим", "2026-11-06", [["bench", 60, 8, 3]])] });
  await startWith(page, name("bench"));
  await mark(page, 1);
  await mark(page, 2);
  await page.getByRole("button", { name: "Приостановить таймер" }).tap();
  const timer = page.locator(".rest-digits");
  const previous = await timer.textContent();
  const trigger = page.getByRole("button", { name: /Подходы и мышцы:/ });
  await trigger.tap();
  const dialog = page.getByRole("dialog", { name: "Нагрузка по мышцам" });
  const card = dialog.locator(".length-map");
  await expect(summary(card)).toContainText("Длина мышц за тренировку");
  await summary(card).press("Enter");
  await expect(counts(card)).toHaveText(["0", "2", "0", "0"]);
  await summary(card.locator(".length-row")).tap();
  await dialog.getByText("Амплитуда по подходам", { exact: true }).tap();
  const first = dialog.locator(".session-load-rom select").first();
  await first.selectOption("custom");
  await expect(counts(card)).toHaveText(["0", "1", "0", "1"]);
  await expect(card).toContainText("Для своей амплитуды");
  await first.selectOption("shortened_partial");
  await expect(counts(card)).toHaveText(["0", "1", "1", "0"]);
  await expect(card).toContainText("Отмечена частичная амплитуда в сокращённом положении");
  await fits(page, card);
  await page.keyboard.press("Escape");
  await expect(timer).toHaveText(previous!);
  await page.reload();
  await page.getByRole("button", { name: "Продолжить тренировку", exact: true }).first().tap();
  await trigger.tap();
  await summary(card).tap();
  await expect(counts(card)).toHaveText(["0", "1", "1", "0"]);
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("Библиотека описывает длину и сопротивление раздельно, без записи в журнал", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: [] });
  const title = name("curl-incline-db");
  await nav(page, "Упражнения").tap();
  await page.getByLabel("Поиск упражнений").fill(title);
  await page.getByRole("button", { name: `Техника и мышцы: ${title}`, exact: true }).tap();
  const example = page.locator(".length-example");
  await summary(example).press("Enter");
  await expect(example.locator(".length-condition")).toContainText("Бицепс");
  await expect(example.locator(".length-key")).toHaveText("Длиннее");
  await expect(example).toContainText("плечо за корпусом");
  await expect(example.locator(".length-force")).toContainText("Внешнее сопротивление");
  await expect(example.locator(".length-force")).toContainText("рычаг мал");
  await fits(page, example);
  await shot(page, example, "exercise");
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("Акцент в разные дни, сторона и независимая оценка внешнего сопротивления", async ({ page }) => {
  const both = ["2026-11-09", "2026-11-10"].map(date => {
    const w = doneWorkout("Руки", date, [["curl-incline-db", 10, 8, 2]]);
    w.exercises[0].sets[0].performedSides = "left";
    w.exercises[0].sets[1].performedSides = "right";
    return w;
  });
  await round01Fixture(page, { workouts: both });
  const card = await openWeek(page);
  await expect(card.locator(".length-repeat")).toContainText("только один акцент: длиннее");
  await card.getByLabel("Сторона выполнения").selectOption("left");
  await expect(counts(card)).toHaveText(["2", "0", "0", "0"]);
  await expect(card.locator(".length-repeat")).toHaveCount(0);
  await summary(row(card, "Бицепс")).tap();
  await expect(card).toContainText("левая сторона");
  await summary(card.locator(".length-force")).press("Enter");
  await expect(card.locator(".length-force p").first()).toBeVisible();
  await expect(card.locator(".length-force")).toContainText("рычаг мал");
  await fits(page, card);
});
