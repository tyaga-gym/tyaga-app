import { useMemo, useState } from "react";
import { AnalyticsFacts } from "@tyaga-app/core/domain/AnalyticsFacts";
import { weeklyLoad, type workSummary } from "@tyaga-app/core/domain/SessionOutcome";
import { fmt, type Settings, type Workout } from "@tyaga-app/core/lib/model";
import { quantity } from "@tyaga-app/core/lib/quantity";
import { feeling, feelings, saveFeeling } from "@tyaga-app/core/lib/sessionFeeling";
import { useStorageRevision } from "../lib/useNow";

export function FeelingPicker({ account, id }: { account: string; id: string }) {
  useStorageRevision(["tyaga:feel", "storage"]);
  const value = feeling(account, id);
  const [error, setError] = useState(false);
  const choose = (n: number) => setError(!saveFeeling(account, id, n));
  return <section className="session-extra">
    <h3>Как ты после тренировки?</h3>
    <div role="group" aria-label="Самочувствие после тренировки" className="session-feeling">
      {feelings.slice(1).map((text, i) => <button type="button" key={text} aria-pressed={value === i + 1}
        aria-label={`${i + 1} из 5 · ${text}`} onClick={() => choose(i + 1)}>{i + 1}</button>)}
    </div>
    <div className="session-extra-line">
      <span role="status">{value ? feelings[value] : "1 — очень тяжело, 5 — отлично"}</span>
      {value > 0 && <button className="text-button" type="button" onClick={() => choose(0)}>Убрать оценку</button>}
    </div>
    {error && <p role="alert">Не удалось записать оценку. Проверь доступ к памяти устройства.</p>}
    <p className="tiny">Только на этом устройстве до выхода из аккаунта. Оценка видна в недельном отчёте, но не в публикациях.</p>
  </section>;
}

export function WorkLine({ work, minutes, detailed = false }: { work: ReturnType<typeof workSummary>; minutes: number; detailed?: boolean }) {
  const totals = [Number.isFinite(minutes) && minutes > 0 && `${fmt(minutes)} мин`,
    work.exercises > 0 && quantity(work.exercises, "упражнение", "упражнения", "упражнений"),
    work.reps > 0 && `${work.reps} повт.${work.perSide ? " (как записано)" : ""}`,
    work.seconds > 0 && `${work.seconds} с на время`].filter(Boolean);
  if (!detailed) return totals.length ? <p className="session-workline">{totals.join(" · ")}</p> : null;
  if (!work.sets) return null;
  const reps = work.facts.filter(f => !AnalyticsFacts.isTimed(f.set, f.exercise));
  const effort = reps.flatMap(({ set }) => set.rir === null ? [] : [set.rir]);
  const mean = effort.length ? effort.reduce((sum, n) => sum + n, 0) / effort.length : null;
  return <section className="session-extra">
    <h3>Усилие и отдых</h3>
    {reps.length > 0 && <p>{mean === null ? "Запас повторов не отмечен" : <>Средний RIR: <b>{fmt(mean)}</b> · отмечено {effort.length} из {reps.length} подх. · без запаса: {effort.filter(r => r === 0).length}</>}</p>}
    <p>{work.rest === null ? "Нет измеренных пауз" : <>Средняя пауза: <b>{work.rest} с</b> · {quantity(work.pauses, "замер", "замера", "замеров")}</>}</p>
    <p className="tiny">Отдых — от конца подхода до старта следующего в том же упражнении, без другой работы между ними. Цель таймера и пропуски не учитываем.</p>
  </section>;
}

export function WeekLoad({ workout, history, settings }: { workout: Workout; history: Workout[]; settings: Settings }) {
  const groups = useMemo(() => weeklyLoad(workout, history, settings).filter(z => z.direct > 0)
    .sort((a, b) => b.direct - a.direct), [workout, history, settings]);
  if (!groups.length) return null;
  return <section className="session-extra">
    <h3>Нагрузка с понедельника</h3>
    <p className="tiny">Прямые рабочие подходы до конца этой тренировки. Ориентиры — из текущих настроек.</p>
    {groups.map(z => <div key={z.id} className="session-load-row">
      <div className="session-extra-line"><b>{z.name}</b><span>+{z.direct} за тренировку</span></div>
      <div className="session-extra-line"><span>За неделю: {z.weeklyDirect}{z.goal > 0 && ` из ${z.goal}`}</span>
        {z.goal > 0 && <small>{z.weeklyDirect >= z.goal ? "Ориентир достигнут" : `Осталось: ${z.goal - z.weeklyDirect}`}</small>}</div>
      {z.goal > 0 && <progress aria-label={`Недельный ориентир: ${z.name}`} value={Math.min(z.weeklyDirect, z.goal)} max={z.goal} />}
    </div>)}
  </section>;
}
