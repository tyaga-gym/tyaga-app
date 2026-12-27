import { useId, useMemo, useState, type ReactNode } from "react";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import type { ExerciseResults } from "@tyaga-app/core/domain/ExerciseResults";
import { ProgressOverview as Overview } from "@tyaga-app/core/domain/ProgressOverview";
import { sameEffortChange, workSummary } from "@tyaga-app/core/domain/SessionOutcome";
import { VolumeLabel } from "@tyaga-app/core/domain/VolumeLabel";
import { fmt, recordingLabel, type Workout } from "@tyaga-app/core/lib/model";
import { quantity, workingSets } from "@tyaga-app/core/lib/quantity";
import { feeling } from "@tyaga-app/core/lib/sessionFeeling";
import { useStorageRevision } from "../lib/useNow";

type Report = ReturnType<typeof Overview.calculate>;
type Props = {
  workouts: Workout[];
  timeZone: string;
  now: Date;
  accountId?: string;
  onStrength: (key: string) => void;
};

function signed(value: number | null, unit = "") {
  if (value === null) return "—";
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${fmt(rounded || 0)}${unit}`;
}

function difference(a: number | null, b: number | null, unit = "") {
  if (a === null || b === null) return "—";
  return signed((Math.round(a * 10) - Math.round(b * 10)) / 10, unit);
}

function Row({ label, current, previous, delta }: {
  label: string; current: ReactNode; previous: ReactNode; delta: string;
}) {
  return <div className="progress-compare-row" role="row">
    <span role="rowheader">{label}</span>
    <span role="cell">{current}</span>
    <span role="cell">{previous}</span>
    <span role="cell">{delta}</span>
  </div>;
}

function reading(value: number | null, coverage: string, unit = "") {
  return value === null ? "—" : <>{fmt(value)}{unit}<small>{coverage}</small></>;
}

function score(workouts: Workout[], accountId: string) {
  const values = workouts.map(w => feeling(accountId, w.id)).filter(n => n > 0);
  return { mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
    coverage: `${values.length} из ${workouts.length}` };
}

function variant({ entry, spec }: ExerciseResults, load: number) {
  const mark = spec.loadMode === "bodyweight" ? "свой вес" :
    `${load.toLocaleString("ru-RU", { maximumFractionDigits: 3 })} ${recordingLabel(entry)}`;
  return [mark, ExecutionIdentity.describe(entry), !entry.machineSnapshot?.nickname && entry.equipmentNote,
    spec.repsMode === "per_side" && "на сторону"].filter(Boolean).join(" · ");
}

function MatchedSeries({ workouts, data, timeZone, now, onStrength }: Props & { data: Report }) {
  const { start, end, previousStart } = data;
  const pairs = useMemo(() => Overview.comparableSeries(workouts, start, end, previousStart, timeZone, now),
    [workouts, start, end, previousStart, timeZone, now]);
  return <>
    <p className="progress-caption">На каждой нагрузке сравниваем последние обычные серии за оба периода. Нужны одинаковые вариант, вес или помощь и число подходов. Для тренажёра важна станция, для своего веса — записанная масса тела.</p>
    {!pairs.length ? <p>Пока нет сопоставимых серий.</p> : <ul className="review-series">
      {pairs.map(({ series, before, after }) => {
        const effort = sameEffortChange(series, before, after);
        return <li key={`${series.key}:${after.load}`}>
          <button type="button" className="review-link" onClick={() => onStrength(series.key)}>
            <strong>{series.name}</strong>
            <span>{variant(series, after.load)} · {workingSets(after.sets.length)}</span>
            <span>{DateText.day(before.workout.date)}: {before.total} повт. → {DateText.day(after.workout.date)}: {after.total} повт. ({signed(after.total - before.total)})</span>
            {effort && <span>{effort}</span>}
            <b>График упражнения</b>
          </button>
        </li>;
      })}
    </ul>}
  </>;
}

export function Conditions({ data, weekly = false, ...props }: Props & { data: Report; weekly?: boolean }) {
  const { timeZone, accountId } = props;
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const revision = useStorageRevision(accountId ? ["tyaga:feel", "storage"] : []);
  const scores = useMemo(() => {
    void revision;
    return accountId ? { current: score(data.current, accountId), previous: score(data.previous, accountId) } : null;
  }, [accountId, data, revision]);
  const current = useMemo(() => workSummary(data.current, timeZone), [data, timeZone]);
  const previous = useMemo(() => workSummary(data.previous, timeZone), [data, timeZone]);
  const effort = data.previousEffort;
  const pause = (work: typeof current) => reading(work.rest, quantity(work.pauses, "замер", "замера", "замеров"), " с");
  return <div className="progress-compare-body review-conditions">
    <p className="progress-caption">
      {weekly ? "Отчёт" : "Текущий"}: {DateText.day(data.start)} — {DateText.day(data.end)}<br />
      {weekly ? "Неделей ранее" : "Прошлый"}: {DateText.day(data.previousStart)} — {DateText.day(data.previousEnd)}
    </p>
    <div className="progress-compare-table" role="table" aria-label={weekly ? "Сравнение недель" : "Сравнение периодов"}>
      <div className="progress-compare-row is-head" role="row">
        <span role="columnheader">Показатель</span>
        <span role="columnheader">{weekly ? "Отчёт" : "Текущий"}</span>
        <span role="columnheader">{weekly ? "Ранее" : "Прошлый"}</span>
        <span role="columnheader">Дельта</span>
      </div>
      <Row label="Тренировки" current={data.workouts} previous={data.previousWorkouts} delta={signed(data.workouts - data.previousWorkouts)} />
      <Row label="Подходы" current={data.sets} previous={data.previousSets} delta={signed(data.workloadChange, "%")} />
      <Row label="Тоннаж свободных весов" current={VolumeLabel.short(data.volumeKg)} previous={VolumeLabel.short(data.previousVolumeKg)} delta={signed(data.volumeChange, "%")} />
      {(current.reps > 0 || previous.reps > 0) && <Row label="Повторы" current={current.reps || "—"} previous={previous.reps || "—"}
        delta={difference(current.reps || null, previous.reps || null)} />}
      {(current.seconds > 0 || previous.seconds > 0) && <Row label="Подходы на время" current={current.seconds ? `${fmt(current.seconds)} с` : "—"}
        previous={previous.seconds ? `${fmt(previous.seconds)} с` : "—"} delta={difference(current.seconds || null, previous.seconds || null, " с")} />}
      <Row label="Средний RIR" current={reading(data.avgRir, `${data.knownRirSets} из ${data.sets - data.timedSets}`)}
        previous={reading(effort.avgRir, `${effort.knownRirSets} из ${data.previousSets - effort.timedSets}`)} delta={difference(data.avgRir, effort.avgRir)} />
      <Row label="Средняя пауза" current={pause(current)} previous={pause(previous)} delta={difference(current.rest, previous.rest, " с")} />
      {scores && <Row label="Самочувствие после тренировки" current={reading(scores.current.mean, scores.current.coverage, " из 5")}
        previous={reading(scores.previous.mean, scores.previous.coverage, " из 5")} delta={difference(scores.current.mean, scores.previous.mean)} />}
    </div>
    <p className="progress-caption">Только рабочие подходы. RIR — запас повторов, пауза — измеренный отдых без других упражнений. Пропуски не входят в средние.
      {(current.perSide || previous.perSide) && " Повторы на сторону не удваиваем."}
      {scores && " Самочувствие — среднее по отмеченным тренировкам на этом устройстве."}</p>
    {data.workouts > 0 && data.previousWorkouts > 0 && <>
      <button className="review-toggle" type="button" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
        Сопоставимые серии <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
      <div id={id} hidden={!expanded}>{expanded && <MatchedSeries {...props} data={data} />}</div>
    </>}
  </div>;
}

export function WeekInReview({ today, ...props }: Props & { today: string }) {
  const { workouts, timeZone, now, onStrength } = props;
  const data = useMemo(() => Overview.lastFullWeek(workouts, today, timeZone, now), [workouts, today, timeZone, now]);
  const { trends } = data;
  const change = data.sets - data.previousSets;
  return <section className="week-in-review" aria-label="Недельный отчёт">
    <h3>Прошлая полная неделя</h3>
    {!data.workouts ? <p>С {DateText.day(data.start)} по {DateText.day(data.end)} нет записанных рабочих подходов.</p> :
      <p>{quantity(data.workouts, "тренировка", "тренировки", "тренировок")} · {workingSets(data.sets)}. {data.previousSets === 0
        ? "За предыдущую неделю нет записей для сравнения."
        : change === 0 ? "Столько же подходов, сколько неделей ранее."
          : `На ${quantity(Math.abs(change), "подход", "подхода", "подходов")} ${change > 0 ? "больше" : "меньше"}, чем неделей ранее.`}</p>}
    {(data.workouts > 0 || data.previousWorkouts > 0) && <Conditions {...props} data={data} weekly />}
    <h3>Есть ли плато?</h3>
    <p className="progress-caption">Проверка за 5 недель: {DateText.day(trends.window.from)} — {DateText.day(trends.window.through)}. Нужны 4 разных дня, не менее 14 дней между первым и последним, одинаковая нагрузка, число подходов и известный RIR.</p>
    <p>{!trends.comparable ? "Пока недостаточно сопоставимых записей для вывода."
      : trends.flagged ? `Возможное плато или спад повторов: ${trends.flagged} из ${trends.comparable} сопоставимых вариантов.`
        : `Устойчивого спада или плато не видно. Сопоставимых вариантов: ${trends.comparable}.`}</p>
    {trends.flagged > 0 && <ul className="review-series">
      {trends.rows.filter(row => row.flagged).map(({ series, kind, visits }) => (
        <li key={series.key}><button className="review-link" type="button" onClick={() => onStrength(series.key)}>
          <strong>{series.name} · {kind === "plateau" ? "Возможное плато" : "Стало меньше повторов"}</strong>
          <span>{variant(series, visits[0].load)} · {workingSets(visits[0].sets.length)}</span>
          <span>{visits.map(v => v.total).join(" → ")} повт.</span>
          <b>График упражнения</b>
        </button></li>
      ))}
    </ul>}
  </section>;
}
