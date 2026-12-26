import { useState, useMemo } from "react";
import {
  BatteryCharging,
  ShieldCheck,
  Zap,
  CheckCircle2,
  ArrowRight,
  Info,
} from "lucide-react";
import {
  DeloadEngine,
  DELOAD_PRESETS,
  type DeloadMode,
} from "@tyaga-app/core/domain/DeloadEngine";
import type { Workout } from "@tyaga-app/core/lib/model";
import { DeloadPlan, type DeloadApplication, type DeloadPlanRecord } from "@tyaga-app/core/domain/DeloadPlan";
import { DecimalInput } from "@tyaga-app/core/domain/DecimalInput";
import { NumberField } from "./NumberField";
import { dateLabel } from "@tyaga-app/core/lib/calendar";

export function DeloadModal({
  workouts,
  timeZone,
  plan,
  hasDraft = false,
  onApplyDeload,
  onCancelDeload,
  onClose,
}: {
  workouts: Workout[];
  timeZone?: string;
  /** Действующая разгрузка (если уже применена). */
  plan: DeloadPlanRecord | null;
  hasDraft?: boolean;
  onApplyDeload: (mode: DeloadMode) => DeloadApplication;
  onCancelDeload: () => void;
  onClose: () => void;
}) {
  const evalV2 = useMemo(
    () => DeloadEngine.evaluateV2(workouts, { timeZone }),
    [workouts, timeZone]
  );
  const recommendedMode: DeloadMode | null =
    evalV2.recommendedMode === "volume_deload" || evalV2.recommendedMode === "local_micro_deload"
      ? "volume"
      : evalV2.recommendedMode === "intensity_taper"
        ? "intensity"
        : evalV2.recommendedMode === "pivot_recovery"
          ? "recovery"
          : null;
  const loadPct = Math.min(
    100,
    Math.round(Math.max(evalV2.axialUtilization, evalV2.localUtilization) * 100)
  );
  const statusChipClass =
    evalV2.status === "deload_recommended" || evalV2.status === "pain_reported"
      ? "high"
      : evalV2.status === "productive_overreach"
        ? "medium"
        : "low";
  const statusLabel =
    evalV2.status === "pain_reported"
      ? "Сигналы дискомфорта"
      : evalV2.status === "deload_recommended"
        ? "Совпали сигналы нагрузки"
        : evalV2.status === "productive_overreach"
          ? "Высокий индекс нагрузки"
          : evalV2.workingSets35d > 0
            ? "Умеренный записанный объём"
            : "Нет записанной работы за 35 дн.";

  const [selectedMode, setSelectedMode] = useState<DeloadMode>(
    plan?.mode ?? recommendedMode ?? "volume"
  );
  const [testWeight, setTestWeight] = useState(100);
  const [testSets, setTestSets] = useState(4);
  const [attempt, setAttempt] = useState<DeloadApplication | null>(null);
  const [cancelled, setCancelled] = useState(false);

  const config = DELOAD_PRESETS[selectedMode];

  // Calculated deload simulation
  const simWeight =
    testWeight > 0
      ? Math.min(testWeight, Math.round((testWeight * config.intensityMultiplier) / 2.5) * 2.5)
      : 0;
  const simSets = testSets > 0 ? Math.max(1, Math.round(testSets * config.volumeMultiplier)) : 0;
  const normalTonnage = testWeight * testSets * 8;
  const deloadTonnage = simWeight * simSets * 8;
  const tonnageSavedPercent =
    normalTonnage > 0
      ? Math.max(0, Math.round(((normalTonnage - deloadTonnage) / normalTonnage) * 100))
      : 0;

  const handleApply = () => {
    setCancelled(false);
    setAttempt(onApplyDeload(selectedMode));
  };
  const handleCancel = () => {
    onCancelDeload();
    setAttempt(null);
    setCancelled(true);
  };

  return (
    <div className="deload-modal-content">
      {/* Fatigue Assessment Card */}
      <div className="fatigue-hero-card">
        <div className="fatigue-hero-top">
          <div className="fatigue-indicator-wrap">
            <div className="fatigue-score-ring">
              <span className="fatigue-score-val">{loadPct}</span>
              <span className="fatigue-score-max">%</span>
            </div>
          </div>

          <div className="fatigue-info">
            <div className="fatigue-status-row">
              <span className={`fatigue-chip ${statusChipClass}`}>
                {statusLabel}
              </span>
            </div>
            <p className="fatigue-reason-text">{evalV2.summary}</p>
            {evalV2.e1rmDropExercises.length > 0 || (evalV2.rirDrift !== null && evalV2.rirDrift <= -0.6) ? (
              <p className="tiny text-accent">
                Паттерн по журналу:{" "}
                {[
                  evalV2.e1rmDropExercises.length > 0
                    ? `спад e1RM в ${evalV2.e1rmDropExercises.length} упр.`
                    : null,
                  evalV2.rirDrift !== null && evalV2.rirDrift <= -0.6
                    ? `RIR стал тяжелее (${evalV2.rirDrift})`
                    : null,
                ]
                  .filter(Boolean)
                  .join("; ")}
                .
              </p>
            ) : null}
            <p className="tiny">Индекс нагрузки по записанному объёму за 35 дн., не измерение усталости или восстановления.</p>
          </div>
        </div>

        <div className="fatigue-metrics-strip">
          <div className="fatigue-metric-item">
            <span>Тренировок за 35 дн.</span>
            <b>{evalV2.workouts35d}</b>
          </div>
          <div className="fatigue-metric-item">
            <span>Рабочих подходов</span>
            <b>{evalV2.workingSets35d}</b>
          </div>
          <div className="fatigue-metric-item">
            <span>Отказных подходов (RIR 0)</span>
            <b className="text-accent">{evalV2.failureSets35d}</b>
          </div>
        </div>
      </div>

      {/* Deload Mode Options */}
      <div className="deload-modes-section">
        <h4 className="section-title">Выбери формат разгрузочной недели</h4>

        <div className="deload-cards-grid" role="radiogroup" aria-label="Формат разгрузочной недели">
          {(["volume", "intensity", "recovery"] as const).map((m) => {
            const item = DELOAD_PRESETS[m];
            const isSelected = selectedMode === m;
            const isRecommended = recommendedMode !== null && recommendedMode === m;

            return (
              <div
                key={m}
                className={`deload-card ${isSelected ? "selected" : ""}`}
                role="radio"
                aria-checked={isSelected}
                tabIndex={0}
                onClick={() => setSelectedMode(m)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedMode(m);
                  }
                }}
              >
                <div className="deload-card-header">
                  <div className="deload-card-title-row">
                    <b>{item.name}</b>
                    {isRecommended && (
                      <span className="rec-badge">Рекомендовано</span>
                    )}
                  </div>
                  <span className="deload-tag-specs">
                    {Math.round(item.intensityMultiplier * 100)}% веса • {Math.round(item.volumeMultiplier * 100)}% подходов • RIR {item.targetRir}
                  </span>
                </div>

                <p className="deload-card-desc">{item.description}</p>
                <div className="deload-card-bestfor">
                  <Info size={13} />
                  <span>{item.bestFor}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Simulation Preview */}
      <div className="deload-sim-box">
        <div className="sim-header">
          <Zap size={16} className="text-accent" />
          <b>Калькулятор нагрузки в разгрузку</b>
        </div>

        <div className="sim-inputs-row">
          <label>
            Обычный рабочий вес:
            <div className="sim-input-inline">
              <NumberField
                label="Обычный рабочий вес, кг"
                value={testWeight}
                onValue={setTestWeight}
                bounds={{ min: 20, max: 400, unit: "кг" }}
              />
              <span>кг</span>
            </div>
          </label>

          <label>
            Рабочих подходов:
            <div className="sim-input-inline">
              <NumberField
                label="Рабочих подходов"
                value={testSets}
                onValue={setTestSets}
                bounds={{ min: 1, max: 10 }}
                decimals={0}
              />
              <span>подходов</span>
            </div>
          </label>
        </div>

        <div className="sim-result-arrow-box">
          <div className="sim-before">
            <span className="sim-res-label">До разгрузки:</span>
            <b>
              {DecimalInput.format(testWeight)} кг × {testSets} подх.
            </b>
            <small>{normalTonnage.toLocaleString()} кг тоннажа</small>
          </div>

          <ArrowRight size={20} className="sim-arrow" />

          <div className="sim-after">
            <span className="sim-res-label">В разгрузочную неделю:</span>
            <b className="text-accent">
              {DecimalInput.format(simWeight)} кг × {simSets} подх.
            </b>
            <small>
              {deloadTonnage.toLocaleString()} кг (экономия {tonnageSavedPercent}%)
            </small>
          </div>
        </div>

        <div className="sim-note">
          <ShieldCheck size={14} className="text-accent" />
          <span>
            Целевой запас в каждом подходе — <b>RIR {config.targetRir}</b> (минимум {config.targetRir} повторения до отказа).
            Суставы и ЦНС восстанавливаются, суперкомпенсация вступает в силу.
          </span>
        </div>
      </div>

      {/* Action Footer */}
      <div className="deload-footer-actions">
        {attempt?.applied ? (
          <div className="deload-applied-banner" role="status">
            <CheckCircle2 size={18} className="text-accent" />
            <span>{attempt.message}</span>
          </div>
        ) : attempt ? (
          <div className="deload-applied-banner deload-nothing" role="status">
            <Info size={18} />
            <span>{attempt.message}</span>
          </div>
        ) : plan && !cancelled ? (
          <div className="deload-applied-banner" role="status">
            <CheckCircle2 size={18} className="text-accent" />
            <span>
              {DeloadPlan.describe(plan)} Действует до {dateLabel(plan.until)}.
            </span>
          </div>
        ) : cancelled ? (
          <div className="deload-applied-banner deload-nothing" role="status">
            <Info size={18} />
            <span>Разгрузка отменена: программы запускаются как раньше.</span>
          </div>
        ) : null}
        {hasDraft ? (
          <p className="tiny">Текущая тренировка не меняется: разгрузка применяется при запуске программы.</p>
        ) : null}
        <div className="deload-actions-row">
          <button
            type="button"
            className="button primary apply-deload-btn"
            onClick={handleApply}
          >
            <BatteryCharging size={18} />
            <span>Применить разгрузку к тренировкам</span>
          </button>
          {(attempt?.applied || (plan && !cancelled)) && (
            <button type="button" className="button secondary" onClick={handleCancel}>
              Отменить
            </button>
          )}
          <button type="button" className="button secondary" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
