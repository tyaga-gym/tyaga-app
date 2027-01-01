import test from "node:test";
import assert from "node:assert/strict";
import { NutritionV2Sync } from "../src/services/NutritionV2Sync";
import type { FoodEntry } from "@tyaga-app/core/domain/NutritionVerifier";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

function makeEntry(id: string, kcal: number, updatedAtMs: number): FoodEntry {
  return {
    id,
    userId: "u1",
    logDate: "2027-01-01",
    mealSlot: "lunch",
    localTimeHhmm: "13:00",
    tzOffsetMin: 180,
    foodRefType: "catalog",
    foodRefId: "usda_buckwheat_cooked",
    displayName: "Гречка варёная",
    grams: 200,
    weightState: "cooked_boiled",
    yieldFactorApplied: 3,
    macros: { kcal, proteinG: 10, fatG: 3, carbsG: 40, fiberG: 3, polyolsG: 0, alcoholG: 0 },
    sourceType: "weighed_db",
    confidence: 0.93,
    sigmaKcal: kcal * 0.05,
    rhoIntra: 0.25,
    inputChannel: "app",
    entryKind: "item",
    telegramChatId: null,
    telegramMessageId: null,
    botCardMessageId: null,
    revision: 1,
    updatedAtMs,
    deletedAtMs: null,
  };
}

test("NutritionV2Sync merges pulled Telegram entries without overwriting offline edits", async () => {
  const store = memoryStorage();
  const tgEntry = makeEntry("tg-1", 350, 2000);
  let pushedCount = 0;

  const client = {
    request: async <T>(path: string, method = "GET", body?: unknown): Promise<T> => {
      if (path.startsWith("/api/v2/nutrition/sync/pull")) {
        return { cursor: 12, entries: [tgEntry], dailyLogs: [] } as T;
      }
      if (path === "/api/v2/nutrition/sync/push" && method === "POST") {
        const b = body as { entries: FoodEntry[] };
        pushedCount = b.entries.length;
        return { cursor: 13, dailyLogs: [], mergePrompts: [] } as T;
      }
      throw new Error(`unexpected ${method} ${path}`);
    },
  };

  const syncer = new NutritionV2Sync("u1", client, store);
  syncer.upsertLocalEntry(makeEntry("app-1", 600, 1500));

  const res = await syncer.sync();
  assert.equal(res.ok, true);
  assert.equal(pushedCount, 1);
  assert.equal(res.snapshot.dirtyEntryIds.length, 0);
  assert.equal(res.snapshot.cursor, 13);
  assert.equal(res.snapshot.entries.length, 2);
});
