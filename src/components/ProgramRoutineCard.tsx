import { useMemo, useState } from "react";
import { CalendarDays, ChevronDown, Clock, Copy, Dumbbell, Eye, Layers, Pencil, Play, Trash2 } from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { MUSCLES } from "@tyaga-app/core/data/muscles";
import { TargetMuscles } from "./MiniBodySilhouette";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { PlanLine } from "@tyaga-app/core/domain/PlanLine";
import { SessionTelemetry } from "@tyaga-app/core/domain/SessionTelemetry";
import { DAY_NAMES, TrainingProgram, weightSourceSummary } from "@tyaga-app/core/domain/TrainingProgram";
import { entryName, exerciseForEntry, fmt } from "@tyaga-app/core/lib/model";
import { quantity } from "@tyaga-app/core/lib/quantity";
import type { Routine, Workout } from "@tyaga-app/core/lib/types";
import { routinePrimaryMuscles } from "../features/programs/splitAudit";
import { LaidRoutineLine } from "./LaidDupPanel";

type Props = {
  routine: Routine;
  workouts: Workout[];
  timeZone: string;
  today: string;
  deload: boolean;
  onStart: () => void;
  onPreview?: () => void;
  onEdit: () => void;
  onCopy: () => void;
  onDelete: () => void;
};

export default function ProgramRoutineCard({
  routine,
  workouts,
  timeZone,
  today,
  deload,
  onStart,
  onPreview,
  onEdit,
  onCopy,
  onDelete,
}: Props) {
  const reduceMotion = useReducedMotion();
  const program = new TrainingProgram(routine);
  const periodization = LaidDupPlan.periodizationOf(routine);
  const laidLift =
    periodization &&
    LaidDupPlan.dayLiftExerciseId(periodization.day, periodization.substitutions, periodization.version);
  const days = routine.eightDayCycle ? `День ${routine.eightDayCycle.day} из 8` : routine.days.length ? routine.days.map((day) => DAY_NAMES[day]).join(" · ") : "Без расписания";
  const [expanded, setExpanded] = useState(false);
  const remaining = routine.exercises.length - 4;
  const timingProfile = useMemo(
    () => SessionTelemetry.computeUserTimingProfile(workouts),
    [workouts],
  );
  const durationEstimate = useMemo(
    () =>
      routine.exercises.length > 0
        ? SessionTelemetry.estimateWorkoutDuration(routine.exercises, timingProfile, {
            fallbackRestSec: routine.restSeconds,
            inDeload: deload,
          })
        : null,
    [routine.exercises, routine.restSeconds, deload, timingProfile],
  );
  const etaLabel = durationEstimate
    ? durationEstimate.minMin === durationEstimate.maxMin
      ? `~${durationEstimate.expectedMin} мин`
      : `~${durationEstimate.minMin}–${durationEstimate.maxMin} мин`
    : null;
  const muscleTags = useMemo(
    () =>
      routinePrimaryMuscles(routine)
        .slice(0, 3)
        .map((id) => MUSCLES.find((item) => item.id === id)?.name)
        .filter((name): name is NonNullable<typeof name> => Boolean(name)),
    [routine],
  );
  const isScheduled = routine.days.length > 0 || Boolean(routine.eightDayCycle);
  return (
    <m.article
      className={`routine-card${isScheduled ? " is-scheduled" : ""}${deload ? " is-deload-week" : ""}`}
      layout={reduceMotion ? false : "position"}
      transition={{ layout: { type: "spring", stiffness: 420, damping: 38 } }}
    >
      <header className="routine-card-top">
        <div className="routine-card-heading">
          <p className={`routine-days${isScheduled ? " is-scheduled" : ""}`}>
            <CalendarDays size={14} aria-hidden="true" />
            <span>{days}</span>
          </p>
          <h3>{routine.name}</h3>
          {muscleTags.length > 0 ? (
            <div className="routine-muscle-tags" aria-label="Основные группы мышц">
              {muscleTags.map((tag) => (
                <span key={tag} className="routine-muscle-tag">
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <TargetMuscles exercises={routine.exercises.map(exerciseForEntry)} />
        <button
          type="button"
          className="icon-button"
          aria-label={`Редактировать программу ${routine.name}`}
          onClick={onEdit}
        >
          <Pencil size={17} aria-hidden="true" />
        </button>
      </header>
      <div className="routine-summary routine-metrics-strip">
        <span className="routine-metric-chip">
          <Layers size={13} aria-hidden="true" />
          {quantity(routine.exercises.length, "упражнение", "упражнения", "упражнений")}
        </span>
        <span className="routine-metric-chip">
          <Dumbbell size={13} aria-hidden="true" />
          {quantity(program.workingSets, "рабочий подход", "рабочих подхода", "рабочих подходов")}
        </span>
        {etaLabel ? (
          <span className="routine-metric-chip routine-eta">
            <Clock size={13} aria-hidden="true" />
            {etaLabel}
          </span>
        ) : null}
        {routine.cycle ? (
          <span className="routine-metric-chip is-cycle">
            Цикл {routine.cycle.weeks} нед.
          </span>
        ) : null}
      </div>
      {periodization ? <LaidRoutineLine routine={routine} workouts={workouts} today={today} /> : null}
      {deload ? <p className="routine-deload">Разгрузочная неделя · половина подходов, 70% веса</p> : null}
      {routine.exercises.length ? (
        <ul className="routine-exercise-names" role="list" aria-label="Упражнения программы">
          {(expanded ? routine.exercises : routine.exercises.slice(0, 4)).map((entry, index) => (
            <li key={`${entry.exerciseId}:${index}`}>
              <span className="routine-number" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>{entryName(entry)}</span>
              {entry.exerciseId !== laidLift && exerciseForEntry(entry)?.recording.type !== "duration" ? (
                <b>{PlanLine.sets(entry)}</b>
              ) : null}
            </li>
          ))}
          {remaining > 0 && (
            <li className="routine-extra">
              <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? "Свернуть" : `Ещё ${quantity(remaining, "упражнение", "упражнения", "упражнений")}`}
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            </li>
          )}
        </ul>
      ) : null}
      <small className="routine-weight-notes">
        {routine.progression === "double"
          ? `${routine.repMin}–${routine.repMax} повт. · шаг ${fmt(routine.incrementKg)} кг · `
          : null}
        {weightSourceSummary(program.weightSources(workouts, timeZone, today))}
      </small>
      <footer className="routine-card-actions">
        <m.button
          type="button"
          className="button secondary routine-start"
          whileTap={reduceMotion ? undefined : { scale: 0.98 }}
          onClick={onStart}
        >
          <Play size={16} fill="currentColor" aria-hidden="true" />
          Начать
        </m.button>
        {onPreview ? (
          <button
            type="button"
            className="icon-button"
            aria-label={`Превью программы ${routine.name}`}
            title="Превью мышц и объёма"
            onClick={onPreview}
          >
            <Eye size={16} aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          className="icon-button"
          aria-label={`Копировать программу ${routine.name}`}
          onClick={onCopy}
        >
          <Copy size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-button routine-delete"
          aria-label={`Удалить программу ${routine.name}`}
          onClick={onDelete}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </footer>
    </m.article>
  );
}
