import { CalendarRange, ChartNoAxesCombined } from "lucide-react";
import { DateText } from "@tyaga-app/core/domain/DateText";
import type { SeriesForecast } from "@tyaga-app/core/domain/SeriesForecast";
import type { SeriesGoal } from "@tyaga-app/core/domain/SeriesGoals";
import { daysBetween } from "@tyaga-app/core/lib/calendar";
import { quantityWord } from "@tyaga-app/core/lib/quantity";

const fmt = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 3 });
const range = (r: { early: string; late: string }) => `${DateText.dayInYear(r.early, r.late.slice(0, 4))} – ${DateText.day(r.late)}`;
const reasons = {
  history: "Нужны хотя бы 4 сопоставимые тренировки за 14 дней или дольше. Для повторов нужен вес цели, для роста веса — все повторы серии.",
  conditions: "Нужны полные серии в тех же условиях. Важны техника, число подходов, отдых и записанный запас повторов.",
  mass: "Нужна одинаковая масса тела в записях. Если используешь помощь, она должна быть меньше массы тела.",
  reserve: "В серии были подходы без запаса. Срок оценим по тренировкам с запасом хотя бы в один повтор.",
  twoFactors: "Для прогноза веса нужны все целевые повторы на более лёгкой нагрузке. Одновременно менять вес и повторы в расчёте ненадёжно.",
  paused: "Сейчас важнее восстановление. Цель сохранена, догонять прежний темп не нужно.",
  past: "Эта серия уже получалась. Вместо прогноза первого выполнения смотри историю попыток.",
  stalled: "Последние три результата не растут. Срок появится, когда прогресс станет устойчивым.",
  unstable: "Темп пока неустойчив. Не продлеваем на будущее разовую прибавку или спад.",
  irregular: "Промежутки между тренировками слишком разные, чтобы назвать срок.",
  stale: "Прежний прогноз уже ненадёжен. Нужна свежая сопоставимая тренировка.",
  equipment: "Проверь инвентарь зала. Вес цели не совпадает с доступными отметками, поэтому дату не показываем.",
  distant: "Цель пока далеко. Нужна более длинная история или меньшая разница до цели. Предел прогноза — 8 занятий и не более 8 недель.",
};

type WithPace = Extract<SeriesForecast, { kind: "range" | "behind" }>;

export function ForecastBrief({ result }: { result?: SeriesForecast }) {
  if (result?.kind === "range") return <small className="pace-brief">Ориентир: {range(result)}</small>;
  if (result?.kind === "behind") return <small className="pace-brief is-behind">Две тренировки ниже прежнего темпа</small>;
  return null;
}

/** По горизонтали — календарные дни. Помощь уменьшается вверх; пунктир всегда означает оценку. */
function PacePlot({ result: r, goal }: { result: WithPace; goal: SeriesGoal }) {
  const { samples, set, mode } = r;
  const first = samples[0], last = samples.at(-1)!;
  const end = r.kind === "range" ? r.late : last.date;
  const sign = mode === "assistance" ? -1 : 1;
  const values = samples.map(p => set ? Math.min(goal.reps, p.reps[set - 1]) : sign * p.load);
  const target = set ? goal.reps : sign * goal.load;
  const floor = Math.min(...values);
  const x = (date: string) => 6 + daysBetween(first.date, date) * 308 / daysBetween(first.date, end);
  const y = (v: number) => 73 - 64 * (v - floor) / Math.max(.001, target - floor);
  const points = samples.map((p, i) => `${x(p.date)},${y(values[i])}`);
  const bounds = r.kind === "range" ? [points.at(-1), `${x(r.early)},9`, `${x(r.late)},9`] : [];
  return <div className="pace-plot" aria-hidden="true">
    <svg viewBox="0 0 320 81" fill="none" stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">
      <path d="M6 9H314 M6 41H314 M6 73H314" stroke="var(--line)" />
      {r.kind === "range" ? <>
        <polygon points={bounds.join(" ")} fill="currentColor" fillOpacity=".14" strokeDasharray="4 4" strokeWidth="1.7" />
        <path d={`M${x(r.early)} 9H314`} strokeWidth="5" />
      </> : <polyline strokeWidth="2" strokeDasharray="5 5" points={[points.at(-3), ...r.checks.map(p => `${x(p.date)},${y(sign * p.expected)}`)].join(" ")} />}
      <polyline points={points.join(" ")} strokeWidth="2.6" stroke="var(--text-soft)" />
      {samples.map((p, i) => <circle key={p.date} cx={x(p.date)} cy={y(values[i])} r={p === last ? 4.7 : 3.2}
        fill={p === last ? "currentColor" : "var(--surface)"} stroke="var(--text-soft)" strokeWidth="1.7" />)}
    </svg>
    <div><span>Факт</span><span>{r.kind === "range" ? "Диапазон срока" : "Прежний темп"}</span></div>
  </div>;
}

export function ForecastPanel({ result: r, goal }: { result: SeriesForecast; goal: SeriesGoal }) {
  const n = r.samples.length;
  if (r.kind !== "range" && r.kind !== "behind") return <section className="pace-note" aria-label="Прогноз серии">
    <b>{r.kind === "paused" ? "Прогноз на паузе" : r.kind === "past" ? "Цель уже выполнялась" : "Пока без срока"}</b>
    <p>{"set" in r && r.set ? `Подход №${r.set}. ` : ""}{reasons[r.kind]}</p>
    {r.kind === "history" && <p>Сопоставимых тренировок: {n}.</p>}
  </section>;
  const { mode, set, samples } = r;
  const label = set ? `Подход №${set}` : mode === "assistance" ? "Помощь" : "Рабочий вес";
  const unit = set ? "повт." : goal.unit;
  const last = samples.at(-1)!;
  const value = set ? last.reps[set - 1] : last.load;
  const goalValue = set ? goal.reps : goal.load;
  return <section className={`pace-panel${r.kind === "behind" ? " is-behind" : ""}`} aria-label="Прогноз серии">
    <div className="pace-title"><ChartNoAxesCombined size={18} aria-hidden="true" />Прогноз серии</div>
    {r.kind === "range" ? <>
      <strong>Ещё {r.few}–{r.many} {quantityWord(r.many, "тренировка", "тренировки", "тренировок")}</strong>
      <p className="pace-date"><CalendarRange size={17} aria-hidden="true" />{range(r)}</p>
    </> : <strong>Темп снизился</strong>}
    <p>{label}: {fmt(value)} {unit} · цель {fmt(goalValue)} {unit}</p>
    <PacePlot result={r} goal={goal} />
    {r.kind === "range" ? <p>Обычно между занятиями {fmt(r.interval)} {Number.isInteger(r.interval) ? quantityWord(r.interval, "день", "дня", "дней") : "дня"}. Это ориентир при прежнем ритме, а не обязательный срок.</p>
      : <p>Две тренировки подряд результат ниже прежнего ориентира. Срок пока не показываем. Не пытайся наверстать всё за одно занятие.</p>}
    <details>
      <summary>Как посчитано · {n} {quantityWord(n, "тренировка", "тренировки", "тренировок")}</summary>
      <div className="pace-evidence">
        <p>{set ? "Каждый подход считаем отдельно на весе цели. Срок определяет тот, которому нужно больше времени."
          : `Учитываем только серии, где выполнены все ${goal.count} × ${goal.reps}. ${mode === "assistance" ? "Меньше помощи — больше нагрузка." : "Другой вес не даёт зачёт цели."}`}</p>
        <p>{r.kind === "behind" ? "Прежняя" : "Обычная"} прибавка за тренировку: {mode === "assistance" ? "−" : "+"}{fmt(r.typical)} {unit}{set ? ` в подходе №${set}` : ""}.</p>
        {r.kind === "behind" ? <>
          <p>Последние две тренировки не участвовали в расчёте прежнего темпа. Даже при медленном сценарии ориентир был таким:</p>
          {r.checks.map(c => <b key={c.date}>{DateText.day(c.date)} · около {fmt(set ? Math.round(c.expected) : c.expected)} {unit}, факт — {fmt(c.actual)} {unit}</b>)}
        </> : <p>Диапазон зависит от разброса прибавок и перерывов. Даже при ровном росте закладываем более быстрый и более медленный сценарии.</p>}
        <p>До 10 сопоставимых тренировок за 12 недель, независимо от периода графика. Запас — сколько повторов ещё оставалось в каждом подходе.</p>
        <dl>{samples.map(p => <div key={p.date}>
          <dt>{DateText.day(p.date)}</dt>
          <dd>{goal.unit && `${fmt(p.load)} ${goal.unit} · `}{p.reps.join(" + ")} повт.<br />Запас: {p.reserve.map(fmt).join(" / ")}</dd>
        </div>)}</dl>
      </div>
    </details>
  </section>;
}
