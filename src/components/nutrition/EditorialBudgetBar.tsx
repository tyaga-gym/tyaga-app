import { useState } from "react";
import { ChevronDown, Info, ShieldAlert } from "lucide-react";
import type { DupDayType } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import { DAY_TYPE_META } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";

export interface EditorialBudgetBarProps {
  consumedKcal: number;
  targetKcal: number;
  weeklyBaseKcal?: number;
  sigmaKcalDay?: number;
  dayType: DupDayType;
  proteinG: number;
  proteinTargetG: number;
  fatG: number;
  fatTargetG: number;
  carbsG: number;
  carbsTargetG: number;
  fiberG?: number;
  fiberTargetG?: number;
  redsFloorActive?: boolean;
  redsNoticeRu?: string | null;
  explanationRu?: string | null;
  displayMode: "remaining" | "consumed";
  onToggleDisplayMode: () => void;
  onChangeDayType?: (next: DupDayType) => void;
  compact?: boolean;
}

const DAY_ORDER: DupDayType[] = ["legs", "pull", "push", "rest", "deload"];

/**
 * Editorial linear calorie & macro budget bar (Spec §1.2):
 *   - ZERO rings, ZERO guilt red warnings
 *   - 120% Overrun Runway with 1.5px 100% tick at 83.3%
 *   - Diagonal uncertainty hatching from E - 1.28σ to E + 1.28σ + 2px median tick
 *   - 4px Protein / Fat / Carbs / Fiber micro-bars
 */
export function EditorialBudgetBar({
  consumedKcal,
  targetKcal,
  weeklyBaseKcal,
  sigmaKcalDay = 0,
  dayType,
  proteinG,
  proteinTargetG,
  fatG,
  fatTargetG,
  carbsG,
  carbsTargetG,
  fiberG = 0,
  fiberTargetG = 30,
  redsFloorActive = false,
  redsNoticeRu,
  explanationRu,
  displayMode,
  onToggleDisplayMode,
  onChangeDayType,
  compact = false,
}: EditorialBudgetBarProps) {
  const [showSigmaTip, setShowSigmaTip] = useState(false);
  const [showDayMenu, setShowDayMenu] = useState(false);

  const safeTarget = Math.max(800, Math.round(targetKcal));
  const runwayMax = Math.max(safeTarget * 1.2, consumedKcal + sigmaKcalDay * 1.28, safeTarget * 1.2);
  const targetTickPct = Math.min(96, (safeTarget / runwayMax) * 100);
  const consumedPct = Math.min(100, (Math.max(0, consumedKcal) / runwayMax) * 100);
  const lowBoundPct = Math.min(100, (Math.max(0, consumedKcal - sigmaKcalDay * 1.28) / runwayMax) * 100);
  const highBoundPct = Math.min(100, (Math.max(0, consumedKcal + sigmaKcalDay * 1.28) / runwayMax) * 100);
  const isOver = consumedKcal > safeTarget;
  const remaining = Math.round(safeTarget - consumedKcal);
  const overBy = Math.round(consumedKcal - safeTarget);
  const showUncertainty = sigmaKcalDay > 75 && consumedKcal > 0;
  const meta = DAY_TYPE_META[dayType];

  const mainLabel =
    displayMode === "remaining"
      ? remaining >= 0
        ? "Осталось"
        : "Сверх плана"
      : "Съедено";
  const mainValue =
    displayMode === "remaining"
      ? remaining >= 0
        ? Math.round(remaining)
        : Math.round(overBy)
      : Math.round(consumedKcal);
  const prefix = consumedKcal > 0 && showUncertainty && displayMode === "consumed" ? "~" : "";

  const macros = [
    { id: "protein", label: "Белки", val: Math.round(proteinG), target: Math.max(1, Math.round(proteinTargetG)), cls: "nut-mbar-protein" },
    { id: "fat", label: "Жиры", val: Math.round(fatG), target: Math.max(1, Math.round(fatTargetG)), cls: "nut-mbar-fat" },
    { id: "carbs", label: "Углеводы", val: Math.round(carbsG), target: Math.max(1, Math.round(carbsTargetG)), cls: "nut-mbar-carbs" },
    { id: "fiber", label: "Клетчатка", val: Math.round(fiberG), target: Math.max(1, Math.round(fiberTargetG)), cls: "nut-mbar-fiber" },
  ];

  const baseDiff = weeklyBaseKcal ? Math.round(safeTarget - weeklyBaseKcal) : 0;

  return (
    <section className={`nut-eb-card${compact ? " is-compact" : ""}`} aria-label="Бюджет дня и БЖУ">
      <div className="nut-eb-top">
        <button
          type="button"
          className="nut-eb-kpi-btn"
          onClick={onToggleDisplayMode}
          title="Нажми, чтобы переключить «Осталось / Съедено»"
        >
          <span className="nut-eb-kpi-label">{mainLabel}</span>
          <span className="nut-eb-kpi-row">
            <strong className="nut-eb-kpi-num">
              {prefix}
              {mainValue}
              <span className="nut-eb-unit"> ккал</span>
            </strong>
            {showUncertainty && (
              <span className="nut-eb-sigma">±{Math.round(sigmaKcalDay)}</span>
            )}
          </span>
        </button>

        <div className="nut-eb-meta-right">
          <button
            type="button"
            className="nut-eb-day-pill"
            onClick={() => setShowDayMenu((v) => !v)}
            aria-expanded={showDayMenu}
          >
            <span>
              {meta.shortRu}
              {meta.modifierPct !== 0
                ? ` ${meta.modifierPct > 0 ? `+${meta.modifierPct}` : meta.modifierPct}%`
                : ""}
            </span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
          {showUncertainty && (
            <button
              type="button"
              className="nut-eb-info-btn"
              onClick={() => setShowSigmaTip((v) => !v)}
              aria-label="Как считается диапазон точности"
            >
              <Info size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {!compact && weeklyBaseKcal && (
        <p className="nut-eb-formula">
          База недели {Math.round(weeklyBaseKcal)} ккал
          {baseDiff !== 0 ? ` → ${baseDiff > 0 ? `+${baseDiff}` : baseDiff} · ${meta.labelRu}` : ` · ${meta.labelRu}`}
          {` → цель ${safeTarget} ккал`}
        </p>
      )}

      {showSigmaTip && (
        <p className="nut-eb-tip">
          Диапазон ±{Math.round(sigmaKcalDay)} ккал отражает долю фото-оценок и бытовых мер за день.
          Ответ на 1–2 уточняющих вопроса после фото сужает коридор и точнее калибрует реальный расход TDEE.
        </p>
      )}

      {showDayMenu && (
        <div className="nut-eb-day-popover" role="region" aria-label="Тип тренировочного дня">
          <p className="nut-eb-explanation">
            {explanationRu ||
              (meta.modifierPct > 0
                ? `${meta.labelRu}: углеводы увеличены на +${meta.modifierPct}% под тренировку, белок и жиры стабильны.`
                : meta.modifierPct < 0
                  ? `${meta.labelRu}: углеводы снижены на ${Math.abs(meta.modifierPct)}%, чтобы компенсировать прибавку в тренировочные дни.`
                  : `${meta.labelRu}: базовый дневной бюджет без смещения углеводов.`)}
          </p>
          {onChangeDayType && (
            <div className="nut-eb-day-chips">
              {DAY_ORDER.map((dt) => (
                <button
                  key={dt}
                  type="button"
                  className={`nut-chip${dt === dayType ? " is-active" : ""}`}
                  aria-pressed={dt === dayType}
                  onClick={() => {
                    onChangeDayType(dt);
                    setShowDayMenu(false);
                  }}
                >
                  {DAY_TYPE_META[dt].shortRu}
                  {DAY_TYPE_META[dt].modifierPct !== 0
                    ? ` ${DAY_TYPE_META[dt].modifierPct > 0 ? "+" : ""}${DAY_TYPE_META[dt].modifierPct}%`
                    : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Overrun Runway Linear Bar (8px, zero guilt red!) */}
      <div
        className={`nut-runway${compact ? " is-compact" : ""}`}
        role="progressbar"
        aria-valuenow={Math.round(consumedKcal)}
        aria-valuemin={0}
        aria-valuemax={safeTarget}
        aria-label={`Съедено ${Math.round(consumedKcal)} из ${safeTarget} ккал`}
      >
        <div className="nut-runway-track">
          {/* Primary fill up to min(lower bound, 100% target) */}
          <div
            className="nut-runway-fill"
            style={{ width: `${Math.min(showUncertainty ? lowBoundPct : consumedPct, targetTickPct)}%` }}
          />
          {/* Calm amber overrun past 100% target tick */}
          {isOver && (
            <div
              className="nut-runway-over"
              style={{
                left: `${targetTickPct}%`,
                width: `${Math.max(0, consumedPct - targetTickPct)}%`,
              }}
            />
          )}
          {/* Diagonal uncertainty hatch for photo days */}
          {showUncertainty && highBoundPct > lowBoundPct && (
            <div
              className="nut-runway-hatch"
              style={{
                left: `${lowBoundPct}%`,
                width: `${Math.max(1, highBoundPct - lowBoundPct)}%`,
              }}
            />
          )}
          {/* 100% target tick */}
          <span
            className="nut-runway-tick"
            style={{ left: `${targetTickPct}%` }}
            title={`План дня: ${safeTarget} ккал`}
          />
          {/* Median marker when uncertainty shown */}
          {showUncertainty && (
            <span className="nut-runway-median" style={{ left: `${consumedPct}%` }} />
          )}
        </div>
      </div>

      <div className="nut-eb-subline">
        <span>
          {isOver
            ? `+${overBy} ккал сверх плана дня`
            : remaining > 0
              ? `План ${safeTarget} · осталось ${remaining} ккал`
              : `План ${safeTarget} ккал выполнен`}
        </span>
      </div>

      {redsFloorActive && redsNoticeRu && (
        <p className="nut-eb-reds">
          <ShieldAlert size={14} aria-hidden="true" />
          <span>{redsNoticeRu}</span>
        </p>
      )}

      {!compact && (
        <div className="nut-mbar-grid">
          {macros.map((m) => {
            const pct = Math.min(100, (m.val / m.target) * 100);
            return (
              <div key={m.id} className="nut-mbar-item">
                <div className="nut-mbar-head">
                  <span className="nut-mbar-label">{m.label}</span>
                  <span className="nut-mbar-val">
                    {m.val}
                    <span className="nut-mbar-target">/{m.target}г</span>
                  </span>
                </div>
                <div className="nut-mbar-track">
                  <div className={`nut-mbar-fill ${m.cls}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
