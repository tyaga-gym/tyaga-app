import { useId, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Info,
  Sparkles,
} from "lucide-react";
import type { Muscle } from "@tyaga-app/core/lib/types";
import { fmt } from "@tyaga-app/core/lib/model";
import { MiniBodySilhouette } from "../../components/MiniBodySilhouette";
import type { SplitAuditReport, SplitAuditScope } from "./splitAudit";

type Props = {
  report: SplitAuditReport;
  scope: SplitAuditScope;
  selectedMuscle: Muscle | "all";
  onScopeChange: (scope: SplitAuditScope) => void;
  onSelectMuscle: (muscle: Muscle | "all") => void;
  onOpenAiBuilder?: (prompt: string) => void;
};

const BALANCE_LABEL: Record<SplitAuditReport["pushPullStatus"], string> = {
  balanced: "Баланс",
  "push-dominant": "Уклон в жимы",
  "pull-dominant": "Уклон в тяги",
  "no-data": "Нет данных",
};

const UL_LABEL: Record<SplitAuditReport["upperLowerStatus"], string> = {
  balanced: "Баланс",
  "upper-dominant": "Уклон в верх",
  "lower-dominant": "Уклон в низ",
  "no-data": "Нет данных",
};

export default function SplitAuditPanel({
  report,
  scope,
  selectedMuscle,
  onScopeChange,
  onSelectMuscle,
  onOpenAiBuilder,
}: Props) {
  const headingId = useId();
  const [showAllMuscles, setShowAllMuscles] = useState(false);

  if (report.totalRoutineCount === 0) return null;

  const ppTotal = report.pushSets + report.pullSets;
  const ulTotal = report.upperSets + report.lowerSets;
  const sortedMuscles = [...report.muscles].sort((a, b) => b.effectiveSets - a.effectiveSets);
  const visibleMuscles = showAllMuscles ? sortedMuscles : sortedMuscles.slice(0, 6);

  const buildAiAuditPrompt = () => {
    const lowList = report.undertrained
      .slice(0, 4)
      .map((m) => `${m.name} (${fmt(m.effectiveSets)} подх., MEV ${m.mev})`)
      .join(", ");
    const overList = report.overloaded
      .slice(0, 3)
      .map((m) => `${m.name} (${fmt(m.effectiveSets)} подх., MRV ${m.mrv})`)
      .join(", ");
    const parts = [
      `Проанализируй мой текущий недельный сплит: ${report.trainingDaysPerWeek} дн/нед, ${report.totalWeeklySets} рабочих подходов, жимы/тяги ${report.pushSets}/${report.pullSets}, верх/низ ${report.upperSets}/${report.lowerSets}.`,
    ];
    if (lowList) parts.push(`Ниже MEV: ${lowList}.`);
    if (overList) parts.push(`Выше MRV: ${overList}.`);
    parts.push(
      "Предложи конкретные точечные правки или собери улучшенный сплит карточкой с кнопкой сохранения в Программы.",
    );
    return parts.join(" ");
  };

  return (
    <section className="split-audit-panel" aria-labelledby={headingId}>
      <header className="split-audit-head">
        <div className="split-audit-title-wrap">
          <span className="split-audit-eyebrow">
            <Activity size={13} aria-hidden="true" />
            <span>Volume X-Ray · MEV / MAV / MRV</span>
          </span>
          <h2 id={headingId}>Аудит сплита</h2>
        </div>

        <div className="split-audit-controls">
          {report.hasScheduled && report.hasUnscheduled ? (
            <div className="split-audit-scope" role="group" aria-label="Охват аудита сплита">
              <button
                type="button"
                className={scope === "scheduled" ? "is-active" : undefined}
                aria-pressed={scope === "scheduled"}
                onClick={() => onScopeChange("scheduled")}
              >
                По расписанию
              </button>
              <button
                type="button"
                className={scope === "all" ? "is-active" : undefined}
                aria-pressed={scope === "all"}
                onClick={() => onScopeChange("all")}
              >
                Все программы
              </button>
            </div>
          ) : null}

          {onOpenAiBuilder ? (
            <button
              type="button"
              className="split-audit-ai-btn"
              onClick={() => onOpenAiBuilder(buildAiAuditPrompt())}
            >
              <Sparkles size={15} aria-hidden="true" />
              <span>Улучшить с ИИ</span>
            </button>
          ) : null}
        </div>
      </header>

      <div className="split-audit-grid">
        <div className="split-audit-visual">
          <div className="split-audit-body-card">
            <MiniBodySilhouette bodyMap={report.bodyMap} />
            <div className="split-audit-ratios">
              <div className="split-ratio-item">
                <div className="split-ratio-head">
                  <span>Жимы / тяги</span>
                  <b>
                    {report.pushSets} / {report.pullSets}
                  </b>
                </div>
                <div className="split-ratio-bar" aria-hidden="true">
                  {ppTotal > 0 ? (
                    <>
                      <span
                        className="split-ratio-a"
                        style={{ flexGrow: Math.max(0.2, report.pushSets) }}
                      />
                      <span
                        className="split-ratio-b"
                        style={{ flexGrow: Math.max(0.2, report.pullSets) }}
                      />
                    </>
                  ) : null}
                </div>
                <small className={`split-ratio-status is-${report.pushPullStatus}`}>
                  {BALANCE_LABEL[report.pushPullStatus]}
                </small>
              </div>

              <div className="split-ratio-item">
                <div className="split-ratio-head">
                  <span>Верх / низ</span>
                  <b>
                    {report.upperSets} / {report.lowerSets}
                  </b>
                </div>
                <div className="split-ratio-bar" aria-hidden="true">
                  {ulTotal > 0 ? (
                    <>
                      <span
                        className="split-ratio-a"
                        style={{ flexGrow: Math.max(0.2, report.upperSets) }}
                      />
                      <span
                        className="split-ratio-b"
                        style={{ flexGrow: Math.max(0.2, report.lowerSets) }}
                      />
                    </>
                  ) : null}
                </div>
                <small className={`split-ratio-status is-${report.upperLowerStatus}`}>
                  {UL_LABEL[report.upperLowerStatus]}
                </small>
              </div>
            </div>
          </div>

          {report.insights.length > 0 ? (
            <ul className="split-audit-insights" role="list">
              {report.insights.map((item, idx) => (
                <li key={idx} className={`split-insight is-${item.tone}`}>
                  {item.tone === "good" ? (
                    <CheckCircle2 size={15} aria-hidden="true" />
                  ) : item.tone === "warn" ? (
                    <AlertTriangle size={15} aria-hidden="true" />
                  ) : (
                    <Info size={15} aria-hidden="true" />
                  )}
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="split-audit-bars-wrap">
          <div className="split-audit-bars-head">
            <span>Плановые подходы / нед. (прямые + 0,5 косв.)</span>
            <small>Нажми на мышцу для фильтрации программ</small>
          </div>

          <div className="split-muscle-bars" role="group" aria-label="Плановый недельный объём по мышцам">
            {visibleMuscles.map((item) => {
              const active = selectedMuscle === item.muscle;
              const mavStartPct = Math.round((item.mev / Math.max(1, item.mrv)) * 100);
              const mavEndPct = Math.min(100, Math.round((item.mavHigh / Math.max(1, item.mrv)) * 100));
              const fillPct = Math.min(100, Math.max(item.effectiveSets > 0 ? 5 : 0, item.progressPct));

              return (
                <button
                  key={item.muscle}
                  type="button"
                  className={`split-muscle-row is-${item.tone}${active ? " is-selected" : ""}`}
                  aria-pressed={active}
                  onClick={() => onSelectMuscle(active ? "all" : item.muscle)}
                >
                  <div className="split-muscle-row-top">
                    <span className="split-muscle-name">{item.name}</span>
                    <span className="split-muscle-meta">
                      <strong>{fmt(item.effectiveSets)}</strong>
                      <span className="split-muscle-range">
                        / {item.mavLow}–{item.mavHigh}
                      </span>
                      <span className={`split-muscle-badge is-${item.tone}`}>
                        {item.phaseShort}
                      </span>
                    </span>
                  </div>
                  <div className="split-muscle-track" aria-hidden="true">
                    <span
                      className="split-muscle-mav-band"
                      style={{
                        left: `${mavStartPct}%`,
                        width: `${Math.max(8, mavEndPct - mavStartPct)}%`,
                      }}
                    />
                    <span
                      className={`split-muscle-fill is-${item.tone}`}
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {sortedMuscles.length > 6 ? (
            <button
              type="button"
              className="split-audit-more"
              aria-expanded={showAllMuscles}
              onClick={() => setShowAllMuscles((v) => !v)}
            >
              <span>
                {showAllMuscles
                  ? "Свернуть список мышц"
                  : `Показать все 10 групп мышц (+${sortedMuscles.length - 6})`}
              </span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
