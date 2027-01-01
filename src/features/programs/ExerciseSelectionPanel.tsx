import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { DateText } from "@tyaga-app/core/domain/DateText";
import type { EffectRow } from "@tyaga-app/core/domain/ExerciseEffectiveness";
import { gearNames } from "@tyaga-app/core/domain/ExerciseGear";
import { exerciseSelection, type SelectionKind, type SelectionRow } from "@tyaga-app/core/domain/ExerciseSelection";
import { positionLabels } from "@tyaga-app/core/domain/MuscleLengthMap";
import type { ProgramReview, ReviewInput } from "@tyaga-app/core/domain/ProgramReview";
import { dateWindowLabel, daysBetween } from "@tyaga-app/core/lib/calendar";
import { quantity } from "@tyaga-app/core/lib/quantity";
import { issues, outcomes } from "../progress/effectLabels";
import { trendAmount, trendMark, trendVariant } from "../progress/trendLabels";
import { TrendSources } from "../progress/TrendSources";
import type { ReviewProps } from "./ProgramReviewDetails";
import "../../styles/programs/exercise-selection.css";

type Actions = Pick<ReviewProps, "onOpenWorkoutSource" | "onOpenExerciseDetail">;
type Props = Actions & { input: ReviewInput; plan: ProgramReview };
const labels: Record<SelectionKind, string> = { keep: "Оставить", check: "Проверить", consider: "Рассмотреть замену", observe: "Без рекомендации" };
const arrow = <ChevronDown size={17} aria-hidden="true" />;

function RecordSummary({ effect }: { effect: EffectRow }) {
  const { series, visits, issue, stoppedOn, kind } = effect;
  if (kind === "blocked") return <div><strong>{issues[issue!][0]}</strong>
    <p>{issues[issue!][1]} {stoppedOn && `Проверь запись за ${DateText.day(stoppedOn)}.`}</p></div>;
  const first = visits[0], last = visits.at(-1)!;
  const plateau = kind === "plateau";
  return <div className="selection-record">
    <strong>{outcomes[kind][0]} · {quantity(visits.length, "тренировка", "тренировки", "тренировок")}</strong>
    {[first, last].map(v => <div key={v.workout.id}>
      <time dateTime={v.workout.date}>{DateText.day(v.workout.date)}</time>
      <span>{trendMark(series, v.load)} · {v.sets.map(s => s.reps).join(" + ")} повт.</span>
      <small>Запас: {v.sets.map(s => trendAmount(s.rir!)).join(" / ")}</small>
    </div>)}
    {series.spec.loadMode.includes("bodyweight") && <small>Масса тела: {trendAmount(series.entry.bodyMassKg!)} кг.</small>}
    {plateau && <p>{daysBetween(first.workout.date, last.workout.date)} дн. без изменения веса, повторов и запаса. В каждом подходе оставалось не больше одного повтора.</p>}
  </div>;
}

function ExerciseRow({ row, onOpenWorkoutSource, onOpenExerciseDetail }: Actions & { row: SelectionRow }) {
  const [expanded, setExpanded] = useState(false);
  const [sources, setSources] = useState(false);
  const { kind, reason, line, effect, model, phase, cue, peers, option } = row;
  const variant = effect ? trendVariant(effect.series) : model?.technique;
  const repeat = phase?.repeat;
  return <details className="selection-row" data-verdict={kind} onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary><span><small>{line.day} · №{line.index + 1}</small><strong>{line.name}</strong>
      <b>{labels[kind]}</b></span>{arrow}</summary>
    {expanded && <div className="selection-detail">
      {variant && <small>{variant}</small>}
      {reason && <p className="selection-reason">{reason}</p>}
      {effect && <RecordSummary effect={effect} />}
      {!!peers.length && <div><strong>Похожая нагрузка</strong>
        <p>{peers.map(p => `${p.name} · ${p.day} №${p.index + 1}`).join("; ")}. Совпадают движение, опора и акцент нагрузки. Это может быть частью плана.</p></div>}
      {phase && phase.marked > 0 && <div><strong>По твоим отметкам</strong>
        {repeat ? <p>{phase.labels[repeat.phase]} · {repeat.count} из {phase.days.length} дн. {repeat.phase !== "even" && "Это ощущение, а не признак слабости конкретной мышцы."}</p>
          : <p>{phase.issue ?? `Дней с отметкой: ${phase.marked} из ${phase.days.length}. Устойчивого совпадения пока нет.`}</p>}
        {phase.trial && <p>{phase.trial.drill}</p>}
      </div>}
      {cue && <div><strong>{cue.basis === "measurements" ? "По твоим замерам" : "Режим «Длинные рычаги»"}</strong><p>{cue.text}</p></div>}
      {option && <div className="selection-option">
        <small>Вариант для сравнения</small>
        <strong>{option.name}</strong>
        <small>{option.gear.length ? option.gear.map(k => gearNames[k]).join(" · ") : "Без обязательного инвентаря"}</small>
        <p>{option.reason}</p>
        {option.cue && <p>{option.cue}</p>}
        <p>Подбери вес заново. Не переноси килограммы из исходного упражнения.</p>
        {onOpenExerciseDetail && <button className="review-pill" type="button" aria-label={`Открыть упражнение: ${option.name}`} onClick={() => onOpenExerciseDetail(option.id)}>
          Открыть упражнение <ChevronRight size={16} aria-hidden="true" /></button>}
      </div>}
      {model && <details><summary>Механика движения{arrow}</summary>
        {model.issue ? <p>{model.issue}</p> : <>
          <small>Модель каталога · {model.equipment}</small>
          <ul>{model.areas.map(a => <li key={a.region}><b>{a.label}</b> · {positionLabels[a.position]}. {a.reason}</li>)}</ul>
          <p>{model.resistance.force} {model.resistance.limit}</p>
          {option && <p><b>{option.name}.</b> {option.force} {option.limit}</p>}
        </>}
      </details>}
      {effect && effect.visits.length > 0 && onOpenWorkoutSource && <details onToggle={e => setSources(e.currentTarget.open)}>
        <summary>Тренировки и подходы{arrow}</summary>
        {sources && <TrendSources series={effect.series} visits={[...effect.visits].reverse()} onOpen={onOpenWorkoutSource} />}
      </details>}
    </div>}
  </details>;
}

export default function ExerciseSelectionPanel({ input, plan, ...actions }: Props) {
  const report = useMemo(() => exerciseSelection(input, plan), [input, plan]);
  const [day, setDay] = useState("");
  const [limit, setLimit] = useState(6);
  const days = new Map(report.rows.map(({ line }) => [line.routineId, line.day]));
  const selected = days.has(day) ? day : "";
  const rows = selected ? report.rows.filter(r => r.line.routineId === selected) : report.rows;
  const counts = (Object.keys(labels) as SelectionKind[]).map(kind => ({ kind, n: rows.filter(r => r.kind === kind).length }));
  return <section className="selection-panel" aria-label="Подбор упражнений по журналу">
    <p>Журнал за 12 недель · {dateWindowLabel(report)}. Сравниваем только записи того же дня программы. План не меняется.</p>
    {days.size > 1 && <label>День программы<select value={selected} onChange={e => { setDay(e.target.value); setLimit(6); }}>
      <option value="">Все дни</option>{[...days].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>}
    <div className="selection-counts" role="status">{counts.filter(c => c.n).map(c => <span key={c.kind}><b>{c.n}</b> {labels[c.kind]}</span>)}</div>
    {rows.slice(0, limit).map(row => <ExerciseRow key={JSON.stringify([row.line.routineId, row.line.index, row.line.id])} row={row} {...actions} />)}
    {rows.length > limit && <button className="review-pill" type="button" onClick={() => setLimit(limit + 6)}>Показать ещё · осталось {rows.length - limit}</button>}
    <details><summary>Как устроен подбор{arrow}</summary>
      <p>Сверяем технику, сторону, станцию, число рабочих подходов и запас повторов (RIR). Нужны шесть тренировок за 14 дней или дольше, последняя — меньше двух недель назад. Свободные занятия не добавляем.</p>
      <p>Замена — вариант для проверки, если не менее 42 дней подряд при RIR 0–1 результат не менялся. Сохраняем движение и прямые цели. Учитываем фильтры из раздела «Что можно изменить», исключения и восстановление.</p>
      <p>Замеры помогают настроить движение, но не определяют «правильное» упражнение. Прибавка в журнале не измеряет рост мышц. Для трудного участка смотрим до пяти последних дней с тяжёлыми подходами в этой серии.</p>
    </details>
  </section>;
}
