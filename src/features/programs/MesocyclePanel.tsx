import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { dateLabel, dateWindowLabel } from "@tyaga-app/core/lib/calendar";
import { mesocyclePlanner, type BlockLength, type BlockOptions, type Mesocycle } from "@tyaga-app/core/domain/Mesocycle";
import type { ProgramReview, ReviewInput } from "@tyaga-app/core/domain/ProgramReview";
import "./mesocycle.css";

type Week = Mesocycle["weeks"][number];
type Trends = Record<Mesocycle["evidence"][number]["trend"], string>;
type Props = { input: ReviewInput; plan: ProgramReview; options: BlockOptions; trends: Trends };
const icon = <ChevronDown size={17} aria-hidden="true" />;
const titles = {
  empty: "Нет занятий в расписании", pause: "Только календарь", cycle: "По циклу программы", manual: "Разгрузка включена",
  return: "Плавный возврат", deload: "Сравни с разгрузкой", local: "Проверь отдельные движения", watch: "Сначала восстановление",
  baseline: "Собери исходные данные", work: "Продолжай по плану",
};
const signals = { S1_e1rm_drop: "снизился расчётный максимум", S2_rir_drift: "стало меньше запаса повторов",
  S3_ewma_overload: "высокий индекс нагрузки", S4_rep_drop: "снизились повторы", S5_pain: "есть отметки боли" };
const stages = {
  entry: "Вход в блок", work: "Рабочая неделя", consolidate: "Закрепление", review: "Сверка результатов",
  lighter: "Период разгрузки", restart: "Возможный старт блока", calendar: "По расписанию", empty: "Нет занятий",
};
const tasks = {
  entry: "Запиши рабочие веса, повторы и запас. С ними сравним следующие занятия.",
  work: "Повтори движения в тех же условиях. Если запас уменьшился, не форсируй прибавку.",
  consolidate: "Проверь, удаётся ли повторить результат с прежней техникой и запасом.",
  review: "Сравни две последние серии с двумя предыдущими. Рост при том же запасе — повод сохранить объём. Сама дата не требует разгрузки.",
  lighter: "Смотри точные даты ниже. В сумме за неделю остаются подходы исходного расписания.",
  restart: "Начало условное. Если усталость сохраняется или результат продолжает снижаться, сначала пересмотри нагрузку.",
  calendar: "", empty: "Неделя без дат не считается выполненной работой или разгрузкой.",
};

function Milestone({ week, current, manual }: { week: Week; current: boolean; manual: boolean }) {
  const easy = week.sessions.filter(s => s.deload).length;
  const name = week.stage === "calendar" && easy === week.sessions.length ? "Плановая разгрузка"
    : week.stage === "lighter" && !manual ? "Вариант разгрузки" : stages[week.stage];
  return <details data-stage={week.stage} className="meso-week">
    <summary><span><small>{dateWindowLabel(week)}{current && " · сейчас"}</small>
      <b>{week.number && `${week.number}. `}{name}</b>
      {!!week.sets && <small>Занятий: {week.sessions.length} · {week.sets} подх. по плану{easy > 0 && ` · разгрузочных занятий: ${easy}`}</small>}
    </span>{icon}</summary>
    {!!tasks[week.stage] && <p>{tasks[week.stage]}</p>}
    {week.sessions.map((s, i) => <p key={i}><b>{dateLabel(s.date)} · {s.day}</b> · {s.sets}{s.adjusted != null && ` → ${s.adjusted}`} подх.
      {s.originalDate !== s.date && ` · перенос с ${dateLabel(s.originalDate)}`}
      {s.logged ? " · есть запись" : !s.pending ? " · нет записи" : ""}
      {s.deload ? " · разгрузка по программе" : s.lighter ? (manual ? " · разгрузка включена" : " · вариант облегчения") : ""}
    </p>)}
  </details>;
}

function Decision({ block: b }: { block: Mesocycle }) {
  const { preview, manual, step, ramp } = b;
  return <div className="meso-decision" role="status">
    <small>По журналу · текущая неделя</small>
    <strong>{titles[b.mode]}{manual && ` до ${dateLabel(manual)}`}</strong>
    <p>{b.reason}</p>
    {b.signals.length > 0 && <p>По всему журналу: {b.signals.map(s => signals[s]).join(", ")}.</p>}
    {preview && <div className="meso-step"><b>{dateWindowLabel(preview)} · только предстоящие занятия</b>
      {preview.before ? <><strong>{preview.before} → {preview.after} рабочих подх.</strong>
        <p>Оставь в запасе не менее {preview.rir} повт. Расчёт по каждому упражнению с округлением, минимум один подход. Это пример, разгрузка не включена.</p></>
        : <p>На эти даты нет оставшихся занятий. Не переноси снижение на другие дни автоматически.</p>}
    </div>}
    {step && <div className="meso-step"><b>{dateLabel(step.date)} · {step.day} · {step.muscle}</b>
      <span>{step.name}</span><strong>{step.before} → {step.after} рабочих подх.</strong>
      <small>Один раз. Это тот же шаг, что в недельном объёме, а не ещё одна правка.</small></div>}
    {!!ramp.length && <p>Занятия для проверки: {ramp.map(s => `${dateLabel(s.date)} · ${s.day}`).join(", ")}. Перед новым блоком проверь запас и самочувствие.</p>}
  </div>;
}

function History({ block: b, trends }: { block: Mesocycle; trends: Trends }) {
  return <details className="meso-history"><summary>На чём основан расчёт{icon}</summary>
    <p>В журнале считаем выполненные рабочие подходы дней расписания. Разминка, свободные тренировки и дубли не входят. Для общих сигналов тренер смотрит весь журнал.</p>
    <ul>{[...b.past, b.current].map(w => <li key={w.from}>{dateWindowLabel(w)}{w === b.current && " · сейчас"}: {w.sessions ? `${w.sets} подх.` : "нет записей"}
      {w.easy && " · есть разгрузка"}{w.unknown > 0 && ` · без RIR: ${w.unknown}`}</li>)}</ul>
    <p>Отсчёт идёт по завершённым неделям с обычной работой подряд, не более пяти. Пробел или разгрузка прерывают отсчёт. Нет записи не значит, что был отдых.</p>
    {b.evidence.map((r, i) => <div key={i} className="meso-proof"><b>{r.day} · {r.name}</b>
      <p>{trends[r.trend]}</p><small>Сумма повторов за тренировку: {r.totals.join(" → ")}</small>
      <small>Минимальный запас (RIR): {r.reserve.join(" → ")}</small>
      <small>{r.dates.map(d => dateLabel(d)).join(" · ")}</small></div>)}
    {b.preview && <p>Расчётный максимум — оценка по подходам, не измеренный рекорд. У ручной разгрузки могут быть другие параметры.</p>}
  </details>;
}

export default function MesocyclePanel({ input, plan, options, trends }: Props) {
  const [length, setLength] = useState<BlockLength>(4);
  const [fresh, setFresh] = useState(false);
  const scenario = useMemo(() => mesocyclePlanner(input, plan, options), [input, plan, options]);
  const b = scenario(length, fresh);
  return <section className="meso-body" aria-label="План мезоцикла" data-mode={b.mode}>
    <Decision block={b} />
    {b.canPlan && <div className="meso-options">
      <b>Рабочих недель до сверки</b>
      <div className="review-pills" role="group" aria-label="Длина блока">
        {([3, 4, 5] as const).map(n => <button key={n} type="button" aria-pressed={length === n} onClick={() => setLength(n)}>{n} нед.</button>)}
      </div>
      {b.consecutive > 0 && <><small>По журналу подряд: {b.consecutive === 5 ? "не менее 5" : b.consecutive} нед. с рабочими подходами.</small>
        <button type="button" className="review-pill" aria-pressed={b.reset} onClick={() => setFresh(!fresh)}>Считать эту неделю первой</button></>}
    </div>}
    {b.review && <div className="meso-check" aria-live="polite"><b>Сверка · {dateWindowLabel(b.review)}</b><p>{b.canPlan ? "Проверь повторы и запас. Не снижай нагрузку только из-за даты." : "Не жди конца блока: проверь самочувствие до следующего занятия."}</p></div>}
    {!!b.weeks.length && <div className="meso-timeline">
      <b>Календарь · пн–вс</b>
      {b.weeks.map((week, i) => <Milestone key={week.from} week={week} current={!i} manual={!!b.manual} />)}
    </div>}
    {b.next && <div className="meso-next"><small>Следующий блок · после восстановления</small>
      <b>{dateLabel(b.next.date)} · {b.next.day}</b>
      <p>{b.next.focus}</p><small>Первая дата по расписанию после {b.review ? "сверки" : "разгрузки"}. Начало можно отложить.</small></div>}
    {b.canPlan && !b.review && <small>В ближайшие семь недель не хватает занятий для выбранной длины блока. Пропуски не заполняем.</small>}
    {b.warnings.map(text => <small key={text}>{text}</small>)}
    {b.mode !== "empty" && <History block={b} trends={trends} />}
    <small>Предпросмотр. Выбор действует до закрытия раздела. Расписание и журнал не меняются.</small>
  </section>;
}
