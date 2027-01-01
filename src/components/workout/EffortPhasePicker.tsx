import { useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { AnalyticsFacts } from "@tyaga-app/core/domain/AnalyticsFacts";
import { effortPhases, isEffortPhase, withoutEffortPhase } from "@tyaga-app/core/domain/EffortPhase";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { LaidV2Log } from "@tyaga-app/core/domain/LaidV2Log";
import { phaseInput } from "@tyaga-app/core/domain/PhaseMovement";
import { entryName, fmt, type SetEntry, type WorkoutExercise } from "@tyaga-app/core/lib/model";
import type { EffortPhase } from "@tyaga-app/core/lib/types";

type Props = {
  entries: WorkoutExercise[];
  onEdit: (entry: WorkoutExercise, sets: SetEntry[]) => void;
};

/** Only one picker is expanded, even in the workout-wide view in focus mode. */
export function EffortPhasePicker({ entries, onEdit }: Props) {
  const [picked, setPicked] = useState("");
  const [expanded, setExpanded] = useState(false);
  const rows = entries.flatMap(entry => {
    let number = 0;
    return entry.sets.flatMap(set => {
      if (set.warmup || set.droppedBy) return [];
      ++number;
      const move = phaseInput(entry, set);
      if (!move) return [];
      const name = `Подход ${number} · ${set.reps} повт.`;
      const phase = isEffortPhase(set.hardestPhase) ? set.hardestPhase : undefined;
      return [{ entry, set, move, name, phase }];
    });
  });
  const active = rows.find(row => row.set.id === picked) ?? rows.at(-1);
  if (!active) return null;
  const { entry, set, move, name, phase } = active;
  const marked = rows.filter(row => row.phase).length;
  const rir = LaidV2Log.effectiveRir(set);
  function record(value?: EffortPhase) {
    const next = value ? { ...set, hardestPhase: value } : withoutEffortPhase(set);
    onEdit(entry, entry.sets.map(s => s === set ? next : s));
  }
  return <details className="phase-picker" onToggle={event => {
    setExpanded(event.currentTarget.open);
    if (!event.currentTarget.open) setPicked("");
  }}>
    <summary>Где было тяжелее?{marked > 0 && <span> · {marked}/{rows.length}</span>}<ChevronDown size={17} aria-hidden="true" /></summary>
    {expanded && <div className="phase-input" role="group" aria-label={`Участок движения: ${entryName(entry)}`}>
      {entries.length > 1 && <strong>{entryName(entry)}</strong>}
      {rows.length > 1 ? <select aria-label="Выбрать выполненный подход" value={set.id} onChange={event => setPicked(event.currentTarget.value)}>
        {rows.map(r => <option key={r.set.id} value={r.set.id}>{entries.length > 1 && `${entryName(r.entry)} · `}{r.name}{r.phase ? ` · ${r.move.labels[r.phase]}` : ""}</option>)}
      </select> : <strong>{name}</strong>}
      <p>Вспомни самый трудный повтор. Отметь усилие при подъёме, жиме или тяге, а не боль.</p>
      {!ExecutionIdentity.supportsMax(entry, set) && <p>Считай от начала своей амплитуды.</p>}
      <div className="phase-choices">
        {effortPhases.map((key, index) => <button key={key} type="button" aria-pressed={phase === key} onClick={() => record(key)}>
          <span className="phase-mark" aria-hidden="true">{[0, 1, 2, 3].map(i => <i key={i} className={index === i || key === "even" ? "is-lit" : ""} />)}</span>
          <span>{phase === key && <Check size={14} aria-hidden="true" />}{move.labels[key]}</span>
        </button>)}
        <button type="button" disabled={!phase} onClick={() => record()}><X size={16} aria-hidden="true" />Снять выбор</button>
      </div>
      <p aria-live="polite">{rir == null ? "Запас не указан" : `RIR ${fmt(rir)}`} · {AnalyticsFacts.isHard(set)
        ? "Разбор после сохранения: Прогресс → Сила."
        : "Отметка останется в журнале. Для разбора нужен RIR от 0 до 3."}</p>
    </div>}
  </details>;
}
