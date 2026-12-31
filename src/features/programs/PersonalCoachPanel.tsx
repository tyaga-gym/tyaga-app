import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { dateLabel } from "@tyaga-app/core/lib/calendar";
import { coachMemory, type CoachMemory, type TrialRecord } from "@tyaga-app/core/domain/CoachMemory";
import { coachingPlan } from "@tyaga-app/core/domain/CoachingPlan";
import { pendingTrial } from "@tyaga-app/core/domain/CoachOutcome";
import type { CoachTrial } from "@tyaga-app/core/domain/CoachTrials";
import type { BlockOptions } from "@tyaga-app/core/domain/Mesocycle";
import { reviewProgram, type ProgramReview, type ReviewInput } from "@tyaga-app/core/domain/ProgramReview";
import { updateTrials, type TrialSnapshot } from "../../lib/coachTrialStore";
import "./personal-coach.css";

type Props = { input: ReviewInput; plan: ProgramReview; options: BlockOptions; memory: CoachMemory; accountId: string;
  snapshot: TrialSnapshot; refresh: () => ReviewInput; settings: (input: ReviewInput) => BlockOptions };
const categories = { weight: "Рабочий вес", reps: "Прогрессия", add: "Объём", reduce: "Объём", rest: "Отдых" };
const verdict = { chosen: "Совет выбран", tried: "Проба записана", confirmed: "Шаг подтверждён", cost: "Нагрузка далась тяжело",
  mixed: "Нет явного улучшения", different: "Условия различаются", missing: "Нет исходной серии", expired: "Не хватает записи" };
const arrow = <ChevronDown size={17} aria-hidden="true" />;
const kg = (value: number, unit: string) => unit ? `${value.toLocaleString("ru-RU", { maximumFractionDigits: 3 })} ${unit}` : "Свой вес";
function title(t: CoachTrial, unit: string) {
  const a = t.change;
  switch (a.kind) {
    case "rest": return `Между подходами: ${a.seconds}–${a.seconds + 30} с`;
    case "weight": return `${kg(a.load, unit)} · ${t.count} × ${a.reps}`;
    case "reps": return `Подход №${a.set}: ${a.reps - 1} → ${a.reps} повт.`;
    default: return `Рабочие подходы: ${t.count} → ${t.count + (a.kind === "add" ? 1 : -1)}`;
  }
}
function Dates({ t, samples = [], unit, past }: { t: CoachTrial; samples?: TrialRecord["samples"]; unit: string; past?: boolean }) {
  const change = t.change.kind;
  const volume = change === "add" || change === "reduce";
  const labels = ["Исходная серия", "Проба", "Проверка"];
  const instruction = ["", volume ? "Измени только последний подход." : change === "rest" ? "Отмечай старт каждого подхода." : "Сохрани остальные условия.",
    volume ? `Вернись к исходной серии: ${t.count} подх.` : change === "rest" ? "Повтори те же паузы." : "Повтори цель с запасом."];
  return <ol className="trial-dates">{[t.baseDate, t.first.date, t.check.date].map((date, i) => {
    const sample = samples.find(s => s.date === date);
    if (!i && !sample) return null;
    return <li key={date}><span className="trial-mark" aria-hidden="true">{sample ? <Check size={14} /> : i}</span>
      <div><b>{dateLabel(date)} · {labels[i]}</b>
        {sample ? <><div>{kg(sample.load, unit)} · {sample.reps.join(" / ")}</div><small>Запас: {sample.reserve.join(" / ")}
          {change === "rest" && !!sample.pauses.length && ` · Паузы: ${sample.pauses.join(" / ")} с`}</small></> : <small>{past ? "Нет сопоставимой записи" : instruction[i]}</small>}
      </div></li>;
  })}</ol>;
}
function Observation({ record, memory, forget, paused }: { record: TrialRecord; memory: CoachMemory; forget: () => void; paused?: boolean }) {
  const { trial: t, name, day, status, reason, samples, step, unit } = record;
  const live = pendingTrial(status);
  const lesson = memory.lesson(t.routine, t.exercise, t.change.kind, t.change.kind === "rest" ? t.change.seconds : step);
  const relevant = status === "confirmed" || status === "cost" || status === "mixed";
  return <article className="review-change trial-log" data-status={status}>
    <div><small>{day} · {categories[t.change.kind]} · {dateLabel(t.first.date)}</small><b>{name}</b></div>
    <strong>{verdict[status]}</strong>
    {!(paused && live) && !!samples.length && <span>{title(t, unit)}</span>}
    <p>{reason}</p>
    {relevant && lesson && lesson.level !== "pending" && <p className="review-note">{lesson.reason}</p>}
    {live && !paused && <><Dates t={t} samples={samples} unit={unit} />
      <small>Запиши фактические повторы и запас (RIR) в каждом подходе. Не добирай цель через боль или до отказа.</small></>}
    {!live && !!samples.length && <details><summary>Сверить с журналом{arrow}</summary>
      <Dates t={t} samples={samples} unit={unit} past /></details>}
    <button className="review-pill" type="button" onClick={forget}>{live ? "Отменить проверку" : "Забыть проверку"}</button>
  </article>;
}

export default function PersonalCoachPanel({ input, plan, options, memory, accountId, snapshot, refresh, settings }: Props) {
  const { choices, active, pause } = useMemo(() => coachingPlan(input, plan, options, memory), [input, plan, options, memory]);
  const [picked, setPicked] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const notice = useRef<HTMLParagraphElement>(null);
  const key = ({ trial: t }: typeof choices[number]) => JSON.stringify([t.routine, t.exercise, t.first.date, t.change]);
  const offer = choices.find(c => key(c) === picked) ?? choices[0];
  const history = memory.history.filter(r => r !== active);
  function change(action: Parameters<typeof updateTrials>[2], success: string) {
    const problem = updateTrials(accountId, snapshot, action);
    setError(problem ?? ""); setMessage(problem ? "" : success); setConfirm(false); setPicked("");
    notice.current?.focus();
  }
  function accept(t: CoachTrial) {
    const current = refresh();
    const newPlan = reviewProgram(current);
    const fresh = newPlan.from === plan.from && coachingPlan(current, newPlan, settings(current), coachMemory(current, snapshot.trials))
      .choices.find(c => JSON.stringify(c.trial) === JSON.stringify({ ...t, at: current.nowMs }));
    if (!fresh) { setError("Условия изменились. Открой разбор заново, чтобы сверить совет."); setMessage(""); return; }
    change({ choose: fresh.trial }, "Проверка сохранена на этом устройстве. Программа не изменилась.");
  }
  const observation = (r: TrialRecord) => <Observation key={r.trial.at} record={r} memory={memory} paused={!!pause}
    forget={() => change({ forget: r.trial.at }, "Проверка удалена. Тренировки остались в журнале.")} />;
  return <section className="trial-body" aria-label="Личный тренер">
    <p role="status" tabIndex={-1} ref={notice}>{message}</p>
    {(error || snapshot.issue) && <p role="alert" className="review-alert">{error || snapshot.issue}</p>}
    {!snapshot.issue && <>
      {pause && <p className="review-note">{pause}</p>}
      {active ? observation(active) : offer ? <>
        {choices.length > 1 && <label>Какой совет проверить<select value={key(offer)} onChange={e => setPicked(e.target.value)}>
          {choices.map(c => <option key={key(c)} value={key(c)}>{c.name} · {c.day} · {categories[c.trial.change.kind]}</option>)}
        </select></label>}
        <article className="review-change trial-offer">
          <small>{offer.day} · {categories[offer.trial.change.kind]}{offer.lesson?.level === "prefer" && " · Твой приоритет"}</small>
          <b>{offer.name}</b>
          <div className="trial-goal"><strong>{title(offer.trial, offer.unit)}</strong>
            <small>Было: {kg(offer.baseLoad, offer.unit)} · {offer.trial.count} подх. · {dateLabel(offer.trial.baseDate)}</small></div>
          <p>{offer.reason}</p>
          {offer.lesson && !offer.reason.includes(offer.lesson.reason) && <p>{offer.lesson.reason}</p>}
          <Dates t={offer.trial} unit={offer.unit} />
          <p>Меняй только этот параметр. При боли или усталости отложи проверку.</p>
          <small>При запуске в эти даты берём вес из этого дня программы. На проверке не прибавляем его повторно. Запас (RIR) укажи заново в каждом подходе.</small>
          <button type="button" className="trial-accept" onClick={() => accept(offer.trial)}>Проверить на себе</button>
          <small>Выбор сохранится только здесь. Программа, таймер и журнал не изменятся.</small>
        </article>
      </> : !pause && <p className="review-note">Пока нет подходящего шага. Нужны четыре сопоставимые тренировки одного дня программы с запасом (RIR) и две ближайшие даты для проверки. Прибавка не обязательна.</p>}
      {!!history.length && <><h3>Прошлые проверки · {history.length}</h3>{history.map(observation)}</>}
    </>}
    <details><summary>Как тренер учится{arrow}</summary>
      <p>Только по выбранным советам. Сверяем один день программы, технику, сторону и оборудование. Пропуски и неполные серии не считаем неудачами. После правок пересчитываем вывод по журналу.</p>
      <p>Для веса и повторов нужна цель с запасом дважды. Для объёма — улучшение при возврате к исходной схеме. Для отдыха — улучшение на обеих тренировках с замером каждой паузы, а не только таймером.</p>
      <p>Смотрим до трёх последних сопоставимых проверок за 16 недель. Шаг получает приоритет, если он подтвердился хотя бы дважды, в том числе в последней проверке, и не было спада. После тяжёлой проверки делаем паузу в этом шаге на 2 недели, после повторной — на 6.</p>
      <p>Это наблюдения, а не доказательство причины. Выбор хранится в этом профиле на устройстве до удаления или выхода. В облако его не отправляем.</p>
    </details>
    {snapshot.raw !== null && (confirm ? <div className="review-actions"><p>Удалить все проверки на устройстве? Журнал и программа останутся.</p>
      <button type="button" className="review-pill" onClick={() => change("clear", "Память тренера очищена. Журнал не изменился.")}>Удалить все проверки</button>
      <button type="button" className="review-pill" onClick={() => setConfirm(false)}>Оставить</button>
    </div> : <button className="review-pill" type="button" onClick={() => setConfirm(true)}>Очистить память тренера</button>)}
  </section>;
}
