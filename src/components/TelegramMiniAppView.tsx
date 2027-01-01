import "../styles/progress/nutrition-v5.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertTriangle,
  Apple,
  Barcode,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  MessageSquareText,
  Moon,
  Pill,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  Unlink,
  User,
  Utensils,
  X,
} from "lucide-react";
import {
  buildEntryMacrosAndUncertainty,
  validateGs1Barcode,
  type CatalogFoodMatch,
  type FoodEntry,
  type MealSlot,
} from "@tyaga-app/core/domain/NutritionVerifier";
import type { DupDayType, GoalMode, NeatLevel } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import { DAY_TYPE_META } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import { SupplementsStore, type SupplementsState } from "@tyaga-app/core/domain/Supplements";
import { addCalendarDays } from "@tyaga-app/core/lib/calendar";
import {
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
import { WorkoutDayCard } from "./nutrition/WorkoutDayCard";
import { WeightTrendChart } from "./nutrition/WeightTrendChart";
import { BodyAssessmentCard } from "./nutrition/BodyAssessmentCard";
import { MiniAppSupplementsTab } from "./nutrition/MiniAppSupplementsTab";
import { MiniAppAiChatTab } from "./nutrition/MiniAppAiChatTab";

type MiniTab = "diary" | "chat" | "weight" | "supplements" | "profile";
type ProfileSection = "strategy" | "body" | "params" | "account";

const CORE_MEAL_SLOTS: ReadonlyArray<{
  slot: MealSlot;
  label: string;
  hint: string;
  placeholder: string;
}> = [
  { slot: "breakfast", label: "Завтрак", hint: "Утренний старт", placeholder: "Овсянка 80г, 3 яйца, кофе…" },
  { slot: "lunch", label: "Обед", hint: "Основной приём", placeholder: "200г гречки, 180г куриной грудки…" },
  { slot: "dinner", label: "Ужин", hint: "Вечернее восстановление", placeholder: "Лосось 160г, рис 150г, салат…" },
  { slot: "snack", label: "Перекус", hint: "Между приёмами", placeholder: "Творог 180г, банан, протеин…" },
];

const EXTRA_MEAL_SLOTS: MealSlot[] = ["pre_workout", "post_workout", "other"];

function MealSlotIcon({ slot }: { slot: MealSlot }) {
  if (slot === "breakfast") return <Sunrise size={16} aria-hidden="true" />;
  if (slot === "lunch") return <Sun size={16} aria-hidden="true" />;
  if (slot === "dinner") return <Moon size={16} aria-hidden="true" />;
  if (slot === "snack") return <Apple size={16} aria-hidden="true" />;
  return <Utensils size={15} aria-hidden="true" />;
}

const SLOT_LABELS: Readonly<Record<MealSlot, string>> = {
  breakfast: "Завтрак",
  lunch: "Обед",
  dinner: "Ужин",
  snack: "Перекус",
  pre_workout: "До тренировки",
  post_workout: "После тренировки",
  other: "Прочее",
};

const NEAT_OPTIONS: ReadonlyArray<{ id: NeatLevel; label: string }> = [
  { id: "sedentary", label: "Сидячий (<5k шагов)" },
  { id: "light", label: "Лёгкий (5–7k)" },
  { id: "moderate", label: "Средний (7–10k)" },
  { id: "active", label: "Активный (10–13k)" },
  { id: "very_active", label: "Очень высокий (>13k)" },
];

const WEIGHT_PRESETS = [100, 150, 200, 250, 300];
const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "dinner", "pre_workout", "post_workout", "snack", "other"];

function TyagaMark() {
  return (
    <span className="nut-ma-brand">
      <svg className="nut-ma-symbol" aria-hidden="true" viewBox="0 0 40 36" fill="currentColor">
        <path d="M0 13h5v10H0zm7-7h6v24H7zm8-5h7v34h-7zm9 5h6v24h-6zm8 7h8v10h-8z" transform="translate(5) skewX(-15)" />
      </svg>
      <span className="nut-ma-brand-text">
        <span className="nut-ma-wordmark">Тяга</span>
        <span className="nut-ma-submark">питание</span>
      </span>
    </span>
  );
}

function formatDateRu(iso: string, todayIso?: string): string {
  if (todayIso && iso === todayIso) return "Сегодня";
  if (todayIso && iso === addCalendarDays(todayIso, -1)) return "Вчера";
  if (todayIso && iso === addCalendarDays(todayIso, 1)) return "Завтра";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("ru-RU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function accuracyDots(sourceType: FoodEntry["sourceType"], clarified?: boolean): string {
  if (sourceType === "verified_barcode" || sourceType === "weighed_db" || sourceType === "label_ocr") return "●●●";
  if (
    sourceType === "homemade_recipe" ||
    sourceType === "text_portion_est" ||
    sourceType === "photo_plate_clarified" ||
    clarified
  ) {
    return "●●○";
  }
  return "●○○";
}

export function TelegramMiniAppView({ onClose }: { onClose?: () => void }) {
  const client = useMemo(() => new MiniAppClient(), []);
  const directPhotoRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [tab, setTab] = useState<MiniTab>("diary");
  const [authState, setAuthState] = useState<"loading" | "ready" | "no_init_data" | "auth_failed">("loading");
  const [dashboard, setDashboard] = useState<MiniAppDashboard | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [loadingDash, setLoadingDash] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Diary quick log, per-meal inline composer, 1-tap photo & collapsible catalog/barcode drawer
  const [quickText, setQuickText] = useState("");
  const [quickSlot, setQuickSlot] = useState<MealSlot>("lunch");
  const [openComposerSlot, setOpenComposerSlot] = useState<MealSlot | null>(null);
  const [profileSection, setProfileSection] = useState<ProfileSection>("strategy");
  const [busyAction, setBusyAction] = useState(false);
  const [activeEditEntryId, setActiveEditEntryId] = useState<string | null>(null);
  const [customGrams, setCustomGrams] = useState("");
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [photoInitialFile, setPhotoInitialFile] = useState<File | null>(null);
  const [displayMode, setDisplayMode] = useState<"remaining" | "consumed">("remaining");
  const [showSearchDrawer, setShowSearchDrawer] = useState(false);

  // Search & Barcode drawer inside Diary
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<CatalogFoodMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [scanActive, setScanActive] = useState(false);
  const [eanInput, setEanInput] = useState("");
  const [eanMatch, setEanMatch] = useState<CatalogFoodMatch | null>(null);
  const [addGramsMap, setAddGramsMap] = useState<Record<string, string>>({});

  // Weight tab
  const [weightInput, setWeightInput] = useState("");

  // Profile & Account linking
  const [profGoal, setProfGoal] = useState<GoalMode>("maintenance");
  const [profSex, setProfSex] = useState<"male" | "female">("male");
  const [profAge, setProfAge] = useState("28");
  const [profHeight, setProfHeight] = useState("178");
  const [profWeight, setProfWeight] = useState("80");
  const [profSessions, setProfSessions] = useState("4");
  const [profNeat, setProfNeat] = useState<NeatLevel>("moderate");
  const [profCarbCycling, setProfCarbCycling] = useState(true);
  const [profTargetKcal, setProfTargetKcal] = useState("");

  const [linkMode, setLinkMode] = useState<"credentials" | "code">("credentials");
  const [linkEmail, setLinkEmail] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [linkCode, setLinkCode] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const applyDashboard = useCallback((dash: MiniAppDashboard) => {
    setDashboard(dash);
    setSelectedDate(dash.date);
    setProfGoal(dash.profile.goalMode);
    setProfSex(dash.profile.sex);
    setProfAge(String(dash.profile.ageYears));
    setProfHeight(String(dash.profile.heightCm));
    setProfWeight(String(dash.profile.weightKg));
    setProfSessions(String(dash.profile.weeklyTrainingSessions));
    setProfNeat(dash.profile.neatLevel);
    setProfCarbCycling(dash.profile.carbCyclingEnabled !== false);
    setProfTargetKcal("");
  }, []);

  const loadDashboard = useCallback(
    async (date?: string) => {
      setLoadingDash(true);
      try {
        const dash = await client.getDashboard(date);
        applyDashboard(dash);
      } catch (err) {
        flash(err instanceof Error ? err.message : "Не удалось загрузить дневник");
      } finally {
        setLoadingDash(false);
      }
    },
    [applyDashboard, client, flash],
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

  const handleDayTypeChange = async (nextType: DupDayType, reason = "user_manual_switch") => {
    const targetDate = selectedDate ?? dashboard?.today;
    if (!targetDate) return;
    setBusyAction(true);
    try {
      await NutritionApiV2.saveDayTypeOverride(targetDate, nextType, reason, client.getToken());
      triggerHaptic("success");
      flash(
        reason === "workout_cancelled"
          ? "Тренировка отменена — калории снижены под день отдыха"
          : `Тип дня: ${DAY_TYPE_META[nextType].labelRu}`,
      );
      await loadDashboard(targetDate);
    } catch (err) {
      triggerHaptic("error");
      flash(err instanceof Error ? err.message : "Не удалось сменить тип дня");
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestoreWorkout = async () => {
    const targetDate = selectedDate ?? dashboard?.today;
    if (!targetDate) return;
    setBusyAction(true);
    try {
      await NutritionApiV2.restoreDayTypeAuto(targetDate, client.getToken());
      triggerHaptic("success");
      flash("Возвращён автоплан по тренировкам");
      await loadDashboard(targetDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Не удалось вернуть план");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDirectPhotoPicked = (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    getTelegramWebApp()?.disableVerticalSwipes?.();
    getTelegramWebApp()?.enableClosingConfirmation?.();
    setPhotoInitialFile(file);
    setPhotoSheetOpen(true);
  };

  const handleQuickSubmit = async (ev: FormEvent, slotOverride?: MealSlot) => {
    ev.preventDefault();
    const raw = quickText.trim();
    if (!raw || !selectedDate) return;
    const targetSlot = slotOverride ?? quickSlot;
    setBusyAction(true);
    try {
      const res = await client.quickLog(raw, selectedDate, targetSlot);
      setQuickText("");
      setOpenComposerSlot(null);
      triggerHaptic("success");
      flash(res.usedAi ? `Распознано и добавлено: ${res.entries.length}` : `Добавлено позиций: ${res.entries.length}`);
      await loadDashboard(selectedDate);
    } catch (err) {
      triggerHaptic("error");
      flash(err instanceof Error ? err.message : "Ошибка добавления");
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
      flash(status === "closed_explicit" ? "День закрыт для расчёта веса" : "День отмечен неполным");
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка статуса дня");
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddMatch = async (match: CatalogFoodMatch, rawGrams?: string) => {
    if (!selectedDate) return;
    const grams = Number(
      (rawGrams ?? addGramsMap[match.refId] ?? String(Math.round(match.defaultPackageGrams ?? 100))).replace(",", "."),
    );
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
          flash("Товар не найден — сфоткай этикетку КБЖУ сверху");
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

        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
            };
          }
        ).BarcodeDetector;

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
      flash(`Вес ${w.toFixed(1)} кг записан и синхронизирован с «Тягой»`);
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

  const handleSaveSupplements = async (next: SupplementsState, msg?: string) => {
    setBusyAction(true);
    // Optimistic local feel
    setDashboard((prev) => (prev ? { ...prev, supplements: next } : prev));
    try {
      await NutritionApiV2.saveSupplements(next, client.getToken());
      triggerHaptic("success");
      if (msg) flash(msg);
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Не удалось сохранить добавки");
      await loadDashboard(selectedDate);
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickGoalChange = async (nextGoal: GoalMode) => {
    setProfGoal(nextGoal);
    setBusyAction(true);
    try {
      const res = await NutritionApiV2.updateProfile(
        { goalMode: nextGoal, autoCalculateTarget: true },
        client.getToken(),
      );
      triggerHaptic("success");
      flash(`Цель обновлена везде · база ${res.targetKcal} ккал`);
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Не удалось сменить цель");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveProfile = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusyAction(true);
    try {
      const res = await NutritionApiV2.updateProfile(
        {
          goalMode: profGoal,
          sex: profSex,
          ageYears: Number(profAge),
          heightCm: Number(profHeight),
          weightKg: Number(profWeight.replace(",", ".")),
          weeklyTrainingSessions: Number(profSessions.replace(",", ".")),
          neatLevel: profNeat,
          carbCyclingEnabled: profCarbCycling,
          ...(profTargetKcal.trim()
            ? { currentTargetKcal: Number(profTargetKcal) }
            : { autoCalculateTarget: true }),
        },
        client.getToken(),
      );
      triggerHaptic("success");
      flash(`Параметры сохранены везде · база ${res.targetKcal} ккал`);
      await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ошибка сохранения профиля");
    } finally {
      setBusyAction(false);
    }
  };

  const handleLinkByCredentials = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!linkEmail.trim() || !linkPassword) return;
    setLinkBusy(true);
    try {
      const res = await NutritionApiV2.linkByCredentials(linkEmail.trim(), linkPassword, client.getToken());
      client.setSession(res.sessionToken, res.accountId);
      setLinkEmail("");
      setLinkPassword("");
      triggerHaptic("success");
      flash(
        res.mergedEntries > 0
          ? `Подключён ${res.displayName} (перенесено записей: ${res.mergedEntries})`
          : `Подключён основной аккаунт «Тяги»: ${res.displayName}`,
      );
      await loadDashboard(selectedDate);
    } catch (err) {
      triggerHaptic("error");
      flash(err instanceof Error ? err.message : "Не удалось привязать аккаунт");
    } finally {
      setLinkBusy(false);
    }
  };

  const handleLinkByCode = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!linkCode.trim()) return;
    setLinkBusy(true);
    try {
      const res = await NutritionApiV2.linkByCode(linkCode.trim(), client.getToken());
      client.setSession(res.sessionToken, res.accountId);
      setLinkCode("");
      triggerHaptic("success");
      flash(`Подключён основной аккаунт «Тяги»: ${res.displayName}`);
      await loadDashboard(selectedDate);
    } catch (err) {
      triggerHaptic("error");
      flash(err instanceof Error ? err.message : "Код не подошёл");
    } finally {
      setLinkBusy(false);
    }
  };

  const handleUnlinkTelegram = async () => {
    setLinkBusy(true);
    try {
      await NutritionApiV2.unlinkTelegram(true, client.getToken());
      client.clearSession();
      const auth = await client.authenticate();
      triggerHaptic("success");
      flash("Аккаунт отвязан — можно привязать другой");
      if (auth.ok) await loadDashboard(selectedDate);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Не удалось отвязать аккаунт");
    } finally {
      setLinkBusy(false);
    }
  };

  const handleOpenWebAnalytics = () => {
    void NutritionApiV2.createMiniAppHandoff(client.getToken())
      .then((res) => {
        const wa = getTelegramWebApp();
        if (wa?.openLink) wa.openLink(res.handoffUrl);
        else window.open(res.handoffUrl, "_blank");
      })
      .catch(() => flash("Не удалось открыть веб-версию"));
  };

  const entriesBySlot = useMemo(() => {
    const map = new Map<MealSlot, FoodEntry[]>();
    for (const s of SLOT_ORDER) map.set(s, []);
    for (const e of dashboard?.entries ?? []) {
      const list = map.get(e.mealSlot) ?? [];
      list.push(e);
      map.set(e.mealSlot, list);
    }
    return map;
  }, [dashboard?.entries]);

  const extraMealGroups = useMemo(
    () =>
      EXTRA_MEAL_SLOTS.map((slot) => ({ slot, items: entriesBySlot.get(slot) ?? [] })).filter(
        (g) => g.items.length > 0,
      ),
    [entriesBySlot],
  );

  const openPhotoForSlot = (slot: MealSlot) => {
    triggerHaptic("light");
    setQuickSlot(slot);
    directPhotoRef.current?.click();
  };

  const toggleComposerForSlot = (slot: MealSlot) => {
    triggerHaptic("light");
    setQuickSlot(slot);
    setOpenComposerSlot((prev) => (prev === slot ? null : slot));
  };

  if (authState === "loading") {
    return (
      <div className="nut-miniapp-shell">
        <div className="nut-ma-center-card">
          <TyagaMark />
          <RefreshCw size={20} className="nut-spin" />
          <p className="nut-ma-muted">Открываю дневник питания…</p>
        </div>
      </div>
    );
  }

  if (authState === "no_init_data" || authState === "auth_failed") {
    return (
      <div className="nut-miniapp-shell">
        <div className="nut-ma-center-card">
          <TyagaMark />
          <p className="nut-ma-muted">
            {authState === "no_init_data"
              ? "Открой это окно прямо из бота @TyagaFitBot, чтобы автоматически войти в свой дневник."
              : "Не удалось подтвердить сессию Telegram. Закрой окно и открой снова из @TyagaFitBot."}
          </p>
          <a href="https://t.me/TyagaFitBot" className="button primary nut-ma-full-btn">
            Открыть @TyagaFitBot
          </a>
          <a href="/" className="button secondary nut-ma-full-btn">
            Открыть журнал тренировок
          </a>
        </div>
      </div>
    );
  }

  const totalKcal = dashboard?.dailyLog?.totals.kcal ?? 0;
  const targetKcal = dashboard?.budget?.finalTargetKcal ?? dashboard?.macroTargets.targetKcal ?? dashboard?.targetKcal ?? 2200;
  const weeklyBaseKcal = dashboard?.budget?.weeklyBaseKcal ?? dashboard?.targetKcal ?? targetKcal;
  const sigmaKcal = Math.round(dashboard?.dailyLog?.sigmaKcalDay ?? 0);
  const pCur = dashboard?.dailyLog?.totals.proteinG ?? 0;
  const fCur = dashboard?.dailyLog?.totals.fatG ?? 0;
  const cCur = dashboard?.dailyLog?.totals.carbsG ?? 0;
  const fiberCur = dashboard?.dailyLog?.totals.fiberG ?? 0;
  const pTgt = dashboard?.budget?.targetMacros.proteinG ?? dashboard?.macroTargets.proteinG ?? 150;
  const fTgt = dashboard?.budget?.targetMacros.fatG ?? dashboard?.macroTargets.fatG ?? 70;
  const cTgt = dashboard?.budget?.targetMacros.carbsG ?? dashboard?.macroTargets.carbsG ?? 220;
  const fiberTgt =
    dashboard?.budget?.targetMacros.fiberG ??
    dashboard?.macroTargets.fiberG ??
    Math.max(25, Math.round((targetKcal / 1000) * 14));
  const max7Kcal = Math.max(targetKcal, ...(dashboard?.last7Days.map((d) => d.kcal) ?? [0]), 1);
  const isShadow = Boolean(dashboard?.account?.isShadowAccount);
  const remKcal = Math.round(targetKcal - totalKcal);
  const remProt = Math.round(pTgt - pCur);
  const supDoneCount = dashboard?.supplementsSummary?.taken ?? 0;
  const supTotalCount = dashboard?.supplementsSummary?.total ?? 0;

  return (
    <div className="nut-miniapp-shell">
      <input
        ref={directPhotoRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleDirectPhotoPicked}
        hidden
      />

      <header className="nut-ma-atelier-head">
        <div className="nut-ma-head-top">
          <TyagaMark />
          <div className="nut-ma-header-actions">
            <button
              type="button"
              className={`nut-ma-account-pill${isShadow ? " is-unlinked" : ""}`}
              onClick={() => {
                triggerHaptic("light");
                setTab("profile");
              }}
            >
              {isShadow ? (
                <>
                  <Link2 size={13} aria-hidden="true" />
                  <span>Привязать Тягу</span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>{dashboard?.account?.displayName ?? "Профиль"}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void loadDashboard(selectedDate)}
              className="nut-ma-icon-btn"
              aria-label="Обновить"
            >
              <RefreshCw size={15} className={loadingDash ? "nut-spin" : undefined} />
            </button>
            {onClose && (
              <button type="button" onClick={onClose} className="nut-ma-icon-btn" aria-label="Закрыть">
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        <div className="nut-ma-date-bar">
          <button type="button" onClick={() => handleDateShift(-1)} className="nut-icon-btn" aria-label="Предыдущий день">
            <ChevronLeft size={17} />
          </button>
          <span className="nut-date-label">{formatDateRu(selectedDate ?? dashboard?.today ?? "", dashboard?.today)}</span>
          <button type="button" onClick={() => handleDateShift(1)} className="nut-icon-btn" aria-label="Следующий день">
            <ChevronRight size={17} />
          </button>
        </div>
      </header>

      {toast && (
        <div className="nut-ma-toast" role="status">
          {toast}
        </div>
      )}

      <main className="nut-ma-content">
        {tab === "diary" && (
          <>
            {/* 1. Automatic Workout-Aware Daily Nutrition Plan */}
            {dashboard?.todayWorkout && (
              <WorkoutDayCard
                workout={dashboard.todayWorkout}
                busy={busyAction}
                onCancelWorkout={() => void handleDayTypeChange("rest", "workout_cancelled")}
                onRestoreWorkout={() => void handleRestoreWorkout()}
                onPickTrainingDay={(dt) => void handleDayTypeChange(dt, "user_manual_switch")}
              />
            )}

            {/* 2. Sculpted Editorial Budget Bar */}
            <EditorialBudgetBar
              consumedKcal={totalKcal}
              targetKcal={targetKcal}
              weeklyBaseKcal={weeklyBaseKcal}
              sigmaKcalDay={sigmaKcal}
              dayType={dashboard?.trainingDayType ?? "push"}
              proteinG={pCur}
              proteinTargetG={pTgt}
              fatG={fCur}
              fatTargetG={fTgt}
              carbsG={cCur}
              carbsTargetG={cTgt}
              fiberG={fiberCur}
              fiberTargetG={fiberTgt}
              redsFloorActive={dashboard?.budget?.redsFloorActive}
              redsNoticeRu={dashboard?.budget?.redsNoticeRu}
              explanationRu={dashboard?.budget?.explanationRu}
              displayMode={displayMode}
              onToggleDisplayMode={() => setDisplayMode((m) => (m === "remaining" ? "consumed" : "remaining"))}
              onChangeDayType={(dt) => void handleDayTypeChange(dt)}
            />

            {/* 3. Prominent 1-Tap Photo Capture + Quick Shortcuts */}
            <section className="nut-ma-hero-actions">
              <button
                type="button"
                disabled={busyAction}
                className="button primary nut-photo-hero-cta"
                onClick={() => directPhotoRef.current?.click()}
              >
                <Camera size={19} aria-hidden="true" />
                <span>Сфоткать блюдо · разбор КБЖУ</span>
              </button>
              <div className="nut-ma-quick-strip" role="group" aria-label="Быстрые инструменты">
                <button
                  type="button"
                  onClick={() => setShowSearchDrawer((v) => !v)}
                  className={`nut-chip${showSearchDrawer ? " is-active" : ""}`}
                >
                  <Barcode size={13} /> Штрихкод / База
                </button>
                <button type="button" onClick={() => setTab("chat")} className="nut-chip">
                  <Sparkles size={13} /> ИИ-чат
                </button>
                <button type="button" onClick={() => void handleRepeatYesterday()} disabled={busyAction} className="nut-chip">
                  <Copy size={13} /> Как вчера
                </button>
              </div>
            </section>

            {/* Collapsible Catalog Search & EAN Barcode Drawer */}
            {showSearchDrawer && (
              <section className="nut-ma-panel">
                <div className="nut-card-head">
                  <h2 className="nut-ma-serif-h2">База продуктов и штрихкод</h2>
                  <button type="button" className="nut-icon-btn" aria-label="Скрыть поиск" onClick={() => setShowSearchDrawer(false)}>
                    <X size={15} />
                  </button>
                </div>
                <div className="nut-ma-slot-row" role="group" aria-label="Куда добавить">
                  {(["breakfast", "lunch", "dinner", "snack"] as MealSlot[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setQuickSlot(s)}
                      className={`nut-chip${quickSlot === s ? " is-active" : ""}`}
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
                    className="nut-input"
                  />
                  <button type="submit" disabled={searching} className="button primary nut-ma-send-btn" aria-label="Искать">
                    <Search size={16} />
                  </button>
                </form>
                {searchResults.length > 0 && (
                  <div className="nut-ma-search-list">
                    {searchResults.map((item) => (
                      <div key={item.refId} className="nut-ma-search-item">
                        <div className="nut-ma-search-info">
                          <strong>{item.canonicalName}</strong>
                          <span>
                            100 г: {Math.round(item.macrosPer100g.kcal)} ккал · Б {item.macrosPer100g.proteinG} · Ж{" "}
                            {item.macrosPer100g.fatG} · У {item.macrosPer100g.carbsG}
                          </span>
                        </div>
                        <div className="nut-ma-search-add">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={addGramsMap[item.refId] ?? String(Math.round(item.defaultPackageGrams ?? 100))}
                            onChange={(e) => setAddGramsMap((prev) => ({ ...prev, [item.refId]: e.target.value }))}
                            className="nut-input nut-miniapp-grams"
                            aria-label="Граммы"
                          />
                          <button type="button" onClick={() => void handleAddMatch(item)} className="button primary nut-ma-send-btn">
                            <Plus size={16} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {scanActive ? (
                  <div className="nut-miniapp-video-wrap">
                    <video ref={videoRef} playsInline muted className="nut-miniapp-video" />
                    <button type="button" onClick={() => setScanActive(false)} className="button secondary nut-ma-full-btn">
                      Остановить камеру
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setScanActive(true)} className="button secondary nut-ma-full-btn">
                    <Barcode size={16} /> Сканировать штрихкод камерой
                  </button>
                )}
                <div className="nut-miniapp-form">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={eanInput}
                    onChange={(e) => setEanInput(e.target.value)}
                    placeholder="Цифры штрихкода EAN-13 / 8"
                    className="nut-input"
                  />
                  <button type="button" onClick={() => void lookupBarcode(eanInput)} className="button secondary nut-btn-sm">
                    <Check size={15} /> Найти
                  </button>
                </div>
                {eanMatch && (
                  <div className="nut-ma-search-item">
                    <div className="nut-ma-search-info">
                      <strong>{eanMatch.canonicalName}</strong>
                      <span>
                        100 г: {Math.round(eanMatch.macrosPer100g.kcal)} ккал · Б {eanMatch.macrosPer100g.proteinG} · Ж{" "}
                        {eanMatch.macrosPer100g.fatG} · У {eanMatch.macrosPer100g.carbsG}
                      </span>
                      {eanMatch.licenseAttribution && <em className="nut-miniapp-result-lic">{eanMatch.licenseAttribution}</em>}
                    </div>
                    <button type="button" onClick={() => void handleAddMatch(eanMatch)} className="button primary nut-btn-sm">
                      <Plus size={15} /> Добавить
                    </button>
                  </div>
                )}
              </section>
            )}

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

            {/* 4. Always-Visible 4 Core Meal Slot Cards: Завтрак · Обед · Ужин · Перекус */}
            <section className="nut-ma-meals-stack" aria-label="Приёмы пищи">
              {CORE_MEAL_SLOTS.map((meta) => {
                const items = entriesBySlot.get(meta.slot) ?? [];
                const slotKcal = Math.round(items.reduce((s, e) => s + e.macros.kcal, 0));
                const slotP = Math.round(items.reduce((s, e) => s + e.macros.proteinG, 0));
                const slotF = Math.round(items.reduce((s, e) => s + e.macros.fatG, 0));
                const slotC = Math.round(items.reduce((s, e) => s + e.macros.carbsG, 0));
                const composerOpen = openComposerSlot === meta.slot;

                return (
                  <article
                    key={meta.slot}
                    className={`nut-meal-card${items.length > 0 ? " has-items" : ""}${composerOpen ? " is-composing" : ""}`}
                  >
                    <div className="nut-meal-card-head">
                      <button
                        type="button"
                        className="nut-meal-card-title-btn"
                        onClick={() => toggleComposerForSlot(meta.slot)}
                        aria-expanded={composerOpen}
                      >
                        <span className={`nut-meal-icon is-${meta.slot}`}>
                          <MealSlotIcon slot={meta.slot} />
                        </span>
                        <span className="nut-meal-head-copy">
                          <strong>{meta.label}</strong>
                          <small>
                            {items.length > 0
                              ? `${slotKcal} ккал · Б ${slotP} · Ж ${slotF} · У ${slotC}`
                              : meta.hint}
                          </small>
                        </span>
                      </button>

                      <div className="nut-meal-card-actions">
                        <button
                          type="button"
                          disabled={busyAction}
                          className="nut-meal-act-btn"
                          aria-label={`Сфотографировать ${meta.label.toLowerCase()}`}
                          onClick={() => openPhotoForSlot(meta.slot)}
                        >
                          <Camera size={15} />
                        </button>
                        <button
                          type="button"
                          className={`nut-meal-act-btn is-add${composerOpen ? " is-open" : ""}`}
                          aria-label={`Добавить в ${meta.label.toLowerCase()}`}
                          onClick={() => toggleComposerForSlot(meta.slot)}
                        >
                          {composerOpen ? <X size={15} /> : <Plus size={16} />}
                        </button>
                      </div>
                    </div>

                    {composerOpen && (
                      <form
                        onSubmit={(ev) => {
                          setQuickSlot(meta.slot);
                          void handleQuickSubmit(ev, meta.slot);
                        }}
                        className="nut-meal-inline-form"
                      >
                        <input
                          type="text"
                          value={quickText}
                          onChange={(e) => setQuickText(e.target.value)}
                          placeholder={meta.placeholder}
                          className="nut-input"
                          autoFocus
                        />
                        <button
                          type="submit"
                          disabled={busyAction || !quickText.trim()}
                          className="button primary nut-ma-send-btn"
                          aria-label="Записать"
                        >
                          {busyAction ? <Sparkles size={16} className="nut-spin" /> : <Check size={17} />}
                        </button>
                      </form>
                    )}

                    {items.length > 0 && (
                      <div className="nut-meal-items">
                        {items.map((e) => {
                          const isEditing = activeEditEntryId === e.id;
                          const isPhoto = e.sourceType === "photo_plate" || e.sourceType === "llm_fallback_est";
                          return (
                            <div key={e.id} className="nut-feed-row">
                              <div className="nut-ma-entry-top">
                                <button
                                  type="button"
                                  className="nut-feed-row-btn"
                                  onClick={() => {
                                    setActiveEditEntryId(isEditing ? null : e.id);
                                    setCustomGrams(String(Math.round(e.grams)));
                                  }}
                                  aria-expanded={isEditing}
                                >
                                  <div className="nut-feed-row-left">
                                    <span className="nut-feed-name">{e.displayName}</span>
                                    <span className="nut-feed-meta">
                                      {accuracyDots(e.sourceType, e.clarificationApplied)} · {Math.round(e.grams)} г · Б{" "}
                                      {Math.round(e.macros.proteinG)} Ж {Math.round(e.macros.fatG)} У {Math.round(e.macros.carbsG)}
                                    </span>
                                  </div>
                                  <strong className="nut-feed-kcal">
                                    {isPhoto ? "~" : ""}
                                    {Math.round(e.macros.kcal)}
                                  </strong>
                                </button>
                              </div>
                              {isEditing && (
                                <div className="nut-ma-weight-editor">
                                  <div className="nut-ma-preset-row">
                                    {WEIGHT_PRESETS.map((g) => (
                                      <button
                                        key={g}
                                        type="button"
                                        onClick={() => void handleScaleEntry(e.id, g)}
                                        className={`nut-chip${Math.round(e.grams) === g ? " is-active" : ""}`}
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
                                      className="nut-input"
                                      placeholder="Свой вес, г"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void handleScaleEntry(e.id, Number(customGrams.replace(",", ".")))}
                                      className="button primary nut-btn-sm"
                                    >
                                      <Check size={14} /> Ок
                                    </button>
                                  </div>
                                  <div className="nut-feed-detail">
                                    <button type="button" onClick={() => void handleToggleState(e.id)} className="nut-chip">
                                      <RefreshCw size={12} /> Сырой ↔ Готовый
                                    </button>
                                    <button type="button" onClick={() => void handleDeleteEntry(e.id)} className="nut-chip">
                                      <Trash2 size={12} /> Удалить
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}

              {extraMealGroups.map(({ slot, items }) => {
                const slotKcal = Math.round(items.reduce((s, e) => s + e.macros.kcal, 0));
                return (
                  <article key={slot} className="nut-meal-card has-items">
                    <div className="nut-meal-card-head">
                      <div className="nut-meal-card-title-btn">
                        <span className="nut-meal-icon">
                          <MealSlotIcon slot={slot} />
                        </span>
                        <span className="nut-meal-head-copy">
                          <strong>{SLOT_LABELS[slot]}</strong>
                          <small>{slotKcal} ккал</small>
                        </span>
                      </div>
                    </div>
                    <div className="nut-meal-items">
                      {items.map((e) => (
                        <div key={e.id} className="nut-feed-row">
                          <button
                            type="button"
                            className="nut-feed-row-btn"
                            onClick={() => {
                              const isEd = activeEditEntryId === e.id;
                              setActiveEditEntryId(isEd ? null : e.id);
                              setCustomGrams(String(Math.round(e.grams)));
                            }}
                          >
                            <div className="nut-feed-row-left">
                              <span className="nut-feed-name">{e.displayName}</span>
                              <span className="nut-feed-meta">
                                {Math.round(e.grams)} г · Б {Math.round(e.macros.proteinG)} Ж {Math.round(e.macros.fatG)} У {Math.round(e.macros.carbsG)}
                              </span>
                            </div>
                            <strong className="nut-feed-kcal">{Math.round(e.macros.kcal)}</strong>
                          </button>
                        </div>
                      ))}
                    </div>
                  </article>
                );
              })}
            </section>

            {/* Subtle Auto-Close at 00:00 Status + Manual Override */}
            <div className="nut-ma-day-footer">
              <span className="nut-ma-midnight-note">
                <Clock size={12} aria-hidden="true" />
                День закрывается автоматически в 00:00
              </span>
              <div className="nut-ma-day-footer-btns">
                <button type="button" onClick={() => void handleDayStatus("closed_explicit")} disabled={busyAction} className="nut-chip">
                  <Moon size={12} /> Закрыть
                </button>
                <button type="button" onClick={() => void handleDayStatus("incomplete_explicit")} disabled={busyAction} className="nut-chip">
                  <AlertTriangle size={12} /> Неполный
                </button>
              </div>
            </div>

            <button type="button" className="nut-ma-web-link" onClick={handleOpenWebAnalytics}>
              <span>Подробная аналитика и тренировки на сайте «Тяги»</span>
              <ExternalLink size={14} aria-hidden="true" />
            </button>
          </>
        )}

        {tab === "chat" && (
          <MiniAppAiChatTab
            date={selectedDate ?? dashboard?.today ?? new Date().toISOString().slice(0, 10)}
            bearerToken={client.getToken()}
            remainingKcal={remKcal}
            remainingProteinG={remProt}
            onDashboardUpdated={(nextDash) => {
              triggerHaptic("success");
              applyDashboard(nextDash);
            }}
          />
        )}

        {tab === "weight" && dashboard && (
          <>
            <section className="nut-ma-panel">
              <div className="nut-card-head">
                <div>
                  <h2 className="nut-ma-serif-h2">Вес тела</h2>
                  <p className="nut-ma-muted">Синхронизируется с журналом «Тяги» и расчётом расхода</p>
                </div>
                <span className="nut-status-pill">
                  {dashboard.recentWeights.length} зам.
                </span>
              </div>

              <form onSubmit={handleLogWeight} className="nut-miniapp-form">
                <input
                  type="text"
                  inputMode="decimal"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  placeholder={`Утренний вес, кг (сейчас ${dashboard.profile.weightKg})`}
                  className="nut-input"
                />
                <button type="submit" disabled={busyAction} className="button primary nut-btn-sm">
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
                  <span>Расход</span>
                  <strong>{dashboard.tdee.adaptiveTdeeKcal} ккал</strong>
                </div>
              </div>

              <WeightTrendChart series={dashboard.tdee.trendSeries} compact />
            </section>

            <section className="nut-ma-panel">
              <div className="nut-card-head">
                <h2 className="nut-ma-serif-h2">Калории за 7 дней</h2>
                <span className="nut-status-pill">База {dashboard.targetKcal} ккал</span>
              </div>
              <div className="nut-ma-bars7" aria-label="Калории за 7 дней">
                {dashboard.last7Days.map((d) => (
                  <div key={d.date} className="nut-ma-bar7-col">
                    <div className="nut-ma-bar7-track">
                      <div className="nut-ma-bar7-fill" style={{ height: `${Math.min(100, (d.kcal / max7Kcal) * 100)}%` }} />
                    </div>
                    <span>{d.date.slice(8)}</span>
                  </div>
                ))}
              </div>
              {dashboard.checkIn.nextTargetKcal !== null &&
                Math.abs(Math.round(dashboard.checkIn.nextTargetKcal) - dashboard.targetKcal) >= 20 && (
                  <div className="nut-ma-checkin-box">
                    <p>
                      Чек-ин предлагает обновить базовую цель до <strong>{Math.round(dashboard.checkIn.nextTargetKcal)} ккал</strong> (
                      {Math.round(dashboard.checkIn.nextTargetKcal) - dashboard.targetKcal >= 0 ? "+" : ""}
                      {Math.round(dashboard.checkIn.nextTargetKcal) - dashboard.targetKcal}).
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleAcceptCheckIn(dashboard.checkIn.nextTargetKcal!)}
                      className="button primary nut-ma-full-btn"
                    >
                      <Check size={15} /> Принять {Math.round(dashboard.checkIn.nextTargetKcal)} ккал
                    </button>
                  </div>
                )}
            </section>
          </>
        )}

        {tab === "supplements" && dashboard && (
          <MiniAppSupplementsTab
            date={selectedDate ?? dashboard.today}
            supplements={dashboard.supplements ?? SupplementsStore.empty()}
            creatineWindow={dashboard.creatineWindow}
            busy={busyAction}
            onChangeSupplements={handleSaveSupplements}
          />
        )}

        {tab === "profile" && dashboard && (
          <div className="nut-prof-shell">
            {/* Compact Profile Overview Header + 4-Section Switcher */}
            <section className="nut-prof-hero">
              <div className="nut-prof-hero-top">
                <div>
                  <h2 className="nut-ma-serif-h2">{dashboard.account?.displayName ?? "Мой профиль"}</h2>
                  <p className="nut-ma-muted">
                    {dashboard.profile.weightKg} кг · {dashboard.profile.heightCm} см · {dashboard.profile.ageYears} лет
                    {dashboard.bodyAssessment ? ` · ИМТ ${dashboard.bodyAssessment.bmi.toFixed(1)}` : ""}
                  </p>
                </div>
                {isShadow ? (
                  <button
                    type="button"
                    className="nut-ma-account-pill is-unlinked"
                    onClick={() => setProfileSection("account")}
                  >
                    <Link2 size={12} /> Привязать
                  </button>
                ) : (
                  <span className="nut-tg-status">
                    <CheckCircle2 size={13} /> Тяга
                  </span>
                )}
              </div>

              <div className="nut-prof-tabs" role="tablist" aria-label="Разделы профиля">
                {(
                  [
                    { id: "strategy", label: "Стратегия" },
                    { id: "body", label: "Тело и сила" },
                    { id: "params", label: "Параметры" },
                    { id: "account", label: "Аккаунт" },
                  ] as const
                ).map((sec) => {
                  const selected = profileSection === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className={`nut-prof-tab${selected ? " is-active" : ""}`}
                      onClick={() => {
                        triggerHaptic("light");
                        setProfileSection(sec.id);
                      }}
                    >
                      {sec.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 1: 6-Strategy Nutrition Selector */}
            {profileSection === "strategy" && dashboard.bodyAssessment && (
              <div role="tabpanel" aria-label="Стратегия питания">
                <BodyAssessmentCard
                  assessment={dashboard.bodyAssessment}
                  activeGoal={profGoal}
                  busy={busyAction}
                  section="strategy"
                  onSelectGoal={(g) => void handleQuickGoalChange(g)}
                />
              </div>
            )}

            {/* Section 2: BMI / FFMI / Strength Context */}
            {profileSection === "body" && dashboard.bodyAssessment && (
              <div role="tabpanel" aria-label="Тело и сила">
                <BodyAssessmentCard
                  assessment={dashboard.bodyAssessment}
                  activeGoal={profGoal}
                  busy={busyAction}
                  section="assessment"
                  onSelectGoal={(g) => void handleQuickGoalChange(g)}
                />
              </div>
            )}

            {/* Section 3: Unified Body Parameters */}
            {profileSection === "params" && (
              <section className="nut-ma-panel" role="tabpanel" aria-label="Параметры профиля">
                <div className="nut-card-head">
                  <div>
                    <h2 className="nut-ma-serif-h2">Мои параметры</h2>
                    <p className="nut-ma-muted">Изменения сразу применяются и на сайте, и в боте</p>
                  </div>
                </div>

                <form onSubmit={handleSaveProfile} className="nut-ma-form-grid">
                  <div className="nut-ma-field nut-ma-full">
                    <span>Пол</span>
                    <div className="nut-seg-control" role="group" aria-label="Пол">
                      <button
                        type="button"
                        className={`nut-seg-btn${profSex === "male" ? " is-active" : ""}`}
                        onClick={() => setProfSex("male")}
                      >
                        Мужской
                      </button>
                      <button
                        type="button"
                        className={`nut-seg-btn${profSex === "female" ? " is-active" : ""}`}
                        onClick={() => setProfSex("female")}
                      >
                        Женский
                      </button>
                    </div>
                  </div>
                  <label className="nut-ma-field">
                    <span>Возраст, лет</span>
                    <input type="number" min={14} max={100} value={profAge} onChange={(e) => setProfAge(e.target.value)} className="nut-input" />
                  </label>
                  <label className="nut-ma-field">
                    <span>Рост, см</span>
                    <input type="number" min={120} max={240} value={profHeight} onChange={(e) => setProfHeight(e.target.value)} className="nut-input" />
                  </label>
                  <label className="nut-ma-field">
                    <span>Вес, кг</span>
                    <input type="text" inputMode="decimal" value={profWeight} onChange={(e) => setProfWeight(e.target.value)} className="nut-input" />
                  </label>
                  <label className="nut-ma-field">
                    <span>Тренировок/нед</span>
                    <input type="text" inputMode="decimal" value={profSessions} onChange={(e) => setProfSessions(e.target.value)} className="nut-input" />
                  </label>
                  <label className="nut-ma-field nut-ma-full">
                    <span>Бытовая активность (NEAT)</span>
                    <select value={profNeat} onChange={(e) => setProfNeat(e.target.value as NeatLevel)} className="nut-input">
                      {NEAT_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="nut-check-inline nut-ma-full">
                    <input
                      type="checkbox"
                      checked={profCarbCycling}
                      onChange={(e) => setProfCarbCycling(e.target.checked)}
                    />
                    <span>Углеводное чередование под дни тренировок</span>
                  </label>
                  <label className="nut-ma-field nut-ma-full">
                    <span>Своя цель ккал (пусто = авторасчёт: {dashboard.targetKcal} ккал)</span>
                    <input
                      type="number"
                      placeholder={`Авто: ${dashboard.targetKcal}`}
                      value={profTargetKcal}
                      onChange={(e) => setProfTargetKcal(e.target.value)}
                      className="nut-input"
                    />
                  </label>
                  <button type="submit" disabled={busyAction} className="button primary nut-ma-full nut-ma-full-btn">
                    <Check size={15} /> Сохранить везде и пересчитать
                  </button>
                </form>
              </section>
            )}

            {/* Section 4: Connected Main Tyaga Account */}
            {profileSection === "account" && (
              <section className="nut-ma-panel nut-ma-account-card" role="tabpanel" aria-label="Аккаунт Тяги">
                <div className="nut-card-head">
                  <h2 className="nut-ma-serif-h2">Аккаунт «Тяги»</h2>
                  {!isShadow && (
                    <span className="nut-tg-status">
                      <CheckCircle2 size={14} /> Синхронизирован
                    </span>
                  )}
                </div>

                {!isShadow ? (
                  <>
                    <div className="nut-ma-linked-info">
                      <strong>{dashboard.account?.displayName}</strong>
                      <span>{dashboard.account?.email}</span>
                      <small>
                        Рост, вес ({dashboard.profile.weightKg} кг), возраст, добавки и тренировки едины на сайте и в Telegram.
                      </small>
                    </div>
                    <div className="nut-ma-quick-actions">
                      <button type="button" onClick={handleOpenWebAnalytics} className="button secondary nut-btn-sm">
                        <ExternalLink size={14} /> Аналитика на сайте
                      </button>
                      <button
                        type="button"
                        disabled={linkBusy}
                        onClick={() => void handleUnlinkTelegram()}
                        className="nut-chip"
                      >
                        <Unlink size={13} /> Отвязать / сменить
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="nut-ma-muted">
                      Сейчас открыт временный профиль Telegram. Подключи свой основной аккаунт «Тяги», чтобы подтянуть
                      параметры, вес и тренировки и объединить дневник без потерь:
                    </p>
                    <div className="nut-chip-row">
                      <button
                        type="button"
                        className={`nut-chip${linkMode === "credentials" ? " is-active" : ""}`}
                        onClick={() => setLinkMode("credentials")}
                      >
                        Почта и пароль «Тяги»
                      </button>
                      <button
                        type="button"
                        className={`nut-chip${linkMode === "code" ? " is-active" : ""}`}
                        onClick={() => setLinkMode("code")}
                      >
                        6-значный код с сайта
                      </button>
                    </div>

                    {linkMode === "credentials" ? (
                      <form onSubmit={(e) => void handleLinkByCredentials(e)} className="nut-ma-link-form">
                        <input
                          type="email"
                          required
                          autoComplete="username"
                          placeholder="Почта от аккаунта «Тяги»"
                          value={linkEmail}
                          onChange={(e) => setLinkEmail(e.target.value)}
                          className="nut-input"
                        />
                        <input
                          type="password"
                          required
                          minLength={10}
                          autoComplete="current-password"
                          placeholder="Пароль"
                          value={linkPassword}
                          onChange={(e) => setLinkPassword(e.target.value)}
                          className="nut-input"
                        />
                        <button type="submit" disabled={linkBusy} className="button primary nut-ma-full-btn">
                          <Link2 size={15} />
                          {linkBusy ? "Подключаю…" : "Привязать к моему аккаунту"}
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={(e) => void handleLinkByCode(e)} className="nut-ma-link-form">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={8}
                          required
                          placeholder="6 цифр из раздела «Питание» на сайте"
                          value={linkCode}
                          onChange={(e) => setLinkCode(e.target.value)}
                          className="nut-input"
                        />
                        <button type="submit" disabled={linkBusy} className="button primary nut-ma-full-btn">
                          <Check size={15} />
                          {linkBusy ? "Проверяю код…" : "Подключить по коду"}
                        </button>
                      </form>
                    )}
                  </>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      <nav className="nut-ma-tabbar is-five" aria-label="Разделы трекера">
        <button type="button" onClick={() => setTab("diary")} className={`nut-ma-tab${tab === "diary" ? " is-active" : ""}`}>
          <Utensils size={18} />
          <span>Дневник</span>
        </button>
        <button type="button" onClick={() => setTab("chat")} className={`nut-ma-tab${tab === "chat" ? " is-active" : ""}`}>
          <MessageSquareText size={18} />
          <span>ИИ-чат</span>
        </button>
        <button type="button" onClick={() => setTab("weight")} className={`nut-ma-tab${tab === "weight" ? " is-active" : ""}`}>
          <Scale size={18} />
          <span>Вес тела</span>
        </button>
        <button type="button" onClick={() => setTab("supplements")} className={`nut-ma-tab${tab === "supplements" ? " is-active" : ""}`}>
          <span className="nut-ma-tab-icon">
            <Pill size={18} />
            {supTotalCount > 0 && supDoneCount < supTotalCount && <i className="nut-ma-tab-dot" aria-hidden="true" />}
          </span>
          <span>Добавки</span>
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
          initialFile={photoInitialFile}
          onClose={() => {
            getTelegramWebApp()?.enableVerticalSwipes?.();
            getTelegramWebApp()?.disableClosingConfirmation?.();
            setPhotoSheetOpen(false);
            setPhotoInitialFile(null);
          }}
          onCommitted={() => {
            getTelegramWebApp()?.enableVerticalSwipes?.();
            getTelegramWebApp()?.disableClosingConfirmation?.();
            setPhotoSheetOpen(false);
            setPhotoInitialFile(null);
            triggerHaptic("success");
            flash("Блюдо сохранено");
            void loadDashboard(selectedDate);
          }}
        />
      )}
    </div>
  );
}
