import { useState } from "react";
import { useTriggerAction } from "@openuidev/react-lang";
import {
  Activity,
  BookmarkPlus,
  CalendarDays,
  Check,
  Clock,
  Dumbbell,
  Flame,
  Play,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";

export interface LiftPrescriptionProps {
  exercise: string;
  setsReps: string;
  targetWeight: string;
  rir: string;
  rest: string;
  cue?: string;
  muscle?: string;
}

export function LiftPrescriptionCardView({ props }: { props: LiftPrescriptionProps }) {
  const triggerAction = useTriggerAction();
  return (
    <article className="tyaga-oui-lift-card">
      <div className="tyaga-oui-lift-top">
        <div className="tyaga-oui-lift-title-wrap">
          {props.muscle ? <span className="tyaga-oui-lift-muscle">{props.muscle}</span> : null}
          <h4 className="tyaga-oui-lift-title">{props.exercise}</h4>
        </div>
        <button
          type="button"
          className="tyaga-oui-lift-quick-btn"
          aria-label={`Начать с упражнения ${props.exercise}`}
          onClick={() =>
            triggerAction(`Начать тренировку: ${props.exercise}`, undefined, {
              steps: [
                {
                  type: "custom_action",
                  name: "StartSuggestedWorkout",
                  params: {
                    title: props.muscle ? `Тренировка · ${props.muscle}` : "Тренировка от ИИ-коуча",
                    exerciseNames: [props.exercise],
                  },
                },
              ],
            })
          }
        >
          <Play size={13} fill="currentColor" aria-hidden="true" />
          <span>В зал</span>
        </button>
      </div>

      <div className="tyaga-oui-lift-metrics">
        <span className="tyaga-oui-lift-pill is-accent">
          <Dumbbell size={13} aria-hidden="true" />
          {props.setsReps}
        </span>
        <span className="tyaga-oui-lift-pill is-strong">{props.targetWeight}</span>
        <span className="tyaga-oui-lift-pill">
          <Target size={13} aria-hidden="true" />
          {props.rir}
        </span>
        <span className="tyaga-oui-lift-pill">
          <Clock size={13} aria-hidden="true" />
          {props.rest}
        </span>
      </div>

      {props.cue ? <p className="tyaga-oui-lift-cue">{props.cue}</p> : null}
    </article>
  );
}

export interface ReadinessItem {
  muscle: string;
  pct: number;
  status: "fresh" | "usable" | "recovering" | "fatigued";
  note?: string;
}

export interface ReadinessGaugeProps {
  title: string;
  subtitle?: string;
  items: ReadinessItem[];
}

const STATUS_RU: Record<ReadinessItem["status"], string> = {
  fresh: "Свежая",
  usable: "Готова",
  recovering: "Восст.",
  fatigued: "Устала",
};

export function ReadinessGaugeGridView({ props }: { props: ReadinessGaugeProps }) {
  return (
    <section className="tyaga-oui-readiness" aria-label={props.title}>
      <header className="tyaga-oui-readiness-head">
        <div>
          <h4>
            <Activity size={15} aria-hidden="true" />
            <span>{props.title}</span>
          </h4>
          {props.subtitle ? <p>{props.subtitle}</p> : null}
        </div>
      </header>
      <div className="tyaga-oui-readiness-grid">
        {(props.items ?? []).map((item, idx) => {
          const pct = Number.isFinite(item.pct)
            ? Math.max(0, Math.min(100, Math.round(item.pct)))
            : 0;
          return (
            <div key={`${item.muscle}-${idx}`} className={`tyaga-oui-readiness-tile is-${item.status}`}>
              <div className="tyaga-oui-readiness-top">
                <span className="tyaga-oui-readiness-name">{item.muscle}</span>
                <strong className="tyaga-oui-readiness-pct">{pct}%</strong>
              </div>
              <div className="tyaga-oui-readiness-bar" aria-hidden="true">
                <span style={{ width: `${Math.max(6, pct)}%` }} />
              </div>
              <div className="tyaga-oui-readiness-foot">
                <span>{STATUS_RU[item.status] ?? item.status}</span>
                {item.note ? <span>{item.note}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export interface StrengthMilestoneProps {
  lift: string;
  e1rm: string;
  delta: string;
  nextTarget: string;
  progressPct: number;
  note?: string;
}

export function StrengthMilestoneCardView({ props }: { props: StrengthMilestoneProps }) {
  const pct = Number.isFinite(props.progressPct)
    ? Math.max(4, Math.min(100, Math.round(props.progressPct)))
    : 50;
  return (
    <section className="tyaga-oui-milestone" aria-label={props.lift}>
      <div className="tyaga-oui-milestone-top">
        <span className="tyaga-oui-milestone-eyebrow">
          <Flame size={13} aria-hidden="true" />
          <span>{props.lift}</span>
        </span>
        <span className="tyaga-oui-milestone-delta">
          <TrendingUp size={13} aria-hidden="true" />
          <span>{props.delta}</span>
        </span>
      </div>
      <div className="tyaga-oui-milestone-values">
        <strong>{props.e1rm}</strong>
        <span>Цель · {props.nextTarget}</span>
      </div>
      <div className="tyaga-oui-milestone-track" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
      {props.note ? <p className="tyaga-oui-milestone-note">{props.note}</p> : null}
    </section>
  );
}

export interface ProgramBlueprintExercise {
  name: string;
  sets: number;
  repMin: number;
  repMax: number;
  rir?: string;
}

export interface ProgramBlueprintDay {
  name: string;
  dayLabel: string;
  weekdays?: number[];
  restSeconds?: number;
  exercises: ProgramBlueprintExercise[];
}

export interface ProgramBlueprintProps {
  title: string;
  goal: string;
  frequency: string;
  sessionMinutes: string;
  summary?: string;
  days: ProgramBlueprintDay[];
}

export function ProgramBlueprintCardView({ props }: { props: ProgramBlueprintProps }) {
  const triggerAction = useTriggerAction();
  const [saved, setSaved] = useState(false);
  const days = Array.isArray(props.days) ? props.days : [];
  const totalExercises = days.reduce(
    (sum, d) => sum + (Array.isArray(d?.exercises) ? d.exercises.length : 0),
    0,
  );

  const handleSave = () => {
    if (days.length === 0) return;
    setSaved(true);
    triggerAction(`Сохранить программу «${props.title}»`, undefined, {
      steps: [
        {
          type: "custom_action",
          name: "SaveRoutineProgram",
          params: {
            programTitle: props.title || "Программа от ИИ-коуча",
            days: days.map((d) => ({
              name: d.name,
              weekdays: Array.isArray(d.weekdays) ? d.weekdays : undefined,
              restSeconds: typeof d.restSeconds === "number" ? d.restSeconds : 120,
              exercises: (Array.isArray(d.exercises) ? d.exercises : []).map((ex) => ({
                name: ex.name,
                sets: ex.sets,
                repMin: ex.repMin,
                repMax: ex.repMax,
              })),
            })),
          },
        },
      ],
    });
  };

  return (
    <section className="tyaga-oui-blueprint" aria-label={props.title || "План программы"}>
      <header className="tyaga-oui-blueprint-head">
        <div className="tyaga-oui-blueprint-title-wrap">
          <span className="tyaga-oui-blueprint-badge">
            <Sparkles size={12} aria-hidden="true" />
            <span>{props.goal || "Персональный сплит"}</span>
          </span>
          <h4>{props.title}</h4>
        </div>
        <div className="tyaga-oui-blueprint-meta">
          <span>
            <CalendarDays size={13} aria-hidden="true" />
            {props.frequency}
          </span>
          <span>
            <Clock size={13} aria-hidden="true" />
            {props.sessionMinutes}
          </span>
        </div>
      </header>

      {props.summary ? <p className="tyaga-oui-blueprint-summary">{props.summary}</p> : null}

      <div className="tyaga-oui-blueprint-days">
        {days.map((day, dayIdx) => {
          const exercises = Array.isArray(day?.exercises) ? day.exercises : [];
          return (
            <article key={`${day.name}-${dayIdx}`} className="tyaga-oui-blueprint-day">
              <div className="tyaga-oui-blueprint-day-head">
                <span className="tyaga-oui-blueprint-day-pill">{day.dayLabel || `День ${dayIdx + 1}`}</span>
                <strong>{day.name}</strong>
              </div>
              {exercises.length > 0 ? (
                <ul className="tyaga-oui-blueprint-ex-list" role="list">
                  {exercises.map((ex, exIdx) => (
                    <li key={`${ex.name}-${exIdx}`}>
                      <span className="tyaga-oui-blueprint-ex-name">{ex.name}</span>
                      <span className="tyaga-oui-blueprint-ex-scheme">
                        <b>
                          {ex.sets} × {ex.repMin === ex.repMax ? ex.repMin : `${ex.repMin}–${ex.repMax}`}
                        </b>
                        {ex.rir ? <small>{ex.rir}</small> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          );
        })}
      </div>

      <footer className="tyaga-oui-blueprint-foot">
        <button
          type="button"
          className={`tyaga-oui-blueprint-save${saved ? " is-saved" : ""}`}
          disabled={days.length === 0 || totalExercises === 0}
          onClick={handleSave}
        >
          {saved ? (
            <>
              <Check size={15} aria-hidden="true" />
              <span>Отправлено в «Программы»</span>
            </>
          ) : (
            <>
              <BookmarkPlus size={15} aria-hidden="true" />
              <span>Сохранить в «Программы» ({days.length} дн.)</span>
            </>
          )}
        </button>
      </footer>
    </section>
  );
}
