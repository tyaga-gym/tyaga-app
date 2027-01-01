import { useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, Plus, RefreshCw, Trash2, Utensils } from "lucide-react";
import { searchSeedCatalog } from "@tyaga-app/core/data/FoodCatalogSeed";
import {
  resolveCookingState,
  splitFoodSegments,
  toggleRawCookedMacros,
} from "@tyaga-app/core/domain/FoodTextParser";
import {
  buildEntryMacrosAndUncertainty,
  verifyNutritionItem,
  type DailyNutritionAggregate,
  type FoodEntry,
  type MacroProfile,
} from "@tyaga-app/core/domain/NutritionVerifier";
import { NutritionV2Sync } from "../services/NutritionV2Sync";

interface FoodDiarySectionProps {
  accountId: string;
  selectedDate: string;
  onDayTotalChange?: (agg: DailyNutritionAggregate) => void;
}

export function FoodDiarySection({
  accountId,
  selectedDate,
  onDayTotalChange,
}: FoodDiarySectionProps) {
  const syncV2 = useMemo(() => new NutritionV2Sync(accountId), [accountId]);
  const [snap, setSnap] = useState(() => syncV2.readSnapshot());
  const [input, setInput] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const dayEntries = useMemo(
    () => snap.entries.filter((e) => e.logDate === selectedDate && e.deletedAtMs === null),
    [snap.entries, selectedDate],
  );
  const dayAgg = snap.dailyLogs[selectedDate] ?? null;

  const handleQuickAdd = (ev: FormEvent) => {
    ev.preventDefault();
    const raw = input.trim();
    if (!raw) return;
    const segments = splitFoodSegments(raw, selectedDate);
    let latestSnap = snap;
    let added = 0;

    for (const seg of segments) {
      const match = searchSeedCatalog(seg.query, 1)[0];
      if (!match || !seg.grams) continue;
      const stateRes = resolveCookingState(seg.rawSegment, match.category, seg.grams);
      const sourceType = seg.unitLabel === "г" || seg.unitLabel === "мл" ? "weighed_db" : "text_portion_est";
      const v = verifyNutritionItem({
        macrosPer100g: match.macrosPer100g,
        portionGrams: seg.grams,
        sourceType,
        originKind: "catalog",
        category: match.category,
        weightState: stateRes.state,
      });
      if (v.status === "REJECT") continue;
      const calc = buildEntryMacrosAndUncertainty(
        v.normalizedMacrosPer100g,
        seg.grams,
        sourceType,
        v.adjustedCv,
        v.adjustedConfidence,
      );
      const nowMs = Date.now();
      const entry: FoodEntry = {
        id: crypto.randomUUID(),
        userId: accountId,
        logDate: seg.dateIso,
        mealSlot: seg.mealSlot,
        localTimeHhmm: null,
        tzOffsetMin: -new Date().getTimezoneOffset(),
        foodRefType: "catalog",
        foodRefId: match.refId,
        displayName: match.canonicalName,
        grams: seg.grams,
        weightState: stateRes.state,
        yieldFactorApplied: match.yieldFactorDefault,
        macros: calc.macros,
        sourceType,
        confidence: calc.confidence,
        sigmaKcal: calc.sigmaKcal,
        rhoIntra: calc.rhoIntra,
        inputChannel: "app",
        entryKind: "item",
        telegramChatId: null,
        telegramMessageId: null,
        botCardMessageId: null,
        clientMutationId: `app:${nowMs}:${added}`,
        revision: 1,
        updatedAtMs: nowMs,
        deletedAtMs: null,
      };
      latestSnap = syncV2.upsertLocalEntry(entry);
      added++;
    }

    if (added === 0) {
      setHint("Не удалось распознать — попробуй формат: «200г гречки варёной, 180г куриной грудки».");
      return;
    }
    setSnap(latestSnap);
    setInput("");
    setHint(`Добавлено позиций: ${added}`);
    const updatedAgg = latestSnap.dailyLogs[selectedDate];
    if (updatedAgg) onDayTotalChange?.(updatedAgg);
  };

  const handleToggleState = (entry: FoodEntry) => {
    const y = entry.yieldFactorApplied > 0.2 && entry.yieldFactorApplied !== 1 ? entry.yieldFactorApplied : 3.0;
    const per100: MacroProfile = {
      kcal: (entry.macros.kcal / entry.grams) * 100,
      proteinG: (entry.macros.proteinG / entry.grams) * 100,
      fatG: (entry.macros.fatG / entry.grams) * 100,
      carbsG: (entry.macros.carbsG / entry.grams) * 100,
      fiberG: (entry.macros.fiberG / entry.grams) * 100,
      polyolsG: (entry.macros.polyolsG / entry.grams) * 100,
      alcoholG: (entry.macros.alcoholG / entry.grams) * 100,
    };
    const toggled = toggleRawCookedMacros(per100, entry.weightState, y);
    const scaled = buildEntryMacrosAndUncertainty(toggled.nextMacrosPer100g, entry.grams, entry.sourceType);
    const nowMs = Date.now();
    const next = syncV2.upsertLocalEntry({
      ...entry,
      weightState: toggled.nextState,
      macros: scaled.macros,
      sigmaKcal: scaled.sigmaKcal,
      revision: entry.revision + 1,
      updatedAtMs: nowMs,
    });
    setSnap(next);
    if (next.dailyLogs[selectedDate]) onDayTotalChange?.(next.dailyLogs[selectedDate]);
  };

  const handleDelete = (entryId: string) => {
    const next = syncV2.softDeleteLocalEntry(entryId);
    setSnap(next);
    if (next.dailyLogs[selectedDate]) onDayTotalChange?.(next.dailyLogs[selectedDate]);
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    const res = await syncV2.sync();
    setSyncing(false);
    setSnap(res.snapshot);
    setHint(res.ok ? "Дневник синхронизирован" : "Офлайн — правки сохранены локально");
  };

  const handleResolveMerge = async (resolution: "keep_manual" | "add_items") => {
    const resolved = await syncV2.resolveMergeAmbiguity(selectedDate, resolution);
    if (resolved) {
      setSnap(syncV2.readSnapshot());
      onDayTotalChange?.(resolved);
    }
  };

  return (
    <article className="nut-card nut-diary-card">
      <div className="nut-card-head">
        <div className="nut-diary-title">
          <Utensils size={16} />
          <span>Дневник еды ({selectedDate})</span>
        </div>
        <button
          type="button"
          onClick={() => void handleSyncNow()}
          disabled={syncing}
          className="nut-sync-btn"
        >
          <RefreshCw size={12} className={syncing ? "nut-spin" : undefined} />
          Синк
        </button>
      </div>

      {dayAgg?.hasMergeAmbiguity && (
        <div className="nut-diary-merge">
          <div className="nut-diary-merge-head">
            <AlertTriangle size={14} />
            <span>На эту дату есть и общий итог, и отдельные записи.</span>
          </div>
          <div className="nut-diary-merge-actions">
            <button
              type="button"
              onClick={() => void handleResolveMerge("keep_manual")}
              className="nut-btn-secondary"
            >
              Оставить общий итог
            </button>
            <button
              type="button"
              onClick={() => void handleResolveMerge("add_items")}
              className="nut-btn-primary"
            >
              Прибавить записи
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleQuickAdd} className="nut-diary-form">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="200г гречки варёной, 180г курицы"
          className="nut-diary-input"
        />
        <button type="submit" className="nut-btn-primary">
          <Plus size={14} />
          Добавить
        </button>
      </form>

      {hint && <p className="nut-diary-hint">{hint}</p>}

      {dayEntries.length > 0 && (
        <ul className="nut-diary-list">
          {dayEntries.map((e) => (
            <li key={e.id} className="nut-diary-row">
              <div className="nut-diary-item-info">
                <div className="nut-diary-item-name">{e.displayName}</div>
                <div className="nut-diary-item-meta">
                  {Math.round(e.grams)} г · {Math.round(e.macros.kcal)} ккал (±{Math.round(e.sigmaKcal)}) · Б {Math.round(e.macros.proteinG)} Ж {Math.round(e.macros.fatG)} У {Math.round(e.macros.carbsG)}
                </div>
              </div>
              <div className="nut-diary-row-actions">
                <button
                  type="button"
                  title="Переключить сырой/готовый"
                  onClick={() => handleToggleState(e)}
                  className="nut-diary-chip-btn"
                >
                  {e.weightState === "raw_dry" ? "сух" : "гот"}
                </button>
                <button
                  type="button"
                  title="Удалить"
                  onClick={() => handleDelete(e.id)}
                  className="nut-diary-chip-btn"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {dayAgg && (
        <div className="nut-diary-summary">
          <span>
            Итого: <strong>{Math.round(dayAgg.totals.kcal)} ккал</strong> (±{Math.round(dayAgg.sigmaKcalDay)})
          </span>
          <span>Б {Math.round(dayAgg.totals.proteinG)} · Ж {Math.round(dayAgg.totals.fatG)} · У {Math.round(dayAgg.totals.carbsG)}</span>
        </div>
      )}
    </article>
  );
}
