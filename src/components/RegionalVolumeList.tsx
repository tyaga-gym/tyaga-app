import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { AUDITED_REGIONS, REGION_META } from "@tyaga-app/core/domain/BiomechanicsCatalogV3";
import type { HypertrophyAuditReport } from "@tyaga-app/core/domain/HypertrophyAuditEngine";
import { techniqueNote } from "@tyaga-app/core/domain/SetTechnique";
import type { RegionVolume } from "@tyaga-app/core/domain/RegionalVolume";
import { exerciseById, fmt } from "@tyaga-app/core/lib/model";

function RegionRow({ row, maximum }: { row: RegionVolume; maximum: number }) {
  const { direct, indirect, volume, sources, region } = row;
  const meta = REGION_META[region];
  const label = <><span>{meta.label}</span><b>{fmt(volume)}</b></>;
  if (!sources.length) return <div className="ha-region is-empty">{label}</div>;
  return (
    <details className="ha-region" data-region={region}>
      <summary>
        {label}
        <ChevronDown size={16} aria-hidden="true" />
        <span className="ha-volume-track" aria-hidden="true">
          <i style={{ width: `${direct / maximum * 100}%` }} />
          <i style={{ width: `${indirect / 2 / maximum * 100}%` }} />
        </span>
        <small>Прямые: {fmt(direct)} · Косвенные: {fmt(indirect)}</small>
      </summary>
      <div className="ha-sources">
        <span>{meta.audited ? `По модели: ${fmt(row.modelVolume)} усл. ед. · ориентир: ${fmt(meta.minSets)}` : "Не входит в оценку покрытия"}</span>
        {sources.map(item => (
          <div className="ha-source" key={JSON.stringify([item.exerciseId, item.grip, item.technique])}>
            <span>{exerciseById(item.exerciseId)?.name ?? item.exerciseId}
              {item.grip && <small>{item.grip}</small>}
              {item.technique && (!item.grip || item.technique.gripWidthCm != null || item.technique.elbowFlexionDeg != null) &&
                <small>{techniqueNote(item.grip ? { ...item.technique, elbowPath: undefined } : item.technique)}</small>}
            </span>
            <b>{fmt(item.sets)} × {fmt(item.weight)} = {fmt(item.sets * item.weight)}</b>
          </div>
        ))}
      </div>
    </details>
  );
}

/** Each working set counts once for coverage of the journal, but may contribute to several regions. */
export default function RegionalVolumeList({ report }: { report: HypertrophyAuditReport }) {
  const [expanded, setExpanded] = useState(false);
  const { regions, unmapped, workingSets } = report;
  const skipped = unmapped.reduce((sum, item) => sum + item.sets, 0);
  const ordered = [...regions].sort((a, b) => b.volume - a.volume);
  const maximum = ordered[0].volume;
  const visible = expanded ? ordered : ordered.filter(row => row.volume > 0).slice(0, 5);
  return (
    <div className="ha-volumes">
      <strong>Учтено {fmt(workingSets)} из {fmt(workingSets + skipped)} рабочих подходов</strong>
      {skipped > 0 && (
        <details className="ha-omitted">
          <summary>Без разметки: {fmt(skipped)} <ChevronDown size={16} aria-hidden="true" /></summary>
          <p>Эти упражнения не входят в расчёт по зонам. Общий объём в журнале сохранён.</p>
          {unmapped.map(item => (
            <div className="ha-source" key={item.exerciseId}>
              <span>{item.name || exerciseById(item.exerciseId)?.name || item.exerciseId}</span><b>{fmt(item.sets)}</b>
            </div>
          ))}
        </details>
      )}
      {workingSets > 0 && (
        <>
          <p>Прямой подход даёт 1, косвенный — 0,5. Один подход может работать на несколько зон. Открой зону, чтобы увидеть упражнения.</p>
          {visible.map(row => <RegionRow key={row.region} row={row} maximum={maximum} />)}
          <button type="button" className="ha-expand" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Свернуть список" : `Все зоны (${regions.length})`}
          </button>
          {expanded && <p>Ориентиры заданы для {AUDITED_REGIONS.length} зон. Большая приводящая, передняя дельта, пресс и разгибатели спины показаны отдельно от оценки покрытия. Ноль означает, что в выбранном периоде нет подходов с такой разметкой.</p>}
        </>
      )}
    </div>
  );
}
