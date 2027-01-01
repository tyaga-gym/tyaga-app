// Offline-first incremental LWW Sync v2 client for granular food entries,
// personal foods, recipes, and Telegram bot linking.

import { recomputeDailyNutritionAggregate } from "@tyaga-app/core/domain/NutritionAggregation";
import type {
  DailyNutritionAggregate,
  FoodEntry,
} from "@tyaga-app/core/domain/NutritionVerifier";
import type { ApiClient } from "./ApiClient";
import { cloudAwareClient } from "./CloudApiClient";

export interface NutritionV2LocalSnapshot {
  cursor: number;
  entries: FoodEntry[];
  dailyLogs: Record<string, DailyNutritionAggregate>;
  dirtyEntryIds: string[];
}

export interface TelegramLinkStatus {
  linked: boolean;
  username: string | null;
  notificationsOptIn: boolean;
  reminderLocalHhmm: string;
  isBotBlocked: boolean;
  linkedAtMs: number | null;
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): StorageLike | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

export class NutritionV2Sync {
  private readonly key: string;

  constructor(
    private readonly accountId: string,
    private readonly client: Pick<ApiClient, "request"> = cloudAwareClient(accountId),
    private readonly adapter?: StorageLike | null,
  ) {
    this.key = `tyaga-nutrition-v2:${accountId}`;
  }

  private get storage(): StorageLike | null {
    return this.adapter !== undefined ? this.adapter : defaultStorage();
  }

  readSnapshot(): NutritionV2LocalSnapshot {
    const store = this.storage;
    if (!store) return { cursor: 0, entries: [], dailyLogs: {}, dirtyEntryIds: [] };
    try {
      const raw = store.getItem(this.key);
      if (!raw) return { cursor: 0, entries: [], dailyLogs: {}, dirtyEntryIds: [] };
      const parsed = JSON.parse(raw) as Partial<NutritionV2LocalSnapshot>;
      return {
        cursor: typeof parsed.cursor === "number" ? parsed.cursor : 0,
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
        dailyLogs: parsed.dailyLogs && typeof parsed.dailyLogs === "object" ? parsed.dailyLogs : {},
        dirtyEntryIds: Array.isArray(parsed.dirtyEntryIds) ? parsed.dirtyEntryIds : [],
      };
    } catch {
      return { cursor: 0, entries: [], dailyLogs: {}, dirtyEntryIds: [] };
    }
  }

  writeSnapshot(snap: NutritionV2LocalSnapshot): void {
    const store = this.storage;
    if (!store) return;
    try {
      store.setItem(this.key, JSON.stringify(snap));
    } catch {
      // Ignore quota / private browsing errors
    }
  }

  /** Adds or updates a local entry offline, recomputing daily totals immediately. */
  upsertLocalEntry(entry: FoodEntry): NutritionV2LocalSnapshot {
    const snap = this.readSnapshot();
    const byId = new Map(snap.entries.map((e) => [e.id, e]));
    byId.set(entry.id, entry);
    const entries = [...byId.values()];
    const agg = recomputeDailyNutritionAggregate(this.accountId, entry.logDate, entries, {
      trainingDayType: snap.dailyLogs[entry.logDate]?.trainingDayType ?? "push",
      dayStatus: snap.dailyLogs[entry.logDate]?.dayStatus ?? "open",
      updatedAtMs: entry.updatedAtMs,
    });
    const dirty = new Set(snap.dirtyEntryIds);
    dirty.add(entry.id);
    const next: NutritionV2LocalSnapshot = {
      cursor: snap.cursor,
      entries,
      dailyLogs: { ...snap.dailyLogs, [entry.logDate]: agg },
      dirtyEntryIds: [...dirty],
    };
    this.writeSnapshot(next);
    return next;
  }

  softDeleteLocalEntry(entryId: string, nowMs = Date.now()): NutritionV2LocalSnapshot {
    const snap = this.readSnapshot();
    const target = snap.entries.find((e) => e.id === entryId);
    if (!target) return snap;
    return this.upsertLocalEntry({
      ...target,
      deletedAtMs: nowMs,
      updatedAtMs: nowMs,
      revision: target.revision + 1,
    });
  }

  listDayEntries(logDate: string): FoodEntry[] {
    return this.readSnapshot().entries.filter(
      (e) => e.logDate === logDate && e.deletedAtMs === null,
    );
  }

  /** Incremental pull + dirty push (LWW by id/updatedAtMs). Never wipes server Telegram entries. */
  async sync(): Promise<{
    ok: boolean;
    snapshot: NutritionV2LocalSnapshot;
    mergePrompts: DailyNutritionAggregate[];
  }> {
    let snap = this.readSnapshot();
    const mergePrompts: DailyNutritionAggregate[] = [];
    try {
      // 1. Pull changes after cursor
      const pulled = await this.client.request<{
        cursor: number;
        entries: FoodEntry[];
        dailyLogs: DailyNutritionAggregate[];
      }>(`/api/v2/nutrition/sync/pull?after_seq=${snap.cursor}&limit=200`);

      const byId = new Map(snap.entries.map((e) => [e.id, e]));
      for (const inc of pulled.entries ?? []) {
        const local = byId.get(inc.id);
        if (!local || inc.updatedAtMs >= local.updatedAtMs) {
          byId.set(inc.id, inc);
        }
      }
      const nextLogs = { ...snap.dailyLogs };
      for (const dl of pulled.dailyLogs ?? []) {
        const local = nextLogs[dl.logDate];
        if (!local || dl.updatedAtMs >= local.updatedAtMs) {
          nextLogs[dl.logDate] = dl;
          if (dl.hasMergeAmbiguity) mergePrompts.push(dl);
        }
      }
      snap = {
        cursor: Math.max(snap.cursor, pulled.cursor ?? 0),
        entries: [...byId.values()],
        dailyLogs: nextLogs,
        dirtyEntryIds: snap.dirtyEntryIds,
      };

      // 2. Push dirty local entries in chunks <= 30
      if (snap.dirtyEntryIds.length > 0) {
        const dirtySet = new Set(snap.dirtyEntryIds);
        const toPush = snap.entries.filter((e) => dirtySet.has(e.id));
        const remaining: string[] = [];
        for (let i = 0; i < toPush.length; i += 30) {
          const chunk = toPush.slice(i, i + 30);
          try {
            const pushed = await this.client.request<{
              cursor: number;
              dailyLogs: DailyNutritionAggregate[];
              mergePrompts: DailyNutritionAggregate[];
            }>("/api/v2/nutrition/sync/push", "POST", { entries: chunk });
            snap.cursor = Math.max(snap.cursor, pushed.cursor ?? 0);
            for (const dl of pushed.dailyLogs ?? []) {
              snap.dailyLogs[dl.logDate] = dl;
            }
            for (const mp of pushed.mergePrompts ?? []) {
              mergePrompts.push(mp);
            }
          } catch {
            remaining.push(...chunk.map((c) => c.id));
          }
        }
        snap.dirtyEntryIds = remaining;
      }

      this.writeSnapshot(snap);
      return { ok: true, snapshot: snap, mergePrompts };
    } catch {
      return { ok: false, snapshot: snap, mergePrompts };
    }
  }

  async resolveMergeAmbiguity(
    logDate: string,
    resolution: "keep_manual" | "add_items",
  ): Promise<DailyNutritionAggregate | null> {
    try {
      const res = await this.client.request<{ dailyLog: DailyNutritionAggregate }>(
        "/api/v2/nutrition/merge-resolve",
        "POST",
        { logDate, resolution },
      );
      const snap = this.readSnapshot();
      snap.dailyLogs[logDate] = res.dailyLog;
      this.writeSnapshot(snap);
      return res.dailyLog;
    } catch {
      return null;
    }
  }

  async getTelegramStatus(): Promise<TelegramLinkStatus | null> {
    try {
      return await this.client.request<TelegramLinkStatus>("/api/v2/telegram/status");
    } catch {
      return null;
    }
  }

  async createTelegramLink(): Promise<{ deepLink: string; expiresAtMs: number } | null> {
    try {
      return await this.client.request<{ deepLink: string; expiresAtMs: number }>(
        "/api/v2/telegram/link-token",
        "POST",
      );
    } catch {
      return null;
    }
  }

  async unlinkTelegram(): Promise<boolean> {
    try {
      const res = await this.client.request<{ ok: boolean }>("/api/v2/telegram/link", "DELETE");
      return res.ok;
    } catch {
      return false;
    }
  }

  async setTelegramNotifications(optIn: boolean, reminderLocalHhmm = "20:30"): Promise<boolean> {
    try {
      const res = await this.client.request<{ ok: boolean }>(
        "/api/v2/telegram/notifications",
        "PUT",
        { optIn, reminderLocalHhmm },
      );
      return res.ok;
    } catch {
      return false;
    }
  }
}
