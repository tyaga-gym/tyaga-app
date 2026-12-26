import type { ReactNode } from "react";
import { Flame, History, Pin, StickyNote, TrendingUp } from "lucide-react";
import { BiomechanicsProfileStore, type BiomechanicsProfile } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { ExerciseNotesStore } from "@tyaga-app/core/domain/ExerciseNotesStore";
import { GymInventoryStore } from "@tyaga-app/core/domain/GymInventory";
import { LaidDupPlan, type LaidDayPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import { LaidV2Log } from "@tyaga-app/core/domain/LaidV2Log";
import { toProgressionInventory } from "@tyaga-app/core/domain/ProgressionEngine";
import type { RoutinePeriodization } from "@tyaga-app/core/lib/types";
import { WarmupPlanner } from "@tyaga-app/core/domain/WarmupPlanner";
import { entryName, exerciseForEntry, type Exercise, type SetEntry, type WorkoutExercise } from "@tyaga-app/core/lib/model";
import LaidExerciseGuidanceBar from "../LaidExerciseGuidanceBar";
import Select from "../Select";
import {
  cardIdentityKey,
  UNILATERAL_SIDE_OPTIONS,
  type EditingNoteState,
  type LaidWeightHint,
} from "./workoutViewHelpers";

type Props = {
  entry: WorkoutExercise;
  selectedSet: SetEntry;
  jointNotice?: ReactNode;
  exerciseIndex: number;
  readOnly: boolean;
  accountId: string;
  notesRevision: number;
  editingNote: EditingNoteState | null;
  biomechanicsProfile: BiomechanicsProfile;
  inDeload: boolean;
  activeLaidPlan: LaidDayPlan | null;
  activeLaidPeriodization?: RoutinePeriodization;
  previous: Map<string, { working: SetEntry[]; warmup: SetEntry[] }>;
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
  onOpenHistory: (ei: number, entry: WorkoutExercise) => void;
  onSetEditingNote: (next: EditingNoteState | null | ((cur: EditingNoteState | null) => EditingNoteState | null)) => void;
  onSavePinnedNote: () => void;
  onPatchExercise: (ei: number, patch: Partial<WorkoutExercise>) => void;
  onSelectGymSet: (setId: string | null) => void;
};

/** Context strip inside Focus/Gym Mode: history, pinned note, biomechanics cue, DUP/DDP guidance, smart warmup. */
export function WorkoutGymExtras({
  entry,
  selectedSet,
  jointNotice,
  exerciseIndex,
  readOnly,
  accountId,
  notesRevision,
  editingNote,
  biomechanicsProfile,
  inDeload,
  activeLaidPlan,
  activeLaidPeriodization,
  previous,
  laidWeightHint,
  renderDdpGoalLine,
  renderIntraAutoregBar,
  onOpenHistory,
  onSetEditingNote,
  onSavePinnedNote,
  onPatchExercise,
  onSelectGymSet,
}: Props) {
  const exDef = exerciseForEntry(entry);
  const isLaidTopLift = !!activeLaidPlan && entry.exerciseId === activeLaidPlan.liftExerciseId;
  const gymGuidance =
    activeLaidPlan && activeLaidPeriodization
      ? LaidDupPlan.exerciseGuidance(
          activeLaidPeriodization.day,
          entry.exerciseId,
          activeLaidPlan,
          activeLaidPeriodization.substitutions,
          { deload: inDeload },
        )
      : null;
  const gymBefore =
    ExecutionIdentity.split(entry).length === 1 ? previous.get(ExecutionIdentity.key(entry)) : undefined;
  const inv = GymInventoryStore.read(accountId);
  const rawGymAuxProg =
    activeLaidPlan && !inDeload && !isLaidTopLift && gymBefore?.working?.length
      ? LaidDupPlan.auxProgressionHint(entry, gymBefore.working, toProgressionInventory(inv))
      : null;
  const gymAssistance = exDef?.recording.loadMode === "assisted_bodyweight";
  const gymUndoneWork = entry.sets.filter((s) => !s.warmup && !s.done && !s.droppedBy);
  const gymAuxProg =
    rawGymAuxProg?.kind === "raise_weight" &&
    rawGymAuxProg.suggestedWeightKg !== undefined &&
    gymUndoneWork.length > 0 &&
    gymUndoneWork.every((s) => {
      const curLoad = LaidV2Log.load(entry, s);
      return gymAssistance
        ? curLoad > 0 && curLoad <= rawGymAuxProg.suggestedWeightKg!
        : curLoad >= rawGymAuxProg.suggestedWeightKg!;
    })
      ? null
      : rawGymAuxProg;
  const gymTopWeight =
    isLaidTopLift && exDef?.recording.loadMode === "total_external"
      ? (entry.sets.find((s) => !s.warmup && s.weight > 0)?.weight ?? null)
      : null;
  const gymWorkSets = entry.sets.filter((s) => !s.warmup);
  const gymTargetReps =
    isLaidTopLift && activeLaidPlan
      ? `1×${activeLaidPlan.heavy.reps} + ${activeLaidPlan.work.sets}×${activeLaidPlan.work.reps}`
      : entry.repMin !== undefined && entry.repMax !== undefined
        ? `${gymWorkSets.length} × ${entry.repMin === entry.repMax ? entry.repMin : `${entry.repMin}–${entry.repMax}`}`
        : null;
  const gymWeightHint = laidWeightHint(entry, exDef, gymBefore, isLaidTopLift);
  const gymWarmups = !entry.sets.some((s) => s.warmup)
    ? isLaidTopLift && !inDeload
      ? new WarmupPlanner(entry).createForTopSet(inv.barWeightKg)
      : new WarmupPlanner(entry).create()
    : [];
  const gymCue = BiomechanicsProfileStore.workoutCue(exDef, biomechanicsProfile, entry, selectedSet);
  const gymPinnedNote = (() => {
    void notesRevision;
    return ExerciseNotesStore.get(entry.exerciseId, accountId, entry.machineInstanceId);
  })();
  const gymNoteKey = cardIdentityKey(entry, exerciseIndex);
  const isEditingGymNote = editingNote?.key === gymNoteKey;
  const gymDdpLine = exDef ? renderDdpGoalLine(entry, exDef, gymBefore, isLaidTopLift) : null;
  const gymAutoregBar = exDef ? renderIntraAutoregBar(entry, exerciseIndex, exDef, gymBefore, isLaidTopLift) : null;

  return (
    <div className="gym-guidance-stack">
      <div className="gym-utility-row">
        <button
          type="button"
          className="gym-utility-btn"
          onClick={() => onOpenHistory(exerciseIndex, entry)}
        >
          <History size={14} aria-hidden="true" />
          <span>История</span>
        </button>
        <button
          type="button"
          className={`gym-utility-btn${gymPinnedNote ? " is-active" : ""}`}
          onClick={() =>
            onSetEditingNote(
              isEditingGymNote
                ? null
                : {
                    key: gymNoteKey,
                    exerciseId: entry.exerciseId,
                    machineInstanceId: entry.machineInstanceId,
                    name: entryName(entry),
                    value: gymPinnedNote,
                  },
            )
          }
        >
          <StickyNote size={14} aria-hidden="true" />
          <span>{gymPinnedNote ? "Изменить заметку" : "Заметка"}</span>
        </button>
        {gymWarmups.length > 0 ? (
          <button
            type="button"
            className="gym-utility-btn gym-smart-warmup-btn"
            onClick={() => {
              onPatchExercise(exerciseIndex, { sets: [...gymWarmups, ...entry.sets] });
              onSelectGymSet(gymWarmups[0].id);
            }}
          >
            <Flame size={14} aria-hidden="true" />
            <span>
              {isLaidTopLift && !inDeload
                ? `Разминка под топ-сет (${gymWarmups.length})`
                : `Разминка (${gymWarmups.length})`}
            </span>
          </button>
        ) : null}
      </div>

      {isEditingGymNote ? (
        <div className="pinned-note-editor">
          <input
            type="text"
            maxLength={300}
            placeholder="Сиденье, высота блока, хват…"
            aria-label={`Закреплённая заметка: ${entryName(entry)}`}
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
      ) : gymPinnedNote ? (
        <button
          type="button"
          className="exercise-pinned-note"
          onClick={() =>
            onSetEditingNote({
              key: gymNoteKey,
              exerciseId: entry.exerciseId,
              machineInstanceId: entry.machineInstanceId,
              name: entryName(entry),
              value: gymPinnedNote,
            })
          }
        >
          <Pin size={13} aria-hidden="true" />
          <span>{gymPinnedNote}</span>
        </button>
      ) : null}

      {jointNotice}
      {gymCue ? <p className="lever-cue">{gymCue}</p> : null}

      {!readOnly && exDef?.recording.laterality === "unilateral" ? (
        <div className="unilateral-sides-row">
          <span className="unilateral-sides-label">Стороны</span>
          <Select
            aria-label="Выполненные стороны"
            value={entry.performedSides ?? "both"}
            options={UNILATERAL_SIDE_OPTIONS}
            onChange={(val) =>
              onPatchExercise(exerciseIndex, {
                performedSides: val as WorkoutExercise["performedSides"],
              })
            }
          />
        </div>
      ) : null}

      {gymDdpLine}
      {gymAutoregBar}

      {gymGuidance ? (
        <LaidExerciseGuidanceBar
          accountId={accountId}
          guidance={gymGuidance}
          hasProgressionNote={!!entry.progressionNote}
          targetSetsReps={gymTargetReps}
          weightHint={gymWeightHint}
          auxProgression={gymAuxProg}
          topSetPlateWeightKg={gymTopWeight}
          onApplyAuxWeight={(nextKg) => {
            const targetMin = entry.repMin ?? entry.sets.find((s) => !s.warmup)?.reps ?? 10;
            onPatchExercise(exerciseIndex, {
              sets: entry.sets.map((s) => {
                if (s.warmup || s.done || s.droppedBy) return s;
                if (s.laidV2?.plan) {
                  return LaidV2Log.mod(entry, s, { loadKg: nextKg, reps: targetMin }, "adjusted");
                }
                return { ...LaidV2Log.withLoad(entry, s, nextKg), reps: targetMin };
              }),
            });
          }}
        />
      ) : null}

      {entry.progressionNote && !entry.progressionNote.includes("правило программы") ? (
        <div className={`progression-banner${LaidDupPlan.hasPlanWeight(entry) ? " laid-plan-banner" : ""}`}>
          <TrendingUp size={15} className="text-accent" aria-hidden="true" />
          <span>{entry.progressionNote}</span>
        </div>
      ) : null}
    </div>
  );
}
