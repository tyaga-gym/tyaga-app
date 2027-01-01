import { useId, useMemo, useRef, useState, type PointerEvent } from "react";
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

type WindowChoice = "14d" | "30d" | "all";

function formatShortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  if (!m || !d) return iso;
  const months = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  return `${d} ${months[m - 1] ?? ""}`;
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return 0;
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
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
 * Editorial Weight & Huber-EWMA Trend chart:
 *   - De-duplicated & calendar-spaced X axis (never bunches uneven dates)
 *   - Strict 1:1 preserveAspectRatio="xMidYMid meet" so every circle is mathematically round
 *   - Smooth monotone cubic spline + soft Ember gradient + interactive pointer scrub
 *   - Zero cluttered tether lines; clean translucent raw weigh-ins + crisp active concentric ring
 */
export function WeightTrendChart({ series, compact = false }: WeightTrendChartProps) {
  const gradId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [windowChoice, setWindowChoice] = useState<WindowChoice>("30d");
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const deduped = useMemo(() => {
    const map = new Map<string, WeightTrendDatum>();
    for (const p of series) {
      if (!p.date || !Number.isFinite(p.rawKg) || !Number.isFinite(p.metabolicTrendKg)) continue;
      map.set(p.date, p);
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [series]);

  const clean = useMemo(() => {
    if (deduped.length <= 14 || windowChoice === "all") return deduped;
    const lastDay = dayNumber(deduped[deduped.length - 1].date);
    const span = windowChoice === "14d" ? 14 : 30;
    const filtered = deduped.filter((p) => lastDay - dayNumber(p.date) <= span);
    return filtered.length >= 2 ? filtered : deduped.slice(-Math.min(deduped.length, 14));
  }, [deduped, windowChoice]);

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
          Стартовая точка ({formatShortDate(only.date)}). Добавь ещё один замер в другой день — появится плавная
          линия тренда без водных колебаний.
        </p>
      </div>
    );
  }

  const w = 360;
  const h = compact ? 168 : 196;
  const padL = 44;
  const padR = 18;
  const padT = 18;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const allVals = clean.flatMap((p) => [p.rawKg, p.metabolicTrendKg]);
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const spread = Math.max(1.0, rawMax - rawMin);
  const step = spread <= 2.2 ? 0.5 : spread <= 6 ? 1 : spread <= 14 ? 2 : 5;
  const yMin = Math.floor((rawMin - step * 0.45) / step) * step;
  const yMax = Math.ceil((rawMax + step * 0.45) / step) * step;
  const ySpan = Math.max(step, yMax - yMin);

  const yTicks: number[] = [];
  const tickCount = 3;
  for (let i = 0; i <= tickCount; i++) {
    yTicks.push(Math.round((yMin + (ySpan * i) / tickCount) * 10) / 10);
  }

  // True calendar-proportional X positioning (with fallback to index if dates match)
  const dayNums = clean.map((p) => dayNumber(p.date));
  const minDay = dayNums[0];
  const maxDay = dayNums[dayNums.length - 1];
  const daySpan = maxDay - minDay;

  const xFor = (i: number) =>
    daySpan > 0
      ? padL + ((dayNums[i] - minDay) / daySpan) * plotW
      : padL + (i / (clean.length - 1)) * plotW;
  const yFor = (kg: number) => padT + plotH - ((kg - yMin) / ySpan) * plotH;

  const trendPts = clean.map((p, i) => ({ x: xFor(i), y: yFor(p.metabolicTrendKg) }));
  const linePath = buildSmoothPath(trendPts);
  const baselineY = padT + plotH;
  const areaPath = `${linePath} L${trendPts[trendPts.length - 1].x.toFixed(1)},${baselineY.toFixed(1)} L${trendPts[0].x.toFixed(1)},${baselineY.toFixed(1)} Z`;

  const selectedIndex = activeIdx !== null && activeIdx < clean.length ? activeIdx : clean.length - 1;
  const selected = clean[selectedIndex];
  const firstTrend = clean[0].metabolicTrendKg;
  const deltaFromStart = selected.metabolicTrendKg - firstTrend;

  const showRawDots = clean.length <= 24;
  const xLabelIndices =
    clean.length <= 3
      ? clean.map((_, i) => i)
      : [0, Math.floor((clean.length - 1) / 2), clean.length - 1];

  const handlePointerScrub = (ev: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const localX = ((ev.clientX - rect.left) / rect.width) * w;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < trendPts.length; i++) {
      const dist = Math.abs(trendPts[i].x - localX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setActiveIdx(bestIdx);
  };

  return (
    <div className="nut-wt-wrap">
      <div className="nut-wt-topbar">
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

        {deduped.length > 14 && (
          <div className="nut-wt-ranges" role="group" aria-label="Период графика веса">
            {(["14d", "30d", "all"] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`nut-wt-range-btn${windowChoice === r ? " is-active" : ""}`}
                onClick={() => {
                  setWindowChoice(r);
                  setActiveIdx(null);
                }}
              >
                {r === "14d" ? "14 дн" : r === "30d" ? "30 дн" : "Всё"}
              </button>
            ))}
          </div>
        )}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="xMidYMid meet"
        className="nut-wt-svg"
        role="img"
        aria-label={`График веса тела: от ${clean[0].metabolicTrendKg.toFixed(1)} до ${clean[clean.length - 1].metabolicTrendKg.toFixed(1)} кг`}
        onPointerDown={handlePointerScrub}
        onPointerMove={(e) => {
          if (e.buttons === 1 || e.pointerType === "mouse") handlePointerScrub(e);
        }}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="75%" stopColor="var(--accent)" stopOpacity="0.06" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Subtle horizontal gridlines + rounded Y labels */}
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
                strokeDasharray={idx === 0 ? undefined : "2 4"}
                strokeWidth={1}
              />
              <text x={padL - 8} y={y + 3.5} textAnchor="end" className="nut-wt-axis-text">
                {val.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Soft gradient ribbon under smoothed trend */}
        <path d={areaPath} fill={`url(#${gradId})`} />

        {/* Soft vertical guide on active point */}
        <line
          x1={trendPts[selectedIndex].x}
          x2={trendPts[selectedIndex].x}
          y1={padT}
          y2={baselineY}
          stroke="var(--accent)"
          strokeOpacity={0.28}
          strokeDasharray="2 3"
          strokeWidth={1.25}
        />

        {/* Smooth Huber-EWMA trend curve */}
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Subtle, clean raw weigh-in dots (no messy vertical stems, mathematically round) */}
        {showRawDots &&
          clean.map((p, i) => {
            const cx = xFor(i);
            const cyRaw = yFor(p.rawKg);
            const isSel = i === selectedIndex;
            return (
              <circle
                key={p.date}
                cx={cx}
                cy={cyRaw}
                r={isSel ? 3.4 : 2.2}
                fill={p.isOutlier ? "var(--nut-overrun-bar)" : "var(--muted)"}
                fillOpacity={isSel ? 0.95 : 0.42}
                stroke="var(--surface)"
                strokeWidth={isSel ? 1.4 : 0.8}
              />
            );
          })}

        {/* Crisp concentric focus ring on the smoothed trend curve */}
        <circle
          cx={trendPts[selectedIndex].x}
          cy={trendPts[selectedIndex].y}
          r={9}
          fill="var(--accent)"
          fillOpacity={0.14}
        />
        <circle
          cx={trendPts[selectedIndex].x}
          cy={trendPts[selectedIndex].y}
          r={4.5}
          fill="var(--accent)"
          stroke="var(--surface)"
          strokeWidth={2.2}
        />

        {/* X-axis date ticks */}
        {xLabelIndices.map((idx) => (
          <text
            key={idx}
            x={xFor(idx)}
            y={h - 7}
            textAnchor={idx === 0 ? "start" : idx === clean.length - 1 ? "end" : "middle"}
            className="nut-wt-axis-text"
          >
            {formatShortDate(clean[idx].date)}
          </text>
        ))}
      </svg>

      <div className="nut-wt-legend">
        <span><i className="nut-wt-leg-line" /> Сглаженный тренд</span>
        <span><i className="nut-wt-leg-dot" /> Утренние замеры · потяни график для просмотра</span>
      </div>
    </div>
  );
}
