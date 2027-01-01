import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ProgressOverview as Overview, OVERVIEW_PERIODS, type OverviewPeriod } from "@tyaga-app/core/domain/ProgressOverview";
import { browserTimeZone } from "@tyaga-app/core/lib/calendar";
import type { BodyweightEntry } from "@tyaga-app/core/domain/BodyweightTracker";
import type { WeakLinkSource } from "@tyaga-app/core/domain/WeakLinkAnalyzer";
import { StrengthTotal } from "@tyaga-app/core/domain/StrengthTotal";
import { DAY_NAMES } from "@tyaga-app/core/domain/TrainingProgram";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { VolumeLabel } from "@tyaga-app/core/domain/VolumeLabel";
import { SeriesGoalsOverview } from "../features/progress/SeriesGoalCard";
import { BiomechanicsPassport } from "../features/progress/BiomechanicsPassport";
import { ProgressCalendar } from "../features/progress/ProgressCalendar";
import { PersonalTrends } from "../features/progress/PersonalTrends";
import { EffectivenessReport } from "../features/progress/EffectivenessReport";
import { ExerciseChanges } from "../features/progress/ExerciseChanges";
import type { SupplementsState } from "@tyaga-app/core/domain/Supplements";
import { useUnifiedAthleteState } from "../hooks/useUnifiedAthleteState";
import { BodyweightStrengthCard } from "./BodyweightStrengthCard";
import WeeklyTrendChart from "./WeeklyTrendChart";
import { Conditions, WeekInReview } from "./WeekInReview";
import StrengthTotalCard from "./StrengthTotalCard";
import StrengthForecastCard from "./StrengthForecastCard";
import WeakLinkRadarCard from "./WeakLinkRadarCard";
import HypertrophyAuditCard from "./HypertrophyAuditCard";
import { quantity } from "@tyaga-app/core/lib/quantity";
import { fmt, type Workout, type Settings, type Routine } from "@tyaga-app/core/lib/model";

function AnalysisSection({
  title,
  hint,
  initiallyOpen = false,
  children,
}: {
  title: string;
  hint?: string;
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const summary = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!initiallyOpen) return;
    setOpen(true);
    const id = requestAnimationFrame(() => {
      summary.current?.focus({ preventScroll: true });
      summary.current?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(id);
  }, [initiallyOpen]);

  return (
    <details className="progress-disclosure" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary ref={summary}>
        {hint ? (
          <>
            <span>{title}</span>
            <small>{hint}</small>
          </>
        ) : (
          title
        )}
      </summary>
      {open ? <div className="tel-panel progress-analysis-body">{children}</div> : null}
    </details>
  );
}

function PeriodMuscles({ current, timeZone, now }: { current: Workout[]; timeZone: string; now: Date }) {
  const { groups, unmarkedSets } = useMemo(
    () => Overview.muscleVolume(current, timeZone, now), [current, timeZone, now],
  );
  return (
    <div className="overview-muscles">
      {groups.length ? (
        <>
          <p className="progress-caption">
            Прямой подход даёт 1, косвенный — 0,5. Стабилизация не входит в объём.
            Один подход может задействовать несколько групп.
          </p>
          <dl>
            {groups.map(({ muscle, muscleName, actualSets, directSets, indirectSets }) => (
              <div key={muscle}>
                <dt>{muscleName}</dt>
                <dd><strong>{fmt(actualSets)} экв. подх.</strong></dd>
                <dd className="progress-caption">Прямых: {directSets} · косвенных: {indirectSets}</dd>
              </div>
            ))}
          </dl>
          <p className="progress-caption">Здесь — весь выбранный период. Во вкладке «Мышцы» цели учитывают только прямые подходы за календарную неделю.</p>
        </>
      ) : <p className="progress-caption">Нет подходов с разметкой мышц за этот период.</p>}
      {unmarkedSets > 0 && <p className="progress-caption">Без разметки мышц: {quantity(unmarkedSets, "подход", "подхода", "подходов")}. В сводке они учтены.</p>}
    </div>
  );
}
const compactPeriod: Record<OverviewPeriod, string> = {
  "30d": "30 дн",
  "90d": "90 дн",
  "4w": "4 нед",
  "8w": "8 нед",
  "12w": "12 нед",
  "6m": "6 мес",
  year: "Год",
  all: "Всё",
};

const percent = (value: number) => (value > 0 ? "+" : "") + value + "%";

export default function ProgressOverview({
  demo,
  accountId,
  workouts,
  routines,
  supplements,
  today,
  settings,
  bodyMassKg,
  weighIns,
  onStrength,
  onOpenExerciseDetail,
  onOpenWorkoutSource,
  openAnalysis,
  coach,
  deload,
}: {
  deload?: import("@tyaga-app/core/domain/DeloadPlan").DeloadPlanRecord | null;
  demo?: boolean;
  accountId: string;
  workouts: Workout[];
  routines: Routine[];
  supplements?: SupplementsState;
  today: string;
  settings: Settings;
  bodyMassKg: number | null;
  weighIns?: readonly BodyweightEntry[];
  onStrength: (key: string) => void;
  onOpenExerciseDetail: (exerciseId: string) => void;
  onOpenWorkoutSource: (source: WeakLinkSource) => void;
  openAnalysis: boolean;
  coach: ReactNode;
}) {
  const [period, setPeriod] = useState<OverviewPeriod>("4w");
  const [compareOpen, setCompareOpen] = useState(false);
  const zone = settings.timeZone ?? browserTimeZone();
  const athleteState = useUnifiedAthleteState({
    workouts,
    routines,
    today,
    timeZone: zone,
    accountId,
    supplements,
    enabled: workouts.length > 0,
  });
  const summary = useMemo(() => {
    const now = new Date();
    const days = Overview.days(period, workouts, zone, now, today);
    const data = Overview.calculate(workouts, days, zone, now, today);
    const buckets = data.workouts ? Overview.weekly(data.current, data.start, data.end, zone, now) : [];
    const pulse = StrengthTotal.weekdayPulse(data.current, zone, now);
    return { data, buckets, pulse, now };
  }, [period, workouts, zone, today]);
  const { data, buckets, pulse } = summary;
  const shortVolume = VolumeLabel.short(data.volumeKg);
  const exactVolume = VolumeLabel.kilograms(data.volumeKg);
  const reportProps = { workouts, timeZone: zone, now: summary.now, accountId: demo ? undefined : accountId, onStrength };
  const total = useMemo(() => StrengthTotal.fromWorkouts(workouts, zone, bodyMassKg), [workouts, zone, bodyMassKg]);
  const selectedPeriod = OVERVIEW_PERIODS.find((p) => p.id === period)!;
  const periodLabel = period === "all" ? "За всё время" : "За " + selectedPeriod.label.toLowerCase();

  return (
    <div className="progress-overview tel-panel">
      {!demo && <SeriesGoalsOverview accountId={accountId} workouts={workouts} timeZone={zone} today={today} onStrength={onStrength}
        routines={routines} bodyMassKg={bodyMassKg} minorMode={settings.minorMode} deload={deload} />}
      <section className="progress-analysis-accordion progress-insights" aria-label="Календарь и анализ прогресса">
        <AnalysisSection title="Календарь прогресса" hint="Недели, месяцы и регулярность">
          <ProgressCalendar workouts={workouts} today={today} timeZone={zone} onOpen={onOpenWorkoutSource} />
        </AnalysisSection>
        <AnalysisSection title="Недельный отчёт" hint="Прошлая полная неделя · сравнение и плато">
          <WeekInReview {...reportProps} today={today} />
        </AnalysisSection>
        {!demo && accountId && <AnalysisSection key={accountId} title="Биомеханический паспорт" hint="Замеры · 12 недель тренировок">
          <BiomechanicsPassport accountId={accountId} workouts={workouts} today={today} timeZone={zone}
            onStrength={onStrength} onOpen={onOpenWorkoutSource} />
        </AnalysisSection>}
      </section>
      <div className="progress-overview-main">
        {buckets.length > 0 && (
          <section className="progress-activity" aria-label="Динамика нагрузки">
            <WeeklyTrendChart buckets={buckets} />
            <section className="pulse-strip" aria-label="Дни тренировок">
              <h2>По дням недели</h2>
              <dl className="pulse-days">
                {DAY_NAMES.map((day, index) => {
                  const count = pulse.counts[index];
                  return (
                    <div className="pulse-day" key={day}>
                      <dt>{day}</dt>
                      <dd>
                        {count}
                        <span className="pulse-day-track" aria-hidden="true">
                          <span className="pulse-day-bar" style={{ height: `${count ? (count / pulse.max) * 100 : 0}%` }} />
                        </span>
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          </section>
        )}

        <div className="overview-strength-history">
          <h2>Сила за всё время</h2>
          <p className="progress-caption">В каждом движении 1ПМ — оценка максимума на один повтор. Под оценкой — вес × повторы и дата из журнала.</p>
          <StrengthTotalCard summary={total} bodyMassKg={bodyMassKg} onOpenLift={onStrength} />
        </div>
      </div>

      <section className="progress-analysis-accordion progress-insights" aria-label="Разбор динамики">
        {!demo && accountId && <AnalysisSection key={`results:${accountId}`} title="Эффективность упражнений" hint="Рост, плато и сравнение техники · 12 недель">
          <EffectivenessReport workouts={workouts} today={today} timeZone={zone} onStrength={onStrength} onOpen={onOpenWorkoutSource} />
        </AnalysisSection>}
        <AnalysisSection title="Где замедлился прогресс" hint="Упражнения и группы мышц">
          <PersonalTrends workouts={workouts} today={today} timeZone={zone} onStrength={onStrength} onOpen={onOpenWorkoutSource} />
        </AnalysisSection>
      </section>

      <section className="tel-card progress-summary" aria-label="Сводка прогресса">
        <header className="progress-summary-head">
          <div>
            <h2>Сводка за период</h2>
            <p className="overview-period progress-caption">
              {periodLabel}: <time dateTime={data.start}>{DateText.day(data.start)}</time> —{" "}
              <time dateTime={data.end}>{DateText.day(data.end)}</time>
            </p>
          </div>
          <div className="tel-pill-row progress-periods" role="group" aria-label="Период прогресса">
            {OVERVIEW_PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="tel-pill-btn"
                aria-pressed={p.id === period}
                aria-label={p.label}
                onClick={() => setPeriod(p.id)}
              >
                <span className="progress-period-long">{p.label}</span>
                <span className="progress-period-short" aria-hidden="true">{compactPeriod[p.id]}</span>
              </button>
            ))}
          </div>
        </header>

        {data.workouts ? (
          <div className="overview-recorded">
            <h3>Записанная работа</h3>
            <dl className="progress-metrics">
              <div>
                <dt>Тренировки</dt>
                <dd>{data.workouts}</dd>
                <dd className="progress-caption">Активных недель: {data.activeWeeks} из {data.totalWeeks}</dd>
              </div>
              <div>
                <dt>Рабочие подходы</dt>
                <dd>{data.sets}</dd>
                {data.workloadChange !== null && (
                  <dd className="progress-caption">{percent(data.workloadChange)} к прошлому периоду</dd>
                )}
              </div>
              <div>
                <dt>Тоннаж</dt>
                <dd>{shortVolume}</dd>
                <dd className="progress-caption">
                  {shortVolume !== exactVolume && `${exactVolume} · `}
                  {VolumeLabel.overviewCaption(data.volumeKg, data.volumeUnknown)}
                </dd>
              </div>
              <div>
                <dt>RIR указан</dt>
                <dd>{data.sets === data.timedSets ? "—" : `${data.knownRirSets} из ${data.sets - data.timedSets}`}</dd>
                <dd className="progress-caption">
                  {data.avgRir === null ? "Нет данных о запасе" : `Средний RIR: ${fmt(data.avgRir)}`}
                </dd>
              </div>
            </dl>
            <p className="progress-caption">
              Разминка не входит в сводку. RIR — запас повторений.
              {data.timedSets > 0 && ` Подходы на время (${data.timedSets}) не требуют RIR.`}
              {data.unknownRirSets > data.timedSets && ` Пропуск не означает отказ. Без RIR: ${data.unknownRirSets - data.timedSets}. Эти подходы учтены${data.knownRirSets ? ", но не входят в среднее" : ""}.`}
            </p>
          </div>
        ) : <p className="progress-caption">За этот период нет рабочих подходов.</p>}
        {period !== "all" && (data.workouts > 0 || data.previousWorkouts > 0) ? (
          <details
            className="progress-disclosure progress-period-compare"
            open={compareOpen}
            onToggle={(event) => setCompareOpen(event.currentTarget.open)}
          >
            <summary><span>Сравнить с прошлым периодом</span></summary>
            {compareOpen && <Conditions key={period} {...reportProps} data={data} />}
          </details>
        ) : null}
        {data.workouts >= 2 && <ExerciseChanges key={period} workouts={workouts} from={data.start} through={data.end}
          timeZone={zone} now={summary.now} onStrength={onStrength} />}
        {data.workouts > 0 && (
          <div className="overview-calculations">
            <h3>Расчёты за период</h3>
            {period !== "all" && (
              <div className="overview-strength-change">
                <strong>Расчётный 1ПМ</strong>
                <b>{data.strengthChange === null ? "—" : percent(data.strengthChange)}</b>
                <p className="progress-caption">
                  {data.comparedLifts
                    ? `Среднее изменение лучших оценок к прошлому периоду · ${quantity(data.comparedLifts, "упражнение", "упражнения", "упражнений")}.`
                    : "Для сравнения нужны оценки одного и того же упражнения в обоих периодах."}
                </p>
              </div>
            )}
            <AnalysisSection title="Объём по мышцам за период">
              <PeriodMuscles current={data.current} timeZone={zone} now={summary.now} />
            </AnalysisSection>
          </div>
        )}
      </section>

      {athleteState &&
      (athleteState.energy.trendWeightKg !== null ||
        athleteState.energy.coupling.shortTerm.quadrant !== "INSUFFICIENT_DATA") ? (
        <BodyweightStrengthCard state={athleteState} />
      ) : null}

      <section className="progress-analysis-accordion" aria-label="Дополнительный анализ">
        <AnalysisSection title="Дополнительный анализ" initiallyOpen={openAnalysis}>
          {coach}
        </AnalysisSection>
        <AnalysisSection title="Тренировочный DOTS и прогноз целей" hint="По расчётным 1ПМ: присед, жим, тяга">
          <StrengthForecastCard
            accountId={accountId}
            workouts={workouts}
            today={today}
            timeZone={zone}
            weighIns={weighIns}
            onOpenLift={onStrength}
          />
        </AnalysisSection>
        <AnalysisSection title="Пропорции силы и слабые звенья" hint="6 осей баланса">
          <WeakLinkRadarCard
            accountId={accountId}
            workouts={workouts}
            today={today}
            timeZone={zone}
            bodyMassKg={bodyMassKg}
            onOpenExerciseDetail={onOpenExerciseDetail}
            onOpenWorkoutSource={onOpenWorkoutSource}
          />
        </AnalysisSection>
        <AnalysisSection title="Аудит гипертрофии" hint="Покрытие 18 областей по разметке упражнений">
          <HypertrophyAuditCard
            accountId={accountId}
            workouts={workouts}
            routines={routines}
            today={today}
            timeZone={zone}
            bodyMassKg={bodyMassKg}
            onOpenExerciseDetail={onOpenExerciseDetail}
          />
        </AnalysisSection>
      </section>
    </div>
  );
}
