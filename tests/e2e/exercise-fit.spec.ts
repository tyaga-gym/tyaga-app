import { test, expect, type Locator, type Page } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { ExerciseAvoidStore } from "@tyaga-app/core/domain/SubstitutionPolicy";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { nav, round01Fixture, startWith, openExerciseSwap, mark, doneWorkout } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", locale: "ru-RU" });
const squat = "Приседания со штангой", goblet = "Гоблет-присед", bench = "Жим штанги лёжа";
const curl = "Сгибание рук с гантелями", preacher = "Сгибания с EZ-штангой на скамье Скотта";
const incline = "Сгибания с гантелями сидя на наклонной";
const lateral = "Махи гантелями в стороны", cable = "Махи в сторону в кроссовере одной рукой";
const panel = (p: Page) => p.getByRole("region", { name: "Персональный подбор" });
const button = (root: Locator, name: string) => root.getByRole("button", { name, exact: true });
const item = (p: Page, name: string) => panel(p).getByRole("article", { name, exact: true });
const field = (p: Page, name: string) => panel(p).getByRole("textbox", { name, exact: true });
const priority = (p: Page) => panel(p).getByRole("combobox", { name: "Что важнее" });
const weight = (p: Page, name: string) => p.getByLabel(`${name}, подход 1, вес`, { exact: true });
const open = (p: Page) => p.getByText("Подобрать под себя", { exact: true }).press("Enter");
async function library(page: Page, name: string) {
  await nav(page, "Упражнения").tap();
  await page.getByLabel("Поиск упражнений").fill(name);
  await page.getByRole("button", { name: `Техника и мышцы: ${name}`, exact: true }).tap();
  await open(page);
  await expect(panel(page)).toBeVisible();
}
async function profile(page: Page, id: string, longer = true) {
  await page.evaluate(({ key, longer }) => {
    localStorage.setItem(key, JSON.stringify({ longLevers: false, biacromialCm: 40, measurements: {
      femurCm: longer ? 51 : 38, tibiaCm: 40, ankleLeftCm: 4, ankleRightCm: 9, armCm: 67, upperArmCm: 32, forearmCm: 27,
    } }));
    window.dispatchEvent(new Event("tyaga:biomechanics-profile-change"));
  }, { key: BiomechanicsProfileStore.key(id), longer });
}
async function fits(page: Page) {
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await panel(page).evaluate(el => {
      const dialog = el.closest("dialog")!;
      return [el, dialog].map(n => n.scrollWidth - n.clientWidth);
    })).toEqual([0, 0]);
    const nodes = panel(page).locator("input:visible,select:visible,button:visible,summary:visible");
    expect(await nodes.evaluateAll(all => all.filter(el => el.getBoundingClientRect().height < 44 || el.getBoundingClientRect().width < 44)
      .map(el => el.outerHTML.slice(0, 120)))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = "100%"; });
}
async function shot(page: Page, name: string, top: Locator) {
  if (!process.env.FIT_SHOTS) return;
  await page.setViewportSize({ width: 412, height: 915 });
  await top.evaluate(el => {
    const header = el.closest("dialog")!.querySelector(".modal-head")!;
    el.scrollIntoView({ block: "start" });
    const dialog = el.closest("dialog")!;
    dialog.scrollTop -= header.getBoundingClientRect().height + 8;
  });
  await page.screenshot({ path: `../../tyaga-fit-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

test("Каталог: пропорции, актуальные замеры, полный комплект и запреты без снятия условий", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: [] });
  await profile(page, f.profile.id);
  await library(page, squat);
  const first = panel(page).getByRole("article").first();
  await expect(first).toHaveAccessibleName("Гакк-присед в тренажёре");
  await expect(first).toContainText("Бедро длиннее голени");
  await expect(first).toContainText("левую пятку");
  await profile(page, f.profile.id, false);
  await expect(first).not.toContainText("Бедро длиннее голени");
  await profile(page, f.profile.id);
  await panel(page).getByText(/Инвентарь ·/).tap();
  await button(panel(page), "Без инвентаря").tap();
  await expect(first).toHaveAccessibleName("Приседания без веса");
  await button(panel(page), "Штанга").tap();
  await expect(panel(page).getByRole("article")).toHaveCount(1);
  await button(panel(page), "Стойки").tap();
  await expect(panel(page).getByRole("article")).toHaveCount(2);
  await panel(page).getByText("Условия движения").tap();
  await button(panel(page), "Только с опорой спины или груди").tap();
  await expect(panel(page)).toContainText("Условия не изменены");
  await expect(panel(page).getByRole("article")).toHaveCount(0);
  await button(panel(page), "Тренажёр").tap();
  await expect(panel(page).getByRole("article")).toHaveCount(2);
  await fits(page);
  await panel(page).getByText(/Инвентарь ·/).tap();
  await panel(page).getByText(/Условия движения/).tap();
  await shot(page, "squat", panel(page).locator(".fit-filter").first());
  await first.getByText("Чем отличается").press("Enter");
  await expect(first).toContainText("Перестановка стоп");
  await expect(first).toContainText("Вес блинов");
  await button(item(page, "Жим ногами"), "Открыть карточку: Жим ногами").tap();
  await expect(page.getByRole("dialog", { name: "Жим ногами" })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Поиск упражнений")).toHaveValue(squat);
  expect(f.savedBodies).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("Растяжение не равно пику: выбираем мышцу и собственную амплитуду, неизвестное не подменяем примером", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: [] });
  await library(page, curl);
  await priority(page).selectOption("length");
  const first = panel(page).getByRole("article").first();
  await expect(first).toHaveAccessibleName(incline);
  await expect(first).toContainText("удлиняет бицепс");
  await panel(page).getByRole("combobox", { name: "Целевая мышца" }).selectOption("brachialis");
  await expect(panel(page)).toContainText("Не могу выделить вариант");
  await panel(page).getByRole("combobox", { name: "Целевая мышца" }).selectOption("biceps-brachii");
  await priority(page).selectOption("early");
  await field(page, "Конец, °").fill("0");
  await expect(panel(page).getByRole("alert")).toContainText("больше начального");
  await expect(panel(page).getByRole("article")).toHaveCount(0);
  await field(page, "Конец, °").fill("120");
  await field(page, "Плечо на скамье Скотта, °").fill("60");
  await expect(first).toHaveAccessibleName(preacher);
  await expect(first).toContainText("25% участка (30°)");
  await expect(panel(page).locator(".fit-current")).toContainText("75% участка (90°)");
  await expect(first).toContainText("По приоритету");
  await fits(page);
  await field(page, "Конец, °").blur();
  await shot(page, "curl", panel(page).locator(".fit-arc"));
  await panel(page).getByRole("button", { name: /Показать ещё/ }).tap();
  await expect(panel(page)).toContainText("нужны координаты нижнего блока");
  await expect(panel(page)).toContainText("Нет расчёта пика");
  await open(page);
  await open(page);
  await expect(priority(page)).toHaveValue("any");
  await expect(panel(page)).toContainText("Пример амплитуды · 0–130°");
  expect(f.errors).toEqual([]);
});

test("Скрытые движения текущего аккаунта, красный флаг, обновление без перезапуска", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: [] });
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify([{ exerciseId: "legcurl-seated", reason: "pain" }])), ExerciseAvoidStore.key("other"));
  await library(page, "Сгибание ног лёжа");
  await expect(item(page, "Сгибание ног сидя")).toBeVisible();
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ exerciseId: "legcurl-seated", reason: "dislike" }]));
    window.dispatchEvent(new Event("tyaga:avoid-exercises-change"));
  }, ExerciseAvoidStore.key(f.profile.id));
  await expect(panel(page).getByRole("article")).toHaveCount(0);
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ zone: "elbow", severity: 1, isAcuteNightOrRadiating: true, timestamp: Date.now() }]));
    window.dispatchEvent(new Event("tyaga:joint-pain-change"));
  }, JointPainStore.key(f.profile.id));
  await expect(page.getByRole("alert").filter({ hasText: "Подбор приостановлен" })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test("В тренировке подтверждаем замену только на сегодня, без весов из истории, программа и замеры не переносятся", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: [doneWorkout("Гантели", "2026-11-03", [["goblet", 12, 8, 3]])] });
  await profile(page, f.profile.id);
  await startWith(page, squat, "Жим ногами");
  await weight(page, squat).fill("75");
  const dlg = await openExerciseSwap(page, squat);
  await open(page);
  await expect(panel(page)).toBeVisible();
  await expect(dlg.locator(".swap-card-btn")).toHaveCount(0);
  await expect(item(page, "Жим ногами")).toHaveCount(0);
  await dlg.getByRole("button", { name: /На всю программу/ }).tap();
  await expect(panel(page)).toContainText("Только сравнение");
  await expect(panel(page).getByRole("button", { name: /Заменить на сегодня/ })).toHaveCount(0);
  await dlg.getByRole("button", { name: /Только сегодня/ }).tap();
  await dlg.getByRole("searchbox").fill("гоблет");
  await expect(panel(page).getByRole("article")).toHaveCount(1);
  await fits(page);
  const replace = button(panel(page), `Заменить на сегодня: ${goblet}`);
  await replace.tap();
  await button(panel(page), "Отмена").tap();
  await expect(weight(page, squat)).toHaveValue("75");
  await replace.tap();
  await button(panel(page), `Подтвердить замену: ${goblet}`).tap();
  await expect(dlg).toHaveCount(0);
  await expect(weight(page, goblet)).toHaveValue("");
  await expect(page.getByLabel(`${goblet}, подход 1, повторы`, { exact: true })).toHaveValue("");
  await mark(page, 1, goblet, "16", "9");
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  await expect.poll(() => f.savedBodies.length).toBe(1);
  expect(f.savedBodies[0].exercises[0]).toMatchObject({ exerciseId: "goblet", sets: [
    { weight: 16, reps: 9, done: true }, { weight: 16, reps: 9, done: false }, { weight: 16, reps: 9, done: false },
  ] });
  expect(JSON.stringify(f.savedBodies)).not.toMatch(/femurCm|tibiaCm|measurements|ankleLeftCm|fitCue|readArc|priority|availableGear|matchesPriority/);
  expect(f.errors).toEqual([]);
});

test("После галочки доступно только сравнение; ручной щадящий фильтр и обычные замены остаются", async ({ page }) => {
  const f = await round01Fixture(page, { workouts: [] });
  await startWith(page, bench);
  await expect(weight(page, bench)).toBeVisible();
  await mark(page, 1, bench, "80");
  const dlg = await openExerciseSwap(page, bench);
  await open(page);
  await expect(panel(page)).toContainText("отмеченных подходов");
  await expect(panel(page).getByRole("button", { name: /Заменить на сегодня/ })).toHaveCount(0);
  await dlg.getByRole("searchbox").fill("отжимания от пола");
  await expect(item(page, "Отжимания от пола")).toBeVisible();
  await dlg.getByText(/Беречь зону/).tap();
  await button(dlg, "Запястье").tap();
  await expect(panel(page).getByRole("article")).toHaveCount(0);
  await open(page);
  await button(dlg, "Запястье").tap();
  await expect(dlg.locator(".swap-card-btn").first()).toContainText("Отжимания от пола");
  await page.keyboard.press("Escape");
  await expect(weight(page, bench)).toHaveValue("80");
  await expect(page.locator(".set-row.done")).toHaveCount(1);
  expect(f.errors).toEqual([]);
});

test("Редактор: угол корпуса из программы, выбор меняет только черновик и требует подтверждения", async ({ page }) => {
  const { exercises } = makeWorkout(["rdl", "deadlift-stiff"]);
  exercises[0].execution = { torsoAngle: 60 };
  exercises[0].sets.forEach(set => { set.weight = 55; });
  const routines: Routine[] = [{ id: "rdl-fit", name: "Моя тяга", revision: 1, notes: "", exercises, days: [1],
    progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 }];
  const f = await round01Fixture(page, { routines });
  await nav(page, "Программы").tap();
  await page.getByRole("button", { name: "Редактировать программу Моя тяга" }).tap();
  const editor = page.getByRole("dialog", { name: "Редактировать программу" });
  await button(editor, "Заменить Румынская тяга со штангой").tap();
  await open(page);
  await expect(panel(page)).toContainText("Старт из записи · конец для примера · 60–90°");
  await expect(panel(page).getByRole("article")).toHaveCount(1);
  await priority(page).selectOption("early");
  await field(page, "Начало, °").fill("15");
  await field(page, "Начало, °").press("Enter");
  await button(panel(page), "Заменить в редакторе: Румынская тяга с гантелями").tap();
  await expect(panel(page)).toContainText("нужно сохранить отдельно");
  await button(panel(page), "Подтвердить замену: Румынская тяга с гантелями").tap();
  await expect(button(editor, "Заменить Румынская тяга с гантелями")).toBeVisible();
  await expect(button(editor, "Заменить Становая тяга на прямых ногах")).toBeVisible();
  expect(routines[0].exercises[0].exerciseId).toBe("rdl");
  expect(f.errors).toEqual([]);
});

test("Замена гравитрона: до сохранения запросов нет, в новой программе нет старой помощи и углов", async ({ page }) => {
  const { exercises } = makeWorkout(["pullup-assisted"]);
  exercises[0].sets.forEach(s => { s.assistanceKg = 35; s.execution = { startAngle: 10, endAngle: 70, rom: "custom", tempo: "2-1-2" }; });
  const routines: Routine[] = [{ id: "pullup-fit", name: "Мой турник", revision: 1, notes: "", exercises, days: [1],
    progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 }];
  const f = await round01Fixture(page, { routines });
  await profile(page, f.profile.id);
  const sent: Routine[] = [];
  await page.route("**/api/routines", route => {
    const request = route.request();
    if (request.method() !== "PUT") return route.fallback();
    const routine = request.postDataJSON() as Routine;
    sent.push(routine);
    return route.fulfill({ json: { routine: { ...routine, revision: routine.revision + 1 } } });
  });
  await nav(page, "Программы").tap();
  await page.getByRole("button", { name: "Редактировать программу Мой турник" }).tap();
  const editor = page.getByRole("dialog", { name: "Редактировать программу" });
  await button(editor, "Заменить Подтягивания с помощью тренажёра").tap();
  await open(page);
  await panel(page).getByText(/Инвентарь ·/).tap();
  await button(panel(page), "Турник").tap();
  await expect(panel(page).getByRole("article")).toHaveCount(1);
  await expect(panel(page)).toContainText("первый плановый рабочий подход №1");
  await button(panel(page), "Заменить в редакторе: Подтягивания прямым хватом").tap();
  await button(panel(page), "Подтвердить замену: Подтягивания прямым хватом").tap();
  await expect(button(editor, "Заменить Подтягивания прямым хватом")).toBeVisible();
  expect(sent).toHaveLength(0);
  await button(editor, "Сохранить программу").tap();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].exercises[0].exerciseId).toBe("pullup");
  expect(sent[0].exercises[0].sets).toHaveLength(3);
  for (const row of sent[0].exercises[0].sets) {
    expect(row.execution).toEqual({ tempo: "2-1-2" });
    expect(row.weight).toBe(0);
    expect(row.done).toBe(false);
  }
  expect(JSON.stringify(sent)).not.toMatch(/assistanceKg|startAngle|endAngle|femurCm|armCm|measurements|availableGear|matchesPriority/);
  expect(f.errors).toEqual([]);
});

test("Основное упражнение Лейда: только сравнение, без собственного веса и правки остальных дней", async ({ page }) => {
  const routines = LaidDupPlan.routines({ maxes: { squat: 100, bench: 80, deadlift: 140, ohp: 60 }, extras: true,
    light: false, startMonday: "2026-11-09" }).map(r => ({ ...r, revision: 1 }));
  const f = await round01Fixture(page, { routines });
  const puts: string[] = [];
  page.on("request", request => { if (request.method() === "PUT" && request.url().endsWith("/api/routines")) puts.push(request.url()); });
  await nav(page, "Программы").tap();
  await page.locator("details.laid-routines-disclosure > summary").first().tap();
  await page.getByRole("button", { name: "Редактировать программу Лейд · Ноги 1", exact: true }).tap();
  const editor = page.getByRole("dialog", { name: "Редактировать программу" });
  await button(editor, `Заменить ${squat}`).tap();
  await open(page);
  await expect(panel(page)).toContainText("Для основного упражнения Лейда");
  await expect(panel(page).getByRole("article").first()).toBeVisible();
  await panel(page).getByText(/Инвентарь ·/).tap();
  await button(panel(page), "Без инвентаря").tap();
  await expect(panel(page).getByRole("article")).toHaveCount(0);
  await button(panel(page), "Любой").tap();
  await expect(panel(page).getByRole("article").first()).toBeVisible();
  await expect(panel(page).getByRole("button", { name: /Заменить в редакторе/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(button(editor, `Заменить ${squat}`)).toBeVisible();
  expect(puts).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test.describe("Первый подбор после перезагрузки без сети", () => {
  test.use({ serviceWorkers: "allow" });
  test("Положение блока и длина до хвата меняют доступность расчёта в офлайне", async ({ page, context }) => {
    const f = await round01Fixture(page, { workouts: [] });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    await library(page, lateral);
    await priority(page).selectOption("early");
    await expect(panel(page)).toContainText("Нет подтверждённого совпадения");
    await panel(page).getByText("Положение блока", { exact: true }).tap();
    await field(page, "По горизонтали, см").fill("-60");
    await field(page, "Ниже плеча, см").fill("100");
    await expect(item(page, cable)).toContainText("до центра хвата");
    await profile(page, f.profile.id);
    await expect(item(page, cable)).toContainText("27% участка");
    await expect(item(page, cable)).toContainText("По приоритету");
    await expect(panel(page)).not.toContainText("Нет подтверждённого совпадения");
    await field(page, "От плеча до хвата, см").fill("-5");
    await expect(item(page, cable)).not.toContainText("По приоритету");
    await fits(page);
    expect(f.errors).toEqual([]);
  });
});
