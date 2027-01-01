import { useId, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import type { ArmProfile } from "@tyaga-app/core/domain/ArmGuide";
import type { PassportMovement } from "@tyaga-app/core/domain/BiomechanicsPassport";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { formatCm } from "@tyaga-app/core/domain/LeverMeasurements";
import {
  leverControls, leverKind, leverMoves, leverSetup, simulateLevers,
  type LeverControl, type LeverKind, type LeverResult, type LeverSetup, type LeverValues,
} from "@tyaga-app/core/domain/LeverSimulation";
import { LeverDiagram } from "./LeverDiagram";

type Reading = Exclude<LeverResult, { error: string }>;
type Experiment = { values: LeverValues; pinned?: LeverValues };
const movements = Object.keys(leverMoves) as LeverKind[];
const valueText = (key: LeverControl, n: number) => leverControls[key].unit === "см" ? formatCm(n) : `${String(n).replace(".", ",")}°`;
const position = (d: Reading["geometry"][number]) => [formatCm(d.cm), d.side].filter(Boolean).join(" ");
const limits = {
  bench: "Горизонтальная скамья. Считаем от края плеча, а не от точного центра сустава. Хват симметричный, предплечья вертикальны, кисть над локтем, гриф смещён к ногам или над плечами. Слева крестики — сила вглубь экрана. Справа показана плоскость одной руки. Нулевое плечо у локтя не означает, что трицепс не работает.",
  squat: "Гриф на высоте плеча, его смещение задаёшь отдельно. Голень, бедро и корпус лежат в одной плоскости. Не проверяем баланс над стопой, контакт грифа со спиной или доступную глубину.",
  rdl: "Модель от таза до хвата. Прямая рука движется в плоскости корпуса. Не учитываем колени, контакт с ногами и расстояние от снаряда до пола.",
};

function Adjust({ field, value, base, onChange }: { field: LeverControl; value: number; base: number; onChange: (v: number) => void }) {
  const { label, min, max, step, hint } = leverControls[field];
  const id = useId();
  const adjust = (direction: number) => onChange(Math.min(max, Math.max(min, Math.round((value + direction * step) * 1e6) / 1e6)));
  return <div className="lever-control">
    <div><label htmlFor={id}>{label}</label><b>{value !== base && <small>{valueText(field, base)} → </small>}{valueText(field, value)}</b></div>
    <div className="lever-track">
      <button type="button" aria-label={`Уменьшить: ${label}`} disabled={value <= min} onClick={() => adjust(-1)}><Minus size={17} /></button>
      <input id={id} type="range" min={min} max={max} step={field === "torso" && !Number.isInteger(value) ? "any" : step}
        value={value} aria-valuetext={valueText(field, value)} aria-describedby={`${id}-hint`}
        onChange={e => onChange(field === "torso" ? Math.round(e.currentTarget.valueAsNumber) : e.currentTarget.valueAsNumber)} />
      <button type="button" aria-label={`Увеличить: ${label}`} disabled={value >= max} onClick={() => adjust(1)}><Plus size={17} /></button>
    </div>
    <small id={`${id}-hint`}>{hint}</small>
  </div>;
}

function delta(cm: number) {
  if (Math.abs(cm) < 0.05) return "без изменений";
  return `${cm > 0 ? "+" : "−"}${formatCm(Math.abs(cm))}`;
}

function Drawing({ current, baseline, pinned }: { current: Reading; baseline?: Reading; pinned: boolean }) {
  const bench = current.pose.kind === "bench";
  return <div className="lever-preview">
    <figure>
      <figcaption>{bench ? <><span>Вид сверху</span><span>Плоскость руки</span></> : <span>Вид сбоку · вперёд →</span>}</figcaption>
      <LeverDiagram pose={current.pose} reference={baseline?.pose} />
      <div className="lever-key">
        <span>Сейчас</span><span>Сила и рычаги</span>{baseline && <span>{pinned ? "Закреплено" : "В начале"}</span>}
      </div>
    </figure>
    <section aria-label="Внешние плечи силы" aria-live="polite" aria-atomic="true">
      <h3>Плечи силы{bench ? " · одна рука" : ""}</h3>
      <dl className="lever-readings">
        {current.arms.map((d, i) => <div key={d.label}>
          <dt>{d.label}</dt>
          <dd><strong>{formatCm(d.cm)}</strong>{d.side && <small>{d.side}</small>}</dd>
          {baseline && <dd className="lever-delta">
            {baseline.arms[i].side && baseline.arms[i].side !== d.side && <>было {position(baseline.arms[i])} · </>}
            {delta(d.cm - baseline.arms[i].cm)}
          </dd>}
        </div>)}
      </dl>
    </section>
  </div>;
}

function Basis({ setup, source }: { setup: LeverSetup; source?: PassportMovement }) {
  const { missing, dimensions, controls, recorded, initial, kind } = setup;
  return <details className="lever-method">
    <summary>Исходные данные и допущения</summary>
    <p>{missing.length ? "Замеры примера" : "Твои замеры"}: {dimensions.map(d => `${d.label.toLowerCase()} ${formatCm(d.cm)}`).join(", ")}.</p>
    {source && <p>Открыто из журнала: {source.name} · {DateText.day(source.source.workout.date)}.</p>}
    <ul>{controls.map(key => <li key={key}>{leverControls[key].label}: {valueText(key, initial[key])} · {recorded.includes(key) ? "из подхода" : "пример"}</li>)}</ul>
    <p>{limits[kind]}</p>
    <p>Модель одной позы. Считаем только силу тяжести снаряда, без ускорения, веса тела и реакции опоры. Длина рычага не показывает силу мышц, безопасность или выполнимость движения.</p>
    <p>Изменения живут до закрытия окна. Замеры и журнал остаются прежними.</p>
  </details>;
}

export function LeverSimulator({ profile, row }: { profile: ArmProfile; row?: PassportMovement }) {
  const origin = row && leverKind(row.entry);
  const [kind, setKind] = useState<LeverKind>(origin ?? "bench");
  const [drafts, setDrafts] = useState<Partial<Record<LeverKind, Experiment>>>({});
  const source = kind === origin ? row : undefined;
  const setup = leverSetup(kind, profile, source?.entry);
  const { values, pinned } = drafts[kind] ?? { values: setup.initial };
  const save = (next: Experiment) => setDrafts(prev => ({ ...prev, [kind]: next }));
  const base = pinned ?? setup.initial;
  const changed = setup.controls.some(k => values[k] !== base[k]);
  const result = simulateLevers(setup, values);
  const previous = simulateLevers(setup, base);
  const baseline = changed && "pose" in previous ? previous : undefined;
  return <div className="lever-lab">
    <div className="lever-tabs" role="group" aria-label="Движение в симуляторе">
      {movements.map(move => <button type="button" key={move} aria-pressed={kind === move} onClick={() => setKind(move)}>{leverMoves[move]}</button>)}
    </div>
    <div className="lever-source">
      <b>{setup.missing.length ? "Пример пропорций" : "Твои замеры"}</b>
      <span>{setup.recorded.length ? `Из подхода в начале: ${setup.recorded.map(k => `${leverControls[k].label.toLowerCase()} ${valueText(k, setup.initial[k])}`).join(", ")}` : "Поза для примера"}</span>
      {!!setup.missing.length && <small>Для своей схемы добавь в паспорт: {setup.missing.join(", ")}.</small>}
    </div>
    <div className="lever-body">
      {"error" in result ? <p className="lever-error" role="alert"><b>Не получается построить позу</b>{result.error}</p>
        : <Drawing current={result} baseline={baseline} pinned={!!pinned} />}
      <section className="lever-controls" aria-label="Параметры позы">
        {setup.controls.map(k => <Adjust key={k} field={k} value={values[k]} base={base[k]}
          onChange={v => save({ values: { ...values, [k]: v }, pinned })} />)}
      </section>
      {"pose" in result && <dl className="lever-offsets" aria-label="Положение снаряда и суставов">
        {result.geometry.map((d, i) => <div key={d.label}><dt>{d.label}</dt><dd>
          {baseline && position(d) !== position(baseline.geometry[i]) && <small>{position(baseline.geometry[i])} → </small>}{position(d)}
        </dd></div>)}
      </dl>}
      <div className="lever-actions">
        <button type="button" className="button secondary" onClick={() => save({ values, pinned: values })} disabled={!changed || "error" in result}>Закрепить позу</button>
        <button type="button" className="button secondary" onClick={() => save({ values: setup.initial })} disabled={!pinned && !changed}>
          <RotateCcw size={16} aria-hidden="true" />Сбросить
        </button>
      </div>
    </div>
    <p className="lever-caption">{pinned ? "Сравнение с закреплённой позой." : "error" in previous ? "Для сравнения закрепи доступную позу." : "Сравнение с исходной позой."} Плечо силы — расстояние от сустава до вертикали через снаряд. При одинаковой силе чем оно больше, тем больше внешний момент. Это не оценка работы мышц.</p>
    <Basis setup={setup} source={source} />
  </div>;
}
