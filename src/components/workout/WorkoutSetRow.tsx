import { useState, type MutableRefObject, type ReactNode } from "react";
import { GymSetFields } from "./GymSetFields";
import { GymQuickActions } from "./GymQuickActions";
import { readGymActions, writeGymActions } from "./gymActionSettings";
import { m } from "motion/react";
import { Trophy } from "lucide-react";
import { LAID_V2_WAVE_RIR } from "@tyaga-app/core/domain/laidDupData";
import { DELOAD_PRESETS, type DeloadMode } from "@tyaga-app/core/domain/DeloadEngine";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { GymInventoryStore } from "@tyaga-app/core/domain/GymInventory";
import { LaidDupPlan, type LaidDayPlan } from "@tyaga-app/core/domain/LaidDupPlan";
import type { RoutinePeriodization } from "@tyaga-app/core/lib/types";
import { LaidV2Log } from "@tyaga-app/core/domain/LaidV2Log";
import { LaidV2Review } from "@tyaga-app/core/domain/LaidV2Review";
import type { LivePrDetector } from "@tyaga-app/core/domain/LivePrDetector";
import { PreviousSets } from "@tyaga-app/core/domain/PreviousSets";
import { equipmentStepKg, toProgressionInventory } from "@tyaga-app/core/domain/ProgressionEngine";
import { SetCompleteness, type MissingField } from "@tyaga-app/core/domain/SetCompleteness";
import type { WorkoutFlow, WorkoutSetPosition } from "@tyaga-app/core/domain/WorkoutFlow";
import {
  entryName,
  exerciseForEntry,
  fmt,
  recordingLabel,
  recordsLoadedPlates,
  type SetEntry,
  type Workout,
  type WorkoutExercise,
} from "@tyaga-app/core/lib/model";
import { ClearableNumberInput } from "../ClearableNumberInput";
import { cycleSetKind, previousLabel, wrapSafe } from "./workoutViewHelpers";

const setCheckFeedback = {
  idle: { pathLength: 1 },
  complete: { pathLength: [0, 1] },
};

export type WorkoutSetRowProps = {
  entry: WorkoutExercise;
  exerciseIndex: number;
  setIndex: number;
  kindIndex: number;
  gym: boolean;
  workout: Workout;
  history: Workout[];
  accountId: string;
  flow: WorkoutFlow;
  previous: Map<string, { working: SetEntry[]; warmup: SetEntry[] }>;
  prDetector: LivePrDetector;
  activeSetKey: string | null;
  gymSetId: string | null;
  needs: { setId: string; field: MissingField } | null;
  hintPrefix: string;
  reducedMotion: boolean | null;
  liveV2: boolean;
  showMeasuredStart?: boolean;
  goal?: ReactNode;
  failedMark?: boolean;
  repeatRir?: boolean;
  nextV2RestSet?: WorkoutSetPosition;
  inDeload: boolean;
  deloadNow?: DeloadMode;
  periodicDeloadRir: number | null;
  activeLaidPlan: LaidDayPlan | null;
  activeLaidPeriodization?: RoutinePeriodization;
  lastGymMark: MutableRefObject<HTMLButtonElement | null>;
  deloaded: (
    entry: WorkoutExercise,
    previous: SetEntry | undefined,
    index: number,
    warmup?: boolean,
    set?: SetEntry,
  ) => SetEntry | undefined;
  fieldProps: (ei: number, si: number) => {
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => void;
    onMouseUp: (e: React.MouseEvent<HTMLInputElement>) => void;
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
    onClick: (e: React.MouseEvent) => void;
  };
  onActivateSet: (setId: string | null) => void;
  onNeeds: (next: { setId: string; field: MissingField } | null) => void;
  onSelectGymSet: (setId: string | null) => void;
  onChangeSet: (
    ei: number,
    si: number,
    patch: Partial<SetEntry>,
    propagate?: boolean,
    rirCopied?: boolean,
  ) => WorkoutSetPosition | undefined | false;
  onBeginV2Set: (ei: number, si: number) => void;
  onBumpWeight: (ei: number, si: number, delta: number) => void;
  onBumpReps: (ei: number, si: number, delta: number) => void;
  quickControls?: ReactNode;
};

/** Renders a single set row in List Mode or the hero active-set instrument in Focus/Gym Mode. */
export function WorkoutSetRow({
  entry,
  exerciseIndex: ei,
  setIndex: si,
  kindIndex,
  gym,
  workout: w,
  history,
  accountId,
  flow,
  previous,
  prDetector,
  activeSetKey,
  gymSetId,
  needs,
  hintPrefix,
  reducedMotion,
  liveV2,
  showMeasuredStart,
  goal,
  failedMark,
  repeatRir = false,
  nextV2RestSet,
  inDeload,
  deloadNow,
  periodicDeloadRir,
  activeLaidPlan,
  activeLaidPeriodization,
  lastGymMark,
  deloaded,
  fieldProps,
  onActivateSet,
  onNeeds,
  onSelectGymSet,
  onChangeSet,
  onBeginV2Set,
  onBumpWeight,
  onBumpReps,
  quickControls,
}: WorkoutSetRowProps) {
  const [gymActions, setGymActions] = useState(readGymActions);
  const set = entry.sets[si];
  if (set.droppedBy === "stop_set") {
    return (
      <div key={gym ? undefined : set.id} className="v2-set-context set-dropped-stop-set" role="status">
        <span>Подход {kindIndex + 1} снят (Stop-Set)</span>
      </div>
    );
  }

  const exercise = exerciseForEntry(entry)!;
  const spec = exercise.recording;
  const timed = spec.type === "duration";
  const assistance = spec.loadMode === "assisted_bodyweight";
  const noLoad = spec.loadMode === "bodyweight";
  const perSide = !timed && spec.repsMode === "per_side";
  const name = `${entryName(entry)}, подход ${si + 1}`;

  const comparable = previous.get(ExecutionIdentity.key(entry, set));
  const comparableIndex = ExecutionIdentity.setIndex(entry, set);
  const last = (set.warmup ? comparable?.warmup : comparable?.working)?.[comparableIndex];
  const lastText = previousLabel(entry, last);
  const fromLast = deloaded(entry, last, comparableIndex, set.warmup, set);
  const shownPrevText = deloadNow && fromLast ? previousLabel(entry, fromLast) : lastText;

  const isActive = !gym && activeSetKey === set.id;
  const isLaidTopSet = !gym && !set.warmup && kindIndex === 0 && LaidDupPlan.hasPlanWeight(entry);
  const laidGuidance =
    activeLaidPlan && activeLaidPeriodization
      ? LaidDupPlan.exerciseGuidance(
          activeLaidPeriodization.day,
          entry.exerciseId,
          activeLaidPlan,
          activeLaidPeriodization.substitutions,
          { deload: inDeload },
        )
      : null;

  const target = LaidV2Log.target(set);
  const showStart =
    liveV2 &&
    !set.done &&
    (gym || isActive || nextV2RestSet?.set.id === set.id || flow.current(null)?.set.id === set.id);
  const original = set.laidV2?.plan;
  const wave = original && LAID_V2_WAVE_RIR[original.wave];
  const reserveLabel =
    wave && target && original.mode === "normal" && !original.effective && original.role === "top" && target.rir === wave.heavyTarget
      ? wave.heavyLabel
      : wave && target && original.mode === "normal" && !original.effective && original.role === "backoff" && target.rir === wave.workTarget
        ? wave.workLabel
        : String(target?.rir).replace(".", ",");
  const startedRest = set.laidV2?.startedAt ? LaidV2Log.restClass(set) : undefined;
  const observed =
    showStart && target && (!startedRest || startedRest === "normal")
      ? LaidV2Review.observedRange(history, entry, set, w.date)
      : null;

  const rirPlaceholder = target
    ? reserveLabel
    : set.warmup
      ? "—"
      : inDeload
        ? String(periodicDeloadRir ?? (deloadNow ? DELOAD_PRESETS[deloadNow].targetRir : 4))
        : laidGuidance
          ? laidGuidance.role === "lift" && activeLaidPlan?.prescriptionMode === "percent_1rm"
            ? kindIndex === 0
              ? activeLaidPlan.position.wave === 3
                ? "1"
                : "1–2"
              : "2–3"
            : laidGuidance.rirPlaceholder
          : "—";

  const missing =
    needs?.setId === set.id && SetCompleteness.missing(exercise, set) === needs.field
      ? needs.field
      : null;
  const hintId = `${hintPrefix}-${ei}-${si}`;
  const invalid = (field: MissingField) => ({
    "aria-invalid": missing === field || undefined,
    "aria-describedby": missing === field ? hintId : undefined,
    "data-set-field": field,
  });

  const record = (row: HTMLElement) => {
    if (!set.done) {
      const missingField = SetCompleteness.missing(exercise, set);
      if (missingField) {
        onNeeds({ setId: set.id, field: missingField });
        row.querySelector<HTMLInputElement>(`[data-set-field="${missingField}"]`)?.focus();
        return false;
      }
    }
    onNeeds(null);
    const next = onChangeSet(ei, si, { done: !set.done });
    if (next === false) return false;
    if (!set.done && !gym) onActivateSet(null);
    if (!set.done && (gym || gymSetId === set.id)) onSelectGymSet(next?.set.id ?? set.id);
    return true;
  };
  const inventory = toProgressionInventory(GymInventoryStore.read(accountId));
  const weightStep = equipmentStepKg(set.weight || inventory.barbellWeightKg, spec.loadMode, inventory);
  const shift = (field: MissingField, delta: number) => {
    if (field === "weight" || field === "assistance") onBumpWeight(ei, si, delta);
    else if (field === "reps" || field === "duration") onBumpReps(ei, si, delta);
    else if (field === "rir") onChangeSet(ei, si, { rir: Math.max(0, Math.min(10, (set.rir ?? 0) + delta)) });
    else if (field === "distance") onChangeSet(ei, si, { distanceKm: Math.max(0, Math.round(((set.distanceKm ?? 0) + delta) * 100) / 100) });
  };

  const wrapField = (label: string, input: ReactNode) =>
    gym ? (
      <label className="gym-field-cell">
        <span>{label}</span>
        {input}
      </label>
    ) : (
      input
    );

  const loadLabel = assistance
    ? "Помощь, кг"
    : spec.loadMode === "per_implement"
      ? "На гантель, кг"
      : spec.loadMode === "added_bodyweight"
        ? "Доп. вес, кг"
        : recordsLoadedPlates(exercise.id)
          ? "Блины, кг"
          : spec.loadMode === "machine_stack"
            ? "Стек, кг"
            : "Вес, кг";

  const plannedRange =
    entry.repMin !== undefined && entry.repMax !== undefined
      ? entry.repMin === entry.repMax
        ? String(entry.repMin)
        : `${entry.repMin}–${entry.repMax}`
      : "—";

  const priorLoad = fromLast ?? last;
  const suggestedLoad = assistance ? priorLoad?.assistanceKg : priorLoad?.weight;

  const fields = (
    <>
      {noLoad ? (
        gym ? null : (
          <span className="no-load-value" aria-label="Без внешнего веса">
            —
          </span>
        )
      ) : (
        wrapField(
          loadLabel,
          <ClearableNumberInput
            key={`${set.id}-${assistance ? "assistance" : "weight"}`}
            aria-label={`${name}, ${assistance ? "помощь" : "вес"}`}
            title={recordingLabel(entry)}
            min="0"
            max="1000"
            step="0.5"
            inputMode="decimal"
            value={assistance ? set.assistanceKg : set.weight}
            emptyValue={assistance ? undefined : 0}
            zeroAsEmpty={!assistance}
            placeholder={suggestedLoad !== undefined && suggestedLoad > 0 ? String(suggestedLoad) : undefined}
            {...invalid("weight")}
            {...fieldProps(ei, si)}
            onValueChange={(next) => {
              onChangeSet(
                ei,
                si,
                assistance ? { assistanceKg: next ?? undefined, weight: 0 } : { weight: next ?? 0 },
                true,
              );
            }}
          />,
        )
      )}
      {wrapField(
        timed ? "Секунды" : perSide ? "Повторы на сторону" : "Повторы",
        <ClearableNumberInput
          key={`${set.id}-${timed ? "duration" : "reps"}`}
          aria-label={`${name}, ${timed ? "секунды" : "повторы"}${perSide ? " на сторону" : ""}`}
          min="1"
          max={timed ? "86400" : "200"}
          inputMode="numeric"
          value={timed ? set.durationSeconds : set.reps}
          emptyValue={timed ? undefined : 0}
          zeroAsEmpty
          placeholder={
            timed
              ? last?.durationSeconds
                ? String(last.durationSeconds)
                : undefined
              : last && last.reps > 0
                ? String(last.reps)
                : plannedRange
          }
          {...invalid(timed ? "duration" : "reps")}
          {...fieldProps(ei, si)}
          onValueChange={(next) => {
            onChangeSet(
              ei,
              si,
              timed ? { durationSeconds: next ?? undefined, reps: 1 } : { reps: next ?? 0 },
              true,
            );
          }}
        />,
      )}
      {wrapField(
        timed ? "Дистанция, км" : "RIR",
        <ClearableNumberInput
          key={`${set.id}-${timed ? "distance" : "rir"}`}
          aria-label={`${name}, ${timed ? "дистанция, км" : "RIR"}`}
          min="0"
          max={timed ? "1000" : "10"}
          step={timed ? "0.01" : "0.5"}
          inputMode="decimal"
          value={timed ? set.distanceKm : set.rir}
          emptyValue={timed ? undefined : null}
          data-set-field={timed ? "distance" : "rir"}
          placeholder={timed ? "—" : rirPlaceholder}
          {...fieldProps(ei, si)}
          onValueChange={(next) =>
            onChangeSet(ei, si, timed ? { distanceKm: next ?? undefined } : { rir: next ?? null }, true)
          }
        />,
      )}
    </>
  );

  const toggleLabel = set.done ? "Снять отметку" : "Отметить выполненным";
  const prHit = prDetector.checkSet(entry, set);

  return (
    <div key={gym ? undefined : set.id} className={gym ? "gym-set-editor" : "set-row-wrapper"}>
      <div
        data-exercise-id={entry.exerciseId}
        data-set-id={set.id}
        data-testid={gym ? undefined : "set-row"}
        tabIndex={gym ? undefined : 0}
        aria-expanded={gym ? undefined : isActive}
        className={
          gym
            ? "gym-set-row"
            : `set-row${set.done ? " done" : ""}${isActive ? " row-active" : ""}${isLaidTopSet ? " laid-top-set" : ""}`
        }
        onClick={gym ? undefined : () => onActivateSet(isActive ? null : set.id)}
        onKeyDown={
          gym
            ? undefined
            : (event) => {
                if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  onActivateSet(isActive ? null : set.id);
                }
              }
        }
      >
        {!gym && (
          <button
            type="button"
            className={`set-kind ${set.kind || (set.warmup ? "warmup" : "normal")}`}
            title={
              set.kind === "reactivation"
                ? "Реактивационный подход (после долгой паузы)"
                : "Тип подхода (обычный, разминка, дропсет, мио-повторы)"
            }
            aria-label={`Подход ${si + 1}: ${
              set.kind === "reactivation"
                ? "реактивационный"
                : set.kind || (set.warmup ? "разминочный" : "рабочий")
            }. Нажми для переключения`}
            onClick={(event) => {
              event.stopPropagation();
              onChangeSet(ei, si, cycleSetKind(set));
            }}
          >
            {set.kind === "reactivation"
              ? "Р*"
              : set.kind === "dropset"
                ? "D"
                : set.kind === "myorep"
                  ? "M"
                  : set.warmup
                    ? "Р"
                    : kindIndex + 1}
          </button>
        )}
        {(!gym || last) && (
          <button
            type="button"
            className="set-previous"
            disabled={!fromLast}
            aria-label={
              last
                ? `Подставить прошлый результат: ${lastText}${deloadNow ? ` (в разгрузку — ${previousLabel(entry, fromLast)})` : ""}`
                : "Прошлого результата нет"
            }
            onClick={(event) => {
              event.stopPropagation();
              if (fromLast) onChangeSet(ei, si, PreviousSets.patch(fromLast, { timed, assistance }), true, true);
            }}
          >
            {gym ? `Прошлый: ${shownPrevText}` : wrapSafe(shownPrevText)}
          </button>
        )}
        {gym ? <GymSetFields done={set.done} timed={timed} weightStep={gymActions.weightStep ?? weightStep} repsStep={timed ? gymActions.timeStep : gymActions.repStep}
          onShift={shift} onRecord={row => set.done || record(row)}>{fields}</GymSetFields> : fields}
        <button
          type="button"
          className={gym ? `button ${set.done ? "secondary" : "primary"} gym-set-check` : "set-check"}
          aria-label={`${toggleLabel}: ${name}`}
          onMouseDown={gym ? event => {
            // Скрытие панели клавиатуры не должно сдвигать кнопку до click.
            if (document.activeElement instanceof HTMLInputElement) event.preventDefault();
          } : undefined}
          aria-pressed={set.done}
          onClick={(event) => {
            event.stopPropagation();
            if (gym && event.detail > 1 && lastGymMark.current === event.currentTarget) return;
            if (gym) lastGymMark.current = event.currentTarget;
            const row = event.currentTarget.closest<HTMLElement>(".set-row, .gym-set-row");
            if (row) record(row);
          }}
        >
          <svg
            className="set-check-feedback"
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <m.path
              d="M4 12l5 5L20 6"
              initial={false}
              variants={setCheckFeedback}
              animate={set.done && !reducedMotion ? "complete" : "idle"}
              transition={{ duration: reducedMotion ? 0 : 0.18, ease: "easeOut" }}
            />
          </svg>
          {gym && <span>{toggleLabel}</span>}
        </button>
      </div>

      {failedMark && <div className="inline-error" role="alert">
        Не удалось записать подход.
        <button type="button" className="button secondary" onClick={event => {
          const row = event.currentTarget.parentElement?.previousElementSibling;
          if (row instanceof HTMLElement) record(row);
        }}>{set.done ? "Повторить снятие отметки" : "Повторить запись подхода"}</button>
      </div>}
      {prHit ? (
        <div
          className="live-pr-badge"
          role="status"
          title={`Прежний рекорд e1RM: ${fmt(prHit.previousBest)} кг (+${fmt(prHit.deltaKg)} кг)`}
        >
          <Trophy size={13} aria-hidden="true" />
          <span>
            PR · e1RM {fmt(prHit.e1rm)} кг (+{fmt(prHit.deltaKg)})
          </span>
        </div>
      ) : null}

      {gym && <GymQuickActions settings={gymActions}
        onChange={value => { setGymActions(value); writeGymActions(value); }}
        equipmentStep={weightStep} loadLabel={noLoad ? undefined : assistance ? "Помощь" : "Вес"}
        timed={timed} repeatRir={repeatRir} rir={set.rir}
        onWeight={delta => onBumpWeight(ei, si, delta)} onReps={delta => onBumpReps(ei, si, delta)}
        onRir={rir => onChangeSet(ei, si, { rir }, true)} />}

      {goal}
      {(showStart || showMeasuredStart) && (
        <div className="v2-set-context">
          {set.laidV2?.startedAt ? (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                onChangeSet(ei, si, { laidV2: liveV2 ? { ...set.laidV2, startedAt: undefined, rest: undefined } : undefined });
              }}
            >
              Отменить начало
            </button>
          ) : (
            <button
              type="button"
              className="button secondary"
              aria-label={`Начать подход: ${name}`}
              onClick={() => onBeginV2Set(ei, si)}
            >
              Начать подход
            </button>
          )}
          {showMeasuredStart && <span>{set.laidV2?.startedAt ? "Подход начат. Нажми ✓ после выполнения." : "Для замера отдыха нажми в начале подхода."}</span>}
          {target && (
            <span>
              Цель: {target.min === target.max ? target.reps : `${target.min}–${target.max}`} повт. · RIR {reserveLabel}
            </span>
          )}
          {target &&
            set.laidV2?.plan?.role === "top" &&
            !set.laidV2.startedAt &&
            !entry.sets.some((s) => s.warmup && s.done && s.laidV2?.endedAt) && (
              <span>Для нового ТМ нужны отметка окончания разминки и старт топ-сета после паузы.</span>
            )}
          {observed && (
            <span>
              При плановой паузе: {observed[0] === observed[1] ? observed[0] : observed.join("–")} повт. по истории
            </span>
          )}
          {startedRest === "short" && target && <span>Пауза короче плана. Не добирай повторы ценой RIR.</span>}
        </div>
      )}

      {liveV2 && set.done && target && (
        <div className="v2-set-context">
          {set.laidV2?.rest?.source === "measured" ? (
            <span>
              Пауза: {LaidV2Log.restClass(set) === "unknown" ? "несопоставима" : `${LaidV2Log.measuredSeconds(set)} с`}
            </span>
          ) : (
            <label>
              Пауза{" "}
              <select
                aria-label={`Фактическая пауза: ${name}`}
                value={set.laidV2?.rest?.source === "manual" ? set.laidV2.rest.category : ""}
                onChange={(ev) => {
                  const category = ev.target.value;
                  const rest: NonNullable<SetEntry["laidV2"]>["rest"] =
                    category === "short" || category === "normal" || category === "long"
                      ? { source: "manual", category }
                      : undefined;
                  onChangeSet(ei, si, { laidV2: { ...set.laidV2, rest } });
                }}
              >
                <option value="">Не знаю</option>
                <option value="short">Короче плана</option>
                <option value="normal">Как в плане</option>
                <option value="long">Дольше плана</option>
              </select>
            </label>
          )}
          {set.laidV2?.plan?.role === "top" && (
            <label>
              RIR (опц.){" "}
              <select
                aria-label={`Фактический RIR топ-сета: ${name}`}
                value={LaidV2Log.actualRir(set) ?? ""}
                onChange={(ev) => {
                  const raw = ev.target.value;
                  onChangeSet(ei, si, { rir: raw === "" ? null : Number(raw) });
                }}
              >
                <option value="">Не указывать</option>
                {[0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5].map((r) => (
                  <option key={r} value={String(r)}>
                    {String(r).replace(".", ",")}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {missing && (
        <p id={hintId} className="set-hint" role="alert">
          {SetCompleteness.message(missing)}
        </p>
      )}
      {isActive ? quickControls : null}
    </div>
  );
}
