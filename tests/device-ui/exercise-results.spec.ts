import type { Locator } from "@playwright/test";
import { beginSession, expect, test } from "./device";

test("Офлайн: старт после продления таймера, пауза и самочувствие остаются в истории после перезапуска", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const at = (seconds: number) => page.clock.setFixedTime(new Date(Date.parse("2026-11-10T08:00:00Z") + seconds * 1000));
  await at(0);
  await beginSession(page);
  await page.getByRole("button", { name: "Плюс 30 секунд" }).tap();
  await at(83);
  const name = "Жим штанги лёжа, подход 2";
  await page.getByRole("button", { name: `Начать подход: ${name}`, exact: true }).tap();
  await expect(page.getByRole("button", { name: "Отменить начало" })).toBeVisible();
  await at(115);
  const reps = page.getByLabel(`${name}, повторы`, { exact: true });
  await reps.fill("9");
  await reps.blur();
  await page.getByRole("button", { name: `Отметить выполненным: ${name}` }).tap();
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
  const summary = page.getByRole("region", { name: "Итоги тренировки" });
  const rating = summary.getByRole("button", { name: "2 из 5 · Тяжело" });
  await summary.locator(".insights-more > summary").tap();
  await expect(summary).toContainText("Средняя пауза: 83 с · 1 замер");
  await rating.tap();
  await expect(rating).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  const nav = page.getByRole("navigation", { name: "Основная навигация" });
  await nav.getByRole("button", { name: "История" }).tap();
  await page.getByTestId("session-item").tap();
  await page.locator(".detail-insights > summary").tap();
  await summary.locator(".insights-more > summary").tap();
  await expect(summary).toContainText("Средняя пауза: 83 с · 1 замер");
  await expect(rating).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Закрыть окно" }).tap();
  await nav.getByRole("button", { name: "Прогресс" }).tap();
  await page.getByRole("tab", { name: "Сила", exact: true }).tap();
  await expect(page.getByRole("region", { name: "Следующая тренировка" })).toContainText("Тренировка далась тяжело");
});

test("Офлайн: прибавка повторов после сохранения, в истории и на графике из SQLite", async ({ page }) => {
  const finish = async () => {
    await page.getByRole("button", { name: "Завершить тренировку", exact: true }).tap();
    await page.getByText("Тренировка сохранена", { exact: true }).waitFor();
  };
  const checkComparison = async (container: Locator) => {
    await container.locator(".session-compare > summary").tap();
    const bench = container.locator(".session-compare .session-compare-row").filter({ hasText: "Жим штанги лёжа" });
    await expect(bench).toBeVisible();
    await expect(bench).toContainText("+2 повт.");
  };
  // createdAt задаётся при старте: две разные тренировки одного дня, сначала 10, затем 12 повторов.
  await page.clock.setFixedTime(new Date("2026-11-10T08:00:00Z"));
  await beginSession(page);
  await finish();
  await page.clock.setFixedTime(new Date("2026-11-10T10:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: /^Повторить прошлую тренировку/ }).tap();
  const reps = page.getByLabel("Жим штанги лёжа, подход 1, повторы", { exact: true });
  await reps.fill("12");
  await reps.blur();
  await page.getByRole("button", { name: "Отметить выполненным: Жим штанги лёжа, подход 1" }).tap();
  await finish();
  await checkComparison(page.locator(".session-insights"));

  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Основная навигация" });
  await nav.getByRole("button", { name: "История" }).tap();
  const sessions = page.getByTestId("session-item");
  await expect(sessions).toHaveCount(2);
  await sessions.first().tap();
  const dialog = page.getByRole("dialog");
  await checkComparison(dialog);
  await expect(dialog.locator(".detail-insights .session-compare")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Закрыть окно" }).tap();

  await nav.getByRole("button", { name: "Прогресс" }).tap();
  const row = page.getByRole("region", { name: "Что изменилось в упражнениях" }).getByRole("button", { name: /Жим штанги лёжа/ });
  await expect(row).toContainText("60 кг × 10 → 60 кг × 12");
  await row.tap();
  await expect(page.getByRole("region", { name: "Прогноз цели" })).toContainText("Нужны 4 разных дня");
  await expect(page.getByRole("region", { name: "Следующая тренировка" })).toContainText("Для проверки плато нужны 4 разных дня");
  await page.getByRole("button", { name: "Повторы", exact: true }).tap();
  await expect(page.getByRole("region", { name: "Показатели силы" })).toContainText("+2 повт.");
  await page.getByRole("button", { name: /^Было ·/ }).tap();
  const source = page.getByRole("group", { name: "Исходный подход: Жим штанги лёжа" });
  await expect(source).toBeFocused();
  await expect(source).toContainText("60 кг × 10");
});
