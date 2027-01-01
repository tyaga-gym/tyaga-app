import "../styles/progress/nutrition-v5.css";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CalendarOff, ExternalLink, Flame, RotateCcw } from "lucide-react";
import type { DupDayType } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import { DAY_TYPE_META } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import { NutritionApiV2 } from "../services/NutritionApiV2";
import type { MiniAppDashboard } from "../services/MiniAppClient";
import { api } from "../services/ApiClient";

interface TodayNutritionCardProps {
  today: string;
  onOpenNutrition: () => void;
}

/**
 * Refined Tyaga Atelier Nutrition & Training-Day summary card on "Сегодня":
 *   - Automatically shows today's detected workout boost (+kcal) or rest day
 *   - 1-tap "Отменить тренировку" / "Вернуть" right from the home screen
 *   - Tappable Осталось/Съедено + protein + 6px Overrun Runway bar
 *   - Clean links: Analytics hub on site + Food logging strictly via @TyagaFitBot
 */
export function TodayNutritionCard({ today, onOpenNutrition }: TodayNutritionCardProps) {
  const [displayMode, setDisplayMode] = useState<"remaining" | "consumed">(() => {
    try {
      return localStorage.getItem("tyaga_nut_display_mode") === "consumed" ? "consumed" : "remaining";
    } catch {
      return "remaining";
    }
  });
  const [dash, setDash] = useState<MiniAppDashboard | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<MiniAppDashboard>(`/api/v2/nutrition/dashboard?date=${encodeURIComponent(today)}`, "GET");
      setDash(res);
    } catch {
      // Offline / first launch fallback — stays calm without error banner
    }
  }, [today]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleMode = () => {
    const next = displayMode === "remaining" ? "consumed" : "remaining";
    setDisplayMode(next);
    try {
      localStorage.setItem("tyaga_nut_display_mode", next);
    } catch {
      // ignore
    }
    void NutritionApiV2.saveUiPrefs({ kcalDisplayMode: next }).catch(() => {});
  };

  const handleCancelWorkout = async () => {
    setBusy(true);
    try {
      await NutritionApiV2.saveDayTypeOverride(today, "rest", "workout_cancelled");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreWorkout = async () => {
    setBusy(true);
    try {
      await NutritionApiV2.restoreDayTypeAuto(today);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const kcal = dash?.dailyLog?.totals?.kcal ?? 0;
  const target = Math.max(800, dash?.budget?.finalTargetKcal ?? dash?.macroTargets?.targetKcal ?? dash?.targetKcal ?? 2300);
  const sigma = dash?.dailyLog?.sigmaKcalDay ?? 0;
  const remKcal = Math.round(target - kcal);
  const protCur = dash?.dailyLog?.totals?.proteinG ?? 0;
  const protTarget = dash?.budget?.targetMacros.proteinG ?? dash?.macroTargets?.proteinG ?? 150;
  const remProt = Math.max(0, Math.round(protTarget - protCur));
  const dayType: DupDayType = dash?.trainingDayType ?? "push";
  const meta = DAY_TYPE_META[dayType];
  const wk = dash?.todayWorkout;
  const pct = Math.min(100, (kcal / (target * 1.2)) * 100);
  const tickPct = (target / (target * 1.2)) * 100;
  const isOver = kcal > target;

  return (
    <section className="nut-today-card" aria-label="Сводка питания за сегодня">
      <div className="nut-today-head">
        <span className="nut-today-context">
          {dayType !== "rest" ? <Flame size={13} aria-hidden="true" /> : null}
          {wk?.name && dayType !== "rest"
            ? `${meta.shortRu} · ${wk.name}`
            : meta.labelRu}
          {meta.modifierPct !== 0
            ? ` (${meta.modifierPct > 0 ? `+${meta.modifierPct}` : meta.modifierPct}%)`
            : ""}
        </span>
        <button type="button" className="nut-today-link" onClick={onOpenNutrition}>
          Аналитика <ArrowRight size={13} aria-hidden="true" />
        </button>
      </div>

      <button type="button" className="nut-today-kpi" onClick={toggleMode}>
        <strong>
          {displayMode === "remaining"
            ? remKcal >= 0
              ? `Осталось ${remKcal} ккал`
              : `Сверх плана ${Math.abs(remKcal)} ккал`
            : `${sigma > 75 && kcal > 0 ? "~" : ""}${Math.round(kcal)} ккал`}
          {sigma > 75 && kcal > 0 ? <span className="nut-eb-sigma"> ±{Math.round(sigma)}</span> : null}
        </strong>
        <span className="nut-today-prot">Белок {remProt > 0 ? `ещё ${remProt} г` : "✓"}</span>
      </button>

      <div className="nut-runway is-compact" aria-hidden="true">
        <div className="nut-runway-track">
          <div className="nut-runway-fill" style={{ width: `${Math.min(pct, tickPct)}%` }} />
          {isOver && (
            <div className="nut-runway-over" style={{ left: `${tickPct}%`, width: `${Math.max(0, pct - tickPct)}%` }} />
          )}
          <span className="nut-runway-tick" style={{ left: `${tickPct}%` }} />
        </div>
      </div>

      <div className="nut-today-actions">
        <a
          href="https://t.me/TyagaFitBot"
          target="_blank"
          rel="noreferrer"
          className="button primary nut-btn-sm nut-today-tg-cta"
        >
          Записать в Telegram
          <ExternalLink size={13} aria-hidden="true" />
        </a>
        {wk && wk.activeDayType !== "rest" && wk.status !== "completed" && (
          <button
            type="button"
            disabled={busy}
            className="nut-chip"
            onClick={() => void handleCancelWorkout()}
          >
            <CalendarOff size={13} aria-hidden="true" />
            Отменить тренировку
          </button>
        )}
        {wk?.status === "cancelled" && (
          <button
            type="button"
            disabled={busy}
            className="nut-chip is-active"
            onClick={() => void handleRestoreWorkout()}
          >
            <RotateCcw size={13} aria-hidden="true" />
            Вернуть тренировку
          </button>
        )}
      </div>
    </section>
  );
}
