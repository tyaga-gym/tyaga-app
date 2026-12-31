import { test, expect, type Locator, type Page } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { ExerciseAvoidStore } from "@tyaga-app/core/domain/SubstitutionPolicy";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "Europe/Saratov" });
const review = (p: Page) => p.getByRole("region", { name: "Разбор плана" });
const button = (el: Locator, name: string) => el.getByRole("button", { name, exact: true });
const summary = (el: Locator, text: string) => el.locator("summary").filter({ hasText: text }).first();
const card = (p: Page, name: string) => review(p).getByRole("article").filter({ hasText: name });
const focus = (p: Page) => review(p).getByRole("combobox", { name: "Приоритетный участок" });
const editor = (p: Page) => p.getByRole("dialog", { name: "Редактировать программу", exact: true });
const plan = (name: string, ids: string[], days = [1]): Routine => ({ id: name, name, revision: 1, notes: "", exercises: makeWorkout(ids).exercises,
  days, progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 });
async function open(page: Page) {
  await nav(page, "Программы").tap();
  await page.locator(".plan-review > summary").filter({ hasText: "Разбор программы" }).press("Enter");
  await expect(review(page)).toBeVisible();
}
async function measures(page: Page, accountId: string) {
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({ longLevers: true, biacromialCm: 40, measurements: { femurCm: 52.3, tibiaCm: 40, ankleLeftCm: 4, ankleRightCm: 8 } }));
    window.dispatchEvent(new Event("tyaga:biomechanics-profile-change"));
  }, BiomechanicsProfileStore.key(accountId));
}
async function width(page: Page) {
  for (const font of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, font);
    expect(await review(page).evaluate(el => [el, el.closest(".plan-review")!].map(e => e.scrollWidth - e.clientWidth))).toEqual([0, 0]);
    const small = await page.locator(".plan-review").locator("summary:visible,select:visible,button:visible").evaluateAll(all =>
      all.filter(n => n.getBoundingClientRect().width < 44 || n.getBoundingClientRect().height < 44).map(n => n.outerHTML.slice(0, 100)));
    expect(small).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = "100%"; });
}
async function capture(page: Page, selector: Locator, name: string) {
  if (!process.env.REVIEW_SHOTS) return;
  await page.setViewportSize({ width: 440, height: 1600 });
  await page.evaluate(() => document.fonts.ready);
  await selector.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = await selector.boundingBox();
  expect(box && box.width > 300 && box.y > 0 && box.y + box.height < 1550).toBeTruthy();
  expect(await selector.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await selector.screenshot({ path: `../../tyaga-review-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Семь дат, перенос, совпадение двух жимов и независимый просмотр шаблона без дат", async ({ page }) => {
  const upper = plan("Жимы", ["bench", "flat-db-press"]);
  upper.occurrenceOverrides = [{ from: "2026-11-10", to: "2026-11-11" }];
  const f = await round01Fixture(page, { routines: [upper, plan("Ноги", ["legcurl-prone"], [4]), plan("Резерв", ["rdl"], [])] });
  await open(page);
  const root = review(page);
  await expect(root).toContainText("10.11–16.11");
  await expect(root.locator(".review-stats b")).toHaveText(["2", "9", "1"]);
  await summary(root, "Что вошло в расчёт").tap();
  await expect(root).toContainText("перенос с 10 нояб");
  await summary(root, "Похожие упражнения").press("Enter");
  await expect(root).toContainText("В одном занятии · 6 подх.");
  await summary(root, "Нагрузка по участкам").tap();
  await summary(root, "Верх груди").tap();
  await expect(summary(root, "Верх груди")).toContainText("0 прям. · 6 косв. · 3 из 4");
  await summary(root, "Положение мышцы").tap();
  await summary(root, "Короткое: 3").tap();
  await expect(root.getByText(/Лёжа бедро меньше согнуто/)).toBeVisible();
  await width(page);
  await root.getByRole("combobox", { name: "Что разобрать" }).selectOption("Резерв");
  await expect(root.locator(".review-stats b")).toHaveText(["1", "3", "0"]);
  await expect(root).toContainText("без сравнения с недельными ориентирами");
  await expect(root.getByRole("article")).toHaveCount(0);
  await expect(root).not.toContainText("В одном занятии");
  expect(f.errors).toEqual([]);
});

test("Перенос подхода: видны обе дельты; отмена без записи, затем одно явное сохранение без замеров", async ({ page }) => {
  const original = plan("Грудь", ["bench", "flat-db-press"]);
  original.exercises[1].sets.forEach(s => { s.weight = 40; });
  const f = await round01Fixture(page, { routines: [original, plan("Стопа", ["calf-seated"], [4])] });
  await measures(page, f.profile.id);
  const sent: Routine[] = [];
  await page.route("**/api/routines", route => {
    if (route.request().method() !== "PUT") return route.fallback();
    const r = route.request().postDataJSON() as Routine;
    sent.push(r);
    return route.fulfill({ json: { routine: { ...r, revision: 2 } } });
  });
  await open(page);
  await focus(page).selectOption("chest_upper");
  const c = card(page, "Верх груди");
  await expect(c).toContainText("3 → 3,5");
  await expect(c).toContainText("6 → 5,5");
  await expect(c).toContainText("Перенести 1 подход");
  await capture(page, c, "change");
  for (const save of [false, true]) {
    await button(c, "Примерить правку").tap();
    await expect(c).toContainText("всех его будущих занятий");
    await expect(editor(page)).toHaveCount(0);
    await width(page);
    await button(c, "Открыть черновик").tap();
    await expect(editor(page)).toContainText("Есть несохранённые правки");
    await expect(editor(page).locator(".routine-editor-exercise")).toHaveCount(3);
    expect(sent).toHaveLength(0);
    if (!save) {
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "Сохранить программу?" }).getByRole("button", { name: "Не сохранять" }).tap();
      await expect(editor(page)).toHaveCount(0);
      await expect(c).toContainText("3 → 3,5");
    } else await button(editor(page), "Сохранить программу").tap();
  }
  await expect.poll(() => sent.length).toBe(1);
  await expect(editor(page)).toHaveCount(0);
  expect(sent[0].id).toBe(original.id);
  expect(sent[0].exercises.map(e => [e.exerciseId, e.sets.length])).toEqual([["bench", 3], ["flat-db-press", 2], ["incline-db", 1]]);
  expect(sent[0].exercises[1].sets[0].weight).toBe(40);
  expect(sent[0].exercises[2].sets[0].weight).toBe(0);
  expect(JSON.stringify(sent)).not.toMatch(/femurCm|52\.3|measurements|longLevers|profile|recovery|effects|review/i);
  await expect(review(page)).not.toContainText("3 → 3,5");
  expect(f.errors).toEqual([]);
});

test("Замеры и ограничения конкретного аккаунта обновляют выбор. Инвентарь не сбрасывается, красный флаг блокирует действие", async ({ page }) => {
  const f = await round01Fixture(page, { routines: [plan("Квадрицепс", ["squat"])] });
  await measures(page, "other");
  await open(page);
  const root = review(page);
  await focus(page).selectOption("quads_vasti");
  await expect(root.getByRole("article")).toHaveCount(0);
  await measures(page, f.profile.id);
  await expect(root).toContainText("Бедро длиннее голени");
  await summary(root, "По твоей биомеханике").tap();
  await expect(root).toContainText("левую пятку");
  await summary(root, "Инвентарь").tap();
  await button(root, "Без инвентаря").tap();
  await expect(root.getByRole("article")).toHaveCount(0);
  await button(root, "Тренажёр").tap();
  await summary(root, "Ограничения движения").tap();
  await button(root, "Только с опорой спины или груди").tap();
  await expect(card(page, "Гакк-присед")).toBeVisible();
  await width(page);
  await button(root, "Примерить правку").tap();
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify([{ exerciseId: "hack-squat", reason: "dislike" }])), ExerciseAvoidStore.key(f.profile.id));
  await button(root, "Открыть черновик").tap();
  await expect(editor(page)).toHaveCount(0);
  await expect(root).toContainText("Условия изменились");
  await expect(card(page, "Гакк-присед")).toHaveCount(0);
  await expect(button(root, "Тренажёр")).toHaveAttribute("aria-pressed", "true");
  await page.clock.setFixedTime(new Date("2026-11-10T12:00:15Z"));
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ zone: "elbow", severity: 3, timestamp: Date.now() }]));
    window.dispatchEvent(new Event("tyaga:joint-pain-change"));
  }, JointPainStore.key(f.profile.id));
  await expect(root.getByRole("alert")).toContainText("Подбор приостановлен");
  await expect(summary(root, "По твоей биомеханике")).toHaveCount(0);
  await expect(root.getByRole("article")).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("Восстановление по факту, без двойного подсчёта плана. Собственная отметка отдыха отменяет примерку", async ({ page }) => {
  const w = doneWorkout("Ноги · нагрузка", "2026-11-10", [["legcurl-prone", 30, 10, 3], ["legcurl-seated", 24, 10, 3], ["rdl", 70, 10, 3]]);
  const f = await round01Fixture(page, { routines: [plan("Сплит", ["legcurl-prone", "bench", "flat-db-press"], [1])], workouts: [w] });
  await open(page);
  const root = review(page);
  await expect(root.locator(".review-stats b")).toHaveText(["1", "9", "1"]);
  await expect(root.locator(".review-recovery")).toContainText("Задняя поверхность бедра");
  await expect(card(page, "Сгибание ног сидя")).toHaveCount(0);
  await expect(card(page, "Верх груди")).toBeVisible();
  await button(root, "Примерить правку").tap();
  await button(root, "Нужен отдых").tap();
  await expect(root.getByRole("article")).toHaveCount(0);
  await button(root, "Нужен отдых").tap();
  await expect(button(root, "Примерить правку")).toBeVisible();
  await expect(button(root, "Открыть черновик")).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("Лейд: разбираются шесть дней, без правок в специальном цикле", async ({ page }) => {
  const routines = LaidDupPlan.routines({ startMonday: "2026-11-09", extras: true, light: false, maxes: { bench: 80, deadlift: 140, squat: 100, ohp: 60 } });
  const f = await round01Fixture(page, { routines });
  await open(page);
  const root = review(page);
  await expect(root.locator(".review-stats b").first()).toHaveText("6");
  await expect(root).toContainText("без изменения схемы");
  await expect(root.getByRole("article")).toHaveCount(0);
  await summary(root, "Похожие упражнения").tap();
  await width(page);
  expect(f.errors).toEqual([]);
});

test.describe("Офлайн-разбор", () => {
  test.use({ serviceWorkers: "allow" });
  test("Первое открытие после перезагрузки без сети: расчёт доступен без обращения за рекомендациями", async ({ page, context }) => {
    const f = await round01Fixture(page, { routines: [plan("Ноги", ["legcurl-prone"]), plan("Верх", ["bench", "flat-db-press"], [4])] });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    await open(page);
    const change = card(page, "Сгибание ног сидя");
    await expect(change).toBeVisible();
    await expect(change).toContainText("3 → 2");
    await expect(change).toContainText("0 → 1");
    await capture(page, change, "position");
    await expect(review(page)).toContainText("Число рабочих подходов не меняется");
    await summary(review(page), "Похожие упражнения").tap();
    await capture(page, review(page).locator(".review-evidence"), "evidence");
    await width(page);
    expect(f.errors).toEqual([]);
  });
});
