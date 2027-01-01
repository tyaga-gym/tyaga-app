import { useMemo, useState, type ReactNode } from "react";
import { ProgressOverview as Overview, OVERVIEW_PERIODS, type OverviewPeriod } from "@tyaga-app/core/domain/ProgressOverview";
import { browserTimeZone } from "@tyaga-app/core/lib/calendar";
import type { BodyweightEntry } from "@tyaga-app/core/domain/BodyweightTracker";
import type { WeakLinkSource } from "@tyaga-app/core/domain/WeakLinkAnalyzer";
import { StrengthTotal } from "@tyaga-app/core/domain/StrengthTotal";
import { DAY_NAMES } from "@tyaga-app/core/domain/TrainingProgram";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { VolumeLabel } from "@tyaga-app/core/domain/VolumeLabel";
import type { SupplementsState } from "@tyaga-app/core/domain/Supplements";
import { ProgressCalendar } from "../features/progress/ProgressCalendar";
import WeeklyTrendChart from "./WeeklyTrendChart";
import StrengthTotalCard from "./StrengthTotalCard";
import { quantity } from "@tyaga-app/core/lib/quantity";
import { fmt, type Workout, type Settings, type Routine } from "@tyaga-app/core/lib/model";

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

function PeriodMuscles({ current, timeZone, now }: { current: Workout[]; timeZone: string; now: Date }) {
  const { groups, unmarkedSets } = useMemo(
    () => Overview.muscleVolume(current, timeZone, now),
    [current, timeZone, now],
  );
  return (
    <div className="overview-muscles">
      {groups.length ? (
        <dl>
          {groups.map(({ muscle, muscleName, actualSets, directSets, indirectSets }) => (
            <div key={muscle}>
              <dt>{muscleName}</dt>
              <dd><strong>{fmt(actualSets)} экв. подх.</strong></dd>
              <dd className="progress-caption">Прямых: {directSets} · косвенных: {indirectSets}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="progress-caption">Нет подходов с разметкой мышц за этот период.</p>}
      {unmarkedSets > 0 && (
        <p className="progress-caption">
          Без разметки мышц: {quantity(unmarkedSets, "подход", "подхода", "подходов")}.
        </p>
      )}
    </div>
  );
}

/**
 * Clean, high-signal Progress Overview (de-slopped):
 *   1. Strength Total (Squat / Bench / Deadlift e1RM)
 *   2. Weekly Load Dynamics + Weekday Pulse
 *   3. Period Summary (4 crisp KPIs + optional muscle volume)
 *   4. Consistency Calendar
 */
export default function ProgressOverview({
  workouts,
  today,
  settings,
  bodyMassKg,
  onStrength,
  onOpenWorkoutSource,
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
  const zone = settings.timeZone ?? browserTimeZone();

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
  const total = useMemo(() => StrengthTotal.fromWorkouts(workouts, zone, bodyMassKg), [workouts, zone, bodyMassKg]);
  const selectedPeriod = OVERVIEW_PERIODS.find((p) => p.id === period)!;
  const periodLabel = period === "all" ? "За всё время" : "За " + selectedPeriod.label.toLowerCase();

  return (
    <div className="progress-overview tel-panel">
      {/* 1. Strength Total & Weekly Activity */}
      <div className="progress-overview-main">
        <div className="overview-strength-history">
          <h2>Силовой тотал (1ПМ)</h2>
          <p className="progress-caption">Расчётный максимум по приседу, жиму и тяге из твоего журнала.</p>
          <StrengthTotalCard summary={total} bodyMassKg={bodyMassKg} onOpenLift={onStrength} />
        </div>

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
                          <span
                            className="pulse-day-bar"
                            style={{ height: `${count ? (count / pulse.max) * 100 : 0}%` }}
                          />
                        </span>
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          </section>
        )}
      </div>

      {/* 2. Clean Period Summary */}
      <section className="tel-card progress-summary" aria-label="Сводка за период">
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
            <dl className="progress-metrics">
              <div>
                <dt>Тренировки</dt>
                <dd>{data.workouts}</dd>
                <dd className="progress-caption">Недель: {data.activeWeeks} из {data.totalWeeks}</dd>
              </div>
              <div>
                <dt>Рабочие подходы</dt>
                <dd>{data.sets}</dd>
                {data.workloadChange !== null && (
                  <dd className="progress-caption">{percent(data.workloadChange)} к прошлому</dd>
                )}
              </div>
              <div>
                <dt>Тоннаж</dt>
                <dd>{shortVolume}</dd>
                <dd className="progress-caption">
                  {shortVolume !== exactVolume ? exactVolume : VolumeLabel.overviewCaption(data.volumeKg, data.volumeUnknown)}
                </dd>
              </div>
              <div>
                <dt>Средний RIR</dt>
                <dd>{data.avgRir === null ? "—" : fmt(data.avgRir)}</dd>
                <dd className="progress-caption">
                  {data.sets === data.timedSets ? "Подходы на время" : `С RIR: ${data.knownRirSets} из ${data.sets - data.timedSets}`}
                </dd>
              </div>
            </dl>
          </div>
        ) : (
          <p className="progress-caption">За этот период нет записанных тренировок.</p>
        )}

        {data.workouts > 0 && (
          <details className="progress-disclosure">
            <summary><span>Объём по мышцам за период</span></summary>
            <div className="tel-panel progress-analysis-body">
              <PeriodMuscles current={data.current} timeZone={zone} now={summary.now} />
            </div>
          </details>
        )}
      </section>

      {/* 3. Visual Consistency Calendar */}
      <section className="tel-card" aria-label="Календарь тренировок">
        <ProgressCalendar workouts={workouts} today={today} timeZone={zone} onOpen={onOpenWorkoutSource} />
      </section>
    </div>
  );
}
