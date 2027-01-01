import "../styles/progress/nutrition-v5.css";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pill,
  RefreshCw,
  SlidersHorizontal,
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
import { NutritionAnalyticsPanel } from "./NutritionAnalyticsPanel";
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

const NEAT_OPTIONS: ReadonlyArray<{ id: NeatLevel; label: string }> = [
  { id: "sedentary", label: "Сидячий (<5k шагов)" },
  { id: "light", label: "Лёгкий (5–7k)" },
  { id: "moderate", label: "Средний (7–10k)" },
  { id: "active", label: "Активный (10–13k)" },
  { id: "very_active", label: "Очень высокий (>13k)" },
];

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
 * Flagship Website "Питание" Deep Analytics & Strategy Command Center:
 *   - Food photo/text/barcode logging lives EXCLUSIVELY in Telegram Bot & Mini App (@TyagaFitBot)
 *   - Website focuses on deep analytics, training-aware daily plan (with 1-tap cancel/restore workout),
 *     BMI + FFMI + Strength assessment, unified 5-goal configurator, and full 5-block cross-domain analytics.
 */
export function NutritionScreen({
  accountId,
  today,
  onOpenProgressAnalytics,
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

  // Unified Body Parameters (changes sync everywhere: website + Telegram Mini App + main Tyaga)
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
          ? "Тренировка отменена — бюджет пересчитан под день отдыха"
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
      showToast(`Цель обновлена везде · база ${res.targetKcal} ккал`);
      await loadDashboard(date);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Не удалось обновить цель");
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
      ? "Обновлено из Telegram · только что"
      : syncStatus === "offline"
        ? "Офлайн · последние данные"
        : syncStatus === "syncing"
          ? "Синхронизация…"
          : dashboard?.account?.telegramUsername
            ? `Telegram @${dashboard.account.telegramUsername} синхронизирован`
            : "Аналитика питания · Тяга";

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
    <main className="nut-page">
      <header className="nut-page-head">
        <div className="nut-page-title-block">
          <h1 className="nut-serif-title">питание и аналитика</h1>
          <span className={`nut-sync-line${syncStatus === "just_from_telegram" ? " is-live" : ""}`}>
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

          <a
            href="https://t.me/TyagaFitBot"
            target="_blank"
            rel="noreferrer"
            className="button primary nut-btn-sm nut-web-tg-btn"
          >
            Записать еду в Telegram
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
      </header>

      {toast && <div className="nut-toast" role="status">{toast}</div>}

      <div className="nut-page-grid">
        <div className="nut-page-main">
          {/* 1. Automatic Training-Aware Nutrition Plan + 1-Tap Cancel/Restore */}
          {dashboard?.todayWorkout && (
            <WorkoutDayCard
              workout={dashboard.todayWorkout}
              busy={busy}
              onCancelWorkout={() => void handleDayTypeChange("rest", "workout_cancelled")}
              onRestoreWorkout={() => void handleRestoreWorkout()}
              onPickTrainingDay={(dt) => void handleDayTypeChange(dt, "user_manual_switch")}
            />
          )}

          {/* 2. Daily Budget Runway & P/F/C/Fiber */}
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

          {/* 3. Smart BMI / FFMI / Strength Assessment & 5-Goal Studio */}
          {dashboard?.bodyAssessment && (
            <BodyAssessmentCard
              assessment={dashboard.bodyAssessment}
              activeGoal={goalMode}
              busy={busy}
              onSelectGoal={(g) => void handleGoalSelect(g)}
            />
          )}

          {/* 4. Deep Cross-Domain Analytics (14 / 30 / 90 / 180d) */}
          <NutritionAnalyticsPanel onOpenAiCoach={onOpenAiCoach} />
        </div>

        <aside className="nut-page-side">
          {/* Unified Body Metrics Card (single source of truth across Site & Telegram) */}
          <section className="nut-goal-card" aria-label="Антропометрия и параметры">
            <div className="nut-goal-head">
              <div>
                <h2 className="nut-goal-title">Мои параметры</h2>
                <p className="nut-goal-sub">
                  {dashboard?.profile?.weightKg ?? weightKg} кг · {dashboard?.profile?.heightCm ?? heightCm} см ·{" "}
                  {dashboard?.profile?.ageYears ?? ageYears} лет · меняются везде сразу
                </p>
              </div>
              <button
                type="button"
                className="nut-chip"
                onClick={() => setShowMetrics((v) => !v)}
                aria-expanded={showMetrics}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                {showMetrics ? "Свернуть" : "Изменить"}
              </button>
            </div>

            {showMetrics && (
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
            )}
          </section>

          {/* Read-only Live Meal Ledger (logging happens exclusively in Telegram Bot / Mini App) */}
          <section className="nut-feed-card" aria-label="Журнал дня из Telegram">
            <div className="nut-card-head">
              <div className="nut-diary-title">
                <Utensils size={16} aria-hidden="true" />
                <span>Записи за {formatDateHeading(date, today).toLowerCase()}</span>
              </div>
              <a href="https://t.me/TyagaFitBot" target="_blank" rel="noreferrer" className="nut-today-link">
                Добавить в боте <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>

            {loading && !dashboard ? (
              <p className="nut-ma-muted">
                <RefreshCw size={14} className="nut-spin" /> Загружаю записи…
              </p>
            ) : grouped.length === 0 ? (
              <div className="nut-feed-empty">
                <Utensils size={20} aria-hidden="true" />
                <p>За этот день записей пока нет. Сфотографируй еду, отправь голосовое или напиши в @TyagaFitBot — они сразу появятся здесь.</p>
              </div>
            ) : (
              grouped.map((group) => (
                <div key={group.slot} className="nut-feed-group">
                  <div className="nut-feed-group-head">
                    <h4>{SLOT_LABELS[group.slot]}</h4>
                    <span>{Math.round(group.items.reduce((s, e) => s + e.macros.kcal, 0))} ккал</span>
                  </div>
                  {group.items.map((entry) => {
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
              ))
            )}
          </section>

          {/* Synced Supplements Status (full management moved into Telegram Calorie Tracker) */}
          {dashboard?.supplementsSummary && (
            <article className="nut-card nut-tg-card">
              <div className="nut-card-head">
                <div className="nut-tg-title">
                  <Pill size={16} aria-hidden="true" />
                  <span>Добавки и креатин</span>
                </div>
                <span className="nut-status-pill">
                  {dashboard.supplementsSummary.total > 0
                    ? `${dashboard.supplementsSummary.taken} / ${dashboard.supplementsSummary.total}`
                    : "В трекере TG"}
                </span>
              </div>
              <p className="nut-tg-copy">
                {dashboard.creatineWindow?.active
                  ? "Маска креатина активна и учитывается фильтром веса. Управлять стеком и отметками можно в Telegram-трекере."
                  : "Стек добавок, креатин и ежедневные отметки перенесены в Telegram-трекер питания и автоматически синхронизируются с расчётом веса."}
              </p>
              <a href="https://t.me/TyagaFitBot" target="_blank" rel="noreferrer" className="nut-btn-secondary nut-btn-sm">
                Открыть добавки в Telegram
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </article>
          )}

          <TelegramNutritionCard accountId={accountId} />

          <button type="button" className="nut-analytics-link-card" onClick={onOpenProgressAnalytics}>
            <div>
              <strong>Динамика веса и тренировок</strong>
              <span>Открыть раздел «Прогресс»</span>
            </div>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </aside>
      </div>
    </main>
  );
}
