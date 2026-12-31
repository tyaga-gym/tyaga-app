import type { armReach } from "@tyaga-app/core/domain/ArmGuide";
import { formatCm } from "@tyaga-app/core/domain/LeverMeasurements";

/** Вращаем схему так, чтобы линия плечо–запястье была горизонтальной. Это не поза на скамье. */
export function ArmDiagram({ model }: { model?: ReturnType<typeof armReach> }) {
  if (!model) return null;
  const { angle, upperArm, forearm, straight, reach } = model;
  const x = (upperArm ** 2 + reach ** 2 - forearm ** 2) / (2 * reach);
  const h = Math.sqrt(Math.max(0, upperArm ** 2 - x ** 2));
  const left = Math.min(0, x);
  const width = straight - left;
  const scale = Math.min(210 / width, 78 / Math.max(1, h));
  const start = (240 - width * scale) / 2 - left * scale;
  const joint = start + x * scale;
  const end = start + reach * scale;
  const top = 14;
  const y = top + scale * h;
  return <figure className="arm-diagram">
    <figcaption>От плеча до запястья</figcaption>
    <svg aria-hidden="true" viewBox={`0 0 240 ${y + 35}`}>
      <path d={`M${start} ${y}H${end}`} stroke="currentColor" strokeDasharray="3 3" fill="none" />
      <path d={`M${start} ${y}L${joint} ${top}L${end} ${y}`} stroke="var(--accent)" strokeWidth="4" strokeLinejoin="round" fill="none" />
      <path d={`M${start} ${y + 21}h${straight * scale}`} stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity=".55" />
      {[[start, y], [joint, top], [end, y]].map(([cx, cy], index) =>
        <circle key={index} cx={cx} cy={cy} r="4" strokeWidth="2.5" stroke="var(--accent)" fill="var(--bg)" />)}
    </svg>
    <dl>
      <div><dt>Сгибание {angle}°</dt><dd>≈ {formatCm(reach)}</dd></div>
      <div><dt>Прямая рука</dt><dd>≈ {formatCm(straight)}</dd></div>
    </dl>
  </figure>;
}
