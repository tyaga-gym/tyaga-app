import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Sparkles, TrendingUp, X } from "lucide-react";
import type { CrossDomainNutritionAnalytics } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";
import { NutritionApiV2 } from "../services/NutritionApiV2";

interface NutritionAnalyticsPanelProps {
  onOpenAiCoach?: () => void;
}

const WINDOWS: Array<14 | 30 | 90 | 180> = [14, 30, 90, 180];

/**
 * 5 focused cross-domain analytics blocks inside Progress ("Энергия и адаптация", Spec §3.2):
 *   1. Vertically stacked Weight (raw + Huber-EWMA + creatine water) & TDEE ± σ / intake
 *   2. Vertically stacked Energy Balance / Volume Tolerance (0.72..1.15) & key lift e1RM
 *   3. 4-row Training Day Adherence matrix (Ноги / Тяга / Жим / Отдых)
 *   4. 14-day Diary Trust Index 100% segmented bar + effective Kalman K + leverage tip
 *   5. Priority ConflictArbiter insights (P0-P4, zero medical diagnoses, dismissible P4)
 */
export function NutritionAnalyticsPanel({ onOpenAiCoach }: NutritionAnalyticsPanelProps) {
  const [windowDays, setWindowDays] = useState<14 | 30 | 90 | 180>(30);
  const [data, setData] = useState<CrossDomainNutritionAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [timingDismissed, setTimingDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    NutritionApiV2.fetchAnalytics(windowDays)
      .then((res) => {
        if (cancelled) return;
        setData(res.analytics);
        setTimingDismissed(Boolean(res.uiPrefs?.timingHintDismissed));
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [windowDays]);

  const dismissTimingHint = () => {
    setTimingDismissed(true);
    void NutritionApiV2.saveUiPrefs({ timingHintDismissed: true }).catch(() => {});
  };

  if (loading && !data) {
    return (
      <section className="nut-card">
        <p className="nut-ma-muted">Загружаю кросс-аналитику питания и тренировок…</p>
      </section>
    );
  }
  if (!data) {
    return (
      <section className="nut-card">
        <p className="nut-ma-muted">Пока недостаточно данных для графиков — начни записывать еду и вес тела.</p>
      </section>
    );
  }

  const wPoints = data.energyMetabolismSeries.filter((p) => p.metabolicTrendKg !== null);
  const wVals = wPoints.flatMap((p) => [p.rawWeightKg ?? p.metabolicTrendKg!, p.metabolicTrendKg!]);
  const wMin = wVals.length ? Math.min(...wVals) - 0.4 : 70;
  const wMax = wVals.length ? Math.max(...wVals) + 0.4 : 85;
  const wSpan = Math.max(0.6, wMax - wMin);

  const kcalVals = data.energyMetabolismSeries.flatMap((p) => [
    p.tdeeKcal ?? 2200,
    p.intakeKcal ?? p.tdeeKcal ?? 2200,
  ]);
  const kMin = Math.max(0, (kcalVals.length ? Math.min(...kcalVals) : 1500) - 200);
  const kMax = (kcalVals.length ? Math.max(...kcalVals) : 3000) + 200;
  const kSpan = Math.max(200, kMax - kMin);

  const svgW = 560;
  const svgH = 120;
  const pad = 16;
  const n = Math.max(1, data.energyMetabolismSeries.length - 1);
  const xFor = (idx: number) => pad + (idx / n) * (svgW - pad * 2);
  const yWeight = (kg: number) => svgH - pad - ((kg - wMin) / wSpan) * (svgH - pad * 2);
  const yKcal = (kc: number) => svgH - pad - ((kc - kMin) / kSpan) * (svgH - pad * 2);

  const trendPath = data.energyMetabolismSeries
    .map((p, i) => (p.metabolicTrendKg !== null ? `${i === 0 || data.energyMetabolismSeries[i - 1].metabolicTrendKg === null ? "M" : "L"}${xFor(i).toFixed(1)},${yWeight(p.metabolicTrendKg).toFixed(1)}` : ""))
    .filter(Boolean)
    .join(" ");

  const tdeePath = data.energyMetabolismSeries
    .map((p, i) => (p.tdeeKcal !== null ? `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yKcal(p.tdeeKcal).toFixed(1)}` : ""))
    .filter(Boolean)
    .join(" ");

  const liftPoints = data.strengthVolumeSeries.filter((p) => p.topLiftE1rmKg !== null);
  const liftVals = liftPoints.map((p) => p.topLiftE1rmKg!);
  const lMin = liftVals.length ? Math.min(...liftVals) - 5 : 50;
  const lMax = liftVals.length ? Math.max(...liftVals) + 5 : 150;
  const lSpan = Math.max(10, lMax - lMin);
  const yLift = (kg: number) => svgH - pad - ((kg - lMin) / lSpan) * (svgH - pad * 2);

  const trust = data.diaryTrustIndex;
  const trustSegs = [
    { id: "w", label: "Весы / штрихкод", pct: trust.weighedBarcodePct, cls: "seg-weighed" },
    { id: "l", label: "Этикетка / рецепт", pct: trust.labelRecipePct, cls: "seg-label" },
    { id: "c", label: "Уточнённые фото", pct: trust.clarifiedPhotoPct, cls: "seg-clarified" },
    { id: "t", label: "Бытовые меры", pct: trust.textMeasuresPct, cls: "seg-text" },
    { id: "r", label: "Сырые фото", pct: trust.rawPhotoPct, cls: "seg-raw" },
  ];

  const visibleInsights = data.priorityInsights.filter(
    (ins) => !(ins.dismissibleTiming && timingDismissed),
  );

  return (
    <div className="nut-an-shell">
      <div className="nut-an-head">
        <div>
          <h3>Энергия и адаптация</h3>
          <p className="nut-ma-muted">Связь питания, метаболического веса, силы и восстановления</p>
        </div>
        <div className="nut-chip-row">
          {WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              className={`nut-chip${windowDays === w ? " is-active" : ""}`}
              onClick={() => setWindowDays(w)}
            >
              {w}д
            </button>
          ))}
        </div>
      </div>

      {/* Block 1: Stacked Weight (Huber-EWMA + creatine water) + TDEE ± σ / intake */}
      <article className="nut-card">
        <div className="nut-card-head">
          <h4>1. Вес тела и реальный расход (TDEE)</h4>
          <span className="nut-status-pill">
            {data.energySummary.latestTdeeKcal} ± {data.energySummary.latestTdeeSigmaKcal} ккал
          </span>
        </div>
        <div className="nut-an-kpi-row">
          <div>
            <span>Тренд веса</span>
            <strong>
              {data.energySummary.trendDeltaKg !== null
                ? `${data.energySummary.trendDeltaKg >= 0 ? "+" : ""}${data.energySummary.trendDeltaKg.toFixed(2)} кг`
                : "—"}
            </strong>
          </div>
          <div>
            <span>Среднее питание</span>
            <strong>{data.energySummary.avgIntakeKcal ?? "—"} ккал</strong>
          </div>
          <div>
            <span>Средний баланс</span>
            <strong>
              {data.energySummary.avgBalanceKcal !== null
                ? `${data.energySummary.avgBalanceKcal >= 0 ? "+" : ""}${data.energySummary.avgBalanceKcal} ккал`
                : "—"}
            </strong>
          </div>
        </div>
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="nut-an-svg" role="img" aria-label="Метаболический тренд веса">
          {data.energyMetabolismSeries.map((p, i) =>
            p.rawWeightKg !== null ? (
              <circle key={p.date} cx={xFor(i)} cy={yWeight(p.rawWeightKg)} r={2.6} fill="var(--muted)" opacity={0.45} />
            ) : null,
          )}
          {trendPath && (
            <path d={trendPath} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="nut-an-svg" role="img" aria-label="TDEE и потребление калорий">
          {data.energyMetabolismSeries.map((p, i) =>
            p.intakeKcal !== null ? (
              <rect
                key={p.date}
                x={xFor(i) - 3}
                y={yKcal(p.intakeKcal)}
                width={6}
                height={Math.max(2, svgH - pad - yKcal(p.intakeKcal))}
                fill="var(--nut-under-bar)"
                opacity={0.45}
                rx={2}
              />
            ) : null,
          )}
          {tdeePath && (
            <path d={tdeePath} fill="none" stroke="var(--nut-protein)" strokeWidth={2.2} strokeLinecap="round" />
          )}
        </svg>
      </article>

      {/* Block 2: Strength & Volume Tolerance */}
      <article className="nut-card">
        <div className="nut-card-head">
          <h4>2. Питание ↔ Сила и переносимость объёма</h4>
          <span className="nut-status-pill">
            <TrendingUp size={13} aria-hidden="true" /> Коэффициент {data.avgVolumeTolerance.toFixed(2)}×
          </span>
        </div>
        {liftPoints.length >= 2 ? (
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="nut-an-svg" role="img" aria-label="Динамика расчётного 1ПМ">
            <path
              d={liftPoints
                .map((p, i) => {
                  const origIdx = data.strengthVolumeSeries.indexOf(p);
                  return `${i === 0 ? "M" : "L"}${xFor(origIdx).toFixed(1)},${yLift(p.topLiftE1rmKg!).toFixed(1)}`;
                })
                .join(" ")}
              fill="none"
              stroke="var(--nut-carbs)"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          </svg>
        ) : (
          <p className="nut-ma-muted">Добавь минимум 2 тренировки с рабочими подходами для линии 1ПМ.</p>
        )}
      </article>

      {/* Block 3: Adherence by training day type */}
      <article className="nut-card">
        <h4>3. Приверженность по типам тренировочных дней</h4>
        <div className="nut-adh-table">
          {data.dayTypeAdherence.map((row) => (
            <div key={row.dayType} className="nut-adh-row">
              <span className="nut-adh-label">{row.labelRu}</span>
              <span className="nut-adh-meta">{row.daysCount} дн.</span>
              <span className="nut-adh-bar-wrap">
                <span className="nut-adh-bar" style={{ width: `${row.proteinHitPct}%` }} />
              </span>
              <span className="nut-adh-val">Б {row.proteinHitPct}%</span>
              <span className="nut-adh-delta">
                {row.avgKcalDelta >= 0 ? `+${row.avgKcalDelta}` : row.avgKcalDelta} ккал
              </span>
            </div>
          ))}
        </div>
        {data.adherenceSummaryRu && <p className="nut-ck-note">{data.adherenceSummaryRu}</p>}
      </article>

      {/* Block 4: 14-day Diary Trust Index */}
      <article className="nut-card">
        <div className="nut-card-head">
          <h4>4. Индекс доверия дневника (14 дней)</h4>
          <span className="nut-status-pill">
            {trust.trustScorePct}% · K = {trust.effectiveKalmanK.toFixed(3)}
          </span>
        </div>
        <div className="nut-trust-bar" role="img" aria-label={`Точность дневника ${trust.trustScorePct}%`}>
          {trustSegs.map((s) =>
            s.pct > 0 ? <div key={s.id} className={`nut-trust-seg ${s.cls}`} style={{ width: `${s.pct}%` }} /> : null,
          )}
        </div>
        <div className="nut-trust-legend">
          {trustSegs.map((s) => (
            <span key={s.id} className="nut-trust-leg-item">
              <span className={`nut-trust-dot ${s.cls}`} />
              {s.label}: {s.pct}%
            </span>
          ))}
        </div>
        <p className="nut-ma-muted">{trust.leverageTipRu}</p>
      </article>

      {/* Block 5: Priority ConflictArbiter insights (P0..P4, zero diagnoses) */}
      {visibleInsights.length > 0 && (
        <article className="nut-card">
          <h4>5. Приоритетные наблюдения</h4>
          <div className="nut-ins-list">
            {visibleInsights.map((ins) => (
              <div key={ins.id} className="nut-ins-card">
                <div className="nut-ins-head">
                  <span className="nut-ins-badge">
                    {ins.priority === "P0" ? <AlertCircle size={13} /> : <CheckCircle2 size={13} />}
                    {ins.confidenceLabelRu} · {ins.priority}
                  </span>
                  {ins.dismissibleTiming && (
                    <button
                      type="button"
                      className="nut-icon-btn"
                      onClick={dismissTimingHint}
                      aria-label="Не показывать про тайминг"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <strong>{ins.titleRu}</strong>
                <p>{ins.bodyRu}</p>
                {onOpenAiCoach && (
                  <button type="button" className="nut-btn-ghost" onClick={onOpenAiCoach}>
                    <Sparkles size={13} /> Разобрать с ИИ-коучем
                  </button>
                )}
              </div>
            ))}
          </div>
        </article>
      )}
    </div>
  );
}
