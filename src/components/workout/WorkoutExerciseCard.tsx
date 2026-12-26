import { Fragment, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Flame,
  History,
  Info,
  Minus,
  Pin,
  Plus,
  RotateCcw,
  ShieldAlert,
  StickyNote,
  Trash2,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import { BiomechanicsProfileStore, type BiomechanicsProfile } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { DeloadEngine, type DeloadMode } from "@tyaga-app/core/domain/DeloadEngine";
import { detectExerciseEquipment } from "@tyaga-app/core/domain/ExerciseAlternatives";
import { ExerciseCardSummary } from "@tyaga-app/core/domain/ExerciseCardSummary";
import { ExerciseNotesStore } from "@tyaga-app/core/domain/ExerciseNotesStore";
import { ExerciseSwap } from "@tyaga-app/core/domain/ExerciseSwap";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { GymInventoryStore } from "@tyaga-app/core/domain/GymInventory";
import {
  JointGuardEngine,
  JointPainStore,
  OPTIONAL_WARMUP_PROTOCOLS,
  STANDARD_GYM_INVENTORY_ADAPTER,
} from "@tyaga-app/core/domain/JointGuardEngine";
import { LaidDupPlan, type LaidDayPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { LaidV2Log } from "@tyaga-app/core/domain/LaidV2Log";
import { toProgressionInventory } from "@tyaga-app/core/domain/ProgressionEngine";
import type { RoutinePeriodization } from "@tyaga-app/core/lib/types";
import { MuscleParticipation } from "@tyaga-app/core/domain/MuscleParticipation";
import { PlateApplication } from "@tyaga-app/core/domain/PlateApplication";
import { PreviousSets } from "@tyaga-app/core/domain/PreviousSets";
import { WarmupPlanner } from "@tyaga-app/core/domain/WarmupPlanner";
import { WorkoutUndo } from "@tyaga-app/core/domain/WorkoutUndo";
import type { Draft } from "@tyaga-app/core/lib/draft";
import {
  MUSCLES,
  entryName,
  exerciseById,
  exerciseForEntry,
  fmt,
  recordsLoadedPlates,
  type Exercise,
  type SetEntry,
  type Settings,
  type Workout,
  type WorkoutExercise,
} from "@tyaga-app/core/lib/model";
import { setsWord } from "@tyaga-app/core/lib/quantity";
import LaidExerciseGuidanceBar from "../LaidExerciseGuidanceBar";
import Select from "../Select";
import { describeRir } from "../../features/workout/gymTelemetry";
import {
  cardIdentityKey,
  previousLabel,
  UNILATERAL_SIDE_OPTIONS,
  type EditingNoteState,
  type LaidWeightHint,
} from "./workoutViewHelpers";

type Props = {
  entry: WorkoutExercise;
  exerciseIndex: number;
  draft: Draft;
  workout: Workout;
  settings: Settings;
  readOnly: boolean;
  accountId: string;
  notesRevision: number;
  isCollapsed: boolean;
  editingNote: EditingNoteState | null;
  activeSetKey: string | null;
  rirHelp: boolean;
  biomechanicsProfile: BiomechanicsProfile;
  inDeload: boolean;
  deloadNow?: DeloadMode;
  activeLaidPlan: LaidDayPlan | null;
  activeLaidPeriodization?: RoutinePeriodization;
  previous: Map<string, { working: SetEntry[]; warmup: SetEntry[] }>;
  deloaded: (
    entry: WorkoutExercise,
    previous: SetEntry | undefined,
    index: number,
    warmup?: boolean,
    set?: SetEntry,
  ) => SetEntry | undefined;
  laidWeightHint: (
    entry: WorkoutExercise,
    exDef: Exercise | undefined,
    before: { working: SetEntry[]; warmup: SetEntry[] } | undefined,
    isLaidTopLift: boolean,
  ) => LaidWeightHint | null;
  renderDdpGoalLine: (
    entry: WorkoutExercise,
    exercise: Exercise,
    before: { working: SetEntry[]; warmup: SetEntry[] } | undefined,
    isLaidTopLift: boolean,
  ) => ReactNode;
  renderIntraAutoregBar: (
    entry: WorkoutExercise,
    ei: number,
    exercise: Exercise,
    before: { working: SetEntry[]; warmup: SetEntry[] } | undefined,
    isLaidTopLift: boolean,
  ) => ReactNode;
  renderSet: (
    entry: WorkoutExercise,
    ei: number,
    si: number,
    gym: boolean,
    kindIndex: number,
    quickControls?: ReactNode,
  ) => ReactNode;
  onUpdateDraft: (draft: Draft) => void;
  onSetWorkout: (workout: Workout) => void;
  onPatchExercise: (ei: number, patch: Partial<WorkoutExercise>) => void;
  onMoveExercise: (ei: number, dir: -1 | 1) => void;
  onToggleCollapse: (key: string) => void;
  onOpenHistory: (ei: number, entry: WorkoutExercise) => void;
  onOpenPlateCalc: (weight: number, ei: number) => void;
  onOpenSwap: (ei: number, exercise: Exercise) => void;
  onSetEditingNote: (next: EditingNoteState | null | ((cur: EditingNoteState | null) => EditingNoteState | null)) => void;
  onSavePinnedNote: () => void;
  onToggleRirHelp: () => void;
  onCloseRirHelp: () => void;
  onAddSet: (ei: number, warmup: boolean) => void;
  onBumpWeight: (ei: number, si: number, delta: number) => void;
  onBumpReps: (ei: number, si: number, delta: number) => void;
  onChangeSet: (ei: number, si: number, patch: Partial<SetEntry>, propagate?: boolean) => void;
};

/** Tyaga Session Atelier exercise sheet: de-boxed hairline ledger, whisper ghost action rail & precision quick controls. */
export function WorkoutExerciseCard({
  entry: we,
  exerciseIndex: ei,
  draft,
  workout: w,
  settings,
  readOnly,
  accountId,
  notesRevision,
  isCollapsed,
  editingNote,
  activeSetKey,
  rirHelp,
  biomechanicsProfile,
  inDeload,
  deloadNow,
  activeLaidPlan,
  activeLaidPeriodization,
  previous,
  deloaded,
  laidWeightHint,
  renderDdpGoalLine,
  renderIntraAutoregBar,
  renderSet,
  onUpdateDraft,
  onSetWorkout,
  onPatchExercise,
  onMoveExercise,
  onToggleCollapse,
  onOpenHistory,
  onOpenPlateCalc,
  onOpenSwap,
  onSetEditingNote,
  onSavePinnedNote,
  onToggleRirHelp,
  onCloseRirHelp,
  onAddSet,
  onBumpWeight,
  onBumpReps,
  onChangeSet,
}: Props) {
  const exercise = exerciseForEntry(we)!;
  const spec = exercise.recording;
  const timed = spec.type === "duration";
  const assistance = spec.loadMode === "assisted_bodyweight";
  const noLoad = spec.loadMode === "bodyweight";
  const before = ExecutionIdentity.split(we).length === 1 ? previous.get(ExecutionIdentity.key(we)) : undefined;

  const heading =
    spec.loadMode === "per_implement"
      ? "кг / гант."
      : assistance
        ? "Помощь"
        : spec.loadMode === "added_bodyweight"
          ? "Доп. кг"
          : recordsLoadedPlates(exercise.id)
            ? "Блины"
            : spec.loadMode === "machine_stack"
              ? "Стек"
              : noLoad
                ? "Вес"
                : "кг";

  const hint = exercise.source
    ? `${timed ? "Длительность в секундах. " : ""}Непроверенная запись базы: тоннаж, 1ПМ и покрытие мышц не считаются.`
    : exercise.catalogRevision === 1
      ? "Старая запись: правило веса неизвестно. Вес сохранится как введён; тоннаж и 1ПМ не считаются."
      : [
          spec.loadMode === "per_implement" ? "Вес одной гантели." : "",
          spec.implementCount === 2 ? "В работе две гантели / два блока." : "",
          spec.repsMode === "per_side" ? "Повторы на сторону." : "",
        ]
          .join(" ")
          .trim();

  const plannedRange =
    we.repMin !== undefined && we.repMax !== undefined
      ? we.repMin === we.repMax
        ? String(we.repMin)
        : `${we.repMin}–${we.repMax}`
      : null;

  const label = MuscleParticipation.primaryLabel(exercise);
  const headBadges = label ? [{ text: label, kind: "head-explicit" }] : [];
  const allSetsDone = we.sets.length > 0 && we.sets.every((s) => s.done);
  const completedSets = we.sets.filter((set) => set.done).length;
  const exerciseProgressPct = we.sets.length > 0 ? Math.round((completedSets / we.sets.length) * 100) : 0;
  const exerciseTonnage = !timed
    ? we.sets.reduce((sum, s) => {
        if (!s.done || s.warmup || s.weight <= 0 || s.reps <= 0) return sum;
        const mult = spec.loadMode === "per_implement" ? (spec.implementCount ?? 2) : 1;
        return sum + Math.round(s.weight * s.reps * mult);
      }, 0)
    : 0;
  const quickSetIndex = we.sets.findIndex((set) => activeSetKey === set.id);
  const quickSet = we.sets[quickSetIndex];

  const isBarbell = !timed && !noLoad && detectExerciseEquipment(exercise) === "barbell";
  const repDeltas = timed ? [-15, -5, 5, 15] : [-2, -1, 1, 2];

  const quickControls = (
    <div className={`set-quick-controls-dock ${timed ? "is-timed" : ""}`}>
      <div className="quick-controls-heading">
        <span>
          Быстрая правка · подход
          {quickSet ? ` ${quickSetIndex + 1}` : ": выбери строку"}
        </span>
      </div>
      <div className="set-quick-steppers-bar" onClick={(e) => e.stopPropagation()}>
        {!noLoad && (
          <div className="stepper-weights-group">
            <span className="steppers-label">Вес</span>
            {[-5, -2.5, -1.25, 1.25, 2.5, 5].map((delta) => (
              <button
                key={delta}
                type="button"
                className="stepper-btn"
                disabled={!quickSet}
                onClick={() => {
                  if (quickSet) onBumpWeight(ei, quickSetIndex, delta);
                }}
              >
                {delta < 0 ? `−${Math.abs(delta)}` : `+${delta}`}
              </button>
            ))}
          </div>
        )}
        <div className="stepper-reps-group">
          <span className="steppers-label">{timed ? "Сек" : "Повт"}</span>
          {repDeltas.map((delta) => (
            <button
              key={delta}
              type="button"
              className="stepper-btn"
              disabled={!quickSet}
              aria-label={
                timed
                  ? `${delta < 0 ? "Уменьшить" : "Увеличить"} время на ${Math.abs(delta)} с`
                  : `${delta < 0 ? "Уменьшить" : "Увеличить"} повторы на ${Math.abs(delta)}`
              }
              onClick={() => {
                if (quickSet) onBumpReps(ei, quickSetIndex, delta);
              }}
            >
              {delta < 0 ? `−${Math.abs(delta)}` : `+${delta}`}
            </button>
          ))}
        </div>
        {!timed && (
          <div className="rir-quick-group">
            <span className="steppers-label">RIR</span>
            {[0, 1, 2, 3, 4].map((r) => (
              <button
                key={r}
                type="button"
                className={`rir-quick-btn ${quickSet?.rir === r ? "active" : ""}`}
                data-rir-tone={describeRir(r)?.tone}
                aria-pressed={quickSet?.rir === r}
                disabled={!quickSet}
                onClick={() => {
                  if (quickSet) onChangeSet(ei, quickSetIndex, { rir: quickSet.rir === r ? null : r }, true);
                }}
              >
                {r}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const isLaidTopLift = !!activeLaidPlan && we.exerciseId === activeLaidPlan.liftExerciseId;
  const inv = GymInventoryStore.read(accountId);
  const canWarmup =
    !we.sets.some((s) => s.warmup) &&
    (isLaidTopLift && !inDeload
      ? new WarmupPlanner(we).createForTopSet(inv.barWeightKg).length > 0
      : new WarmupPlanner(we).create().length > 0);
  const topSetPlateWeightKg =
    isLaidTopLift && spec.loadMode === "total_external"
      ? (we.sets.find((s) => !s.warmup && s.weight > 0)?.weight ?? null)
      : null;
  const cardGuidance =
    activeLaidPlan && activeLaidPeriodization
      ? LaidDupPlan.exerciseGuidance(
          activeLaidPeriodization.day,
          we.exerciseId,
          activeLaidPlan,
          activeLaidPeriodization.substitutions,
          { deload: inDeload },
        )
      : null;
  const rawAuxProgression =
    activeLaidPlan && !inDeload && we.exerciseId !== activeLaidPlan.liftExerciseId && before?.working?.length
      ? LaidDupPlan.auxProgressionHint(we, before.working, toProgressionInventory(inv))
      : null;
  const undoneWorking = we.sets.filter((s) => !s.warmup && !s.done && !s.droppedBy);
  const auxAlreadyApplied =
    rawAuxProgression?.kind === "raise_weight" &&
    rawAuxProgression.suggestedWeightKg !== undefined &&
    undoneWorking.length > 0 &&
    undoneWorking.every((s) => {
      const curLoad = LaidV2Log.load(we, s);
      return assistance
        ? curLoad > 0 && curLoad <= rawAuxProgression.suggestedWeightKg!
        : curLoad >= rawAuxProgression.suggestedWeightKg!;
    });
  const auxProgression = auxAlreadyApplied ? null : rawAuxProgression;
  const cardKey = cardIdentityKey(we, ei);
  const isEditingThisNote = editingNote?.key === cardKey;
  const pinnedNote = (() => {
    void notesRevision;
    return ExerciseNotesStore.get(we.exerciseId, accountId, we.machineInstanceId);
  })();

  let working = 0;

  return (
    <Fragment>
      <article
        className={`exercise-card${allSetsDone ? " exercise-completed" : ""}${we.supersetId ? " in-superset" : ""}${isCollapsed ? " is-collapsed" : ""}`}
      >
        {exerciseProgressPct > 0 ? (
          <div className="exercise-card-progress" aria-hidden="true">
            <span style={{ width: `${exerciseProgressPct}%` }} />
          </div>
        ) : null}
        {we.supersetId && (
          <div className="superset-card-badge">
            <Zap size={12} aria-hidden="true" />
            <span>Суперсет</span>
          </div>
        )}

        <div className="exercise-card-head">
          <span className="exercise-order" aria-hidden="true">
            {String(ei + 1).padStart(2, "0")}
          </span>
          <div className="exercise-head-left">
            <div className="title-with-badges">
              <h3>{entryName(we)}</h3>
              <span
                className={`exercise-set-status${allSetsDone ? " complete" : ""}`}
                aria-label={`${completedSets} из ${we.sets.length} ${setsWord(we.sets.length)}`}
              >
                {allSetsDone ? <CheckCircle2 size={13} aria-hidden="true" /> : null}
                <span>
                  {completedSets}/{we.sets.length}
                </span>
              </span>
            </div>
            <div className="exercise-header-meta">
              <p>
                {[
                  (exercise.primary.length ? exercise.primary : (exercise.custom?.declaredZones ?? []))
                    .map((id) => MUSCLES.find((m) => m.id === id)?.short)
                    .filter(Boolean)
                    .join(" · "),
                  ...headBadges.map((b) => b.text),
                  !timed && plannedRange ? `${we.sets.filter((s) => !s.warmup).length} × ${plannedRange} повт.` : null,
                  exerciseTonnage > 0 ? `${fmt(exerciseTonnage)} кг` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          <div className="exercise-card-actions">
            {w.exercises.length > 1 && (
              <>
                <button
                  type="button"
                  className="icon-button"
                  disabled={ei === 0}
                  aria-label={`Выше: ${entryName(we)}`}
                  title="Переместить упражнение выше"
                  onClick={() => onMoveExercise(ei, -1)}
                >
                  <ArrowUp size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={ei === w.exercises.length - 1}
                  aria-label={`Ниже: ${entryName(we)}`}
                  title="Переместить упражнение ниже"
                  onClick={() => onMoveExercise(ei, 1)}
                >
                  <ArrowDown size={16} aria-hidden="true" />
                </button>
              </>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label={`История: ${entryName(we)}`}
              title="Быстрая история упражнения"
              onClick={() => onOpenHistory(ei, we)}
            >
              <History size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`icon-button${pinnedNote || isEditingThisNote ? " active" : ""}`}
              aria-label={`Заметка к упражнению: ${entryName(we)}`}
              aria-expanded={isEditingThisNote}
              title={pinnedNote ? "Изменить заметку к упражнению" : "Закрепить заметку (сиденье, хват…)"}
              onClick={() =>
                onSetEditingNote(
                  isEditingThisNote
                    ? null
                    : {
                        key: cardKey,
                        exerciseId: we.exerciseId,
                        machineInstanceId: we.machineInstanceId,
                        name: entryName(we),
                        value: pinnedNote,
                      },
                )
              }
            >
              <StickyNote size={16} aria-hidden="true" />
            </button>
            {isBarbell && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Блины: ${entryName(we)}`}
                title="Калькулятор блинов"
                onClick={() => onOpenPlateCalc(PlateApplication.openWeight(we.sets), ei)}
              >
                <Dumbbell size={16} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label={`Заменить ${entryName(we)}`}
              title="Заменить упражнение"
              onClick={() => onOpenSwap(ei, exercise)}
            >
              <ArrowLeftRight size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`icon-button${we.supersetId ? " active" : ""}`}
              aria-label={we.supersetId ? `Убрать ${entryName(we)} из суперсета` : `Суперсет: ${entryName(we)}`}
              aria-pressed={!!we.supersetId}
              title={we.supersetId ? "Убрать из суперсета" : "Суперсет"}
              onClick={() => {
                if (we.supersetId) {
                  onPatchExercise(ei, { supersetId: undefined });
                } else {
                  const prevSS = w.exercises[ei - 1]?.supersetId;
                  const targetSS = prevSS || `ss-${ei + 1}`;
                  const pairPrev = !prevSS && ei > 0;
                  onSetWorkout({
                    ...w,
                    exercises: w.exercises.map((item, idx) =>
                      idx === ei || (pairPrev && idx === ei - 1) ? { ...item, supersetId: targetSS } : item,
                    ),
                  });
                }
              }}
            >
              <Zap size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`icon-button${isCollapsed ? " active" : ""}`}
              aria-label={isCollapsed ? `Развернуть: ${entryName(we)}` : `Свернуть: ${entryName(we)}`}
              aria-expanded={!isCollapsed}
              title={isCollapsed ? "Развернуть подходы" : "Свернуть карточку"}
              onClick={() => onToggleCollapse(cardKey)}
            >
              {isCollapsed ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronUp size={16} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="icon-button exercise-delete-btn"
              aria-label={`Убрать ${entryName(we)}`}
              title="Убрать упражнение"
              onClick={() => onUpdateDraft(WorkoutUndo.exercise(draft, ei))}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {isEditingThisNote ? (
          <div className="pinned-note-editor">
            <input
              type="text"
              maxLength={300}
              placeholder="Настройки тренажёра, хват, пауза…"
              aria-label={`Закреплённая заметка: ${entryName(we)}`}
              value={editingNote.value}
              onChange={(ev) =>
                onSetEditingNote((cur) => (cur ? { ...cur, value: ev.target.value } : null))
              }
              onKeyDown={(ev) => {
                if (ev.key === "Enter") {
                  ev.preventDefault();
                  onSavePinnedNote();
                } else if (ev.key === "Escape") {
                  ev.preventDefault();
                  onSetEditingNote(null);
                }
              }}
            />
            <div className="pinned-note-editor-actions">
              <button type="button" className="button primary" onClick={onSavePinnedNote}>
                Сохранить
              </button>
              <button type="button" className="button secondary" onClick={() => onSetEditingNote(null)}>
                Отмена
              </button>
            </div>
          </div>
        ) : pinnedNote ? (
          <button
            type="button"
            className="exercise-pinned-note"
            onClick={() =>
              onSetEditingNote({
                key: cardKey,
                exerciseId: we.exerciseId,
                machineInstanceId: we.machineInstanceId,
                name: entryName(we),
                value: pinnedNote,
              })
            }
          >
            <Pin size={13} aria-hidden="true" />
            <span>{pinnedNote}</span>
          </button>
        ) : null}

        {isCollapsed ? (
          <button
            type="button"
            className="exercise-collapsed-summary"
            onClick={() => onToggleCollapse(cardKey)}
          >
            <span>{ExerciseCardSummary.format(we, settings.timeZone)}</span>
            <span className="exercise-collapsed-expand">Развернуть</span>
          </button>
        ) : (
          <>
            {hint ? (
              <p className={`recording-hint ${exercise.catalogRevision === 1 ? "legacy-hint" : ""}`}>
                <Info size={14} aria-hidden="true" />
                {hint}
              </p>
            ) : null}

            {!readOnly && spec.laterality === "unilateral" ? (
              <div className="unilateral-sides-row">
                <span className="unilateral-sides-label">Стороны</span>
                <Select
                  aria-label="Выполненные стороны"
                  value={we.performedSides ?? "both"}
                  options={UNILATERAL_SIDE_OPTIONS}
                  onChange={(val) =>
                    onPatchExercise(ei, {
                      performedSides: val as WorkoutExercise["performedSides"],
                    })
                  }
                />
              </div>
            ) : null}

            {(() => {
              const cue = BiomechanicsProfileStore.techniqueCue(exercise, biomechanicsProfile);
              return cue ? <p className="lever-cue">{cue}</p> : null;
            })()}

            {(() => {
              const painLogs = JointPainStore.read(undefined, Date.now(), accountId);
              if (!painLogs.length) return null;
              const jg = new JointGuardEngine();
              const longLevers = biomechanicsProfile.longLevers;
              const nowMs = Date.now();
              const safety = jg.evaluateExerciseSafety(we.exerciseId, painLogs, longLevers, nowMs);
              if (safety.action === "allow") return null;
              const sourceWeight =
                we.sets.find((s) => !s.warmup && s.weight > 0)?.weight ?? before?.working?.[0]?.weight ?? 0;
              const swaps =
                safety.action === "swap_recommended" || safety.action === "block_swap_required"
                  ? jg.recommendSwap(
                      we.exerciseId,
                      sourceWeight,
                      painLogs,
                      longLevers,
                      nowMs,
                      STANDARD_GYM_INVENTORY_ADAPTER,
                      2,
                    )
                  : [];
              const warmup = safety.optionalWarmupProtocol
                ? OPTIONAL_WARMUP_PROTOCOLS[safety.optionalWarmupProtocol]
                : null;
              return (
                <div className={`wv-jg-banner is-${safety.action}`} role="status">
                  <div className="wv-jg-top">
                    <ShieldAlert size={15} aria-hidden="true" />
                    <strong>
                      {safety.action === "block_swap_required"
                        ? "Защита суставов: нужна безопасная замена"
                        : safety.action === "swap_recommended"
                          ? "Защита суставов: лучше заменить движение"
                          : `Защита суставов: ×${Math.round(safety.loadMultiplier * 100)}% веса · темп ${safety.tempoPrescription ?? "3-1-1-0"} · RIR ${safety.targetRirFloor ?? 2}+`}
                    </strong>
                  </div>
                  {warmup ? (
                    <span className="wv-jg-warmup">
                      Разминка: {warmup.title} ({warmup.prescription})
                    </span>
                  ) : null}
                  {!readOnly && swaps.length > 0 ? (
                    <div className="wv-jg-swaps">
                      {swaps.map((sw) => {
                        const targetEx = exerciseById(sw.targetExerciseId);
                        if (!targetEx) return null;
                        return (
                          <button
                            key={sw.targetExerciseId}
                            type="button"
                            className="wv-jg-swap-btn"
                            onClick={() => {
                              const oldEx = exerciseForEntry(we);
                              const oldSpec = oldEx?.recording;
                              const swapped = ExerciseSwap.sets(
                                we.sets,
                                oldSpec?.loadMode,
                                oldSpec?.type,
                                targetEx,
                                [],
                                oldEx,
                              );
                              const targetMode = targetEx.recording.loadMode;
                              const nextSets = swapped.sets.map((s) => {
                                if (s.done || s.warmup) return s;
                                if (targetMode === "bodyweight") return { ...s, weight: 0 };
                                if (targetMode === "assisted_bodyweight") {
                                  return {
                                    ...s,
                                    weight: 0,
                                    assistanceKg:
                                      oldSpec?.loadMode === "assisted_bodyweight" && sw.estimatedWorkingWeightKg > 0
                                        ? sw.estimatedWorkingWeightKg
                                        : (s.assistanceKg ?? 0),
                                  };
                                }
                                return sw.estimatedWorkingWeightKg > 0
                                  ? { ...s, weight: sw.estimatedWorkingWeightKg }
                                  : s;
                              });
                              const renamed = ExerciseSwap.rename(we, targetEx);
                              onSetWorkout({
                                ...w,
                                exercises: w.exercises.map((item, idx) =>
                                  idx === ei ? { ...ExerciseSwap.entry(renamed, swapped.carried), sets: nextSets } : item,
                                ),
                              });
                            }}
                          >
                            Заменить → {targetEx.name}
                            {sw.estimatedWorkingWeightKg > 0 ? ` (${fmt(sw.estimatedWorkingWeightKg)} кг)` : ""}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })()}

            {renderDdpGoalLine(we, exercise, before, isLaidTopLift)}
            {renderIntraAutoregBar(we, ei, exercise, before, isLaidTopLift)}

            {cardGuidance ? (
              <LaidExerciseGuidanceBar
                accountId={accountId}
                guidance={cardGuidance}
                hasProgressionNote={!!we.progressionNote}
                targetSetsReps={
                  isLaidTopLift && activeLaidPlan
                    ? `1×${activeLaidPlan.heavy.reps} + ${activeLaidPlan.work.sets}×${activeLaidPlan.work.reps}`
                    : !timed && plannedRange
                      ? `${we.sets.filter((s) => !s.warmup).length} × ${plannedRange}`
                      : null
                }
                weightHint={laidWeightHint(we, exercise, before, isLaidTopLift)}
                auxProgression={auxProgression}
                topSetPlateWeightKg={topSetPlateWeightKg}
                onApplyAuxWeight={(nextKg) => {
                  const targetMin = we.repMin ?? we.sets.find((s) => !s.warmup)?.reps ?? 10;
                  onPatchExercise(ei, {
                    sets: we.sets.map((s) => {
                      if (s.warmup || s.done || s.droppedBy) return s;
                      if (s.laidV2?.plan) {
                        return LaidV2Log.mod(we, s, { loadKg: nextKg, reps: targetMin }, "adjusted");
                      }
                      return { ...LaidV2Log.withLoad(we, s, nextKg), reps: targetMin };
                    }),
                  });
                }}
              />
            ) : null}

            {we.progressionNote && !we.progressionNote.includes("правило программы") ? (
              <div className={`progression-banner${LaidDupPlan.hasPlanWeight(we) ? " laid-plan-banner" : ""}`}>
                <TrendingUp size={15} className="text-accent" aria-hidden="true" />
                <span>{we.progressionNote}</span>
              </div>
            ) : null}

            {!LaidDupPlan.hasPlanWeight(we) && before?.working && before.working.length > 0 && (
              <div className="exercise-autofill-bar">
                <button
                  type="button"
                  className="autofill-pill-btn repeat"
                  title={
                    deloadNow
                      ? `Заполнить рабочие подходы повторениями с прошлой тренировки. Вес разгрузочный: прошлый ${previousLabel(we, before.working[0])} → ${previousLabel(we, deloaded(we, before.working[0], 0))}`
                      : "Заполнить рабочие подходы весами и повторениями с прошлой тренировки"
                  }
                  onClick={() => {
                    const newSets = we.sets.map((s) => {
                      if (s.warmup || s.done || s.droppedBy) return s;
                      const setIndex = ExecutionIdentity.setIndex(we, s);
                      const prevW = deloaded(we, PreviousSets.pick(before.working, setIndex), setIndex);
                      if (!prevW) return s;
                      const patch = PreviousSets.patch(prevW, { timed, assistance });
                      if (s.laidV2?.plan) {
                        const cleanDetails = { ...s.laidV2 };
                        delete cleanDetails.rirSource;
                        const base = { ...s, ...patch, rir: null, laidV2: cleanDetails };
                        return LaidV2Log.mod(
                          we,
                          base,
                          { loadKg: LaidV2Log.load(we, base), ...(patch.reps !== undefined ? { reps: patch.reps } : {}) },
                          "adjusted",
                        );
                      }
                      return { ...s, ...patch };
                    });
                    onPatchExercise(ei, { sets: newSets });
                  }}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>
                    Повторить прошлые: {previousLabel(we, deloaded(we, before.working[0], 0))}
                    {deloadNow ? " · разгрузка" : ""}
                  </span>
                </button>

                {!noLoad && !assistance && !timed && !deloadNow && (
                  <button
                    type="button"
                    className="autofill-pill-btn progress"
                    title="Добавить +2.5 кг к рабочим подходам с прошлой тренировки (прогрессивная перегрузка)"
                    onClick={() => {
                      const newSets = we.sets.map((s) => {
                        if (s.warmup || s.done || s.droppedBy) return s;
                        const idx = ExecutionIdentity.setIndex(we, s);
                        const prevW = before.working[idx] || before.working[before.working.length - 1];
                        if (!prevW) return s;
                        const nextKg = Math.round((prevW.weight + 2.5) * 10) / 10;
                        if (s.laidV2?.plan) {
                          return LaidV2Log.mod(we, s, { loadKg: nextKg, reps: prevW.reps }, "adjusted");
                        }
                        return {
                          ...s,
                          weight: nextKg,
                          reps: prevW.reps,
                        };
                      });
                      onPatchExercise(ei, { sets: newSets });
                    }}
                  >
                    <TrendingUp size={13} aria-hidden="true" />
                    <span>+2.5 кг</span>
                  </button>
                )}
              </div>
            )}

            <div className="sets-table set-table">
              <div className="sets-header">
                <span>#</span>
                <span>Прошлый</span>
                <span>{heading}</span>
                <span>{timed ? "Сек" : spec.repsMode === "per_side" ? "Повт / ст." : "Повт"}</span>
                {timed ? (
                  <span>Км</span>
                ) : (
                  <button
                    type="button"
                    className="rir-help"
                    aria-expanded={rirHelp}
                    aria-label="RIR: что это"
                    onClick={onToggleRirHelp}
                  >
                    RIR
                  </button>
                )}
                <span className="set-check-heading">Готово</span>
              </div>

              {rirHelp && !timed && (
                <div className="rir-inline-note" onClick={(e) => e.stopPropagation()}>
                  <span>RIR — запас повторений до отказа (0 = отказ, 1–2 = тяжело, 3+ = с запасом).</span>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={onCloseRirHelp}
                    aria-label="Закрыть подсказку RIR"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>
              )}

              {we.sets.map((s, si) => renderSet(we, ei, si, false, s.warmup ? 0 : working++, quickControls))}
            </div>

            <div className="set-actions">
              <button
                type="button"
                className="add-set"
                disabled={we.sets.length >= 30}
                onClick={() => onAddSet(ei, false)}
              >
                <Plus size={15} aria-hidden="true" />
                <span>Подход</span>
              </button>
              {canWarmup ? (
                <button
                  type="button"
                  className="add-set warmup-add"
                  aria-label={
                    isLaidTopLift && !inDeload
                      ? "Добавить лесенку разминки под топ-сет"
                      : "Добавить 3 разминочных"
                  }
                  title={
                    isLaidTopLift && !inDeload
                      ? "Прогрессивная разминка под тяжёлый топ-сет (гриф → 50 % → 70 % → 82 % → 90 %)"
                      : "Три разминочных подхода: 40 / 60 / 80% рабочего веса — проверь и поправь"
                  }
                  onClick={() =>
                    onPatchExercise(ei, {
                      sets: [
                        ...(isLaidTopLift && !inDeload
                          ? new WarmupPlanner(we).createForTopSet(GymInventoryStore.read().barWeightKg)
                          : new WarmupPlanner(we).create()),
                        ...we.sets,
                      ],
                    })
                  }
                >
                  <Flame size={15} aria-hidden="true" />
                  <span>{isLaidTopLift && !inDeload ? "Разминка DUP" : "Разминка"}</span>
                </button>
              ) : null}
              <button
                type="button"
                className="add-set remove-last"
                disabled={we.sets.length <= 1}
                aria-label="Убрать последний подход"
                onClick={() => onUpdateDraft(WorkoutUndo.set(draft, ei))}
              >
                <Minus size={15} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </article>

      {we.supersetId &&
        w.exercises[ei + 1]?.supersetId === we.supersetId &&
        (() => {
          const pairRest =
            DeloadEngine.axialLoadMultiplier(exerciseForEntry(we)) >= 1.0 ||
            DeloadEngine.axialLoadMultiplier(exerciseForEntry(w.exercises[ei + 1])) >= 1.0
              ? 45
              : 15;
          return (
            <div className="superset-connector-strip">
              <div className="connector-line" />
              <span className="connector-tag">
                <Zap size={12} aria-hidden="true" />
                Суперсет · {pairRest} с на переход
              </span>
              <div className="connector-line" />
            </div>
          );
        })()}
    </Fragment>
  );
}
