import { lazy, Suspense, useMemo, useState } from "react";
import { orderedSets, measuredPause, sameEffortChange } from "@tyaga-app/core/domain/SessionOutcome";
import { recordedLoad } from "@tyaga-app/core/lib/catalog";
import type { SessionOptions } from "./SessionAdvice";
import type { SetEntry } from "@tyaga-app/core/lib/types";
import { ChartNoAxesCombined, ChevronDown } from "lucide-react";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { SessionComparison, type SessionBaseline, type SessionExerciseComparison } from "@tyaga-app/core/domain/SessionComparison";
import { fmt, recordingLabel, type Workout } from "@tyaga-app/core/lib/model";
import { goalCaption, goalLabel } from "@tyaga-app/core/domain/SeriesGoals";
import { useSeriesGoals } from "../hooks/useSeriesGoals";
import { quantity } from "@tyaga-app/core/lib/quantity";

const SessionAdvice = lazy(() => import("./SessionAdvice"));
const signed = (n: number) => `${n > 0 ? "+" : ""}${fmt(n)}`;
const count = (n: number) => quantity(n, "подход", "подхода", "подходов");

function totalLabel(row: SessionExerciseComparison) {
  const unit = row.metricKind === "duration" ? "с" : "повт.";
  return `${signed(row.totalDelta!)} ${unit} за ${count(row.after.sets.length)}`;
}

function changeLabel(row: SessionExerciseComparison) {
  if (row.trend === "station") return "Проверь, что тренажёр тот же";
  if (row.trend === "mixed") {
    if (row.before.load === row.after.load) return "Лучший подход и сумма изменились по-разному";
    if (row.metricKind === "assistance") return row.after.load < row.before.load ? "Меньше помощи, меньше повторов" : "Больше помощи, больше повторов";
    return row.after.load > row.before.load ? "Вес вырос, повторов меньше" : "Вес снизился, повторов больше";
  }
  if (row.totalDelta) return totalLabel(row);
  if (!row.deltaLabel) return "Лучший подход без изменений";
  return row.deltaLabel.replace("e1RM", "Расчётный 1ПМ");
}

function SetPairs({ row }: { row: SessionBaseline | SessionExerciseComparison }) {
  const [open, setOpen] = useState(false);
  const { entry, metricKind, series } = row;
  const prev = "before" in row ? row.before : undefined;
  const timed = metricKind === "duration";
  const mark = (s: SetEntry) => recordedLoad(entry, s).toLocaleString("ru-RU", { maximumFractionDigits: 3 });
  const label = (s?: SetEntry) => {
    if (!s) return "—";
    if (timed) return `${s.durationSeconds} с`;
    if (metricKind === "reps") return `${s.reps} повт.`;
    return `${mark(s)} × ${s.reps}`;
  };
  const detail = (s?: SetEntry) => {
    if (!s) return null;
    const rest = measuredPause(s);
    return [s.rir !== null && `RIR ${fmt(s.rir)}`, rest !== null && `отдых ${rest} с`].filter(Boolean).join(" · ");
  };
  const old = open && prev ? orderedSets(series, prev.workout) : [];
  const current = open ? orderedSets(series, row.after.workout) : [];
  const delta = (a?: SetEntry, b?: SetEntry) => {
    if (!a || !b) return a ? "Нет подхода" : prev ? "Доп. подход" : "";
    if (!timed && metricKind !== "reps" && recordedLoad(entry, a) !== recordedLoad(entry, b)) return "Другая нагрузка";
    return timed ? `${signed(b.durationSeconds! - a.durationSeconds!)} с` : `${signed(b.reps - a.reps)} повт.`;
  };
  return <div className="session-pairs">
    <button type="button" className="session-pairs-toggle" aria-expanded={open} onClick={() => setOpen(v => !v)}>
      По подходам <span aria-hidden="true">{open ? "−" : "+"}</span>
    </button>
    {open && <div>
      <small>Рабочие подходы по порядку{prev && ": прошлый раз → сейчас"}. {metricKind !== "reps" && !timed && `${recordingLabel(entry)} × повторы.`}</small>
      <ol>{Array.from({ length: Math.max(old.length, current.length) }, (_, i) => {
        const a = old[i], b = current[i];
        return <li key={i}>
          <span>№{i + 1}</span>
          <div>
            <div className="session-pair-line">
              {prev && <span>{label(a)}<small>{detail(a)}</small></span>}
              {prev && <span aria-hidden="true">→</span>}
              <span><b>{label(b)}</b><small>{detail(b)}</small></span>
            </div>
            <small>{delta(a, b)}</small>
          </div>
        </li>;
      })}</ol>
    </div>}
  </div>;
}

function CompareRow({ row, onStrength }: {
  row: SessionBaseline | SessionExerciseComparison;
  onStrength: (key: string) => void;
}) {
  const { entry, name, after, metricKind } = row;
  const match = "before" in row ? row : null;
  const timed = metricKind === "duration";
  const note = [ExecutionIdentity.describe(entry), !entry.machineInstanceId && entry.equipmentNote,
    entry.performedSides && entry.performedSides !== "both" && "повторы на сторону"].filter(Boolean).join(" · ");
  const unit = !timed && metricKind !== "reps" ? recordingLabel(entry) : "";
  const sequence = (visit: typeof after) => visit.sets.map(s => timed ? s.durationSeconds : s.reps).join(" + ");
  const before = match?.before;
  const showSequence = before && before.load === after.load && (before.sets.length > 1 || after.sets.length > 1);
  const sameDay = before && before.workout.date === after.workout.date;
  const effort = before && sameEffortChange(row.series, before, after);
  const records = row.records.slice(row.bestAtLoad ? 1 : 0);
  return <li className="session-compare-row">
    <div className="session-compare-head">
      <strong>{name}</strong>
      <button type="button" className="text-button" aria-label={`График: ${name}${note ? ` · ${note}` : ""}`}
        onClick={() => onStrength(row.key)}><ChartNoAxesCombined size={16} aria-hidden="true" /> График</button>
    </div>
    {note && <small>{note}</small>}
    {before && <small>{sameDay ? "Ранее в тот же день" : DateText.day(before.workout.date)} · «{before.workout.name}»</small>}
    <div className="session-compare-vals">
      <span>{unit && <small>{unit === "кг" ? "Вес, кг" : unit} × повторы</small>}{match && `${match.previousLabel} → `}<b>{row.currentLabel}</b></span>
      {match ? <em className={`session-compare-delta is-${match.trend}`}>{changeLabel(match)}</em>
        : <em>{row.series.top.length > 1 ? "Порядок прошлых записей неизвестен" : "Точка отсчёта"}</em>}
    </div>
    {showSequence && <small>{sequence(before)} → {sequence(after)} {timed ? "с" : "повт."}
      {match.totalDelta === null ? " · число подходов разное, суммы не сравниваем"
        : ` · всего ${before.total} → ${after.total}`}</small>}
    {row.goalAttempt && <div className="session-series-goal">
      <small>Текущая цель · {goalLabel(row.goalAttempt.goal)}</small>
      <strong>{goalCaption(row.goalAttempt)}</strong>
      <small>{row.goalAttempt.missing.map((gap, i) => `№${i + 1}: ${!gap ? "готово" : !row.goalAttempt!.visit.sets[i] ? "нет подхода" : `не хватает ${gap} повт.`}`).join(" · ")}</small>
    </div>}
    {match?.trend === "mixed" && match.totalDelta !== null && <small>{totalLabel(match)}</small>}
    {row.bestAtLoad && <strong className="session-best-reps">Рекорд повторов{metricKind === "reps" ? " со своим весом" :
      metricKind === "assistance" ? " с этой помощью" : " на этом весе"}</strong>}
    {records.length > 0 && <strong className="session-best-reps">{records.join(" · ")}</strong>}
    {before && !timed && before.best.rir !== null && after.best.rir !== null && before.best.rir !== after.best.rir &&
      <small>Запас в лучшем подходе: {fmt(before.best.rir)} → {fmt(after.best.rir)} повт.</small>}
    {effort && <small>{effort}</small>}
    <SetPairs row={row} />
  </li>;
}

/** Одинаковая сводка сразу после сохранения и в любой выбранной записи истории. */
export default function SessionProgress({ accountId, workout, history, timeZone, onStrength, compact = false, config }: {
  config?: SessionOptions;
  accountId?: string;
  workout: Workout;
  history: Workout[];
  timeZone?: string;
  onStrength: (key: string) => void;
  compact?: boolean;
}) {
  const goals = useSeriesGoals(accountId);
  const [opened, setOpened] = useState(false);
  const report = useMemo(() => SessionComparison.compare(workout, history, timeZone, goals), [workout, history, timeZone, goals]);
  if (!report) return null;
  const { exercises, baselines, previousDate, previousName, setsDelta, volumeDeltaPct, commonVolume, minutesDelta } = report;
  const rows = [...exercises, ...baselines];
  const gains = exercises.filter(row => row.trend === "up");
  const lead = gains[0];
  const summary = gains.length > 1 ? `С прибавкой: ${gains.length} из ${exercises.length}`
    : lead ? `${lead.name} · ${changeLabel(lead)}`
      : exercises.length === 1 ? changeLabel(exercises[0])
        : exercises.length ? `Сравнений: ${exercises.length}`
          : baselines.some(row => row.series.top.length > 1) ? "Нет однозначной прошлой записи" : "Первая запись для сравнения";
  const hits = rows.filter(row => row.goalAttempt?.remaining === 0);
  const records = rows.filter(row => row.records.length);
  return <details className="session-compare" onToggle={event => setOpened(event.currentTarget.open)}>
    <summary><span><strong>Прогресс за тренировку</strong><small>{summary}</small>
      {hits.length > 0 ? <small>{hits.length === 1 ? `Цель выполнена · ${hits[0].name}` : `Выполнено целей: ${hits.length}`}</small>
        : records.length > 0 && <small>{records[0].records[0]} · {records[0].name}{records.length > 1 && ` и ещё ${records.length - 1}`}</small>}
    </span><ChevronDown size={18} aria-hidden="true" /></summary>
    {commonVolume && previousDate && <p><b>Общие упражнения: {commonVolume.count}</b> · относительно {DateText.day(previousDate)}<br />
      Рабочий тоннаж: {fmt(commonVolume.before)} → {fmt(commonVolume.after)} кг ({signed(commonVolume.delta)} кг). Только обычные подходы со свободным весом.</p>}
    {opened && config && accountId && <Suspense fallback={<p role="status">Проверяем план…</p>}>
      <SessionAdvice config={config} accountId={accountId} timeZone={timeZone} history={history} workout={workout} goals={goals} rows={rows} />
    </Suspense>}
    <p>{DateText.day(workout.date)} · «{workout.name}»</p>
    {exercises.length > 0 && <p>Для каждого движения — последний раз в том же варианте.{workout.routineId && " Сначала ищем в этой программе, затем во всём журнале."} Берём самый тяжёлый рабочий вес или минимальную помощь, на этой отметке — лучший подход. Разминку, разгрузку и специальные подходы пропускаем.</p>}
    <ul className="session-compare-list">
      {rows.map(row => <CompareRow key={row.key} row={row} onStrength={onStrength} />)}
    </ul>
    {compact && previousDate && setsDelta !== null && <p>Вся тренировка по сравнению с «{previousName}» за {DateText.day(previousDate)}:
      {` ${setsDelta ? `${signed(setsDelta)} раб. подх.` : "столько же рабочих подходов"}`}
      {minutesDelta !== null && ` · ${signed(minutesDelta)} мин`}
      {volumeDeltaPct !== null && ` · рабочий тоннаж свободных весов ${signed(volumeDeltaPct)}%`}. Состав упражнений мог измениться.</p>}
  </details>;
}
