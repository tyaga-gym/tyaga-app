import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { dateLabel, dateWindowLabel } from "@tyaga-app/core/lib/calendar";
import type { BlockComparison, PeriodChoice } from "@tyaga-app/core/domain/BlockComparison";
import type { ProgramReview, ReviewInput } from "@tyaga-app/core/domain/ProgramReview";
import { trainingEffect, type ExerciseEffect, type TrainingEffect } from "@tyaga-app/core/domain/TrainingEffect";
import "./training-effect.css";

const arrow = <ChevronDown size={17} aria-hidden="true" />;
const status = { gains: "Рост чаще, чем в половине пар", losses: "Повторный спад", same: "Без изменений", mixed: "Разные результаты", few: "Мало сопоставимых пар" };
const result = { gain: "Рост", loss: "Спад", strain: "Меньше запаса", reserve: "Больше запаса", mixed: "Неоднозначно", same: "Без изменений" };
const num = (value: number) => value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
const share = (n: number, total: number) => `${n} из ${total}`;

function Pairs({ row }: { row: ExerciseEffect }) {
  const [all, setAll] = useState(false);
  return <details className="effect-pairs"><summary>Сверить пары · {row.pairs}{arrow}</summary>
    {(all ? row.evidence : row.evidence.slice(0, 3)).map(pair => <div key={pair.before.date} className="effect-pair">
      <b>{result[pair.outcome]} · {pair.count} подх.</b>
      {[pair.before, pair.after].map(s => <div key={s.date}>
        <p><time dateTime={s.date}>{dateLabel(s.date)}</time> · {row.unit ? `${num(s.load)} ${row.unit}` : "Свой вес"}</p>
        <small>Повторы{row.perSide ? " на сторону" : ""}: {s.reps.join(" / ")}</small>
        <small>Запас: {s.reserve.map(num).join(" / ")}{s.fade && " · потеря повторов к концу"}</small>
      </div>)}
    </div>)}
    {row.pairs > 3 && <button className="review-pill" type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Только последние три" : `Все пары (${row.pairs})`}</button>}
    {row.unmatched > 0 && <small>Дат без пары или с несопоставимой записью: {row.unmatched}.</small>}
  </details>;
}
function Exercise({ row }: { row: ExerciseEffect }) {
  return <details className="effect-item" data-result={row.kind}>
    <summary><span><small>{row.day}</small><b>{row.name}</b>
      <strong>{status[row.kind]}</strong>
      {!!row.pairs && <small>Рост: {share(row.gains, row.pairs)} · спад: {share(row.losses, row.pairs)}</small>}
    </span>{arrow}</summary>
    {row.issue ? <p>{row.issue}</p> : <div className="effect-dose">
      {row.unstable && <p>Между парами результат менялся в другую сторону. Устойчивый вывод не делаем.</p>}
      <b>Подходы за одно занятие</b>
      {row.counts.map(d => <div key={d.count} className="effect-bar" data-leader={d.count === row.contrast.count}>
        <div><b>{d.count} подх.</b><b>Рост: {share(d.gains, d.pairs)}</b></div>
        <span aria-hidden="true"><i style={{ width: `${100 * d.gains / d.pairs}%` }} /></span>
        <small>Спад: {share(d.losses, d.pairs)} · потеря повторов в конце: {share(d.fades, d.pairs * 2)} серий</small>
        <small>Запас 0–1: {share(d.close, d.sets)} подх. · из них до отказа: {d.failures}</small>
        <small>Интервал: {d.shortest === d.longest ? d.shortest : `${d.shortest}–${d.longest}`} дн. · средний запас в начале пары: {num(d.startReserve)}</small>
      </div>)}
      <div className="effect-note">
        {row.contrast.count && <b>Рост чаще при {row.contrast.count} подх.</b>}
        <p>{row.contrast.note}</p>
      </div>
      <Pairs row={row} />
    </div>}
  </details>;
}

function Exercises({ report }: { report: TrainingEffect }) {
  const [filter, setFilter] = useState<ExerciseEffect["kind"] | "all">("all");
  const { rows } = report;
  const filters = ["all", "gains", "losses", "same", "mixed", "few"] as const;
  const labels = { all: "Все", gains: "Рост", losses: "Спад", same: "Без изменений", mixed: "Разные", few: "Мало данных" };
  const selected = rows.some(r => r.kind === filter) ? filter : "all";
  const shown = rows.map((row, i) => ({ row, i })).filter(({ row }) => selected === "all" || row.kind === selected);
  return <section className="effect-group" aria-label="Результаты упражнений">
    <small>24 полные недели и текущая · {dateWindowLabel(report)}</small>
    <p>Упражнения ближайших семи дней. Рост — больше веса или повторов, если ни в одном подходе не снизились вес, повторы или запас.</p>
    {rows.length > 1 && <div className="review-pills" role="group" aria-label="Фильтр по результату">
      {filters.map(key => {
        const n = key === "all" ? rows.length : rows.filter(r => r.kind === key).length;
        return n > 0 && <button key={key} type="button" aria-pressed={selected === key} onClick={() => setFilter(key)}>{labels[key]} · {n}</button>;
      })}
    </div>}
    {!rows.length && <p>Не удалось однозначно определить версию программы.</p>}
    {!!rows.length && rows.every(r => r.kind === "few") && <p className="review-note">Для вывода по движению нужны три пары — минимум шесть обычных занятий с записанным запасом повторов (RIR).</p>}
    {shown.map(({ row, i }) => <Exercise key={i} row={row} />)}
    <details><summary>Как сравниваем занятия{arrow}</summary>
      <p>От новых дат к старым берём пары соседних занятий одного дня программы с интервалом 2–13 дней. Дата входит только в одну пару. Учитываем полные серии с одинаковым числом подходов и одним рабочим весом внутри занятия.</p>
      <p>Сверяем технику, сторону, тренажёр и правило веса. Для упражнений со своим весом нужна одна и та же записанная масса. Меньше помощи на гравитроне — больше нагрузка.</p>
      <p>Рост и спад отмечаем, если они встречаются больше чем в половине пар без обратного результата. Отдельно проверяем изменения между парами. Потеря в конце — минимум два повтора от первого подхода к последнему без увеличения запаса.</p>
      <p>Для сравнения объёмов нужны три пары на каждый вариант. Хотя бы в одной паре каждого варианта должны совпасть вес и повторы первого подхода на старте. Разброс интервалов — до двух дней, разница среднего исходного запаса — не больше одного повтора.</p>
      <p>Объём не выделяем, если с ним выше доля спадов, отказов, низкого запаса или потерь повторов. Пропуски, разгрузки, специальные серии и записи с ненадёжным замером отдыха не считаем обычными занятиями.</p>
    </details>
  </section>;
}

function Metrics({ data }: { data: BlockComparison }) {
  const { previous: a, recent: b, common } = data;
  const metrics = [
    ["С ростом", share(a.gains, common.length), share(b.gains, common.length)],
    ["Со спадом", share(a.losses, common.length), share(b.losses, common.length)],
    ["С меньшим запасом", share(a.strain, common.length), share(b.strain, common.length)],
    ["Рабочие подходы", a.sets, b.sets], ["Запас 0–1", share(a.close, a.sets), share(b.close, b.sets)],
    ["Из них без запаса", a.failures, b.failures], ["Потери в конце серии", share(a.fades, a.visits), share(b.fades, b.visits)],
    ["Индекс нагрузки", num(a.local!), num(b.local!)],
  ] as const;
  return <>
    <table className="effect-metrics"><caption>Общих движений: {common.length}</caption>
      <thead><tr><th scope="col">По журналу</th><th scope="col">Раньше</th><th scope="col">Позже</th></tr></thead>
      <tbody>{metrics.map(([name, before, after]) => <tr key={name}><th scope="row">{name}</th><td>{before}</td><td>{after}</td></tr>)}</tbody>
    </table>
    <small>Меньше запаса — тот же вес и повторы стали даваться труднее. Индекс отражает накопленную нагрузку к концу периода: недавние занятия влияют сильнее. Он не измеряет усталость или восстановление.</small>
    <details><summary>Какие движения вошли{arrow}</summary>
      {common.map((m, i) => <div className="effect-pair" key={i}><b>{m.name} · {m.day}</b>
        <p>{result[m.previous]} → {result[m.recent]}</p><small>За занятие: {m.before} → {m.after} подх. · занятий в каждом периоде: {m.visits}</small>
      </div>)}
    </details>
  </>;
}
function Blocks({ report }: { report: TrainingEffect }) {
  const [choice, setChoice] = useState<PeriodChoice>();
  const data = useMemo(() => report.compare(choice), [report, choice]);
  return <section className="effect-group" aria-label="Сравнение блоков">
    <div className="review-pills" role="group" aria-label="Периоды для сравнения">
      {data.marked && <button type="button" aria-pressed={data.choice === "deload"} onClick={() => setChoice("deload")}>До разгрузок</button>}
      {([3, 4, 5] as const).map(n => <button key={n} type="button" aria-pressed={data.choice === n} onClick={() => setChoice(n)}>По {n} нед.</button>)}
    </div>
    <div className="effect-note" role="status">
      <b>{data.choice === "deload" ? `По ${data.length} нед. перед разгрузками` : "Два соседних периода"}</b>
      <small>Раньше · {dateWindowLabel(data.previous)}<br />Позже · {dateWindowLabel(data.recent)}</small>
      <p>{data.summary}</p>
    </div>
    {!!data.common.length && <Metrics data={data} />}
    {!data.marked && <p>Нет двух сопоставимых отрезков перед отмеченными разгрузками. Показаны полные недели, а не подтверждённые мезоциклы.</p>}
    <details><summary>Как сравниваем блоки{arrow}</summary>
      <p>Для сравнения перед разгрузками нужны две отмеченные разгрузочные недели без обычных занятий. Берём одинаковое число недель перед каждой, от трёх до пяти. Иначе можно сравнить два соседних периода. Текущая неделя не входит.</p>
      <p>Только общие упражнения одного дня программы с записями каждую неделю, равным числом занятий и сдвигом дат до двух дней. Внутри периода число подходов неизменно, между периодами может различаться.</p>
      <p>Сравниваем две последние тренировки с двумя первыми. Если дат всего три — с первой. От первой до последней нужны минимум 14 дней. Индекс считаем отдельно с нуля для каждого периода, только по общим движениям.</p>
    </details>
  </section>;
}

export default function TrainingEffectPanel({ input, plan }: { input: ReviewInput; plan: ProgramReview }) {
  const [blocks, setBlocks] = useState(false);
  const report = useMemo(() => trainingEffect(input, plan), [input, plan]);
  return <section className="effect-body" aria-label="Эффективность тренировок">
    <div className="review-pills effect-view" role="group" aria-label="Вид отчёта">
      <button type="button" aria-pressed={!blocks} onClick={() => setBlocks(false)}>Упражнения</button>
      <button type="button" aria-pressed={blocks} onClick={() => setBlocks(true)}>Блоки</button>
    </div>
    {blocks ? <Blocks report={report} /> : <Exercises report={report} />}
    <small>Только прошлые результаты. Они не доказывают причину роста и не меняют программу.</small>
  </section>;
}
