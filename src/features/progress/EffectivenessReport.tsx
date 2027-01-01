import { useMemo, useState } from "react";
import { ChartNoAxesCombined, ChevronDown } from "lucide-react";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { compareTechnique, exerciseEffectiveness, gainCount, type EffectRow } from "@tyaga-app/core/domain/ExerciseEffectiveness";
import type { WeakLinkSource } from "@tyaga-app/core/domain/WeakLinkAnalyzer";
import { daysBetween } from "@tyaga-app/core/lib/calendar";
import { quantity, workingSets } from "@tyaga-app/core/lib/quantity";
import type { Workout } from "@tyaga-app/core/lib/types";
import { useLiveClock } from "../../lib/useNow";
import { TrendSources } from "./TrendSources";
import { issues, outcomes } from "./effectLabels";
import { trendAmount, trendMark, trendVariant } from "./trendLabels";

type Actions = { onStrength: (key: string) => void; onOpen: (source: WeakLinkSource) => void };
type Props = Actions & { workouts: Workout[]; today: string; timeZone: string };
const steps = { gain: ["↑", "прибавка"], loss: ["↓", "спад"], same: ["=", "без изменений"], reserve: ["+", "больше запаса"], strain: ["−", "меньше запаса"], mixed: ["≈", "встречные изменения"] } as const;

function Steps({ row }: { row: EffectRow }) {
  return <span className="ef-steps" role="img" aria-label={`От занятия к занятию: ${row.steps.map(s => steps[s][1]).join(", ")}`}>
    {row.steps.map((s, i) => <span key={i} data-step={s} aria-hidden="true">{steps[s][0]}</span>)}
  </span>;
}

function Evidence({ row, onOpen, onStrength }: Actions & { row: EffectRow }) {
  const { visits, series } = row;
  return <>
    {!row.issue && series.spec.loadMode.includes("bodyweight") && <p>Масса тела: {trendAmount(series.entry.bodyMassKg!)} кг.</p>}
    <button className="pt-graph" type="button" onClick={() => onStrength(series.key)}>
      <ChartNoAxesCombined size={17} aria-hidden="true" />Открыть в «Силе»
    </button>
    {visits.length > 0 && <TrendSources series={series} visits={visits} onOpen={onOpen} />}
  </>;
}

function Result({ row, ...actions }: Actions & { row: EffectRow }) {
  const [open, setOpen] = useState(false);
  const { series, kind, issue, visits, stoppedOn } = row;
  const [label, detail] = kind === "blocked" ? issues[issue!] : outcomes[kind];
  const variant = trendVariant(series);
  const first = visits[0], last = visits.at(-1)!;
  return <article className="personal-trend" data-result={kind}>
    <button type="button" className="pt-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="pt-line"><strong>{series.name}</strong><ChevronDown size={18} aria-hidden="true" /></span>
      {variant && <small>{variant}</small>}
      <b>{label}</b>
      {issue ? <small>{stoppedOn ? `Проверь запись за ${DateText.day(stoppedOn)}` : `Дней с записями: ${new Set(visits.map(v => v.workout.date)).size}`}</small> : <>
        <span>{first.load === last.load && visits.some(v => v.load !== first.load) ? `Вес менялся · сейчас ${trendMark(series, last.load)}`
          : `${first.load !== last.load ? `${trendMark(series, first.load)} → ` : ""}${trendMark(series, last.load)}`} · {workingSets(last.sets.length)}</span>
        <span>{first.total !== last.total ? `${first.total} → ${last.total}` : visits.every(v => v.total === last.total) ? last.total
          : visits.map(v => v.total).join(" → ")} повт. за тренировку</span>
        <Steps row={row} />
        <small>{kind === "plateau" ? `Без изменений: ${daysBetween(first.workout.date, last.workout.date)} дн. · ${quantity(visits.length, "тренировка", "тренировки", "тренировок")}` : `Прибавок: ${gainCount(row)} из 5 переходов`}</small>
      </>}
    </button>
    {open && <div className="pt-proof">
      <p>{detail}</p>
      {!issue && <small>Последние пять переходов: {row.steps.map(s => steps[s][1]).join(" · ")}.</small>}
      <Evidence row={row} {...actions} />
    </div>}
  </article>;
}

function Comparison({ variants, ...actions }: Actions & { variants: EffectRow[] }) {
  const [one, setOne] = useState(variants[0].series.key);
  const [two, setTwo] = useState(variants[1].series.key);
  const a = variants.find(v => v.series.key === one) ?? variants[0];
  const b = variants.find(v => v.series.key === two && v !== a) ?? variants.find(v => v !== a)!;
  const pair = compareTechnique(a, b);
  const delta = "field" in pair ? pair.left.filter(Boolean).length - pair.right.filter(Boolean).length : 0;
  function choice(row: EffectRow, other: EffectRow, select: (key: string) => void, side: string) {
    if (variants.length < 3) return null;
    return <details className="pt-rules"><summary>Вариант {side}: {trendVariant(row.series) || "Без пометок"}</summary>
      {variants.filter(v => v !== other).map(v => <button key={v.series.key} className="pt-group" type="button" aria-pressed={row === v}
        onClick={() => select(v.series.key)}>{trendVariant(v.series) || "Без пометок"}</button>)}
    </details>;
  }
  return <section className="ef-compare" aria-label={`Сравнение: ${a.series.name}`}>
    <h3>{a.series.name}</h3>
    {choice(a, b, setOne, "А")}{choice(b, a, setTwo, "Б")}
    <div className="pt-rows" aria-live="polite">
      {"issue" in pair ? <p>{pair.issue}</p> : <>
        <small>{pair.field} · {trendMark(a.series, a.visits[0].load)} · {workingSets(a.visits[0].sets.length)}</small>
        <strong>{delta ? `${trendVariant((delta > 0 ? a : b).series)}: на ${quantity(Math.abs(delta), "тренировку", "тренировки", "тренировок")} больше без потери повторов.`
          : "В обоих вариантах одинаково часто удавалось удержать повторы."}</strong>
        <p>Засчитываем тренировку, если в каждом подходе повторов не меньше, чем в прошлый раз.</p>
      </>}
      {[a, b].map((row, i) => {
        const held = "issue" in pair ? undefined : i ? pair.right : pair.left;
        return <div key={row.series.key} className="pt-group">
          <strong>{trendVariant(row.series) || "Без пометок"}</strong>
          {held ? <>
            <b>Без потери повторов: {held.filter(Boolean).length} из 5</b>
            <span className="ef-steps" role="img" aria-label={`От занятия к занятию: ${held.map(ok => ok ? "без потери" : "потеря повторов").join(", ")}`}>
              {held.map((ok, j) => <span key={j} data-step={ok ? "gain" : "loss"} aria-hidden="true">{ok ? "✓" : "−"}</span>)}
            </span>
            <small>Повторы за занятие: {row.visits.slice(-6).map(v => v.total).join(" → ")}</small>
          </> : <small>{row.issue ? issues[row.issue][0] : "Есть шесть сопоставимых дней"}</small>}
          <details className="pt-rules"><summary>Даты и подходы</summary>
            <div className="pt-rows"><Evidence row={{ ...row, visits: row.visits.slice(-6) }} {...actions} /></div>
          </details>
        </div>;
      })}
    </div>
    {"field" in pair && <p>Вес и запас в каждой позиции совпадают. Даже если один вариант ровнее, причина может быть в порядке упражнений, отдыхе или усталости.</p>}
  </section>;
}

function Technique({ rows, ...actions }: Actions & { rows: EffectRow[] }) {
  const groups = new Map<string, EffectRow[]>();
  for (const row of rows) {
    const id = row.series.entry.exerciseId;
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }
  const pairs = [...groups.values()].filter(g => g.length > 1);
  const [limit, setLimit] = useState(3);
  if (!pairs.length) return <p>Пока нет двух вариантов одного упражнения. Отмечай, например, ширину хвата в жиме. Нужны по шесть тренировок на каждый вариант.</p>;
  return <>
    {pairs.slice(0, limit).map(variants => <Comparison key={variants[0].series.entry.exerciseId} variants={variants} {...actions} />)}
    {pairs.length > limit && <button className="pt-link" type="button" onClick={() => setLimit(limit + 3)}>Ещё упражнения</button>}
  </>;
}

export function EffectivenessReport({ workouts, today, timeZone, ...actions }: Props) {
  const now = useLiveClock();
  const { rows, from, through, comparable } = useMemo(() => exerciseEffectiveness(workouts, { today, timeZone, now }), [workouts, today, timeZone, now]);
  const [technique, setTechnique] = useState(false);
  const [limit, setLimit] = useState(4);
  const gains = rows.filter(r => r.kind === "gain").length;
  const plateaus = rows.filter(r => r.kind === "plateau").length;
  return <section className="personal-trends ef-report" aria-label="Моя динамика за 12 недель">
    <small>{DateText.day(from)} — {DateText.day(through)}</small>
    {!rows.length ? <p>Пока нет рабочих серий. Запиши упражнение из каталога, вес, повторы и запас (RIR). Для вывода нужны шесть тренировок с одной техникой.</p> : <>
      <div className="ef-modes" role="group" aria-label="Вид отчёта">
        <button type="button" aria-pressed={!technique} onClick={() => setTechnique(false)}>Результаты</button>
        <button type="button" aria-pressed={technique} onClick={() => setTechnique(true)}>Техника</button>
      </div>
      {technique ? <Technique rows={rows} {...actions} /> : <>
        <h3>Сопоставимых вариантов: {comparable} из {rows.length}</h3>
        {comparable > 0 ? <p>Прибавка удержалась: {gains}. Возможное плато: {plateaus}.</p> : <p>Пока недостаточно данных. Раскрой вариант, чтобы узнать, чего не хватает.</p>}
        {rows.slice(0, limit).map(row => <Result key={row.series.key} row={row} {...actions} />)}
        {rows.length > limit && <button type="button" className="pt-link" onClick={() => setLimit(limit + 6)}>Показать ещё · осталось {rows.length - limit}</button>}
      </>}
      <p>Это изменения результата в журнале, а не измерение роста мышц.</p>
      <details className="pt-rules">
        <summary>Как читать отчёт</summary>
        <p>Берём последние шесть дней с этим вариантом за 12 недель. Между первым и последним — от 14 дней, между соседними — 2–13 дней. Последняя запись — за последние две недели.</p>
        <p>В каждой тренировке нужен один рабочий вес, между тренировками он может меняться. Сверяем число подходов, повторы и RIR по порядку. Меньше помощи на гравитроне — больше нагрузка.</p>
        <p>Пять знаков — изменения от тренировки к тренировке: ↑ прибавка, ↓ спад, = без изменений, + или − изменение запаса, ≈ встречные изменения. Сначала идут варианты с подтверждённым ростом, среди них — с более частыми прибавками.</p>
        <p>Для плато проверяем и более ранние даты: нужны 42 дня без изменений при RIR 0–1 в каждом подходе.</p>
        <p>Для сравнения техники меняется один записанный параметр. Нужны одинаковые начальные повторы, одна нагрузка и одинаковый RIR по подходам. Сопоставляем занятия с разницей до трёх дней. Неизвестный отдых проверить нельзя.</p>
        <p>Учитываем обычные серии из актуального каталога. Упражнения на время, личные карточки и старые правила записи веса не участвуют.</p>
      </details>
    </>}
  </section>;
}
