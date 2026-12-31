import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { dateLabel, dateWindowLabel } from "@tyaga-app/core/lib/calendar";
import type { AdaptationTrend } from "@tyaga-app/core/domain/AdaptationHistory";
import type { AdaptationOptions } from "@tyaga-app/core/domain/AdaptiveProgression";
import type { ReviewInput, ProgramReview } from "@tyaga-app/core/domain/ProgramReview";
import type { VolumeReferenceOverrides } from "@tyaga-app/core/domain/VolumeReferences";
import { weeklyVolume, type WeeklyVolumeAdvice } from "@tyaga-app/core/domain/WeeklyVolume";
import "./weekly-volume.css";

type Item = WeeklyVolumeAdvice["items"][number];
type Trends = Record<AdaptationTrend, string>;
type Props = { input: ReviewInput; plan: ProgramReview; options: AdaptationOptions; references?: VolumeReferenceOverrides; trends: Trends };
const icon = <ChevronDown size={17} aria-hidden="true" />;
const num = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 1 });
const labels = { add: "Добавить 1 подход", hold: "Сохранить объём", reduce: "Убрать 1 подход", recover: "Сначала восстановление", observe: "Только данные" };
const residual = { fresh: "небольшая", usable: "умеренная", recovering: "заметная", fatigued: "высокая" };

function Muscle({ item, dates, trends }: { item: Item; dates: WeeklyVolumeAdvice["dates"]; trends: Trends }) {
  const { advice, weeks, plan, weeklyBaseline, recovery, recent, sources } = item;
  const last = weeks[3];
  const peak = Math.max(1, ...weeks.map(w => w.units));
  return <details className="weekly-muscle" data-muscle={item.id} data-volume={advice.kind}>
    <summary><span><b>{item.name}</b><strong>{labels[advice.kind]}</strong>
      <small>Прошлая неделя: {last.units ? num(last.units) : "—"} · План: {num(plan.units)} экв.</small>
    </span>{icon}</summary>
    <div className="weekly-data">
      {"step" in advice && <div className="weekly-step">
        <small>{dateLabel(advice.step.date)} · {advice.step.day}</small>
        <b>{advice.step.name}</b><strong>{advice.step.before} → {advice.step.after} рабочих подх.</strong>
        <p>{advice.kind === "add" ? "Только на одном занятии, если восстановился. Не повышай одновременно вес или повторы."
          : "После отдыха пропусти последний подход только на этом занятии. Затем оцени результат."}</p>
      </div>}
      <p>{advice.reason}</p>
      <div className="weekly-chart">
        <b>Выполнено по неделям</b>
        <ol aria-label="Недельный объём в эквивалентах подхода">{weeks.map((w, i) => <li key={dates[i].from}>
          <span>{dateWindowLabel(dates[i])}</span>
          <span className="weekly-track" aria-hidden="true"><i style={{ width: `${w.units * 100 / peak}%` }} /></span>
          <b>{w.units ? num(w.units) : "нет записей"}</b>
        </li>)}</ol>
        <small>{weeklyBaseline !== null ? `Среднее за первые три: ${num(weeklyBaseline)} экв.` : `Нет надёжного среднего · записи за ${item.baselineWeeks} из 3 недель.`} Ориентир: {num(item.min)}–{num(item.max)} экв.</small>
      </div>
      {last.units > 0 && <p>Прошлая неделя: {last.direct} прям. + {last.indirect} косв. · Тяжёлые: {num(last.hard)} экв.{item.hardBaseline !== null && ` (ранее в среднем ${num(item.hardBaseline)})`}. Без запаса: {last.failure} · Без RIR: {last.unknown}.</p>}
      <p>План на 7 дней: {plan.direct} прям. + {plan.indirect} косв.</p>
      <div className="weekly-recovery">
        <b>Восстановление сейчас</b>
        <p>{recovery?.last ? `Остаточная нагрузка ${residual[recovery.status]} · ${recovery.label}, ${dateLabel(recovery.last)}.` : "Нет недавних данных о динамической работе."}</p>
        <small>За последние 7 дней: {recent.units ? `${num(recent.units)} экв. · Без RIR: ${recent.unknown}` : "нет записей"}</small>
      </div>
      {sources.length > 0 && <div className="weekly-series"><b>Основные упражнения</b>
        {sources.map((s, i) => <div key={i}><b>{s.name} · {s.day}</b><p>{trends[s.trend]}</p>
          {s.dates.length > 0 && <small>{s.dates.map(d => dateLabel(d)).join(" и ")}</small>}
          {s.trend !== "insufficient" && <small>В диапазоне {s.range.min}–{s.range.max} с запасом: {s.onTarget} из {s.total} · RIR 0–1: {s.strained} из {s.total}</small>}
          {s.trend !== "insufficient" && s.fades && <small>В обоих занятиях к последнему подходу потеряно не меньше двух повторов без увеличения запаса.</small>}
        </div>)}
      </div>}
    </div>
  </details>;
}

export default function WeeklyVolumePanel({ input, plan, options, references, trends }: Props) {
  const { items, dates, pause } = useMemo(() => weeklyVolume(input, plan, options, references), [input, plan, options, references]);
  const primary = items.filter(g => g.plan.direct);
  const rest = items.filter(g => !g.plan.direct);
  const render = (item: Item) => <Muscle item={item} key={item.id} dates={dates} trends={trends} />;
  return <section className="weekly-body" aria-label="Недельный объём по мышцам">
    <p>План на {dateWindowLabel(plan)} сравниваем с четырьмя завершёнными неделями. Программа не изменится.</p>
    {pause && <p className="review-note" role="status">{pause}</p>}
    {primary.length > 0 ? primary.map(render) : <p>Нет прямых подходов с известной группой мышц.</p>}
    {rest.length > 0 && <details><summary>Без прямой работы в плане · {rest.length}{icon}</summary>
      <div className="weekly-body">{rest.map(render)}</div></details>}
    <details><summary>Как читать объём{icon}</summary>
      <p>Неделя — с понедельника по воскресенье. Весь журнал: прямой подход даёт 1 эквивалент, косвенный — 0,5. Стабилизация не входит. Не складывай значения разных мышц.</p>
      <p>Тяжёлые подходы (RIR до 3) уже входят в объём. Без запаса — RIR 0. Пропущенный RIR неизвестен. Смотрим, сколько подходов в двух последних сопоставимых занятиях попало в диапазон с запасом хотя бы в один повтор.</p>
      <p>Прибавку рассматриваем при стабильной нагрузке ниже ориентира и остановке результата в двух разных упражнениях. Для снижения нужен повторный спад вместе с признаками нагрузки. Это не обязательная норма.</p>
      <p>Последние 7 дней включают сегодня и могут пересекаться с прошлой неделей. Их не прибавляем к плану или среднему. Восстановление оцениваем по журналу за 10 дней, не вместо самочувствия.</p>
    </details>
  </section>;
}
