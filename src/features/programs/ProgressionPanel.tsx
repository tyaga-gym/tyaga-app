import { lazy, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { addCalendarDays, dateLabel, dateWindowLabel } from "@tyaga-app/core/lib/calendar";
import { adaptiveProgression, type AdaptationReport } from "@tyaga-app/core/domain/AdaptiveProgression";
import { adaptationJournal } from "@tyaga-app/core/domain/AdaptationHistory";
import { GymInventoryStore } from "@tyaga-app/core/domain/GymInventory";
import type { ProgramReview, ReviewInput } from "@tyaga-app/core/domain/ProgramReview";
import { SmartCoach } from "@tyaga-app/core/domain/SmartCoach";
import { SeriesGoals, type SeriesGoal } from "@tyaga-app/core/domain/SeriesGoals";
import { useCoachMemory } from "../../hooks/useCoachMemory";
import { useSeriesGoals } from "../../hooks/useSeriesGoals";
import { useStorageRevision } from "../../lib/useNow";
import type { ReviewProps } from "./ProgramReviewDetails";
import WeeklyVolumePanel from "./WeeklyVolumePanel";
import "./progression.css";

type Row = AdaptationReport["rows"][number];
type Props = { config: ReviewProps; plan: ProgramReview; input: ReviewInput };
const icon = <ChevronDown size={17} aria-hidden="true" />;
const trends = { load: "Выше нагрузка при тех же или лучших повторах и запасе", moreReps: "Больше повторов без снижения запаса",
  moreReserve: "Больше запаса при том же результате", fewer: "Меньше повторов без роста запаса", plateau: "Без изменений при малом запасе",
  reserve: "Остался запас, спад не подтверждён", variable: "Результаты неоднозначны", insufficient: "Устойчивой динамики пока нет" };
const signals = { single: "Для общего вывода нужны два разных основных упражнения.", improving: "Минимум два основных движения улучшились, противоречий среди сравнимых нет.",
  falling: "В нескольких основных движениях повторов стало меньше.", stalled: "В нескольких основных движениях повторы и запас не меняются.",
  mixed: "Нет общего направления по основным движениям." };
const categories = { weight: "Прибавить нагрузку", reps: "Добавить повтор", hold: "Закрепить", observe: "Только наблюдение",
  recover: "Сначала восстановление", reduce: "Сократить объём", rotate: "Рассмотреть замену" };
const mark = (row: Row, load: number) => row.unit ? `${load.toLocaleString("ru-RU", { maximumFractionDigits: 3 })} ${row.unit}` : "Свой вес";
function title(row: Row) {
  const a = row.advice;
  const last = row.samples.at(-1);
  const side = row.side === "left" ? " слева" : row.side === "right" ? " справа" : row.perSide ? " на сторону" : "";
  if (a.kind === "weight" && last) return `${mark(row, a.load)} · ${last.reps.length} × ${a.reps}${side}`;
  if (a.kind === "reps" && last) return `${mark(row, last.load)} · подход №${a.set}: ${last.reps[a.set - 1]} → ${a.reps} повт.${side}`;
  if (a.kind === "reduce" && last) return `Рабочие подходы: ${last.reps.length} → ${a.count}`;
  if (a.kind === "rotate") return a.name;
}

function Movement({ row }: { row: Row }) {
  const next = title(row);
  const last = row.samples.at(-1);
  if (!last) return <div className="adapt-move adapt-empty" data-step={row.advice.kind}>
    <small>{row.day} · {categories[row.advice.kind]}</small><b>{row.name}</b><small>{row.advice.reason}</small>
  </div>;
  return <details className="adapt-move" data-step={row.advice.kind}>
    <summary><span><small>{row.day} · {categories[row.advice.kind]}</small><b>{row.name}</b>
      {next && <strong>{next}</strong>}
      {!next && <small>{row.advice.reason}</small>}
    </span>{icon}</summary>
    {next && <p>{row.advice.reason}</p>}
    <p className="adapt-trend">{trends[row.trend]}</p>
    <small>{row.free ? "Свободные тренировки, без других программ" : "Из этого дня программы"} · {row.side === "left" ? "левая сторона · " : row.side === "right" ? "правая сторона · " : row.perSide ? "повторы на сторону · " : ""}рабочие подходы на основной отметке</small>
    <ol aria-label={`Рабочие серии: ${row.name}`}>{row.samples.map((s, i) => <li key={i}>
      <div><time dateTime={s.date}>{dateLabel(s.date)}</time><b>{mark(row, s.load)}</b></div>
      <div><span>Повторы</span><b>{s.reps.join(" · ")}</b></div>
      <div><span>RIR</span><span>{s.rir.map(n => n === null ? "—" : n.toLocaleString("ru-RU")).join(" · ")}</span></div>
    </li>)}</ol>
    {(row.advice.kind === "weight" || row.advice.kind === "reps") && <small>Диапазон программы: {row.range.min}–{row.range.max} повт. Последняя нагрузка: {mark(row, last.load)}.</small>}
  </details>;
}

function GroupHistory({ report, today }: { report: AdaptationReport; today: string }) {
  const window = (start: number) => dateWindowLabel({ from: addCalendarDays(today, start), through: addCalendarDays(today, start + 6) });
  return <details className="adapt-groups">
    <summary>Динамика мышечных групп · {report.groups.length}{icon}</summary>
    <p>Весь журнал · {window(-13)} → {window(-6)}. Слева предыдущие 7 дней, справа последние. Подходы показывают нагрузку, а не рост мышц.</p>
    <p>Тяжёлые (RIR до 3) входят в прямые или косвенные. Пропущенный RIR не считаем нулём. Стабилизация не входит.</p>
    {!report.groups.length && <p>За эти две недели нет записанной динамической нагрузки.</p>}
    {report.groups.map(g => <details className="review-row" key={g.id}>
      <summary><span>{g.label}<small>Прямые: {g.previous.direct} → {g.current.direct} · Косвенные: {g.previous.indirect} → {g.current.indirect}</small>
        {g.loaded && <small>Есть остаточная нагрузка</small>}</span>{icon}</summary>
      <p>Дни: {g.previous.days} → {g.current.days} · Тяжёлые: {g.previous.hard} → {g.current.hard} · Без RIR: {g.previous.unknownRir} → {g.current.unknownRir}</p>
      <p>{signals[g.signal]}</p>
      <ul>{report.rows.filter(r => r.primary.includes(g.id)).map((r, i) => <li key={i}>{r.name} · {r.day}: {trends[r.trend].toLocaleLowerCase("ru")}</li>)}</ul>
    </details>)}
  </details>;
}

const filters = {
  all: "Все", gain: "Прибавить", adjust: "Пересмотреть", hold: "Закрепить", observe: "Без совета",
};
function category(row: Row) {
  switch (row.advice.kind) {
    case "reps": case "weight": return "gain";
    case "reduce": case "rotate": case "recover": return "adjust";
    default: return row.advice.kind;
  }
}
const MesocyclePanel = lazy(() => import("./MesocyclePanel"));
const PersonalCoachPanel = lazy(() => import("./PersonalCoachPanel"));
function settings(input: ReviewInput, config: ReviewProps, today: string, goals: readonly SeriesGoal[], lesson: ReturnType<typeof useCoachMemory>["lesson"]) {
  const { accountId, routines, volumeReferences, bodyMassKg, deload } = config;
  const { timeZone, nowMs, workouts, energyStatus, profile } = input;
  const history = adaptationJournal(workouts, today, timeZone, new Date(nowMs));
  const currentBodyweightKg = bodyMassKg ?? undefined;
  const coach = SmartCoach.analyze(history, routines, today, timeZone, new Date(nowMs), accountId, deload,
    { lesson, energyStatus, seriesGoals: goals, isLongLimbed: profile?.longLevers, currentBodyweightKg, volumeReferences }).v2;
  return { coach, lesson, currentBodyweightKg, goals, inventory: GymInventoryStore.read(accountId), volumeReferences };
}
export default function ProgressionPanel({ input, config, plan, view, refresh }: Props & { view?: "weekly" | "block" | "coach"; refresh?: () => ReviewInput }) {
  const { accountId, volumeReferences } = config;
  const goals = useSeriesGoals(accountId);
  const { lesson, snapshot, memory } = useCoachMemory(config.demo || config.readOnly ? undefined : accountId, input);
  const revision = useStorageRevision(["tyaga:feel", "tyaga:gym-inventory-change", "tyaga:nutrition-change", "storage"]);
  const [filter, setFilter] = useState<keyof typeof filters>("all");
  const today = plan.from;
  const options = useMemo(() => {
    void revision;
    return settings(input, config, today, goals, lesson);
  }, [revision, input, config, today, goals, lesson]);
  const report = useMemo(() => view ? undefined : adaptiveProgression(input, plan, options), [view, input, plan, options]);
  if (view === "coach" && refresh) return <PersonalCoachPanel input={input} plan={plan} options={options} accountId={accountId}
    snapshot={snapshot} memory={memory} refresh={refresh} settings={current => settings(current, config, today, SeriesGoals.read(accountId) ?? [], lesson)} />;
  if (view === "block") return <MesocyclePanel input={input} plan={plan} options={options} trends={trends} />;
  if (!report) return <WeeklyVolumePanel input={input} plan={plan} options={options} references={volumeReferences} trends={trends} />;
  const { rows } = report;
  const selected = rows.some(r => category(r) === filter) ? filter : "all";
  return <section aria-label="Прогрессия по журналу" className="adapt-body">
    <p>Открой упражнение, чтобы сверить подходы. Это ориентиры на следующий раз, а не правки плана. Если программа уже прибавила вес, не добавляй его второй раз.</p>
    {report.pause && <p className="review-note" role="status">{report.pause}. Прибавка и замены по журналу на паузе.</p>}
    <GroupHistory report={report} today={today} />
    <details><summary>Как сравниваем серии{icon}</summary>
      <p>Сравниваем вес, повторы и запас (RIR) каждого подхода. Для устойчивой динамики нужны четыре разных дня за 35 дней, от первого до последнего — не меньше двух недель. Две последние серии сравниваем с двумя предыдущими.</p>
      <p>Для отдельного шага достаточно двух полных занятий. Прибавка веса — только после двух подтверждений верхней границы с запасом. Прочерк — нет записи. В гравитроне меньше помощи означает больше нагрузки.</p>
      <p>Записи разных программ не объединяем. Учитываем технику, сторону и тренажёр. Для смены изолирующего движения проверяем стаж варианта за 8 недель. Здесь действуют и фильтры инвентаря и движений ниже.</p>
    </details>
    <div role="group" aria-label="Отбор по рекомендации" className="review-pills">{(Object.keys(filters) as (keyof typeof filters)[]).map(id => {
      const count = id === "all" ? rows.length : rows.filter(r => category(r) === id).length;
      return count ? <button type="button" key={id} aria-pressed={selected === id} onClick={() => setFilter(id)}>{filters[id]} · {count}</button> : null;
    })}</div>
    {rows.filter(row => selected === "all" || category(row) === selected).map((row, i) =>
      <Movement key={`${row.routineId}:${row.id}:${i}`} row={row} />)}
  </section>;
}
