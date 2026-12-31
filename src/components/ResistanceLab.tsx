import { useId, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Exercise } from "@tyaga-app/core/lib/types";
import { EXERCISES } from "@tyaga-app/core/lib/catalog";
import { resistanceNotes } from "@tyaga-app/core/domain/ResistanceCatalog";
import { jointNames, machineJoint, parameterValue, resistanceSetup, simulateResistance,
  type MachineMode, type ModelInput, type ResistanceContext, type ResistanceSetup, type ResistanceTrace } from "@tyaga-app/core/domain/ResistanceModel";
import { TorqueChart } from "./TorqueChart";

const fmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format;
type Choices = { input: ModelInput; mode: MachineMode };
const initial: Choices = { input: {}, mode: "unknown" };
function makeScenario(exercise: Exercise, context: ResistanceContext, choices: Choices) {
  const setup = resistanceSetup(exercise, context, choices.mode);
  const result = setup && simulateResistance(setup, choices.input);
  const example = setup?.fields.some(f => f.source === "Пример" && !Object.hasOwn(choices.input, f.id));
  return { exercise, setup, choices, example, hints: resistanceNotes(exercise)!,
    trace: result && "trace" in result ? result.trace : undefined,
    problem: result && "error" in result ? result : undefined };
}
type Scenario = ReturnType<typeof makeScenario>;

function Options({ item, onChange }: { item: Scenario; onChange: (choice: Choices) => void }) {
  const id = useId();
  const { setup, choices: { mode, input }, problem, exercise, hints } = item;
  const machine = machineJoint(exercise.id);
  const [expanded, setExpanded] = useState<boolean>();
  const dirty = Object.keys(input).length > 0;
  const missing = setup?.fields.some(f => f.initial == null);
  const initialValues = setup?.fields.filter(f => (f.id === "load" || f.id === "radius") && parameterValue(f, input) != null)
    .map(f => {
      const val = parameterValue(f, input)!;
      const unit = f.id === "radius" ? "см" : setup.cable ? "Н" : "кг";
      const source = Object.hasOwn(input, f.id) ? "вручную" : f.source?.toLowerCase();
      return `${fmt(val)} ${unit} · ${source ?? "вручную"}`;
    });
  return <section className="resistance-scenario" aria-label={exercise.name}>
    <strong>{exercise.name}</strong>
    <p>{hints.force}</p>
    {machine && <label>Механизм тренажёра
        <select value={mode} onChange={event => { onChange({ mode: event.currentTarget.value as MachineMode, input: {} }); setExpanded(undefined); }}>
        <option value="unknown">Передача неизвестна</option>
        {resistanceSetup(exercise, {}, "lever") && <option value="lever">Прямой рычаг с дисками</option>}
        <option value="measured">Известны три момента</option>
      </select>
    </label>}
    {!setup ? <p className="resistance-limit"><b>Без численной кривой.</b> {hints.limit}</p> : <>
      {!!initialValues?.length && <small className="resistance-source">{initialValues.join(" / ")}</small>}
      <details className="resistance-fields" open={expanded ?? !!missing} onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary>Параметры расчёта<ChevronDown size={16} aria-hidden="true" /></summary>
        <p>{setup.note} {setup.factor === 0.5 ? "Предполагаем, что вес делится поровну между руками." : setup.factor === 2 ? "Суммируем вес обеих гантелей." : ""}</p>
        <div className="resistance-inputs">
          {setup.fields.map(field => {
            const changed = Object.hasOwn(input, field.id);
            const key = `${id}-${field.id}`;
            const invalid = parameterValue(field, input) == null;
            return <label key={field.id} htmlFor={key}>
              <span>{field.label}</span>
              <input id={key} type="text" inputMode={field.min < 0 ? "text" : "decimal"} autoComplete="off"
                aria-label={field.label} aria-describedby={`${key}-source${problem?.field === field.id ? ` ${id}-error` : ""}`}
                aria-invalid={((invalid || problem?.field === field.id) && changed) || undefined}
                value={changed ? input[field.id] : String(field.initial ?? "").replace(".", ",")}
                onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
                onChange={event => onChange({ mode, input: { ...input, [field.id]: event.currentTarget.value } })} />
              <small id={`${key}-source`}>{changed ? "Введено вручную" : field.source ?? "Нужны данные"}</small>
            </label>;
          })}
        </div>
        {dirty && <button className="button secondary" type="button" onClick={() => onChange({ mode, input: {} })}>Сбросить параметры</button>}
      </details>
      {problem && <p id={`${id}-error`} role="status" className="resistance-limit">{problem.error}</p>}
    </>}
  </section>;
}

function peakLabel(trace: ResistanceTrace, setup: ResistanceSetup) {
  const { peak, angles } = trace;
  if (!peak) return "На этом участке нет противодействующего момента.";
  const { index, last, value } = peak;
  const point = (i: number) => angles ? `${fmt(angles[i])}°` : `${i}%`;
  if (index === 0 && last === 100) return `По заданным точкам момент постоянный: ${fmt(value)} Н·м.`;
  const phase = index === 0 ? "в начале" : index === 100 ? "в конце" : `на ${index}% участка`;
  const where = index !== last ? `${point(index)}–${point(last)}` : `${phase}${angles ? ` · ${setup.angle?.toLowerCase()} ${point(index)}` : ""}`;
  return `${angles ? "Пик" : "Максимум из трёх точек"} ≈ ${fmt(value)} Н·м · ${where}`;
}

function contrast(a: Scenario, b: Scenario) {
  const left = a.trace?.peak, right = b.trace?.peak;
  if (!left || !right || !a.trace?.angles || !b.trace?.angles || left.index !== left.last || right.index !== right.last) return;
  if (Math.abs(left.index - right.index) <= 1) return "Пики почти совпадают по положению на выбранных участках.";
  const earlier = left.index < right.index ? a : b;
  return `Пик раньше у варианта «${earlier.exercise.name}»: ${Math.min(left.index, right.index)}% против ${Math.max(left.index, right.index)}% пути.`;
}

function Plot({ items }: { items: Scenario[] }) {
  const [position, setPosition] = useState(50);
  const [distance, setDistance] = useState(false);
  const ready = items.filter((s): s is Scenario & { trace: ResistanceTrace; setup: ResistanceSetup } => !!s.trace && !!s.setup);
  if (!ready.length) return null;
  const arms = ready.every(item => !!item.trace.signedArmsCm);
  const showDistance = arms && distance;
  const comparison = ready.length === 2 ? contrast(ready[0], ready[1]) : undefined;
  const series = ready.map(({ exercise, trace }) => ({ label: exercise.name,
    values: showDistance ? trace.signedArmsCm!.map(Math.abs) : trace.values }));
  return <div className="resistance-plot">
    <div className="resistance-chart-heading"><b>{jointNames[ready[0].setup.joint]}</b>
      {arms && <div role="group" aria-label="Величина на графике" className="resistance-tabs">
        <button type="button" aria-pressed={!distance} onClick={() => setDistance(false)}>Момент</button>
        <button type="button" aria-pressed={distance} onClick={() => setDistance(true)}>Плечо силы</button>
      </div>}
    </div>
    {ready.length !== items.length && <p>Показана одна кривая. Для второй нужны параметры.</p>}
    {ready.some(item => item.example) && <p className="resistance-example">Пример расчёта. Проверь исходные значения в параметрах.</p>}
    <TorqueChart series={series} unit={showDistance ? "см" : "Н·м"} position={position} onPosition={setPosition} />
    {ready.map(({ exercise, setup, trace }) => {
      const arm = trace.signedArmsCm?.[position];
      return <div key={exercise.id} className="resistance-reading">
        {ready.length > 1 && <small>{exercise.name}</small>}
        <b>{peakLabel(trace, setup)}</b>
        {trace.angles && <span>{setup.angle} сейчас: {fmt(trace.angles[position])}°</span>}
        {arm != null && <span>Сила {fmt(trace.forceN!)} Н · плечо {fmt(Math.abs(arm))} см{arm < 0 ? " · сила помогает движению" : ""}</span>}
        {trace.assisted && <span>Где сила помогает движению, сопротивление показано нулём. Плечо силы показано по модулю.</span>}
      </div>;
    })}
    {comparison && <p><b>{comparison}</b></p>}
    <p>По горизонтали — доля выбранного участка, не время. {ready.length > 1 && "Углы и силы могут отличаться. "}Пик внешнего момента не обязательно совпадает с самым трудным местом повтора.</p>
  </div>;
}

function Analysis({ exercise, context, other }: { exercise: Exercise; context: ResistanceContext; other?: Exercise }) {
  const [first, setFirst] = useState<Choices>(initial);
  const [second, setSecond] = useState<{ id: string; data: Choices }>();
  const a = makeScenario(exercise, context, first);
  const b = other && makeScenario(other, { measurements: context.measurements }, second?.id === other.id ? second.data : initial);
  const items = b ? [a, b] : [a];
  return <>
    <Options item={a} onChange={setFirst} />
    {b && <Options key={b.exercise.id} item={b} onChange={data => setSecond({ id: b.exercise.id, data })} />}
    <Plot items={items} />
    <section className="resistance-length">
      <strong>Когда мышца длиннее</strong>
      {items.map(({ exercise: ex, hints }) => <p key={ex.id}>{b && <b>{ex.name}. </b>}{hints.length}</p>)}
    </section>
    <details className="resistance-method">
      <summary>Как читать расчёт<ChevronDown size={16} aria-hidden="true" /></summary>
      <p>Момент силы в Н·м — сила в ньютонах × кратчайшее расстояние от оси до линии силы в метрах. Для свободного веса сила равна массе × 9,81. Модель не учитывает ускорение, трение и вес частей тела.</p>
      {items.some(item => item.trace) && <p>На графике 101 точка от начала до конца выбранной фазы. Там, где сила помогает, противодействующий момент равен нулю. Пик — максимум среди этих точек, а не измерение усилия мышц или прогноз роста.</p>}
      {items.filter(item => item.setup).map(({ exercise: ex, hints }) => <p key={ex.id}>{b && <b>{ex.name}. </b>}{hints.limit}</p>)}
    </details>
  </>;
}

export default function ResistanceLab({ exercise, context }: { exercise: Exercise; context: ResistanceContext }) {
  const [other, setOther] = useState("");
  const group = resistanceNotes(exercise)?.group;
  const alternatives = useMemo(() => group ? EXERCISES.filter(e => e.id !== exercise.id && resistanceNotes(e)?.group === group) : [], [exercise.id, group]);
  if (!group) return null;
  return <>
    <p>Меняй параметры для сравнения. Они не записываются в журнал и не меняют рабочий вес.</p>
    {alternatives.length > 0 && <label>Сравнить с упражнением
      <select value={other} onChange={event => setOther(event.currentTarget.value)}>
        <option value="">Без сравнения</option>
        {alternatives.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
    </label>}
    <Analysis exercise={exercise} context={context} other={alternatives.find(e => e.id === other)} />
  </>;
}
