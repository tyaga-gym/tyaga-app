import { expect, test, type Page } from "@playwright/test";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { makeSets, makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { nav, NOW, round01Fixture, startWith } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", isMobile: true, hasTouch: true,
  reducedMotion: "reduce", timezoneId: "Europe/Saratov" });
const bench = "Жим штанги лёжа";
const hint = (p: Page) => p.getByRole("region", { name: "Следующий подход", exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const field = (page: Page, i: number, name: string) => page.getByLabel(`${bench}, подход ${i}, ${name}`, { exact: true });
const at = (page: Page, seconds: number) => page.clock.setFixedTime(new Date(NOW.getTime() + seconds * 1000));
const start = (page: Page, i: number) => button(page, `Начать подход: ${bench}, подход ${i}`).tap();
const digits = (page: Page) => page.locator(".rest-bar .rest-digits");
async function record(page: Page, i: number, reps: number, rir?: number) {
  const weight = field(page, i, "вес");
  if (await weight.inputValue() === "") await weight.fill("80");
  await field(page, i, "повторы").fill(String(reps));
  if (rir !== undefined) await field(page, i, "RIR").fill(String(rir));
  await button(page, `Отметить выполненным: ${bench}, подход ${i}`).tap();
}
async function day(page: Page) {
  const [entry] = makeWorkout(["bench"]).exercises;
  entry.sets = makeSets(5, 80, 8, null);
  const routine: Routine = { id: "live-bench", name: "Силовой жим", days: [1], exercises: [entry], notes: "",
    repMin: 6, repMax: 10, progression: "double", incrementKg: 2.5, restSeconds: 90, revision: 1 };
  const f = await round01Fixture(page, { routines: [routine] });
  await nav(page, "Программы").tap();
  await page.locator("article.routine-card").filter({ hasText: routine.name }).getByRole("button", { name: "Начать", exact: true }).tap();
  return f;
}
async function mobile(page: Page, name: string) {
  const item = hint(page);
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await item.evaluate(el => [el, ...el.querySelectorAll("button, .live-set-copy, .live-set-facts")]
      .every(e => e.scrollWidth - e.clientWidth <= 1))).toBe(true);
    expect(await item.locator("button").evaluateAll(all => all.every(el => {
      const box = el.getBoundingClientRect(); return box.width >= 44 && box.height >= 44;
    }))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  if (!process.env.LIVE_SHOTS) return;
  await page.setViewportSize({ width: 440, height: 1100 });
  await page.evaluate(() => document.fonts.ready);
  await item.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await item.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await item.screenshot({ path: `../../tyaga-live-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Отдых: точная пауза до старта, поправка только по нажатию, не с текущего момента", async ({ page }) => {
  const f = await round01Fixture(page);
  await startWith(page, bench);
  const writes: string[] = [];
  page.on("request", r => { if (/\/api\//.test(r.url()) && r.method() !== "GET") writes.push(r.url()); });
  await record(page, 1, 8, 2);
  await expect(hint(page)).toContainText("Оставь 80 кг");
  await mobile(page, "hold");
  await at(page, 40);
  await start(page, 2);
  await expect(hint(page)).toHaveCount(0);
  await at(page, 70);
  await record(page, 2, 6, 1);
  const bar = hint(page);
  await expect(bar).toHaveAttribute("data-action", "rest");
  await expect(bar).toContainText("Пауза 0:40 · план 2:00");
  await expect(bar).toContainText("RIR 2 → 1");
  await expect(bar).toContainText("8 → 6 повт.");
  await expect(digits(page)).toHaveText("02:15");
  await mobile(page, "rest");
  const extend = bar.getByRole("button", { name: /Продлить до/ });
  const [, minutes, seconds] = (await extend.innerText()).match(/(\d+):(\d+)/)!;
  await at(page, 100);
  await extend.press("Enter");
  await expect(bar).toHaveCount(0);
  const left = Number(minutes) * 60 + Number(seconds) - 30;
  await expect(digits(page)).toHaveText(`0${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
  await expect(field(page, 3, "вес")).toHaveValue("80");
  expect(writes).toEqual([]);
  expect(f.errors).toEqual([]);
});

test("План и зал: меняется только следующий подход, доступна отмена и повторная оценка после правки", async ({ page }) => {
  const f = await day(page);
  await record(page, 1, 8, 2);
  await at(page, 120);
  await start(page, 2);
  await at(page, 150);
  await record(page, 2, 5, 0);
  await expect(hint(page)).toHaveAttribute("data-action", "ease");
  await expect(field(page, 3, "вес")).toHaveValue("80");
  await button(page, "Режим «В зале»").tap();
  await button(page, "Рабочий 3 из 5").tap();
  await expect(hint(page)).toContainText("Снизь до");
  await mobile(page, "ease");
  await hint(page).getByRole("button", { name: "Применить" }).tap();
  expect(Number(await field(page, 3, "вес").inputValue())).toBeLessThan(80);
  await button(page, "Весь список").tap();
  for (const i of [1, 2, 4, 5]) await expect(field(page, i, "вес")).toHaveValue("80");
  await button(page, "Отменить изменение").tap();
  await expect(field(page, 3, "вес")).toHaveValue("80");
  await field(page, 2, "повторы").fill("8");
  await field(page, 2, "RIR").fill("2");
  await expect(hint(page)).toContainText("Оставь 80 кг");
  await field(page, 3, "вес").fill("70");
  await expect(hint(page)).toHaveCount(0);
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("Два сильных спада: финиш упражнения не завершает тренировку, снятые подходы исключены из навигации и сохранены", async ({ page }) => {
  const f = await day(page);
  await record(page, 1, 8, 2);
  await at(page, 120);
  await start(page, 2);
  await at(page, 150);
  await record(page, 2, 5, 1);
  await hint(page).getByRole("button", { name: "Скрыть подсказку" }).press("Enter");
  await expect(hint(page)).toHaveCount(0);
  await at(page, 315);
  await start(page, 3);
  await at(page, 345);
  await record(page, 3, 4, 0);
  await expect(hint(page)).toHaveAttribute("data-action", "finish");
  await mobile(page, "finish");
  await button(page, "Снять оставшиеся (2)").tap();
  await expect(page.locator(".set-dropped-stop-set")).toHaveCount(2);
  await expect(hint(page)).toHaveCount(0);
  await button(page, "Режим «В зале»").tap();
  await expect(button(page, "Рабочий 3 из 3, выполнен")).toBeVisible();
  await expect(page.locator(".workout-gym-card")).toHaveAttribute("data-complete", "true");
  expect(f.savedBodies).toHaveLength(0);
  await button(page, "Завершить тренировку").tap();
  await expect.poll(() => f.savedBodies.length).toBe(1);
  expect(f.savedBodies[0].exercises[0].sets.map(s => s.droppedBy ?? s.reps)).toEqual([8, 5, 4, "stop_set", "stop_set"]);
  expect(JSON.stringify(f.savedBodies)).not.toMatch(/setPauses|liveSetAdvice|decline|biacromial|manualSetEdits/);
  expect(f.errors).toEqual([]);
});

test("Без замера нет точных секунд, без RIR нет отказа, при боли и снятии галочки совет исчезает", async ({ page }) => {
  const f = await round01Fixture(page);
  await startWith(page, bench);
  await record(page, 1, 8);
  await expect(hint(page)).toContainText("RIR —");
  await at(page, 150);
  await record(page, 2, 3, 0);
  await expect(hint(page)).toContainText("Нет надёжного замера");
  await expect(hint(page)).not.toContainText(/2:30|Снизь|отказ/);
  await button(page, `Снять отметку: ${bench}, подход 2`).tap();
  await expect(hint(page)).toHaveCount(0);
  await at(page, 180);
  await record(page, 2, 3, 0);
  await expect(hint(page)).toHaveCount(1);
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ zone: "elbow", severity: 3, timestamp: Date.now() }]));
    window.dispatchEvent(new Event("tyaga:joint-pain-change"));
  }, JointPainStore.key(f.profile.id));
  await expect(hint(page)).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("Щадящий режим не складывается с новой подсказкой даже после восстановления черновика", async ({ page }) => {
  const f = await day(page);
  await button(page, "Параметры тренировки").tap();
  await page.getByRole("menuitemcheckbox", { name: /Самочувствие/ }).tap();
  await button(page, "Тяжело сегодня").tap();
  await page.getByRole("button", { name: /^Щадящий режим/ }).tap();
  await expect(page.locator(".readiness-applied-pill")).toBeVisible();
  await record(page, 1, 2, 0);
  await expect(hint(page)).toHaveCount(0);
  const weight = await field(page, 2, "вес").inputValue();
  await page.reload();
  await button(page, "Продолжить тренировку").first().tap();
  await expect(field(page, 2, "вес")).toHaveValue(weight);
  await expect(hint(page)).toHaveCount(0);
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test.describe("Офлайн-черновик", () => {
  test.use({ serviceWorkers: "allow" });
  test("Замер до старта и назначение переживают перезагрузку без сети", async ({ page, context }) => {
    const f = await round01Fixture(page);
    await startWith(page, bench);
    await record(page, 1, 8, 0);
    await at(page, 100);
    await start(page, 2);
    await at(page, 130);
    await record(page, 2, 5, 0);
    await expect(hint(page)).toContainText("Пауза 1:40 · план 2:30");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    await button(page, "Продолжить тренировку").first().tap();
    await expect(hint(page)).toHaveAttribute("data-action", "rest");
    await expect(hint(page)).toContainText("Пауза 1:40 · план 2:30");
    await expect(field(page, 3, "вес")).toHaveValue("80");
    expect(f.errors).toEqual([]);
  });
});
