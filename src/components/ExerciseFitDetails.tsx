import { lazy, Suspense, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import type { Exercise, WorkoutExercise } from "@tyaga-app/core/lib/types";
import { editorialTechnique } from "@tyaga-app/core/domain/LowerBodyTechnique";
import { EXERCISE_PROFILES_V3 } from "@tyaga-app/core/domain/BiomechanicsCatalogV3";

const ExerciseFitPanel = lazy(() => import("./ExerciseFitPanel"));
export type FitProps = {
  source: Exercise;
  accountId: string;
  mode: "library" | "program" | "today";
  pool?: readonly Exercise[];
  excludeIds?: readonly string[];
  entry?: WorkoutExercise;
  onChoose?: (exercise: Exercise) => void;
  locked?: string;
};

export function ExerciseFitDetails({ onToggle, ...props }: FitProps & { onToggle?: (expanded: boolean) => void }) {
  const [open, setOpen] = useState(false);
  if (!props.accountId || !editorialTechnique(props.source) || !Object.hasOwn(EXERCISE_PROFILES_V3, props.source.id)) return null;
  return <details className="fit-details" onToggle={event => {
    setOpen(event.currentTarget.open);
    onToggle?.(event.currentTarget.open);
  }}>
    <summary><SlidersHorizontal aria-hidden="true" size={17} />Подобрать под себя<ChevronDown aria-hidden="true" size={18} /></summary>
    {open && <Suspense fallback={<p role="status">Сравниваем варианты…</p>}>
      <ExerciseFitPanel key={`${props.accountId}:${props.source.id}`} {...props} />
    </Suspense>}
  </details>;
}
