import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { LowerTechniqueFields } from "../LowerTechniqueFields";
import { UpperTechniqueFields } from "../UpperTechniqueFields";
import { ArmDiagram } from "../ArmDiagram";
import { upperBodyGuide, type ArmProfile } from "@tyaga-app/core/domain/ArmGuide";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { lowerBodyGuide, techniqueKind, withSetTechnique, type Technique } from "@tyaga-app/core/domain/SetTechnique";
import { entryName, exerciseForEntry } from "@tyaga-app/core/lib/model";
import type { SetEntry, WorkoutExercise } from "@tyaga-app/core/lib/types";

type Editable = { entry: WorkoutExercise; set: SetEntry; number: number };
type Props = {
  rows: Editable[];
  biomechanics?: ArmProfile;
  onEdit: (entry: WorkoutExercise, sets: SetEntry[]) => void;
};

function Guide({ guide, summary }: {
  guide: ReturnType<typeof lowerBodyGuide> | ReturnType<typeof upperBodyGuide>;
  summary: string;
}) {
  if (!guide) return null;
  return (
    <details className="session-technique-guide">
      <summary>{summary}<ChevronDown size={16} aria-hidden="true" /></summary>
      <dl aria-live="polite">
        {guide.personal && <div><dt>По твоим замерам</dt><dd>{guide.personal.cue}
          {"model" in guide && <ArmDiagram model={guide.model} />} {guide.personal.explanation}</dd></div>}
        {"path" in guide ? <div><dt>Локти и хват</dt><dd>{guide.path}</dd></div>
          : <div><dt>Акцент</dt><dd>{guide.accent}</dd></div>}
        <div><dt>Длина мышцы</dt><dd>{guide.length}</dd></div>
        <div><dt>Пик сопротивления</dt><dd>{guide.peak}</dd></div>
      </dl>
    </details>
  );
}

function TechniqueRow({ row: { entry, set, number }, onEdit, biomechanics }: { row: Editable } & Pick<Props, "onEdit" | "biomechanics">) {
  const exercise = exerciseForEntry(entry);
  const kind = techniqueKind(exercise);
  if (!kind || kind === "legCurl") return null;
  const profile = ExecutionIdentity.profile(entry, set);
  const edit = (patch: Technique) => onEdit(entry, entry.sets.map(s => s === set ? withSetTechnique(s, patch) : s));
  const label = `${entryName(entry)} · подход ${number}`;
  const upper = kind === "press" || kind === "row" || kind === "bentRow";
  const guide = upper ? upperBodyGuide(entry.exerciseId, profile, biomechanics) : lowerBodyGuide(exercise, profile, biomechanics?.measurements);
  const fields = { exerciseId: entry.exerciseId, value: set.execution, defaults: entry.execution, onEdit: edit };
  return (
    <div className="session-technique-row" role="group" aria-label={label}>
      <strong>{label}</strong>
      {upper ? <UpperTechniqueFields kind={kind} {...fields} /> : <LowerTechniqueFields kind={kind} {...fields} />}
      {upper && <small aria-live="polite">{guide?.accent}</small>}
      <Guide guide={guide} summary="Что меняется" />
    </div>
  );
}

export function WorkoutSetTechnique({ rows, onEdit, biomechanics }: Props) {
  const [open, setOpen] = useState(false);
  const supported: Editable[] = [];
  const curls = new Map<WorkoutExercise, Editable[]>();
  for (const row of rows) {
    const kind = techniqueKind(exerciseForEntry(row.entry));
    if (kind === "legCurl") {
      const existing = curls.get(row.entry);
      if (existing) existing.push(row);
      else curls.set(row.entry, [row]);
    } else if (kind) supported.push(row);
  }
  if (!supported.length && !curls.size) return null;
  return (
    <details className="session-load-rom" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Техника по подходам <ChevronDown size={18} aria-hidden="true" /></summary>
      <p>Уточни технику выполненных подходов. Акцент в отчёте — ориентир, а не измерение работы мышц. Цели недели остаются прежними.</p>
      {open && supported.map(row => <TechniqueRow key={row.set.id} row={row} onEdit={onEdit} biomechanics={biomechanics} />)}
      {open && Array.from(curls, ([entry, sets]) => {
        const exercise = exerciseForEntry(entry);
        const profile = ExecutionIdentity.profile(entry, sets[0].set);
        const uniformRom = sets.every(({ set }) => ExecutionIdentity.profile(entry, set)?.rom === profile?.rom);
        return <Guide key={sets[0].set.id} guide={lowerBodyGuide(exercise, uniformRom ? profile : undefined)} summary={entryName(entry)} />;
      })}
    </details>
  );
}
