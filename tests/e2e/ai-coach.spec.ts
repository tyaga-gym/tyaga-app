import { test, expect } from "@playwright/test";
import { round01Fixture } from "./fixtures/round01";

test("OpenUI AI Coach renders streamed generative UI and launches a workout in Tyaga", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await round01Fixture(page);

  await page.route("**/api/ai-coach/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        configured: true,
        model: "google/gemini-4-hydrogen-free",
        isFreeModel: true,
      }),
    });
  });

  await page.route("**/api/ai-coach/chat", async (route) => {
    const program = [
      'root = Card([header, milestone, lift, actions])',
      'header = CardHeader("Жим лёжа — 1ПМ", "По результату 80 кг × 5")',
      'milestone = StrengthMilestoneCard("Жим штанги лёжа", "93 кг", "+3.2%", "100 кг", 78, "Оценка по формуле Эпли")',
      'lift = LiftPrescriptionCard("Жим штанги лёжа", "3 × 6–8", "72.5 кг", "RIR 2", "2.5 мин", "Контроль опускания 2 с", "Грудь")',
      'actions = Buttons([Button("Запустить эту тренировку в Тяге", @StartSuggestedWorkout("Грудь · от ИИ-коуча", ["Жим штанги лёжа"]), "primary")])',
    ].join("\n");
    const sse =
      `data: ${JSON.stringify({ id: "chatcmpl-test", object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: program }, finish_reason: null }] })}\n\n` +
      `data: ${JSON.stringify({ id: "chatcmpl-test", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n` +
      `data: [DONE]\n\n`;
    await route.fulfill({
      status: 200,
      contentType: "text/event-stream; charset=utf-8",
      body: sse,
    });
  });

  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.locator(".today-ai-coach-card").click();
  await expect(page.getByRole("heading", { name: "ИИ-коуч", exact: true, level: 1 })).toBeVisible();
  await expect(page.locator(".ai-coach-status-pill")).toContainText("google/gemini-4-hydrogen-free");

  // Click one starter prompt and verify custom OpenUI generative UI renders
  await page.getByRole("button", { name: "Рассчитай 1ПМ: жим 80 кг × 5" }).first().click();
  await expect(page.locator(".tyaga-oui-milestone")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".tyaga-oui-milestone")).toContainText("93 кг");
  await expect(page.locator(".tyaga-oui-lift-card")).toBeVisible();
  await expect(page.locator(".tyaga-oui-lift-card")).toContainText("72.5 кг");

  // No horizontal overflow on desktop or 390px mobile
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  // Trigger custom OpenUI action to start the suggested workout inside Tyaga
  await page.getByRole("button", { name: "Запустить эту тренировку в Тяге" }).click();
  await expect(page.locator(".workout-athletic")).toBeVisible();
  expect(errors).toEqual([]);
});

test("Programs Studio renders Hero Deck, Split Audit X-Ray, Editor Telemetry and saves AI ProgramBlueprintCard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await round01Fixture(page);

  const savedStore: Array<Record<string, unknown>> = [];
  await page.route("**/api/product", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ routines: savedStore, favorites: [], customExercises: [] }),
    });
  });
  await page.route("**/api/routines", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const saved = { ...body, revision: 1, updatedAt: new Date().toISOString() };
    savedStore.unshift(saved);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ routine: saved }),
    });
  });
  await page.route("**/api/ai-coach/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ configured: true, model: "google/gemini-4-hydrogen-free", isFreeModel: true }),
    });
  });
  await page.route("**/api/ai-coach/chat", async (route) => {
    const blueprint = [
      'root = Card([header, plan])',
      'header = CardHeader("Сплит Верх / Низ", "Сбалансирован по MEV–MAV")',
      'plan = ProgramBlueprintCard("Верх / Низ · AI", "Гипертрофия", "2 дня / нед.", "~45 мин", "Базовый баланс жимов и тяг.", [{ name: "Верх AI", dayLabel: "Пн", weekdays: [0], restSeconds: 120, exercises: [{ name: "Жим штанги лёжа", sets: 4, repMin: 6, repMax: 8, rir: "RIR 2" }, { name: "Тяга верхнего блока", sets: 4, repMin: 8, repMax: 10, rir: "RIR 2" }] }, { name: "Низ AI", dayLabel: "Чт", weekdays: [3], restSeconds: 150, exercises: [{ name: "Приседания со штангой", sets: 4, repMin: 6, repMax: 8, rir: "RIR 2" }, { name: "Румынская тяга", sets: 3, repMin: 8, repMax: 10, rir: "RIR 2" }] }])',
    ].join("\n");
    const sse =
      `data: ${JSON.stringify({ id: "chatcmpl-prog", object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: blueprint }, finish_reason: null }] })}\n\n` +
      `data: ${JSON.stringify({ id: "chatcmpl-prog", object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n` +
      `data: [DONE]\n\n`;
    await route.fulfill({ status: 200, contentType: "text/event-stream; charset=utf-8", body: sse });
  });

  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.reload();
  await page.getByRole("button", { name: "Программы" }).first().click();

  // Empty Programs Hero Deck & Visual Template Gallery visible
  await expect(page.locator(".programs-hero-deck")).toBeVisible();
  await expect(page.locator(".template-gallery .gallery-card").first()).toBeVisible();

  // Jump to AI Coach from Programs Hero Deck and save an AI-generated blueprint
  await page.getByRole("button", { name: "Собрать с ИИ-коучем" }).first().click();
  await expect(page.getByRole("heading", { name: "ИИ-коуч", exact: true, level: 1 })).toBeVisible();
  await page.getByRole("button", { name: /Запустить сборку программы/ }).first().click();

  await expect(page.locator(".tyaga-oui-blueprint")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".tyaga-oui-blueprint")).toContainText("Верх AI");
  await page.locator(".tyaga-oui-blueprint-save").click();

  // Navigates back to Programs with both saved routines, active Hero Deck, and Split Audit X-Ray
  await expect(page.locator(".split-audit-panel")).toBeVisible({ timeout: 15000 });
  await expect(page.locator("article.routine-card")).toHaveCount(2);

  // Clicking a muscle row in Split Audit filters the routine cards
  await page.locator(".split-muscle-row").filter({ hasText: "Грудь" }).click();
  await expect(page.locator("article.routine-card")).toHaveCount(1);
  await page.locator(".programs-muscle-filter-chip").click();
  await expect(page.locator("article.routine-card")).toHaveCount(2);

  // Routine Editor shows live telemetry strip
  await page.getByRole("button", { name: "Редактировать программу Верх AI", exact: true }).click();
  await expect(page.locator(".editor-telemetry")).toBeVisible();
  await expect(page.locator(".editor-telemetry")).toContainText("8");
  await page.getByRole("button", { name: "Закрыть" }).first().click();

  // Zero overflow on 1440px, 390px, and 320px
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      `overflow at ${size.width}px`,
    ).toBeLessThanOrEqual(1);
  }
  expect(errors).toEqual([]);
});
