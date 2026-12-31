import { normalizeLeverMeasurements } from "@tyaga-app/core/domain/LeverMeasurements";
import { UserPreferences, type UserPreferencesPayload } from "@tyaga-app/core/domain/UserPreferences";
import type { ApiClient } from "./ApiClient";
import { cloudAwareClient } from "./CloudApiClient";

type SyncMeta = {
  pending: boolean;
  pendingMeasurements?: boolean;
  updatedAt: number | null;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): StorageLike | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

function measurementsKey(p: UserPreferencesPayload | null): string | undefined {
  const values = p?.leverMeasurements;
  return JSON.stringify(values === null ? null : normalizeLeverMeasurements(values));
}

function hasAnyLocalContent(p: UserPreferencesPayload): boolean {
  return (
    Object.keys(p.exerciseNotes).length > 0 ||
    p.supplements.stack.length > 0 ||
    Object.keys(p.supplements.logs).length > 0 ||
    Object.keys(p.liftTargets).length > 0 ||
    !!p.seriesGoals?.length ||
    p.dotsSex !== "male" ||
    p.longLevers ||
    p.biacromialCm !== null ||
    p.leverMeasurements !== undefined ||
    p.avoidExercises.length > 0 ||
    p.jointPainLogs.length > 0 ||
    p.deloadPlan !== null ||
    p.bodyMeasurements.length > 0 ||
    p.gymInventory.barWeightKg !== 20 ||
    p.gymInventory.minPlateKg !== 1.25
  );
}

/**
 * Coordinates account-scoped UserPreferences between localStorage and D1 `/api/preferences`.
 * Preserves local offline edits until acknowledged by the active cloud or local API endpoint.
 */
export class PreferencesSync {
  private readonly metaKey: string;
  private measurementsBaseline?: string;
  private static writeSeq = new Map<string, number>();

  constructor(
    private readonly accountId: string,
    private readonly client: Pick<ApiClient, "request"> = cloudAwareClient(accountId),
    private readonly adapter?: StorageLike | null,
  ) {
    this.metaKey = `tyaga-prefs-sync-v1:${accountId}`;
  }

  private get storage(): StorageLike | null {
    return this.adapter !== undefined ? this.adapter : defaultStorage();
  }

  private readMeta(): SyncMeta {
    const store = this.storage;
    if (!store) return { pending: false, updatedAt: null };
    try {
      const raw = store.getItem(this.metaKey);
      if (!raw) return { pending: false, updatedAt: null };
      const parsed = JSON.parse(raw) as Partial<SyncMeta>;
      return {
        pending: Boolean(parsed.pending),
        pendingMeasurements: parsed.pendingMeasurements === true,
        updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : null,
      };
    } catch {
      return { pending: false, updatedAt: null };
    }
  }

  private writeMeta(meta: SyncMeta): void {
    const store = this.storage;
    if (!store) return;
    try {
      store.setItem(this.metaKey, JSON.stringify(meta));
    } catch {
      // ignore storage errors
    }
  }

  markPending(pendingMeasurements = true): void {
    this.writeMeta({ ...this.readMeta(), pending: true, pendingMeasurements });
  }

  hasPending(): boolean {
    return this.readMeta().pending;
  }

  async push(preferences: UserPreferencesPayload): Promise<{ ok: boolean; updatedAt: number | null }> {
    const seq = (PreferencesSync.writeSeq.get(this.accountId) ?? 0) + 1;
    PreferencesSync.writeSeq.set(this.accountId, seq);
    // Правка заметки не должна вернуть замеры, удалённые на другом устройстве.
    const key = measurementsKey(preferences);
    const sendMeasurements = key !== undefined && key !== this.measurementsBaseline;
    const payload = { ...preferences };
    if (sendMeasurements) this.measurementsBaseline = undefined;
    else delete payload.leverMeasurements;
    this.markPending(sendMeasurements);
    try {
      const res = await this.client.request<{
        accountId: string;
        preferences: UserPreferencesPayload;
        updatedAt: number;
      }>("/api/preferences", "PUT", {
        accountId: this.accountId,
        preferences: payload,
      });
      if (res.accountId !== this.accountId || PreferencesSync.writeSeq.get(this.accountId) !== seq ||
          (sendMeasurements && measurementsKey(res.preferences) !== key))
        return { ok: false, updatedAt: null };
      if (sendMeasurements) this.measurementsBaseline = key;
      this.writeMeta({ pending: false, updatedAt: res.updatedAt });
      return { ok: true, updatedAt: res.updatedAt };
    } catch {
      return { ok: false, updatedAt: null };
    }
  }

  async pull(applyRemote: (apply: () => void) => void = (apply) => apply()): Promise<{
    synced: boolean;
    preferences: UserPreferencesPayload | null;
    pushedLocal: boolean;
  }> {
    const snapshot = () => UserPreferences.readLocal(this.accountId, this.storage);
    const initial = snapshot();
    // До ответа первого GET (в том числе офлайн) отличаем новую правку от снимка с диска.
    // Если замеры уже в очереди, они должны уйти даже при следующей правке только заметок.
    if (!this.readMeta().pendingMeasurements) this.measurementsBaseline = measurementsKey(initial);
    const before = JSON.stringify(initial);
    const measurementsChanged = (current: UserPreferencesPayload) => measurementsKey(current) !== measurementsKey(initial);
    const seq = PreferencesSync.writeSeq.get(this.accountId);
    const newerPushStarted = () => PreferencesSync.writeSeq.get(this.accountId) !== seq;
    try {
      const remote = await this.client.request<{
        accountId: string;
        preferences: UserPreferencesPayload | null;
        updatedAt: number | null;
      }>("/api/preferences");

      const local = snapshot();
      if (newerPushStarted()) {
        return { synced: false, preferences: local, pushedLocal: false };
      }

      const meta = this.readMeta();
      const changed = JSON.stringify(local) !== before;
      const editedMeasurements = measurementsChanged(local) || meta.pendingMeasurements === true;
      if (remote.accountId !== this.accountId) {
        if (changed) this.markPending(editedMeasurements);
        return { synced: false, preferences: local, pushedLocal: false };
      }

      const server = remote.preferences && UserPreferences.normalize(remote.preferences);
      this.measurementsBaseline = measurementsKey(server);
      const keepLocal = changed || meta.pending;
      const backfill = server?.leverMeasurements === undefined && local.leverMeasurements !== undefined;
      if (!server && !keepLocal && !hasAnyLocalContent(local)) {
        return { synced: true, preferences: null, pushedLocal: false };
      }

      // Снимок старой версии не говорит ничего о замерах. Независимые офлайн-правки
      // (например, заметки) можно отправить вместе с актуальными данными сервера.
      const preferences = { ...(keepLocal || !server ? local : server) };
      if (backfill) preferences.leverMeasurements = local.leverMeasurements;
      if (keepLocal && server?.leverMeasurements !== undefined && (!editedMeasurements || local.leverMeasurements === undefined)) {
        preferences.leverMeasurements = server.leverMeasurements;
      }
      const restoreMeasurements = measurementsKey(preferences) !== measurementsKey(local);
      if ((!keepLocal && server) || restoreMeasurements) {
        applyRemote(() => UserPreferences.writeLocal(this.accountId, preferences, this.storage));
        if (restoreMeasurements) {
          const restored = snapshot();
          if (measurementsKey(restored) !== measurementsKey(preferences)) {
            // Например, профиль не записался из-за квоты. Не отправляем старые данные обратно.
            this.measurementsBaseline = measurementsKey(restored);
            return { synced: false, preferences: restored, pushedLocal: false };
          }
        }
      }
      if (keepLocal || backfill || !server) {
        const pushed = await this.push(preferences);
        return { synced: pushed.ok, preferences, pushedLocal: pushed.ok };
      }
      this.writeMeta({ pending: false, updatedAt: remote.updatedAt ?? Date.now() });
      return { synced: true, preferences, pushedLocal: false };
    } catch {
      const local = snapshot();
      if (!newerPushStarted() && JSON.stringify(local) !== before) {
        this.markPending(measurementsChanged(local) || this.readMeta().pendingMeasurements === true);
      }
      return { synced: false, preferences: local, pushedLocal: false };
    }
  }
}
