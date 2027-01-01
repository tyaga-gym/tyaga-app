import { useMemo, useState } from "react";
import { ArrowUpRight, ChevronDown, Ruler, SlidersHorizontal } from "lucide-react";
import { leverKind } from "@tyaga-app/core/domain/LeverSimulation";
import { LeverSimulator } from "./LeverSimulator";
import { biomechanicsPassport, type PassportMovement } from "@tyaga-app/core/domain/BiomechanicsPassport";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { formatCm } from "@tyaga-app/core/domain/LeverMeasurements";
import type { WeakLinkSource } from "@tyaga-app/core/domain/WeakLinkAnalyzer";
import { quantity } from "@tyaga-app/core/lib/quantity";
import type { Workout } from "@tyaga-app/core/lib/types";
import { ArmDiagram } from "../../components/ArmDiagram";
import Modal from "../../components/Modal";
import { useBiomechanicsProfile } from "../../lib/useBiomechanicsProfile";
import { useLiveClock } from "../../lib/useNow";
import { BiomechanicsProfileSettings } from "../modals/BiomechanicsProfileSettings";
import { PhaseSourceDays } from "./PhaseReport";

type Actions = { onOpen: (source: WeakLinkSource) => void; onStrength: (key: string) => void };
type Props = Actions & { accountId: string; workouts: Workout[]; timeZone: string; today: string };
type Passport = ReturnType<typeof biomechanicsPassport>;

function Proportions({ body, longLevers }: { body: Passport["body"]; longLevers: boolean }) {
  return <section className="bio-section" aria-label="Пропорции по замерам">
    {body.count === 0 ? <p>Начни с пары замеров: бедро и голень для приседа или плечо и предплечье для жима. Остальные поля можно оставить пустыми.</p>
      : <p>Сравнивай линии внутри одной пары. У каждой пары свой масштаб.</p>}
    {body.biacromialCm != null && <div className="bio-line"><span>Ширина плеч</span><strong>{formatCm(body.biacromialCm)}</strong></div>}
    <div className="bio-pairs">
      {body.groups.map(({ title, fields, note }) => {
        const max = Math.max(...fields.map(f => f.cm ?? 0));
        return <section key={title} className="bio-pair">
          <h3>{title}</h3>
          <dl>{fields.map(({ key, label, cm }) => <div key={key}>
            <dt>{label}</dt><dd>{cm == null ? "Нет замера" : formatCm(cm)}</dd>
            {cm != null && <dd aria-hidden="true"><i style={{ width: `${max ? cm / max * 100 : 0}%` }} /></dd>}
          </div>)}</dl>
          <p>{note}</p>
        </section>;
      })}
    </div>
    {(body.measurements.ankleLeftCm != null || body.measurements.ankleRightCm != null) &&
      <p>Тест у стены показывает расстояние от стопы до стены. Он не задаёт глубину приседа.</p>}
    {longLevers && <p>«Длинные конечности» — твоя настройка подсказок. Она не меняет замеры и расчёты паспорта.</p>}
  </section>;
}

function phaseCaption({ observation: obs }: PassportMovement) {
  if (!obs || !obs.marked) return "Нет отметок с RIR 0–3";
  if (obs.repeat) return `${obs.labels[obs.repeat.phase]} · ${obs.repeat.count} из ${obs.days.length} дней`;
  if (obs.issue) return "Отметки без сравнения";
  return obs.marked < 3 ? `Дней с отметкой: ${obs.marked} из ${obs.days.length}` : "Нет устойчивого совпадения";
}

type Explore = { onSimulate: (row: PassportMovement) => void };
function Movement({ row, onOpen, onStrength, onSimulate }: Actions & Explore & { row: PassportMovement }) {
  const [open, setOpen] = useState(false);
  const { model, observation, technique, source, ankleNote } = row;
  return <details className="bio-move" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>
      <span>{row.name}</span><ChevronDown size={18} aria-hidden="true" />
      <small>{technique || "Параметры техники не записаны"}</small>
      <strong className={row.recurring ? "bio-repeat" : undefined}>{phaseCaption(row)}</strong>
    </summary>
    {open && <div className="bio-section">
      <div className="bio-line">
        <span>{quantity(row.dates, "день", "дня", "дней")} в журнале</span>
        <button type="button" className="bio-action" onClick={() => onOpen(source)}>
          Подход · {DateText.day(source.workout.date)} <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
      {model?.text && <section className="bio-model" aria-label="Оценка по замерам">
        <h3>По текущим замерам</h3>
        <p>{model.text}</p>
        <ArmDiagram model={model.arm} />
        <small>{model.limit}</small>
      </section>}
      {model?.missing && <p>{model.missing}</p>}
      {leverKind(row.entry) && <button type="button" className="button secondary" onClick={() => onSimulate(row)}>
        <SlidersHorizontal size={17} aria-hidden="true" />Разобрать в симуляторе
      </button>}
      {ankleNote && <p><b>Тест у стены.</b> {ankleNote}. По тесту нельзя определить глубину или отрыв пятки в движении.</p>}
      {observation?.marked ? <>
        <h3>Где было тяжелее</h3>
        {observation.issue && <p>{observation.issue}</p>}
        {observation.repeat?.phase === "even" && <p>Усилие ощущалось равномерным. Трудный участок не выделяется.</p>}
        {row.recurring && <p>Участок повторяется по твоим отметкам. Они не показывают, какая мышца слабее и что стало причиной.</p>}
        <details className="phase-source">
          <summary>Отметки по дням · {observation.marked} из {observation.days.length}</summary>
          <PhaseSourceDays report={observation} entry={row.entry} onOpen={onOpen} />
        </details>
      </> : <p>В выполненном подходе укажи запас повторов (RIR) и выбери «Где было тяжелее?». Пропуск не означает равномерное усилие.</p>}
      {!!observation?.other && <p>Отметки вне подтверждённого RIR 0–3: {observation.other}. В сравнение не входят.</p>}
      <button type="button" className="button secondary" onClick={() => onStrength(row.key)}>Открыть в «Силе»</button>
    </div>}
  </details>;
}

function Movements({ data, onOpen, onStrength, onSimulate }: Actions & Explore & { data: Passport }) {
  const [limit, setLimit] = useState(4);
  const { movements, from, through, recurring } = data;
  return <section className="bio-section" aria-label="Движения из журнала">
    <p>12 недель · {DateText.day(from)} — {DateText.day(through)}</p>
    {recurring > 0 && <p className="bio-emphasis">Варианты с повторяющимся трудным участком: {recurring} из {movements.length}.</p>}
    {movements.length === 0 && <p>Пока нет записей для разбора. Сохрани рабочий подход, например в приседе или жиме. Укажи технику или отметь, где было тяжелее.</p>}
    {movements.slice(0, limit).map(row => <Movement key={row.key} row={row} onStrength={onStrength} onOpen={onOpen} onSimulate={onSimulate} />)}
    {limit < movements.length && <button type="button" className="button secondary" onClick={() => setLimit(n => n + 8)}>
      Показать ещё · осталось {movements.length - limit}
    </button>}
    <details className="bio-method">
      <summary>Как читать паспорт</summary>
      <p>Берём обычные рабочие подходы из проверенных упражнений с разбором техники или отметками. Варианты техники, стороны и тренажёры считаем отдельно. Разминка и разгрузка не входят.</p>
      <p>Сравниваем до пяти последних дней с запасом 0–3 повтора. Участок должен совпасть хотя бы в трёх днях и не менее чем в ¾ дней, включая последний. Несколько подходов в день дают один голос. Пропуски и разные ответы в один день не усиливают совпадение.</p>
      <p>Веса могут различаться. Замеры нужны для оценки расстояний, а не для определения трудного участка. Если изменить замеры, расчёт обновится, а записи останутся прежними.</p>
    </details>
  </section>;
}

export function BiomechanicsPassport({ accountId, workouts, timeZone, today, onOpen, onStrength }: Props) {
  const profile = useBiomechanicsProfile(accountId);
  const now = useLiveClock();
  const data = useMemo(() => biomechanicsPassport(workouts, profile, { timeZone, today, now }), [workouts, profile, timeZone, today, now]);
  const [simulation, setSimulation] = useState<PassportMovement | "example" | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [body, setBody] = useState(() => !data.movements.length);
  return <>
    <section className="bio-passport" aria-label="Мой биомеханический паспорт">
      <div className="bio-line">
        <div className="bio-switch" role="group" aria-label="Раздел паспорта">
          <button type="button" aria-pressed={!body} onClick={() => setBody(false)}>Движения · {data.movements.length}</button>
          <button type="button" aria-pressed={body} onClick={() => setBody(true)}>Замеры · {data.body.count}</button>
        </div>
        <button type="button" className="bio-action" onClick={() => setSimulation("example")}>
          <SlidersHorizontal size={17} aria-hidden="true" />Симулятор
        </button>
        <button type="button" className="bio-action" onClick={() => setMeasuring(true)}>
          <Ruler size={17} aria-hidden="true" />{data.body.count ? "Изменить замеры" : "Добавить замеры"}
        </button>
      </div>
      {body ? <Proportions body={data.body} longLevers={profile.longLevers} />
        : <Movements data={data} onOpen={onOpen} onStrength={onStrength} onSimulate={setSimulation} />}
    </section>
    {simulation && <Modal title="Симулятор рычагов" wide onClose={() => setSimulation(null)}>
      <LeverSimulator profile={data.body} row={simulation === "example" ? undefined : simulation} />
    </Modal>}
    {measuring && <Modal title="Мои замеры" onClose={() => setMeasuring(false)}>
      <BiomechanicsProfileSettings accountId={accountId} initiallyOpen />
    </Modal>}
  </>;
}
