import { ShieldAlert } from "lucide-react";
import { JOINT_ZONES, JOINT_ZONE_LABELS, type JointZone } from "@tyaga-app/core/domain/BiomechanicsCatalogV3";
import { ExerciseSwap } from "@tyaga-app/core/domain/ExerciseSwap";
import { JointGuardEngine, OPTIONAL_WARMUP_PROTOCOLS, type JointPainLog } from "@tyaga-app/core/domain/JointGuardEngine";
import { exerciseById, exerciseForEntry, type WorkoutExercise } from "@tyaga-app/core/lib/model";

const guard = new JointGuardEngine();
const labels = (zones: readonly JointZone[]) => zones.map(z => JOINT_ZONE_LABELS[z]).join(", ");

/** Один раз на экран, даже если у выбранного упражнения нет профиля или оно не затрагивает зону. */
export function WorkoutPainAlert({ logs, now }: { logs: readonly JointPainLog[]; now: number }) {
  const active = JointGuardEngine.activeZoneSeverities(logs, now);
  const red = JOINT_ZONES.filter(zone => active[zone] === 3);
  if (!red.length) return null;
  return (
    <div className="wv-jg-banner is-block_swap_required" role="alert">
      <div className="wv-jg-top"><ShieldAlert size={16} aria-hidden="true" /><strong>{labels(red)}: останови нагрузку на эту зону</strong></div>
      <span>При сильной, острой, ночной или отдающей боли обратись к врачу. Приложение не может определить причину боли.</span>
    </div>
  );
}

type Props = {
  entry: WorkoutExercise;
  logs: readonly JointPainLog[];
  longLevers: boolean;
  now: number;
  excluded: ReadonlySet<string>;
  onReplace?: (replacement: WorkoutExercise) => void;
};

/** Одни и те же ограничения в карточке и в режиме «В зале». */
export function WorkoutJointGuard({ entry, logs, longLevers, now, excluded, onReplace }: Props) {
  const exercise = exerciseForEntry(entry);
  if (!logs.length || !exercise || exercise.custom || exercise.source || exercise.provenance.reviewStatus !== "editorial") return null;
  const safety = guard.evaluateExerciseSafety(entry.exerciseId, logs, longLevers, now);
  if (safety.action === "allow") return null;
  if (safety.requiresMedicalReferralBanner) {
    return <div className="wv-jg-banner is-block_swap_required" role="status">
      {labels(safety.triggeredZones.map(t => t.zone))}: не выполняй движение через боль.
    </div>;
  }
  const mode = exercise.recording.loadMode;
  const externalLoad = mode === "per_implement" || mode === "total_external" || mode === "machine_stack";
  const modify = safety.action === "modify_load_tempo";
  const warmup = modify && safety.optionalWarmupProtocol ? OPTIONAL_WARMUP_PROTOCOLS[safety.optionalWarmupProtocol] : null;
  const canReplace = ExerciseSwap.canSwapForDiscomfort(entry);
  // При дискомфорте предлагаем только варианты движения, а не пересчёт килограммов.
  const swaps = !modify && canReplace && onReplace
    ? guard.recommendSwap(entry.exerciseId, 0, logs, longLevers, now, {
        hasExerciseEquipment: id => !excluded.has(id), roundWeight: () => 0,
      }, 2)
    : [];
  return (
    <div className={`wv-jg-banner is-${safety.action}`} role="status">
      <div className="wv-jg-top">
        <ShieldAlert size={15} aria-hidden="true" />
        <strong>{labels(safety.triggeredZones.map(t => t.zone))}: {modify
          ? "снизь нагрузку, если движение вызывает дискомфорт"
          : safety.action === "block_swap_required" ? "пропусти это движение" : "лучше заменить движение"}</strong>
      </div>
      {modify && <span>
        {externalLoad ? `Ориентир для безболезненного движения — ${Math.round(safety.loadMultiplier * 100)}% обычного веса.`
          : mode === "assisted_bodyweight" ? "Чтобы снизить нагрузку, увеличь помощь тренажёра." : "Выбери более лёгкий вариант без боли."}
        {` Оставь в запасе не менее ${safety.targetRirFloor} повторов. При боли остановись.`}
      </span>}
      {warmup && <span className="wv-jg-warmup">Вариант разминки без боли: {warmup.title} ({warmup.prescription})</span>}
      {!modify && !canReplace && onReplace && <span>Чтобы сохранить подходы и план, добавь другое упражнение отдельно.</span>}
      {swaps.length > 0 && <>
        <span>Выбирай только безболезненный вариант. При замене поля подходов очистятся, вес и повторы нужно будет ввести заново.</span>
        <div className="wv-jg-swaps">
          {swaps.map(swap => {
            const next = exerciseById(swap.targetExerciseId);
            if (!next) return null;
            return <button key={next.id} type="button" className="wv-jg-swap-btn" onClick={() => {
              const replacement = ExerciseSwap.forDiscomfort(entry, next);
              if (replacement) onReplace?.(replacement);
            }}>Заменить → {next.name}</button>;
          })}
        </div>
      </>}
    </div>
  );
}
