import { daysBetween } from "@tyaga-app/core/lib/calendar";
import { memoryDays, parseTrials, trialLimit, type CoachTrial } from "@tyaga-app/core/domain/CoachTrials";

export const trialEvent = "tyaga:coach-trials-change";
export const trialKey = (accountId: string) => `tyaga-coach-trials-v1:${accountId}`;
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type TrialSnapshot = { raw: string | null; trials: CoachTrial[]; issue?: string };
const readable = (id: string) => !!id.trim() && !id.includes(":");

// Не входит в синхронизацию предпочтений, резервную копию журнала и очередь запросов.
export function readTrials(id: string, store?: Store): TrialSnapshot {
  const blocked = { raw: null, trials: [], issue: "Нет доступа к памяти устройства. Проверки недоступны." };
  if (!readable(id)) return blocked;
  let raw: string | null;
  try { raw = (store ?? localStorage).getItem(trialKey(id)); } catch { return blocked; }
  if (raw === null) return { raw, trials: [] };
  try {
    const trials = raw.length < 200000 && parseTrials(JSON.parse(raw));
    if (trials) return { raw, trials };
  } catch { /* Не затираем повреждённую запись при следующем выборе. */ }
  return { raw, trials: [], issue: "Не удалось прочитать проверки. Можно сбросить их, не меняя журнал." };
}

type Action = { choose: CoachTrial } | { forget: number } | "clear";
export function updateTrials(id: string, snapshot: TrialSnapshot, action: Action, store?: Store): string | undefined {
  const error = "Не удалось сохранить изменение на устройстве. Проверь доступ к хранилищу.";
  if (!readable(id)) return error;
  const current = readTrials(id, store);
  if (current.raw !== snapshot.raw) return "Проверки изменились в другой вкладке. Открой раздел заново.";
  if (current.issue && (action !== "clear" || current.raw === null)) return current.issue;
  let next: CoachTrial[] | null = [];
  if (action !== "clear") {
    if ("forget" in action) next = current.trials.filter(t => t.at !== action.forget);
    else {
      const { choose } = action;
      const keep = current.trials.filter(t => daysBetween(t.chosen, choose.chosen) <= memoryDays);
      if (keep.length >= trialLimit) return "Нет места для новой проверки. Удали одну из предыдущих.";
      next = parseTrials([choose, ...keep]);
      if (!next) return "Эту проверку уже выбрали или её условия изменились. Обнови разбор.";
    }
  }
  try {
    const storage = store ?? localStorage;
    if (next.length) storage.setItem(trialKey(id), JSON.stringify(next));
    else storage.removeItem(trialKey(id));
  } catch { return error; }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(trialEvent));
}
