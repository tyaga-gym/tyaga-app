import { useState } from "react";
import { Activity, Info, Scale } from "lucide-react";
import type { UnifiedAthleteState } from "@tyaga-app/core/domain/UnifiedAthleteState";
import { BodyweightStrengthCouplingEngine } from "@tyaga-app/core/domain/BodyweightStrengthCoupling";

const fmtSignedPct = (val: number | null, suffix = "%") => {
  if (val === null) return "—";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}${suffix}`;
};

/**
 * Спокойная карточка связки «Вес тела × Тренировки» (только аналитика и мягкие подсказки,
 * без автоматического изменения рабочих весов или калорий).
 */
export function BodyweightStrengthCard({ state }: { state: UnifiedAthleteState }) {
  const [horizon, setHorizon] = useState<"short" | "long">("short");
  const { coupling, trainingLevel } = state.energy;
  const active = horizon === "long" ? coupling.longTerm : coupling.shortTerm;
  const copy = BodyweightStrengthCouplingEngine.describeQuadrant(active, trainingLevel);
  const hasWaterMask = state.confounders.creatineMaskActive || state.confounders.edemaWaterMaskActive;

  const toneClass =
    active.quadrant === "Q6_optimal_cut" ||
    active.quadrant === "Q1_recomp_or_neural" ||
    active.quadrant === "Q9_lean_bulk"
      ? "is-good"
      : active.quadrant === "Q8_ffm_or_reds_risk" ||
          active.quadrant === "Q10_excess_fat_gain" ||
          active.quadrant === "Q4_accumulated_fatigue"
        ? "is-warn"
        : "is-neutral";

  return (
    <section className={`tel-card bw-coupling-card ${toneClass}`} aria-label="Связка веса тела и тренировок">
      <div className="tel-card-head">
        <h3>
          <Scale size={15} aria-hidden="true" />
          Вес тела и тренировки
        </h3>
        <div className="bw-coupling-switch" role="group" aria-label="Горизонт анализа">
          <button
            type="button"
            className={horizon === "short" ? "is-active" : undefined}
            aria-pressed={horizon === "short"}
            onClick={() => setHorizon("short")}
          >
            6 нед.
          </button>
          <button
            type="button"
            className={horizon === "long" ? "is-active" : undefined}
            aria-pressed={horizon === "long"}
            onClick={() => setHorizon("long")}
          >
            12 нед.
          </button>
        </div>
      </div>

      <div className="bw-coupling-status-row">
        <span className={`bw-coupling-badge ${toneClass}`}>{copy.quadrantLabel}</span>
        {active.anchorLiftsCount > 0 ? (
          <span className="bw-coupling-meta">
            <Activity size={13} aria-hidden="true" />
            Якорных движений: {active.anchorLiftsCount}
          </span>
        ) : null}
      </div>

      <p className="bw-coupling-headline">{copy.headline}</p>
      <p className="bw-coupling-detail">{copy.detail}</p>
      <p className="bw-coupling-suggestion">{copy.suggestion}</p>

      <dl className="bw-coupling-metrics">
        <div>
          <dt>Темп веса</dt>
          <dd>{fmtSignedPct(active.bwRatePctPerWeek, "%/нед")}</dd>
        </div>
        <div>
          <dt>Рабочие веса</dt>
          <dd>{fmtSignedPct(active.anchorE1rmDeltaPct)}</dd>
        </div>
        <div>
          <dt>Отн. сила</dt>
          <dd>{fmtSignedPct(active.allometricStrengthDeltaPct)}</dd>
        </div>
        <div>
          <dt>{active.waistDeltaCm !== null ? "Талия" : "Регулярность"}</dt>
          <dd>
            {active.waistDeltaCm !== null
              ? `${active.waistDeltaCm > 0 ? "+" : ""}${active.waistDeltaCm} см`
              : `${Math.round(active.adherenceRatio * 100)}%`}
          </dd>
        </div>
      </dl>

      {hasWaterMask ? (
        <p className="bw-coupling-mask-note" role="status">
          <Info size={14} aria-hidden="true" />
          <span>
            {state.confounders.creatineMaskActive
              ? state.confounders.creatineSource === "supplements"
                ? "Учтён период креатина (автоматически из трекера добавок): временный сдвиг воды сглажен."
                : "Учтён период креатина: временный сдвиг воды сглажен и не искажает оценку питания."
              : "После всплеска тяжёлой нагрузки весы 1–3 дня могут отражать временную задержку воды."}
          </span>
        </p>
      ) : null}
    </section>
  );
}
