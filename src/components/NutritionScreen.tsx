import "../styles/progress/nutrition-v5.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowRight,
  Barcode,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Utensils,
} from "lucide-react";
import type { DupDayType, GoalMode, NeatLevel } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import { DAY_TYPE_META, detectScheduleMismatch } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import type { FoodEntry, MealSlot } from "@tyaga-app/core/domain/NutritionVerifier";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import { api } from "../services/ApiClient";
import { LiveSyncClient, type LiveSyncStatus } from "../services/LiveSyncClient";
import { NutritionApiV2 } from "../services/NutritionApiV2";
import type { MiniAppDashboard } from "../services/MiniAppClient";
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

const GOAL_CARDS: ReadonlyArray<{ id: GoalMode; label: string; hint: string }> = [
  { id: "cut", label: "Сушка", hint: "−15% · высокий белок" },
  { id: "mini_cut", label: "Мини-сушка", hint: "−20% · до 6 недель" },
  { id: "maintenance", label: "Поддержание", hint: "Ровный баланс" },
  { id: "recomp", label: "Рекомпозиция", hint: "Сила + состав тела" },
  { id: "lean_bulk", label: "Набор массы", hint: "+10% · чистый набор" },
];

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
  initialOpenPhoto?: boolean;
  onConsumeInitialPhoto?: () => void;
  onOpenProgressAnalytics: () => void;
}

/**
 * Dedicated Flagship "Питание" main tab (Spec §1.1 — 5-zone desktop/mobile layout):
 *   1. Editorial serif header + mono date stepper + live sync status
 *   2. Linear Overrun Runway budget bar + P/F/C/Fiber micro-bars + interactive day-type switcher
 *   3. 1-tap Photo CTA + multimodal quick-log dock (Text/Search, Photo, Barcode, Repeat yesterday)
 *   4. Goal & Body Profile configurator synced with main Tyaga (cut/mini-cut/maintenance/recomp/lean_bulk)
 *   5. Meal feed with 3-dot accuracy marker, Telegram 3-way link card & jump to Progress analytics
 */
export function NutritionScreen({
  accountId,
  today,
  initialOpenPhoto,
  onConsumeInitialPhoto,
  onOpenProgressAnalytics,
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

  const [quickText, setQuickText] = useState("");
  const [quickSlot, setQuickSlot] = useState<MealSlot>("lunch");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoInitialFile, setPhotoInitialFile] = useState<File | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [dayOverridden, setDayOverridden] = useState(false);

  // Goal & body metrics editor (synced from main Tyaga profile & weigh-ins)
  const [showMetrics, setShowMetrics] = useState(false);
  const [goalMode, setGoalMode] = useState<GoalMode>("maintenance");
  const [sex, setSex] = useState<"male" | "female">("male");
  const [ageYears, setAgeYears] = useState("28");
  const [heightCm, setHeightCm] = useState("178");
  const [weightKg, setWeightKg] = useState("80");
  const [neatLevel, setNeatLevel] = useState<NeatLevel>("moderate");
  const [sessionsPerWeek, setSessionsPerWeek] = useState("4");
  const [carbCycling, setCarbCycling] = useState(true);
  const [savingGoal, setSavingGoal] = useState(false);

  const directPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3000);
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
        setDayOverridden(Boolean(res.dayTypeOverridden));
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
    if (initialOpenPhoto) {
      setPhotoInitialFile(null);
      setPhotoOpen(true);
      onConsumeInitialPhoto?.();
    }
  }, [initialOpenPhoto, onConsumeInitialPhoto]);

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

  const handleDirectPhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoInitialFile(file);
    setPhotoOpen(true);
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
      await api(`/api/v2/nutrition/entries/${encodeURIComponent(entryId)}`, "PATCH", { action: "toggle_state" });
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

  const handleGoalSelect = async (nextGoal: GoalMode) => {
    setGoalMode(nextGoal);
    setSavingGoal(true);
    try {
      const res = await NutritionApiV2.updateProfile({
        goalMode: nextGoal,
        autoCalculateTarget: true,
      });
      const label = GOAL_CARDS.find((g) => g.id === nextGoal)?.label ?? nextGoal;
      showToast(`Цель «${label}» · база ${res.targetKcal} ккал`);
      await loadDashboard(date);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Не удалось обновить цель");
    } finally {
      setSavingGoal(false);
    }
  };

  const handleSaveMetrics = async (e: FormEvent) => {
    e.preventDefault();
    setSavingGoal(true);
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
      showToast(`Параметры сохранены · цель ${res.targetKcal} ккал`);
      setShowMetrics(false);
      await loadDashboard(date);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Не удалось сохранить параметры");
    } finally {
      setSavingGoal(false);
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
          : dashboard?.account?.telegramUsername
            ? `Telegram @${dashboard.account.telegramUsername} подключён`
            : "Синхронизировано · Тяга";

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
      <input
        ref={directPhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={handleDirectPhotoChange}
      />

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

          {/* Goal & Body Metrics Configurator (synced with main Tyaga) */}
          <section className="nut-goal-card" aria-label="Цель и параметры питания">
            <div className="nut-goal-head">
              <div>
                <h2 className="nut-goal-title">Цель и расчёт КБЖУ</h2>
                <p className="nut-goal-sub">
                  {dashboard?.profileSync?.weightFromMainTyaga
                    ? `Вес ${dashboard.profile.weightKg} кг подтянут из журнала «Тяги»`
                    : `Параметры: ${dashboard?.profile?.weightKg ?? weightKg} кг · ${dashboard?.profile?.heightCm ?? heightCm} см · ${dashboard?.profile?.ageYears ?? ageYears} лет`}
                </p>
              </div>
              <button
                type="button"
                className="nut-chip"
                onClick={() => setShowMetrics((v) => !v)}
                aria-expanded={showMetrics}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                {showMetrics ? "Скрыть параметры" : "Рост, вес, активность"}
              </button>
            </div>

            <div className="nut-goal-pills" role="group" aria-label="Выбор цели">
              {GOAL_CARDS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  disabled={savingGoal}
                  aria-pressed={goalMode === g.id}
                  className={`nut-goal-pill${goalMode === g.id ? " is-active" : ""}`}
                  onClick={() => void handleGoalSelect(g.id)}
                >
                  <strong>{g.label}</strong>
                  <span>{g.hint}</span>
                </button>
              ))}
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
                  <span>Углеводное чередование под дни тренировок (+12% ноги / −18% отдых)</span>
                </label>
                <button type="submit" disabled={savingGoal} className="button primary nut-metrics-full">
                  <Check size={15} aria-hidden="true" />
                  {savingGoal ? "Пересчитываю…" : "Сохранить и пересчитать КБЖУ"}
                </button>
              </form>
            )}
          </section>

          <section className="nut-feed-card" aria-label="Лента приёмов пищи">
            {loading && !dashboard ? (
              <p className="nut-ma-muted">
                <RefreshCw size={14} className="nut-spin" /> Загружаю дневник…
              </p>
            ) : grouped.length === 0 ? (
              <div className="nut-feed-empty">
                <Utensils size={22} aria-hidden="true" />
                <p>За этот день пока нет записей. Нажми «Сфоткать еду», впиши блюдо текстом или отправь его в Telegram-бот.</p>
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
            <button
              type="button"
              className="button primary nut-photo-hero-cta"
              onClick={() => directPhotoInputRef.current?.click()}
            >
              <Camera size={18} aria-hidden="true" />
              Сфоткать еду · разбор КБЖУ
            </button>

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
              <button type="submit" disabled={busy || !quickText.trim()} className="nut-btn-primary nut-btn-sm">
                Записать
              </button>
            </form>
            <div className="nut-dock-actions">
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
          initialFile={photoInitialFile}
          onClose={() => {
            setPhotoOpen(false);
            setPhotoInitialFile(null);
          }}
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
