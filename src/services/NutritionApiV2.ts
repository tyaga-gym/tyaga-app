// Shared client API for Nutrition Flagship v2:
//   - 3-stage interactive photo sessions (with <=1280px Canvas JPEG compression)
//   - 5-block cross-domain analytics, day-type overrides, UI prefs
//   - Bidirectional Telegram auth/linking/handoff/merge/backup credentials

import type { DupDayType } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import type { CrossDomainNutritionAnalytics, DynamicDayBudget } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import type { MealSlot } from "@tyaga-app/core/domain/NutritionVerifier";
import type { ClarificationQuestion, PhotoDraftState } from "@tyaga-app/core/domain/PhotoAnalysisEngine";
import { api } from "./ApiClient";

export interface PhotoAnalyzeResponse {
  status: "reject_reshoot" | "front_pack_prompt" | "committed" | "awaiting_clarification";
  sessionId?: string;
  shortId?: string;
  reasonCode?: string;
  userMessageRu?: string;
  allowForcePhotoEstimate?: boolean;
  draft?: PhotoDraftState;
  questions?: ClarificationQuestion[];
  providerModel?: string;
  latencyMs: number;
}

export interface WebToTgLinkResponse {
  deepLink: string;
  shortCode: string;
  token: string;
  expiresAtMs: number;
}

export interface MergePreviewResponse {
  sourceUserId: string;
  targetUserId: string;
  snapshotHash: string;
  mergePlanToken: string;
  web: {
    workoutsCount: number;
    foodDaysCount: number;
    foodEntriesCount: number;
    weighInsCount: number;
    recipesCount: number;
    emailMasked: string;
  };
  telegram: {
    foodDaysCount: number;
    foodEntriesCount: number;
    weighInsCount: number;
    recipesCount: number;
  };
  overlappingDates: string[];
  hasConflict: boolean;
}

/** Client-side JPEG compression keeping long edge <= 1280px (~150-350 KB). */
export async function compressFoodPhotoFile(file: File): Promise<{ base64: string; mimeType: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });

  if (typeof Image === "undefined" || typeof document === "undefined") {
    return { base64: dataUrl, mimeType: file.type || "image/jpeg" };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Не удалось декодировать изображение"));
    el.src = dataUrl;
  });

  const maxSide = 1280;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxSide || h > maxSide) {
    if (w >= h) {
      h = Math.round((h * maxSide) / w);
      w = maxSide;
    } else {
      w = Math.round((w * maxSide) / h);
      h = maxSide;
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { base64: dataUrl, mimeType: file.type || "image/jpeg" };
  ctx.drawImage(img, 0, 0, w, h);
  const out = canvas.toDataURL("image/jpeg", 0.82);
  return { base64: out, mimeType: "image/jpeg" };
}

async function callJson<T>(
  path: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
  bearerToken?: string,
): Promise<T> {
  if (!bearerToken) return api<T>(path, method, body);
  const res = await fetch(path, {
    method,
    headers: {
      Authorization: `Bearer ${bearerToken}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const NutritionApiV2 = {
  analyzePhoto(
    input: {
      imageBase64: string;
      mimeType?: string;
      date: string;
      mealSlot: MealSlot;
      sourceSurface?: "web_pwa" | "mini_app";
      forceEstimate?: boolean;
    },
    bearerToken?: string,
  ) {
    return callJson<PhotoAnalyzeResponse>("/api/v2/nutrition/photo/analyze", "POST", input, bearerToken);
  },

  clarifyPhoto(sessionId: string, questionId: string, optionId: string, bearerToken?: string) {
    return callJson<{ ok: true; sessionId: string; shortId: string; draft: PhotoDraftState; questions: ClarificationQuestion[] }>(
      `/api/v2/nutrition/photo/sessions/${encodeURIComponent(sessionId)}/clarify`,
      "POST",
      { questionId, optionId },
      bearerToken,
    );
  },

  editPhotoIngredient(sessionId: string, index: number, patch: { grams?: number; remove?: boolean }, bearerToken?: string) {
    return callJson<{ ok: true; sessionId: string; shortId: string; draft: PhotoDraftState; questions: ClarificationQuestion[] }>(
      `/api/v2/nutrition/photo/sessions/${encodeURIComponent(sessionId)}/ingredient`,
      "PATCH",
      { index, ...patch },
      bearerToken,
    );
  },

  sendSecondFrame(sessionId: string, imageBase64: string, mimeType = "image/jpeg", bearerToken?: string) {
    return callJson<{ ok: true; sessionId: string; shortId: string; draft: PhotoDraftState; questions: ClarificationQuestion[] }>(
      `/api/v2/nutrition/photo/sessions/${encodeURIComponent(sessionId)}/second-frame`,
      "POST",
      { imageBase64, mimeType },
      bearerToken,
    );
  },

  commitPhotoSession(sessionId: string, mealSlot?: MealSlot, bearerToken?: string) {
    return callJson<{ ok: true }>(
      `/api/v2/nutrition/photo/sessions/${encodeURIComponent(sessionId)}/commit`,
      "POST",
      { mealSlot },
      bearerToken,
    );
  },

  fetchAnalytics(windowDays: 14 | 30 | 90 | 180 = 30) {
    return api<{
      analytics: CrossDomainNutritionAnalytics;
      baseBudget: DynamicDayBudget;
      uiPrefs: { kcalDisplayMode?: "remaining" | "consumed"; timingHintDismissed?: boolean };
    }>(`/api/v2/nutrition/analytics?window=${windowDays}`, "GET");
  },

  saveDayTypeOverride(date: string, dayType: DupDayType, reason = "user_confirmed", bearerToken?: string) {
    return callJson<{ ok: true; logDate: string; dayType: DupDayType }>(
      "/api/v2/nutrition/day-type-override",
      "POST",
      { date, dayType, reason },
      bearerToken,
    );
  },

  restoreDayTypeAuto(date: string, bearerToken?: string) {
    return callJson<{ ok: true; logDate: string; restored: boolean }>(
      "/api/v2/nutrition/day-type-override",
      "POST",
      { date, action: "restore" },
      bearerToken,
    );
  },

  saveSupplements(supplements: unknown, bearerToken?: string) {
    return callJson<{ ok: true; supplements: unknown }>(
      "/api/v2/nutrition/supplements",
      "PUT",
      { supplements },
      bearerToken,
    );
  },

  sendAiChat(
    input: {
      message: string;
      history?: Array<{ role: "user" | "assistant"; text: string }>;
      date?: string;
    },
    bearerToken?: string,
  ) {
    return callJson<{
      ok: true;
      replyRu: string;
      executedActions: Array<{ kind: string; labelRu: string }>;
      providerModel: string;
      dashboard?: unknown;
    }>("/api/v2/nutrition/ai-chat", "POST", input, bearerToken);
  },

  updateProfile(patch: Record<string, unknown>, bearerToken?: string) {
    return callJson<{ ok: true; targetKcal: number; goalMode: string }>(
      "/api/v2/nutrition/profile",
      "PUT",
      patch,
      bearerToken,
    );
  },

  linkByCredentials(email: string, password: string, bearerToken?: string) {
    return callJson<{
      ok: true;
      accountId: string;
      displayName: string;
      email: string;
      mergedEntries: number;
      sessionToken: string;
    }>("/api/v2/telegram/link-by-credentials", "POST", { email, password }, bearerToken);
  },

  linkByCode(code: string, bearerToken?: string) {
    return callJson<{
      ok: true;
      accountId: string;
      displayName: string;
      email: string;
      mergedEntries: number;
      sessionToken: string;
    }>("/api/v2/telegram/link-by-code", "POST", { code }, bearerToken);
  },

  unlinkTelegram(force = false, bearerToken?: string) {
    const qs = force ? "?force=1" : "";
    return callJson<{ ok: true }>(`/api/v2/telegram/link${qs}`, "DELETE", undefined, bearerToken);
  },

  saveUiPrefs(patch: Record<string, unknown>) {
    return api<{ ok: true; uiPrefs: Record<string, unknown> }>("/api/v2/nutrition/ui-prefs", "PATCH", patch);
  },

  createWebToTgLink() {
    return api<WebToTgLinkResponse>("/api/v2/telegram/link-token", "POST", {});
  },

  createMiniAppHandoff(bearerToken?: string) {
    return callJson<{ handoffUrl: string; expiresAtMs: number }>("/api/v2/telegram/handoff", "POST", {}, bearerToken);
  },

  previewMerge(sourceUserId: string) {
    return api<MergePreviewResponse>("/api/v2/account/merge/preview", "POST", { sourceUserId });
  },

  commitMerge(payload: { mergeId?: string; sourceUserId: string; snapshotHash: string; keepGoalFrom: "web" | "telegram" }) {
    return api<{ ok: true; mergedEntries: number }>("/api/v2/account/merge/commit", "POST", payload);
  },

  attachBackupCredentials(email: string, password: string) {
    return api<{ ok: true; recoveryCode: string }>("/api/v2/account/backup-credentials", "POST", { email, password });
  },

  getTelegramAuthConfig() {
    return api<{ botUsername: string; oidcEnabled: boolean; codeLoginEnabled: boolean }>("/api/auth/telegram/config", "GET");
  },

  startTelegramCodeLogin() {
    return api<{ shortCode: string; deepLink: string; expiresAtMs: number }>("/api/auth/telegram/code/start", "POST", {});
  },

  pollTelegramCodeLogin() {
    return api<{
      status: "pending" | "awaiting_confirm" | "confirmed" | "rejected" | "expired";
      profile?: { id: string; email: string; displayName: string; timeZone: string; bodyMassKg: number | null; revision: number; createdAt: string };
    }>("/api/auth/telegram/code/status", "GET");
  },

  exchangeHandoff(token: string) {
    return api<{
      ok: true;
      mode?: "signed_in" | "link_offer";
      shadowAccountId?: string;
      mergePreview?: MergePreviewResponse;
      profile?: { id: string; email: string; displayName: string; timeZone: string; bodyMassKg: number | null; revision: number; createdAt: string };
    }>("/api/auth/telegram/handoff", "POST", { token });
  },
};
