import { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { phaseHistory, type phaseObservations } from "@tyaga-app/core/domain/PhaseHistory";
import { ExerciseAvoidStore } from "@tyaga-app/core/domain/SubstitutionPolicy";
import type { ExerciseResults } from "@tyaga-app/core/domain/ExerciseResults";
import type { WeakLinkSource } from "@tyaga-app/core/domain/WeakLinkAnalyzer";
import { exerciseForEntry, fmt, recordingLabel, type WorkoutExercise } from "@tyaga-app/core/lib/model";
import { useBiomechanicsProfile } from "../../lib/useBiomechanicsProfile";
import { useStorageRevision } from "../../lib/useNow";

type Props = {
  accountId: string; series: ExerciseResults; today: string; load?: number; pause?: string;
  onOpen: (source: WeakLinkSource) => void;
};

function loadText(entry: WorkoutExercise, value: number) {
  return exerciseForEntry(entry)?.recording.loadMode === "bodyweight" ? "Без веса" : `${fmt(value)} ${recordingLabel(entry)}`;
}

export function PhaseSourceDays({ report, entry, onOpen, showComparison }: {
  report: NonNullable<ReturnType<typeof phaseObservations>>;
  entry: WorkoutExercise;
  onOpen: Props["onOpen"];
  showComparison?: boolean;
}) {
  const { labels, days, comparison } = report;
  const first = showComparison ? comparison?.first : undefined;
  return (first ? [first, ...days] : days.slice()).reverse().map(day => <div key={day.date}>
    <time dateTime={day.date}>{DateText.day(day.date)}{day === first && " · только для сравнения"}</time>
    {day.sources.map(({ workout, set, load }) => <button type="button" key={`${workout.id}:${set.id}`}
      onClick={() => onOpen({ workout, setId: set.id })}>
      <span>{day.phase === "missing" ? "Без отметки" : labels[set.hardestPhase!]}
        <small>{loadText(entry, load)} × {set.reps} · RIR {fmt(set.rir!)}</small></span>
      <ChevronRight size={17} aria-hidden="true" />
    </button>)}
  </div>);
}

export function PhaseReport({ accountId, series, today, load, pause, onOpen }: Props) {
  const profile = useBiomechanicsProfile(accountId);
  const revision = useStorageRevision(["tyaga:avoid-exercises-change", "storage"]);
  const report = useMemo(() => {
    void revision;
    const excluded = new ExerciseAvoidStore(accountId).ids().has(series.entry.exerciseId);
    return phaseHistory(series, { today, load, profile, pause: pause ?? (excluded ? "Упражнение исключено из рекомендаций." : undefined) });
  }, [series, today, load, profile, pause, revision, accountId]);
  if (!report) return null;
  const { labels, days, counts, repeat, issue, trial, marked, technique, other } = report;
  const mixed = days.filter(d => d.phase === "mixed").length;
  const message = !marked ? "Пока нет отметок с RIR от 0 до 3."
    : repeat ? `${labels[repeat.phase]} · ${repeat.count} из ${days.length}`
    : marked < 3 ? "Пока мало отметок" : "Один участок не повторяется стабильно";
  return <section className="tel-card phase-report" aria-label="Трудный участок повтора">
    <h2>Где тяжелее всего</h2>
    <p className="phase-headline">{issue && marked ? "Отметки без сравнения" : message}</p>
    <p>{series.name}{technique && ` · ${technique}`}{load !== undefined && ` · ${loadText(series.entry, load)}`}</p>
    {marked > 0 && <>
      <p>Дни с отметкой: {marked} из {days.length} · RIR 0–3</p>
      <dl className="phase-distribution" aria-label="Дни по участкам движения">
        {counts.map(({ phase, label, count }) => <div key={phase} className={repeat?.phase === phase ? "is-repeated" : undefined}>
          <dt>{label}</dt>
          <dd><span aria-hidden="true"><i style={{ width: `${100 * count / days.length}%` }} /></span>{count}</dd>
        </div>)}
      </dl>
      {mixed > 0 && <p>Дни с разными ответами: {mixed}. Они не дают перевеса ни одному участку.</p>}
    </>}
    {issue && <p>{issue}</p>}
    {repeat?.phase === "even" && <p>В большинстве записей усилие равномерное. Выделять слабый участок нет оснований.</p>}
    {repeat && repeat.phase !== "even" && <p>Это ощущение в повторе. По нему нельзя определить слабую мышцу.</p>}
    {repeat && repeat.phase !== "even" && report.pause && <p>{report.pause} Показываем только наблюдения.</p>}
    {!issue && !repeat && !report.comparison && <p>После подхода выбери «Где было тяжелее?» и укажи запас повторов. Для подсказки нужно совпадение хотя бы в три разных дня.</p>}
    {report.comparison && <div className="phase-trial">
      <h3>Что изменилось за шесть дней с отметками</h3>
      <p>«{labels[report.comparison.phase]}»: в первые три дня — 3 из 3, в последние — {report.comparison.after} из 3.</p>
      <p>Совпали номер подхода, нагрузка, повторы и запас. Это сравнение ощущений, а не доказательство эффекта разминки.</p>
    </div>}
    {trial && <div className="phase-trial">
      <h3>Что проверить</h3>
      <p>{trial.control}</p>
      {trial.personal && <p><b>По твоим замерам.</b> {trial.personal}</p>}
      {trial.accent && <p>В каталоге акцент нагрузки — {trial.accent}. Он не обязательно совпадает с твоим ощущением.</p>}
      {trial.variable && <p>Нагрузка менялась. Сначала сравни один вес на графике «Повторы».</p>}
      {!trial.variable && <>
        <p><b>На ближайших трёх тренировках.</b> {trial.drill}</p>
        <p>В том же по счёту рабочем подходе отметь, где теперь тяжелее. Сравнивай при тех же весе, повторах и запасе. При боли прекрати движение.</p>
      </>}
    </div>}
    <details className="phase-source">
      <summary>Как считали{days.length > 0 && " · исходные подходы"}</summary>
      <p>До пяти последних дней с тяжёлыми подходами за выбранный период, максимум за 12 недель. Сравниваем один вариант техники и одну сторону. Разминка, разгрузка и подходы без подтверждённого RIR не входят.</p>
      <p>Один день — один голос. Для подсказки участок должен совпасть минимум в трёх днях и не менее чем в ¾ дней, включая последний. Пропуски не считаем равномерным усилием.</p>
      {other > 0 && <p>Отметки вне диапазона RIR 0–3 за период: {other}.</p>}
      <PhaseSourceDays report={report} entry={series.entry} onOpen={onOpen} showComparison />
    </details>
  </section>;
}
