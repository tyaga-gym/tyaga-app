import { expect, test, type Page } from "@playwright/test";
import { PersonalExerciseFactory } from "@tyaga-app/api-core/PersonalExerciseFactory";
import { doneWorkout, nav, round01Fixture } from "./fixtures/round01";
import { clipped } from "./fixtures/touch";

test.use({ viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true, locale: "ru-RU", timezoneId: "Europe/Saratov" });

type Ink = { text: string; left: number; right: number; top: number; bottom: number };
type CardWindow = Window & { ink: Ink[]; shared?: { text?: string; type: string; width: number; height: number } };

// Смотрим именно на последнюю отрисовку, а не на текст соседней карточки в DOM.
async function openCard(page: Page, current: ReturnType<typeof doneWorkout>, history: typeof current[] = []) {
  await page.addInitScript(() => {
    const w = window as unknown as CardWindow;
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (this.canvas.classList.contains("story-render-canvas")) {
        if (text === "тяга.") w.ink = [];
        const box = this.measureText(text);
        const scale = maxWidth && box.width > maxWidth ? maxWidth / box.width : 1;
        w.ink.push({ text, left: x - box.actualBoundingBoxLeft * scale, right: x + box.actualBoundingBoxRight * scale,
          top: y - box.actualBoundingBoxAscent, bottom: y + box.actualBoundingBoxDescent });
      }
      return paint.call(this, text, x, y, maxWidth);
    };
    Object.defineProperties(navigator, {
      canShare: { value: (data: ShareData) => data.files?.length === 1 },
      share: { value: async (data: ShareData) => {
        const file = data.files![0];
        const image = await createImageBitmap(file);
        w.shared = { text: data.text, type: file.type, width: image.width, height: image.height };
        image.close();
      } },
    });
  });
  const fixture = await round01Fixture(page, { workouts: [current, ...history] });
  await nav(page, "История").tap();
  await page.getByTestId("session-item").filter({ hasText: current.name }).tap();
  await page.locator(".detail-insights > summary").tap();
  await page.getByRole("button", { name: "Карточка для сторис", exact: true }).tap();
  const canvas = page.locator("canvas.story-render-canvas");
  await expect(canvas).toHaveAttribute("height", "1920");
  const ink = () => page.evaluate(() => (window as unknown as CardWindow).ink);
  return { canvas, ink, errors: fixture.errors };
}

test("Сторис и пост: только рабочие подходы, рекорд на дату относится именно к жиму, четыре строки помещаются", async ({ page }) => {
  const w = doneWorkout("Проверка рекорда", "2026-11-08", [
    ["squat", 150, 5, 1], ["bench", 80, 9, 3], ["body-squat", 0, 17, 1], ["pullup-assisted", 0, 6, 1], ["lat-pulldown", 33, 8, 1],
  ]);
  const [squat, bench, , assisted, skipped] = w.exercises;
  squat.displayNameSnapshot = "Очень длинное название варианта приседаний для проверки переноса строки и границ колонок";
  const [a, b, c] = bench.sets;
  bench.sets = [a, { ...a, weight: 290 }, { ...b, weight: 280, warmup: true }, { ...c, weight: 270, done: false }];
  assisted.sets[0].assistanceKg = 15;
  skipped.sets[0].done = false;
  const { canvas, ink, errors } = await openCard(page, w, [
    doneWorkout("Позже", "2026-11-09", [["bench", 80, 12, 1]]),
    doneWorkout("Раньше", "2026-11-05", [["bench", 80, 8, 1]]),
  ]);
  for (const height of [1920, 1350]) {
    if (height === 1350) await page.getByRole("button", { name: "Пост 4:5" }).tap();
    await expect(canvas).toHaveAttribute("height", String(height));
    const lines = await ink();
    const texts = lines.map(x => x.text);
    expect(texts.slice(texts.indexOf("РЕКОРД ПОВТОРОВ"), texts.indexOf("РЕКОРД ПОВТОРОВ") + 3))
      .toEqual(["РЕКОРД ПОВТОРОВ", "Жим штанги лёжа", "80 кг × 9"]);
    expect(texts).toEqual(expect.arrayContaining(["4", "подхода", "17 повт.", "15 кг помощи", "04"]));
    expect(texts.map(s => s.replace(/\s/g, ""))).toContain("1470");
    expect(texts.join(" ")).not.toMatch(/290 кг|280 кг|270 кг|33 кг|ЛУЧШИЙ ПОДХОД/);
    for (const [i, line] of lines.entries()) {
      expect(line.left, line.text).toBeGreaterThanOrEqual(0);
      expect(line.right, line.text).toBeLessThanOrEqual(1080);
      expect(line.bottom, line.text).toBeLessThan(height);
      const overlaps = lines.slice(0, i).filter(x => x.left < line.right && line.left < x.right && x.top < line.bottom && line.top < x.bottom);
      expect(overlaps, line.text).toEqual([]);
    }
    expect(await clipped(page, ".story-card-modal-content")).toEqual({ wide: [], overlaps: [] });
    const buttons = page.locator(".story-card-modal-content button");
    expect(await buttons.evaluateAll(list => list.every(b => b.getBoundingClientRect().height >= 44))).toBe(true);
  }
  await page.getByRole("button", { name: "Поделиться карточкой" }).tap();
  await expect.poll(() => page.evaluate(() => (window as unknown as CardWindow).shared)).toMatchObject({
    type: "image/png", width: 1080, height: 1350, text: expect.stringContaining("4 рабочих подхода"),
  });
  expect(errors).toEqual([]);
});

test("Собственный вес и секунды: нет фиктивного тоннажа, повторов и длительности в изображении и тексте", async ({ page }) => {
  const w = doneWorkout("Лёгкая сессия", "2026-11-08", [["pushup", 0, 12, 1]]);
  w.duration = 0;
  const timed = await new PersonalExerciseFactory().create({
    familyId: "story-plank", name: "Планка на время", equipment: "bodyweight", aliases: [], notes: "",
    recording: { type: "duration", loadMode: "bodyweight", implementCount: 1, laterality: "bilateral" },
  });
  w.exercises.push({
    exerciseId: timed.id, catalogRevision: timed.catalogRevision, externalDefinition: timed,
    sets: [{ id: "hold", durationSeconds: 45, reps: 1, rir: null, weight: 0, done: true, warmup: false }],
  });
  const { ink, errors } = await openCard(page, w);
  const texts = (await ink()).map(x => x.text);
  expect(texts).toEqual(expect.arrayContaining(["12 повт.", "45 с", "не указано", "2", "подхода"]));
  expect(texts.join(" ")).not.toMatch(/кг|мин|РЕКОРД|1ПМ|13 повт/);
  await page.getByRole("button", { name: "Поделиться карточкой" }).tap();
  await expect.poll(() => page.evaluate(() => (window as unknown as CardWindow).shared)).toEqual({
    width: 1080, height: 1920, type: "image/png", text: "2 рабочих подхода • Рабочие повторы: 12 • Подходы на время: 45 с",
  });
  expect(errors).toEqual([]);
});

test("Лучший расчётный 1ПМ не выбирает длинную серию, дропсет или отметку стека и не объявляется рекордом", async ({ page }) => {
  const w = doneWorkout("Первая запись", "2026-11-07", [
    ["squat", 150, 13, 1], ["lat-pulldown", 210, 8, 1], ["deadlift-bar", 230, 4, 1], ["bench", 75, 1, 1],
  ]);
  w.exercises[2].sets[0].kind = "dropset";
  const { ink, errors } = await openCard(page, w);
  const texts = (await ink()).map(x => x.text);
  expect(texts).toContain("75 кг × 1 · 1ПМ ≈ 75 кг");
  expect(texts.join(" ")).not.toMatch(/РЕКОРД|НОВЫЙ PR/);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Скачать PNG" }).tap();
  expect((await download).suggestedFilename()).toBe("tyaga-2026-11-07-story.png");
  expect(errors).toEqual([]);
});
