import { lazy, Suspense, useMemo, useState } from "react";
import { ArrowDown, ChevronDown } from "lucide-react";
import { dateLabel, dateWindowLabel } from "@tyaga-app/core/lib/calendar";
import { PairList } from "../../components/MechanicalPairs";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { limitNames } from "@tyaga-app/core/domain/ExerciseFit";
import { gearNames, type Gear } from "@tyaga-app/core/domain/ExerciseGear";
import { JointPainStore } from "@tyaga-app/core/domain/JointGuardEngine";
import { prepareReviewDraft, reviewProgram, type ProgramReview, type ReviewInput } from "@tyaga-app/core/domain/ProgramReview";
import type { ReviewChange } from "@tyaga-app/core/domain/ReviewChanges";
import type { ReviewSource } from "@tyaga-app/core/domain/ReviewEvidence";
import { ExerciseAvoidStore } from "@tyaga-app/core/domain/SubstitutionPolicy";
import { useNow, useStorageRevision } from "../../lib/useNow";
import type { ReviewProps } from "./ProgramReviewDetails";

const fmt = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
const labels = { long: "Длинное", short: "Короткое", neutral: "Без акцента", unknown: "Неизвестно" };
const reasons = { coverage: "Сместить акцент", length: "Изменить положение мышцы", support: "Изменить опору или траекторию" };
const arrow = <ChevronDown size={17} aria-hidden="true" />;
function keys<T extends object>(record: T) { return Object.keys(record) as (keyof T)[]; }
function toggle<T>(values: readonly T[] = [], id: T) {
  return values.includes(id) ? values.filter(v => v !== id) : [...values, id];
}
type Filters = Pick<ReviewInput, "templateId" | "available" | "limits" | "focus" | "resting">;

function Sources({ rows }: { rows: ReviewSource[] }) {
  return <ul>{rows.map((row, i) => <li key={i}><b>{row.name} × {row.count}</b> · {row.day}
    <p>{row.position && `${labels[row.position]}. `}{row.reason}</p></li>)}</ul>;
}

function PlanDetails({ plan }: { plan: ProgramReview }) {
  const { positions, areas, lines } = plan;
  const sorted = [...areas].sort((a, b) => Number(!a.units) - Number(!b.units) || a.units / a.reference - b.units / b.reference);
  const low = sorted.filter(a => a.units < a.reference && a.units > 0);
  const bias = positions.filter(p => p.bias);
  const hints = plan.alert || plan.pause ? [] : lines.filter(l => l.cue && !plan.concerns.includes(l.name));
  return <div className="review-evidence">
    {!plan.template && !plan.unknown && low.length > 0 && <p className="review-note">
      Ниже ориентира: {low.slice(0, 2).map(a => `${a.label.toLocaleLowerCase("ru")} (${fmt(a.units)} из ${a.reference})`).join(", ")}{low.length > 2 && ` и ещё ${low.length - 2}`}. Это не обязательная норма.
    </p>}
    <details className="pair-plan">
      <summary>Похожие упражнения · пар для сравнения: {plan.comparisons.pairs.length}{arrow}</summary>
      <PairList report={plan.comparisons} />
    </details>
    <details>
      <summary>Нагрузка по участкам · {areas.length}{arrow}</summary>
      <p>Прямой подход даёт 1 усл. ед., косвенный — 0,5. Одна сторона вдвое снижает вклад, короткая частичная амплитуда умножает его на 0,65. Один подход может затрагивать несколько участков.</p>
      {!plan.template && <p>Ниже недельного ориентира среди нагруженных участков: {low.length}. Не обязательно добавлять в план каждый участок с нулевой оценкой.</p>}
      {sorted.map(a => a.units
        ? <details key={a.region} className="review-row"><summary><span>{a.label}<small>{a.direct} прям. · {a.indirect} косв. · {fmt(a.units)}{!plan.template && ` из ${a.reference}`} усл. ед.</small>
          {!plan.template && <span className="review-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, 100 * a.units / a.reference)}%` }} /></span>}
          {a.adjacent && <small>Прямая работа два дня подряд</small>}</span>{arrow}</summary><Sources rows={a.sources} /></details>
        : <p className="review-row" key={a.region}>{a.label} · нет в разобранной части</p>)}
    </details>
    <details>
      <summary>Положение мышцы · {bias.length} с одним акцентом{arrow}</summary>
      <p>Только прямые подходы. Сравниваем положения тела, не пик сопротивления. Выделяем от трёх подходов с одним акцентом, если других или неясных нет. Пропорция 50/50 не обязательна.</p>
      {positions.length === 0 && <p>Нет прямой работы на оцениваемые участки.</p>}
      {[...positions].sort((a, b) => Number(!!b.bias) - Number(!!a.bias)).map(p => {
        const total = p.long + p.short + p.neutral + p.unknown;
        return <details key={p.region} className="review-row"><summary><span>{p.label}
          <small>{keys(labels).filter(k => p[k]).map(k => `${labels[k]}: ${p[k]}`).join(" · ")}</small>
          <span className="review-bar" aria-hidden="true">{keys(labels).map(k => <i key={k} className={k} style={{ width: `${100 * p[k] / total}%` }} />)}</span>
        </span>{arrow}</summary><Sources rows={p.sources} /></details>;
      })}
    </details>
    {hints.length > 0 && <details><summary>По твоей биомеханике · {hints.length}{arrow}</summary>
      <p>Для первого рабочего подхода каждого движения. Проверь подсказки на разминке, не меняя вес по замерам.</p>
      {hints.map((l, i) => <div key={i} className="review-row"><b>{l.name} · {l.day}</b><p>{l.cue}</p></div>)}
    </details>}
  </div>;
}

function Change({ change: c, onDraft }: { change: ReviewChange; onDraft: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const n = c.line.dates.length;
  return <article className="review-change" aria-label={`${c.line.name} → ${c.nextName}`}>
    <div className="review-kicker">{reasons[c.kind]}</div>
    <strong>{c.line.day} · {c.line.dates.map(d => dateLabel(d)).join(", ")}</strong>
    <div className="review-path"><span>{c.line.name}</span>
      <span><ArrowDown size={16} aria-hidden="true" />{c.transfer ? "Перенести 1 подход" : `Заменить · ${c.line.count / n} подх.`}</span>
      <b>{c.nextName}</b></div>
    <p>{c.gear.map(g => gearNames[g]).join(" + ") || "Без инвентаря"}</p>
    <p>{c.reason}</p>{c.cue && <p>{c.cue}</p>}
    {c.positionEffect && <div className="review-delta"><small>{c.positionEffect.label} · прямые подходы за 7 дней</small>
      {c.positionEffect.rows.map(d => <div key={d.position}><span>{labels[d.position]}</span><b>{d.before} → {d.after}</b></div>)}
    </div>}
    {!!c.effects.length && <div className="review-delta"><small>Изменения за 7 дней · усл. ед.</small>
      {c.effects.map(d => <div key={d.label}><span>{d.label}</span><b>{fmt(d.before)} → {fmt(d.after)}</b></div>)}
    </div>}
    <p>Число рабочих подходов не меняется.{n > 1 && ` Правка повторится на каждом из ${n} занятий.`}</p>
    {confirm && <p role="status">Откроется черновик шаблона для всех его будущих занятий. У нового упражнения вес и помощь сброшены. Проверь повторы и нагрузку перед сохранением.</p>}
    <div className="review-actions">
      <button type="button" className={`button ${confirm ? "primary" : "secondary"}`} onClick={() => {
        if (confirm) onDraft();
        setConfirm(!confirm);
      }}>{confirm ? "Открыть черновик" : "Примерить правку"}</button>
      {confirm && <button type="button" className="button secondary" onClick={() => setConfirm(false)}>Отмена</button>}
    </div>
  </article>;
}

const ProgressionPanel = lazy(() => import("./ProgressionPanel"));
const ExerciseSelectionPanel = lazy(() => import("./ExerciseSelectionPanel"));
const TrainingEffectPanel = lazy(() => import("./TrainingEffectPanel"));
function inputFor(props: ReviewProps, filters: Filters, nowMs: number): ReviewInput {
  const { accountId, routines, workouts, timeZone, energyStatus, deload, readOnly } = props;
  return { ...filters, nowMs, routines, workouts, timeZone, energyStatus, readOnly, deloadUntil: deload?.until,
    profile: BiomechanicsProfileStore.read(undefined, accountId), pain: JointPainStore.read(undefined, nowMs, accountId),
    excluded: new Set(new ExerciseAvoidStore(accountId).ids()) };
}

export default function ProgramReviewPanel(props: ReviewProps) {
  // Если отметка о боли сделана между тиками, сверяем её с текущим временем, не с прошлой минутой.
  const nowMs = useNow(true, 60_000);
  const revision = useStorageRevision(["tyaga:joint-pain-change", "tyaga:avoid-exercises-change", "tyaga:biomechanics-profile-change", "tyaga:coach-trials-change", "storage", "focus"]);
  const [filters, setFilters] = useState<Filters>({});
  const [stale, setStale] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [progressOpen, setProgressOpen] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [effectOpen, setEffectOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const input = useMemo(() => {
    void revision; void nonce;
    return inputFor(props, filters, nowMs);
  }, [props, filters, revision, nowMs, nonce]);
  const plan = useMemo(() => reviewProgram(input), [input]);
  const update = (patch: Filters) => { setStale(false); setFilters({ ...filters, ...patch }); setNonce(n => n + 1); };
  const openDraft = (change: ReviewChange) => {
    const draft = prepareReviewDraft(inputFor(props, filters, Date.now()), change);
    const original = props.routines.find(r => r.id === draft?.id);
    if (!draft || !original) { setStale(true); setNonce(n => n + 1); return; }
    props.onDraft(original, draft);
  };
  const { available, limits } = filters;
  const kit = available === undefined ? "Любой" : !available.length ? "Без инвентаря" : `Выбрано: ${available.length}`;
  const adjacent = plan.areas.filter(a => a.adjacent);
  return <section className="review-body" aria-label="Разбор плана">
    <header><span className="review-kicker">{plan.template ? "Шаблон без дат" : `Ближайшие 7 дней · ${dateWindowLabel(plan)}`}</span>
      {(!!plan.templates.length || plan.template) && <label>Что разобрать<select value={filters.templateId ?? ""} onChange={event => update({ templateId: event.target.value || undefined, focus: undefined })}>
        <option value="">Все дни по расписанию</option>{plan.templates.map(t => <option key={t.id} value={t.id}>Без дат · {t.name}</option>)}
      </select></label>}
      <div className="review-stats">{[[plan.sessions.length, "Занятия"], [plan.total, "Подходы"], [plan.groups.length, "Совпадения"]].map(([n, key]) => <div key={key}><b>{n}</b><small>{key}</small></div>)}</div>
    </header>
    {plan.alert && <p role="alert" className="review-alert">{plan.alert}</p>}
    {plan.pause && <p className="review-note">{plan.pause}</p>}
    {!plan.total && <p>На выбранный период нет плановых рабочих подходов. Проверь дни и переносы{plan.templates.length ? " или выбери шаблон без дат" : ""}.</p>}
    <details><summary>Что вошло в расчёт{arrow}</summary>
      {plan.sessions.map((s, i) => <p key={i}>{!plan.template && `${dateLabel(s.date)} · `}<b>{s.day}</b> · {s.count} подх.{s.originalDate !== s.date && ` · перенос с ${dateLabel(s.originalDate)}`}{s.locked && !plan.template && " · без правок"}</p>)}
      {!!plan.unknown && <p>Подходов без разметки: {plan.unknown}. В числе подходов они есть, в оценке участков — нет.</p>}
      {!plan.template && !!plan.templates.length && <p>Шаблонов без расписания вне расчёта: {plan.templates.length}.</p>}
      {plan.warnings.map(text => <p key={text}>{text}</p>)}
    </details>
    {props.accountId && !props.demo && !props.readOnly && !!plan.lines.length && <details className="selection-review" name="review-journal" onToggle={e => setSelectionOpen(e.currentTarget.open)}>
      <summary><span>Персональный подбор<small>Что оставить, что проверить и когда рассмотреть замену</small></span>{arrow}</summary>
      {selectionOpen && <Suspense fallback={<p role="status">Сверяем упражнения с журналом…</p>}>
        <ExerciseSelectionPanel key={input.templateId ?? ""} input={input} plan={plan}
          onOpenWorkoutSource={props.onOpenWorkoutSource} onOpenExerciseDetail={props.onOpenExerciseDetail} />
      </Suspense>}
    </details>}
    {!props.demo && !props.readOnly && !plan.template && <details className="personal-review" name="review-journal" onToggle={e => setCoachOpen(e.currentTarget.open)}>
      <summary><span>Личный тренер<small>Выбери один совет и проверь результат на двух тренировках</small></span>{arrow}</summary>
      {coachOpen && <Suspense fallback={<p role="status">Проверяем выбранные советы…</p>}>
        <ProgressionPanel input={input} plan={plan} config={props} view="coach" refresh={() => inputFor(props, filters, Date.now())} />
      </Suspense>}
    </details>}
    {!plan.template && props.routines.some(r => r.days.length || r.eightDayCycle || r.occurrenceOverrides?.some(o => o.to)) &&
      <details className="meso-review" name="review-journal" onToggle={e => setBlockOpen(e.currentTarget.open)}>
        <summary><span>План мезоцикла<small>Нагрузочные недели, разгрузка и следующий блок</small></span>{arrow}</summary>
        {blockOpen && <Suspense fallback={<p role="status">Сверяем расписание и журнал…</p>}>
          <ProgressionPanel input={input} plan={plan} config={props} view="block" />
        </Suspense>}
      </details>}
    {!plan.template && plan.lines.length > 0 && <details className="effect-review" name="review-journal" onToggle={e => setEffectOpen(e.currentTarget.open)}>
      <summary><span>Эффективность тренировок<small>Результаты упражнений, число подходов и сравнение блоков</small></span>{arrow}</summary>
      {effectOpen && <Suspense fallback={<p role="status">Сверяем результаты по журналу…</p>}>
        <TrainingEffectPanel input={input} plan={plan} />
      </Suspense>}
    </details>}
    {!!plan.total && <>
      <PlanDetails plan={plan} />
      <div className="review-recovery"><strong>Восстановление сейчас</strong>
        {plan.recovery.length ? <><p>Заметная недавняя нагрузка. Варианты с этими мышцами пока не предлагаем:</p>
          {plan.recovery.map(r => <p key={r.label}><b>{r.label}</b> · {r.direct} прям. и {r.indirect} косв. за 10 дней{r.last && ` · последняя запись ${dateLabel(r.last)}`}</p>)}</>
          : <p>{plan.hasHistory ? "По журналу за 10 дней нет выраженной остаточной нагрузки." : "Нет данных о динамической работе за 10 дней. Готовность неизвестна."}</p>}
        {!!adjacent.length && <p>Прямая работа в соседние дни: {adjacent.map(a => a.label).join(", ")}. Если усталость сохраняется, проверь интервал между занятиями.</p>}
        {!!plan.concerns.length && <p>Проверь движения с учётом дискомфорта: {plan.concerns.join(", ")}.</p>}
        {plan.deficit && <p>При дефиците энергии не пытайся закрыть все ориентиры за одну неделю.</p>}
        <small>Это оценка по записям, а не прогноз на всю неделю. Ориентируйся на самочувствие.</small>
        {!plan.template && !plan.alert && <button type="button" className="review-pill" aria-pressed={!!filters.resting} onClick={() => update({ resting: !filters.resting })}>Нужен отдых</button>}
      </div>
      {!plan.template && plan.lines.length > 0 && <details className="weekly-review" name="review-journal" onToggle={e => setVolumeOpen(e.currentTarget.open)}>
        <summary><span>Недельный объём по мышцам<small>Где добавить подход, сохранить объём или снизить нагрузку</small></span>{arrow}</summary>
        {volumeOpen && <Suspense fallback={<p role="status">Сверяем четыре недели журнала…</p>}>
          <ProgressionPanel input={input} plan={plan} config={props} view="weekly" />
        </Suspense>}
      </details>}
      {!plan.template && plan.lines.length > 0 && <details className="adaptation" name="review-journal" onToggle={e => setProgressOpen(e.currentTarget.open)}>
        <summary><span>Прогрессия по журналу<small>Веса, повторы и запас на следующее занятие</small></span>{arrow}</summary>
        {progressOpen && <Suspense fallback={<p role="status">Сравниваем рабочие серии…</p>}>
          <ProgressionPanel input={input} plan={plan} config={props} />
        </Suspense>}
      </details>}
      {!plan.template && !plan.alert && !plan.pause && <>
        <h3>Что можно изменить</h3>
        <p>Каждый вариант рассчитан отдельно. Нажатие не сохраняет программу.</p>
        <label>Приоритетный участок<select value={filters.focus ?? ""} onChange={event => update({ focus: plan.areas.find(a => a.region === event.target.value)?.region })}>
          <option value="">Без приоритета</option>{plan.areas.map(a => <option key={a.region} value={a.region}>{a.label}</option>)}
        </select></label>
        <details><summary>Инвентарь · {kit}{arrow}</summary><div className="review-pills">
          <button type="button" aria-pressed={available === undefined} onClick={() => update({ available: undefined })}>Любой</button>
          <button type="button" aria-pressed={available?.length === 0} onClick={() => update({ available: [] })}>Без инвентаря</button>
          {keys(gearNames).map((id: Gear) => <button key={id} type="button" aria-pressed={!!available?.includes(id)} onClick={() => update({ available: toggle(available, id) })}>{gearNames[id]}</button>)}
        </div></details>
        <details><summary>Ограничения движения{limits?.length ? ` · ${limits.length}` : ""}{arrow}</summary><div className="review-pills">
          {keys(limitNames).map(id => <button key={id} type="button" aria-pressed={!!limits?.includes(id)} onClick={() => update({ limits: toggle(limits, id) })}>{limitNames[id]}</button>)}
        </div></details>
        {stale && <p role="status">Условия изменились. Проверь обновлённый разбор.</p>}
        {!plan.changes.length && <p className="review-note" role="status">Подходящей правки без добавления подходов не нашлось. Условия не изменены. Упражнения с заданной техникой и сложные схемы меняй вручную.</p>}
        <div className="review-grid">{plan.changes.map(c => <Change key={`${nonce}:${JSON.stringify(c)}`} change={c} onDraft={() => openDraft(c)} />)}</div>
      </>}
    </>}
  </section>;
}
