import { expect, test, type Page } from "@playwright/test";
import { nav, round01Fixture } from "./fixtures/round01";

test.use({ viewport: { width: 320, height: 740 }, locale: "ru-RU", reducedMotion: "reduce", hasTouch: true });

async function openMeasurements(page: Page) {
  const app = await round01Fixture(page, { workouts: [] });
  await nav(page, "Прогресс").tap();
  await page.getByRole("tab", { name: "Вес тела", exact: true }).tap();
  const fold = page.locator(".bw-measurements-fold");
  const summary = fold.locator("summary");
  await expect(summary).toHaveCount(1);
  await summary.tap();
  const toggle = fold.getByRole("button", { name: "Фото и замеры", exact: true });
  const comparison = fold.getByRole("region", { name: "Сравнение фото" });
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2;
    return canvas.toDataURL("image/png").split(",")[1];
  });
  // Проверяем освобождение самой ссылки, а не поведение кэша декодированных изображений.
  const released = await page.evaluateHandle(() => {
    const urls = new Set<string>();
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = url => {
      revoke(url);
      urls.add(url);
    };
    return urls;
  });
  const wasReleased = (url: string) => released.evaluate((urls, value) => urls.has(value), url);
  const pick = async (label: string) => {
    const image = comparison.getByRole("img", { name: label, exact: true });
    const old = await image.count() ? await image.getAttribute("src") : null;
    await comparison.getByLabel(label, { exact: true }).setInputFiles({
      name: "local-only.png", mimeType: "image/png", buffer: Buffer.from(png, "base64"),
    });
    await expect(image).toHaveAttribute("src", /^blob:/);
    if (old) await expect(image).not.toHaveAttribute("src", old);
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(2);
    return (await image.getAttribute("src"))!;
  };
  return { app, fold, summary, toggle, comparison, pick, wasReleased };
}

test("Снимки без замеров: локальные ссылки освобождаются при замене, удалении и закрытии", async ({ page }) => {
  const { app, toggle, comparison, pick, summary, wasReleased } = await openMeasurements(page);
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(comparison.getByRole("combobox")).toHaveCount(0);
  const first = await pick("Первое фото");
  const second = await pick("Второе фото");
  await expect(comparison.getByRole("img")).toHaveCount(2);
  const replacement = await pick("Первое фото");
  expect(replacement).not.toEqual(first);
  await expect.poll(() => wasReleased(first)).toBe(true);
  expect(await wasReleased(second)).toBe(false);
  await comparison.getByRole("button", { name: "Убрать первое фото" }).tap();
  await expect.poll(() => wasReleased(replacement)).toBe(true);
  await toggle.tap();
  await expect.poll(() => wasReleased(second)).toBe(true);
  await toggle.tap();
  await expect(comparison.getByRole("img")).toHaveCount(0);
  const last = await pick("Второе фото");
  await summary.tap();
  await expect.poll(() => wasReleased(last)).toBe(true);
  await summary.tap();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(app.errors).toEqual([]);
});

test("Выбор дат меняет только соответствующее фото и сравнивает только общие мерки", async ({ page }) => {
  const { app, fold, toggle, comparison, pick, wasReleased } = await openMeasurements(page);
  for (const [date, waist, chest, arm] of [
    ["2026-11-01", "84", "96", ""], ["2026-11-05", "", "", "32"], ["2026-11-10", "82,5", "97", ""],
  ]) {
    await fold.getByLabel("Дата замеров", { exact: true }).fill(date);
    await fold.getByLabel("Талия, см", { exact: true }).fill(waist);
    await fold.getByLabel("Грудь, см", { exact: true }).fill(chest);
    await fold.getByLabel("Рука, см", { exact: true }).fill(arm);
    await fold.getByRole("button", { name: "Сохранить замеры", exact: true }).tap();
  }
  await toggle.tap();
  const a = comparison.getByRole("combobox", { name: "Первая дата" });
  const b = comparison.getByRole("combobox", { name: "Вторая дата" });
  await expect(a).toHaveValue("2026-11-01");
  await expect(b).toHaveValue("2026-11-10");
  await expect(comparison).toContainText("-1,5 см");
  await expect(comparison).toContainText("+1 см");
  await expect(comparison).not.toContainText("Рука");
  const left = await pick("Первое фото");
  const right = await pick("Второе фото");
  const controls = comparison.locator("button, select");
  expect(await controls.evaluateAll(nodes => nodes.every(node => {
    const rect = node.getBoundingClientRect();
    return rect.width >= 44 && rect.height >= 44;
  }))).toBe(true);
  expect(await comparison.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await a.selectOption("2026-11-05");
  await expect.poll(() => wasReleased(left)).toBe(true);
  await expect(comparison.getByRole("img", { name: "Первое фото" })).toHaveCount(0);
  await expect(comparison.getByRole("img", { name: "Второе фото" })).toHaveAttribute("src", right);
  await expect(comparison).toContainText("Нет общих замеров");
  await b.selectOption("2026-11-05");
  await expect.poll(() => wasReleased(right)).toBe(true);
  await expect(comparison).toContainText("разные даты");
  expect(app.errors).toEqual([]);
});
