import test from "node:test";
import assert from "node:assert/strict";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { UserPreferences, type UserPreferencesPayload } from "@tyaga-app/core/domain/UserPreferences";
import type { ApiClient } from "../src/services/ApiClient";
import { PreferencesSync } from "../src/services/PreferencesSync";

const sample = { femurCm: 47.5, ankleLeftCm: 0 };
const prefs = (leverMeasurements?: unknown, note = "") => UserPreferences.normalize({ leverMeasurements, exerciseNotes: { squat: note } });

function setup(id: string) {
  const map = new Map<string, string>();
  const store = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
  const puts: UserPreferencesPayload[] = [];
  const remote = { accountId: id, preferences: null as UserPreferencesPayload | null, offline: false, legacy: false };
  const client: Pick<ApiClient, "request"> = {
    async request<T>(path: string, method = "GET", body?: unknown) {
      assert.equal(path, "/api/preferences");
      if (remote.offline) throw new Error("offline");
      if (method === "PUT") {
        const { preferences, accountId } = body as { preferences: UserPreferencesPayload; accountId: string };
        assert.equal(accountId, id);
        puts.push(preferences);
        if (remote.accountId === id) {
          remote.preferences = { ...remote.preferences, ...preferences };
          if (remote.legacy) delete remote.preferences.leverMeasurements;
        }
      }
      return { accountId: remote.accountId, preferences: remote.preferences, updatedAt: 123 } as T;
    },
  };
  const connect = () => new PreferencesSync(id, client, store);
  return {
    store, puts, remote, connect, sync: connect(),
    local: () => UserPreferences.readLocal(id, store),
    write: (p: UserPreferencesPayload) => UserPreferences.writeLocal(id, p, store),
    edit: (measurements?: typeof sample) => BiomechanicsProfileStore.save({ longLevers: false, biacromialCm: null, measurements }, store, id),
  };
}

test("Синхронизация: отдельный замер плеч и сегменты руки восстанавливаются без длинных рычагов", async () => {
  const a = setup("arm-profile");
  const b = setup("arm-profile");
  const measurements = { upperArmCm: 33.5, forearmCm: 27.1, armCm: 67, ankleRightCm: 0 };
  const profile = { longLevers: false, biacromialCm: 41.5, measurements };
  BiomechanicsProfileStore.save(profile, a.store, "arm-profile");
  a.remote.offline = true;
  assert.equal((await a.sync.push(a.local())).ok, false);
  a.remote.offline = false;
  assert.equal((await a.connect().pull()).pushedLocal, true);
  b.remote.preferences = a.remote.preferences;
  await b.sync.pull();
  assert.deepEqual(BiomechanicsProfileStore.read(b.store, "arm-profile"), profile);
  BiomechanicsProfileStore.save({ ...profile, biacromialCm: null }, b.store, "arm-profile");
  assert.equal((await b.sync.push(b.local())).ok, true);
  assert.equal(b.remote.preferences?.biacromialCm, null);
  assert.deepEqual(b.remote.preferences?.leverMeasurements, measurements);
});

test("Синхронизация: одни замеры без других настроек загружаются, а на новом устройстве восстанавливаются", async () => {
  const a = setup("measurements-only");
  assert.equal((await a.sync.pull()).pushedLocal, false);
  a.edit(sample);
  assert.equal((await a.sync.pull()).pushedLocal, true);
  assert.deepEqual(a.remote.preferences?.leverMeasurements, sample);
  const b = setup("measurements-only");
  b.remote.preferences = a.remote.preferences;
  assert.equal((await b.sync.pull()).synced, true);
  assert.deepEqual(b.local().leverMeasurements, sample);
  assert.equal(b.puts.length, 0);
  a.edit();
  assert.equal((await a.sync.push(a.local())).ok, true);
  assert.equal(a.remote.preferences?.leverMeasurements, null);
  b.remote.preferences = a.remote.preferences;
  await b.sync.pull();
  assert.equal(b.local().leverMeasurements, null);
});

test("Старая версия настроек не стирает замеры: возвращаем серверу полный профиль с его заметками", async () => {
  const { sync, remote, local, edit } = setup("old-snapshot");
  edit(sample);
  remote.preferences = prefs(undefined, "из облака");
  const pulled = await sync.pull();
  assert.equal(pulled.pushedLocal, true);
  assert.equal(pulled.preferences?.exerciseNotes.squat, "из облака");
  assert.deepEqual(pulled.preferences?.leverMeasurements, sample);
  assert.deepEqual(remote.preferences?.leverMeasurements, sample);
  assert.equal(local().exerciseNotes.squat, "из облака");
});

test("Очистка без сети переживает перезапуск, неподтверждённое удаление не считается отправленным", async () => {
  const { sync, remote, local, connect, edit, puts } = setup("offline-clear");
  remote.preferences = prefs(sample);
  await sync.pull();
  remote.offline = true;
  edit();
  assert.equal((await sync.push(local())).ok, false);
  remote.offline = false;
  remote.legacy = true;
  assert.equal((await connect().pull()).synced, false);
  assert.equal(sync.hasPending(), true);
  assert.equal(puts.at(-1)?.leverMeasurements, null);
  remote.legacy = false;
  assert.equal((await connect().pull()).pushedLocal, true);
  assert.equal(remote.preferences.leverMeasurements, null);
  assert.equal(local().leverMeasurements, null);
  assert.equal(sync.hasPending(), false);
});

test("Чужие удаление и замеры не применяются; после смены аккаунта нет отправки локального профиля", async () => {
  const { sync, remote, local, store, edit, puts } = setup("private-owner");
  edit(sample);
  sync.markPending();
  remote.accountId = "other";
  remote.preferences = prefs(null);
  assert.equal((await sync.pull()).synced, false);
  assert.deepEqual(local().leverMeasurements, sample);
  assert.equal(puts.length, 0);
  assert.equal(sync.hasPending(), true);
  remote.preferences = prefs({ armCm: 58 });
  assert.equal((await sync.pull()).synced, false);
  assert.deepEqual(local().leverMeasurements, sample);
  assert.equal(UserPreferences.readLocal("other", store).leverMeasurements, undefined);
});

test("Несинхронизированная заметка без локальных замеров не препятствует восстановлению профиля", async () => {
  const { sync, remote, write, local, puts } = setup("old-pending");
  remote.preferences = prefs(sample);
  write(prefs(undefined, "в очереди"));
  sync.markPending();
  assert.equal((await sync.pull()).pushedLocal, true);
  assert.deepEqual(local().leverMeasurements, sample);
  assert.equal(puts[0].exerciseNotes.squat, "в очереди");
  assert.equal(puts[0].leverMeasurements, undefined);
});

test("Сбой восстановления замеров не подтверждается как успех и не перезаписывает сервер", async () => {
  const { sync, store, remote, local, puts } = setup("storage-full");
  remote.preferences = prefs(sample);
  const setItem = store.setItem;
  store.setItem = (key, value) => {
    if (key === BiomechanicsProfileStore.key("storage-full")) throw new Error("quota");
    setItem(key, value);
  };
  assert.equal((await sync.pull()).synced, false);
  assert.equal(local().leverMeasurements, undefined);
  assert.equal(puts.length, 0);
  store.setItem = setItem;
  assert.equal((await sync.pull()).synced, true);
  assert.deepEqual(local().leverMeasurements, sample);
});

test("Перезапуск офлайн: заметка до первого GET не возвращает удалённые на другом устройстве замеры", async () => {
  const { sync, remote, write, local, puts, connect } = setup("restart-offline-note");
  remote.preferences = prefs(sample);
  await sync.pull();
  remote.preferences = prefs(null);
  remote.offline = true;
  const restarted = connect();
  const loading = restarted.pull();
  write(prefs(sample, "подсказка после перезапуска"));
  assert.equal((await restarted.push(local())).ok, false);
  await loading;
  remote.offline = false;
  assert.equal((await connect().pull()).synced, true);
  assert.equal(local().leverMeasurements, null);
  assert.equal(remote.preferences.leverMeasurements, null);
  assert.equal(puts.at(-1)?.leverMeasurements, undefined);
  assert.equal(remote.preferences.exerciseNotes.squat, "подсказка после перезапуска");
});

test("Офлайн-правка замера сохраняется при повторном перезапуске и изменении только заметки", async () => {
  const { sync, remote, write, local, connect } = setup("restart-offline-edit");
  remote.preferences = prefs(null);
  await sync.pull();
  remote.offline = true;
  write(prefs(sample));
  assert.equal((await sync.push(local())).ok, false);
  const restarted = connect();
  await restarted.pull();
  write(prefs(sample, "нужно сохранить оба изменения"));
  assert.equal((await restarted.push(local())).ok, false);
  remote.offline = false;
  assert.equal((await connect().pull()).synced, true);
  assert.deepEqual(remote.preferences.leverMeasurements, sample);
  assert.equal(remote.preferences.exerciseNotes.squat, "нужно сохранить оба изменения");
});

test("Очистка на другом устройстве не отменяется правкой заметок, в том числе офлайн", async () => {
  const { sync, remote, write, local, puts, connect } = setup("remote-clear");
  remote.preferences = prefs(sample);
  await sync.pull();
  remote.preferences = prefs(null);
  write(prefs(sample, "добавил заметку"));
  assert.equal((await sync.push(local())).ok, true);
  assert.equal(Object.hasOwn(puts[0], "leverMeasurements"), false);
  assert.equal(remote.preferences.leverMeasurements, null);
  remote.offline = true;
  write(prefs(sample, "вторая заметка"));
  await sync.push(local());
  remote.offline = false;
  await connect().pull();
  assert.equal(local().leverMeasurements, null);
  assert.equal(remote.preferences.leverMeasurements, null);
  assert.equal(remote.preferences.exerciseNotes.squat, "вторая заметка");
});
