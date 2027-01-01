import "../styles/progress/nutrition-v5.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Droplets,
  Moon,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Trash2,
  User,
  Utensils,
  X,
  AlertTriangle,
} from "lucide-react";
import {
  buildEntryMacrosAndUncertainty,
  validateGs1Barcode,
  type CatalogFoodMatch,
  type FoodEntry,
  type MealSlot,
} from "@tyaga-app/core/domain/NutritionVerifier";
import type { DupDayType, GoalMode, NeatLevel } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import {
  compressImageToBase64,
  configureTelegramNativeChrome,
  getTelegramWebApp,
  MiniAppClient,
  syncTelegramColorScheme,
  triggerHaptic,
  type MiniAppDashboard,
} from "../services/MiniAppClient";
import { NutritionApiV2 } from "../services/NutritionApiV2";
import { EditorialBudgetBar } from "./nutrition/EditorialBudgetBar";
import { PhotoAnalysisSheet } from "./nutrition/PhotoAnalysisSheet";

type MiniTab = "diary" | "search" | "stats" | "profile";

const DAY_TYPE_LABEL: Readonly<Record<DupDayType, string>> = {
  legs: "Ноги +12%",
  pull: "Тяга +6%",
  push: "Жим",
  rest: "Отдых −18%",
  deload: "Разгрузка",
};

const SLOT_LABELS: Readonly<Record<MealSlot, string>> = {
  breakfast: "Завтрак",
  lunch: "Обед",
  dinner: "Ужин",
  snack: "Перекус",
  pre_workout: "До тренировки",
  post_workout: "После тренировки",
  other: "Прочее",
};

const GOAL_OPTIONS: Array<{ id: GoalMode; label: string }> = [
  { id: "lean_bulk", label: "Сухой набор" },
  { id: "recomp", label: "Рекомп" },
  { id: "maintenance", label: "Поддержание" },
  { id: "mini_cut", label: "Мини-сушка" },
  { id: "cut", label: "Сушка" },
];

const NEAT_OPTIONS: Array<{ id: NeatLevel; label: string }> = [
  { id: "sedentary", label: "Сидячий" },
  { id: "light", label: "Лёгкий" },
  { id: "moderate", label: "Средний" },
  { id: "active", label: "Активный" },
  { id: "very_active", label: "Очень высокий" },
];

const WEIGHT_PRESETS = [100, 150, 200, 250, 300];
const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "dinner", "pre_workout", "post_workout", "snack", "other"];

function formatDateRu(iso: string, todayIso?: string): string {
  if (todayIso && iso === todayIso) return "Сегодня";
  if (todayIso && iso === addCalendarDays(todayIso, -1)) return "Вчера";
  if (todayIso && iso === addCalendarDays(todayIso, 1)) return "Завтра";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function CalorieRing({ current, target }: { current: number; target: number }) {
  const size = 112;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = target > 0 ? Math.max(0, Math.min(1.15, current / target)) : 0;
  const dashOffset = circumference * (1 - Math.min(1, ratio));
  const over = target > 0 && current > target * 1.03;

  return (
    <div className="nut-ma-ring-wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="nut-ma-ring" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--line)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={over ? "var(--warn, #d97706)" : "var(--accent)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="nut-ma-ring-center">
        <strong>{Math.round(current)}</strong>
        <span>из {Math.round(target)}</span>
      </div>
    </div>
  );
}

function WeightSparkline({
  series,
}: {
  series: Array<{ date: string; rawKg: number; metabolicTrendKg: number }>;
}) {
  if (series.length < 2) {
    return <p className="nut-ma-muted">Нужно минимум 2 взвешивания для графика тренда Huber-EWMA.</p>;
  }
  const w = 300;
  const h = 92;
  const pad = 10;
  const vals = series.flatMap((p) => [p.rawKg, p.metabolicTrendKg]);
  const minV = Math.min(...vals) - 0.3;
  const maxV = Math.max(...vals) + 0.3;
  const span = Math.max(0.5, maxV - minV);
  const xFor = (i: number) => pad + (i / (series.length - 1)) * (w - pad * 2);
  const yFor = (v: number) => h - pad - ((v - minV) / span) * (h - pad * 2);

  const trendPath = series
    .map((p, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(p.metabolicTrendKg).toFixed(1)}`)
    .join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="nut-ma-spark" role="img" aria-label="Тренд веса">
      {series.map((p, i) => (
        <circle key={p.date} cx={xFor(i)} cy={yFor(p.rawKg)} r={2.4} fill="var(--ink-soft)" opacity={0.5} />
      ))}
      <path d={trendPath} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TelegramMiniAppView({ onClose }: { onClose?: () => void }) {
  const client = useMemo(() => new MiniAppClient(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [tab, setTab] = useState<MiniTab>("diary");
  const [authState, setAuthState] = useState<"loading" | "ready" | "no_init_data" | "auth_failed">("loading");
  const [dashboard, setDashboard] = useState<MiniAppDashboard | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [loadingDash, setLoadingDash] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Diary quick log
  const [quickText, setQuickText] = useState("");
  const [quickSlot, setQuickSlot] = useState<MealSlot>("lunch");
  const [busyAction, setBusyAction] = useState(false);
  const [activeEditEntryId, setActiveEditEntryId] = useState<string | null>(null);
  const [customGrams, setCustomGrams] = useState("");
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [displayMode, setDisplayMode] = useState<"remaining" | "consumed">("remaining");

  // Search & Barcode tab
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<CatalogFoodMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [scanActive, setScanActive] = useState(false);
  const [eanInput, setEanInput] = useState("");
  const [eanMatch, setEanMatch] = useState<CatalogFoodMatch | null>(null);
  const [addGramsMap, setAddGramsMap] = useState<Record<string, string>>({});

  // Stats tab
  const [weightInput, setWeightInput] = useState("");

  // Profile tab
  const [profGoal, setProfGoal] = useState<GoalMode>("maintenance");
  const [profSex, setProfSex] = useState<"male" | "female">("male");
  const [profAge, setProfAge] = useState("28");
  const [profHeight, setProfHeight] = useState("178");
  const [profWeight, setProfWeight] = useState("80");
  const [profSessions, setProfSessions] = useState("4");
  const [profNeat, setProfNeat] = useState<NeatLevel>("moderate");
  const [profTargetKcal, setProfTargetKcal] = useState("");

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const loadDashboard = useCallback(
    async (date?: string) => {
      setLoadingDash(true);
      try {
        const dash = await client.getDashboard(date);
        setDashboard(dash);
        setSelectedDate(dash.date);
        setProfGoal(dash.profile.goalMode);
        setProfSex(dash.profile.sex);
        setProfAge(String(dash.profile.ageYears));
        setProfHeight(String(dash.profile.heightCm));
        setProfWeight(String(dash.profile.weightKg));
        setProfSessions(String(dash.profile.weeklyTrainingSessions));
        setProfNeat(dash.profile.neatLevel);
        setProfTargetKcal(String(dash.profile.currentTargetKcal));
      } catch (err) {
        flash(err instanceof Error ? err.message : "Не удалось загрузить дневник");
      } finally {
        setLoadingDash(false);
      }
    },
    [client, flash],
  );

  useEffect(() => {
    const wa = getTelegramWebApp();
    configureTelegramNativeChrome(wa);
    syncTelegramColorScheme();

    const onThemeChange = () => {
      syncTelegramColorScheme();
      configureTelegramNativeChrome(wa);
    };
    wa?.onEvent?.("themeChanged", onThemeChange);

    let cancelled = false;
    void (async () => {
      const auth = await client.authenticate();
      if (cancelled) return;
      if (!auth.ok) {
        setAuthState(auth.reason ?? "auth_failed");
        return;
      }
      setAuthState("ready");
      await loadDashboard();
    })();

    return () => {
      cancelled = true;
      wa?.offEvent?.("themeChanged", onThemeChange);
    };
  }, [client, loadDashboard]);

  const handleDateShift = (delta: number) => {
    const base = selectedDate ?? dashboard?.today;
    if (!base) return;
    const next = addCalendarDays(base, delta);
    triggerHaptic("light");
    void loadDashboard(next);
  };

  const handleQuickSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    const raw = quickText.trim();
    if (!raw || !selectedDate) return;
    setBusyAction(true);
    try {
      const res = await client.quickLog(raw, selectedDate, quickSlot);
      setQuickText("");
      triggerHaptic("success");
      flash(
        res.usedAi
          ? `Распознано и добавлено: ${res.entries.length}`
          : `Добавлено позиций: ${res.entries.length}`,
      );
      await loadDashboard(selectedDate);
    } catch (err) {
      triggerHaptic("error");
      flash(err instanceof Error ? err.message : "Ошибка добавления");
    } finally {
      setBusyAction(false);
    }
  };

  const handlePhotoSelect = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file || !selectedDate) return;
    setBusyAction(true);
    flash("Анализирую фото…");
    try {
      const { base64, mimeType } = await compressImageToBase64(file);
      const res = await client.photoLog(base64, mimeType, selectedDate, quickSlot, quickText.trim() || undefined);
      setQuickText("");
      triggerHaptic(res.entries.length > 0 ? "success" : "light");
      flash(res.message);
      await loadDashboard(selectedDate);
    } catch (err) {
      triggerHaptic("error");
      flash(err instanceof Error ? err.message : "Не удалось разобрать фото");
    } finally {
      setBusyAction(false);
    }
  };

  const handleScaleEntry = async (entryId: string, grams: number) => {
    if (!selectedDate || !Number.isFinite(grams) || grams <= 0) return;
    setBusyAction(true);
    try {
      await client.scaleEntry(entryId, grams);
      setActiveEditEntryId(null);
      setCustomGrams("");
      triggerHaptic("light");
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка обновления веса");
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleState = async (entryId: string) => {
    if (!selectedDate) return;
    setBusyAction(true);
    try {
      await client.toggleEntryState(entryId);
      triggerHaptic("light");
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка пересчёта");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!selectedDate) return;
    setBusyAction(true);
    try {
      await client.deleteEntry(entryId);
      triggerHaptic("light");
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка удаления");
    } finally {
      setBusyAction(false);
    }
  };

  const handleRepeatYesterday = async () => {
    if (!selectedDate) return;
    setBusyAction(true);
    try {
      const res = await client.repeatYesterday(selectedDate);
      triggerHaptic("success");
      flash(`Повторено записей: ${res.entries.length}`);
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "За вчера нет записей");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDayStatus = async (status: "closed_explicit" | "incomplete_explicit") => {
    if (!selectedDate) return;
    setBusyAction(true);
    try {
      await client.setDayStatus(selectedDate, status);
      triggerHaptic("success");
      flash(status === "closed_explicit" ? "День закрыт для TDEE" : "День отмечен неполным");
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка статуса дня");
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddMatch = async (match: CatalogFoodMatch, rawGrams?: string) => {
    if (!selectedDate) return;
    const grams = Number((rawGrams ?? addGramsMap[match.refId] ?? String(Math.round(match.defaultPackageGrams ?? 100))).replace(",", "."));
    if (!Number.isFinite(grams) || grams <= 0 || grams > 3000) {
      flash("Укажи массу от 1 до 3000 г");
      return;
    }
    setBusyAction(true);
    try {
      const calc = buildEntryMacrosAndUncertainty(match.macrosPer100g, grams, "weighed_db");
      const entry: FoodEntry = {
        id: crypto.randomUUID(),
        userId: client.getAccountId() ?? "",
        logDate: selectedDate,
        mealSlot: quickSlot,
        localTimeHhmm: null,
        tzOffsetMin: -new Date().getTimezoneOffset(),
        foodRefType:
          match.sourceLayer === "L3_off_cache"
            ? "off_cache"
            : match.sourceLayer === "L1_user"
              ? "user_food"
              : match.sourceLayer === "L1_recipe"
                ? "user_recipe"
                : "catalog",
        foodRefId: match.refId,
        displayName: match.canonicalName,
        grams,
        weightState: match.defaultState,
        yieldFactorApplied: match.yieldFactorDefault ?? 1,
        macros: calc.macros,
        sourceType: match.sourceLayer === "L3_off_cache" ? "verified_barcode" : "weighed_db",
        confidence: calc.confidence,
        sigmaKcal: calc.sigmaKcal,
        rhoIntra: calc.rhoIntra,
        inputChannel: "mini_app",
        entryKind: "item",
        telegramChatId: null,
        telegramMessageId: null,
        botCardMessageId: null,
        revision: 1,
        updatedAtMs: Date.now(),
        deletedAtMs: null,
      };
      await client.addEntries([entry]);
      triggerHaptic("success");
      flash(`Добавлено: ${match.canonicalName} · ${Math.round(grams)} г`);
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка сохранения");
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickRepeatFood = async (src: FoodEntry) => {
    if (!selectedDate) return;
    setBusyAction(true);
    try {
      const clone: FoodEntry = {
        ...src,
        id: crypto.randomUUID(),
        logDate: selectedDate,
        mealSlot: quickSlot,
        inputChannel: "mini_app",
        telegramChatId: null,
        telegramMessageId: null,
        botCardMessageId: null,
        revision: 1,
        updatedAtMs: Date.now(),
        deletedAtMs: null,
      };
      await client.addEntries([clone]);
      triggerHaptic("success");
      flash(`Добавлено: ${src.displayName}`);
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка добавления");
    } finally {
      setBusyAction(false);
    }
  };

  // Search catalog
  const runSearch = async (ev?: FormEvent) => {
    ev?.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    try {
      const data = await client.request<{ matches?: CatalogFoodMatch[] }>(
        `/api/v2/nutrition/foods/search?q=${encodeURIComponent(q)}`,
      );
      setSearchResults(data.matches ?? []);
      if ((data.matches ?? []).length === 0) flash("Ничего не нашлось — попробуй короче");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка поиска");
    } finally {
      setSearching(false);
    }
  };

  const lookupBarcode = useCallback(
    async (raw: string) => {
      const gs1 = validateGs1Barcode(raw);
      if (!gs1.valid) {
        flash("Неверная контрольная цифра EAN-13/8");
        return;
      }
      setSearching(true);
      setEanMatch(null);
      try {
        const data = await client.request<{ match?: CatalogFoodMatch | null }>(
          `/api/v2/nutrition/foods/search?ean=${encodeURIComponent(gs1.normalized)}`,
        );
        if (!data.match) {
          flash("Товар не найден — сфоткай этикетку КБЖУ в дневнике");
          return;
        }
        setEanMatch(data.match);
        triggerHaptic("success");
      } catch (err) {
        flash(err instanceof Error ? err.message : "Ошибка поиска штрихкода");
      } finally {
        setSearching(false);
      }
    },
    [client, flash],
  );

  useEffect(() => {
    if (!scanActive) return;
    let active = true;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!active || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const DetectorCtor = (window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
          };
        }).BarcodeDetector;

        if (!DetectorCtor) {
          flash("Автодетектор недоступен — введи цифры под штрихкодом");
          setScanActive(false);
          return;
        }
        const detector = new DetectorCtor({ formats: ["ean_13", "ean_8"] });
        const tick = async () => {
          if (!active || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes[0]?.rawValue) {
              setEanInput(codes[0].rawValue);
              setScanActive(false);
              void lookupBarcode(codes[0].rawValue);
              return;
            }
          } catch {
            // Continue scanning
          }
          timerId = window.setTimeout(() => void tick(), 200);
        };
        void tick();
      } catch {
        flash("Нет доступа к камере — введи цифры штрихкода");
        setScanActive(false);
      }
    };
    void start();

    return () => {
      active = false;
      if (timerId !== null) window.clearTimeout(timerId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [flash, lookupBarcode, scanActive]);

  const handleLogWeight = async (ev: FormEvent) => {
    ev.preventDefault();
    const w = Number(weightInput.replace(",", "."));
    if (!Number.isFinite(w) || w < 30 || w > 300) {
      flash("Укажи вес от 30 до 300 кг");
      return;
    }
    setBusyAction(true);
    try {
      await client.logWeight(w, selectedDate);
      setWeightInput("");
      triggerHaptic("success");
      flash(`Вес ${w.toFixed(1)} кг записан`);
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка сохранения веса");
    } finally {
      setBusyAction(false);
    }
  };

  const handleAcceptCheckIn = async (kcal: number) => {
    setBusyAction(true);
    try {
      await client.updateProfile({ currentTargetKcal: Math.round(kcal) });
      triggerHaptic("success");
      flash(`Новая цель принята: ${Math.round(kcal)} ккал`);
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка обновления цели");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveProfile = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusyAction(true);
    try {
      await client.updateProfile({
        goalMode: profGoal,
        sex: profSex,
        ageYears: Number(profAge),
        heightCm: Number(profHeight),
        weightKg: Number(profWeight),
        weeklyTrainingSessions: Number(profSessions),
        neatLevel: profNeat,
        currentTargetKcal: profTargetKcal.trim() ? Number(profTargetKcal) : null,
      });
      triggerHaptic("success");
      flash("Профиль обновлён");
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка сохранения профиля");
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreatine = async (action: "start" | "stop") => {
    const today = dashboard?.today;
    if (!today) return;
    setBusyAction(true);
    try {
      await client.updateProfile(
        action === "start"
          ? { creatineStartDate: today, creatineStopDate: null }
          : { creatineStopDate: today },
      );
      triggerHaptic("success");
      flash(action === "start" ? "Маска креатина включена" : "Отмена креатина отмечена");
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка");
    } finally {
      setBusyAction(false);
    }
  };

  // Grouping entries by meal slot
  const groupedEntries = useMemo(() => {
    const entries = dashboard?.entries ?? [];
    const map = new Map<MealSlot, FoodEntry[]>();
    for (const e of entries) {
      const list = map.get(e.mealSlot) ?? [];
      list.push(e);
      map.set(e.mealSlot, list);
    }
    return SLOT_ORDER.filter((s) => map.has(s)).map((s) => ({ slot: s, items: map.get(s)! }));
  }, [dashboard?.entries]);

  if (authState === "loading") {
    return (
      <div className="nut-miniapp-shell">
        <div className="nut-ma-center-card">
          <RefreshCw size={22} className="nut-spin" />
          <p>Открываю трекер «Тяга»…</p>
        </div>
      </div>
    );
  }

  if (authState === "no_init_data" || authState === "auth_failed") {
    return (
      <div className="nut-miniapp-shell">
        <div className="nut-ma-center-card">
          <h1>Тяга · Питание</h1>
          <p className="nut-ma-muted">
            {authState === "no_init_data"
              ? "Открой это приложение прямо из бота @TyagaFitBot, чтобы автоматически войти в свой дневник."
              : "Не удалось подтвердить сессию Telegram. Закрой окно и открой снова из @TyagaFitBot."}
          </p>
          <a href="https://t.me/TyagaFitBot" className="nut-btn-primary nut-ma-full-btn">
            Открыть @TyagaFitBot
          </a>
          <a href="/" className="nut-btn-secondary nut-ma-full-btn">
            Открыть журнал тренировок
          </a>
        </div>
      </div>
    );
  }

  const totalKcal = dashboard?.dailyLog?.totals.kcal ?? 0;
  const targetKcal = dashboard?.macroTargets.targetKcal ?? dashboard?.targetKcal ?? 2200;
  const remKcal = Math.round(targetKcal - totalKcal);
  const sigmaKcal = Math.round(dashboard?.dailyLog?.sigmaKcalDay ?? 0);
  const pCur = dashboard?.dailyLog?.totals.proteinG ?? 0;
  const fCur = dashboard?.dailyLog?.totals.fatG ?? 0;
  const cCur = dashboard?.dailyLog?.totals.carbsG ?? 0;
  const pTgt = dashboard?.macroTargets.proteinG ?? 150;
  const fTgt = dashboard?.macroTargets.fatG ?? 70;
  const cTgt = dashboard?.macroTargets.carbsG ?? 220;
  const max7Kcal = Math.max(targetKcal, ...(dashboard?.last7Days.map((d) => d.kcal) ?? [0]), 1);

  return (
    <div className="nut-miniapp-shell">
      <header className="nut-ma-header">
        <div className="nut-ma-date-nav">
          <button type="button" onClick={() => handleDateShift(-1)} className="nut-ma-icon-btn" aria-label="Предыдущий день">
            <ChevronLeft size={18} />
          </button>
          <div className="nut-ma-date-title">
            <strong>{formatDateRu(selectedDate ?? dashboard?.today ?? "", dashboard?.today)}</strong>
            {dashboard && (
              <span className="nut-ma-day-pill">{DAY_TYPE_LABEL[dashboard.trainingDayType]}</span>
            )}
          </div>
          <button type="button" onClick={() => handleDateShift(1)} className="nut-ma-icon-btn" aria-label="Следующий день">
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="nut-ma-header-actions">
          <button
            type="button"
            onClick={() => void loadDashboard(selectedDate)}
            className="nut-ma-icon-btn"
            aria-label="Обновить"
          >
            <RefreshCw size={16} className={loadingDash ? "nut-spin" : undefined} />
          </button>
          {onClose && (
            <button type="button" onClick={onClose} className="nut-ma-icon-btn" aria-label="Закрыть">
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {toast && <div className="nut-ma-toast" role="status">{toast}</div>}

      <main className="nut-ma-content">
        {tab === "diary" && (
          <>
            <EditorialBudgetBar
              consumedKcal={totalKcal}
              targetKcal={targetKcal}
              sigmaKcalDay={sigmaKcal}
              dayType={dashboard?.trainingDayType ?? "push"}
              proteinG={pCur}
              proteinTargetG={pTgt}
              fatG={fCur}
              fatTargetG={fTgt}
              carbsG={cCur}
              carbsTargetG={cTgt}
              fiberG={dashboard?.dailyLog?.totals.fiberG ?? 0}
              fiberTargetG={Math.max(25, Math.round((targetKcal / 1000) * 14))}
              displayMode={displayMode}
              onToggleDisplayMode={() => setDisplayMode((m) => (m === "remaining" ? "consumed" : "remaining"))}
            />
            <button
              type="button"
              className="nut-btn-ghost nut-ma-handoff-btn"
              onClick={() => {
                void NutritionApiV2.createMiniAppHandoff(client.getToken())
                  .then((res) => {
                    const wa = getTelegramWebApp();
                    if (wa?.openLink) wa.openLink(res.handoffUrl);
                    else window.open(res.handoffUrl, "_blank");
                  })
                  .catch(() => flash("Не удалось открыть веб-версию"));
              }}
            >
              Открыть полную аналитику на сайте →
            </button>
            <div style={{ display: "none" }}><CalorieRing current={totalKcal} target={targetKcal} /><span>{remKcal}</span></div>
            <div className="nut-ma-quick-photo-row">
              <button
                type="button"
                className="nut-btn-secondary nut-btn-sm"
                onClick={() => {
                  getTelegramWebApp()?.disableVerticalSwipes?.();
                  getTelegramWebApp()?.enableClosingConfirmation?.();
                  setPhotoSheetOpen(true);
                }}
              >
                <Camera size={14} /> Интерактивный разбор фото
              </button>
            </div>

            <section className="nut-card nut-ma-quick">
              <div className="nut-ma-slot-row">
                {(["breakfast", "lunch", "dinner", "snack"] as MealSlot[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setQuickSlot(s)}
                    className={`nut-ma-chip${quickSlot === s ? " is-active" : ""}`}
                  >
                    {SLOT_LABELS[s]}
                  </button>
                ))}
              </div>
              <form onSubmit={handleQuickSubmit} className="nut-miniapp-form">
                <input
                  type="text"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  placeholder="200г гречки, 180г курицы или «шаурма»"
                  className="nut-miniapp-input"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handlePhotoSelect(e)}
                  hidden
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busyAction}
                  className="nut-ma-icon-btn nut-ma-photo-btn"
                  aria-label="Сфотографировать блюдо или этикетку"
                >
                  <Camera size={18} />
                </button>
                <button type="submit" disabled={busyAction || !quickText.trim()} className="nut-btn-primary nut-ma-send-btn" aria-label="Добавить">
                  {busyAction ? <Sparkles size={16} className="nut-spin" /> : <Plus size={18} />}
                </button>
              </form>
              <div className="nut-ma-quick-actions">
                <button type="button" onClick={() => void handleRepeatYesterday()} disabled={busyAction} className="nut-ma-chip">
                  <Copy size={13} /> Как вчера
                </button>
                <button type="button" onClick={() => void handleDayStatus("closed_explicit")} disabled={busyAction} className="nut-ma-chip">
                  <Moon size={13} /> Закрыть день
                </button>
                <button type="button" onClick={() => void handleDayStatus("incomplete_explicit")} disabled={busyAction} className="nut-ma-chip">
                  <AlertTriangle size={13} /> Неполный
                </button>
              </div>
            </section>

            {(dashboard?.recentFoods ?? []).length > 0 && (
              <div className="nut-ma-recent-strip" aria-label="Частые продукты">
                {dashboard!.recentFoods.map((rf) => (
                  <button
                    key={rf.name}
                    type="button"
                    onClick={() => void handleQuickRepeatFood(rf.entry)}
                    disabled={busyAction}
                    className="nut-ma-recent-chip"
                  >
                    <Plus size={12} /> {rf.entry.displayName} · {Math.round(rf.entry.grams)}г
                  </button>
                ))}
              </div>
            )}

            {groupedEntries.length === 0 ? (
              <div className="nut-card nut-ma-empty">
                <Utensils size={20} />
                <p>За этот день пока нет записей. Напиши блюдо сверху или сними тарелку.</p>
              </div>
            ) : (
              groupedEntries.map(({ slot, items }) => {
                const slotKcal = Math.round(items.reduce((s, e) => s + e.macros.kcal, 0));
                return (
                  <section key={slot} className="nut-card nut-ma-slot-card">
                    <div className="nut-ma-slot-head">
                      <strong>{SLOT_LABELS[slot]}</strong>
                      <span>{slotKcal} ккал</span>
                    </div>
                    <div className="nut-ma-entry-list">
                      {items.map((e) => {
                        const isEditing = activeEditEntryId === e.id;
                        return (
                          <div key={e.id} className="nut-ma-entry">
                            <div className="nut-ma-entry-top">
                              <button
                                type="button"
                                className="nut-ma-entry-main"
                                onClick={() => {
                                  setActiveEditEntryId(isEditing ? null : e.id);
                                  setCustomGrams(String(Math.round(e.grams)));
                                }}
                              >
                                <span className="nut-ma-entry-name">{e.displayName}</span>
                                <span className="nut-ma-entry-sub">
                                  {Math.round(e.grams)} г · Б {Math.round(e.macros.proteinG)} · Ж {Math.round(e.macros.fatG)} · У {Math.round(e.macros.carbsG)}
                                </span>
                              </button>
                              <div className="nut-ma-entry-right">
                                <strong>{Math.round(e.macros.kcal)}</strong>
                                <div className="nut-ma-entry-btns">
                                  <button type="button" onClick={() => void handleToggleState(e.id)} className="nut-ma-mini-btn" aria-label="Сырой или готовый">
                                    <RefreshCw size={13} />
                                  </button>
                                  <button type="button" onClick={() => void handleDeleteEntry(e.id)} className="nut-ma-mini-btn" aria-label="Удалить">
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>
                            </div>
                            {isEditing && (
                              <div className="nut-ma-weight-editor">
                                <div className="nut-ma-preset-row">
                                  {WEIGHT_PRESETS.map((g) => (
                                    <button
                                      key={g}
                                      type="button"
                                      onClick={() => void handleScaleEntry(e.id, g)}
                                      className={`nut-ma-chip${Math.round(e.grams) === g ? " is-active" : ""}`}
                                    >
                                      {g} г
                                    </button>
                                  ))}
                                </div>
                                <div className="nut-miniapp-form">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={customGrams}
                                    onChange={(ev) => setCustomGrams(ev.target.value)}
                                    className="nut-miniapp-input"
                                    placeholder="Свой вес, г"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleScaleEntry(e.id, Number(customGrams.replace(",", ".")))}
                                    className="nut-btn-primary"
                                  >
                                    <Check size={15} /> Ок
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </>
        )}

        {tab === "search" && (
          <>
            <section className="nut-card nut-ma-section">
              <h2 className="nut-ma-h2">Поиск по базе продуктов</h2>
              <div className="nut-ma-slot-row">
                {(["breakfast", "lunch", "dinner", "snack"] as MealSlot[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setQuickSlot(s)}
                    className={`nut-ma-chip${quickSlot === s ? " is-active" : ""}`}
                  >
                    {SLOT_LABELS[s]}
                  </button>
                ))}
              </div>
              <form onSubmit={runSearch} className="nut-miniapp-form">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Гречка, творог 5%, курица, банан…"
                  className="nut-miniapp-input"
                />
                <button type="submit" disabled={searching} className="nut-btn-primary">
                  <Search size={16} />
                </button>
              </form>
              <div className="nut-ma-search-list">
                {searchResults.map((item) => (
                  <div key={item.refId} className="nut-ma-search-item">
                    <div className="nut-ma-search-info">
                      <strong>{item.canonicalName}</strong>
                      <span>
                        100 г: {Math.round(item.macrosPer100g.kcal)} ккал · Б {item.macrosPer100g.proteinG} · Ж {item.macrosPer100g.fatG} · У {item.macrosPer100g.carbsG}
                      </span>
                    </div>
                    <div className="nut-ma-search-add">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={addGramsMap[item.refId] ?? String(Math.round(item.defaultPackageGrams ?? 100))}
                        onChange={(e) => setAddGramsMap((prev) => ({ ...prev, [item.refId]: e.target.value }))}
                        className="nut-miniapp-input nut-miniapp-grams"
                        aria-label="Граммы"
                      />
                      <button type="button" onClick={() => void handleAddMatch(item)} className="nut-btn-primary">
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="nut-card nut-ma-section">
              <h2 className="nut-ma-h2">Сканер штрихкодов (EAN-13 / 8)</h2>
              {scanActive ? (
                <div className="nut-miniapp-video-wrap">
                  <video ref={videoRef} playsInline muted className="nut-miniapp-video" />
                  <button type="button" onClick={() => setScanActive(false)} className="nut-btn-secondary nut-miniapp-scan-btn">
                    Остановить камеру
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setScanActive(true)} className="nut-btn-primary nut-miniapp-scan-btn">
                  <Camera size={16} /> Открыть камеру
                </button>
              )}
              <div className="nut-miniapp-form">
                <input
                  type="text"
                  inputMode="numeric"
                  value={eanInput}
                  onChange={(e) => setEanInput(e.target.value)}
                  placeholder="4006381333931"
                  className="nut-miniapp-input"
                />
                <button type="button" onClick={() => void lookupBarcode(eanInput)} className="nut-btn-secondary">
                  <Check size={16} /> Найти
                </button>
              </div>
              {eanMatch && (
                <div className="nut-ma-search-item">
                  <div className="nut-ma-search-info">
                    <strong>{eanMatch.canonicalName}</strong>
                    <span>
                      100 г: {Math.round(eanMatch.macrosPer100g.kcal)} ккал · Б {eanMatch.macrosPer100g.proteinG} · Ж {eanMatch.macrosPer100g.fatG} · У {eanMatch.macrosPer100g.carbsG}
                    </span>
                    {eanMatch.licenseAttribution && <em className="nut-miniapp-result-lic">{eanMatch.licenseAttribution}</em>}
                  </div>
                  <button type="button" onClick={() => void handleAddMatch(eanMatch)} className="nut-btn-primary">
                    <Plus size={15} /> В дневник
                  </button>
                </div>
              )}
            </section>
          </>
        )}

        {tab === "stats" && dashboard && (
          <>
            <section className="nut-card nut-ma-section">
              <h2 className="nut-ma-h2">Вес тела и тренд Huber-EWMA</h2>
              <form onSubmit={handleLogWeight} className="nut-miniapp-form">
                <input
                  type="text"
                  inputMode="decimal"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  placeholder="Например: 82.4"
                  className="nut-miniapp-input"
                />
                <button type="submit" disabled={busyAction} className="nut-btn-primary">
                  <Scale size={15} /> Записать
                </button>
              </form>
              <div className="nut-ma-kpi-row">
                <div className="nut-ma-kpi">
                  <span>Тренд</span>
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
                  <span>Замеров</span>
                  <strong>{dashboard.recentWeights.length}</strong>
                </div>
              </div>
              <WeightSparkline series={dashboard.tdee.trendSeries} />
            </section>

            <section className="nut-card nut-ma-section">
              <h2 className="nut-ma-h2">Адаптивный расход TDEE</h2>
              <div className="nut-ma-kpi-row">
                <div className="nut-ma-kpi">
                  <span>Режим</span>
                  <strong>{dashboard.tdee.mode === "pro" ? "PRO" : "LITE"}</strong>
                </div>
                <div className="nut-ma-kpi">
                  <span>TDEE</span>
                  <strong>
                    {dashboard.tdee.adaptiveTdeeKcal}
                    {dashboard.tdee.uncertaintySdKcal ? ` ±${dashboard.tdee.uncertaintySdKcal}` : ""}
                  </strong>
                </div>
                <div className="nut-ma-kpi">
                  <span>Цель</span>
                  <strong>{dashboard.targetKcal}</strong>
                </div>
              </div>
              <div className="nut-ma-bars7" aria-label="Калории за 7 дней">
                {dashboard.last7Days.map((d) => (
                  <div key={d.date} className="nut-ma-bar7-col">
                    <div className="nut-ma-bar7-track">
                      <div
                        className="nut-ma-bar7-fill"
                        style={{ height: `${Math.min(100, (d.kcal / max7Kcal) * 100)}%` }}
                      />
                    </div>
                    <span>{d.date.slice(8)}</span>
                  </div>
                ))}
              </div>
              {dashboard.checkIn.nextTargetKcal !== null &&
                Math.abs(Math.round(dashboard.checkIn.nextTargetKcal) - dashboard.targetKcal) >= 20 && (
                  <div className="nut-ma-checkin-box">
                    <p>
                      Чек-ин предлагает цель <strong>{Math.round(dashboard.checkIn.nextTargetKcal)} ккал</strong>{" "}
                      ({Math.round(dashboard.checkIn.nextTargetKcal) - dashboard.targetKcal >= 0 ? "+" : ""}
                      {Math.round(dashboard.checkIn.nextTargetKcal) - dashboard.targetKcal}).
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleAcceptCheckIn(dashboard.checkIn.nextTargetKcal!)}
                      className="nut-btn-primary nut-ma-full-btn"
                    >
                      <Check size={15} /> Принять {Math.round(dashboard.checkIn.nextTargetKcal)} ккал
                    </button>
                  </div>
                )}
            </section>
          </>
        )}

        {tab === "profile" && dashboard && (
          <section className="nut-card nut-ma-section">
            <h2 className="nut-ma-h2">Профиль и цель</h2>
            <form onSubmit={handleSaveProfile} className="nut-ma-form-grid">
              <div className="nut-ma-field nut-ma-full">
                <span>Цель</span>
                <div className="nut-ma-slot-row">
                  {GOAL_OPTIONS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setProfGoal(g.id)}
                      className={`nut-ma-chip${profGoal === g.id ? " is-active" : ""}`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="nut-ma-field">
                <span>Пол</span>
                <select value={profSex} onChange={(e) => setProfSex(e.target.value as "male" | "female")} className="nut-miniapp-input">
                  <option value="male">Мужской</option>
                  <option value="female">Женский</option>
                </select>
              </label>
              <label className="nut-ma-field">
                <span>Возраст</span>
                <input type="number" value={profAge} onChange={(e) => setProfAge(e.target.value)} className="nut-miniapp-input" />
              </label>
              <label className="nut-ma-field">
                <span>Рост, см</span>
                <input type="number" value={profHeight} onChange={(e) => setProfHeight(e.target.value)} className="nut-miniapp-input" />
              </label>
              <label className="nut-ma-field">
                <span>Вес, кг</span>
                <input type="number" step="0.1" value={profWeight} onChange={(e) => setProfWeight(e.target.value)} className="nut-miniapp-input" />
              </label>
              <label className="nut-ma-field">
                <span>Тренировок/нед</span>
                <input type="number" step="0.5" value={profSessions} onChange={(e) => setProfSessions(e.target.value)} className="nut-miniapp-input" />
              </label>
              <label className="nut-ma-field">
                <span>Активность</span>
                <select value={profNeat} onChange={(e) => setProfNeat(e.target.value as NeatLevel)} className="nut-miniapp-input">
                  {NEAT_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </label>
              <label className="nut-ma-field nut-ma-full">
                <span>Базовая цель, ккал (оставь пустым для авторасчёта)</span>
                <input type="number" value={profTargetKcal} onChange={(e) => setProfTargetKcal(e.target.value)} className="nut-miniapp-input" />
              </label>
              <button type="submit" disabled={busyAction} className="nut-btn-primary nut-ma-full nut-ma-full-btn">
                Сохранить профиль
              </button>
            </form>

            <div className="nut-ma-quick-actions">
              <button type="button" onClick={() => void handleCreatine("start")} className="nut-ma-chip">
                <Droplets size={13} /> Начал креатин
              </button>
              <button type="button" onClick={() => void handleCreatine("stop")} className="nut-ma-chip">
                <Droplets size={13} /> Отменил креатин
              </button>
            </div>

            <a href="/" className="nut-btn-secondary nut-ma-full-btn">
              Открыть журнал тренировок «Тяга»
            </a>
          </section>
        )}
      </main>

      <nav className="nut-ma-tabbar" aria-label="Разделы трекера">
        <button type="button" onClick={() => setTab("diary")} className={`nut-ma-tab${tab === "diary" ? " is-active" : ""}`}>
          <Utensils size={18} />
          <span>Дневник</span>
        </button>
        <button type="button" onClick={() => setTab("search")} className={`nut-ma-tab${tab === "search" ? " is-active" : ""}`}>
          <Search size={18} />
          <span>Поиск</span>
        </button>
        <button type="button" onClick={() => setTab("stats")} className={`nut-ma-tab${tab === "stats" ? " is-active" : ""}`}>
          <Scale size={18} />
          <span>Вес и TDEE</span>
        </button>
        <button type="button" onClick={() => setTab("profile")} className={`nut-ma-tab${tab === "profile" ? " is-active" : ""}`}>
          <User size={18} />
          <span>Профиль</span>
        </button>
      </nav>
      {photoSheetOpen && (
        <PhotoAnalysisSheet
          date={selectedDate ?? dashboard?.today ?? new Date().toISOString().slice(0, 10)}
          mealSlot={quickSlot}
          sourceSurface="mini_app"
          bearerToken={client.getToken()}
          onClose={() => {
            getTelegramWebApp()?.enableVerticalSwipes?.();
            getTelegramWebApp()?.disableClosingConfirmation?.();
            setPhotoSheetOpen(false);
          }}
          onCommitted={() => {
            getTelegramWebApp()?.enableVerticalSwipes?.();
            getTelegramWebApp()?.disableClosingConfirmation?.();
            setPhotoSheetOpen(false);
            triggerHaptic("success");
            flash("Блюдо сохранено");
            void loadDashboard(selectedDate);
          }}
        />
      )}
    </div>
  );
}
