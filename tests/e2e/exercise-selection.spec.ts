import { expect, test, type Locator, type Page } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { ExerciseAvoidStore } from "@tyaga-app/core/domain/SubstitutionPolicy";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "Europe/Saratov" });

const bench = "Жим штанги лёжа";
const squat = "Приседания со штангой";
const latest = "2026-11-06";
const review = (page: Page) => page.getByRole("region", { name: "Разбор плана", exact: true });
const trigger = (page: Page) => review(page).locator("details.selection-review > summary").filter({ hasText: "Персональный подбор" });
const panel = (page: Page) => review(page).getByRole("region", { name: "Подбор упражнений по журналу", exact: true });
const mounted = (page: Page) => page.locator('details.selection-review [aria-label="Подбор упражнений по журналу"]');
const sources = (card: Locator) => card.locator("details > summary").filter({ hasText: "Тренировки и подходы" });
const alternatives = (card: Locator) => card.getByRole("button", { name: /^Открыть упражнение: (Гакк-присед|Жим ногами)/ });

function history(id: "bench" | "squat") {
  const press = id === "bench";
  const weight = press ? 60 : 90;
  const [entry] = makeWorkout([id]).exercises;
  entry.sets = entry.sets.slice(0, 3).map(s => ({ ...s, weight, reps: 8, rir: 1, warmup: false, done: false }));
  if (press) entry.execution = { gripWidthCm: 50 };
  const day: Routine = { id: press ? "upper-a" : "lower-b", name: press ? "Верх тела" : "День ног", days: [press ? 0 : 3],
    revision: 1, exercises: [entry], notes: "", progression: "double", restSeconds: 120, repMin: 8, repMax: 12, incrementKg: 2.5 };
  const workouts = Array.from({ length: 7 }, (_, i) => {
    const date = addCalendarDays(latest, (i - 6) * 7);
    const w = doneWorkout(`${day.name} · занятие ${i + 1}`, date, [[id, weight, 8, 3]]);
    w.routineId = day.id;
    if (press) {
      const e = w.exercises[0];
      e.execution = { gripWidthCm: 50 };
      e.sets[0].hardestPhase = "early";
      e.sets[2].reps = [8, 8, 9, 9, 10, 10, 11][i];
      // Источник должен вести в полную запись, не в отфильтрованную аналитическую копию.
      e.sets.unshift({ ...e.sets[0], id: `warm-${i}`, warmup: true, weight: 20, rir: null, hardestPhase: undefined });
    }
    return w;
  });
  return { day, workouts: workouts.reverse() };
}

async function install(page: Page, ids: ("bench" | "squat")[]) {
  const data = ids.map(history);
  const f = await round01Fixture(page, { routines: data.map(d => d.day), workouts: data.flatMap(d => d.workouts) });
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({ longLevers: false, biacromialCm: 40, measurements: { femurCm: 52, tibiaCm: 40 } }));
    window.dispatchEvent(new Event("tyaga:biomechanics-profile-change"));
  }, BiomechanicsProfileStore.key(f.profile.id));
  const writes: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET" && /^\/api\/(routines|workouts|auth\/profile)(\/|$)/.test(path)) writes.push(`${request.method()} ${path}`);
  });
  function unchanged() {
    expect(writes).toEqual([]);
    expect(f.savedBodies).toEqual([]);
    expect(f.deleted).toEqual([]);
    expect(f.profileBodies).toEqual([]);
    expect(f.errors).toEqual([]);
  }
  return { accountId: f.profile.id, unchanged };
}

async function open(page: Page) {
  await nav(page, "Программы").tap();
  await page.locator(".plan-review > summary").press("Enter");
  await expect(trigger(page)).toBeVisible();
  await expect(mounted(page)).toHaveCount(0);
  await trigger(page).press("Space");
  await expect(panel(page)).toBeVisible();
  return panel(page);
}

async function expand(root: Locator, name: string, day: string, verdict: string) {
  const summary = root.locator("details.selection-row > summary").filter({ hasText: name });
  const card = summary.locator("..");
  await expect(summary).toContainText(name);
  await expect(summary).toContainText(day);
  await expect(summary).toContainText(verdict);
  await summary.press("Enter");
  await expect(card).toHaveJSProperty("open", true);
  return card;
}

async function mobile(page: Page) {
  const view = review(page).locator("details.selection-review");
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await view.evaluate(root => [document.documentElement, root.closest(".plan-review")!, root,
      ...root.querySelectorAll("details,summary,section,button,select,p,div,small,span,li")]
      .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
      .map(el => [el.className, el.textContent?.slice(0, 50), el.clientWidth, el.scrollWidth]))).toEqual([]);
    expect(await view.locator("button:visible, summary:visible, select:visible").evaluateAll(els => els.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth + 1;
    }).map(el => el.outerHTML.slice(0, 110)))).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
}

async function capture(page: Page, card: Locator, name: "bench" | "squat") {
  if (process.env.PICK_SHOTS !== "1") return;
  await expect(card).toHaveJSProperty("open", true);
  await expect(card.getByRole("button", { name: /^Открыть подход: / })).toHaveCount(0);
  await page.setViewportSize({ width: 450, height: 2120 });
  await page.evaluate(() => document.fonts.ready);
  await card.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  expect(await card.evaluate(el => {
    const { top, bottom, left, width } = el.getBoundingClientRect();
    return width > 300 && [top + 8, (top + bottom) / 2, bottom - 8].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
  })).toBe(true);
  await card.screenshot({ path: `../../tyaga-pick-${name}.png`, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 740 });
}

async function openSource(page: Page, card: Locator) {
  await sources(card).press("Space");
  const prefix = `Открыть подход: ${DateText.day(latest)}, №`;
  const source = (n: number) => card.getByRole("button", { name: new RegExp(`^${prefix.replaceAll(".", "\\.")}${n}(?!\\d)`) });
  for (const n of [1, 2, 3]) await expect(source(n)).toBeVisible();
  await source(3).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Верх тела · занятие 7", exact: true });
  const selected = dialog.getByRole("group", { name: `Исходный подход: ${bench}`, exact: true });
  await expect(selected).toBeFocused();
  await expect(selected).toContainText("60 кг × 11");
  await expect(dialog).toContainText("20 кг");
  await expect(dialog.locator(".detail-set")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(source(3)).toBeFocused();
}

test("Персональный подбор: прогресс жима, хват, трудная фаза и точный подход в полной тренировке", async ({ page }) => {
  const f = await install(page, ["bench"]);
  const root = await open(page);
  const card = await expand(root, bench, "Верх тела", "Оставить");
  await expect(card).toContainText("Хват шире плеч");
  await expect(card).toContainText("При отрыве от груди");
  await capture(page, card, "bench");
  await openSource(page, card);
  await mobile(page);
  await trigger(page).press("Enter");
  await expect(mounted(page)).toHaveCount(0);
  f.unchanged();
});

test("Персональный подбор: выбор дня, плато приседа и карточка предложенного упражнения без правки программы", async ({ page }) => {
  const f = await install(page, ["bench", "squat"]);
  const root = await open(page);
  const day = root.getByRole("combobox", { name: "День программы", exact: true });
  await day.selectOption("upper-a");
  await expect(root.locator("details.selection-row > summary")).toContainText(bench);
  await day.selectOption("lower-b");
  await expect(day).toHaveValue("lower-b");
  await expect(root.locator("details.selection-row > summary").filter({ hasText: bench })).toHaveCount(0);
  const card = await expand(root, squat, "День ног", "Рассмотреть замену");
  const option = alternatives(card).first();
  await expect(option).toBeVisible();
  await capture(page, card, "squat");
  await mobile(page);
  const name = (await option.getAttribute("aria-label") ?? await option.innerText()).replace(/^Открыть упражнение: /, "").trim();
  await option.press("Enter");
  await expect(page.getByRole("dialog", { name, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(option).toBeFocused();
  await expect(day).toHaveValue("lower-b");
  await expect(page.getByRole("dialog", { name: "Редактировать программу" })).toHaveCount(0);
  f.unchanged();
});

test("Персональный подбор: ограничения своего аккаунта обновляют варианты, сильная боль останавливает подбор", async ({ page }) => {
  const f = await install(page, ["squat"]);
  async function avoid(accountId: string, ids: string[]) {
    await page.evaluate(({ key, ids }) => {
      localStorage.setItem(key, JSON.stringify(ids.map(exerciseId => ({ exerciseId, reason: "dislike" }))));
      window.dispatchEvent(new Event("tyaga:avoid-exercises-change"));
    }, { key: ExerciseAvoidStore.key(accountId), ids });
  }
  const machines = ["hack-squat", "legpress"];
  await avoid("other", machines);
  const root = await open(page);
  const card = await expand(root, squat, "День ног", "Рассмотреть замену");
  await expect(alternatives(card).first()).toBeVisible();
  await avoid(f.accountId, machines);
  await expect(root).toBeVisible();
  await expect(alternatives(root)).toHaveCount(0);
  await avoid(f.accountId, []);
  await expect(alternatives(card).first()).toBeVisible();
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify([{ zone: "elbow", severity: 3, timestamp: Date.now() }]));
    window.dispatchEvent(new Event("tyaga:joint-pain-change"));
  }, JointPainStore.key(f.accountId));
  await expect(review(page).getByRole("alert").filter({ hasText: "Подбор приостановлен" }).first()).toBeVisible();
  await expect(root.getByRole("button", { name: /^Открыть упражнение: / })).toHaveCount(0);
  await expect(root.locator("details.selection-row > summary").filter({ hasText: "Рассмотреть замену" })).toHaveCount(0);
  f.unchanged();
});

test.describe("Сохранённое приложение", () => {
  test.use({ serviceWorkers: "allow" });
  test("Персональный подбор: первое открытие без сети после перезагрузки, замеры и источник из журнала", async ({ page, context }) => {
    const f = await install(page, ["bench"]);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.waitForLoadState("networkidle");
    await page.route("**/api/**", route => route.abort("internetdisconnected"));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".offline-banner")).toContainText("Нет связи");
    const root = await open(page);
    const card = await expand(root, bench, "Верх тела", "Оставить");
    await expect(card).toContainText("Хват шире плеч");
    await expect(card).toContainText("При отрыве от груди");
    await openSource(page, card);
    f.unchanged();
  });
});
