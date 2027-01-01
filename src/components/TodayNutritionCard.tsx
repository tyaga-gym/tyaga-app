import "../styles/progress/nutrition-v5.css";
import { useEffect, useState } from "react";
import { ArrowRight, Camera, Plus } from "lucide-react";
import type { DupDayType } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import { DAY_TYPE_META } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import { NutritionApiV2 } from "../services/NutritionApiV2";
import { api } from "../services/ApiClient";

interface TodayNutritionCardProps {
  today: string;
  onOpenNutrition: (autoPhoto?: boolean) => void;
}

/**
 * Compact <=20% viewport editorial Nutrition summary card on the "Сегодня" screen (Spec §1.1).
 * Shows ONLY 4 calm elements: day-type context, tappable Осталось/Съедено + protein,
 * 6px linear runway bar, and 2 pill buttons (+ Еда / 📷 Фото).
 */
export function TodayNutritionCard({ today, onOpenNutrition }: TodayNutritionCardProps) {
  const [displayMode, setDisplayMode] = useState<"remaining" | "consumed">(() => {
    try {
      return localStorage.getItem("tyaga_nut_display_mode") === "consumed" ? "consumed" : "remaining";
    } catch {
      return "remaining";
    }
  });
  const [summary, setSummary] = useState<{
    kcal: number;
    targetKcal: number;
    sigmaKcal: number;
    proteinG: number;
    proteinTargetG: number;
    dayType: DupDayType;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{
      trainingDayType?: DupDayType;
      targetKcal?: number;
      macroTargets?: { targetKcal?: number; proteinG?: number };
      budget?: { finalTargetKcal?: number; targetMacros?: { proteinG?: number } };
      dailyLog?: { totals?: { kcal?: number; proteinG?: number }; sigmaKcalDay?: number } | null;
    }>(`/api/v2/nutrition/dashboard?date=${encodeURIComponent(today)}`, "GET")
      .then((res) => {
        if (cancelled) return;
        setSummary({
          kcal: res.dailyLog?.totals?.kcal ?? 0,
          targetKcal: res.budget?.finalTargetKcal ?? res.macroTargets?.targetKcal ?? res.targetKcal ?? 2300,
          sigmaKcal: res.dailyLog?.sigmaKcalDay ?? 0,
          proteinG: res.dailyLog?.totals?.proteinG ?? 0,
          proteinTargetG: res.budget?.targetMacros?.proteinG ?? res.macroTargets?.proteinG ?? 150,
          dayType: res.trainingDayType ?? "push",
        });
      })
      .catch(() => {
        // Offline / first launch fallback — stays calm without error banner
      });
    return () => {
      cancelled = true;
    };
  }, [today]);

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

  const kcal = summary?.kcal ?? 0;
  const target = Math.max(800, summary?.targetKcal ?? 2300);
  const sigma = summary?.sigmaKcal ?? 0;
  const remKcal = Math.round(target - kcal);
  const remProt = Math.max(0, Math.round((summary?.proteinTargetG ?? 150) - (summary?.proteinG ?? 0)));
  const dayType = summary?.dayType ?? "push";
  const meta = DAY_TYPE_META[dayType];
  const pct = Math.min(100, (kcal / (target * 1.2)) * 100);
  const tickPct = (target / (target * 1.2)) * 100;
  const isOver = kcal > target;

  return (
    <section className="nut-today-card" aria-label="Сводка питания за сегодня">
      <div className="nut-today-head">
        <span className="nut-today-context">
          {meta.labelRu}
          {meta.modifierPct !== 0
            ? ` · ${meta.modifierPct > 0 ? `+${meta.modifierPct}` : meta.modifierPct}% углеводов`
            : ""}
        </span>
        <button type="button" className="nut-today-link" onClick={() => onOpenNutrition(false)}>
          Дневник <ArrowRight size={13} aria-hidden="true" />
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
        <button type="button" className="nut-btn-primary nut-btn-sm" onClick={() => onOpenNutrition(false)}>
          <Plus size={14} /> Еда
        </button>
        <button type="button" className="nut-btn-secondary nut-btn-sm" onClick={() => onOpenNutrition(true)}>
          <Camera size={14} /> Фото
        </button>
      </div>
    </section>
  );
}
