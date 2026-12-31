import { expect, test, type Page, type Locator } from "@playwright/test";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { makeWorkout, type Routine } from "@tyaga-app/core/lib/model";
import { mark, nav, round01Fixture, startWith } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
const bench = "Жим штанги лёжа";
const row = "Тяга штанги в наклоне";
const db = "Жим гантелей лёжа на горизонтальной скамье";
const privateKeys = /upperArmCm|forearmCm|biacromialCm|leverMeasurements|armCm|measurements/i;
const grip = "Ширина хвата, см";
const elbow = "Сгибание локтя";
const path = "Локти в жиме";
const select = (root: Locator, name: string) => root.getByRole("combobox", { name, exact: true });

async function setup(page: Page, routines: Routine[] = []) {
  const fixture = await round01Fixture(page, { workouts: [], routines });
  await page.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({ longLevers: false, biacromialCm: 40, measurements: { upperArmCm: 32, forearmCm: 28, armCm: 68 } }));
    window.dispatchEvent(new Event("tyaga:biomechanics-profile-change"));
  }, BiomechanicsProfileStore.key(fixture.profile.id));
  return fixture;
}

async function open(page: Page) {
  await page.getByRole("button", { name: /Подходы и мышцы:/ }).tap();
  const modal = page.getByRole("dialog", { name: "Нагрузка по мышцам" });
  await modal.getByText("Техника по подходам", { exact: true }).press("Enter");
  return (name: string, n = 1) => modal.getByRole("group", { name: `${name} · подход ${n}`, exact: true });
}

async function fits(page: Page, root: Locator) {
  for (const size of [100, 200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = `${n}%`; }, size);
    expect(await root.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await root.locator('.session-technique-fields select:visible').evaluateAll(elements => elements.every(el => el.getBoundingClientRect().height >= 44))).toBe(true);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = "100%"; });
}

test("Жим: от программы до истории — хват, два независимых параметра локтя и приватность", async ({ page }) => {
  const { exercises } = makeWorkout(["bench"]);
  exercises[0].sets = exercises[0].sets.slice(0, 2).map(s => ({ ...s, weight: 60, reps: 8 }));
  exercises[0].execution = { tempo: "2-1-2" };
  const routines: Routine[] = [{ id: "upper", name: "Мой жим", revision: 1, notes: "", exercises, days: [1],
    progression: "repeat", restSeconds: 90, repMin: 8, repMax: 12, incrementKg: 2.5 }];
  const fixture = await setup(page, routines);
  await page.route("**/api/routines", route => {
    const body = route.request().postDataJSON() as Routine;
    routines[0] = { ...body, revision: body.revision + 1 };
    return route.fulfill({ json: { routine: routines[0] } });
  });
  await nav(page, "Программы").tap();
  await page.getByRole("button", { name: "Редактировать программу Мой жим" }).tap();
  const editor = page.getByRole("dialog", { name: "Редактировать программу" });
  await editor.locator(".routine-more > summary").tap();
  await editor.getByText("Техника по умолчанию", { exact: true }).tap();
  for (const name of [elbow, grip, path, "Угол скамьи"]) await expect(select(editor, name)).toHaveValue("");
  await expect(editor).toContainText("укажи сгибание локтя внизу жима");
  await expect(editor.locator(".arm-diagram")).toHaveCount(0);
  await select(editor, grip).selectOption("60");
  await select(editor, path).selectOption("moderate");
  await select(editor, elbow).selectOption("90");
  await expect(editor).toContainText("1,50× ширины плеч");
  await expect(editor).toContainText("10 см наружу");
  await expect(editor.locator(".arm-diagram")).toContainText("42,5 см");
  await fits(page, editor);
  await editor.getByRole("button", { name: "Сохранить программу", exact: true }).tap();
  await expect(editor).toHaveCount(0);
  const planned = { tempo: "2-1-2", gripWidthCm: 60, pressElbows: "moderate", elbowFlexionDeg: 90 };
  expect(routines[0].exercises[0].execution).toEqual(planned);
  expect(JSON.stringify(routines[0])).not.toMatch(privateKeys);
  await page.reload();
  await page.getByRole("button", { name: "Начать тренировку", exact: true }).first().tap();
  await expect(page.locator(".lever-cue")).toContainText("1,50× ширины плеч");
  for (const i of [1, 2]) await mark(page, i, bench);
  const group = await open(page);
  const first = group(bench);
  const second = group(bench, 2);
  for (const target of [first, second]) await target.getByText("Что меняется", { exact: true }).tap();
  await expect(select(first, grip).locator("option:checked")).toHaveText("Как в упражнении: 60 см");
  await select(first, path).selectOption("tucked");
  await select(first, grip).selectOption("40");
  await select(first, elbow).selectOption("0");
  await expect(first).toContainText("1,00× ширины плеч");
  await expect(first).toContainText("трицепс может участвовать");
  await expect(first).toContainText("При сгибании 0° от плеча до запястья ≈ 60 см");
  await expect(second).toContainText("При сгибании 90° от плеча до запястья ≈ 42,5 см");
  await select(first, elbow).selectOption("");
  await expect(first).toContainText("При сгибании 90°");
  await expect(select(first, path)).toHaveValue("tucked");
  await expect(select(first, grip)).toHaveValue("40");
  await select(first, elbow).selectOption("120");
  await fits(page, first);
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("button", { name: "Продолжить тренировку", exact: true }).first().tap();
  await open(page);
  await expect(select(first, elbow)).toHaveValue("120");
  await expect(select(second, elbow)).toHaveValue("");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  await expect.poll(() => fixture.savedBodies.length).toBe(1);
  const [entry] = fixture.savedBodies[0].exercises;
  expect(entry.execution).toEqual(planned);
  expect(entry.sets[0].execution).toEqual({ gripWidthCm: 40, pressElbows: "tucked", elbowFlexionDeg: 120 });
  expect(entry.sets[1].execution).toBeUndefined();
  expect(JSON.stringify(fixture.savedBodies)).not.toMatch(privateKeys);
  await page.reload();
  await nav(page, "История").tap();
  await page.getByTestId("session-item").filter({ hasText: routines[0].name }).tap();
  const sets = page.getByRole("dialog", { name: routines[0].name, exact: true }).locator(".detail-set");
  await expect(sets.nth(0)).toContainText("Локти в жиме: ближе к корпусу · Хват 40 см · Сгибание локтя 120°");
  await expect(sets.nth(1)).toContainText("Локти в жиме: умеренно разведены · Хват 60 см · Сгибание локтя 90°");
  expect(fixture.errors).toEqual([]);
});

test("Тяга: разведение независимо от сгибания и хвата, при гантелях нет фиксированной ширины", async ({ page }) => {
  const fixture = await setup(page);
  await startWith(page, row, db);
  for (const item of [row, db]) {
    await expect(page.getByLabel(`${item}, подход 1, вес`, { exact: true })).toBeVisible();
    await mark(page, 1, item, "25");
  }
  const group = await open(page);
  await expect(select(group(db), grip)).toHaveCount(0);
  await expect(select(group(db), path)).toBeVisible();
  const target = group(row);
  await expect(select(target, path)).toHaveCount(0);
  await target.getByText("Что меняется", { exact: true }).tap();
  await select(target, grip).selectOption("50");
  await select(target, elbow).selectOption("90");
  const elbowPath = select(target, "Траектория локтей");
  await expect(elbowPath).toHaveValue("");
  await elbowPath.selectOption("flared");
  await expect(target).toContainText("Задняя дельта");
  await expect(target).toContainText("1,25× ширины плеч");
  await elbowPath.selectOption("tucked");
  await expect(target).toContainText("больший акцент на широчайшие");
  await expect(select(target, elbow)).toHaveValue("90");
  await expect(select(target, grip)).toHaveValue("50");
  await expect(target.locator(".arm-diagram")).toContainText("42,5 см");
  await fits(page, target);
  expect(fixture.errors).toEqual([]);
});

test("Разбор из библиотеки: замеры не уходят агенту, уточнение не сбрасывает угол и хват", async ({ page }) => {
  const fixture = await setup(page);
  const bodies: string[] = [];
  await page.route("**/api/v4/biomechanics/*", route => {
    bodies.push(route.request().postData() ?? "");
    return route.fulfill({ status: 503 });
  });
  await nav(page, "Упражнения").tap();
  await page.getByRole("button", { name: "Биомеханика", exact: true }).tap();
  const dialog = page.getByRole("dialog", { name: "Биомеханика упражнения" });
  const query = dialog.getByLabel("Описание тренажёра или упражнения для ИИ-агента");
  const run = async (q: string) => { await query.fill(q); await query.press("Enter"); };
  await run(bench);
  await select(dialog, grip).selectOption("60");
  await select(dialog, elbow).selectOption("90");
  await select(dialog, path).selectOption("flared");
  await expect(dialog).toContainText("Разведённые локти");
  await expect(dialog).toContainText("1,50×");
  await dialog.getByRole("button", { name: "60° плечи", exact: true }).tap();
  await expect(dialog).toContainText("Акцент смещается к передней дельте");
  await expect(dialog.locator(".arm-diagram")).toContainText("42,5 см");
  await fits(page, dialog);
  await run(row);
  await expect(select(dialog, grip)).toHaveValue("");
  await expect(select(dialog, elbow)).toHaveValue("");
  await select(dialog, grip).selectOption("45");
  await select(dialog, elbow).selectOption("90");
  await dialog.getByRole("button", { name: /Разведены 60–75°/ }).tap();
  await expect(dialog).toContainText("Задняя дельта");
  await expect(select(dialog, grip)).toHaveValue("45");
  await expect(select(dialog, elbow)).toHaveValue("90");
  await dialog.getByRole("button", { name: /Локти 15° к поясу/ }).tap();
  await expect(dialog).toContainText("больший акцент на широчайшие");
  await run("Тяга верхнего блока");
  await expect(dialog.locator(".bma-muscles-grid")).toBeVisible();
  await expect(dialog.locator(".arm-diagram")).toHaveCount(0);
  await expect(select(dialog, grip)).toHaveCount(0);
  await expect(dialog).not.toContainText("По твоим замерам");
  expect(bodies.length).toBeGreaterThanOrEqual(4);
  for (const raw of bodies) {
    expect(raw).not.toMatch(privateKeys);
    expect(raw).not.toMatch(/gripWidthCm|elbowFlexionDeg|pressElbows/);
  }
  expect(fixture.errors).toEqual([]);
});
