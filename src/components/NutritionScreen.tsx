import "../styles/progress/nutrition-v5.css";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Barcode,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  RefreshCw,
  Trash2,
  Utensils,
} from "lucide-react";
import type { DupDayType } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import {
  DAY_TYPE_META,
  detectScheduleMismatch,
} from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import type { FoodEntry, MealSlot } from "@tyaga-app/core/domain/NutritionVerifier";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { api } from "../services/ApiClient";
import { LiveSyncClient, type LiveSyncStatus } from "../services/LiveSyncClient";
import { NutritionApiV2 } from "../services/NutritionApiV2";
import { EditorialBudgetBar } from "./nutrition/EditorialBudgetBar";
import { PhotoAnalysisSheet } from "./nutrition/PhotoAnalysisSheet";
import { BarcodeScannerSheet } from "./nutrition/BarcodeScannerSheet";
import { TelegramNutritionCard } from "./TelegramNutritionCard";

const SLOT_LABELS: Readonly<Record<MealSlot, string>> = {
  breakfast: "Завтрак",
  lunch: "Обед",
  dinner: "Ужин",
  snack: "Перекус",
  pre_workout: "До тренировки",
  post_workout: "После тренировки",
  other: "Прочее",
};

const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "dinner", "pre_workout", "post_workout", "snack", "other"];

function accuracyDots(sourceType: FoodEntry["sourceType"], clarified?: boolean): { dots: string; title: string } {
  if (sourceType === "verified_barcode" || sourceType === "weighed_db" || sourceType === "label_ocr") {
    return { dots: "●●●", title: "Высокая точность (весы / штрихкод / этикетка)" };
  }
  if (sourceType === "homemade_recipe" || sourceType === "text_portion_est" || sourceType === "photo_plate_clarified" || clarified) {
    return { dots: "●●○", title: "Средняя точность (рецепт / меры / уточнённое фото)" };
  }
  return { dots: "●○○", title: "Ориентировочная оценка по фото" };
}

function formatDateHeading(iso: string, todayIso: string): string {
  if (iso === todayIso) return "Сегодня";
  if (iso === addCalendarDays(todayIso, -1)) return "Вчера";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("ru-RU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

interface DashboardPayload {
  date: string;
  entries: FoodEntry[];
  aggregate: {
    totals: { kcal: number; proteinG: number; fatG: number; carbsG: number; fiberG: number };
    sigmaKcalDay: number;
    trainingDayType: DupDayType;
    dayStatus: string;
  };
  targets: {
    targetKcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    weeklyBaseKcal?: number;
  };
  tdee?: {
    adaptiveTdeeKcal: number;
    uncertaintySdKcal?: number;
    status: string;
  };
}

export interface NutritionScreenProps {
  accountId: string;
  today: string;
  initialOpenPhoto?: boolean;
  onConsumeInitialPhoto?: () => void;
  onOpenProgressAnalytics: () => void;
}

/**
 * Dedicated Flagship "Питание" main tab (Spec §1.1 — 5-zone desktop/mobile layout):
 *   1. Editorial serif header + mono date stepper + day-type badge + 1-line live sync status
 *   2. Linear Overrun Runway budget bar + P/F/C/Fiber micro-bars
 *   3. Multimodal quick-log dock (Text/Search, Photo, Barcode, Repeat yesterday)
 *   4. Meal feed with 3-dot accuracy marker & instant raw<->cooked toggle
 *   5. Goal context, Telegram 3-way link card & jump to Progress cross-analytics
 */
export function NutritionScreen({
  accountId,
  today,
  initialOpenPhoto,
  onConsumeInitialPhoto,
  onOpenProgressAnalytics,
}: NutritionScreenProps) {
  const [date, setDate] = useState(today);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<LiveSyncStatus>("synced");
  const [displayMode, setDisplayMode] = useState<"remaining" | "consumed">(() => {
    try {
      return localStorage.getItem("tyaga_nut_display_mode") === "consumed" ? "consumed" : "remaining";
    } catch {
      return "remaining";
    }
  });

  const [quickText, setQuickText] = useState("");
  const [quickSlot, setQuickSlot] = useState<MealSlot>("lunch");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(Boolean(initialOpenPhoto));
  const [scannerOpen, setScannerOpen] = useState(false);
  const [dayOverridden, setDayOverridden] = useState(false);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    if (initialOpenPhoto) {
      setPhotoOpen(true);
      onConsumeInitialPhoto?.();
    }
  }, [initialOpenPhoto, onConsumeInitialPhoto]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2800);
  };

  const loadDashboard = useCallback(async (targetDate = date) => {
    try {
      const res = await api<DashboardPayload>(
        `/api/v2/nutrition/dashboard?date=${encodeURIComponent(targetDate)}`,
        "GET",
      );
      setDashboard(res);
    } catch {
      // keep existing state when offline
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void loadDashboard(date);
  }, [date, loadDashboard]);

  // Live Sync via UserSyncDO WebSocket Hibernation + Web Locks Leader Election
  useEffect(() => {
    const live = new LiveSyncClient(async () => {
      await loadDashboard(date);
    });
    const unsub = live.subscribe((ev) => setSyncStatus(ev.status));
    live.start();
    return () => {
      unsub();
      live.stop();
    };
  }, [date, loadDashboard]);

  const toggleDisplayMode = () => {
    const next = displayMode === "remaining" ? "consumed" : "remaining";
    setDisplayMode(next);
    try {
      localStorage.setItem("tyaga_nut_display_mode", next);
    } catch {
      // ignore
    }
    void NutritionApiV2.saveUiPrefs({ kcalDisplayMode: next }).catch(() => {});
  };

  const handleQuickLog = async (e: FormEvent) => {
    e.preventDefault();
    const text = quickText.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      await api("/api/v2/nutrition/quick-log", "POST", { text, date, mealSlot: quickSlot });
      setQuickText("");
      showToast("Добавлено в дневник");
      await loadDashboard(date);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Не удалось добавить запись");
    } finally {
      setBusy(false);
    }
  };

  const handleRepeatYesterday = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api("/api/v2/nutrition/repeat-yesterday", "POST", { date });
      showToast("Повторили вчерашние записи");
      await loadDashboard(date);
    } catch {
      showToast("Вчера не было записей");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleState = async (entryId: string) => {
    try {
      await api(`/api/v2/nutrition/entries/${encodeURIComponent(entryId)}`, "PATCH", { toggleState: true });
      await loadDashboard(date);
    } catch {
      showToast("Не удалось переключить состояние");
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    try {
      await api(`/api/v2/nutrition/entries/${encodeURIComponent(entryId)}`, "DELETE");
      await loadDashboard(date);
    } catch {
      showToast("Не удалось удалить запись");
    }
  };

  const handleDayTypeChange = async (nextType: DupDayType) => {
    try {
      await NutritionApiV2.saveDayTypeOverride(date, nextType, "user_manual_switch");
      setDayOverridden(true);
      showToast(`Тип дня: ${DAY_TYPE_META[nextType].labelRu}`);
      await loadDashboard(date);
    } catch {
      showToast("Не удалось обновить тип дня");
    }
  };

  const handleBarcodeDetected = async (ean13: string, isCz: boolean) => {
    setScannerOpen(false);
    setQuickText(ean13);
    showToast(isCz ? `Честный ЗНАК → ${ean13}` : `Код: ${ean13}`);
  };

  const grouped = useMemo(() => {
    const map = new Map<MealSlot, FoodEntry[]>();
    for (const e of dashboard?.entries ?? []) {
      const list = map.get(e.mealSlot) ?? [];
      list.push(e);
      map.set(e.mealSlot, list);
    }
    return SLOT_ORDER.map((slot) => ({ slot, items: map.get(slot) ?? [] })).filter((g) => g.items.length > 0);
  }, [dashboard?.entries]);

  const syncLabel =
    syncStatus === "just_from_telegram"
      ? "Добавлено из Telegram · только что"
      : syncStatus === "offline"
        ? "Офлайн · изменения сохраняются локально"
        : syncStatus === "syncing"
          ? "Синхронизация…"
          : "Синхронизировано · Telegram";

  const dayType = dashboard?.aggregate.trainingDayType ?? "push";
  const targetKcal = dashboard?.targets.targetKcal ?? 2300;
  const mismatch =
    date === today
      ? detectScheduleMismatch({
          plannedDayType: dayType,
          actualWorkoutDayType: null,
          hasOverride: dayOverridden,
          localHour: new Date().getHours(),
          currentTargetKcal: targetKcal,
        })
      : null;

  return (
    <main className="nut-page">
      <header className="nut-page-head">
        <div className="nut-page-title-block">
          <h1 className="nut-serif-title">питание</h1>
          <span className={`nut-sync-line${syncStatus === "just_from_telegram" ? " is-live" : ""}`}>
            {syncLabel}
          </span>
        </div>

        <div className="nut-date-stepper">
          <button
            type="button"
            className="nut-icon-btn"
            aria-label="Предыдущий день"
            onClick={() => setDate((d) => addCalendarDays(d, -1))}
          >
            <ChevronLeft size={16} />
          </button>
          <span className="nut-date-label">{formatDateHeading(date, today)}</span>
          <button
            type="button"
            className="nut-icon-btn"
            aria-label="Следующий день"
            onClick={() => setDate((d) => addCalendarDays(d, 1))}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </header>

      {mismatch && (
        <div className="nut-mismatch-banner" role="status">
          <span>{mismatch.messageRu}</span>
          <div className="nut-chip-row">
            <button
              type="button"
              className="nut-btn-primary nut-btn-sm"
              onClick={() => void handleDayTypeChange(mismatch.suggestedDayType)}
            >
              {mismatch.primaryCtaRu}
            </button>
            <button type="button" className="nut-btn-ghost nut-btn-sm" onClick={() => setDayOverridden(true)}>
              {mismatch.secondaryCtaRu}
            </button>
          </div>
        </div>
      )}

      {toast && <div className="nut-toast" role="status">{toast}</div>}

      <div className="nut-page-grid">
        <div className="nut-page-main">
          <EditorialBudgetBar
            consumedKcal={dashboard?.aggregate.totals.kcal ?? 0}
            targetKcal={targetKcal}
            weeklyBaseKcal={dashboard?.targets.weeklyBaseKcal ?? targetKcal}
            sigmaKcalDay={dashboard?.aggregate.sigmaKcalDay ?? 0}
            dayType={dayType}
            proteinG={dashboard?.aggregate.totals.proteinG ?? 0}
            proteinTargetG={dashboard?.targets.proteinG ?? 150}
            fatG={dashboard?.aggregate.totals.fatG ?? 0}
            fatTargetG={dashboard?.targets.fatG ?? 70}
            carbsG={dashboard?.aggregate.totals.carbsG ?? 0}
            carbsTargetG={dashboard?.targets.carbsG ?? 250}
            fiberG={dashboard?.aggregate.totals.fiberG ?? 0}
            fiberTargetG={Math.max(25, Math.round((targetKcal / 1000) * 14))}
            displayMode={displayMode}
            onToggleDisplayMode={toggleDisplayMode}
            onChangeDayType={(dt) => void handleDayTypeChange(dt)}
          />

          <section className="nut-feed-card" aria-label="Лента приёмов пищи">
            {loading && !dashboard ? (
              <p className="nut-ma-muted">
                <RefreshCw size={14} className="nut-spin" /> Загружаю дневник…
              </p>
            ) : grouped.length === 0 ? (
              <div className="nut-feed-empty">
                <Utensils size={22} aria-hidden="true" />
                <p>За этот день пока нет записей. Напиши блюдо, сфотографируй тарелку или отправь его в Telegram-бот.</p>
              </div>
            ) : (
              grouped.map((group) => (
                <div key={group.slot} className="nut-feed-group">
                  <div className="nut-feed-group-head">
                    <h4>{SLOT_LABELS[group.slot]}</h4>
                    <span>
                      {Math.round(group.items.reduce((s, e) => s + e.macros.kcal, 0))} ккал
                    </span>
                  </div>
                  {group.items.map((entry) => {
                    const acc = accuracyDots(entry.sourceType, entry.clarificationApplied);
                    const isPhoto = entry.sourceType === "photo_plate" || entry.sourceType === "llm_fallback_est";
                    const expanded = expandedId === entry.id;
                    return (
                      <div key={entry.id} className="nut-feed-row">
                        <button
                          type="button"
                          className="nut-feed-row-btn"
                          onClick={() => setExpandedId(expanded ? null : entry.id)}
                          aria-expanded={expanded}
                        >
                          <div className="nut-feed-row-left">
                            <span className="nut-feed-name">{entry.displayName}</span>
                            <span className="nut-feed-meta">
                              <span title={acc.title}>{acc.dots}</span> · {Math.round(entry.grams)} г · Б{" "}
                              {Math.round(entry.macros.proteinG)} Ж {Math.round(entry.macros.fatG)} У{" "}
                              {Math.round(entry.macros.carbsG)}
                            </span>
                          </div>
                          <strong className="nut-feed-kcal">
                            {isPhoto ? "~" : ""}
                            {Math.round(entry.macros.kcal)}
                          </strong>
                        </button>
                        {expanded && (
                          <div className="nut-feed-detail">
                            <button
                              type="button"
                              className="nut-chip"
                              onClick={() => void handleToggleState(entry.id)}
                            >
                              Сырой ↔ Готовый
                            </button>
                            <button
                              type="button"
                              className="nut-chip"
                              onClick={() => void handleDeleteEntry(entry.id)}
                            >
                              <Trash2 size={13} /> Удалить
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </section>
        </div>

        <aside className="nut-page-side">
          <section className="nut-dock-card" aria-label="Быстрый ввод еды">
            <div className="nut-chip-row">
              {(["breakfast", "lunch", "dinner", "snack"] as MealSlot[]).map((slot) => (
                <button
                  key={slot}
                  type="button"
                  className={`nut-chip${quickSlot === slot ? " is-active" : ""}`}
                  onClick={() => setQuickSlot(slot)}
                >
                  {SLOT_LABELS[slot]}
                </button>
              ))}
            </div>
            <form onSubmit={(e) => void handleQuickLog(e)} className="nut-quick-form">
              <input
                type="text"
                className="nut-input"
                placeholder="200г гречки, 180г курицы"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
              />
              <button type="submit" disabled={busy} className="nut-btn-primary nut-btn-sm">
                Записать
              </button>
            </form>
            <div className="nut-dock-actions">
              <button type="button" className="nut-btn-secondary nut-btn-sm" onClick={() => setPhotoOpen(true)}>
                <Camera size={14} /> Фото
              </button>
              <button type="button" className="nut-btn-secondary nut-btn-sm" onClick={() => setScannerOpen(true)}>
                <Barcode size={14} /> Штрихкод
              </button>
              <button type="button" className="nut-btn-secondary nut-btn-sm" onClick={() => void handleRepeatYesterday()}>
                <Copy size={14} /> Как вчера
              </button>
            </div>
          </section>

          <TelegramNutritionCard accountId={accountId} />

          <button type="button" className="nut-analytics-link-card" onClick={onOpenProgressAnalytics}>
            <div>
              <strong>Аналитика питания и силы</strong>
              <span>Вес, TDEE, переносимость объёма и индекс доверия</span>
            </div>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </aside>
      </div>

      {photoOpen && (
        <PhotoAnalysisSheet
          date={date}
          mealSlot={quickSlot}
          sourceSurface="web_pwa"
          onClose={() => setPhotoOpen(false)}
          onCommitted={() => {
            showToast("Блюдо сохранено");
            void loadDashboard(date);
          }}
        />
      )}

      {scannerOpen && (
        <BarcodeScannerSheet
          onDetected={(ean, isCz) => void handleBarcodeDetected(ean, isCz)}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </main>
  );
}
