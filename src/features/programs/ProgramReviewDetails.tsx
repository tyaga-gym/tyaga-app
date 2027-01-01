import { lazy, Suspense, useState } from "react";
import { ChevronDown, ScanLine } from "lucide-react";
import type { Routine, Settings, Workout } from "@tyaga-app/core/lib/types";
import type { DeloadPlanRecord } from "@tyaga-app/core/domain/DeloadPlan";
import type { EnergyStatus } from "@tyaga-app/core/lib/energy";

const ProgramReviewPanel = lazy(() => import("./ProgramReviewPanel"));
export type ReviewProps = {
  accountId: string; routines: Routine[]; workouts: Workout[]; timeZone: string;
  energyStatus: EnergyStatus; readOnly?: boolean; demo?: boolean; deload?: DeloadPlanRecord | null;
  volumeReferences?: Settings["volumeReferences"]; bodyMassKg?: number | null;
  onOpenWorkoutSource?: (source: { workout: Workout; setId: string }) => void;
  onOpenExerciseDetail?: (id: string) => void;
  onDraft: (original: Routine, draft: Routine) => void;
};

export default function ProgramReviewDetails(props: ReviewProps) {
  const [open, setOpen] = useState(false);
  return <details className="plan-review" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><ScanLine size={22} aria-hidden="true" />
      <span><strong>Разбор программы</strong><small>Нагрузка, восстановление и прогрессия по журналу</small></span>
      <ChevronDown size={20} aria-hidden="true" />
    </summary>
    {open && <Suspense fallback={<p role="status">Сверяем план с журналом…</p>}>
      <ProgramReviewPanel {...props} />
    </Suspense>}
  </details>;
}
