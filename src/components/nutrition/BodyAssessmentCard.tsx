import { Check, Dumbbell, Sparkles } from "lucide-react";
import type { GoalMode } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import type { BodyAssessment } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";

interface BodyAssessmentCardProps {
  assessment: BodyAssessment;
  activeGoal: GoalMode;
  busy?: boolean;
  onSelectGoal: (goal: GoalMode) => void;
}

/**
 * Athlete-aware BMI + FFMI + Strength Assessment & 5-Goal Studio (shared on Web & Mini App):
 *   - Visual BMI gauge (16..34) with honest FFMI lifter context (zero medical diagnosis)
 *   - Real Tyaga strength context (SBD total, BW ratio, 28d training frequency)
 *   - Smart phase recommendation + 5 tactile goal cards showing live kcal, P/F/C, and kg/wk rate
 */
export function BodyAssessmentCard({
  assessment,
  activeGoal,
  busy = false,
  onSelectGoal,
}: BodyAssessmentCardProps) {
  return (
    <section className="nut-ba-shell" aria-label="Оценка формы и выбор цели">
      {/* 1. Body & Strength Overview Card */}
      <article className="nut-ba-card">
        <div className="nut-ba-head">
          <div>
            <h2 className="nut-ba-title">Форма, ИМТ и сила</h2>
            <p className="nut-ba-sub">Синхронизировано с профилем и тренировками «Тяги»</p>
          </div>
          <span className="nut-ba-rec-pill">
            <Sparkles size={13} aria-hidden="true" />
            Рекомендуем: {assessment.recommendedLabelRu}
          </span>
        </div>

        {/* 3 crisp biometric + strength metrics */}
        <div className="nut-ba-metrics">
          <div className="nut-ba-metric">
            <span>ИМТ</span>
            <strong>{assessment.bmi.toFixed(1)}</strong>
            <small>{assessment.bmiLabelRu}</small>
          </div>
          <div className="nut-ba-metric">
            <span>FFMI · сухая масса</span>
            <strong>{assessment.normalizedFfmi.toFixed(1)}</strong>
            <small>~{assessment.ffmKg} кг · {assessment.ffmiTierRu}</small>
          </div>
          <div className="nut-ba-metric">
            <span>Силовой контекст</span>
            <strong>
              {assessment.strengthContext.sbdTotalKg > 0
                ? `${Math.round(assessment.strengthContext.sbdTotalKg)} кг`
                : `${assessment.strengthContext.workoutsLast28d} трен.`}
            </strong>
            <small>{assessment.strengthContext.levelRu}</small>
          </div>
        </div>

        {/* BMI Spectrum Gauge (16..34) */}
        <div className="nut-bmi-gauge" aria-label={`Индекс массы тела ${assessment.bmi}`}>
          <div className="nut-bmi-track">
            <span className="nut-bmi-seg seg-low" />
            <span className="nut-bmi-seg seg-ok" />
            <span className="nut-bmi-seg seg-mid" />
            <span className="nut-bmi-seg seg-high" />
            <span className="nut-bmi-pin" style={{ left: `${assessment.bmiPositionPct}%` }} />
          </div>
          <div className="nut-bmi-ticks">
            <span>18.5</span>
            <span>25.0</span>
            <span>30.0</span>
          </div>
        </div>

        <p className="nut-ba-note">{assessment.bmiNoteRu}</p>

        <div className="nut-ba-strength-strip">
          <Dumbbell size={14} aria-hidden="true" />
          <span>{assessment.strengthContext.summaryRu}</span>
        </div>

        <div className="nut-ba-advice">
          <strong>Почему «{assessment.recommendedLabelRu}»:</strong> {assessment.recommendationReasonRu}
        </div>
      </article>

      {/* 2. Interactive 5-Goal Selector with Live Calculated Kcal & Macros */}
      <article className="nut-ba-card">
        <div className="nut-ba-head">
          <div>
            <h3 className="nut-ba-title">Выбор стратегии питания</h3>
            <p className="nut-ba-sub">
              Базовый расход ~{assessment.priorTdeeKcal} ккал · нажми на цель, чтобы сразу пересчитать план
            </p>
          </div>
        </div>

        <div className="nut-goal-studio" role="radiogroup" aria-label="Стратегия питания">
          {assessment.goalPreviews.map((opt) => {
            const isActive = opt.goalMode === activeGoal;
            return (
              <button
                key={opt.goalMode}
                type="button"
                role="radio"
                aria-checked={isActive}
                disabled={busy}
                className={`nut-gstudio-card${isActive ? " is-active" : ""}${opt.recommended ? " is-rec" : ""}`}
                onClick={() => onSelectGoal(opt.goalMode)}
              >
                <div className="nut-gstudio-top">
                  <div className="nut-gstudio-name-wrap">
                    <strong>{opt.labelRu}</strong>
                    {opt.recommended && <span className="nut-gstudio-rec-tag">Рекомендуем</span>}
                  </div>
                  <span className="nut-gstudio-kcal">
                    {opt.targetKcal} <small>ккал</small>
                  </span>
                </div>

                <div className="nut-gstudio-meta">
                  <span>{opt.weeklyRateLabelRu}</span>
                  <span>
                    Б {opt.proteinG} · Ж {opt.fatG} · У {opt.carbsG} г
                  </span>
                </div>

                <p className="nut-gstudio-desc">{opt.summaryRu}</p>

                {isActive && (
                  <span className="nut-gstudio-check" aria-hidden="true">
                    <Check size={14} /> Активна
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </article>
    </section>
  );
}
