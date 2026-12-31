import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { exerciseLength, lengthEntries, lengthMap, lengthPositions, positionLabels as labels, type LengthEntry, type LengthRow } from "@tyaga-app/core/domain/MuscleLengthMap";
import type { Exercise, Workout } from "@tyaga-app/core/lib/types";
import { JournalPairs } from "./MechanicalPairs";
import { Sources, type OpenSet as Open } from "./MechanicsSources";

const sides = { left: "Левая сторона", right: "Правая сторона", both: "Обе стороны" };
const arrow = <ChevronDown size={18} aria-hidden="true" />;

/** Справочный вариант из библиотеки не получает персональные отметки из журнала. */
export function LengthExample({ exercise }: { exercise: Exercise }) {
  const model = useMemo(() => exerciseLength(exercise), [exercise]);
  if (!model) return null;
  return <details className="length-example">
    <summary>Длина мышц в упражнении{arrow}</summary>
    <div className="length-body">
      <p>Обычное выполнение · прямые цели</p>
      {model.areas.map(area => <div key={area.region} className="length-condition">
        <strong>{area.label}</strong>
        <span className="length-key" data-position={area.position}>{labels[area.position]}</span>
        <p>{area.reason}</p>
      </div>)}
      <p>{model.resistance.length}</p>
      <div className="length-force"><b>Внешнее сопротивление</b><p>{model.resistance.force}</p><p>{model.resistance.limit}</p></div>
      <p>Положение мышцы не показывает, где труднее всего. В журнале разбор учитывает технику каждого подхода.</p>
    </div>
  </details>;
}

function MuscleLine({ row, onOpen }: { row: LengthRow; onOpen?: Open }) {
  const [expanded, setExpanded] = useState(false);
  return <details className="length-row" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>
      <span className="length-title"><strong>{row.label}</strong><b>{row.total} подх.</b></span>
      <span className="length-bar" aria-hidden="true">{lengthPositions.map(p => row.counts[p] > 0 &&
        <span key={p} data-position={p} style={{ flex: row.counts[p] }} />)}</span>
      <span className="length-counts">{lengthPositions.map(p => <span className="length-key" key={p} data-position={p}>{labels[p]} <b>{row.counts[p]}</b></span>)}</span>
      {row.repeated && <span className="length-repeat">В разные дни только один акцент: {labels[row.repeated].toLowerCase()}.</span>}
      {arrow}
    </summary>
    {expanded && <div className="length-breakdown">
      {row.repeated && <p>Так распределились выбранные подходы. Это не дефицит: обязательной пропорции нет.</p>}
      {row.conditions.map(({ position, reason, sources }, i) => {
        const { name, technique, basis, model } = sources[0];
        return <div className="length-condition" key={`${sources[0].variant}:${i}`}>
          <strong>{name}</strong>
          <span className="length-key" data-position={position}>{labels[position]} · {sources.length} подх.</span>
          <small>{basis}{technique && ` · ${technique}`}</small>
          <p>{reason}</p>
          {model && <details className="length-force">
            <summary>Внешнее сопротивление{arrow}</summary>
            <p>{model.resistance.force}</p><p>{model.resistance.limit}</p>
          </details>}
          <Sources items={sources} onOpen={onOpen} />
        </div>;
      })}
    </div>}
  </details>;
}

type Scope = { timeZone?: string } & (
  | { workout: Workout }
  | { workouts: Workout[]; from: string; through: string; hardOnly: boolean; onOpen: Open }
);

function MapContent({ entries, onOpen, hardOnly }: { entries: LengthEntry[]; onOpen?: Open; hardOnly: boolean }) {
  const [key, setKey] = useState("");
  const [side, setSide] = useState("");
  const choices = new Map(entries.map(r => [r.exerciseKey, r.name]));
  const current = choices.has(key) ? key : "";
  const selected = current ? entries.filter(e => e.exerciseKey === current) : entries;
  const available = [...new Set(selected.map(s => s.side))];
  const activeSide = available.find(s => s === side);
  const map = lengthMap(activeSide ? selected.filter(s => s.side === activeSide) : selected, hardOnly);
  if (!entries.length) return <p className="length-empty">{hardOnly ? "Нет рабочих подходов с подтверждённым RIR от 0 до 3." : "Пока нет выполненных рабочих подходов."}</p>;
  return <div className="length-body">
    {choices.size > 1 && <select aria-label="Упражнение для карты" value={current} onChange={event => { setKey(event.currentTarget.value); setSide(""); }}>
      <option value="">Все упражнения</option>
      {[...choices].map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>}
    {available.length > 1 && <select aria-label="Сторона выполнения" value={activeSide ?? ""} onChange={event => setSide(event.currentTarget.value)}>
      <option value="">Все стороны</option>
      {available.map(s => <option key={s} value={s}>{sides[s]}</option>)}
    </select>}
    <p role="status">Рабочих подходов: <b>{map.total}</b>{hardOnly && " · RIR 0–3"}{available.length === 1 && available[0] !== "both" && ` · ${sides[available[0]]}`}</p>
    {!map.total && <p>В этом выборе нет подходов с подтверждённым RIR от 0 до 3. Измени выбор или отключи фильтр выше.</p>}
    {!!map.rows.length && <p>Показано положение мышцы, а не сила. Нажми на область, чтобы увидеть упражнения и подходы.</p>}
    {map.rows.map(row => <MuscleLine key={row.region} row={row} onOpen={onOpen} />)}
    {!!map.unmapped.length && <details className="length-unmapped">
      <summary>Без разметки длины: {map.unmapped.length}{arrow}</summary>
      <p>Нет проверенного описания прямой цели для этого варианта или типа записи.</p>
      {map.unmapped.map(item => <div key={`${item.workout.id}:${item.setId}`}><b>{item.name}</b><Sources items={[item]} onOpen={onOpen} /></div>)}
    </details>}
    <details className="length-help">
      <summary>Как читать карту{arrow}</summary>
      <p>«Длиннее» и «Короче» — смещение относительно других положений в этом движении. Это не значит, что мышца остаётся такой весь повтор.</p>
      <p>«Без смещения» — нет явного акцента на одном из концов амплитуды. «Неизвестно» — данных для оценки недостаточно.</p>
      <p>Приоритет у записи подхода, затем у настройки упражнения. Если уточнений нет, берём обычную технику из каталога. У старых и внешних записей положение не угадываем.</p>
      <p>Одна строка — один подход в каждой прямой области. Сумма по областям может быть больше числа подходов. Разминка, косвенная работа и стабилизация не входят в полосы.</p>
      <p>Внешнее сопротивление описано для типового варианта. По позе нельзя вычислить усилие, пик сопротивления или эффект для роста мышц.</p>
    </details>
  </div>;
}

export function JournalMechanics(props: Scope) {
  const [mapOpen, setMapOpen] = useState(false);
  const [pairsOpen, setPairsOpen] = useState(false);
  const open = mapOpen || pairsOpen;
  const session = "workout" in props;
  const records = session ? props.workout : props.workouts;
  const from = session ? undefined : props.from;
  const through = session ? undefined : props.through;
  const hardOnly = !session && props.hardOnly;
  const { timeZone } = props;
  const onOpen = session ? undefined : props.onOpen;
  const scope = session ? props.workout.id : props.from;
  const entries = useMemo(() => open ? lengthEntries(Array.isArray(records) ? records : [records], {
    timeZone, from, through,
  }) : [], [open, records, from, through, timeZone]);
  return <>
    <details className="length-map" onToggle={event => setMapOpen(event.currentTarget.open)}>
      <summary>{session ? "Длина мышц за тренировку" : "Длина мышц за неделю"}{arrow}</summary>
      {mapOpen && <MapContent key={scope} entries={entries} onOpen={onOpen} hardOnly={hardOnly} />}
    </details>
    <details className="pair-journal" onToggle={event => setPairsOpen(event.currentTarget.open)}>
      <summary>{session ? "Механика упражнений за тренировку" : "Механика упражнений за неделю"}{arrow}</summary>
      {pairsOpen && <JournalPairs key={`${scope}:${hardOnly}`} entries={entries} onOpen={onOpen} hardOnly={hardOnly} />}
    </details>
  </>;
}
