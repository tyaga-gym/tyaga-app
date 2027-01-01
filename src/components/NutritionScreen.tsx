import "../styles/progress/nutrition-v5.css";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Apple,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Moon,
  Pill,
  RefreshCw,
  Scale,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Utensils,
} from "lucide-react";
import type { DupDayType, GoalMode, NeatLevel } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import { DAY_TYPE_META } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import type { FoodEntry, MealSlot } from "@tyaga-app/core/domain/NutritionVerifier";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { api } from "../services/ApiClient";
import { LiveSyncClient, type LiveSyncStatus } from "../services/LiveSyncClient";
import { NutritionApiV2 } from "../services/NutritionApiV2";
import type { MiniAppDashboard } from "../services/MiniAppClient";
import { EditorialBudgetBar } from "./nutrition/EditorialBudgetBar";
import { WorkoutDayCard } from "./nutrition/WorkoutDayCard";
import { BodyAssessmentCard } from "./nutrition/BodyAssessmentCard";
import { WeightTrendChart } from "./nutrition/WeightTrendChart";
import { NutritionAnalyticsPanel } from "./NutritionAnalyticsPanel";
import { TelegramNutritionCard } from "./TelegramNutritionCard";

const CORE_SLOTS: ReadonlyArray<{ slot: MealSlot; label: string }> = [
  { slot: "breakfast", label: "Завтрак" },
  { slot: "lunch", label: "Обед" },
  { slot: "dinner", label: "Ужин" },
  { slot: "snack", label: "Перекус" },
];

const EXTRA_SLOTS: ReadonlyArray<{ slot: MealSlot; label: string }> = [
  { slot: "pre_workout", label: "До тренировки" },
  { slot: "post_workout", label: "После тренировки" },
  { slot: "other", label: "Прочее" },
];

const NEAT_OPTIONS: ReadonlyArray<{ id: NeatLevel; label: string }> = [
  { id: "sedentary", label: "Сидячий (<5k шагов)" },
  { id: "light", label: "Лёгкий (5–7k)" },
  { id: "moderate", label: "Средний (7–10k)" },
  { id: "active", label: "Активный (10–13k)" },
  { id: "very_active", label: "Очень высокий (>13k)" },
];

function MealIcon({ slot }: { slot: MealSlot }) {
  if (slot === "breakfast") return <Sunrise size={15} aria-hidden="true" />;
  if (slot === "lunch") return <Sun size={15} aria-hidden="true" />;
  if (slot === "dinner") return <Moon size={15} aria-hidden="true" />;
  if (slot === "snack") return <Apple size={15} aria-hidden="true" />;
  return <Utensils size={14} aria-hidden="true" />;
}

function accuracyDots(sourceType: FoodEntry["sourceType"], clarified?: boolean): { dots: string; title: string } {
  if (sourceType === "verified_barcode" || sourceType === "weighed_db" || sourceType === "label_ocr") {
    return { dots: "●●●", title: "Высокая точность (весы / штрихкод / этикетка)" };
  }
  if (
    sourceType === "homemade_recipe" ||
    sourceType === "text_portion_est" ||
    sourceType === "photo_plate_clarified" ||
    clarified
  ) {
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

export interface NutritionScreenProps {
  accountId: string;
  today: string;
  onOpenProgressAnalytics: () => void;
  onOpenAiCoach?: () => void;
}

/**
 * Redesigned Website "Питание" Command Center (Zero right-sidebar clutter):
 *   1. Clean Editorial Header + Sleek Inline Telegram Bar (reminders switch, unlink/link, open bot)
 *   2. Today Duo: Auto-Detected Workout Card (1-tap cancel/restore) + Exact Daily Budget & P/F/C
 *   3. 4-Meal Bento Ledger (Завтрак · Обед · Ужин · Перекус) synced live from @TyagaFitBot
 *   4. 6-Strategy Studio & Body Assessment (Сушка / Лёгкая сушка / Рекомп / Поддержание / Сухая масса / Масса)
 *   5. Unified Body Weight & Smooth Huber-EWMA Trend (moved here from Progress, live D1 data)
 *   6. Deep Cross-Domain Analytics + Synced Supplements Status
 */
export function NutritionScreen({
  accountId,
  today,
  onOpenAiCoach,
}: NutritionScreenProps) {
  const [date, setDate] = useState(today);
  const [dashboard, setDashboard] = useState<MiniAppDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<LiveSyncStatus>("synced");
  const [displayMode, setDisplayMode] = useState<"remaining" | "consumed">(() => {
    try {
      return localStorage.getItem("tyaga_nut_display_mode") === "consumed" ? "consumed" : "remaining";
    } catch {
      return "remaining";
    }
  });

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [showMetrics, setShowMetrics] = useState(false);
  const [weightInput, setWeightInput] = useState("");

  // Unified Body Parameters (changes propagate everywhere: website + Telegram Mini App + main Tyaga)
  const [goalMode, setGoalMode] = useState<GoalMode>("maintenance");
  const [sex, setSex] = useState<"male" | "female">("male");
  const [ageYears, setAgeYears] = useState("28");
  const [heightCm, setHeightCm] = useState("178");
  const [weightKg, setWeightKg] = useState("80");
  const [neatLevel, setNeatLevel] = useState<NeatLevel>("moderate");
  const [sessionsPerWeek, setSessionsPerWeek] = useState("4");
  const [carbCycling, setCarbCycling] = useState(true);

  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  }, []);

  const hydrateProfileForm = useCallback((dash: MiniAppDashboard) => {
    if (!dash.profile) return;
    setGoalMode(dash.profile.goalMode ?? "maintenance");
    setSex(dash.profile.sex ?? "male");
    setAgeYears(String(dash.profile.ageYears ?? 28));
    setHeightCm(String(dash.profile.heightCm ?? 178));
    setWeightKg(String(dash.profile.weightKg ?? 80));
    setNeatLevel(dash.profile.neatLevel ?? "moderate");
    setSessionsPerWeek(String(dash.profile.weeklyTrainingSessions ?? 4));
    setCarbCycling(dash.profile.carbCyclingEnabled !== false);
  }, []);

  const loadDashboard = useCallback(
    async (targetDate = date) => {
      try {
        const res = await api<MiniAppDashboard>(
          `/api/v2/nutrition/dashboard?date=${encodeURIComponent(targetDate)}`,
          "GET",
        );
        setDashboard(res);
        hydrateProfileForm(res);
      } catch {
        // Keep existing state when offline
      } finally {
        setLoading(false);
      }
    },
    [date, hydrateProfileForm],
  );

  useEffect(() => {
    void loadDashboard(date);
  }, [date, loadDashboard]);

  // Real-time Live Sync from Telegram Bot / Mini App via UserSyncDO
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

  const handleDayTypeChange = async (nextType: DupDayType, reason = "user_manual_switch") => {
    setBusy(true);
    try {
      await NutritionApiV2.saveDayTypeOverride(date, nextType, reason);
      showToast(
        reason === "workout_cancelled"
          ? "Тренировка отменена — план пересчитан под день отдыха"
          : `Тип дня: ${DAY_TYPE_META[nextType].labelRu}`,
      );
      await loadDashboard(date);
    } catch {
      showToast("Не удалось обновить тип дня");
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreWorkout = async () => {
    setBusy(true);
    try {
      await NutritionApiV2.restoreDayTypeAuto(date);
      showToast("Возвращён автоматический план по тренировкам");
      await loadDashboard(date);
    } catch {
      showToast("Не удалось вернуть авто-режим");
    } finally {
      setBusy(false);
    }
  };

  const handleGoalSelect = async (nextGoal: GoalMode) => {
    setGoalMode(nextGoal);
    setBusy(true);
    try {
      const res = await NutritionApiV2.updateProfile({
        goalMode: nextGoal,
        autoCalculateTarget: true,
      });
      showToast(`Стратегия обновлена везде · база ${res.targetKcal} ккал`);
      await loadDashboard(date);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Не удалось обновить стратегию");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMetrics = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await NutritionApiV2.updateProfile({
        goalMode,
        sex,
        ageYears: Number(ageYears),
        heightCm: Number(heightCm),
        weightKg: Number(weightKg.replace(",", ".")),
        neatLevel,
        weeklyTrainingSessions: Number(sessionsPerWeek.replace(",", ".")),
        carbCyclingEnabled: carbCycling,
        autoCalculateTarget: true,
      });
      showToast(`Параметры синхронизированы везде · база ${res.targetKcal} ккал`);
      setShowMetrics(false);
      await loadDashboard(date);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Не удалось сохранить параметры");
    } finally {
      setBusy(false);
    }
  };

  const handleLogWeight = async (e: FormEvent) => {
    e.preventDefault();
    const kg = Number(weightInput.replace(",", "."));
    if (!Number.isFinite(kg) || kg < 30 || kg > 300) {
      showToast("Укажи вес от 30 до 300 кг");
      return;
    }
    setBusy(true);
    try {
      await api("/api/v2/nutrition/weight", "POST", { weightKg: kg, date });
      setWeightInput("");
      showToast(`Вес ${kg.toFixed(1)} кг записан и синхронизирован`);
      await loadDashboard(date);
    } catch {
      showToast("Не удалось записать вес");
    } finally {
      setBusy(false);
    }
  };

  const entriesBySlot = useMemo(() => {
    const map = new Map<MealSlot, FoodEntry[]>();
    for (const e of dashboard?.entries ?? []) {
      const list = map.get(e.mealSlot) ?? [];
      list.push(e);
      map.set(e.mealSlot, list);
    }
    return map;
  }, [dashboard?.entries]);

  const extraMealGroups = useMemo(
    () =>
      EXTRA_SLOTS.map((s) => ({ ...s, items: entriesBySlot.get(s.slot) ?? [] })).filter(
        (g) => g.items.length > 0,
      ),
    [entriesBySlot],
  );

  const syncLabel =
    syncStatus === "just_from_telegram"
      ? "Обновлено из Telegram · только что"
      : syncStatus === "offline"
        ? "Офлайн · последние данные"
        : syncStatus === "syncing"
          ? "Синхронизация…"
          : "Единый дневник · автозакрытие в 00:00";

  const dayType: DupDayType = dashboard?.trainingDayType ?? "push";
  const targetKcal = dashboard?.budget?.finalTargetKcal ?? dashboard?.macroTargets?.targetKcal ?? dashboard?.targetKcal ?? 2300;
  const weeklyBaseKcal = dashboard?.budget?.weeklyBaseKcal ?? dashboard?.targetKcal ?? targetKcal;
  const totals = dashboard?.dailyLog?.totals;
  const consumedKcal = totals?.kcal ?? 0;
  const proteinG = totals?.proteinG ?? 0;
  const fatG = totals?.fatG ?? 0;
  const carbsG = totals?.carbsG ?? 0;
  const fiberG = totals?.fiberG ?? 0;
  const sigmaKcalDay = dashboard?.dailyLog?.sigmaKcalDay ?? 0;
  const proteinTargetG = dashboard?.budget?.targetMacros.proteinG ?? dashboard?.macroTargets?.proteinG ?? 150;
  const fatTargetG = dashboard?.budget?.targetMacros.fatG ?? dashboard?.macroTargets?.fatG ?? 70;
  const carbsTargetG = dashboard?.budget?.targetMacros.carbsG ?? dashboard?.macroTargets?.carbsG ?? 250;
  const fiberTargetG =
    dashboard?.budget?.targetMacros.fiberG ??
    dashboard?.macroTargets?.fiberG ??
    Math.max(25, Math.round((targetKcal / 1000) * 14));

  return (
    <main className="nut-page nut-web-hub">
      {/* 1. Clean Editorial Header */}
      <header className="nut-page-head">
        <div className="nut-page-title-block">
          <h1 className="nut-serif-title">питание и вес</h1>
          <span className={`nut-sync-line${syncStatus === "just_from_telegram" ? " is-live" : ""}`}>
            <Clock size={12} aria-hidden="true" />
            {syncLabel}
          </span>
        </div>

        <div className="nut-page-head-controls">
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

          <button
            type="button"
            className={`nut-chip nut-params-toggle${showMetrics ? " is-active" : ""}`}
            onClick={() => setShowMetrics((v) => !v)}
            aria-expanded={showMetrics}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>
              {dashboard?.profile?.weightKg ?? weightKg} кг · {dashboard?.profile?.heightCm ?? heightCm} см
            </span>
          </button>
        </div>
      </header>

      {toast && <div className="nut-toast" role="status">{toast}</div>}

      {/* Expandable Unified Body Parameters Bar */}
      {showMetrics && (
        <section className="nut-goal-card nut-params-drawer" aria-label="Антропометрия и параметры">
          <div className="nut-goal-head">
            <div>
              <h2 className="nut-goal-title">Мои параметры</h2>
              <p className="nut-goal-sub">
                Изменения возраста, роста, веса и активности мгновенно применяются и на сайте, и в Telegram
              </p>
            </div>
          </div>
          <form className="nut-metrics-form" onSubmit={(e) => void handleSaveMetrics(e)}>
            <label className="nut-ma-field">
              <span>Пол</span>
              <select value={sex} onChange={(e) => setSex(e.target.value as "male" | "female")} className="nut-input">
                <option value="male">Мужской</option>
                <option value="female">Женский</option>
              </select>
            </label>
            <label className="nut-ma-field">
              <span>Возраст</span>
              <input type="number" min={14} max={100} value={ageYears} onChange={(e) => setAgeYears(e.target.value)} className="nut-input" />
            </label>
            <label className="nut-ma-field">
              <span>Рост, см</span>
              <input type="number" min={120} max={240} value={heightCm} onChange={(e) => setHeightCm(e.target.value)} className="nut-input" />
            </label>
            <label className="nut-ma-field">
              <span>Вес, кг</span>
              <input type="text" inputMode="decimal" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="nut-input" />
            </label>
            <label className="nut-ma-field">
              <span>Тренировок/нед</span>
              <input type="text" inputMode="decimal" value={sessionsPerWeek} onChange={(e) => setSessionsPerWeek(e.target.value)} className="nut-input" />
            </label>
            <label className="nut-ma-field">
              <span>Активность (NEAT)</span>
              <select value={neatLevel} onChange={(e) => setNeatLevel(e.target.value as NeatLevel)} className="nut-input">
                {NEAT_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </label>
            <label className="nut-check-inline nut-metrics-full">
              <input type="checkbox" checked={carbCycling} onChange={(e) => setCarbCycling(e.target.checked)} />
              <span>Углеводное чередование под дни тренировок</span>
            </label>
            <button type="submit" disabled={busy} className="button primary nut-metrics-full">
              <Check size={15} aria-hidden="true" />
              {busy ? "Сохраняю…" : "Сохранить везде"}
            </button>
          </form>
        </section>
      )}

      {/* 2. Sleek Inline Telegram Bar (Replaces bulky right sidebar) */}
      <TelegramNutritionCard accountId={accountId} compactBar />

      {/* 3. Today Training + Calorie Budget Duo */}
      <section className="nut-web-duo" aria-label="План на день">
        <EditorialBudgetBar
          consumedKcal={consumedKcal}
          targetKcal={targetKcal}
          weeklyBaseKcal={weeklyBaseKcal}
          sigmaKcalDay={sigmaKcalDay}
          dayType={dayType}
          proteinG={proteinG}
          proteinTargetG={proteinTargetG}
          fatG={fatG}
          fatTargetG={fatTargetG}
          carbsG={carbsG}
          carbsTargetG={carbsTargetG}
          fiberG={fiberG}
          fiberTargetG={fiberTargetG}
          redsFloorActive={dashboard?.budget?.redsFloorActive}
          redsNoticeRu={dashboard?.budget?.redsNoticeRu}
          explanationRu={dashboard?.budget?.explanationRu}
          displayMode={displayMode}
          onToggleDisplayMode={toggleDisplayMode}
          onChangeDayType={(dt) => void handleDayTypeChange(dt)}
        />

        {dashboard?.todayWorkout && (
          <WorkoutDayCard
            workout={dashboard.todayWorkout}
            busy={busy}
            onCancelWorkout={() => void handleDayTypeChange("rest", "workout_cancelled")}
            onRestoreWorkout={() => void handleRestoreWorkout()}
            onPickTrainingDay={(dt) => void handleDayTypeChange(dt, "user_manual_switch")}
          />
        )}
      </section>

      {/* 4. Today's Meals Bento (Завтрак · Обед · Ужин · Перекус) */}
      <section className="nut-web-meals-section" aria-label="Записи за день">
        <div className="nut-web-section-head">
          <div>
            <h2>Записи за {formatDateHeading(date, today).toLowerCase()}</h2>
            <p>Живой журнал из @TyagaFitBot · день закрывается автоматически в 00:00</p>
          </div>
          <a href="https://t.me/TyagaFitBot" target="_blank" rel="noreferrer" className="nut-today-link">
            Добавить в боте <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>

        {loading && !dashboard ? (
          <p className="nut-ma-muted">
            <RefreshCw size={14} className="nut-spin" /> Загружаю записи…
          </p>
        ) : (
          <>
            <div className="nut-web-meals-grid">
              {CORE_SLOTS.map(({ slot, label }) => {
                const items = entriesBySlot.get(slot) ?? [];
                const slotKcal = Math.round(items.reduce((s, e) => s + e.macros.kcal, 0));
                const slotP = Math.round(items.reduce((s, e) => s + e.macros.proteinG, 0));
                return (
                  <article key={slot} className={`nut-web-meal-card${items.length > 0 ? " has-items" : ""}`}>
                    <header className="nut-web-meal-head">
                      <div className="nut-web-meal-title">
                        <span className={`nut-meal-icon is-${slot}`}>
                          <MealIcon slot={slot} />
                        </span>
                        <h3>{label}</h3>
                      </div>
                      <span className="nut-web-meal-total">
                        {items.length > 0 ? `${slotKcal} ккал · Б ${slotP}г` : "Пока пусто"}
                      </span>
                    </header>

                    {items.length > 0 ? (
                      <div className="nut-web-meal-list">
                        {items.map((entry) => {
                          const acc = accuracyDots(entry.sourceType, entry.clarificationApplied);
                          const isPhoto = entry.sourceType === "photo_plate" || entry.sourceType === "llm_fallback_est";
                          return (
                            <div key={entry.id} className="nut-feed-row nut-feed-row-static">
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
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="nut-web-meal-empty">Добавь через фото, текст или ИИ-чат в Telegram</p>
                    )}
                  </article>
                );
              })}
            </div>

            {extraMealGroups.length > 0 && (
              <div className="nut-web-extra-meals">
                {extraMealGroups.map(({ slot, label, items }) => (
                  <article key={slot} className="nut-web-meal-card has-items">
                    <header className="nut-web-meal-head">
                      <h3>{label}</h3>
                      <span className="nut-web-meal-total">
                        {Math.round(items.reduce((s, e) => s + e.macros.kcal, 0))} ккал
                      </span>
                    </header>
                    {items.map((entry) => (
                      <div key={entry.id} className="nut-feed-row nut-feed-row-static">
                        <div className="nut-feed-row-left">
                          <span className="nut-feed-name">{entry.displayName}</span>
                          <span className="nut-feed-meta">
                            {Math.round(entry.grams)} г · Б {Math.round(entry.macros.proteinG)} Ж{" "}
                            {Math.round(entry.macros.fatG)} У {Math.round(entry.macros.carbsG)}
                          </span>
                        </div>
                        <strong className="nut-feed-kcal">{Math.round(entry.macros.kcal)}</strong>
                      </div>
                    ))}
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* 5. Unified Body Weight & Smooth Trend (Moved cleanly from old Progress tab) */}
      {dashboard && (
        <section className="nut-web-weight-card" aria-label="Вес тела и тренд">
          <div className="nut-web-weight-head">
            <div>
              <h2>Вес тела и сглаженный тренд</h2>
              <p>Единая база замеров «Тяги» и Telegram · без водных скачков</p>
            </div>
            <form onSubmit={(e) => void handleLogWeight(e)} className="nut-web-weight-form">
              <input
                type="text"
                inputMode="decimal"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder={`${dashboard.profile.weightKg} кг`}
                className="nut-input nut-web-weight-input"
                aria-label="Записать вес тела в кг"
              />
              <button type="submit" disabled={busy || !weightInput.trim()} className="button primary nut-btn-sm">
                <Scale size={14} aria-hidden="true" />
                Записать
              </button>
            </form>
          </div>

          <div className="nut-web-weight-kpis">
            <div className="nut-ma-kpi">
              <span>Тренд веса</span>
              <strong>{dashboard.tdee.metabolicTrendWeightKg.toFixed(1)} кг</strong>
            </div>
            <div className="nut-ma-kpi">
              <span>Темп</span>
              <strong>
                {dashboard.tdee.ratePctPerWeek >= 0 ? "+" : ""}
                {dashboard.tdee.ratePctPerWeek.toFixed(2)}%/нед
              </strong>
            </div>
            <div className="nut-ma-kpi">
              <span>Расчётный расход</span>
              <strong>{dashboard.tdee.adaptiveTdeeKcal} ккал</strong>
            </div>
          </div>

          <WeightTrendChart series={dashboard.tdee.trendSeries} />
        </section>
      )}

      {/* 6. 6-Strategy Nutrition Studio + Athlete Body Assessment */}
      {dashboard?.bodyAssessment && (
        <BodyAssessmentCard
          assessment={dashboard.bodyAssessment}
          activeGoal={goalMode}
          busy={busy}
          onSelectGoal={(g) => void handleGoalSelect(g)}
        />
      )}

      {/* 7. Deep Cross-Domain Analytics */}
      <NutritionAnalyticsPanel onOpenAiCoach={onOpenAiCoach} />

      {/* 8. Compact Synced Supplements & Creatine Strip */}
      {dashboard?.supplementsSummary && (
        <section className="nut-web-sup-strip" aria-label="Статус добавок">
          <div className="nut-web-sup-left">
            <span className="nut-tg-bar-icon is-linked" aria-hidden="true">
              <Pill size={15} />
            </span>
            <div>
              <strong>
                Добавки и креатин ·{" "}
                {dashboard.supplementsSummary.total > 0
                  ? `${dashboard.supplementsSummary.taken} из ${dashboard.supplementsSummary.total} сегодня`
                  : "управляются в Telegram"}
              </strong>
              <p>
                {dashboard.creatineWindow?.active
                  ? "Маска водной задержки креатина активна и учитывается при расчёте тренда веса."
                  : "Отмечай добавки в Telegram-трекере или прямо в ИИ-чате — данные автоматически учитываются в графике веса."}
              </p>
            </div>
          </div>
          <a href="https://t.me/TyagaFitBot" target="_blank" rel="noreferrer" className="button secondary nut-btn-sm">
            Открыть в Telegram
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </section>
      )}
    </main>
  );
}
