import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { journalPairs, type PairKind, type PairReport } from "@tyaga-app/core/domain/MechanicalPairs";
import { positionLabels, type LengthEntry } from "@tyaga-app/core/domain/MuscleLengthMap";
import { Sources, type OpenSet } from "./MechanicsSources";

const arrow = <ChevronDown size={17} aria-hidden="true" />;
const categories = ["similar", "different", "unknown"] as const;
const labels = { similar: "Возможный дубль", different: "Разные условия", unknown: "Мало данных" };
const filters = { similar: "Возможные дубли", different: "Разные условия", unknown: "Мало данных" };
type Pair = PairReport["pairs"][number];

function Evidence({ item, onOpen }: { item: Pair["left"]; onOpen?: OpenSet }) {
  return <div className="pair-evidence">
    <strong>{item.name}</strong>
    <small>{item.day && `${item.day} · `}{item.count} подх. · {item.equipment}</small>
    {item.technique && <small>{item.technique}</small>}
    {item.areas.map(area => <div className="pair-area" key={area.region}>
      <b>{area.label} · {positionLabels[area.position]}</b>
      {area.position !== "neutral" && <p>{area.reason}</p>}
    </div>)}
    <details className="pair-force">
      <summary>Сопротивление{arrow}</summary>
      <p>{item.force}</p><p>{item.limit}</p>
    </details>
    {item.sources && <Sources items={item.sources} onOpen={onOpen} />}
  </div>;
}

function Comparison({ pair, onOpen }: { pair: Pair; onOpen?: OpenSet }) {
  const [expanded, setExpanded] = useState(false);
  const context = pair.onlyTogether ? "В одном занятии" : pair.sameSession ? "Встречались вместе" : "В разных занятиях";
  return <details className="pair-row" data-kind={pair.kind} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>
      <span className="pair-kind">{labels[pair.kind]}</span>
      <span className="pair-names"><span>{pair.left.name}</span><span>{pair.right.name}</span></span>
      <small>{context} · {pair.total} подх.{!pair.onlyTogether && " за период"}</small>
      {arrow}
    </summary>
    {expanded && <div className="pair-detail">
      <p className="pair-why">{pair.reason}</p>
      <div className="pair-columns">
        <Evidence item={pair.left} onOpen={onOpen} />
        <Evidence item={pair.right} onOpen={onOpen} />
      </div>
    </div>}
  </details>;
}

export function PairList({ report, onOpen }: { report: PairReport; onOpen?: OpenSet }) {
  const { pairs, omitted } = report;
  const [kind, setKind] = useState<PairKind>();
  const [limit, setLimit] = useState(6);
  const counts = { similar: 0, different: 0, unknown: 0 };
  for (const pair of pairs) counts[pair.kind]++;
  const current = kind && counts[kind] ? kind : undefined;
  const selected = current ? pairs.filter(p => p.kind === current) : pairs;
  return <div className="pair-list">
    {!!omitted && <p>Сравнили первые 80 вариантов. За пределами разбора: {omitted}.</p>}
    {!pairs.length ? <p>Нет пар для сравнения. Нужны два упражнения с общим движением или прямой целью на одной стороне. Повтор в другие дни сам по себе не дубль.</p> : <>
      <p>Похожая механика не значит, что упражнение лишнее. У серий могут быть разные задачи.</p>
      {categories.filter(k => counts[k]).length > 1 && <div className="pair-filters" role="group" aria-label="Какие пары показать">
        {categories.map(k => !!counts[k] && <button key={k} type="button" aria-pressed={current === k}
          onClick={() => { setKind(current === k ? undefined : k); setLimit(6); }}>{filters[k]} <b>{counts[k]}</b></button>)}
      </div>}
      {selected.slice(0, limit).map((pair, index) => <Comparison key={JSON.stringify([pair.kind, pair.left.name, pair.right.name, index])} pair={pair} onOpen={onOpen} />)}
      {selected.length > limit && <button type="button" className="pair-more" onClick={() => setLimit(n => n + 6)}>Показать ещё · осталось {selected.length - limit}</button>}
      <details className="pair-how"><summary>Как сравниваем{arrow}</summary>
        <p>Сравниваем прямые цели, движение, положение мышцы, опору и направление силы. Без уточнений берём обычную технику из каталога, не измеренную траекторию.</p>
        <p>Одна мышца, рабочий вес и самый трудный участок не доказывают сходство. Разные условия могут дополнять друг друга, но не гарантируют больший эффект.</p>
        <p>Повтор одного варианта в разные дни — частота. Один подход может участвовать в нескольких парах: их числа не складывай.</p>
      </details>
    </>}
  </div>;
}

export function JournalPairs({ entries, onOpen, hardOnly }: { entries: LengthEntry[]; onOpen?: OpenSet; hardOnly: boolean }) {
  const report = useMemo(() => journalPairs(entries, hardOnly), [entries, hardOnly]);
  return <div className="pair-body">
    <p role="status">Рабочих подходов: <b>{report.total}</b>{hardOnly && " · RIR 0–3"} · Пар: <b>{report.pairs.length}</b></p>
    {!!report.unmapped && <p>Без проверенной разметки: {report.unmapped} подх. Их не сравниваем.</p>}
    {report.total ? <PairList report={report} onOpen={onOpen} /> : <p>{hardOnly ? "Нет подходов с подтверждённым RIR от 0 до 3." : "Пока нет выполненных рабочих подходов."}</p>}
  </div>;
}
