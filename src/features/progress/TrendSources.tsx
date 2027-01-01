import { DateText } from "@tyaga-app/core/domain/DateText";
import type { ExerciseResults, SetVisit } from "@tyaga-app/core/domain/ExerciseResults";
import type { WeakLinkSource } from "@tyaga-app/core/domain/WeakLinkAnalyzer";
import { trendAmount as amount, trendMark } from "./trendLabels";

export function TrendSources({ series, visits, onOpen }: { series: ExerciseResults; visits: SetVisit[]; onOpen: (source: WeakLinkSource) => void }) {
  return <>
    <small>Нажми на подход, чтобы открыть его в истории. RIR — сколько повторов оставалось в запасе.</small>
    {visits.map(({ workout, sets, load, total }) => {
      const day = DateText.day(workout.date);
      return <div key={workout.id} className="pt-day">
        <time dateTime={workout.date}>{day}</time> · {trendMark(series, load)} · {total} повт.
        <div className="pt-sets">
          {sets.map((set, i) => <button key={set.id} type="button" onClick={() => onOpen({ workout, setId: set.id })}
            aria-label={`Открыть подход: ${day}, №${i + 1} на этой нагрузке, ${set.reps} повт., RIR ${set.rir === null ? "не указан" : amount(set.rir)}`}>
            <strong>{set.reps} повт.</strong><small>RIR {set.rir === null ? "—" : amount(set.rir)}</small>
          </button>)}
        </div>
      </div>;
    })}
  </>;
}
