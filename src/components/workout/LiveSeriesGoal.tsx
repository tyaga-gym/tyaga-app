import type { LiveGoalRow } from "@tyaga-app/core/domain/LiveSeriesGoals";
import { goalCaption, goalLabel } from "@tyaga-app/core/domain/SeriesGoals";
import type { SetEntry } from "@tyaga-app/core/lib/types";

export function LiveSeriesGoal({ rows, sets }: { rows: Map<string, LiveGoalRow>; sets: SetEntry[] }) {
  if (!rows.size) return null;
  const matching = new Set(sets.map(s => rows.get(s.id)).filter((row): row is LiveGoalRow => !!row));
  if (!matching.size) return null;
  return <div className="live-series-goal" role="status" aria-label="Личная цель на серию">
    {[...matching].map(({ goal, attempt }) => <div key={goal.context}>
      <span>{matching.size > 1 ? goal.name : "Личная цель"} · {goalLabel(goal)}</span>
      <strong>{attempt ? goalCaption(attempt) : "Пока нет отметок на этой нагрузке"}</strong>
    </div>)}
  </div>;
}
