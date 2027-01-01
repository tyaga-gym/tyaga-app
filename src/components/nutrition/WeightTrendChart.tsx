import { useId, useMemo, useState } from "react";
import { Scale } from "lucide-react";

export interface WeightTrendDatum {
  date: string;
  rawKg: number;
  metabolicTrendKg: number;
  isOutlier?: boolean;
}

interface WeightTrendChartProps {
  series: readonly WeightTrendDatum[];
  compact?: boolean;
}

function formatShortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  if (!m || !d) return iso;
  const months = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  return `${d} ${months[m - 1] ?? ""}`;
}

/** Monotone cubic Bezier path (Fritsch-Carlson) so the trend curve never overshoots or wobbles. */
function buildSmoothPath(pts: ReadonlyArray<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) {
    return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} L${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`;
  }

  const n = pts.length;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = Math.max(0.001, pts[i + 1].x - pts[i].x);
    slopes.push((pts[i + 1].y - pts[i].y) / dx);
  }
  const tangents: number[] = [slopes[0]];
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents.push(0);
    } else {
      tangents.push((slopes[i - 1] + slopes[i]) / 2);
    }
  }
  tangents.push(slopes[n - 2]);

  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const dx = (p1.x - p0.x) / 3;
    const c1x = p0.x + dx;
    const c1y = p0.y + tangents[i] * dx;
    const c2x = p1.x - dx;
    const c2y = p1.y - tangents[i + 1] * dx;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Editorial Weight & Huber-EWMA Trend chart (Apple Health × MacroFactor × Tyaga Atelier):
 *   - Smooth monotone cubic spline + soft Ember gradient fill
 *   - Clean rounded Y-axis kg gridlines + X-axis date ticks
 *   - Interactive tap/hover point inspector showing date, raw weigh-in, trend & delta
 *   - Calm empty / single-point states (zero awkward floating dots)
 */
export function WeightTrendChart({ series, compact = false }: WeightTrendChartProps) {
  const gradId = useId();
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const clean = useMemo(
    () => series.filter((p) => Number.isFinite(p.rawKg) && Number.isFinite(p.metabolicTrendKg)),
    [series],
  );

  if (clean.length === 0) {
    return (
      <div className="nut-wt-empty">
        <Scale size={20} aria-hidden="true" />
        <p>Запиши первый утренний замер веса — график сглаженного тренда построится автоматически.</p>
      </div>
    );
  }

  if (clean.length === 1) {
    const only = clean[0];
    return (
      <div className="nut-wt-single">
        <div className="nut-wt-single-val">
          <strong>{only.rawKg.toFixed(1)}</strong>
          <span>кг</span>
        </div>
        <p>
          Стартовая точка ({formatShortDate(only.date)}). Добавь ещё один замер в другой день — появится сглаженная
          линия тренда без водных колебаний.
        </p>
      </div>
    );
  }

  const w = 360;
  const h = compact ? 154 : 182;
  const padL = 42;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const allVals = clean.flatMap((p) => [p.rawKg, p.metabolicTrendKg]);
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const spread = Math.max(0.8, rawMax - rawMin);
  const step = spread <= 2 ? 0.5 : spread <= 5 ? 1 : spread <= 12 ? 2 : 5;
  const yMin = Math.floor((rawMin - step * 0.4) / step) * step;
  const yMax = Math.ceil((rawMax + step * 0.4) / step) * step;
  const ySpan = Math.max(step, yMax - yMin);

  const yTicks: number[] = [];
  const tickCount = 3;
  for (let i = 0; i <= tickCount; i++) {
    yTicks.push(Math.round((yMin + (ySpan * i) / tickCount) * 10) / 10);
  }

  const xFor = (i: number) => padL + (i / (clean.length - 1)) * plotW;
  const yFor = (kg: number) => padT + plotH - ((kg - yMin) / ySpan) * plotH;

  const trendPts = clean.map((p, i) => ({ x: xFor(i), y: yFor(p.metabolicTrendKg) }));
  const linePath = buildSmoothPath(trendPts);
  const areaPath = `${linePath} L${trendPts[trendPts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${trendPts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const selectedIndex = activeIdx !== null && activeIdx < clean.length ? activeIdx : clean.length - 1;
  const selected = clean[selectedIndex];
  const firstTrend = clean[0].metabolicTrendKg;
  const deltaFromStart = selected.metabolicTrendKg - firstTrend;

  const xLabelIndices = clean.length <= 4
    ? clean.map((_, i) => i)
    : [0, Math.floor((clean.length - 1) / 2), clean.length - 1];

  return (
    <div className="nut-wt-wrap">
      <div className="nut-wt-inspector" aria-live="polite">
        <div className="nut-wt-insp-main">
          <span className="nut-wt-insp-date">{formatShortDate(selected.date)}</span>
          <strong>{selected.metabolicTrendKg.toFixed(1)} кг</strong>
          <span className="nut-wt-insp-tag">тренд</span>
        </div>
        <div className="nut-wt-insp-sub">
          <span>Замер: {selected.rawKg.toFixed(1)} кг</span>
          <span className={deltaFromStart > 0.05 ? "is-up" : deltaFromStart < -0.05 ? "is-down" : ""}>
            {deltaFromStart >= 0 ? "+" : ""}
            {deltaFromStart.toFixed(1)} кг
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="nut-wt-svg"
        role="img"
        aria-label={`График веса тела: от ${clean[0].metabolicTrendKg.toFixed(1)} до ${clean[clean.length - 1].metabolicTrendKg.toFixed(1)} кг`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal subtle gridlines + Y labels */}
        {yTicks.map((val, idx) => {
          const y = yFor(val);
          return (
            <g key={idx}>
              <line
                x1={padL}
                x2={w - padR}
                y1={y}
                y2={y}
                stroke="var(--line)"
                strokeDasharray={idx === 0 ? undefined : "3 3"}
                strokeWidth={1}
              />
              <text
                x={padL - 7}
                y={y + 3.5}
                textAnchor="end"
                className="nut-wt-axis-text"
              >
                {val.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Area fill under smoothed Huber-EWMA trend */}
        <path d={areaPath} fill={`url(#${gradId})`} />

        {/* Vertical guide for selected point */}
        <line
          x1={trendPts[selectedIndex].x}
          x2={trendPts[selectedIndex].x}
          y1={padT}
          y2={padT + plotH}
          stroke="var(--accent)"
          strokeOpacity={0.32}
          strokeDasharray="2 3"
          strokeWidth={1.2}
        />

        {/* Smooth Huber-EWMA trend curve */}
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Subtle raw weigh-in dots + generous invisible touch hit targets */}
        {clean.map((p, i) => {
          const cx = xFor(i);
          const cyRaw = yFor(p.rawKg);
          const cyTrend = yFor(p.metabolicTrendKg);
          const isSel = i === selectedIndex;
          return (
            <g
              key={p.date}
              className="nut-wt-point"
              onClick={() => setActiveIdx(i)}
              onMouseEnter={() => setActiveIdx(i)}
            >
              <line
                x1={cx}
                x2={cx}
                y1={cyRaw}
                y2={cyTrend}
                stroke="var(--line-strong)"
                strokeWidth={1}
                opacity={isSel ? 0.75 : 0.35}
              />
              <circle
                cx={cx}
                cy={cyRaw}
                r={isSel ? 3.8 : 2.6}
                fill="var(--surface)"
                stroke={p.isOutlier ? "var(--nut-overrun-bar)" : "var(--muted)"}
                strokeWidth={isSel ? 2 : 1.5}
              />
              {isSel && (
                <circle
                  cx={cx}
                  cy={cyTrend}
                  r={4.8}
                  fill="var(--accent)"
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              )}
              <rect
                x={cx - Math.max(8, plotW / (clean.length * 2))}
                y={padT}
                width={Math.max(16, plotW / clean.length)}
                height={plotH}
                fill="transparent"
              />
            </g>
          );
        })}

        {/* X-axis date ticks */}
        {xLabelIndices.map((idx) => (
          <text
            key={idx}
            x={xFor(idx)}
            y={h - 6}
            textAnchor={idx === 0 ? "start" : idx === clean.length - 1 ? "end" : "middle"}
            className="nut-wt-axis-text"
          >
            {formatShortDate(clean[idx].date)}
          </text>
        ))}
      </svg>

      <div className="nut-wt-legend">
        <span><i className="nut-wt-leg-line" /> Сглаженный тренд</span>
        <span><i className="nut-wt-leg-dot" /> Утренние замеры</span>
      </div>
    </div>
  );
}
