// Telegram Mini App client helper:
//   - Reads initData from window.Telegram.WebApp.initData OR URL hash (tgWebAppData=...)
//   - Authenticates against POST /api/v2/telegram/miniapp/auth (auto-creates shadow account)
//   - Persists 64-hex sessionToken in memory + sessionStorage and sends Authorization: Bearer
//   - Syncs Telegram theme, calls ready()/expand(), exposes safe haptic feedback
//   - Compresses camera/gallery photos via <canvas> to fit safely under the API body cap.

import type {
  DailyNutritionAggregate,
  DayCompletionStatus,
  FoodEntry,
  MealSlot,
} from "@tyaga-app/core/domain/NutritionVerifier";
import type { DupDayType, GoalMode, NeatLevel, TrendWeightPoint } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import type { BodyAssessment, DynamicDayBudget } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import type { CreatineWindowDetection, SupplementsState } from "@tyaga-app/core/domain/Supplements";
import { applyColorScheme } from "../lib/colorScheme";

export interface TelegramWebAppLike {
  initData?: string;
  version?: string;
  colorScheme?: "light" | "dark";
  isFullscreen?: boolean;
  ready?: () => void;
  expand?: () => void;
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
  close?: () => void;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  openLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred?: (style: "light" | "medium" | "heavy") => void;
    notificationOccurred?: (type: "success" | "warning" | "error") => void;
    selectionChanged?: () => void;
  };
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
}

/** Always opens in Telegram's native closeable sheet (never forces fullscreen trap). */
export function shouldSkipTelegramFullscreen(_userAgent?: string): boolean {
  return true;
}

/** Applies Tyaga Atelier Warm Paper / Warm Obsidian chrome in a normal closeable Telegram sheet. */
export function configureTelegramNativeChrome(wa = getTelegramWebApp()): void {
  if (!wa) return;
  try {
    wa.ready?.();
    if (wa.isFullscreen && typeof wa.exitFullscreen === "function") {
      try {
        wa.exitFullscreen();
      } catch {
        // Ignore on clients without exitFullscreen
      }
    }
    wa.expand?.();
    const isDark = wa.colorScheme === "dark";
    wa.setHeaderColor?.(isDark ? "#0f0f0d" : "#f6f2ea");
    wa.setBackgroundColor?.(isDark ? "#0f0f0d" : "#f6f2ea");
    wa.setBottomBarColor?.(isDark ? "#151513" : "#ede8dd");
  } catch {
    // Graceful fallback on older Telegram clients
  }
}

export interface TodayWorkoutContext {
  status: "completed" | "planned" | "cancelled" | "manual_training" | "rest";
  name: string | null;
  autoDayType: DupDayType;
  activeDayType: DupDayType;
  overridden: boolean;
  exercisesCount: number;
  plannedSets: number;
  kcalDeltaFromRest: number;
  trainingKcalIfActive: number;
  restKcalIfCancelled: number;
  coachingTipRu: string;
}

export interface MiniAppDashboard {
  date: string;
  today: string;
  timeZone: string;
  trainingDayType: DupDayType;
  dayTypeOverridden?: boolean;
  todayWorkout?: TodayWorkoutContext;
  targetKcal: number;
  macroTargets: {
    targetKcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    fiberG?: number;
  };
  budget?: DynamicDayBudget;
  bodyAssessment?: BodyAssessment;
  supplements?: SupplementsState;
  supplementsSummary?: {
    total: number;
    taken: number;
    percent: number;
    streak: number;
    stackCount: number;
  };
  creatineWindow?: CreatineWindowDetection;
  account?: {
    id: string;
    displayName: string;
    email: string | null;
    isShadowAccount: boolean;
    telegramUsername: string | null;
  };
  profileSync?: {
    weightFromMainTyaga: boolean;
    latestWeighInKg: number | null;
    latestWeighInDate: string | null;
    recentWorkoutsPerWeek: number;
  };
  dailyLog: DailyNutritionAggregate | null;
  entries: FoodEntry[];
  recentFoods: Array<{ name: string; count: number; entry: FoodEntry }>;
  profile: {
    sex: "male" | "female";
    ageYears: number;
    heightCm: number;
    weightKg: number;
    neatLevel: NeatLevel;
    weeklyTrainingSessions: number;
    goalMode: GoalMode;
    carbCyclingEnabled?: boolean;
    currentTargetKcal: number;
    creatineStartDate: string | null;
    creatineStopDate: string | null;
  };
  tdee: {
    mode: "pro" | "lite";
    status: string;
    priorTdeeKcal: number;
    adaptiveTdeeKcal: number;
    uncertaintySdKcal: number | null;
    confidence: number;
    trendWeightKg: number;
    metabolicTrendWeightKg: number;
    rateKgPerWeek: number;
    ratePctPerWeek: number;
    trendSeries: Array<{ date: string; rawKg: number; metabolicTrendKg: number; isOutlier: boolean }>;
  };
  checkIn: {
    mode: "pro" | "lite";
    nextTargetKcal: number | null;
    kcalDeltaHint?: number | null;
    dietBreakRecommended: boolean;
    adjustmentReason: string;
  };
  recentWeights: Array<{ date: string; weightKg: number }>;
  last7Days: Array<{ date: string; kcal: number; proteinG: number; dayStatus: string }>;
}

const SESSION_KEY = "tyaga:tg-miniapp-session";

export function getTelegramWebApp(): TelegramWebAppLike | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Telegram?: { WebApp?: TelegramWebAppLike } }).Telegram?.WebApp;
}

/** Reads Telegram initData either from the SDK object or directly from #tgWebAppData=... */
export function readTelegramInitData(): string | null {
  if (typeof window === "undefined") return null;
  const fromSdk = getTelegramWebApp()?.initData?.trim();
  if (fromSdk) return fromSdk;

  const rawHash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
  if (rawHash) {
    const hashParams = new URLSearchParams(rawHash);
    const fromHash = hashParams.get("tgWebAppData")?.trim();
    if (fromHash) return fromHash;
  }
  const searchParams = new URLSearchParams(window.location.search);
  const fromSearch = searchParams.get("tgWebAppData")?.trim();
  return fromSearch || null;
}

export function triggerHaptic(type: "light" | "medium" | "success" | "error"): void {
  const hf = getTelegramWebApp()?.HapticFeedback;
  if (!hf) return;
  try {
    if (type === "success" || type === "error") hf.notificationOccurred?.(type);
    else hf.impactOccurred?.(type);
  } catch {
    // Ignore on unsupported clients
  }
}

export function syncTelegramColorScheme(): void {
  const wa = getTelegramWebApp();
  const scheme = wa?.colorScheme;
  if (!scheme) return;
  applyColorScheme(scheme, false);
  document.documentElement.classList.remove("light", "dark");
  document.documentElement.classList.add(scheme);
}

/** Compresses a File/Blob into a JPEG base64 string (<= ~250 KB) safe for Worker JSON limits. */
export async function compressImageToBase64(
  file: Blob,
  maxDim = 960,
  quality = 0.78,
): Promise<{ base64: string; mimeType: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Не удалось прочитать изображение"));
      el.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas недоступен");
    ctx.drawImage(img, 0, 0, width, height);
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length > 420_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.58);
    }
    const idx = dataUrl.indexOf(",");
    return { base64: idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl, mimeType: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export class MiniAppClient {
  private token: string | null = null;
  private accountId: string | null = null;

  constructor() {
    try {
      this.token = sessionStorage.getItem(SESSION_KEY);
    } catch {
      this.token = null;
    }
  }

  getAccountId() {
    return this.accountId;
  }

  hasToken() {
    return Boolean(this.token);
  }

  async authenticate(): Promise<{ ok: boolean; reason?: "no_init_data" | "auth_failed"; accountId?: string }> {
    const initData = readTelegramInitData();
    if (!initData) {
      // Allow PWA-cookie authenticated sessions to inspect Mini App directly
      const probe = await fetch("/api/v2/nutrition/dashboard");
      if (probe.ok) return { ok: true };
      return { ok: false, reason: "no_init_data" };
    }
    const res = await fetch("/api/v2/telegram/miniapp/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData }),
    });
    if (!res.ok) return { ok: false, reason: "auth_failed" };
    const data = (await res.json()) as { ok?: boolean; sessionToken?: string; accountId?: string };
    if (!data.sessionToken) return { ok: false, reason: "auth_failed" };
    this.token = data.sessionToken;
    this.accountId = data.accountId ?? null;
    try {
      sessionStorage.setItem(SESSION_KEY, data.sessionToken);
    } catch {
      // Private mode
    }
    return { ok: true, accountId: data.accountId };
  }

  getToken(): string | undefined {
    return this.token ?? undefined;
  }

  setSession(token: string, accountId?: string | null): void {
    this.token = token;
    if (accountId !== undefined) this.accountId = accountId;
    try {
      sessionStorage.setItem(SESSION_KEY, token);
    } catch {
      // Private mode
    }
  }

  clearSession(): void {
    this.token = null;
    this.accountId = null;
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Private mode
    }
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return this.token ? { ...extra, Authorization: `Bearer ${this.token}` } : extra;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = this.headers(
      init.body ? { "Content-Type": "application/json", ...(init.headers as Record<string, string> | undefined) } : (init.headers as Record<string, string> | undefined),
    );
    const res = await fetch(path, { ...init, headers });
    const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) {
      throw new Error(data.error || `Ошибка запроса (${res.status})`);
    }
    return data;
  }

  getDashboard(date?: string) {
    const qs = date ? `?date=${encodeURIComponent(date)}` : "";
    return this.request<MiniAppDashboard>(`/api/v2/nutrition/dashboard${qs}`);
  }

  quickLog(text: string, date: string, mealSlot?: MealSlot) {
    return this.request<{ entries: FoodEntry[]; dailyLog: DailyNutritionAggregate | null; usedAi: boolean }>(
      "/api/v2/nutrition/quick-log",
      { method: "POST", body: JSON.stringify({ text, date, mealSlot }) },
    );
  }

  photoLog(imageBase64: string, mimeType: string, date: string, mealSlot?: MealSlot, caption?: string) {
    return this.request<{
      imageKind: string;
      entries: FoodEntry[];
      dailyLog: DailyNutritionAggregate | null;
      message: string;
    }>("/api/v2/nutrition/photo-log", {
      method: "POST",
      body: JSON.stringify({ imageBase64, mimeType, date, mealSlot, caption }),
    });
  }

  addEntries(entries: FoodEntry[]) {
    return this.request<{ dailyLogs: DailyNutritionAggregate[] }>("/api/v2/nutrition/entries", {
      method: "POST",
      body: JSON.stringify({ entries }),
    });
  }

  scaleEntry(entryId: string, grams: number) {
    return this.request<{ entry: FoodEntry | null; dailyLog: DailyNutritionAggregate | null }>(
      `/api/v2/nutrition/entries/${encodeURIComponent(entryId)}`,
      { method: "PATCH", body: JSON.stringify({ grams }) },
    );
  }

  toggleEntryState(entryId: string) {
    return this.request<{ entry: FoodEntry | null; dailyLog: DailyNutritionAggregate | null }>(
      `/api/v2/nutrition/entries/${encodeURIComponent(entryId)}`,
      { method: "PATCH", body: JSON.stringify({ action: "toggle_state" }) },
    );
  }

  deleteEntry(entryId: string) {
    return this.request<{ dailyLogs: DailyNutritionAggregate[] }>(
      `/api/v2/nutrition/entries/${encodeURIComponent(entryId)}`,
      { method: "DELETE" },
    );
  }

  setDayStatus(date: string, status: DayCompletionStatus) {
    return this.request<{ dailyLog: DailyNutritionAggregate }>("/api/v2/nutrition/day-status", {
      method: "POST",
      body: JSON.stringify({ date, status }),
    });
  }

  repeatYesterday(date: string, mealSlot?: MealSlot) {
    return this.request<{ entries: FoodEntry[]; dailyLog: DailyNutritionAggregate | null }>(
      "/api/v2/nutrition/repeat-yesterday",
      { method: "POST", body: JSON.stringify({ date, mealSlot }) },
    );
  }

  logWeight(weightKg: number, date?: string) {
    return this.request<{ date: string; weightKg: number; latestTrend: TrendWeightPoint | null }>(
      "/api/v2/nutrition/weight",
      { method: "POST", body: JSON.stringify({ weightKg, date }) },
    );
  }

  updateProfile(patch: Record<string, unknown>) {
    return this.request<{ ok: boolean }>("/api/v2/nutrition/profile", {
      method: "PUT",
      body: JSON.stringify(patch),
    });
  }
}
