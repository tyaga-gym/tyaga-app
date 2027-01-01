import TrainingFriends from "./TrainingFriends";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Play,
  Plus,
  ClipboardCheck,
  LayoutList,
  Layers3,
  Dumbbell,
  CalendarDays,
  Flame,
  Sparkles,
  Trophy,
  Clock,
} from "lucide-react";
import { m, useReducedMotion } from "motion/react";
import { StrengthTotal } from "@tyaga-app/core/domain/StrengthTotal";
import { PersonalRecordsCalculator } from "@tyaga-app/core/domain/PersonalRecords";
import type { DeloadPlanRecord } from "@tyaga-app/core/domain/DeloadPlan";
import { PlanLine } from "@tyaga-app/core/domain/PlanLine";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { BackdatedWorkout } from "@tyaga-app/core/domain/BackdatedWorkout";
import { WorkoutFlow } from "@tyaga-app/core/domain/WorkoutFlow";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import type { SupplementsState } from "@tyaga-app/core/domain/Supplements";
import { type Draft } from "@tyaga-app/core/lib/draft";
import { calendarWeek, dateWindowLabel, entryName, exerciseForEntry, fmt, localDate, workingSets, type Muscle, type Routine, type Settings, type Workout } from "@tyaga-app/core/lib/model";
import { useLiveClock } from "../lib/useNow";
import { deviceJournal } from "../features/navigation/journalNavigation";
import { SessionTelemetry } from "@tyaga-app/core/domain/SessionTelemetry";
import { useWorkoutClock } from "../hooks/useWorkoutClock";
import { quantity } from "@tyaga-app/core/lib/quantity";
import plate from "../assets/tyaga-plate.webp";
import WeeklyActivityBar from "./WeeklyActivityBar";
import WorkoutPreviewCard from "./WorkoutPreviewCard";
import { TodayNutritionCard } from "./TodayNutritionCard";
import { DeviceJournalStatus, DeviceQuickStarts } from "./DeviceToday";

/** Изолированный живой таймер на карточке «В работе», чтобы не перерисовывать весь экран каждую секунду. */
function LiveDraftChip({ draft, timeZone }: { draft: Draft; timeZone?: string }) {
  const manual = BackdatedWorkout.manualDuration(draft, timeZone);
  const { formatted, running } = useWorkoutClock(draft, manual);

  return (
    <span className={`hero-live-timer${running ? " is-running" : ""}`}>
      <Clock size={13} aria-hidden="true" />
      <span>{draft.idleReview ? `Автопауза · ${formatted}` : formatted}</span>
    </span>
  );
}

type Props = {
  demo?: boolean;
  timeZone?: string;
  accountId?: string;
  bodyMassKg?: number | null;
  volumeReferences?: Settings["volumeReferences"];
  workouts: Workout[];
  routines?: Routine[];
  supplements?: SupplementsState;
  today?: string;
  now?: Date;
  recent: ReactNode;
  hasRecent: boolean;
  draft?: Workout;
  draftObj?: Draft | null;
  plan: Workout | null;
  completed?: Workout;
  sources: Array<"history" | "plan">;
  hasPrograms: boolean;
  nextProgram?: { label: string; date: string };
  deloadLine?: string | null;
  deload?: DeloadPlanRecord | null;
  load: { done: number; goal: number; growthZones?: number; maintenanceZones?: number; totalZones?: number };
  onStart: () => void;
  favorites: readonly string[];
  onRepeat: (workout: Workout) => void;
  onStartExercise: (exerciseId: string) => void;
  onRestoreJournal: () => void;
  onOpenWorkout: (workout: Workout) => void;
  onEmpty: () => void;
  onPrograms: () => void;
  onProgress: () => void;
  onProgressOverview?: () => void;
  onAthlete?: (id: string) => void;
  onOpenCoach?: () => void;
  onOpenAiCoach?: () => void;
  onOpenSupplements?: () => void;
  onOpenNutrition?: (autoPhoto?: boolean) => void;
  onHistory: () => void;
  onQuickTool?: (tool: "plate" | "orm" | "warmup") => void;
};

export default function TodayDashboard({
  timeZone,
  accountId,
  bodyMassKg,
  volumeReferences,
  workouts,
  routines = [],
  today: todayProp,
  now: nowProp,
  recent,
  hasRecent,
  draft,
  draftObj,
  plan,
  completed,
  sources,
  hasPrograms,
  nextProgram,
  deloadLine,
  load,
  onStart,
  favorites,
  onRepeat,
  onStartExercise,
  onRestoreJournal,
  onOpenWorkout,
  onEmpty,
  onPrograms,
  onProgress,
  onProgressOverview,
  onAthlete,
  onOpenAiCoach,
  onOpenNutrition,
  onHistory,
}: Props) {
  const reduceMotion = useReducedMotion();
  const [showAllPreview, setShowAllPreview] = useState(false);
  // Выбор при первом открытии. После этого поворот телефона не сбрасывает раскрытый прогноз.
  const [forecastOpen, setForecastOpen] = useState(
    () => typeof window === "undefined" || !window.matchMedia?.("(max-width: 690px)").matches,
  );
  const [selectedPreviewMuscle, setSelectedPreviewMuscle] = useState<Muscle | null>(null);
  const active = draft ?? plan;
  const finished = active ? undefined : completed;
  const status = draft ? "В работе" : plan ? "По программе" : finished ? "Выполнено" : hasPrograms ? "День отдыха" : "Без программы";
  const title = active?.name ?? finished?.name ?? (deviceJournal ? "Быстрый старт" : hasPrograms ? "Сегодня нет плана" : "Тренировка без плана");
  const primary = active || deviceJournal
    ? { label: draft ? "Продолжить тренировку" : "Начать тренировку", icon: Play, action: onStart }
    : finished
      ? { label: "Посмотреть запись", icon: ClipboardCheck, action: () => onOpenWorkout(finished) }
      : { label: "Выбрать программу", icon: LayoutList, action: onPrograms };
  const showStats = !deviceJournal || workouts.length > 0;
  const plannedSets = plan?.exercises.reduce(
    (sum, exercise) => sum + exercise.sets.filter((set) => !set.warmup).length,
    0,
  );
  const { workingTotal: draftTotalSets, workingDone: draftDoneSets } = useMemo(
    () => new WorkoutFlow(draft?.exercises ?? []),
    [draft?.exercises],
  );
  const timingProfile = useMemo(
    () => SessionTelemetry.computeUserTimingProfile(workouts),
    [workouts],
  );
  const durationEstimate = useMemo(
    () =>
      plan && plan.exercises.length > 0
        ? SessionTelemetry.estimateWorkoutDuration(plan.exercises, timingProfile)
        : null,
    [plan, timingProfile],
  );
  const estLabel = durationEstimate
    ? durationEstimate.minMin === durationEstimate.maxMin
      ? `~${durationEstimate.expectedMin} мин`
      : `~${durationEstimate.minMin}–${durationEstimate.maxMin} мин`
    : null;

  const preview = !draft && plan && plan.exercises.length > 0 ? plan.exercises : null;
  const limit = 4;

  const progress = load.goal ? Math.min(1, load.done / load.goal) : 0;

  const liveNow = useLiveClock(60_000, !nowProp);
  const effectiveNow = nowProp ?? liveNow;
  const liveToday = localDate(effectiveNow, timeZone);
  const todayKey = todayProp ?? liveToday;
  const readinessNow = todayKey === liveToday ? effectiveNow : undefined;
  const showInsights = useDeferredValue(true, false);
  const totalSummary = useMemo(
    () => StrengthTotal.fromWorkouts(workouts, timeZone, bodyMassKg, effectiveNow),
    [workouts, timeZone, bodyMassKg, effectiveNow],
  );
  const streak = useMemo(
    () => new PersonalRecordsCalculator(workouts, effectiveNow).calculateStreak(timeZone),
    [workouts, timeZone, effectiveNow],
  );
  const todayLaid = useMemo(() => {
    const rid = active?.routineId ?? finished?.routineId;
    if (!rid) return null;
    const routine = routines.find((r) => r.id === rid);
    if (!routine || !LaidDupPlan.periodizationOf(routine)) return null;
    const cycle = LaidDupPlan.cycleOf(routines, routine);
    if (!cycle.length) return null;
    const state = LaidDupPlan.cycleState(cycle, workouts, todayKey);
    const dayPlan = LaidDupPlan.planFor(routine, active?.programDate ?? todayKey, { workouts, cycle, accountId, today: todayKey });
    if (!dayPlan) return null;
    const exerciseRows = LaidDupPlan.dayExercisesPreview(routine, state.rawWeek, workouts, todayKey, { accountId, cycle, bodyMassKg: bodyMassKg ?? undefined });
    return { state, dayPlan, exerciseRows };
  }, [active?.routineId, active?.programDate, finished?.routineId, routines, workouts, todayKey, accountId, bodyMassKg]);

  const weekWindow = calendarWeek(todayKey);

  return (
    <div className="today-dashboard">
      <div className="today-training">
        <section className={`training-hero${todayLaid ? " has-cycle" : ""}${draft ? " is-live" : ""}`} aria-labelledby="plan-title">
          <m.img
            className="plan-plate" alt="" src={plate} width={920} height={705}
            decoding="async" fetchPriority="high" draggable={false}
            initial={reduceMotion ? false : { x: 16, rotate: 3 }}
            animate={{ x: 0, rotate: 0 }}
            transition={{ duration: 0.56, ease: [0.2, 0.75, 0.22, 1] }}
          />
          <div className="plan-main">
            <div className="plan-status-row">
              <p className={`plan-status${finished ? " is-complete" : ""}${draft ? " is-live" : ""}`}>
                <CalendarDays size={15} aria-hidden="true" /> {status}
              </p>
              {draftObj ? <LiveDraftChip draft={draftObj} timeZone={timeZone} /> : null}
            </div>
            <h2 id="plan-title">{title}</h2>
            <p className="plan-meta">
              {draft
                ? `${draft.exercises.length} упр. · ${draftDoneSets} / ${draftTotalSets} раб. подх.`
                : plan
                  ? <>
                    <span><Dumbbell size={16} aria-hidden="true" />{plan.exercises.length} упр.</span>
                    <span><Layers3 size={16} aria-hidden="true" />{plannedSets} подх.</span>
                    {estLabel && <span><Clock size={16} aria-hidden="true" />{estLabel}</span>}
                  </>
                  : finished
                    ? `${finished.exercises.length} упр. · ${workingSets([finished])} раб. подх.`
                    : deviceJournal
                      ? "Выбери первое упражнение и запиши подход."
                      : hasPrograms
                        ? "Расписание и следующая тренировка в программах."
                        : "Выбери программу или добавь упражнения вручную."}
            </p>
            {draft && draftTotalSets > 0 ? (
              <div className="hero-draft-progress" aria-hidden="true">
                <m.span
                  initial={false}
                  animate={{ scaleX: Math.min(1, draftDoneSets / draftTotalSets) }}
                  transition={{ duration: reduceMotion ? 0 : 0.28, ease: "easeOut" }}
                />
              </div>
            ) : null}
            <div className="plan-actions">
              <m.button
                type="button"
                className="button primary plan-start"
                whileTap={reduceMotion ? undefined : { scale: 0.975 }}
                transition={{ type: "spring", stiffness: 500, damping: 36 }}
                onClick={primary.action}
              >
                <primary.icon size={17} fill={primary.icon === Play ? "currentColor" : "none"} aria-hidden="true" />
                {primary.label}
              </m.button>
            </div>
            {todayLaid ? (
              <div className={`hero-laid-strip${todayLaid.state.isCurrentDeload ? " is-deload" : ""}`}>
                <span className="hero-laid-pill">
                  DUP · Неделя {todayLaid.state.weekGuide.weekNumber} из {todayLaid.state.totalWeeks} · {todayLaid.state.weekGuide.badge}
                </span>
                <span className="hero-laid-line">{LaidDupPlan.compactLine(todayLaid.dayPlan)}</span>
                <small className="hero-laid-rir">{todayLaid.state.weekGuide.baseRir}</small>
              </div>
            ) : null}
            {!active && nextProgram ? (
              <button type="button" className="plan-next" onClick={onPrograms}>
                Следующая: {nextProgram.label} · <time dateTime={nextProgram.date}>{DateText.dayInYear(nextProgram.date, todayKey.slice(0, 4))}</time>
              </button>
            ) : null}
            {!draft && !finished && deloadLine ? <p className="deload-line">{deloadLine}</p> : null}
          </div>
        </section>

        {deviceJournal && (
          <DeviceJournalStatus empty={!draft && !workouts.length} onOpen={onRestoreJournal} />
        )}
        {deviceJournal && !active && (
          <DeviceQuickStarts
            accountId={accountId}
            workouts={workouts}
            favorites={favorites}
            today={todayKey}
            timeZone={timeZone}
            now={effectiveNow}
            onRepeat={onRepeat}
            onStartExercise={onStartExercise}
          />
        )}
        {!draft && (
          <div className="today-day-actions" role="group" aria-label="Другие действия">
            {deviceJournal && finished && (
              <button type="button" className="text-button plan-option" onClick={() => onOpenWorkout(finished)}>
                <ClipboardCheck size={17} aria-hidden="true" /> Посмотреть запись
              </button>
            )}
            {(finished || (deviceJournal && !plan)) && (
              <button type="button" className="text-button plan-option" onClick={onPrograms}>
                <LayoutList size={17} aria-hidden="true" /> {finished ? "К программам" : "Выбрать программу"}
              </button>
            )}
            {(!deviceJournal || plan) && (
              <button type="button" className="text-button plan-option" onClick={onEmpty}>
                <Plus size={17} aria-hidden="true" /> {plan || finished ? "Пустая тренировка" : "Начать тренировку"}
              </button>
            )}
          </div>
        )}

        {active && active.exercises.length > 0 ? (
          <section className="plan-preview" aria-labelledby="preview-title">
            <div className="today-section-head">
              <h2 id="preview-title">{draft ? "Сейчас в работе" : "План тренировки"}</h2>
              {preview && preview.length > limit ? (
                <span className="plan-list-count">
                  {showAllPreview ? `Все ${preview.length}` : `${limit} из ${preview.length}`}
                </span>
              ) : null}
            </div>
            {preview ? (
              <>
                <ol className="plan-exercises" id="today-plan-exercises">
                  {(showAllPreview ? preview : preview.slice(0, limit)).map((exercise, index) => {
                    const laidRow =
                      todayLaid?.exerciseRows[index]?.exerciseId === exercise.exerciseId
                        ? todayLaid.exerciseRows[index]
                        : null;
                    const firstWork = exercise.sets.find((set) => !set.warmup);
                    const weight = firstWork?.weight;
                    const rir = firstWork?.rir;
                    const def = exerciseForEntry(exercise);
                    const hitsSelected =
                      selectedPreviewMuscle !== null &&
                      def !== undefined &&
                      (def.primary.includes(selectedPreviewMuscle) ||
                        def.secondary.includes(selectedPreviewMuscle));
                    const dimRow = selectedPreviewMuscle !== null && !hitsSelected;
                    return (
                      <li
                        key={`${exercise.exerciseId}:${index}`}
                        className={hitsSelected ? "is-muscle-hit" : dimRow ? "is-muscle-dim" : undefined}
                      >
                        <span className="plan-number" aria-hidden="true">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className="plan-exercise-name">{entryName(exercise)}</span>
                        {laidRow ? (
                          <b>
                            {laidRow.setsRepsLabel} · {laidRow.weightLabel}
                            <small className="plan-source">{laidRow.rirLabel}</small>
                          </b>
                        ) : (
                          <b>
                            {PlanLine.sets(exercise)}
                            {weight ? ` · ${fmt(weight)} кг` : ""}
                            {rir !== null && rir !== undefined ? ` · RIR ${rir}` : ""}
                            {weight ? (
                              <small className="plan-source">
                                {sources[index] === "history" ? "вес из истории" : "по плану"}
                              </small>
                            ) : null}
                          </b>
                        )}
                      </li>
                    );
                  })}
                </ol>
                {preview.length > limit ? (
                  <button
                    type="button"
                    className="text-button plan-more-btn plan-preview-toggle"
                    aria-controls="today-plan-exercises"
                    aria-expanded={showAllPreview}
                    onClick={() => setShowAllPreview((v) => !v)}
                  >
                    {showAllPreview ? "Свернуть" : `Показать ещё ${quantity(preview.length - limit, "упражнение", "упражнения", "упражнений")}`}
                  </button>
                ) : null}
              </>
            ) : null}
            <details
              className="today-forecast"
              open={forecastOpen}
              onToggle={(event) => {
                setForecastOpen(event.currentTarget.open);
                if (!event.currentTarget.open) setSelectedPreviewMuscle(null);
              }}
            >
              <summary>
                Нагрузка по плану <ChevronDown size={18} aria-hidden="true" />
              </summary>
              {showInsights ? (
                <WorkoutPreviewCard
                  planned={active}
                  history={workouts}
                  today={todayKey}
                  timeZone={timeZone}
                  now={readinessNow}
                  accountId={accountId}
                  bodyMassKg={bodyMassKg}
                  volumeReferences={volumeReferences}
                  selectedMuscle={selectedPreviewMuscle}
                  onSelectMuscle={(muscle) => {
                    setSelectedPreviewMuscle(muscle);
                    if (muscle && preview && preview.length > limit) setShowAllPreview(true);
                  }}
                />
              ) : <div className="today-preview-loading" aria-hidden="true" />}
            </details>
          </section>
        ) : null}

        {onAthlete && <TrainingFriends onAthlete={onAthlete} />}

        {onOpenAiCoach ? (
          <m.button
            type="button"
            className="today-ai-coach-card"
            whileHover={reduceMotion ? undefined : { y: -2 }}
            whileTap={reduceMotion ? undefined : { scale: 0.985 }}
            onClick={onOpenAiCoach}
          >
            <span className="today-ai-coach-icon" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <span className="today-ai-coach-copy">
              <span className="today-ai-coach-eyebrow">ИИ-коуч «Тяги»</span>
              <b>Спросить ИИ-коуча по журналу</b>
              <small>Разбор прогресса, 1ПМ и запуск тренировки в один клик</small>
            </span>
            <span className="today-ai-coach-cta" aria-hidden="true">
              Открыть
              <ArrowUpRight size={15} />
            </span>
          </m.button>
        ) : null}
      </div>

      <div className="today-rail">
        {onOpenNutrition && (
          <TodayNutritionCard today={todayProp ?? localDate(nowProp ?? new Date(), timeZone)} onOpenNutrition={onOpenNutrition} />
        )}

        {showStats && <WeeklyActivityBar workouts={workouts} timeZone={timeZone} today={todayKey} />}
        {showStats && <button type="button" className="week-summary" onClick={onProgress}>
          <span className="week-summary-title">
            Текущая неделя (Пн–Вс): {dateWindowLabel(weekWindow)} <ArrowUpRight size={17} aria-hidden="true" />
          </span>
          <span className="week-summary-body">
            <span className="load-dial">
              <svg viewBox="0 0 80 80" aria-hidden="true">
                <circle cx="40" cy="40" r="34" />
                <m.circle cx="40" cy="40" r="34" pathLength="1" strokeDasharray="1"
                  initial={reduceMotion ? false : { strokeDashoffset: 1 }}
                  animate={{ strokeDashoffset: 1 - progress }}
                  transition={{ duration: reduceMotion ? 0 : 0.55, ease: "easeOut" }} />
              </svg>
              {Math.round(progress * 100)}%
            </span>
            <span className="week-summary-head">
              <span><strong>{fmt(load.done)}</strong> / {fmt(load.goal)} прямых подх.</span>
              <small className="today-goal-caption">
                Подходы в пределах недельной цели по {load.totalZones ?? 10} группам.
              </small>
            </span>
          </span>
        </button>}

        {showStats && <button
          type="button"
          className="today-telemetry-card"
          onClick={onProgressOverview ?? onProgress}
        >
          <div className="telemetry-top">
            <span className="telemetry-label">
              <Trophy size={14} aria-hidden="true" />
              Силовой тотал · 1ПМ
            </span>
            <span className="telemetry-streak">
              <Flame size={13} aria-hidden="true" />
              {streak.currentWeekStreak} нед.
            </span>
          </div>
          <div className="telemetry-value-row">
            <strong>
              {totalSummary.totalKg > 0 ? fmt(totalSummary.totalKg) : "—"}
              {totalSummary.totalKg > 0 ? <small> кг</small> : null}
            </strong>
            <span className="telemetry-milestone">
              {totalSummary.totalKg > 0
                ? `до ${totalSummary.milestone.nextKg} кг ещё ${fmt(totalSummary.milestone.remainingKg)} кг`
                : `записано движений: ${totalSummary.countedLifts} из 3`}
            </span>
          </div>
          <span className="telemetry-meter" aria-hidden="true">
            <m.span
              initial={reduceMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: totalSummary.totalKg > 0 ? totalSummary.milestone.ratio : 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
        </button>}
      </div>

      {(!deviceJournal || hasRecent) && <section className="recent-panel" aria-labelledby="recent-title">
        <div className="today-section-head">
          <h2 id="recent-title">Последние тренировки</h2>
          {hasRecent ? (
            <button type="button" className="text-button" onClick={onHistory}>
              Вся история <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {hasRecent ? recent : <p className="today-empty">Здесь появятся завершённые тренировки</p>}
      </section>}
    </div>
  );
}
