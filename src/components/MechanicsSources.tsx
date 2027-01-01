import { ChevronRight } from "lucide-react";
import { DateText } from "@tyaga-app/core/domain/DateText";
import type { PairSource } from "@tyaga-app/core/domain/MechanicalPairs";
import type { WeakLinkSource } from "@tyaga-app/core/domain/WeakLinkAnalyzer";
import { fmt } from "@tyaga-app/core/lib/model";

export type OpenSet = (source: WeakLinkSource) => void;

export function Sources({ items, onOpen }: { items: PairSource[]; onOpen?: OpenSet }) {
  return <div className="length-sources">{items.map(item => {
    const { workout, setId, number, rir } = item;
    const key = `${workout.id}:${setId}`;
    const text = `Подход ${number} · ${rir == null ? "без RIR" : `RIR ${fmt(rir)}`}`;
    return onOpen ? <button className="length-source" type="button" key={key} onClick={() => onOpen({ workout, setId })}>
      <span><span className="sr-only">{item.name} · </span>{DateText.day(workout.date)} · {text}</span><ChevronRight size={16} aria-hidden="true" />
    </button> : <span className="length-source" key={key}>{text}</span>;
  })}</div>;
}
