type Props = {
  series: readonly { label: string; values: readonly number[] }[];
  position: number;
  onPosition: (n: number) => void;
  unit: string;
};

const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const sliderLabel = "Положение в повторе";
const dash = "7 5";

/** Обе кривые используют одну шкалу. Отсчёты 0…100 соединяем без сглаживания. */
export function TorqueChart({ series, position, onPosition, unit }: Props) {
  const quantity = unit === "Н·м" ? "Момент силы" : "Плечо силы";
  const max = Math.max(0, ...series.map(line => Math.max(...line.values)));
  const y = (value: number) => max === 0 ? 100 : 100 - value / max * 100;
  const lines = series.map(({ label, values }, i) => ({
    label,
    readout: `${number.format(values[position])} ${unit}`,
    points: values.map((value, x) => `${x},${y(value).toFixed(3)}`).join(" "),
    cy: `${y(values[position])}%`,
    color: i === 0 ? "var(--accent)" : "var(--text-soft)",
    pattern: i === 0 ? undefined : dash,
  }));
  const description = lines.map(({ label, pattern }) => `${label} — ${pattern ? "пунктирная" : "сплошная"} линия`).join(". ");
  const selected = lines.map(({ label, readout }) => `${label}: ${readout}`).join("; ");
  const x = `${position}%`;

  return (
    <figure className="torque-chart">
      <figcaption>{quantity}, {unit}</figcaption>
      <div className="torque-chart-axes">
        <div className="torque-chart-scale" aria-hidden="true">
          {max > 0 && <><span>{number.format(max)}</span><span>{number.format(max / 2)}</span></>}
          <span>0</span>
        </div>
        <svg className="torque-chart-plot" role="img"
          aria-label={`${quantity} от начала до конца повтора. Шкала от 0 до ${number.format(max)} ${unit}. ${description}.`}>
          {/* Внутренний SVG растягивает координаты, внешний сохраняет форму маркеров. */}
          <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible" fill="none">
            {max > 0 && <path d="M0 0H100 M0 25H100 M0 50H100 M0 75H100 M50 0V100"
              stroke="var(--line-strong)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
            <path d="M0 0V100H100" stroke="var(--line-strong)" vectorEffect="non-scaling-stroke" />
            {lines.map(({ points, color, pattern }, i) => (
              <polyline key={i} points={points} stroke={color} strokeDasharray={pattern}
                strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <line x1={x} x2={x} y1="0" y2="100%" stroke="var(--muted)" strokeWidth="1.5" />
          {lines.map(({ cy, color }, i) => i === 0
            ? <circle key={i} cx={x} cy={cy} r="6" fill="var(--surface)" stroke={color} strokeWidth="3" />
            : <rect key={i} x={x} y={cy} width="8" height="8" transform="translate(-4 -4)" fill={color} stroke="var(--surface)" />)}
        </svg>
        <div className="torque-chart-phases" aria-hidden="true">
          <span>Начало</span><span>Середина</span><span>Конец</span>
        </div>
      </div>
      <label>
        <span className="torque-chart-position">{sliderLabel}<b aria-hidden="true">{x}</b></span>
        <input type="range" min={0} max={100} step={1} value={position}
          aria-label={sliderLabel} aria-valuetext={`${x}. ${selected}`}
          onChange={event => onPosition(event.currentTarget.valueAsNumber)} />
      </label>
      <dl className="torque-chart-legend">
        {lines.map(({ label, readout, color, pattern }, i) => (
          <div key={i}>
            <dt>
              <svg width="32" height="16" aria-hidden="true" fill={color}>
                <path d="M1 8H31" stroke={color} strokeWidth="2.5" strokeDasharray={pattern} />
                {i === 0 ? <circle cx="16" cy="8" r="4" /> : <rect x="12" y="4" width="8" height="8" />}
              </svg>
              {label}
            </dt>
            <dd>{readout}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}
