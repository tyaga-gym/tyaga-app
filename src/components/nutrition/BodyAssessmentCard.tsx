import { ArrowDownRight, ArrowUpRight, Check, Dumbbell, Minus, Sparkles } from "lucide-react";
import type { GoalMode } from "@tyaga-app/core/domain/AdaptiveNutritionEngine";
import type { BodyAssessment } from "@tyaga-app/core/domain/NutritionAnalyticsEngine";

interface BodyAssessmentCardProps {
  assessment: BodyAssessment;
  activeGoal: GoalMode;
  busy?: boolean;
  /** Allows rendering both blocks together ("all") or splitting into Profile tabs ("assessment" | "strategy"). */
  section?: "all" | "assessment" | "strategy";
  onSelectGoal: (goal: GoalMode) => void;
}

function goalToneClass(mode: GoalMode): string {
  if (mode === "cut" || mode === "mini_cut" || mode === "mild_cut") return "is-cut";
  if (mode === "lean_bulk" || mode === "bulk") return "is-bulk";
  return "is-balance";
}

function GoalDirectionIcon({ mode }: { mode: GoalMode }) {
  if (mode === "cut" || mode === "mini_cut" || mode === "mild_cut") {
    return <ArrowDownRight size={14} aria-hidden="true" />;
  }
  if (mode === "lean_bulk" || mode === "bulk") {
    return <ArrowUpRight size={14} aria-hidden="true" />;
  }
  return <Minus size={14} aria-hidden="true" />;
}

/**
 * Athlete-aware BMI + FFMI + Strength Assessment & Lush 6-Strategy Nutrition Studio:
 *   - 6 logical monotonic strategies: Сушка -> Лёгкая сушка -> Рекомпозиция -> Поддержание -> Набор сухой массы -> Набор массы
 *   - Exact calculated Kcal & P/F/C grams (4*P + 9*F + 4*C === targetKcal) + realistic weekly kg rate
 *   - Can render unified ("all") or split by section ("strategy" | "assessment") for Profile tabs
 */
export function BodyAssessmentCard({
  assessment,
  activeGoal,
  busy = false,
  section = "all",
  onSelectGoal,
}: BodyAssessmentCardProps) {
  const showAssessment = section === "all" || section === "assessment";
  const showStrategy = section === "all" || section === "strategy";

  return (
    <section className="nut-ba-shell" aria-label="Оценка формы и стратегия питания">
      {/* 1. Lush Interactive 6-Strategy Nutrition Selector */}
      {showStrategy && (
        <article className="nut-ba-card nut-strategy-card">
          <div className="nut-ba-head">
            <div>
              <h3 className="nut-ba-title">Стратегия питания</h3>
              <p className="nut-ba-sub">
                Базовый расход ~{assessment.priorTdeeKcal} ккал · выбор сразу пересчитывает калории и БЖУ везде
              </p>
            </div>
            <span className="nut-ba-rec-pill">
              <Sparkles size={13} aria-hidden="true" />
              Совет: {assessment.recommendedLabelRu}
            </span>
          </div>

          <div className="nut-goal-studio" role="radiogroup" aria-label="Стратегия питания">
            {assessment.goalPreviews.map((opt) => {
              const isActive = opt.goalMode === activeGoal;
              const deltaText =
                opt.deltaFromTdeeKcal === 0
                  ? "баланс"
                  : `${opt.deltaFromTdeeKcal > 0 ? "+" : ""}${opt.deltaFromTdeeKcal} ккал`;
              return (
                <button
                  key={opt.goalMode}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  disabled={busy}
                  className={`nut-gstudio-card ${goalToneClass(opt.goalMode)}${isActive ? " is-active" : ""}${opt.recommended ? " is-rec" : ""}`}
                  onClick={() => onSelectGoal(opt.goalMode)}
                >
                  <div className="nut-gstudio-top">
                    <div className="nut-gstudio-name-wrap">
                      <span className="nut-gstudio-dir-badge">
                        <GoalDirectionIcon mode={opt.goalMode} />
                      </span>
                      <div>
                        <strong>{opt.labelRu}</strong>
                        <span className="nut-gstudio-rate">{opt.weeklyRateLabelRu}</span>
                      </div>
                    </div>
                    <div className="nut-gstudio-kcal-col">
                      <span className="nut-gstudio-kcal">
                        {opt.targetKcal} <small>ккал</small>
                      </span>
                      <span className="nut-gstudio-delta">{deltaText}</span>
                    </div>
                  </div>

                  <div className="nut-gstudio-macros" aria-label="Макронутриенты">
                    <span className="nut-gstudio-macro is-p">Б {opt.proteinG}г</span>
                    <span className="nut-gstudio-macro is-f">Ж {opt.fatG}г</span>
                    <span className="nut-gstudio-macro is-c">У {opt.carbsG}г</span>
                  </div>

                  <p className="nut-gstudio-desc">{opt.summaryRu}</p>

                  <div className="nut-gstudio-foot">
                    {opt.recommended && <span className="nut-gstudio-rec-tag">Рекомендуем</span>}
                    {isActive && (
                      <span className="nut-gstudio-check" aria-hidden="true">
                        <Check size={13} /> Активна
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </article>
      )}

      {/* 2. Body & Strength Assessment Card */}
      {showAssessment && (
        <article className="nut-ba-card">
          <div className="nut-ba-head">
            <div>
              <h2 className="nut-ba-title">Форма, ИМТ и силовая база</h2>
              <p className="nut-ba-sub">Расчёт по профилю, весу и журналу тренировок «Тяги»</p>
            </div>
          </div>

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
      )}
    </section>
  );
}
