import { Suspense, useMemo, useState } from "react";
import { CalendarDays, Clock3, Dumbbell, Layers3, Trash2, Trophy } from "lucide-react";
import Modal from "./Modal";
import SessionInsights from "./SessionInsights";
import SessionProgress from "./SessionProgress";
import { JournalMechanics } from "./MuscleLengthMap";
import { AppleHealthPanel } from "./chunks";
import { phaseNote } from "@tyaga-app/core/domain/PhaseMovement";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { recordedTechnique, techniqueNote } from "@tyaga-app/core/domain/SetTechnique";
import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import { HistoryInsights, type ExerciseInsight } from "@tyaga-app/core/domain/HistoryInsights";
import { AnalyticsFacts } from "@tyaga-app/core/domain/AnalyticsFacts";
import { SessionTelemetry } from "@tyaga-app/core/domain/SessionTelemetry";
import { VolumeLabel } from "@tyaga-app/core/domain/VolumeLabel";
import { api, ApiError } from "../services/ApiClient";
import {
  entryName,
  exerciseForEntry,
  fmt,
  legacyMuscleLoad,
  localDate,
  recordedLoad,
  recordingLabel,
  recordingNote,
  type Settings,
  type Workout,
  type WorkoutExercise,
} from "@tyaga-app/core/lib/model";
import type { AccountProfile } from "@tyaga-app/core/lib/account";

/** «пн, 9 ноября» и «сб, 20 декабря 2025» для записи не текущего года. */
const dateLabel = (date: string, currentYear: string) => {
  const day = new Date(date + "T12:00:00").toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    ...(date.slice(0, 4) !== currentYear ? { year: "numeric" } : {}),
  });
  return `${HistoryInsights.weekday(date)}, ${day.replace(/\s?г\.$/, "")}`;
};

/** «+2,5 кг», «−1 подх.», «±0» — разница с прошлым разом. */
const signed = (value: number, unit: string) => {
  if (Math.abs(value) < 0.05) return "±0";
  return `${value > 0 ? "+" : "−"}${fmt(Math.abs(value))}${unit ? ` ${unit}` : ""}`;
};
const tonnageDelta = (kg: number) =>
  Math.abs(kg) >= 1000 ? signed(Math.round(kg / 100) / 10, "т") : signed(Math.round(kg), "кг");
const tone = (value: number) => (Math.abs(value) < 0.05 ? "is-flat" : value > 0 ? "is-up" : "is-down");

/** Описание записи подхода: снаряд, стороны, замечания — как в сохранённой тренировке. */
function entryNote(e: WorkoutExercise) {
  const sides = e.performedSides
    ? e.performedSides === "both" ? "обе стороны" : e.performedSides === "left" ? "левая сторона" : "правая сторона"
    : "";
  return [
    recordingNote(e),
    e.machineSnapshot ? e.machineSnapshot.nickname : e.equipmentNote ?? "",
    sides,
  ].filter(Boolean).join(" · ");
}

/** Подход: сторона, амплитуда, вес/время и RIR. */
function SetLine({ entry, set, n, best, isSource }: {
  entry: WorkoutExercise;
  set: WorkoutExercise["sets"][number];
  n: number;
  best: boolean;
  isSource: boolean;
}) {
  const exercise = exerciseForEntry(entry);
  const spec = exercise?.recording;
  const timed = AnalyticsFacts.isTimed(set, exercise);
  const execution = ExecutionIdentity.profile(entry, set);
  const rom = execution?.rom;
  const technique = !timed && recordedTechnique(exercise, execution);
  const phase = phaseNote(entry, set);
  return (
    <span
      className={`detail-set${set.warmup ? " is-warmup" : ""}${best ? " is-best" : ""}${isSource ? " is-detector-source" : ""}`}
      {...(isSource ? {
        role: "group", "aria-label": `Исходный подход: ${entryName(entry)}`, tabIndex: -1, "data-autofocus": true,
      } : {})}
      title={best ? "Лучший подход по расчётному 1ПМ" : undefined}
    >
      <i className="detail-set-n" aria-hidden="true">{set.warmup ? "Р" : n}</i>
      <span className="detail-set-body">
        {set.warmup ? <span className="sr-only">Разминка · </span> : ""}
        {set.performedSides ? `${set.performedSides === "both" ? "обе стороны" : set.performedSides === "left" ? "левая" : "правая"} · ` : ""}
        {rom && !timed ? `${ExecutionIdentity.romLabels[rom]} · ` : ""}
        <b>
          {timed ? (
            `${set.durationSeconds} с`
          ) : (
            <>
              {spec?.loadMode === "bodyweight"
                ? "Без веса"
                : `${fmt(recordedLoad(entry, set))} ${recordingLabel(entry)}`}{" "}
              × {set.reps}
              {spec?.repsMode === "per_side" ? " / сторону" : ""}
            </>
          )}
        </b>
        {technique && <small>{techniqueNote(technique)}</small>}
        {phase && <small>Усилие: {phase}</small>}
        {!timed ? (
          <small>RIR {set.rir ?? "—"}</small>
        ) : set.distanceKm !== undefined ? (
          <small>{set.distanceKm} км</small>
        ) : null}
      </span>
    </span>
  );
}

function ExerciseScore({ insight }: { insight: ExerciseInsight }) {
  if (!insight.best) return null;
  const delta = insight.previousBest !== null ? insight.best.e1rm - insight.previousBest : null;
  return (
    <div className="detail-exercise-score">
      <span className="detail-e1rm" title="Расчётный 1ПМ лучшего рабочего подхода (Anchored Exponential)">
        1ПМ ≈ <b>{fmt(Math.round(insight.best.e1rm * 2) / 2)}</b> кг
      </span>
      {insight.record ? (
        <span className="record-badge">
          <Trophy size={12} aria-hidden="true" />
          Рекорд
        </span>
      ) : delta !== null ? (
        <span className={`detail-delta ${tone(delta)}`} title={insight.previousDate ? `Прошлый раз: ${DateText.day(insight.previousDate)}` : undefined}>
          {signed(Math.round(delta * 2) / 2, "кг")}
        </span>
      ) : null}
    </div>
  );
}

type Props = {
  detail: Workout;
  sourceSetId?: string;
  /** Весь журнал: прошлая такая же тренировка, рекорды и разница по упражнениям. */
  history: Workout[];
  settings: Settings;
  account: AccountProfile;
  demo: boolean;
  onStrength: (key: string) => void;
  onClose: () => void;
  onDelete: (id: string) => void;
  onCreateProgram: (workout: Workout) => void;
  onRepeat: (workout: Workout) => void;
  onEdit: (workout: Workout) => void;
  onHealthSaved: (saved: Workout) => void;
  onWorkoutUpdated?: (saved: Workout, notice?: string) => void;
};

/** Окно сохранённой тренировки: подходы, итоги, сравнение с прошлым разом, показатели часов и действия. */
export default function WorkoutDetailModal({
  detail, sourceSetId, history, settings, account, demo,
  onStrength, onClose, onDelete, onCreateProgram, onRepeat, onEdit, onHealthSaved, onWorkoutUpdated,
}: Props) {
  const timeZone = detail.timeZone ?? settings.timeZone;
  const currentYear = localDate(new Date(), timeZone).slice(0, 4);
  const totals = useMemo(() => HistoryInsights.totals([detail], timeZone), [detail, timeZone]);
  const previous = useMemo(() => HistoryInsights.previous(detail, history, timeZone), [detail, history, timeZone]);
  const before = useMemo(() => (previous ? HistoryInsights.totals([previous], timeZone) : null), [previous, timeZone]);
  const rows = useMemo(() => HistoryInsights.rows(detail, timeZone), [detail, timeZone]);
  const insights = useMemo(() => HistoryInsights.exercises(detail, history, timeZone, rows), [detail, history, timeZone, rows]);
  const [timingBusy, setTimingBusy] = useState(false);
  const [timingError, setTimingError] = useState("");

  const toggleIdleSegment = async (beforeSetId: string, overrideAsRest: boolean) => {
    if (demo || !detail.sessionTiming || timingBusy) return;
    setTimingBusy(true);
    setTimingError("");
    try {
      const overrides: Record<string, boolean> = {};
      for (const seg of detail.sessionTiming.idleSegments) {
        if (seg.beforeSetId) overrides[seg.beforeSetId] = seg.overriddenByUser;
      }
      overrides[beforeSetId] = overrideAsRest;
      const telemetry = SessionTelemetry.computeSessionTiming(detail, {
        sessionStartedAtMs: detail.sessionTiming.sessionStartedAtMs,
        sessionFinishedAtMs: detail.sessionTiming.effectiveFinishAtMs,
        fallbackRestSec: detail.restSeconds ?? settings.restSeconds,
        bodyweightTrendKg: account.bodyMassKg ?? undefined,
        idleOverrides: overrides,
      });
      if (!telemetry.summary) return;
      const nextDuration = Math.max(1, Math.round(telemetry.summary.activeWorkoutSec / 60));
      const payload: Workout = {
        ...detail,
        duration: nextDuration,
        exercises: telemetry.exercises,
        sessionTiming: telemetry.summary,
      };
      const result = await api<{ workout: Workout }>("/api/workouts", "PUT", payload);
      const msg = overrideAsRest ? "Пауза засчитана как отдых" : "Пауза возвращена в простои";
      if (onWorkoutUpdated) onWorkoutUpdated(result.workout, msg);
      else onHealthSaved(result.workout);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.data.current) {
        onWorkoutUpdated?.(e.data.current, "Загружена актуальная версия тренировки");
      } else {
        setTimingError(e instanceof Error ? e.message : "Не удалось обновить время тренировки");
      }
    } finally {
      setTimingBusy(false);
    }
  };
  return (
    <Modal title={detail.name} onClose={onClose} wide>
      <div className="workout-detail-meta">
        <span>
          <CalendarDays size={16} aria-hidden="true" />
          {dateLabel(detail.date, currentYear)}
        </span>
        <span>
          <Clock3 size={16} aria-hidden="true" />
          {totals.minutes > 0 ? `${totals.minutes} мин` : "—"}
        </span>
        <span title={totals.tonnage > 0 ? "Свободные веса, включая разминку" : VolumeLabel.reason(totals.omittedSets)}>
          <Dumbbell size={16} aria-hidden="true" />
          {VolumeLabel.short(totals.tonnage)}
        </span>
        <span>
          <Layers3 size={16} aria-hidden="true" />
          {totals.sets} подх.
        </span>
      </div>
      <SessionProgress accountId={demo ? undefined : account.id} workout={detail} history={history} timeZone={timeZone} onStrength={onStrength} />
      <JournalMechanics workout={detail} timeZone={timeZone} />
      {detail.sessionTiming ? (() => {
        const st = detail.sessionTiming;
        const activeMin = Math.max(1, Math.round(st.activeWorkoutSec / 60));
        const workMin = Math.round(st.workSec / 60);
        const restMin = Math.round(st.restSec / 60);
        const idleMin = Math.round((st.idlePauseSec + st.tailIdleSec) / 60);
        const wallMin = Math.max(activeMin, Math.round(st.wallClockSec / 60));
        return (
          <section className="detail-timing-strip" aria-label="Разбивка времени тренировки">
            <p className="detail-timing-line">
              <b>Активно {activeMin} мин</b>
              <span> · Работа {workMin} мин</span>
              <span> · Отдых {restMin} мин</span>
              {idleMin > 0 ? <span> · Простои {idleMin} мин (Всего {wallMin} мин)</span> : null}
            </p>
            <p className="detail-timing-sub">
              {st.effectiveSetsPerActiveHour > 0 ? `${fmt(st.effectiveSetsPerActiveHour)} подх./акт. час` : null}
              {st.medianRestAdherenceRatio !== null
                ? `${st.effectiveSetsPerActiveHour > 0 ? " · " : ""}Отдых к плану: ${Math.round(st.medianRestAdherenceRatio * 100)}%`
                : null}
              {st.shortRestSharePct >= 35 ? ` · Коротких пауз: ${st.shortRestSharePct}%` : null}
            </p>
            {st.idleSegments.length > 0 ? (
              <details className="detail-idle-segments">
                <summary>Паузы и простои ({st.idleSegments.length})</summary>
                <div className="detail-idle-segments-list">
                  {st.idleSegments.map((seg) => {
                    const gapMin = Math.max(1, Math.round(seg.totalGapSec / 60));
                    const idleMin = Math.max(1, Math.round(seg.classifiedIdleSec / 60));
                    return (
                      <div key={`${seg.afterSetId}:${seg.beforeSetId ?? ""}`} className="detail-idle-segment-row">
                        <span>
                          Пауза {gapMin} мин ·{" "}
                          {seg.overriddenByUser ? "засчитана как отдых" : `${idleMin} мин в простоях`}
                        </span>
                        {!demo && seg.beforeSetId ? (
                          <button
                            type="button"
                            className="text-button"
                            disabled={timingBusy}
                            onClick={() => void toggleIdleSegment(seg.beforeSetId!, !seg.overriddenByUser)}
                          >
                            {seg.overriddenByUser ? "Убрать в простой" : "Засчитать как отдых"}
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                {timingError ? (
                  <p className="form-error" role="alert">
                    {timingError}
                  </p>
                ) : null}
              </details>
            ) : null}
          </section>
        );
      })() : null}
      {previous && before ? (
        <section className="detail-compare" aria-label="Сравнение с прошлой тренировкой">
          <p>
            С прошлой «{previous.name}» · {DateText.dayInYear(previous.date, currentYear)}
          </p>
          <div className="detail-compare-row">
            {totals.tonnage > 0 && before.tonnage > 0 ? (
              <span className={tone(totals.tonnage - before.tonnage)}>
                <small>Тоннаж с разминкой</small>
                <b>{tonnageDelta(totals.tonnage - before.tonnage)}</b>
              </span>
            ) : null}
            <span className={tone(totals.sets - before.sets)}>
              <small>Подходы</small>
              <b>{signed(totals.sets - before.sets, "")}</b>
            </span>
            {totals.minutes > 0 && before.minutes > 0 ? (
              <span className={`is-neutral ${tone(totals.minutes - before.minutes)}`}>
                <small>Время</small>
                <b>{signed(totals.minutes - before.minutes, "мин")}</b>
              </span>
            ) : null}
          </div>
        </section>
      ) : null}
      {detail.exercises.map((e, i) => {
        const note = entryNote(e);
        const insight = insights[i];
        const sets = rows.get(e) ?? [];
        const dropped = e.sets.filter(s => s.droppedBy === "stop_set").length;
        let n = 0;
        return (
          <article className={`detail-exercise${insight?.record ? " is-record" : ""}`} key={`${e.exerciseId}-${i}`}>
            <header className="detail-exercise-head">
              <span className="detail-exercise-index" aria-hidden="true">{i + 1}</span>
              <div className="detail-exercise-title">
                <h3>{entryName(e)}</h3>
                {dropped > 0 && <p className="tiny">Снято по Stop-Set: {dropped} подх.</p>}
                {note ? <p className="tiny">{note}</p> : null}
              </div>
              {insight ? <ExerciseScore insight={insight} /> : null}
            </header>
            <div className="detail-sets">
              {sets.length ? (
                sets.map((s) => (
                  <SetLine
                    key={s.id} entry={e} set={s} n={s.warmup ? 0 : ++n}
                    best={insight?.best?.setId === s.id} isSource={sourceSetId !== undefined && sourceSetId === s.id}
                  />
                ))
              ) : (
                <span className="detail-sets-empty">Нет подтверждённых подходов</span>
              )}
            </div>
          </article>
        );
      })}
      {detail.exercises.some((e) => (e.catalogRevision ?? 1) === 1) ? (
        <details className="historical-calculation">
          <summary>Архивный расчёт подходов · методика 1</summary>
          <p>
            Это прежняя эвристика 1 / 0,5 с RIR-множителем. Она сохранена
            для проверки старых расчётов и не используется как измерение
            роста.
          </p>
          {legacyMuscleLoad([{ ...detail, exercises: Array.from(rows, ([entry, sets]) => ({ ...entry, sets })) }])
            .filter((m) => m.total > 0)
            .map((m) => (
              <p key={m.id}>
                {m.name}: {fmt(m.direct)} прямых + {fmt(m.indirect)}{" "}
                условных косвенных
              </p>
            ))}
        </details>
      ) : null}
      {detail.notes ? <p className="detail-notes">{detail.notes}</p> : null}
      <p className="history-value-note">
        Тоннаж — только свободные веса с известным правилом записи. Тренажёры,
        масса тела и неопределённые старые записи показаны по подходам.
      </p>
      <details className="detail-insights">
        <summary>Итоги, мышцы и карточка для сторис</summary>
        <SessionInsights workout={detail} settings={settings} account={account} allWorkouts={history} readOnly={demo} />
      </details>
      <Suspense fallback={<p className="tiny">Открываем показатели часов…</p>}>
        <AppleHealthPanel workout={detail} readOnly={demo} onSaved={onHealthSaved} />
      </Suspense>
      <div className="modal-actions detail-actions">
        {!demo ? (
          <button className="text-button danger-text" onClick={() => onDelete(detail.id)}>
            <Trash2 size={15} />
            Удалить
          </button>
        ) : (
          <span className="tiny">Пример данных</span>
        )}
        <div className="button-group">
          <button className="button secondary" onClick={() => onCreateProgram(detail)}>
            В программу
          </button>
          <button className="button secondary" onClick={() => onRepeat(detail)}>
            Повторить
          </button>
          {!demo ? (
            <button className="button primary" onClick={() => onEdit(detail)}>
              Редактировать
            </button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
