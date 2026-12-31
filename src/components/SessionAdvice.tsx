import { useMemo } from "react";
import { AnalyticsFacts } from "@tyaga-app/core/domain/AnalyticsFacts";
import { seriesGuidance } from "@tyaga-app/core/domain/ExerciseProgress";
import { GymInventoryStore } from "@tyaga-app/core/domain/GymInventory";
import { toProgressionInventory } from "@tyaga-app/core/domain/ProgressionEngine";
import { SmartCoach } from "@tyaga-app/core/domain/SmartCoach";
import type { DeloadPlanRecord } from "@tyaga-app/core/domain/DeloadPlan";
import type { SeriesGoal } from "@tyaga-app/core/domain/SeriesGoals";
import type { SessionBaseline } from "@tyaga-app/core/domain/SessionComparison";
import { localDate, recordingLabel, type Routine, type Workout } from "@tyaga-app/core/lib/model";
import { useCoachMemory } from "../hooks/useCoachMemory";
import { useLiveClock, useStorageRevision } from "../lib/useNow";

export type SessionOptions = { routines: Routine[]; deload?: DeloadPlanRecord | null; bodyMassKg: number | null };

type Props = {
  config: SessionOptions;
  history: Workout[];
  rows: SessionBaseline[];
  goals: SeriesGoal[];
  workout: Workout;
  timeZone?: string;
  accountId: string;
};

/** Не предлагаем прогрессию при просмотре старых итогов и не меняем план тренировки. */
export default function SessionAdvice(props: Props) {
  const { workout, history, timeZone } = props;
  const today = localDate(useLiveClock(), timeZone);
  const eligible = useMemo(() => workout.date === today && AnalyticsFacts.latest(history).every(w =>
    w.id === workout.id || w.date !== today || AnalyticsFacts.precedes(w, workout)), [workout, history, today]);
  if (!eligible || !props.rows.some(row => row.metricKind !== "duration")) return null;
  return <CurrentAdvice {...props} today={today} />;
}

function CurrentAdvice({ config, history, rows, goals, timeZone, accountId, today }: Props & { today: string }) {
  const { routines, deload, bodyMassKg } = config;
  const now = useLiveClock();
  const { lesson } = useCoachMemory(accountId, { workouts: history, routines, timeZone, nowMs: now.getTime() });
  const revision = useStorageRevision(["tyaga:biomechanics-profile-change", "tyaga:joint-pain-change", "tyaga:nutrition-change",
    "tyaga:avoid-exercises-change", "tyaga:gym-inventory-change", "tyaga:feel", "storage"]);
  const { coach, gym } = useMemo(() => {
    void revision;
    return {
      coach: SmartCoach.analyze(history, routines, today, timeZone, undefined, accountId, deload,
        { seriesGoals: goals, currentBodyweightKg: bodyMassKg ?? undefined }).v2,
      gym: GymInventoryStore.read(accountId),
    };
  }, [revision, history, routines, today, timeZone, accountId, deload, bodyMassKg, goals]);
  const pause = deload && deload.from <= today && deload.until >= today ? "Идёт разгрузка. Следуй облегчённому плану."
    : coach.silenceActive ? `${coach.stateLabel}. Прибавку пока не предлагаем.` : null;
  const inventory = toProgressionInventory(gym);
  function suggestion({ series }: SessionBaseline) {
    const { entry, spec } = series;
    if (coach.painExerciseIds.has(entry.exerciseId)) return "Есть отметка боли. Повышение нагрузки не предлагаем.";
    const goal = goals.find(g => g.context === series.context);
    const { step, last, plan } = seriesGuidance(series, { today, inventory, routines, pause, goal, lesson });
    if (step.kind === "hold") return step.reason;
    const mark = (kg: number) => spec.loadMode === "bodyweight" ? "Свой вес" :
      `${kg.toLocaleString("ru-RU", { maximumFractionDigits: 3 })} ${recordingLabel(entry)}`;
    const range = !goal && plan.kind === "free" ? " Ориентир: 8–12 повторов." : "";
    if (step.kind === "reps") return `${mark(last.load)} · подход №${step.set} на этой отметке: попробуй ${step.reps} повт., если останется запас.${range}`;
    if (spec.loadMode === "per_implement" && !gym.dumbbellStepsKg?.length) return "Укажи доступные гантели в настройках зала.";
    return `Если останется запас, попробуй ${mark(step.load)} × ${step.reps}.${range}`;
  }
  return <section className="session-extra session-advice">
    <h3>Следующий шаг</h3>
    {pause ? <p>{pause}</p> : rows.filter(row => row.metricKind !== "duration").map(row =>
      <p key={row.key}><b>{row.name}</b> · {suggestion(row)}</p>)}
  </section>;
}
