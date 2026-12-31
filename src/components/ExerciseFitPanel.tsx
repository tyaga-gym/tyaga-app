import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { EXERCISES } from "@tyaga-app/core/lib/catalog";
import { findFits, fitExecution, fitTargets, limitNames, type FitOptions } from "@tyaga-app/core/domain/ExerciseFit";
import { fitCue } from "@tyaga-app/core/domain/ExerciseFitCues";
import { gearNames } from "@tyaga-app/core/domain/ExerciseGear";
import { arcSpec, peakNames, type ArcSpec, type ArcReading, type FitArc } from "@tyaga-app/core/domain/FitResistance";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { ExerciseAvoidStore } from "@tyaga-app/core/domain/SubstitutionPolicy";
import { resistanceNotes } from "@tyaga-app/core/domain/ResistanceCatalog";
import { useBiomechanicsProfile } from "../lib/useBiomechanicsProfile";
import { useStorageRevision } from "../lib/useNow";
import type { FitProps } from "./ExerciseFitDetails";

function toggle<T>(values: readonly T[] = [], item: T) {
  return values.includes(item) ? values.filter(key => key !== item) : [...values, item];
}

function ArcFields({ spec, arc, onChange }: { spec: ArcSpec; arc: FitArc; onChange: (arc: FitArc) => void }) {
  const high = spec.group === "elbow_extension";
  const joint = spec.group === "lat_raise" ? "плеча" : "локтя";
  function input(key: keyof FitArc, label: string) {
    return <label>{label}<input type="text" inputMode={key === "horizontal" ? "text" : "decimal"} autoComplete="off"
      value={arc[key] ?? ""} maxLength={8} onChange={event => onChange({ ...arc, [key]: event.currentTarget.value })} /></label>;
  }
  return <div className="fit-arc">
    <strong>{spec.label} · до {spec.max}°</strong>
    <p>{spec.hint}</p>
    <div className="fit-fields">
      {input("from", "Начало, °")}{input("to", "Конец, °")}
      {spec.group === "elbow_flexion" && input("preacher", "Плечо на скамье Скотта, °")}
    </div>
    {spec.cable && <details>
      <summary>Положение блока<ChevronDown aria-hidden="true" size={17} /></summary>
      <p>От {joint} до последнего ролика в плоскости движения. По горизонтали плюс — в сторону выноса кисти, минус — в обратную. Натяжение постоянно.</p>
      <div className="fit-fields">
        {input("horizontal", "По горизонтали, см")}{input("vertical", `${high ? "Выше" : "Ниже"} ${joint}, см`)}
        {input("radius", `От ${joint} до хвата, см`)}
      </div>
      <p>{joint === "плеча" ? "Если поле хвата пустое, берём длину прямой руки из профиля. При согнутом локте укажи рабочее расстояние." : "Если поле хвата пустое, берём длину руки до хвата минус плечо из профиля."} Без геометрии не рассчитываем пик для троса.</p>
    </details>}
    <p>Пик внешнего момента — максимум по 101 точке на этом участке. Проценты показывают положение по углу, а не усилие мышцы.</p>
  </div>;
}

function Peak({ value }: { value: ArcReading }) {
  return <div className="fit-peak">
    {value.index != null && <span aria-hidden="true"><i style={{ left: `${value.index}%` }} /></span>}
    <p>{value.index != null && <b>Пик: </b>}{value.text}</p>
  </div>;
}

const actions = { library: "Открыть карточку", today: "Заменить на сегодня", program: "Заменить в редакторе" };

/** Сценарий живёт только до закрытия панели. Обратно отдаём лишь штатную карточку каталога. */
export default function ExerciseFitPanel({ source, accountId, entry, mode, pool = EXERCISES, excludeIds, onChoose, locked }: FitProps) {
  const { execution, sourceNote } = fitExecution(entry?.exerciseId === source.id ? entry : undefined);
  const profile = useBiomechanicsProfile(accountId);
  useStorageRevision(["tyaga:joint-pain-change", "tyaga:avoid-exercises-change", "storage", "focus"]);
  const [options, setOptions] = useState<FitOptions>({});
  const [pending, setPending] = useState<string>();
  const [all, setAll] = useState(false);
  const [stale, setStale] = useState(false);
  const targets = fitTargets(source, execution);
  const spec = arcSpec(source, execution);
  const currentNotes = resistanceNotes(source);
  const currentCue = fitCue(source, profile, execution);
  function compute() {
    const nowMs = Date.now();
    const excluded = new Set([...new ExerciseAvoidStore(accountId).ids(), ...(excludeIds ?? [])]);
    return findFits({ source, execution, pool, profile, nowMs, excluded, pain: JointPainStore.read(undefined, nowMs, accountId) }, options);
  }
  const result = compute();
  const change = (patch: FitOptions) => {
    setPending(undefined);
    setAll(false);
    setStale(false);
    setOptions({ ...options, ...patch });
  };
  function choose(id: string) {
    if (!onChoose || locked) return;
    if (mode !== "library" && pending !== id) { setPending(id); return; }
    // Проверь запреты повторно перед действием, в том числе при изменении из другой вкладки.
    const fresh = compute().items.find(item => item.exercise.id === id);
    if (!fresh) { setPending(undefined); setStale(true); return; }
    onChoose(fresh.exercise);
  }
  if (result.alert) return <p className="fit-warning" role="alert">{result.alert}</p>;
  if (!result.target || !currentNotes) return <p role="status">{result.error}</p>;
  const gear = options.available;
  const priority = options.priority ?? "any";
  const hasPeak = priority !== "any" && priority !== "length";
  const arc = options.arc ?? spec?.initial;
  const changedAngles = options.arc != null && (options.arc.from !== spec?.initial.from || options.arc.to !== spec?.initial.to);
  const fromRecord = spec?.group === "hinge_rdl" && spec.initial.from !== "" && execution?.torsoAngle === Number(spec.initial.from);
  const label = changedAngles ? "Заданный участок" : fromRecord ? "Старт из записи · конец для примера" : spec?.initial.from ? "Пример амплитуды" : "Укажи свою амплитуду";
  return <section className="fit-panel" aria-label="Персональный подбор">
    <div className="fit-fields">
      <label>Целевая мышца
        <select value={result.target.id} onChange={event => change({ target: targets.find(m => m.id === event.currentTarget.value)?.id })}>
          {targets.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      <label>Что важнее
        <select value={priority} onChange={event => change({ priority: event.currentTarget.value as FitOptions["priority"] })}>
          <option value="any">Сходство движения</option>
          <option value="length">Положение растяжения</option>
          {spec && Object.entries(peakNames).map(([id, name]) => <option key={id} value={id}>Пик · {name.toLowerCase()}</option>)}
        </select>
      </label>
    </div>
    <button className="fit-choice" type="button" aria-pressed={!!options.broaden} onClick={() => change({ broaden: !options.broaden })}>
      {options.broaden && <Check size={16} aria-hidden="true" />}Также другие движения для этой мышцы
    </button>
    <details className="fit-filter">
      <summary>Инвентарь · {gear === undefined ? "любой" : gear.length ? gear.map(key => gearNames[key]).join(", ") : "без снарядов"}<ChevronDown size={17} aria-hidden="true" /></summary>
      <div className="fit-pills" role="group" aria-label="Что есть в зале">
        <button type="button" className="fit-choice" aria-pressed={gear === undefined} onClick={() => change({ available: undefined })}>Любой</button>
        <button type="button" className="fit-choice" aria-pressed={gear?.length === 0} onClick={() => change({ available: [] })}>Без инвентаря</button>
        {Array.from(new Set([...result.availableGear, ...(gear ?? [])])).map(key => <button key={key} type="button" className="fit-choice"
          aria-pressed={!!gear?.includes(key)} onClick={() => change({ available: toggle(gear, key) })}>{gear?.includes(key) && <Check size={15} aria-hidden="true" />}{gearNames[key]}</button>)}
      </div>
      <p>Отметь всё доступное, включая опоры. Варианты без инвентаря остаются. Для регулируемой скамьи отметь оба положения. Станция включает свои рукояти и опоры.</p>
    </details>
    {result.possibleLimits.length > 0 && <details className="fit-filter">
      <summary>Условия движения{options.limits?.length ? ` · ${options.limits.length}` : ""}<ChevronDown size={17} aria-hidden="true" /></summary>
      <div className="fit-pills">
        {result.possibleLimits.map(key => <button className="fit-choice" key={key} type="button" aria-pressed={!!options.limits?.includes(key)}
          onClick={() => change({ limits: toggle(options.limits, key) })}>{options.limits?.includes(key) && <Check aria-hidden="true" size={15} />}{limitNames[key]}</button>)}
      </div>
      <p>Для стандартного исполнения из карточки. Фактическую траекторию и амплитуду проверь на разминке.</p>
    </details>}
    {sourceNote && <p>{sourceNote}</p>}
    {spec && arc && <details className="fit-filter" open={hasPeak || !!result.error}>
      <summary>{label}{arc.from && arc.to ? ` · ${arc.from}–${arc.to}°` : ""}<ChevronDown size={17} aria-hidden="true" /></summary>
      <ArcFields arc={arc} spec={spec} onChange={next => change({ arc: next })} />
    </details>}
    {spec?.group === "elbow_flexion" && arc?.preacher && !result.error && (
      <p>Плечо на скамье Скотта: {arc.preacher}° от вертикали{arc.preacher === spec.initial.preacher ? " (пример)" : ""}.</p>
    )}
    {result.error && <p className="fit-warning" role="alert">{result.error}</p>}
    {priority === "length" && <p>Сравниваем положение выбранной мышцы, а не величину сопротивления. Большая длина сама по себе не означает больший рост.</p>}
    {currentCue && !result.restricted && !result.items.some(item => item.cue?.text === currentCue.text) && (
      <p className="fit-hint"><b>Для исходного упражнения. </b>{currentCue.text}</p>
    )}
    {result.current && <div className="fit-current"><b>{source.name}</b><Peak value={result.current} /></div>}
    {result.restricted && <p>Часть упражнений скрыта по отметкам о самочувствии. Подбор не гарантирует отсутствие боли.</p>}
    {locked && <p className="fit-hint">{locked}</p>}
    {stale && <p role="alert">Ограничения изменились. Проверь список ещё раз.</p>}
    <div className="fit-heading" role="status"><strong>{result.target.name} · {result.items.length}</strong>
      {result.notice && <p>{result.notice}</p>}
    </div>
    {result.items.slice(0, all ? undefined : 3).map(item => {
      const { id, name } = item.exercise;
      const confirm = pending === id && !locked;
      return <article className="fit-card" key={id} aria-label={name}>
        <span className="fit-tag">{item.sameMovement ? "То же движение" : "Другое движение"}{priority !== "any" && item.matchesPriority ? " · По приоритету" : ""}</span>
        <strong>{name}</strong>
        <p>{item.gear.map(key => gearNames[key]).join(" + ") || "Без инвентаря"}</p>
        {item.cue?.advantage && <p className="fit-hint">{item.cue.advantage}</p>}
        {item.reason && <p className="fit-hint">{item.reason}</p>}
        {item.reading && <Peak value={item.reading} />}
        {hasPeak && !item.reading && <p>Нет расчёта пика в этой системе углов.</p>}
        {item.cue && <p><b>{item.cue.basis === "measurements" ? "По замерам" : "На разминке"}. </b>{item.cue.text}</p>}
        <details>
          <summary>Чем отличается<ChevronDown aria-hidden="true" size={17} /></summary>
          <p><b>Сейчас. </b>{currentNotes.force}</p>
          <p><b>В этом варианте. </b>{item.force}</p>
          <p><b>Положение мышцы. </b>{item.length}</p>
          <p><b>Что проверить. </b>{item.limit}</p>
        </details>
        {confirm && <p role="status">{mode === "today"
          ? "Только в этой тренировке. Уберём разминку и начнём с пустых рабочих подходов, без переноса веса и повторов."
          : "Изменится только этот день в редакторе. Сбросим вес, помощь и технику, сохраним темп и повторы. Программу нужно сохранить отдельно."}
          {item.exercise.recording.loadMode === "assisted_bodyweight" && " Укажи нужную помощь гравитрона перед сохранением."}
        </p>}
        {!locked && onChoose && <div className="fit-pills">
          <button type="button" className="fit-action" aria-label={`${confirm ? "Подтвердить замену" : actions[mode]}: ${name}`} onClick={() => choose(id)}>{confirm ? "Подтвердить замену" : actions[mode]}</button>
          {confirm && <button type="button" className="fit-choice" onClick={() => setPending(undefined)}>Отмена</button>}
        </div>}
      </article>;
    })}
    {!all && result.items.length > 3 && <button className="fit-choice" type="button" onClick={() => setAll(true)}>Показать ещё {result.items.length - 3}</button>}
    <details>
      <summary>Как устроен подбор<ChevronDown aria-hidden="true" size={17} /></summary>
      <p>У выбранной мышцы должна быть основная роль. Сначала учитываем твой приоритет, затем сходство движения, удобство опоры или траектории по профилю и остальных движителей. При равенстве — по алфавиту.</p>
      <p>Если для варианта нет подходящих замеров, используем данные каталога. Примеры углов можно изменить. Длина мышцы и пик внешнего момента — разные признаки. Замеры и настройки подбора не записываются в упражнение.</p>
    </details>
  </section>;
}
