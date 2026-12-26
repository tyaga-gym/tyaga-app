import { useMemo } from "react";
import { AlertTriangle, Clock, Dumbbell, Layers } from "lucide-react";
import { fmt } from "@tyaga-app/core/lib/model";
import type { Routine, Workout } from "@tyaga-app/core/lib/types";
import { MiniBodySilhouette } from "../../components/MiniBodySilhouette";
import { analyzeRoutineDraft } from "./splitAudit";

type Props = {
  routine: Routine;
  workouts: readonly Workout[];
};

export default function RoutineEditorTelemetry({ routine, workouts }: Props) {
  const telemetry = useMemo(
    () => analyzeRoutineDraft(routine, workouts),
    [routine, workouts],
  );

  if (telemetry.exerciseCount === 0) {
    return (
      <div className="editor-telemetry is-empty" aria-live="polite">
        <span className="editor-telemetry-empty-copy">
          Добавь упражнения ниже — здесь в реальном времени появятся карта мышц, объём и прогноз длительности.
        </span>
      </div>
    );
  }

  return (
    <div className="editor-telemetry" aria-label="Живая сводка тренировки" aria-live="polite">
      <div className="editor-telemetry-top">
        <div className="editor-telemetry-body">
          <MiniBodySilhouette bodyMap={telemetry.bodyMap} />
        </div>
        <div className="editor-telemetry-stats">
          <div className="editor-telemetry-kpis">
            <span className="editor-telemetry-chip">
              <Dumbbell size={13} aria-hidden="true" />
              <strong>{telemetry.workingSets}</strong> раб. подх.
            </span>
            {telemetry.etaLabel ? (
              <span className="editor-telemetry-chip is-accent">
                <Clock size={13} aria-hidden="true" />
                <strong>{telemetry.etaLabel}</strong>
              </span>
            ) : null}
            <span className="editor-telemetry-chip">
              <Layers size={13} aria-hidden="true" />
              База <strong>{telemetry.compoundPct}%</strong>
            </span>
          </div>

          {telemetry.topMuscles.length > 0 ? (
            <div className="editor-telemetry-muscles">
              {telemetry.topMuscles.map((m) => (
                <span key={m.muscle} className="editor-muscle-pill">
                  {m.name} <b>{fmt(m.sets)}</b>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {telemetry.warnings.length > 0 ? (
        <ul className="editor-telemetry-warnings" role="list">
          {telemetry.warnings.map((warning, idx) => (
            <li key={idx}>
              <AlertTriangle size={14} aria-hidden="true" />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
