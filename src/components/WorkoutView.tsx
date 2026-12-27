import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Download,
  Focus,
  LayoutList,
  Play,
  Plus,
  X,
} from "lucide-react";
import { BackdatedWorkout } from "@tyaga-app/core/domain/BackdatedWorkout";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { BodyweightTracker } from "@tyaga-app/core/domain/BodyweightTracker";
import { DELOAD_PRESETS, DeloadEngine, type DeloadMode } from "@tyaga-app/core/domain/DeloadEngine";
import { DeloadHint } from "@tyaga-app/core/domain/DeloadHint";
import type { DeloadPlanRecord } from "@tyaga-app/core/domain/DeloadPlan";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { ExerciseNotesStore } from "@tyaga-app/core/domain/ExerciseNotesStore";
import { GymInventoryStore } from "@tyaga-app/core/domain/GymInventory";
import { IntraSessionAutoregulator } from "@tyaga-app/core/domain/IntraSessionAutoregulator";
import { JointGuardEngine, JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { LaidDupPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { LaidV2Log } from "@tyaga-app/core/domain/LaidV2Log";
import { LaidV2Progression } from "@tyaga-app/core/domain/LaidV2Progression";
import { LivePrDetector } from "@tyaga-app/core/domain/LivePrDetector";
import { ManualSetEdits } from "@tyaga-app/core/domain/ManualSetEdits";
import { OneRepMaxFormulas } from "@tyaga-app/core/domain/OneRepMaxFormulas";
import { PreviousSets } from "@tyaga-app/core/domain/PreviousSets";
import { ProgressionEngine, toProgressionInventory } from "@tyaga-app/core/domain/ProgressionEngine";
import type { MissingField } from "@tyaga-app/core/domain/SetCompleteness";
import { SetPropagation, type SetFollowers } from "@tyaga-app/core/domain/SetPropagation";
import { WorkoutInput } from "@tyaga-app/core/domain/WorkoutInput";
import { WorkoutSetRest } from "@tyaga-app/core/domain/WorkoutSetRest";
import { RestLoadHistory } from "@tyaga-app/core/domain/RestLoadHistory";
import { liveGoalRows } from "@tyaga-app/core/domain/LiveSeriesGoals";
import { useSeriesGoals } from "../hooks/useSeriesGoals";
import { exerciseOrderKey, moveExerciseBlock, undoExerciseMove, type ExerciseMoveUndo } from "@tyaga-app/core/domain/WorkoutOrder";
import { ExerciseGrip } from "./workout/ExerciseGrip";
import { WorkoutMuscleModal } from "./workout/WorkoutMuscleModal";
import { LiveSeriesGoal } from "./workout/LiveSeriesGoal";
import { SessionTelemetry } from "@tyaga-app/core/domain/SessionTelemetry";
import { SmartRestPlanner } from "@tyaga-app/core/domain/SmartRestPlanner";
import { ExerciseAvoidStore, type AvoidReason, type SwapScope } from "@tyaga-app/core/domain/SubstitutionPolicy";
import { WorkoutDiscard } from "@tyaga-app/core/domain/WorkoutDiscard";
import { WorkoutFlow, type WorkoutSetPosition } from "@tyaga-app/core/domain/WorkoutFlow";
import { WorkoutRestTimer } from "@tyaga-app/core/domain/WorkoutRestTimer";
import { WorkoutUndo } from "@tyaga-app/core/domain/WorkoutUndo";
import { checkpointDraft, type Draft, type PersistenceStatus } from "@tyaga-app/core/lib/draft";
import {
  entryName,
  exerciseForEntry,
  fmt,
  lastEntry,
  localDate,
  makeSets,
  volumeSummary,
  type SetEntry,
  type Settings,
  type Workout,
  type WorkoutExercise,
} from "@tyaga-app/core/lib/model";
import type { Exercise, Routine } from "@tyaga-app/core/lib/types";
import { useWakeLock } from "../hooks/useWakeLock";
import { audioHaptics } from "../lib/audioHaptics";
import { useLiveRoom } from "../lib/liveRoomContext";
import { selectOnFocus } from "../lib/numberField";
import { useStorageRevision } from "../lib/useNow";
import { restTimerService, type RestTimerState } from "../services/RestTimerService";
import { ExerciseLibrary } from "./chunks";
import Modal from "./Modal";
import WorkoutGym from "./WorkoutGym";
import WorkoutPhaseBanner from "./WorkoutPhaseBanner";
import { WorkoutExerciseCard } from "./workout/WorkoutExerciseCard";
import { WorkoutJointGuard, WorkoutPainAlert } from "./workout/WorkoutJointGuard";
import { WorkoutGymExtras } from "./workout/WorkoutGymExtras";
import { WorkoutHeader } from "./workout/WorkoutHeader";
import { WorkoutAutoDuration } from "./workout/WorkoutLiveClock";
import { WorkoutModals } from "./workout/WorkoutModals";
import { WorkoutSetRow } from "./workout/WorkoutSetRow";
import { WorkoutUndoDock, type IdleGapToastNotice } from "./workout/WorkoutUndoDock";
import {
  GYM_MODE_KEY,
  cardIdentityKey,
  cycleSetKind,
  gymSelectionKey,
  previousLabel,
  readWakeLock,
  savedGymMode,
  writeWakeLock,
  type EditingNoteState,
  type LaidWeightHint,
} from "./workout/workoutViewHelpers";

export type { Draft } from "@tyaga-app/core/lib/draft";

type Props = {
  focusRequest?: { exerciseId: string; setId: string; id: string } | null;
  notificationError?: string;
  onLockSelection?: (id: string | null) => void;
  notificationState?: RestTimerState | null;
  onOpenRestNotifications?: () => void;
  draft: Draft | null;
  update: (draft: Draft) => void;
  commitSet: (expected: Draft, next: Draft) => "saved" | "stale" | "failed";
  canEdit: () => boolean;
  settings: Settings;
  history: Workout[];
  readOnly?: boolean;
  saving: boolean;
  error: string;
  persistence: PersistenceStatus;
  onPick: () => void;
  onSave: () => void;
  onDiscard: () => void;
  onExport: () => void;
  onMinimize: () => void;
  /** Открыть комнату «Вместе» (полоса напарников над подходами ведёт туда). */
  onOpenTogether: () => void;
  /** Короткое уведомление (комната, поделиться). */
  onToast?: (text: string) => void;
  /** ID текущего аккаунта (для списка «Не предлагать» при заменах). */
  accountId?: string;
  /** Применить замену упражнения к программе/циклу, когда выбран scope `block` / `program` / `avoid`. */
  onSwapInProgram?: (
    routineId: string,
    oldExerciseId: string,
    newExercise: Exercise,
    scope: SwapScope,
    avoidReason?: AvoidReason,
  ) => void;
  /** Режим действующей разгрузки (R06-REQ02): быстрые кнопки «прошлое» не возвращают вес выше разгрузочного. */
  deloadMode?: DeloadMode;
  /** Действующая разгрузка: строка и «Подставить 85 %» на свободной тренировке (R07-REQ05). */
  deloadPlan?: DeloadPlanRecord | null;
  /** Сохранённые программы: нужны для контекста DUP Лейда (неделя, целевой RIR, отдых по упражнениям) и цикла разгрузки. */
  routines?: Routine[];
  /** Сохранить текущую тренировку как шаблон программы в 1 тап. */
  onSaveAsTemplate?: (workout: Workout) => Promise<void> | void;
};

export default function WorkoutView({
  focusRequest,
  notificationError,
  onLockSelection,
  notificationState,
  onOpenRestNotifications,
  readOnly = false,
  draft,
  update,
  commitSet,
  canEdit,
  settings,
  history,
  saving,
  error,
  persistence,
  onPick,
  onSave,
  onDiscard,
  onExport,
  onMinimize,
  onOpenTogether,
  onToast,
  accountId = "local",
  onSwapInProgram,
  deloadMode,
  deloadPlan,
  routines,
  onSaveAsTemplate,
}: Props) {
  const [keepAwake, setKeepAwake] = useState(readWakeLock);
  const wakeLock = useWakeLock(keepAwake && !readOnly && !!draft);
  const avoidStore = useMemo(() => new ExerciseAvoidStore(accountId), [accountId]);
  const [avoidedIds, setAvoidedIds] = useState<Set<string>>(() => avoidStore.ids());
  useEffect(() => {
    setAvoidedIds(avoidStore.ids());
  }, [avoidStore]);

  const [undoError, setUndoError] = useState("");
  const reducedMotion = useReducedMotion();
  const [announcement, setAnnouncement] = useState("");
  const [rirHelp, setRirHelp] = useState(false);
  const [entryPanel, setEntryPanel] = useState(false);
  const [needs, setNeeds] = useState<{ setId: string; field: MissingField } | null>(null);
  const [plateCalcTarget, setPlateCalcTarget] = useState<{ weight: number; ei: number } | null>(null);
  const [swapTarget, setSwapTarget] = useState<{ ei: number; exercise: Exercise } | null>(null);
  const [activeSetKey, setActiveSetKey] = useState<string | null>(null);

  const workoutId = draft?.workout.id;
  const [readinessChoice, setReadinessChoice] = useState<{
    workoutId: string;
    level: "normal" | "worse" | "hard";
  } | null>(null);
  const readiness = readinessChoice && readinessChoice.workoutId === workoutId ? readinessChoice.level : null;
  const [readinessApplied, setReadinessApplied] = useState<{
    workoutId: string;
    level: "worse" | "hard";
  } | null>(null);
  const appliedReadiness = readinessApplied && readinessApplied.workoutId === workoutId ? readinessApplied.level : null;

  const [preferGym, setPreferGym] = useState(savedGymMode);
  const [gymSelection, setGymSelection] = useState<{ workoutId: string; setId: string | null } | null>(null);
  const restoredGymSet = useMemo(() => {
    if (!workoutId) return null;
    try {
      return sessionStorage.getItem(gymSelectionKey(workoutId));
    } catch {
      return null;
    }
  }, [workoutId]);
  const gymSetId = gymSelection && gymSelection.workoutId === workoutId ? gymSelection.setId : restoredGymSet;

  const selectGymSet = useCallback(
    (setId: string | null) => {
      if (!workoutId) return;
      setGymSelection({ workoutId, setId });
      onLockSelection?.(setId);
      try {
        if (setId) sessionStorage.setItem(gymSelectionKey(workoutId), setId);
        else sessionStorage.removeItem(gymSelectionKey(workoutId));
      } catch {
        /* The in-memory choice still works if storage is blocked. */
      }
    },
    [workoutId, onLockSelection],
  );

  const gymMode = preferGym && !draft?.editing;
  const gymToggleRef = useRef<HTMLButtonElement>(null);
  const focusGymToggle = useRef(false);
  const consumedFocus = useRef<string | null>(null);
  const lastGymMark = useRef<HTMLButtonElement | null>(null);
  const hintPrefix = useId();
  const entryPanelId = hintPrefix + "-entry";

  useLayoutEffect(() => {
    if (!focusGymToggle.current) return;
    focusGymToggle.current = false;
    gymToggleRef.current?.focus({ preventScroll: true });
  }, [gymMode]);

  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [reviewWorkoutId, setReviewWorkoutId] = useState<string | null>(null);
  const [collapsedCards, setCollapsedCards] = useState<Record<string, boolean>>({});
  const [notesRevision, setNotesRevision] = useState(0);
  const [editingNote, setEditingNote] = useState<EditingNoteState | null>(null);
  const [historyTarget, setHistoryTarget] = useState<{ ei: number; entry: WorkoutExercise } | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [dismissedAutoreg, setDismissedAutoreg] = useState<Record<string, boolean>>({});
  const [detrainingAppliedFor, setDetrainingAppliedFor] = useState<string | null>(null);
  const [detrainingDismissedFor, setDetrainingDismissedFor] = useState<string | null>(null);
  const goals = useSeriesGoals(accountId);
  const goalWorkout = draft?.workout;
  const liveGoals = useMemo(() => liveGoalRows(goalWorkout, goals), [goalWorkout, goals]);
  const [idleToast, setIdleToast] = useState<IdleGapToastNotice | null>(null);
  const timingProfile = useMemo(
    () => SessionTelemetry.computeUserTimingProfile(history),
    [history],
  );

  useEffect(() => {
    if (!idleToast) return;
    const id = setTimeout(() => setIdleToast(null), 6000);
    return () => clearTimeout(id);
  }, [idleToast]);

  useEffect(() => {
    if (!readOnly) return;
    setPlateCalcTarget(null);
    setSwapTarget(null);
    setShowCancelConfirm(false);
    setReviewWorkoutId(null);
    setEditingNote(null);
  }, [readOnly]);

  const toggleCardCollapse = (key: string) =>
    setCollapsedCards((prev) => ({ ...prev, [key]: !prev[key] }));

  const savePinnedNote = () => {
    if (!editingNote) return;
    const saved = ExerciseNotesStore.set(
      editingNote.exerciseId,
      editingNote.value,
      accountId,
      editingNote.machineInstanceId,
    );
    setNotesRevision((n) => n + 1);
    setEditingNote(null);
    onToast?.(saved ? "Заметка к упражнению закреплена" : "Заметка к упражнению удалена");
  };

  // R09-REQ01: правка сохранённой тренировки — не тренировка в комнате: ни шапки комнаты, ни строк напарников.
  const { room: liveRoom } = useLiveRoom();
  const room = draft?.editing ? null : liveRoom;
  const nameBox = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const box = nameBox.current;
    if (!box) return;
    const fit = () => {
      box.style.height = "auto";
      box.style.height = `${box.scrollHeight + (box.offsetHeight - box.clientHeight)}px`;
    };
    fit();
    const frame = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
    };
  }, [room, draft?.workout.name]);

  const screenRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const followersRef = useRef<SetFollowers | null>(null);

  useEffect(() => {
    ExerciseLibrary.preload();
  }, []);

  const [soundEnabled, setSoundEnabled] = useState(() => !audioHaptics.isMuted());
  const [vibrationEnabled, setVibrationEnabled] = useState(() => audioHaptics.isVibrationEnabled());
  const [muscleWorkoutId, setMuscleWorkoutId] = useState<string>();
  const [lastMove, setLastMove] = useState<ExerciseMoveUndo | null>(null);
  const [failedMark, setFailedMark] = useState<string>();
  useEffect(() => { audioHaptics.setVibrationEnabled(vibrationEnabled); }, [vibrationEnabled]);
  const restId = draft?.workout.id, restDate = draft?.workout.date, restZone = draft?.workout.timeZone ?? settings.timeZone;
  const restLoads = useMemo(() => restId && restDate && !draft?.editing
    ? new RestLoadHistory(history, { id: restId, date: restDate, timeZone: restZone }) : undefined,
    [history, restId, restDate, restZone, draft?.editing]);
  useEffect(() => {
    audioHaptics.setMuted(!soundEnabled);
  }, [soundEnabled]);

  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!error || saving) return;
    errorRef.current?.scrollIntoView({ block: "center", behavior: "auto" });
  }, [error, saving]);

  useEffect(() => {
    if (!focusRequest || consumedFocus.current === focusRequest.id) return;
    if (readOnly || !workoutId) {
      consumedFocus.current = focusRequest.id;
      return;
    }
    if (gymMode) {
      consumedFocus.current = focusRequest.id;
      selectGymSet(focusRequest.setId);
      return;
    }
    const timer = window.setTimeout(() => {
      consumedFocus.current = focusRequest.id;
      const row = screenRef.current?.querySelector<HTMLElement>(
        `.set-row[data-exercise-id="${CSS.escape(focusRequest.exerciseId)}"][data-set-id="${CSS.escape(focusRequest.setId)}"]`,
      );
      row?.querySelector<HTMLInputElement>('input[type="number"]')?.focus();
      row?.scrollIntoView({ block: "center", behavior: "instant" });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [focusRequest, gymMode, readOnly, selectGymSet, workoutId]);

  const restSeconds = draft?.workout.restSeconds ?? settings.restSeconds;
  const exercises = draft?.workout.exercises;
  const flow = useMemo(() => new WorkoutFlow(exercises ?? []), [exercises]);
  const uncheckedEdits = useMemo(
    () => ManualSetEdits.unchecked(flow.positions, draft?.manualSetEdits),
    [flow, draft?.manualSetEdits],
  );

  const previous = useMemo(
    () =>
      new Map(
        (exercises ?? [])
          .flatMap((e) => [e, ...ExecutionIdentity.split(e)])
          .map((e) => {
            const plan = e.sets.find((s) => s.laidV2?.plan)?.laidV2?.plan;
            const find = (pool: Workout[]) =>
              lastEntry(
                plan
                  ? pool.filter(
                      (w) =>
                        w.routineId === draft?.workout.routineId &&
                        (w.programDate ?? w.date) < plan.scheduledDate &&
                        LaidV2Progression.regular(w),
                    )
                  : pool,
                e,
                workoutId,
                draft?.workout.date,
                { timeZone: settings.timeZone },
              );
            const last = DeloadEngine.isDeloadName(draft?.workout.name ?? "")
              ? find(history)
              : (find(DeloadEngine.regular(history)) ?? find(history));
            const sets = last?.sets.filter((s) => s.done) ?? [];
            return [
              ExecutionIdentity.key(e),
              {
                working: sets.filter((s) => !s.warmup),
                warmup: sets.filter((s) => s.warmup),
              },
            ];
          }),
      ),
    [history, exercises, workoutId, draft?.workout.date, draft?.workout.routineId, draft?.workout.name, settings.timeZone],
  );

  const prDetector = useMemo(() => new LivePrDetector(history, workoutId), [history, workoutId]);

  const detrainingPlan = useMemo(() => {
    if (!draft || draft.editing || !history.length) return null;
    const todayIso = draft.workout.date;
    const lastDate = history
      .filter(
        (item) =>
          item.id !== draft.workout.id &&
          item.date < todayIso &&
          item.exercises.some((e) => e.sets.some((s) => s.done && !s.warmup)),
      )
      .map((item) => item.date)
      .sort()
      .at(-1);
    if (!lastDate) return null;
    const gapDays = Math.round(
      (Date.parse(`${todayIso}T12:00:00Z`) - Date.parse(`${lastDate}T12:00:00Z`)) / 86_400_000,
    );
    const plan = ProgressionEngine.evaluateDetraining(gapDays);
    return plan.active ? plan : null;
  }, [draft, history]);

  const activeRoutine = useMemo(
    () => (draft?.workout.routineId && routines ? routines.find((r) => r.id === draft.workout.routineId) : undefined),
    [draft?.workout.routineId, routines],
  );
  const activeLaidCycle = useMemo(
    () => (activeRoutine && routines ? LaidDupPlan.cycleOf(routines, activeRoutine) : []),
    [activeRoutine, routines],
  );
  const activeLaidPeriodization = useMemo(
    () => (activeRoutine ? LaidDupPlan.periodizationOf(activeRoutine) : undefined),
    [activeRoutine],
  );

  const bioRev = useStorageRevision(["tyaga:biomechanics-profile-change", "tyaga:joint-pain-change"]);
  const biomechanicsProfile = useMemo(() => {
    void bioRev;
    return BiomechanicsProfileStore.read(undefined, accountId);
  }, [accountId, bioRev]);

  const activeLaidPlan = useMemo(() => {
    void bioRev;
    return activeRoutine && draft
      ? LaidDupPlan.planFor(activeRoutine, draft.workout.programDate ?? draft.workout.date, {
          workouts: history,
          cycle: activeLaidCycle,
          accountId,
          longLevers: biomechanicsProfile.longLevers,
        })
      : null;
  }, [activeRoutine, draft, history, activeLaidCycle, accountId, biomechanicsProfile.longLevers, bioRev]);

  const isPeriodicDeload = !!draft && (/Разгрузочная неделя/i.test(draft.workout.notes) || !!activeLaidPlan?.isDeload);
  const inDeload = !!draft && (DeloadEngine.isDeloadName(draft.workout.name) || isPeriodicDeload);

  const activeLaidGuide = useMemo(
    () =>
      activeLaidPlan
        ? LaidDupPlan.weekGuide(activeLaidPlan.position, {
            light: activeLaidPeriodization?.light,
            deload: inDeload,
            totalWeeks: LaidDupPlan.totalWeeks(activeLaidPeriodization),
            version: activeLaidPeriodization?.version,
          })
        : null,
    [activeLaidPlan, activeLaidPeriodization, inDeload],
  );

  const deloadBase = useMemo(() => {
    if (!inDeload) return new Map<string, { working: SetEntry[]; warmup: SetEntry[] }>();
    const regular = DeloadEngine.regular(history).filter((item) => LaidV2Progression.regular(item));
    return new Map(
      (exercises ?? [])
        .flatMap((e) => [e, ...ExecutionIdentity.split(e)])
        .map((e) => {
          const sets =
            lastEntry(regular, e, workoutId, draft?.workout.date, { timeZone: settings.timeZone })?.sets.filter(
              (x) => x.done,
            ) ?? [];
          return [
            ExecutionIdentity.key(e),
            { working: sets.filter((x) => !x.warmup), warmup: sets.filter((x) => x.warmup) },
          ] as const;
        }),
    );
  }, [inDeload, history, exercises, workoutId, draft?.workout.date, settings.timeZone]);

  const hasDraft = !!draft;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const updateRef = useRef(update);
  updateRef.current = update;
  const [toastPaused, setToastPaused] = useState(false);
  const removalCount = draft?.removals?.length ?? 0;
  const latestRemoval = draft?.removals?.at(-1);
  const removalKey = latestRemoval
    ? `${removalCount}:${latestRemoval.kind}:${latestRemoval.kind === "set" ? latestRemoval.set.id : latestRemoval.exercise.exerciseId}`
    : "";

  useEffect(() => {
    if (!removalCount || toastPaused) return;
    const id = setTimeout(() => {
      const current = draftRef.current;
      if (current?.removals?.length) {
        updateRef.current({ ...current, removals: [] });
      }
    }, 3000);
    return () => clearTimeout(id);
  }, [removalCount, removalKey, toastPaused]);

  useLayoutEffect(() => {
    const screen = screenRef.current;
    const bar = barRef.current;
    const pin = pinRef.current;
    const dock = dockRef.current;
    if (!screen || !bar || !pin || !dock) return;

    let cancelled = false;
    const measure = () => {
      const collapse = Math.max(0, Math.round(pin.getBoundingClientRect().top - bar.getBoundingClientRect().top));
      bar.style.setProperty("--bar-collapse", `${collapse}px`);
      screen.style.setProperty("--workout-header-space", `${pin.offsetHeight + 12}px`);
      screen.style.setProperty("--workout-dock-space", `${dock.offsetHeight + 12}px`);
    };
    measure();
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(() => {
      if (!cancelled) measure();
    });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (observer) {
      observer.observe(bar);
      observer.observe(pin);
      observer.observe(dock);
    }
    return () => {
      cancelled = true;
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [hasDraft]);

  if (!draft) {
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <Play size={30} />
        </div>
        <h2>Нет активной тренировки</h2>
        <button className="button primary" onClick={onPick}>
          <Plus size={18} />
          Начать тренировку
        </button>
      </div>
    );
  }

  const w = draft.workout;
  const isLaidV2 =
    activeLaidPeriodization?.version === "v2" || w.exercises.some((entry) => entry.sets.some((set) => !!set.laidV2?.plan));
  const manualClock = BackdatedWorkout.manualDuration(draft, settings.timeZone);
  const liveSession = !draft.editing && !manualClock;
  const liveV2 = isLaidV2 && !draft.editing && !draft.retro;
  const repeatRir = !isLaidV2 && draft.repeatRir === true;
  const end = draft.lastSetEnd;
  const previousSet = end && !liveV2 && liveSession && Date.now() - end.at <= 3600_000
    ? flow.positions.find(({ set }) => set.done && !set.warmup && set.id === end.setId) : undefined;
  const started = flow.positions.find(({ set }) => !set.done && set.laidV2?.startedAt)?.set;
  const nextV2RestSet = draft.restFocus
    ? flow.positions.find(({ set }) => set.id === draft.restFocus?.setId && !set.done)
    : undefined;
  const nextStartId = nextV2RestSet?.set.id ?? flow.current(null)?.set.id;
  const canStart = (entry: WorkoutExercise, set: SetEntry) => (liveSession || liveV2) && !set.done && !set.droppedBy &&
    (started ? started.id === set.id : liveV2 || (!set.warmup && set.id === nextStartId && !!previousSet &&
      LaidV2Log.context(previousSet.entry, previousSet.set) === LaidV2Log.context(entry, set)));

  const deloadNow: DeloadMode | undefined = DeloadEngine.isDeloadName(w.name)
    ? (deloadMode ?? "volume")
    : isPeriodicDeload
      ? "recovery"
      : undefined;
  const periodicFactor =
    isPeriodicDeload && !DeloadEngine.isDeloadName(w.name) ? (activeRoutine?.cycle?.weightFactor ?? 0.7) : null;
  const periodicDeloadRir =
    isPeriodicDeload && !DeloadEngine.isDeloadName(w.name) ? (activeRoutine?.cycle?.deloadRir ?? 4) : null;

  const setWorkout = (workout: Workout) => update({ ...draft, workout });
  const jointNow = Date.now();
  const jointLogs = liveSession ? JointPainStore.read(undefined, jointNow, accountId) : [];
  const excludedSwaps = new Set([...avoidedIds, ...w.exercises.map(entry => entry.exerciseId)]);
  const jointNotice = (entry: WorkoutExercise, index: number) => !jointLogs.length ? null : (
    <WorkoutJointGuard entry={entry} logs={jointLogs} now={jointNow} longLevers={biomechanicsProfile.longLevers}
      excluded={excludedSwaps}
      onReplace={readOnly || saving ? undefined : replacement => {
        if (!canEdit() || w.exercises[index] !== entry) return;
        setWorkout({ ...w, exercises: w.exercises.map((item, i) => i === index ? replacement : item) });
        if (gymMode) selectGymSet(replacement.sets[0].id);
      }} />
  );
  const patchExercise = (ei: number, patch: Partial<WorkoutExercise>) =>
    setWorkout({
      ...w,
      exercises: w.exercises.map((e, i) => (i === ei ? { ...e, ...patch } : e)),
    });

  const handleSaveAsTemplate = async () => {
    if (!onSaveAsTemplate || !w.exercises.length || savingTemplate) return;
    setSavingTemplate(true);
    try {
      await onSaveAsTemplate(w);
    } catch (e) {
      onToast?.(e instanceof Error ? e.message : "Не удалось сохранить программу");
    } finally {
      setSavingTemplate(false);
    }
  };

  const deloaded = (
    entry: WorkoutExercise,
    prev: SetEntry | undefined,
    index: number,
    warmup = false,
    set?: SetEntry,
  ): SetEntry | undefined => {
    if (!prev || !deloadNow) return prev;
    const base = deloadBase.get(ExecutionIdentity.key(entry, set));
    const source = PreviousSets.pick(warmup ? (base?.warmup ?? []) : (base?.working ?? []), index);
    if (!source) return prev;
    const loadMode = exerciseForEntry(entry)?.recording.loadMode;
    const weight =
      periodicFactor !== null
        ? DeloadEngine.isScalable(loadMode)
          ? Math.min(source.weight, Math.max(0, Math.round((source.weight * periodicFactor) / 2.5) * 2.5))
          : source.weight
        : DeloadEngine.scaleLoad(source.weight, loadMode, deloadNow);
    const rir = warmup
      ? source.rir
      : periodicDeloadRir !== null
        ? periodicDeloadRir
        : DELOAD_PRESETS[deloadNow].targetRir;
    return { ...source, weight, rir };
  };

  const laidWeightHint = (
    entry: WorkoutExercise,
    exDef: Exercise | undefined,
    before: { working: SetEntry[]; warmup: SetEntry[] } | undefined,
    isLaidTopLift: boolean,
  ): LaidWeightHint | null => {
    if (isLaidTopLift && activeLaidPlan && activeLaidPlan.prescriptionMode === "percent_1rm") {
      return {
        label: `План: ${LaidDupPlan.kg(activeLaidPlan.heavy.weightKg)} / ${LaidDupPlan.kg(activeLaidPlan.work.weightKg)} кг`,
        source: inDeload ? "deload" : "plan",
      };
    }
    const mode = exDef?.recording.loadMode;
    if (mode === "bodyweight" || exDef?.recording.type === "duration") return null;
    const prevFirst = before?.working?.[0];
    const workFirst = entry.sets.find((s) => !s.warmup);
    const prevLoad = prevFirst ? LaidV2Log.load(entry, prevFirst) : 0;
    const entryLoad = workFirst ? LaidV2Log.load(entry, workFirst) : 0;
    const isAssisted = mode === "assisted_bodyweight";
    const fmtLoad = (kg: number) => (isAssisted ? `помощь ${LaidDupPlan.kg(kg)} кг` : `${LaidDupPlan.kg(kg)} кг`);
    if (inDeload && isLaidV2 && (entryLoad > 0 || (prevFirst && prevLoad > 0))) {
      const v2DeloadKg =
        entryLoad > 0
          ? entryLoad
          : LaidV2Progression.comfortLoad(
              entry,
              prevFirst!,
              0.85,
              toProgressionInventory(GymInventoryStore.read(accountId)),
            );
      if (v2DeloadKg > 0) {
        return { label: `Разгрузка: ${fmtLoad(v2DeloadKg)}`, source: "deload" };
      }
    }
    if (prevFirst && prevLoad > 0) {
      return {
        label:
          inDeload && !isAssisted
            ? `Разгрузка: ${LaidDupPlan.kg(Math.round(prevLoad * 0.65 * 2) / 2)} кг`
            : inDeload
              ? `Разгрузка: ${fmtLoad(prevLoad)}`
              : `Прошлый: ${fmtLoad(prevLoad)}`,
        source: inDeload ? "deload" : "history",
      };
    }
    return { label: "Вес: подбери по RIR", source: "none" };
  };

  const readFallbackBodyweight = () =>
    BodyweightTracker.fromSyncedCache(accountId, settings.timeZone).getStats()?.currentKg;

  const applyDetrainingAdjustment = () => {
    if (!detrainingPlan || detrainingAppliedFor === w.id) return;
    const inv = toProgressionInventory(GymInventoryStore.read(accountId));
    const nextExercises = w.exercises.map((entry) => {
      const def = exerciseForEntry(entry);
      const loadMode = def?.recording.loadMode ?? "total_external";
      const timedEx = def?.recording.type === "duration";
      const scalable = !timedEx && DeloadEngine.isScalable(loadMode);
      const workingSetsList = entry.sets.filter((s) => !s.warmup);
      const sampleWeight = workingSetsList.find((s) => s.weight > 0)?.weight ?? 0;
      const adjusted = ProgressionEngine.applyDetrainingToPlan(
        sampleWeight,
        workingSetsList.length,
        detrainingPlan.gapDays,
        loadMode,
        inv,
      );
      let keptWorking = 0;
      const nextSets = entry.sets.flatMap((s) => {
        if (s.warmup) return [s];
        if (s.done) {
          keptWorking++;
          return [s];
        }
        if (keptWorking >= adjusted.setsCount) return [];
        keptWorking++;
        const nextW =
          scalable && s.weight > 0
            ? ProgressionEngine.applyDetrainingToPlan(
                s.weight,
                workingSetsList.length,
                detrainingPlan.gapDays,
                loadMode,
                inv,
              ).weightKg
            : s.weight;
        return [
          {
            ...s,
            weight: nextW,
            ...(!timedEx && detrainingPlan.rirFloor !== null && (s.rir === null || s.rir < detrainingPlan.rirFloor)
              ? { rir: detrainingPlan.rirFloor }
              : {}),
          },
        ];
      });
      return { ...entry, sets: nextSets };
    });
    setWorkout({ ...w, exercises: nextExercises });
    setDetrainingAppliedFor(w.id);
    onToast?.(
      `Применён мягкий вход после паузы ${detrainingPlan.gapDays} дн. (${Math.round(detrainingPlan.weightMultiplier * 100)} % веса, ${Math.round(detrainingPlan.volumeMultiplier * 100)} % объёма).`,
    );
  };

  const renderDdpGoalLine = (
    entry: WorkoutExercise,
    exercise: Exercise,
    before: { working: SetEntry[]; warmup: SetEntry[] } | undefined,
    isLaidTopLift: boolean,
  ): ReactNode => {
    const spec = exercise.recording;
    if (
      isLaidV2 ||
      inDeload ||
      isLaidTopLift ||
      spec.type === "duration" ||
      spec.loadMode === "bodyweight" ||
      !before?.working?.length ||
      entry.repMin === undefined ||
      entry.repMax === undefined
    ) {
      return null;
    }
    const inv = toProgressionInventory(GymInventoryStore.read(accountId));
    const recs = ProgressionEngine.recommendDdpSets({
      previousSets: before.working.map((s) => ({
        weight: s.weight,
        reps: s.reps,
        rir: s.rir,
      })),
      repMin: entry.repMin,
      repMax: entry.repMax,
      loadMode: spec.loadMode,
      inventory: inv,
    });
    const firstRec = recs[0];
    if (!firstRec || firstRec.recommendedWeight <= 0) return null;
    const prevFirstWeight = before.working[0]?.weight ?? 0;
    const delta = Math.round((firstRec.recommendedWeight - prevFirstWeight) * 100) / 100;
    return (
      <div className="ddp-goal-line">
        <span>
          Цель DDP: <strong>{fmt(firstRec.recommendedWeight)} кг × {firstRec.recommendedReps}</strong> (RIR 1–2)
        </span>
        {firstRec.action === "increase_weight" && delta > 0 ? (
          <span className="ddp-upgrade-badge">+{fmt(delta)} кг</span>
        ) : firstRec.action === "hold_improve_rir" ? (
          <span className="ddp-hold-badge">Удержать до RIR 1–2</span>
        ) : null}
      </div>
    );
  };

  const renderIntraAutoregBar = (
    entry: WorkoutExercise,
    ei: number,
    exercise: Exercise,
    before: { working: SetEntry[]; warmup: SetEntry[] } | undefined,
    isLaidTopLift: boolean,
  ): ReactNode => {
    const spec = exercise.recording;
    if (isLaidV2) {
      if (!liveV2 || inDeload) return null;
      const completed = entry.sets
        .filter((set) => LaidV2Log.working(entry, set) && !!set.laidV2?.plan)
        .sort((a, b) => (b.laidV2?.endedAt ?? 0) - (a.laidV2?.endedAt ?? 0))[0];
      const next = entry.sets.find(
        (set) => !set.warmup && !set.done && !set.droppedBy && !set.laidV2?.startedAt && !!set.laidV2?.plan,
      );
      if (!completed || !next) return null;
      const key = `${w.id}:v2:${completed.id}:${next.id}:${completed.reps}:${completed.rir}:${LaidV2Log.load(entry, completed)}:${LaidV2Log.restClass(completed)}`;
      if (dismissedAutoreg[key]) return null;
      const inv = toProgressionInventory(GymInventoryStore.read(accountId));
      const advice = LaidV2Progression.restAdvice(entry, completed, next, inv);
      if (!advice) return null;
      return (
        <div className="intra-autoreg-bar" role="status">
          <span>{advice.text}</span>
          <div className="intra-autoreg-actions">
            {advice.rest !== undefined ? (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  update(
                    WorkoutRestTimer.ensureMinimum(draft, advice.rest!, Date.now(), {
                      exerciseId: entry.exerciseId,
                      setId: next.id,
                    }),
                  );
                  setDismissedAutoreg((prev) => ({ ...prev, [key]: true }));
                }}
              >
                Отдых от {advice.rest} с
              </button>
            ) : advice.increase !== undefined ? (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  patchExercise(ei, {
                    sets: entry.sets.map((set) => {
                      if (set.warmup || set.done || set.droppedBy || set.laidV2?.startedAt || !set.laidV2?.plan) {
                        return set;
                      }
                      const nextReps = LaidV2Log.target(set)?.min ?? set.reps;
                      return LaidV2Log.mod(entry, set, { loadKg: advice.increase, reps: nextReps }, "adjusted");
                    }),
                  });
                  setDismissedAutoreg((prev) => ({ ...prev, [key]: true }));
                }}
              >
                Следующий: {fmt(advice.increase)} кг{spec.loadMode === "assisted_bodyweight" ? " помощи" : ""}
              </button>
            ) : advice.targetReps !== undefined ? (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  patchExercise(ei, {
                    sets: entry.sets.map((set) =>
                      set.warmup || set.done || set.droppedBy || set.laidV2?.startedAt || !set.laidV2?.plan
                        ? set
                        : LaidV2Log.mod(entry, set, { reps: advice.targetReps }, "adjusted"),
                    ),
                  });
                  setDismissedAutoreg((prev) => ({ ...prev, [key]: true }));
                }}
              >
                Цель: {advice.targetReps} повт.
              </button>
            ) : advice.decrease ? (
              (() => {
                const load = LaidV2Log.load(entry, next);
                const lower = LaidV2Progression.nextLoad(
                  entry,
                  load,
                  inv,
                  false,
                );
                if (lower === load) return null;
                return (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      patchExercise(ei, {
                        sets: entry.sets.map((set) =>
                          set.id === next.id ? LaidV2Log.mod(entry, set, { loadKg: lower }, "adjusted") : set,
                        ),
                      });
                      setDismissedAutoreg((prev) => ({ ...prev, [key]: true }));
                    }}
                  >
                    Следующий: {fmt(lower)} кг{spec.loadMode === "assisted_bodyweight" ? " помощи" : ""}
                  </button>
                );
              })()
            ) : null}
            {advice.rest !== undefined &&
              (() => {
                const target = LaidV2Log.target(next)!;
                const load = LaidV2Log.load(entry, next);
                const alternate =
                  target.min < target.reps
                    ? { reps: target.min }
                    : {
                        loadKg: LaidV2Progression.nextLoad(
                          entry,
                          load,
                          toProgressionInventory(GymInventoryStore.read(accountId)),
                          false,
                        ),
                      };
                if ("loadKg" in alternate && alternate.loadKg === load) return null;
                return (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      patchExercise(ei, {
                        sets: entry.sets.map((set) =>
                          set.id === next.id ? LaidV2Log.mod(entry, set, alternate, "adjusted") : set,
                        ),
                      });
                      setDismissedAutoreg((prev) => ({ ...prev, [key]: true }));
                    }}
                  >
                    {"reps" in alternate ? `Нет времени: цель ${alternate.reps} повт.` : "Нет времени: легче"}
                  </button>
                );
              })()}
            <button
              type="button"
              className="icon-button"
              aria-label="Скрыть подсказку"
              onClick={() => setDismissedAutoreg((prev) => ({ ...prev, [key]: true }))}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      );
    }

    if (spec.type === "duration" || spec.loadMode === "bodyweight") return null;
    if (isLaidTopLift && activeLaidPlan && activeLaidPlan.heavy.weightKg !== activeLaidPlan.work.weightKg) {
      return null;
    }

    // Проверка на холодную паузу >=15 мин перед тяжёлым подходом -> предложить 1 реактивационный сет (Блок 3.3)
    const workingSetsAll = entry.sets.filter((s) => !s.warmup && s.kind !== "reactivation");
    const doneWorkingSets = workingSetsAll.filter((s) => s.done && s.reps > 0);
    const remainingUndone = workingSetsAll.filter((s) => !s.done && !s.droppedBy);
    if (!doneWorkingSets.length || remainingUndone.length === 0) return null;

    if (!draft.editing && !manualClock) {
      const lastDoneAny = w.exercises
        .flatMap((ex) => ex.sets)
        .filter((s) => s.done && (s.timing?.completedAtMs ?? s.laidV2?.endedAt))
        .reduce((max, s) => Math.max(max, s.timing?.completedAtMs ?? s.laidV2?.endedAt ?? 0), 0);
      const nextWorking = remainingUndone[0];
      const hasRecentReactivation = entry.sets.some(
        (s) => s.kind === "reactivation" && !s.done,
      );
      if (lastDoneAny > 0 && !hasRecentReactivation) {
        const gapSec = Math.floor((Date.now() - lastDoneAny) / 1000);
        const reactKey = `${w.id}:react:${ei}:${nextWorking.id}`;
        if (!dismissedAutoreg[reactKey]) {
          const bestHist1Rm = prDetector.bestBefore(entry.exerciseId);
          const curEst1Rm =
            doneWorkingSets[0]?.weight > 0 && doneWorkingSets[0]?.reps > 0
              ? OneRepMaxFormulas.anchoredE1rm(
                  doneWorkingSets[0].weight,
                  doneWorkingSets[0].reps + (LaidV2Log.effectiveRir(doneWorkingSets[0]) ?? 2),
                )
              : null;
          const reactAdvice = SessionTelemetry.checkReactivation({
            gapSec,
            nextExercise: exercise,
            nextSet: nextWorking,
            estimated1RmKg: bestHist1Rm ?? curEst1Rm,
          });
          if (reactAdvice?.recommended) {
            return (
              <div className="intra-autoreg-bar status-cold_gap" role="status">
                <span>{reactAdvice.message}</span>
                <div className="intra-autoreg-actions">
                  <button
                    type="button"
                    className="button secondary intra-autoreg-apply"
                    onClick={() => {
                      const nextIdx = entry.sets.findIndex((s) => s.id === nextWorking.id);
                      const reactSet: SetEntry = {
                        ...makeSets(1, reactAdvice.suggestedWeightKg, reactAdvice.suggestedReps, 4)[0],
                        warmup: true,
                        kind: "reactivation",
                      };
                      const nextSets = [...entry.sets];
                      nextSets.splice(nextIdx < 0 ? 0 : nextIdx, 0, reactSet);
                      patchExercise(ei, { sets: nextSets });
                      setDismissedAutoreg((prev) => ({ ...prev, [reactKey]: true }));
                      onToast?.(
                        reactAdvice.suggestedWeightKg > 0
                          ? `Добавлена реактивация: ${reactAdvice.suggestedWeightKg} кг × ${reactAdvice.suggestedReps}`
                          : `Добавлена реактивация: ${reactAdvice.suggestedReps} повт. без отягощения`,
                      );
                    }}
                  >
                    Добавить реактивацию
                  </button>
                  <button
                    type="button"
                    className="icon-button intra-autoreg-dismiss"
                    aria-label="Скрыть подсказку"
                    onClick={() => setDismissedAutoreg((prev) => ({ ...prev, [reactKey]: true }))}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          }
        }
      }
    }

    // Оцениваем последний выполненный рабочий подход (1..N) с учётом фактического отдыха (Блок 1.3)
    const firstDone = doneWorkingSets[0];
    const latestDone = doneWorkingSets[doneWorkingSets.length - 1];
    const setNumber = doneWorkingSets.length;
    const prevDone = setNumber >= 2 ? doneWorkingSets[setNumber - 2] : null;
    const latestRir = LaidV2Log.effectiveRir(latestDone);
    const firstDoneRir = LaidV2Log.effectiveRir(firstDone);
    const prevRir = prevDone ? LaidV2Log.effectiveRir(prevDone) : null;
    const restClass = latestDone.timing?.restClass;
    const actualRestSec = latestDone.timing?.effectiveRestSec ?? null;
    const plannedRestSec =
      latestDone.timing?.plannedRestSec ??
      SessionTelemetry.plannedRestSeconds(exercise, latestDone, {
        fallbackSeconds: restSeconds,
        inDeload,
      });

    const autoregKey = `${w.id}:${ei}:${latestDone.id}:${latestDone.reps}:${latestRir ?? "n"}:${restClass ?? "u"}`;
    if (dismissedAutoreg[autoregKey]) return null;

    const targetReps =
      isLaidTopLift && activeLaidPlan
        ? activeLaidPlan.heavy.reps
        : (entry.repMin ?? entry.repMax ?? before?.working?.[0]?.reps ?? 0);
    if (targetReps <= 0) return null;

    const plannedWeight =
      spec.loadMode === "assisted_bodyweight"
        ? (remainingUndone[0].assistanceKg ?? latestDone.assistanceKg ?? 0)
        : remainingUndone[0].weight || latestDone.weight;
    const inv = toProgressionInventory(GymInventoryStore.read(accountId));
    const fallbackBw = readFallbackBodyweight();
    const targetRirFromPlan = LaidV2Log.target(latestDone)?.rir;

    // Проверяем боль в суставе для блокировки автоподъёма веса (P0 JointGuard)
    const nowMs = Date.now();
    const painLogs = JointPainStore.read(undefined, nowMs, accountId);
    const hasJointPain =
      painLogs.length > 0 &&
      new JointGuardEngine().evaluateExerciseSafety(
        entry.exerciseId,
        painLogs,
        biomechanicsProfile.longLevers,
        nowMs,
      ).action !== "allow";

    // Подсчёт последовательных спадов при нормальном отдыхе (для гистерезиса на k >= 2)
    let consecutiveFatigueDrops = 0;
    if (setNumber >= 3 && prevDone) {
      const prevRestClass = prevDone.timing?.restClass;
      if (prevRestClass !== "short" && prevRestClass !== "cold_gap") {
        const prevRirVal = LaidV2Log.effectiveRir(prevDone) ?? (targetRirFromPlan ?? 2);
        const bwEst = entry.bodyMassKg ?? fallbackBw ?? 75;
        const prevExpected = OneRepMaxFormulas.anchoredE1rm(
          spec.loadMode === "assisted_bodyweight"
            ? Math.max(5, bwEst - (firstDone.assistanceKg ?? plannedWeight))
            : Math.max(1, firstDone.weight || plannedWeight),
          Math.max(1, firstDone.reps + (firstDoneRir ?? targetRirFromPlan ?? 2)),
        );
        const prevActual = OneRepMaxFormulas.anchoredE1rm(
          spec.loadMode === "assisted_bodyweight"
            ? Math.max(5, bwEst - (prevDone.assistanceKg ?? plannedWeight))
            : Math.max(1, prevDone.weight || plannedWeight),
          Math.max(1, prevDone.reps + prevRirVal),
        );
        const prevDeltaPct = prevExpected > 0 ? ((prevActual - prevExpected) / prevExpected) * 100 : 0;
        if (prevDeltaPct < -2.8) {
          consecutiveFatigueDrops = 1;
        }
      }
    }

    const tier = SessionTelemetry.classifyTier(exercise);
    const adj = IntraSessionAutoregulator.evaluateV3({
      exerciseId: entry.exerciseId,
      isCompoundAxial: DeloadEngine.axialLoadMultiplier(exercise) >= 1.0,
      tier,
      loadMode: spec.loadMode,
      bodyMassKg: entry.bodyMassKg ?? fallbackBw,
      plannedWeight,
      targetReps,
      targetRIR: targetRirFromPlan !== undefined ? targetRirFromPlan : 2,
      actualReps: latestDone.reps,
      actualRIR: latestRir,
      remainingSetsCount: remainingUndone.length,
      inventory: inv,
      setNumber,
      baseWeight:
        spec.loadMode === "assisted_bodyweight"
          ? (firstDone.assistanceKg ?? plannedWeight)
          : (firstDone.weight || plannedWeight),
      baseReps: setNumber === 1 ? targetReps : firstDone.reps,
      baseRIR: setNumber === 1 ? (targetRirFromPlan ?? 2) : firstDoneRir,
      prevRIR: prevRir,
      actualRestSec,
      plannedRestSec,
      restClass,
      consecutiveFatigueDrops,
      hasJointPain,
      isCircuit: Boolean(entry.supersetId) && w.exercises.filter((x) => x.supersetId === entry.supersetId).length >= 3,
    });
    if (!adj.shouldNotify || (inDeload && adj.status === "high_performance")) {
      return null;
    }

    const nextUndone = remainingUndone[0];
    const isRestOnlyAdvice = adj.status === "short_rest" || (adj.extraRestSec !== undefined && adj.loadDropPct === 0);
    const isInfoOnly = adj.status === "super_long_guard" || adj.status === "cold_gap";

    return (
      <div className={`intra-autoreg-bar status-${adj.status}`} role="status">
        <span>{adj.messageShort}</span>
        <div className="intra-autoreg-actions">
          {isRestOnlyAdvice && adj.recommendedRestSec ? (
            <>
              <button
                type="button"
                className="button secondary intra-autoreg-apply"
                onClick={() => {
                  update(
                    WorkoutRestTimer.ensureMinimum(draft, adj.recommendedRestSec!, Date.now(), {
                      exerciseId: entry.exerciseId,
                      setId: nextUndone.id,
                    }),
                  );
                  setDismissedAutoreg((prev) => ({ ...prev, [autoregKey]: true }));
                  onToast?.(`Пауза увеличена до ${SmartRestPlanner.formatShort(adj.recommendedRestSec!)}`);
                }}
              >
                Отдых {SmartRestPlanner.formatShort(adj.recommendedRestSec)}
              </button>
              {adj.rushAlternative ? (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    const alt = adj.rushAlternative!;
                    const nextSets = entry.sets.map((s) => {
                      if (s.warmup || s.done || s.droppedBy || s.kind === "reactivation") return s;
                      const updated =
                        alt.adjustedWeight !== undefined ? LaidV2Log.withLoad(entry, s, alt.adjustedWeight) : s;
                      return {
                        ...updated,
                        ...(alt.repCap !== undefined && s.reps > alt.repCap ? { reps: alt.repCap } : {}),
                      };
                    });
                    patchExercise(ei, { sets: nextSets });
                    setDismissedAutoreg((prev) => ({ ...prev, [autoregKey]: true }));
                  }}
                >
                  {adj.rushAlternative.label}
                </button>
              ) : null}
            </>
          ) : !isInfoOnly ? (
            <button
              type="button"
              className="button secondary intra-autoreg-apply"
              onClick={() => {
                let nextSets = entry.sets.map((s) => {
                  if (s.warmup || s.done || s.droppedBy || s.kind === "reactivation") return s;
                  if (s.laidV2?.plan) {
                    return LaidV2Log.mod(
                      entry,
                      s,
                      {
                        loadKg: adj.adjustedWeight,
                        ...(adj.repCap !== null && s.reps > adj.repCap ? { reps: adj.repCap } : {}),
                      },
                      "adjusted",
                    );
                  }
                  const updated = LaidV2Log.withLoad(entry, s, adj.adjustedWeight);
                  return {
                    ...updated,
                    ...(adj.repCap !== null && s.reps > adj.repCap ? { reps: adj.repCap } : {}),
                  };
                });
                if (adj.dropLastSet) {
                  for (let idx = nextSets.length - 1; idx >= 0; idx--) {
                    if (
                      !nextSets[idx].warmup &&
                      nextSets[idx].kind !== "reactivation" &&
                      !nextSets[idx].done &&
                      !nextSets[idx].laidV2?.startedAt &&
                      !nextSets[idx].droppedBy
                    ) {
                      nextSets = nextSets.map((s, j) =>
                        j === idx ? { ...s, done: false, droppedBy: "stop_set" as const } : s,
                      );
                      break;
                    }
                  }
                }
                patchExercise(ei, { sets: nextSets });
                setDismissedAutoreg((prev) => ({ ...prev, [autoregKey]: true }));
                onToast?.(
                  `${spec.loadMode === "assisted_bodyweight" ? `Применено: помощь ${adj.adjustedWeight} кг` : `Применено: ${adj.adjustedWeight} кг`}${adj.dropLastSet ? " · −1 подход" : ""}.`,
                );
              }}
            >
              Применить
            </button>
          ) : null}
          <button
            type="button"
            className="icon-button intra-autoreg-dismiss"
            aria-label="Скрыть подсказку"
            onClick={() => setDismissedAutoreg((prev) => ({ ...prev, [autoregKey]: true }))}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  const applyReadinessAdjustment = (level: "worse" | "hard") => {
    if (appliedReadiness) return;
    const hasUndoneWorking = w.exercises.some((entry) =>
      entry.sets.some((s) => !s.warmup && !s.done && !s.droppedBy),
    );
    if (!hasUndoneWorking) {
      onToast?.("Нет невыполненных рабочих подходов для корректировки.");
      return;
    }
    const inv = toProgressionInventory(GymInventoryStore.read(accountId));
    const targetRir = level === "worse" ? 2 : 3;
    let adjustedSets = 0;
    let trimmedSets = 0;
    const nextExercises = w.exercises.map((entry) => {
      const def = exerciseForEntry(entry);
      const loadMode = def?.recording.loadMode ?? "total_external";
      const timedEx = def?.recording.type === "duration";
      const scalable = !timedEx && DeloadEngine.isScalable(loadMode);
      const isCompoundAxial = DeloadEngine.axialLoadMultiplier(def) >= 1.0;
      const workingCount = entry.sets.filter((s) => !s.warmup && !s.droppedBy).length;
      const fallbackBw = readFallbackBodyweight();
      const entryBw = entry.bodyMassKg ?? fallbackBw;

      let sets = entry.sets.map((s) => {
        if (s.done || s.warmup || s.droppedBy || s.laidV2?.startedAt) return s;
        const adj = IntraSessionAutoregulator.preSessionAdjustment({
          status: level,
          isCompoundAxial,
          plannedWeight: isLaidV2 ? LaidV2Log.load(entry, s) : s.weight,
          plannedSetsCount: workingCount,
          loadMode,
          bodyMassKg: entryBw,
          inventory: inv,
        });
        if (s.laidV2?.plan) {
          const old = LaidV2Log.load(entry, s);
          const loadKg = (scalable && old > 0) || loadMode === "assisted_bodyweight" ? adj.adjustedWeight : old;
          if (loadKg !== old) adjustedSets++;
          return LaidV2Log.mod(
            entry,
            s,
            { loadKg, rir: Math.max(targetRir, LaidV2Log.target(s)?.rir ?? 0) },
            "readiness",
          );
        }
        const nextWeight = scalable && s.weight > 0 ? adj.adjustedWeight : s.weight;
        if (nextWeight !== s.weight) adjustedSets++;
        return {
          ...s,
          weight: Math.round(nextWeight * 100) / 100,
          ...(!timedEx && (s.rir === null || s.rir < targetRir) ? { rir: targetRir } : {}),
        };
      });
      if (level === "hard") {
        const plan = IntraSessionAutoregulator.preSessionAdjustment({
          status: "hard",
          isCompoundAxial,
          plannedWeight: 0,
          plannedSetsCount: workingCount,
          loadMode,
          inventory: inv,
        });
        const toRemove = Math.max(0, workingCount - plan.targetSetsCount);
        for (let k = 0; k < toRemove; k++) {
          let lastUndoneIdx = -1;
          for (let i = sets.length - 1; i >= 0; i--) {
            if (!sets[i].warmup && !sets[i].done && !sets[i].droppedBy && !sets[i].laidV2?.startedAt) {
              lastUndoneIdx = i;
              break;
            }
          }
          if (lastUndoneIdx !== -1) {
            sets = sets.filter((_, i) => i !== lastUndoneIdx);
            trimmedSets++;
          }
        }
      }
      return { ...entry, sets };
    });
    setWorkout({ ...w, exercises: nextExercises });
    setReadinessApplied({ workoutId: w.id, level });
    onToast?.(
      level === "worse"
        ? `Смягчили оставшиеся подходы (база −5 %, подсобка −2,5 %, RIR ${targetRir}${adjustedSets ? `, подходов: ${adjustedSets}` : ""}).`
        : `Включён щадящий режим (база −10 %, подсобка −5 %, RIR ${targetRir}${trimmedSets ? `, убрано подходов: ${trimmedSets}` : ""}).`,
    );
  };

  const beginV2Set = (ei: number, si: number) => {
    const entry = w.exercises[ei], set = entry.sets[si];
    if (readOnly || saving || !canEdit() || !canStart(entry, set) || started) return;
    const now = Date.now();
    const laidV2 = liveV2 ? LaidV2Log.begin(w, entry, set, now) : end && LaidV2Log.beginAfter(end.at, now);
    if (!laidV2) return;
    update({ ...WorkoutRestTimer.stop(draft), resumeSet: { exerciseId: entry.exerciseId, setId: set.id },
      workout: { ...w, exercises: w.exercises.map((e, i) => i !== ei ? e :
        { ...e, sets: e.sets.map((row, j) => j === si ? { ...row, laidV2 } : row) }) } });
  };

  const changeSet = (ei: number, si: number, patch: Partial<SetEntry>, propagate = false, rirCopied = false) => {
    const targetEx = w.exercises[ei], targetSet = targetEx.sets[si];
    if (patch.done !== undefined && (readOnly || saving || patch.done === targetSet.done)) return false;
    const now = Date.now();
    if (rirCopied && !repeatRir && "rir" in patch) {
      const { rir: _copiedRir, ...rest } = patch;
      patch = rest;
    }
    if ((isLaidV2 && ("rir" in patch || "done" in patch)) || (targetSet.laidV2 && patch.done !== undefined)) {
      const details = { ...targetSet.laidV2 };
      if (isLaidV2 && "rir" in patch) {
        if (patch.rir != null && !rirCopied) details.rirSource = "explicit";
        else delete details.rirSource;
      }
      if (isLaidV2 && patch.done === true && details.rirSource !== "explicit") patch = { ...patch, rir: null };
      if (patch.done === true && (liveSession || liveV2)) {
        if (liveV2) {
          const painLogs = JointPainStore.read(undefined, now, accountId);
          if (readiness === "worse" || readiness === "hard" || painLogs.length && new JointGuardEngine()
            .evaluateExerciseSafety(targetEx.exerciseId, painLogs, biomechanicsProfile.longLevers, now).action !== "allow") details.suppressed = true;
        }
        details.endedAt = now;
        if (details.startedAt !== undefined && (now < details.startedAt || now - details.startedAt > 10 * 60_000)) {
          delete details.startedAt;
          if (details.rest?.source === "measured") delete details.rest;
        }
      } else if (patch.done === false) {
        delete details.startedAt; delete details.endedAt; delete details.rest;
        const painLogs = liveV2 ? JointPainStore.read(undefined, now, accountId) : [];
        if (!liveV2 || (readiness !== "worse" && readiness !== "hard" && (!painLogs.length || new JointGuardEngine()
          .evaluateExerciseSafety(targetEx.exerciseId, painLogs, biomechanicsProfile.longLevers, now).action === "allow"))) delete details.suppressed;
      }
      patch = { ...patch, laidV2: isLaidV2 || details.startedAt !== undefined ? details : undefined };
    }
    const transition = patch.done ? flow.after(targetSet.id) : undefined;
    const next = transition?.position;
    const entry = { ...targetEx, sets: WorkoutInput.edit(targetEx.sets, si, patch, propagate, repeatRir, followersRef.current) };
    const rest = patch.done && !draft.editing ? WorkoutSetRest.forSet(entry, si, transition?.shortTransition === true, {
      fallbackSeconds: restSeconds, inDeload, plan: activeLaidPlan, periodization: activeLaidPeriodization,
      loads: restLoads, exercises: w.exercises, v2: isLaidV2, nextEntry: next?.entry,
    }, next?.set) : null;
    // Универсальная запись персистентной временной метки на каждом выполненном подходе (Блок 1.2 + Блок 3.1)
    if (liveSession) {
      if (patch.done === true) {
        const existingTiming = targetSet.timing;
        entry.sets[si] = {
          ...entry.sets[si],
          timing: {
            startedAtMs: existingTiming?.startedAtMs ?? patch.laidV2?.startedAt ?? null,
            completedAtMs: now,
            estimatedWorkSec: existingTiming?.estimatedWorkSec ?? 30,
            plannedRestSec: rest?.seconds ?? restSeconds,
            localRestSec: null,
            systemicRestSec: null,
            effectiveRestSec: null,
            overtimeSec: 0,
            restRatio: null,
            restClass: "unknown",
            reliability: "passive_reliable",
            restConfidence: 1.0,
            idleGapTrimmedSec: 0,
            userOverrodeIdleAsRest: draft.idleOverrides?.[targetSet.id] ?? false,
          },
        };
      } else if (patch.done === false && targetSet.timing) {
        entry.sets[si] = { ...entry.sets[si], timing: undefined };
      }
    }

    const rawUpdatedExercises = w.exercises.map((e, i) => i === ei ? entry : e);
    let notice: IdleGapToastNotice | undefined;
    let finalExercises = rawUpdatedExercises;
    let computedSummary = w.sessionTiming;
    const affectsTelemetry =
      "done" in patch ||
      (targetSet.done &&
        ("reps" in patch ||
          "rir" in patch ||
          "weight" in patch ||
          "assistanceKg" in patch ||
          "durationSeconds" in patch ||
          "kind" in patch));
    if (liveSession && affectsTelemetry) {
      const telemetry = SessionTelemetry.computeSessionTiming(
        { ...w, exercises: rawUpdatedExercises },
        {
          sessionStartedAtMs: draft.startedAt,
          sessionFinishedAtMs: now,
          fallbackRestSec: restSeconds,
          inDeload,
          bodyweightTrendKg: readFallbackBodyweight(),
          manualPauses: draft.manualPauses,
          idleOverrides: draft.idleOverrides,
        },
      );
      finalExercises = telemetry.exercises;
      computedSummary = telemetry.summary ?? undefined;

      // Если на только что отмеченном подходе автоматически отсекся простой (> T_idle),
      // показываем тихий обратимый тост (без блокирующего окна).
      if (patch.done === true) {
        const updatedSet = finalExercises[ei]?.sets[si];
        const seg = telemetry.summary?.idleSegments.find(
          (s) => s.beforeSetId === targetSet.id && !s.overriddenByUser && s.classifiedIdleSec >= 60,
        );
        if (updatedSet?.timing && seg) {
          notice = {
            setId: targetSet.id,
            totalGapMin: Math.max(1, Math.round(seg.totalGapSec / 60)),
            idleMin: Math.max(1, Math.round(seg.classifiedIdleSec / 60)),
          };
        }
      }
    }

    const nextDraft = rest ? WorkoutRestTimer.start(draft, rest.seconds, now,
      next ? { exerciseId: next.entry.exerciseId, setId: next.set.id } : undefined, targetSet.id, rest)
      : patch.done === false && draft.restSourceSetId === targetSet.id ? WorkoutRestTimer.stop(draft) : draft;
    const resume = !draft.editing && !draft.manualDuration && draft.restored && draft.clock.runningSince === null;
    const edited: Draft = { ...nextDraft,
      lastSetEnd: patch.done === true ? liveSession && !liveV2 && !targetSet.warmup ? { setId: targetSet.id, at: now } : undefined
        : patch.done === false && targetSet.id === end?.setId ? undefined : end,
      resumeSet: patch.done ? nextDraft.restFocus : { exerciseId: targetEx.exerciseId, setId: targetSet.id },
      manualSetEdits: ManualSetEdits.record(draft.manualSetEdits, targetEx.exerciseId, targetSet, patch),
      ...(resume ? { restored: false, clock: { ...draft.clock, runningSince: now } } : {}),
      workout: { ...w, exercises: finalExercises, sessionTiming: computedSummary },
    };
    if (patch.done === undefined) update(edited);
    else {
      const result = commitSet(draft, edited);
      if (result !== "saved") { if (result === "failed") setFailedMark(targetSet.id); return false; }
      setFailedMark(undefined);
      if (notice) setIdleToast(notice);
      if (patch.done) audioHaptics.playSetDone();
    }
    return next;
  };

  const addSet = (ei: number, warmup: boolean) => {
    const entry = w.exercises[ei];
    if (entry.sets.length >= 30) return;
    const spec = exerciseForEntry(entry)!.recording;
    const last = entry.sets.filter((set) => set.warmup === warmup).at(-1);
    const timed = spec.type === "duration";
    const next: SetEntry = {
      ...makeSets(1, last?.weight ?? 0, timed ? 1 : (last?.reps ?? 0), last?.rir ?? null)[0],
      warmup,
      ...(warmup ? { kind: "warmup" } : {}),
      ...(timed ? { rir: null, durationSeconds: last?.durationSeconds } : {}),
      ...(spec.loadMode === "assisted_bodyweight" && last?.assistanceKg !== undefined
        ? { assistanceKg: last.assistanceKg }
        : {}),
    };
    const sets = [...entry.sets];
    const firstWorking = warmup ? sets.findIndex((set) => !set.warmup) : -1;
    sets.splice(firstWorking < 0 ? sets.length : firstWorking, 0, next);
    patchExercise(ei, { sets });
    if (gymMode) selectGymSet(next.id);
  };

  const removeGymSet = ({ exerciseIndex, setIndex }: WorkoutSetPosition) => {
    const next = WorkoutUndo.set(draft, exerciseIndex, setIndex);
    if (next === draft) return;
    const sets = next.workout.exercises[exerciseIndex].sets;
    update(next);
    selectGymSet(sets[Math.min(setIndex, sets.length - 1)].id);
  };

  const removeGymExercise = (exerciseIndex: number) => {
    const next = WorkoutUndo.exercise(draft, exerciseIndex);
    if (next === draft) return;
    const remaining = next.workout.exercises;
    const nextEntry = remaining[Math.min(exerciseIndex, remaining.length - 1)];
    update(next);
    selectGymSet(nextEntry?.sets[0]?.id ?? null);
  };

  const bumpWeight = (ei: number, si: number, delta: number) => {
    const s = w.exercises[ei].sets[si];
    const spec = exerciseForEntry(w.exercises[ei])!.recording;
    const assisted = spec.loadMode === "assisted_bodyweight";
    const current = assisted ? s.assistanceKg ?? 0 : s.weight;
    const next = WorkoutInput.shiftLoad(current, delta);
    if (next !== current) audioHaptics.vibrateLight();
    changeSet(ei, si, assisted ? { assistanceKg: next } : { weight: next }, true);
  };

  const bumpReps = (ei: number, si: number, delta: number) => {
    const s = w.exercises[ei].sets[si];
    const spec = exerciseForEntry(w.exercises[ei])!.recording;
    if (spec.type === "duration") {
      const cur = s.durationSeconds ?? 0;
      const next = Math.max(0, Math.min(86400, cur + delta));
      changeSet(ei, si, { durationSeconds: next === 0 ? undefined : next, reps: 1 }, true);
    } else {
      const next = Math.max(0, Math.min(200, s.reps + delta));
      changeSet(ei, si, { reps: next }, true);
    }
  };

  const moveExercise = (ei: number, dir: -1 | 1) => {
    const target = ei + dir;
    if (target < 0 || target >= w.exercises.length) return;
    const nextExercises = [...w.exercises];
    [nextExercises[ei], nextExercises[target]] = [nextExercises[target], nextExercises[ei]];
    setWorkout({ ...w, exercises: nextExercises });
  };

  const zone = w.timeZone ?? settings.timeZone;
  const retroLabel = draft.editing ? null : BackdatedWorkout.label(draft, settings.timeZone);
  const deloadLine = !draft.editing && !inDeload ? DeloadHint.line(deloadPlan, localDate(new Date(), zone)) : null;

  const applyDeload = () => {
    if (!deloadPlan) return;
    const regular = DeloadEngine.regular(history);
    const result = DeloadHint.apply(
      w,
      deloadPlan.mode,
      (entry) =>
        lastEntry(regular, entry, workoutId, w.date, { timeZone: settings.timeZone })?.sets.filter(
          (s) => s.done && !s.warmup,
        ),
    );
    if (result.changed) {
      setWorkout(
        !isLaidV2
          ? result.workout
          : {
              ...result.workout,
              exercises: result.workout.exercises.map((entry, ei) => ({
                ...entry,
                sets: entry.sets.map((set, i) => {
                  const old = w.exercises[ei].sets[i];
                  return old.laidV2?.plan
                    ? LaidV2Log.mod(entry, old, { loadKg: LaidV2Log.load(entry, set), rir: 4, restSeconds: 120 }, "deload")
                    : set;
                }),
              })),
            },
      );
    }
    const skipped = result.skipped ? ` Тренажёры и вес тела пропущены: ${result.skipped} упр.` : "";
    onToast?.(
      result.changed
        ? `Подставлено ${DeloadHint.percent(deloadPlan.mode)} % от последней обычной тренировки: ${result.exercises} упр.${skipped}`
        : `Подставлять нечего: веса уже разгрузочные или нет прошлой обычной тренировки с этими упражнениями.${skipped}`,
    );
  };

  const toggleSessionClock = () => {
    const now = Date.now();
    const existingPauses = draft.manualPauses ?? [];
    if (draft.clock.runningSince === null) {
      // Закрываем открытый ручной интервал паузы
      const nextPauses = existingPauses.map((p, idx) =>
        idx === existingPauses.length - 1 && p.endedAtMs === null ? { ...p, endedAtMs: now } : p,
      );
      update({
        ...draft,
        manualDuration: false,
        restored: false,
        ...(nextPauses.length ? { manualPauses: nextPauses } : {}),
        clock: {
          elapsedMs: draft.manualDuration ? w.duration * 60000 : draft.clock.elapsedMs,
          runningSince: now,
        },
      });
    } else {
      const paused = checkpointDraft(draft, now, true);
      update({
        ...paused,
        manualPauses: [...existingPauses, { startedAtMs: now, endedAtMs: null }].slice(-60),
      });
    }
  };

  const dateField = (panel = false) => (
    <label>
      Дата
      <input
        type="date"
        disabled={saving}
        aria-label={panel ? "Дата записи" : undefined}
        max={localDate(new Date(), zone)}
        value={w.date}
        onChange={(e) => {
          if (e.target.value > localDate(new Date(), zone)) return;
          setWorkout({ ...w, date: e.target.value });
        }}
      />
    </label>
  );

  const estimatedMinutes = SessionTelemetry.estimateWorkoutDuration(w.exercises, timingProfile, {
    fallbackRestSec: restSeconds,
    inDeload,
  }).expectedMin;

  const toggleIdleSegmentOverride = (setId: string, overrideAsRest: boolean) => {
    const nextOverrides = { ...(draft.idleOverrides ?? {}), [setId]: overrideAsRest };
    const telemetry = SessionTelemetry.computeSessionTiming(w, {
      sessionStartedAtMs: draft.startedAt,
      sessionFinishedAtMs: Date.now(),
      fallbackRestSec: restSeconds,
      inDeload,
      bodyweightTrendKg: readFallbackBodyweight(),
      manualPauses: draft.manualPauses,
      idleOverrides: nextOverrides,
    });
    update({
      ...draft,
      idleOverrides: nextOverrides,
      workout: {
        ...w,
        exercises: telemetry.exercises,
        ...(telemetry.summary ? { sessionTiming: telemetry.summary } : {}),
      },
    });
    onToast?.(overrideAsRest ? "Пауза засчитана как отдых" : "Пауза перенесена в простои");
  };

  const durationField = (panel = false) =>
    panel && !draft.editing ? (
      <>
        <label>
          Длительность, мин
          <input
            aria-label="Длительность записи, минуты"
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            disabled={saving}
            value={draft.manualDuration ? w.duration : ""}
            placeholder={`Авто · ~${estimatedMinutes}`}
            onChange={(e) => {
              const { value, valueAsNumber } = e.currentTarget;
              if (value && (!Number.isInteger(valueAsNumber) || valueAsNumber < 1 || valueAsNumber > 1440)) return;
              update({ ...draft, manualDuration: !!value, workout: { ...w, duration: value ? valueAsNumber : 0 } });
            }}
          />
        </label>
        {w.sessionTiming && w.sessionTiming.idleSegments.length > 0 ? (
          <div className="workout-idle-segments-panel" role="group" aria-label="Паузы и простои">
            <span className="workout-idle-segments-title">Обнаруженные паузы</span>
            {w.sessionTiming.idleSegments.map((seg) => {
              const targetId = seg.beforeSetId ?? seg.afterSetId;
              const gapMin = Math.max(1, Math.round(seg.totalGapSec / 60));
              const idleMin = Math.max(1, Math.round(seg.classifiedIdleSec / 60));
              return (
                <div key={`${seg.afterSetId}:${targetId}`} className="workout-idle-segment-row">
                  <span>
                    {gapMin} мин пауза ·{" "}
                    {seg.overriddenByUser ? "засчитана как отдых" : `${idleMin} мин в простоях`}
                  </span>
                  {seg.beforeSetId ? (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => toggleIdleSegmentOverride(seg.beforeSetId!, !seg.overriddenByUser)}
                    >
                      {seg.overriddenByUser ? "Убрать в простой" : "Засчитать как отдых"}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </>
    ) : (
      <WorkoutAutoDuration
        draft={draft}
        manualClock={manualClock}
        retro={panel || BackdatedWorkout.isBackdated(draft, settings.timeZone)}
        estimatedMinutes={estimatedMinutes}
      />
    );

  const summary = volumeSummary([w]);
  const { workingDone: doneWorking, workingTotal: totalWorking } = flow;

  const fieldProps = (ei: number, si: number) => ({
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
      lastGymMark.current = null;
      selectOnFocus.onFocus(e);
      followersRef.current = SetPropagation.followers(w.exercises[ei].sets, si);
      if (!gymMode) setActiveSetKey(w.exercises[ei].sets[si].id);
    },
    onMouseUp: selectOnFocus.onMouseUp,
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      selectOnFocus.onBlur(e);
      followersRef.current = null;
    },
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
  });

  const renderSet = (
    entry: WorkoutExercise,
    ei: number,
    si: number,
    gym = false,
    kindIndex = 0,
    quickControls?: ReactNode,
  ) => (
    <WorkoutSetRow
      key={gym ? "gym-active-set" : entry.sets[si].id}
      entry={entry}
      exerciseIndex={ei}
      setIndex={si}
      kindIndex={kindIndex}
      gym={gym}
      workout={w}
      history={history}
      accountId={accountId}
      flow={flow}
      previous={previous}
      prDetector={prDetector}
      activeSetKey={activeSetKey}
      gymSetId={gymSetId}
      needs={needs}
      hintPrefix={hintPrefix}
      reducedMotion={reducedMotion}
      liveV2={liveV2}
      showMeasuredStart={!liveV2 && canStart(entry, entry.sets[si])}
      goal={gym ? <LiveSeriesGoal rows={liveGoals} sets={[entry.sets[si]]} /> : undefined}
      failedMark={failedMark === entry.sets[si].id}
      repeatRir={repeatRir}
      nextV2RestSet={nextV2RestSet}
      inDeload={inDeload}
      deloadNow={deloadNow}
      periodicDeloadRir={periodicDeloadRir}
      activeLaidPlan={activeLaidPlan}
      activeLaidPeriodization={activeLaidPeriodization}
      lastGymMark={lastGymMark}
      deloaded={deloaded}
      fieldProps={fieldProps}
      onActivateSet={setActiveSetKey}
      onNeeds={setNeeds}
      onSelectGymSet={selectGymSet}
      onChangeSet={changeSet}
      onBeginV2Set={beginV2Set}
      onBumpWeight={bumpWeight}
      onBumpReps={bumpReps}
      quickControls={quickControls}
    />
  );

  const moveBlock = (from: number, to: number) => {
    if (readOnly || saving || !canEdit()) return;
    const result = moveExerciseBlock(w.exercises, from, to);
    if (!result) return;
    const selected = gymMode ? flow.current(gymSetId) : undefined;
    if (selected) selectGymSet(selected.set.id);
    update({ ...draft, workout: { ...w, exercises: result.exercises } });
    setLastMove(result.undo);
    setAnnouncement(`${entryName(result.exercises[result.undo.index])}: место ${result.undo.index + 1} из ${result.exercises.length}`);
    requestAnimationFrame(() => {
      const grip = document.querySelectorAll<HTMLButtonElement>(".workout-screen .workout-grip")[result.undo.index];
      grip?.focus({ preventScroll: true });
      grip?.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
  };
  const orderKey = exerciseOrderKey(w.exercises);
  const renderOrder = (index: number) => <ExerciseGrip key={orderKey} entries={w.exercises} index={index} onMove={moveBlock}
    onUndo={lastMove?.order === orderKey && lastMove.index === index ? () => {
      if (!canEdit()) return;
      const restored = undoExerciseMove(w.exercises, lastMove);
      if (restored) update({ ...draft, workout: { ...w, exercises: restored } });
      setLastMove(null);
    } : undefined} />;
  const finish = () => {
    if (uncheckedEdits.length) setReviewWorkoutId(w.id);
    else onSave();
  };

  const requestDiscard = () => {
    if (WorkoutDiscard.needsConfirmation(draft)) setShowCancelConfirm(true);
    else onDiscard();
  };

  const modeSwitch = (
    <button
      ref={gymToggleRef}
      type="button"
      className={`button secondary gym-mode-toggle${gymMode ? " is-active" : ""}`}
      onClick={() => {
        focusGymToggle.current = true;
        setActiveSetKey(null);
        setPreferGym(!gymMode);
        try {
          localStorage.setItem(GYM_MODE_KEY, gymMode ? "list" : "gym");
        } catch {
          /* Keep the in-session choice if storage is unavailable. */
        }
      }}
    >
      {gymMode ? <LayoutList size={15} aria-hidden="true" /> : <Focus size={15} aria-hidden="true" />}
      <span>{gymMode ? "Весь список" : "Режим «В зале»"}</span>
    </button>
  );

  return (
    <div
      className={`workout-screen workout-athletic workout-steel${gymMode ? " is-gym-mode" : ""}`}
      ref={screenRef}
      inert={readOnly}
    >
      <WorkoutHeader
        barRef={barRef}
        pinRef={pinRef}
        nameBox={nameBox}
        hintPrefix={hintPrefix}
        entryPanelId={entryPanelId}
        draft={draft}
        workout={w}
        room={!!room}
        readOnly={readOnly}
        saving={saving}
        gymMode={gymMode}
        workoutId={workoutId}
        manualClock={manualClock}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        vibrationEnabled={vibrationEnabled}
        onToggleVibration={() => setVibrationEnabled(v => !v)}
        onToggleRepeatRir={isLaidV2 ? undefined : () => update({ ...draft, repeatRir: !repeatRir })}
        onOpenMuscles={() => setMuscleWorkoutId(w.id)}
        wakeLockSupported={wakeLock.supported}
        keepAwake={keepAwake}
        onToggleWakeLock={() =>
          setKeepAwake((v) => {
            const next = !v;
            writeWakeLock(next);
            return next;
          })
        }
        retroLabel={retroLabel}
        entryPanel={entryPanel}
        onToggleEntryPanel={() => setEntryPanel((open) => !open)}
        readiness={readiness}
        appliedReadiness={appliedReadiness}
        onSelectReadiness={(level) => {
          if (!workoutId) return;
          setReadinessChoice((cur) =>
            cur && cur.workoutId === workoutId && cur.level === level ? null : { workoutId, level },
          );
        }}
        onApplyReadiness={applyReadinessAdjustment}
        deloadLine={deloadLine}
        deloadPlan={deloadPlan}
        onApplyDeload={applyDeload}
        doneWorking={doneWorking}
        totalWorking={totalWorking}
        totalTonnage={summary.total}
        reducedMotion={reducedMotion}
        modeSwitch={modeSwitch}
        dateField={dateField}
        durationField={durationField}
        onChangeWorkout={setWorkout}
        onToggleClock={toggleSessionClock}
        onMinimize={onMinimize}
        onRequestDiscard={requestDiscard}
        onSave={finish}
        onSaveAsTemplate={onSaveAsTemplate ? () => void handleSaveAsTemplate() : undefined}
        savingTemplate={savingTemplate}
        notificationState={notificationState}
        onOpenRestNotifications={onOpenRestNotifications}
        onOpenTogether={onOpenTogether}
        onToast={onToast}
      />

      {jointLogs.length > 0 && <WorkoutPainAlert logs={jointLogs} now={jointNow} />}
      {notificationError && (
        <p className="inline-error" role="alert">
          {notificationError}. Таймер на экране продолжает работать.
        </p>
      )}
      {error ? (
        <div className="inline-error" role="alert" ref={errorRef}>
          {error}
          {!readOnly && doneWorking > 0 && <button className="text-button" type="button" disabled={saving} onClick={finish}>
            Повторить сохранение
          </button>}
        </div>
      ) : null}
      {persistence === "failed" ? (
        <div className="inline-error" role="alert">
          Черновик сейчас только в открытой форме: не удалось сохранить его на устройстве. Не закрывай журнал до
          завершения тренировки.
          <button className="text-button" onClick={onExport}>
            <Download size={15} />
            Скачать черновик
          </button>
        </div>
      ) : null}
      {undoError && (
        <p className="form-error" role="alert">
          {undoError}
        </p>
      )}

      <fieldset
        key={readOnly ? "read-only" : "editable"}
        className="workout-main"
        disabled={saving || readOnly}
        aria-label="Поля тренировки"
        onClickCapture={(event) => {
          if (gymMode && event.target instanceof Element && !event.target.closest(".gym-set-check")) {
            lastGymMark.current = null;
          }
        }}
        onKeyDown={(event) => {
          if (readOnly || event.nativeEvent.isComposing) return;
          if (gymMode && event.repeat && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            return;
          }
          if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement) || event.target.type !== "number") {
            return;
          }
          const container = gymMode ? event.target.closest(".gym-set-fields") : event.currentTarget;
          if (!container) return;
          event.preventDefault();
          const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="number"]:not(:disabled)')).filter(
            (input) => input.getClientRects().length > 0,
          );
          const next = inputs[inputs.indexOf(event.target) + 1];
          next?.focus();
          next?.select();
        }}
      >
        {!gymMode && !draft.editing && w.exercises.length > 0
          ? (() => {
              const completedCards = w.exercises
                .map((entry, idx) => ({ entry, key: cardIdentityKey(entry, idx) }))
                .filter(({ entry }) => entry.sets.length > 0 && entry.sets.every((s) => s.done));
              const allDoneCollapsed =
                completedCards.length > 0 && completedCards.every(({ key }) => !!collapsedCards[key]);
              const pct = totalWorking > 0 ? Math.round((doneWorking / totalWorking) * 100) : 0;
              return (
                <div className="workout-mode-row">
                  <span className="cockpit-mode-status" aria-hidden="true">
                    {w.exercises.length} упр. · {pct}%
                  </span>
                  <div className="workout-mode-controls">
                    {completedCards.length > 0 ? (
                      <button
                        type="button"
                        className="button secondary workout-collapse-done-btn"
                        onClick={() =>
                          setCollapsedCards((prev) => {
                            const next = { ...prev };
                            for (const { key } of completedCards) {
                              next[key] = !allDoneCollapsed;
                            }
                            return next;
                          })
                        }
                      >
                        {allDoneCollapsed ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronUp size={15} aria-hidden="true" />}
                        <span>
                          {allDoneCollapsed
                            ? `Развернуть выполненные (${completedCards.length})`
                            : `Свернуть выполненные (${completedCards.length})`}
                        </span>
                      </button>
                    ) : null}
                    {modeSwitch}
                  </div>
                </div>
              );
            })()
          : null}

        {!draft.editing ? (
          <WorkoutPhaseBanner
            laidGuide={activeLaidGuide}
            inDeload={inDeload}
            periodicDeloadRir={periodicDeloadRir}
            deloadNow={deloadNow}
          />
        ) : null}

        {!draft.editing && !inDeload && detrainingPlan && detrainingAppliedFor !== w.id && detrainingDismissedFor !== w.id ? (
          <div className="intra-autoreg-bar status-fatigued detraining-banner" role="status">
            <span>
              Перерыв {detrainingPlan.gapDays} дн. — мягкий вход: {Math.round(detrainingPlan.weightMultiplier * 100)} % веса,{" "}
              {Math.round(detrainingPlan.volumeMultiplier * 100)} % объёма (RIR {detrainingPlan.rirFloor}+)
            </span>
            <div className="intra-autoreg-actions">
              <button type="button" className="button secondary intra-autoreg-apply" onClick={applyDetrainingAdjustment}>
                Применить
              </button>
              <button
                type="button"
                className="icon-button intra-autoreg-dismiss"
                aria-label="Скрыть мягкий вход"
                onClick={() => setDetrainingDismissedFor(w.id)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {!w.exercises.length ? <p className="workout-empty-clean">Добавь первое упражнение</p> : null}

        {gymMode ? (
          <WorkoutGym
            flow={flow}
            selected={gymSetId}
            renderOrder={renderOrder}
            onSelect={selectGymSet}
            editor={({ entry, exerciseIndex, setIndex }) => renderSet(entry, exerciseIndex, setIndex, true)}
            headerExtra={({ entry, exerciseIndex, set }) => (
              <WorkoutGymExtras
                entry={entry}
                selectedSet={set}
                jointNotice={jointNotice(entry, exerciseIndex)}
                exerciseIndex={exerciseIndex}
                currentSet={set}
                readOnly={readOnly}
                accountId={accountId}
                notesRevision={notesRevision}
                editingNote={editingNote}
                biomechanicsProfile={biomechanicsProfile}
                inDeload={inDeload}
                activeLaidPlan={activeLaidPlan}
                activeLaidPeriodization={activeLaidPeriodization}
                previous={previous}
                laidWeightHint={laidWeightHint}
                renderDdpGoalLine={renderDdpGoalLine}
                renderIntraAutoregBar={renderIntraAutoregBar}
                onOpenHistory={(ei, targetEntry) => setHistoryTarget({ ei, entry: targetEntry })}
                onOpenPlateCalc={(weight, idx) => setPlateCalcTarget({ weight, ei: idx })}
                onOpenSwap={(idx, ex) => setSwapTarget({ ei: idx, exercise: ex })}
                onSetEditingNote={setEditingNote}
                onSavePinnedNote={savePinnedNote}
                onPatchExercise={patchExercise}
                onSelectGymSet={selectGymSet}
              />
            )}
            onAddSet={addSet}
            onRemoveSet={removeGymSet}
            onRemoveExercise={removeGymExercise}
            onAddExercise={onPick}
            onCycleSetKind={({ exerciseIndex, setIndex, set }) =>
              changeSet(exerciseIndex, setIndex, cycleSetKind(set))
            }
          />
        ) : (
          w.exercises.map((we, ei) => (
            <WorkoutExerciseCard
              key={`${we.exerciseId}-${ei}`}
              entry={we}
              exerciseIndex={ei}
              orderControl={renderOrder(ei)}
              seriesGoal={<LiveSeriesGoal rows={liveGoals} sets={we.sets} />}
              jointNotice={jointNotice(we, ei)}
              draft={draft}
              workout={w}
              settings={settings}
              readOnly={readOnly}
              accountId={accountId}
              notesRevision={notesRevision}
              isCollapsed={!!collapsedCards[cardIdentityKey(we, ei)]}
              editingNote={editingNote}
              activeSetKey={activeSetKey}
              rirHelp={rirHelp}
              biomechanicsProfile={biomechanicsProfile}
              inDeload={inDeload}
              deloadNow={deloadNow}
              activeLaidPlan={activeLaidPlan}
              activeLaidPeriodization={activeLaidPeriodization}
              previous={previous}
              deloaded={deloaded}
              laidWeightHint={laidWeightHint}
              renderDdpGoalLine={renderDdpGoalLine}
              renderIntraAutoregBar={renderIntraAutoregBar}
              renderSet={renderSet}
              onUpdateDraft={update}
              onSetWorkout={setWorkout}
              onPatchExercise={patchExercise}
              onMoveExercise={moveExercise}
              onToggleCollapse={toggleCardCollapse}
              onOpenHistory={(idx, entry) => setHistoryTarget({ ei: idx, entry })}
              onOpenPlateCalc={(weight, idx) => setPlateCalcTarget({ weight, ei: idx })}
              onOpenSwap={(idx, ex) => setSwapTarget({ ei: idx, exercise: ex })}
              onSetEditingNote={setEditingNote}
              onSavePinnedNote={savePinnedNote}
              onToggleRirHelp={() => setRirHelp((v) => !v)}
              onCloseRirHelp={() => setRirHelp(false)}
              onAddSet={addSet}
              onBumpWeight={bumpWeight}
              onBumpReps={bumpReps}
              onChangeSet={changeSet}
            />
          ))
        )}

        {(!gymMode || !flow.positions.length) && (
          <div className="workout-bottom-actions">
            <button
              type="button"
              className="button secondary full-width"
              disabled={w.exercises.length >= 30}
              onClick={onPick}
            >
              <Plus size={18} aria-hidden="true" />
              Добавить упражнение
            </button>
            {!draft.editing && onSaveAsTemplate && w.exercises.length > 0 ? (
              <button
                type="button"
                className="button secondary full-width"
                disabled={savingTemplate}
                onClick={() => void handleSaveAsTemplate()}
              >
                <BookmarkPlus size={17} aria-hidden="true" />
                {savingTemplate ? "Сохраняем шаблон…" : "Сохранить как программу"}
              </button>
            ) : null}
          </div>
        )}
      </fieldset>

      <WorkoutUndoDock
        dockRef={dockRef}
        draft={draft}
        removalKey={removalKey}
        restSeconds={restSeconds}
        nextUpLabel={(() => {
          const nextPos = flow.current(draft.restFocus?.setId ?? gymSetId);
          if (!nextPos || nextPos.set.done) return null;
          const weightPart = nextPos.set.weight > 0 ? ` · ${fmt(nextPos.set.weight)} кг` : "";
          return `Дальше: ${entryName(nextPos.entry)}${weightPart}`;
        })()}
        isNewExercise={(() => {
          if (!draft.restFocus?.exerciseId) return false;
          if (draft.restSourceSetId) {
            const source = w.exercises.find(ex => ex.sets.some(s => s.id === draft.restSourceSetId));
            if (source) return source.exerciseId !== draft.restFocus.exerciseId;
          }
          let latestMs = 0;
          let latestExId: string | null = null;
          for (const ex of w.exercises) {
            for (const s of ex.sets) {
              const ms = s.timing?.completedAtMs ?? s.laidV2?.endedAt ?? 0;
              if (s.done && ms >= latestMs) {
                latestMs = ms;
                latestExId = ex.exerciseId;
              }
            }
          }
          return Boolean(latestExId && latestExId !== draft.restFocus.exerciseId);
        })()}
        soundEnabled={soundEnabled}
        reducedMotion={reducedMotion}
        toastPaused={toastPaused}
        setToastPaused={setToastPaused}
        idleToast={idleToast}
        onOverrideIdleAsRest={(setId) => {
          toggleIdleSegmentOverride(setId, true);
          setIdleToast(null);
        }}
        onDismissIdleToast={() => setIdleToast(null)}
        notificationState={notificationState}
        onEnableNotifications={async () => {
          try {
            const next = await restTimerService.enable();
            window.dispatchEvent(new Event("tyaga:rest-settings"));
            if (next.channel === "web-local") {
              onToast?.("Фоновый push не подключён — сигнал только пока вкладка работает");
              onOpenRestNotifications?.();
            } else if (next.enabled && next.permission) {
              onToast?.(next.channel === "web-push" ? "Фоновый push подключён" : "Уведомления отдыха включены");
            } else if (next.channel === "android") {
              onOpenRestNotifications?.();
            }
          } catch (e) {
            onToast?.(e instanceof Error ? e.message : "Не удалось включить уведомления");
            onOpenRestNotifications?.();
          }
        }}
        onUpdate={update}
        onUndoError={setUndoError}
        onAnnounce={setAnnouncement}
      />

      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>

      {muscleWorkoutId === w.id && <WorkoutMuscleModal workout={w} history={history} settings={settings} onClose={() => setMuscleWorkoutId(undefined)}
        onEdit={(entry, sets) => { const i = w.exercises.indexOf(entry); if (i >= 0 && !saving && canEdit()) patchExercise(i, { sets }); }} />}
      {!readOnly && reviewWorkoutId === w.id && (
        <Modal title="Есть неотмеченные подходы" onClose={() => setReviewWorkoutId(null)}>
          <p>Ты менял эти подходы, но не отметил их. В итог тренировки они не войдут.</p>
          <ul>
            {uncheckedEdits.map(({ entry, set, number }) => (
              <li key={set.id}>
                {entryName(entry)} · {set.warmup ? "разминка" : "подход"} {number}: {previousLabel(entry, set)}
                {set.rir != null ? ` · RIR ${fmt(set.rir)}` : ""}
                {set.distanceKm != null ? ` · ${fmt(set.distanceKm)} км` : ""}
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button
              type="button"
              className="button primary"
              data-autofocus
              onClick={() => {
                setReviewWorkoutId(null);
                const first = uncheckedEdits[0];
                if (!first) return;
                if (gymMode) selectGymSet(first.set.id);
                else {
                  const key = cardIdentityKey(first.entry, first.exerciseIndex);
                  setCollapsedCards((cards) => ({ ...cards, [key]: false }));
                  setActiveSetKey(first.set.id);
                }
                requestAnimationFrame(() => {
                  screenRef.current
                    ?.querySelector<HTMLButtonElement>(`[data-set-id="${CSS.escape(first.set.id)}"] button[aria-pressed]`)
                    ?.focus();
                });
              }}
            >
              Вернуться к подходам
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={saving}
              onClick={() => {
                setReviewWorkoutId(null);
                onSave();
              }}
            >
              Завершить без отметки
            </button>
          </div>
        </Modal>
      )}

      <WorkoutModals
        readOnly={readOnly}
        draft={draft}
        workout={w}
        workoutId={workoutId}
        settings={settings}
        history={history}
        accountId={accountId}
        avoidedIds={avoidedIds}
        notesRevision={notesRevision}
        plateCalcTarget={plateCalcTarget}
        swapTarget={swapTarget}
        historyTarget={historyTarget}
        showCancelConfirm={showCancelConfirm}
        onClosePlateCalc={() => setPlateCalcTarget(null)}
        onCloseSwap={() => setSwapTarget(null)}
        onCloseHistory={() => setHistoryTarget(null)}
        onCloseCancelConfirm={() => setShowCancelConfirm(false)}
        onSetWorkout={setWorkout}
        onPatchExercise={patchExercise}
        onAvoidExercise={(oldExerciseId, reason) => {
          avoidStore.add(oldExerciseId, reason);
          setAvoidedIds(avoidStore.ids());
        }}
        onSwapInProgram={onSwapInProgram}
        onDiscard={onDiscard}
        onToast={onToast}
      />
    </div>
  );
}
