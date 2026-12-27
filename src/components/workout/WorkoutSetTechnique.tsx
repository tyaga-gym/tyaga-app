import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { elbowLabels, recordedTechnique, techniqueHint, techniqueKind, withSetTechnique, type Technique } from "@tyaga-app/core/domain/SetTechnique";
import { entryName, exerciseForEntry } from "@tyaga-app/core/lib/model";
import type { SetEntry, WorkoutExercise } from "@tyaga-app/core/lib/types";

type Editable = { entry: WorkoutExercise; set: SetEntry; number: number };
type Props = {
  rows: Editable[];
  onEdit: (entry: WorkoutExercise, sets: SetEntry[]) => void;
};

function AngleSelect({ label, current, inherited, angles, onChange }: {
  label: string;
  current?: number;
  inherited?: number;
  angles: number[];
  onChange: (value?: number) => void;
}) {
  return (
    <label>{label}
      <select value={current ?? ""} onChange={event => onChange(event.target.value === "" ? undefined : Number(event.target.value))}>
        <option value="">{inherited == null ? "Не указан" : `Как в упражнении: ${inherited}°`}</option>
        {current != null && !angles.includes(current) && <option value={current}>{current}°</option>}
        {angles.map(angle => <option key={angle} value={angle}>{angle}°</option>)}
      </select>
    </label>
  );
}

function TechniqueRow({ row: { entry, set, number }, onEdit }: { row: Editable; onEdit: Props["onEdit"] }) {
  const exercise = exerciseForEntry(entry);
  const kind = techniqueKind(exercise);
  const actual = recordedTechnique(exercise, ExecutionIdentity.profile(entry, set));
  const hint = actual && techniqueHint(actual);
  const inherited = recordedTechnique(exercise, { ...entry.execution, grip: set.execution?.grip ?? entry.execution?.grip });
  const edit = (patch: Technique) => onEdit(entry, entry.sets.map(s => s === set ? withSetTechnique(s, patch) : s));
  return (
    <div className="session-technique-row" role="group" aria-label={`${entryName(entry)} · подход ${number}`}>
      <strong>{entryName(entry)} · подход {number}</strong>
      {kind === "press" ? (
        <AngleSelect label="Угол скамьи" angles={[0, 15, 30, 45, 60]} current={set.execution?.benchAngle}
          inherited={inherited?.benchAngle} onChange={benchAngle => edit({ benchAngle })} />
      ) : <>
        <label>Траектория локтей
          <select value={set.execution?.elbowPath ?? ""} onChange={event => edit({ elbowPath: (event.target.value || undefined) as Technique["elbowPath"] })}>
            <option value="">{inherited?.elbowPath ? `Как в упражнении: ${elbowLabels[inherited.elbowPath]}` : "Не указана"}</option>
            {Object.entries(elbowLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {kind === "bentRow" && <AngleSelect label="Угол корпуса к полу" angles={[0, 15, 30, 45, 60, 75, 90]}
          current={set.execution?.torsoAngle} inherited={inherited?.torsoAngle} onChange={torsoAngle => edit({ torsoAngle })} />}
      </>}
      <small aria-live="polite">{hint ?? "Акцент по каталогу упражнения."}</small>
    </div>
  );
}

export function WorkoutSetTechnique({ rows, onEdit }: Props) {
  const [open, setOpen] = useState(false);
  const supported = rows.filter(({ entry }) => techniqueKind(exerciseForEntry(entry)));
  if (!supported.length) return null;
  return (
    <details className="session-load-rom" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Техника по подходам <ChevronDown size={18} aria-hidden="true" /></summary>
      <p>Уточни технику выполненных жимов и тяг. Акцент в отчёте — ориентир, а не измерение работы мышц. Цели недели остаются прежними.</p>
      {open && supported.map(row => <TechniqueRow key={row.set.id} row={row} onEdit={onEdit} />)}
    </details>
  );
}
