import { lazy, Suspense, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Exercise, ExecutionProfile } from "@tyaga-app/core/lib/types";
import type { LeverMeasurements } from "@tyaga-app/core/domain/LeverMeasurements";
import { editorialTechnique } from "@tyaga-app/core/domain/LowerBodyTechnique";
import { EXERCISE_PROFILES_V3 } from "@tyaga-app/core/domain/BiomechanicsCatalogV3";

const ResistanceLab = lazy(() => import("./ResistanceLab"));
export type ResistanceItem = {
  exercise?: Exercise; key: string; label?: string; weight?: number; execution?: ExecutionProfile;
};

/** Один расчёт на диалог, даже если в тренировке десятки строк. Не меняет поля формы или журнала. */
export function ResistanceDetails({ items, measurements }: { items: ResistanceItem[]; measurements?: LeverMeasurements }) {
  const [opened, setOpened] = useState(false);
  const [choice, setChoice] = useState("");
  const eligible = items.filter((item): item is ResistanceItem & { exercise: Exercise } =>
    editorialTechnique(item.exercise) && Object.hasOwn(EXERCISE_PROFILES_V3, item.exercise.id));
  const selected = eligible.find(item => item.key === choice) ?? eligible[0];
  if (!selected) return null;
  return <details className="resistance-details" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary>Профиль сопротивления<ChevronDown size={18} aria-hidden="true" /></summary>
    {opened && <div className="resistance-panel" role="region" aria-label="Разбор сопротивления">
      {selected.label && <label>Рабочий подход
        <select value={selected.key} onChange={event => setChoice(event.currentTarget.value)}>
          {eligible.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>}
      <Suspense fallback={<p role="status">Открываем расчёт…</p>}>
        <ResistanceLab key={selected.key} exercise={selected.exercise} context={{ measurements, weight: selected.weight, execution: selected.execution }} />
      </Suspense>
    </div>}
  </details>;
}
