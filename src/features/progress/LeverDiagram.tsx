import type { LeverPose } from "@tyaga-app/core/domain/LeverSimulation";

type Point = LeverPose["shoulder"];
type Bench = Extract<LeverPose, { kind: "bench" }>;
type Project = (point: Point) => Point;

const grid = [
  ...Array.from({ length: 19 }, (_, i) => `M${16 * (i + 1)} 6V174`),
  ...Array.from({ length: 11 }, (_, i) => `M6 ${10 + 16 * i}H314`),
].join("");

// Общий масштаб по обеим позам и обеим проекциям. В каждой проекции один
// центр для текущей и исходной позы; запас снизу оставлен под наконечник силы.
function frame(points: Point[], cx: number, cy: number, width: number) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs);
  const bottom = Math.min(...ys), top = Math.max(...ys);
  return {
    scale: Math.min(width / Math.max(1, right - left), 124 / Math.max(1, top - bottom)),
    project: (scale: number): Project => ({ x, y }) => ({
      x: cx + (x - (left + right) / 2) * scale,
      y: cy - (y - (bottom + top) / 2) * scale,
    }),
  };
}

function elevation(pose: LeverPose) {
  const { shoulder } = pose;
  switch (pose.kind) {
    case "squat": return { joints: [pose.ankle, pose.knee, pose.hip, shoulder], load: pose.bar, pivots: [pose.knee, pose.hip] };
    case "rdl": return { joints: [pose.hip, shoulder, pose.bar], load: pose.bar, pivots: [pose.hip, shoulder] };
    case "bench": return { joints: [shoulder, pose.elbow, pose.wrist], load: pose.wrist, pivots: [shoulder] };
  }
}

function Elevation({ pose, project, ghost }: { pose: LeverPose; project: Project; ghost?: boolean }) {
  const view = elevation(pose);
  const joints = view.joints.map(project);
  const pivots = view.pivots.map(project);
  const { x, y } = project(view.load);
  const top = Math.min(y, ...pivots.map(p => p.y));
  const arms = pivots.filter(p => p.x !== x).map(p => `M${p.x} ${p.y}H${x}`).join("");
  return <g stroke={ghost ? "var(--text-soft)" : "var(--accent)"} opacity={ghost ? .8 : 1}
    strokeDasharray={ghost ? "5 4" : undefined}>
    <polyline points={joints.map(p => `${p.x},${p.y}`).join(" ")} strokeLinejoin="round" strokeWidth={ghost ? 2.5 : 5.5} />
    <g stroke={ghost ? undefined : "var(--warn)"} strokeWidth={ghost ? 1.5 : 2.5}>
      {top < y && <path d={`M${x} ${top}V${y}`} strokeWidth={1.6} />}
      <path d={`M${x} ${y}V162`} />
      {arms && <path d={arms} />}
      {!ghost && <path d={`M${x} 170l-5 -10h10Z`} fill="var(--warn)" stroke="none" />}
    </g>
    {joints.map((p, i) => (p.x !== x || p.y !== y) && <circle key={i} cx={p.x} cy={p.y} r={4.5}
      strokeWidth={ghost ? 1.8 : 2.6} fill={ghost ? "none" : "var(--surface-2)"} />)}
    <circle cx={x} cy={y} r={7} strokeWidth={2.5} stroke={ghost ? undefined : "var(--text)"}
      fill={ghost ? "none" : "var(--surface-2)"} />
    {!ghost && <circle cx={x} cy={y} r={2.8} fill="var(--warn)" stroke="none" />}
  </g>;
}

// Вид сверху: к ногам — вниз экрана. Крест в круге обозначает силу вглубь,
// а не вдоль грифа или в сторону ног.
function plan(pose: Bench) {
  const [left, right] = [-1, 1].map(sign => ({ x: sign * pose.shoulders / 2, y: 0 }));
  const [a, b] = [-1, 1].map(sign => ({ x: sign * pose.grip / 2, y: -pose.forward }));
  return [left, right, a, b];
}

function BenchPlan({ pose, project, ghost }: { pose: Bench; project: Project; ghost?: boolean }) {
  const [left, right, a, b] = plan(pose).map(project);
  return <g stroke="var(--text-soft)" strokeWidth={ghost ? 2 : 3} opacity={ghost ? .8 : 1}
    strokeDasharray={ghost ? "5 4" : undefined}>
    <path d={`M${left.x} ${left.y}H${right.x}`} stroke={ghost ? undefined : "var(--accent)"} strokeWidth={ghost ? 2 : 5} />
    <path d={`M${a.x - 10} ${a.y}H${b.x + 10}`} stroke={ghost ? undefined : "var(--text)"} />
    {[[left, a], [right, b]].map(([shoulder, wrist], i) => <g key={i}>
      {(shoulder.x !== wrist.x || shoulder.y !== wrist.y) && <line x1={shoulder.x} y1={shoulder.y}
        x2={wrist.x} y2={wrist.y} stroke={ghost ? undefined : "var(--warn)"} />}
      <circle cx={shoulder.x} cy={shoulder.y} r={4.5} fill={ghost ? "none" : "var(--surface-2)"}
        stroke={ghost ? undefined : "var(--accent)"} />
      <g transform={`translate(${wrist.x} ${wrist.y})`} stroke={ghost ? undefined : "var(--warn)"} strokeWidth={2}>
        <circle r={6.5} fill={ghost ? "none" : "var(--surface-2)"} />
        {!ghost && <path d="M-2.7 -2.7L2.7 2.7M-2.7 2.7L2.7 -2.7" />}
      </g>
    </g>)}
  </g>;
}

export function LeverDiagram({ pose, reference }: { pose: LeverPose; reference?: LeverPose }) {
  const previous = reference?.kind === pose.kind ? reference : undefined;
  const poses = previous ? [previous, pose] : [pose];
  const bench = pose.kind === "bench";
  const vertical = frame(poses.flatMap(p => {
    const { joints, load } = elevation(p);
    return [...joints, load];
  }), bench ? 240 : 160, 78, bench ? 126 : 284);
  const horizontal = bench ? frame(poses.flatMap(p => p.kind === "bench" ? plan(p) : []), 80, 90, 124) : undefined;
  const scale = Math.min(vertical.scale, horizontal?.scale ?? vertical.scale);
  const side = vertical.project(scale);
  const above = horizontal?.project(scale);
  return <svg className="lever-diagram" aria-hidden="true" viewBox="0 0 320 180" width="100%" fill="none">
    <rect width="320" height="180" rx="12" fill="var(--surface-2)" />
    <path d={grid} stroke="var(--line)" strokeWidth={.85} />
    {above && pose.kind === "bench" && <>
      <path d="M160 6V174" stroke="var(--text-soft)" opacity={.35} />
      {previous?.kind === "bench" && <BenchPlan pose={previous} project={above} ghost />}
      <BenchPlan pose={pose} project={above} />
    </>}
    {previous && <Elevation pose={previous} project={side} ghost />}
    <Elevation pose={pose} project={side} />
  </svg>;
}
