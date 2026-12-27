import { useMemo, useState } from "react";
import { Flame, Layers3, CheckCircle2, Trophy, Share2, Check, Sparkles, Camera, Activity } from "lucide-react";
import { DeloadEngine } from "@tyaga-app/core/domain/DeloadEngine";
import { MuscleReadiness } from "@tyaga-app/core/domain/MuscleReadiness";
import { BiomechanicsProfileStore } from "@tyaga-app/core/domain/BiomechanicsProfile";
import { DateText } from "@tyaga-app/core/domain/DateText";
import SessionProgress from "./SessionProgress";
import { SessionReport } from "@tyaga-app/core/domain/SessionReport";
import { AnalyticsFacts } from "@tyaga-app/core/domain/AnalyticsFacts";
import { workLines, workSummary } from "@tyaga-app/core/domain/SessionOutcome";
import { FeelingPicker, WeekLoad, WorkLine } from "./SessionExtras";
import type { SessionOptions } from "./SessionAdvice";
import { fmt, localDate, type Workout, type Settings } from "@tyaga-app/core/lib/model";
import type { AccountProfile } from "@tyaga-app/core/lib/account";
import { useStorageRevision } from "../lib/useNow";
import Modal from "./Modal";
import { setsSummaryLine, workingSets } from "@tyaga-app/core/lib/quantity";
import { ShareStoryCardModal } from "./ShareStoryCardModal";

export default function SessionInsights({
  workout,
  settings,
  account,
  allWorkouts,
  onStrength,
  readOnly = false,
  sessionOptions,
  closeSummary,
}: {
  workout: Workout;
  settings: Settings;
  account?: AccountProfile;
  allWorkouts: Workout[];
  onStrength?: (key: string) => void;
  readOnly?: boolean;
  sessionOptions?: SessionOptions;
  closeSummary?: () => void;
}) {
  const compact = !!onStrength;
  const zone = workout.timeZone ?? settings.timeZone;
  const work = useMemo(() => workSummary([workout], zone), [workout, zone]);
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const bioRev = useStorageRevision(["tyaga:biomechanics-profile-change"]);
  const report = new SessionReport(workout, settings), sets = report.sets, volume = report.volume;

  const loadImpact = useMemo(() => {
    void bioRev;
    const priorPool = AnalyticsFacts.latest(allWorkouts).filter(w => AnalyticsFacts.precedes(w, workout));
    // История использует пояс самой записи, даже если настройки профиля сменились.
    const recorded = MuscleReadiness.recordedTime(workout, zone);
    const at = recorded === null ? undefined : new Date(recorded);
    const day = at ? localDate(at, zone) : workout.date;
    const pool = MuscleReadiness.journalThrough([...priorPool, workout], day, zone, at);
    const deloadV2 = DeloadEngine.evaluateV2(pool, {
      today: day,
      now: at ?? new Date(`${day}T12:00:00Z`),
      timeZone: zone,
      isLongLimbed: BiomechanicsProfileStore.read(undefined, account?.id).longLevers,
      currentBodyweightKg: account?.bodyMassKg ?? 75,
    });
    const touched = new Set(MuscleReadiness.fromWorkoutsV2([workout], day, zone, at)
      .filter((g) => g.hasRecentLoad).map((g) => g.id));
    const recent = MuscleReadiness.fromWorkoutsV2(pool, day, zone, at).filter((g) => touched.has(g.id));
    return { day, recent, axial: deloadV2.ewmaAxial, local: deloadV2.ewmaLocal, hasEwma: deloadV2.workouts35d > 0, unknownRir: deloadV2.unknownRirSets35d };
  }, [allWorkouts, workout, zone, account?.bodyMassKg, account?.id, bioRev]);

  const shareSummary = async () => {
    const text = [
      `🏋️‍♂️ Тренировка «${workout.name}» в Тяге:`,
      workout.duration > 0 && Number.isFinite(workout.duration) ? `⏱️ Время: ${fmt(workout.duration)} мин` : "",
      ...workLines(work),
      volume.warmup.total > 0 ? `Разминка: ${fmt(volume.warmup.total)} кг` : "",
      `📊 ${setsSummaryLine(sets.working, sets.warmup)}`,
      report.muscles.length ? `💪 Зоны: ${report.muscles.map((m) => m.short).join(" · ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      if (navigator.share) {
        await navigator.share({ title: `Тренировка ${workout.name}`, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // sharing dismissed
    }
  };

  const analysis = (
    <>
      <section className="session-v2-impact" aria-label="Нагрузка по журналу на дату тренировки">
        <div className="session-v2-impact-head">
          <span>
            <Activity size={14} aria-hidden="true" />
            Нагрузка по журналу на {DateText.day(loadImpact.day)}
          </span>
        </div>
        {loadImpact.hasEwma ? (
          <p className="tiny">
            Сглаженная нагрузка (EWMA) за 35 календарных дат: осевая {fmt(loadImpact.axial)}, локальная {fmt(loadImpact.local)} усл. ед.
            {loadImpact.unknownRir > 0 ? ` Без RIR: ${loadImpact.unknownRir} подх. (множитель 1).` : ""}
          </p>
        ) : null}
        {loadImpact.recent.length > 0 ? (
          <details>
            <summary>Задействованные группы · индекс за последние 10 суток</summary>
            {loadImpact.recent.map((g) => (
              <p key={g.id} className="session-v2-impact-muscles">
                <b>{g.label}</b> · {MuscleReadiness.describeSets(g)} · {MuscleReadiness.describeExposure(g)}
                {g.residualLoadIndex !== null ? ` · индекс ${fmt(g.residualLoadIndex)} усл. ед.` : " · динамический индекс не рассчитан"}
                {g.imputedRirSets10d > 0 ? ` · без RIR: ${g.imputedRirSets10d} подх. (множитель 1)` : ""}
                {" "}{MuscleReadiness.describeEmphasis(g)}
              </p>
            ))}
            <p className="tiny">
              Индекс включает историю на дату сессии. Стабилизация учитывается отдельно; это не измерение восстановления.
            </p>
          </details>
        ) : <p className="tiny">Нет данных по мышечным группам этой сессии.</p>}
      </section>
    </>
  );

  return (
    <section className="session-insights" aria-label="Итоги тренировки">
      <div className="celebration-hero">
        <div className="celebration-trophy-badge">
          <Trophy size={26} className="trophy-icon" />
          <Sparkles size={16} className="sparkle-decor-1" />
          <Sparkles size={14} className="sparkle-decor-2" />
        </div>
        <div className="celebration-hero-copy">
          <div className="celebration-tag">ТРЕНИРОВКА ЗАВЕРШЕНА</div>
          <h3>Итоги · {DateText.day(workout.date)}</h3>
        </div>
        {closeSummary && <button type="button" className="text-button session-close" onClick={closeSummary} aria-label="Скрыть итог" title="Скрыть итог">×</button>}
        <div className="celebration-actions-group">
          <button
            type="button"
            className="story-card-trigger-btn"
            onClick={() => setShowStoryModal(true)}
            title="Создать брендовую картинку тренировки для сторис или Telegram"
          >
            <Camera size={15} />
            <span>Карточка для сторис</span>
          </button>
          <button
            type="button"
            className={`share-summary-btn ${copied ? "copied" : ""}`}
            onClick={shareSummary}
            title="Поделиться результатом тренировки текстом"
          >
            {copied ? <Check size={15} /> : <Share2 size={15} />}
            <span>{copied ? "Скопировано!" : "Текст"}</span>
          </button>
        </div>
      </div>

      {showStoryModal && (
        <Modal
          title="Карточка для сторис"
          onClose={() => setShowStoryModal(false)}
        >
          <ShareStoryCardModal
            workout={workout}
            timeZone={zone}
            allWorkouts={allWorkouts}
            account={
              account || {
                displayName: "Атлет",
                id: "user",
                email: "",
                revision: 1,
                timeZone: "UTC",
                bodyMassKg: null,
                createdAt: "",
              }
            }
            onClose={() => setShowStoryModal(false)}
          />
        </Modal>
      )}

      <div className="insight-metrics">
        <div>
          <Layers3 size={17} />
          <span>Рабочие</span>
          <b>
            {sets.working}
            <small>подх.</small>
          </b>
        </div>
        <div>
          <Flame size={17} />
          <span>Разминка</span>
          <b>
            {sets.warmup}
            <small>подх.</small>
          </b>
        </div>
        <div>
          <CheckCircle2 size={17} />
          <span>Всего выполнено</span>
          <b>
            {sets.total}
            <small>подх.</small>
          </b>
        </div>
      </div>

      <WorkLine work={work} minutes={workout.duration} />
      <div className="warmup-volume">
        <div>
          <span>Тоннаж свободных весов</span>
          <b>{volume.all.total > 0 ? `${fmt(volume.all.total)} кг` : "—"}</b>
        </div>
        {volume.all.total > 0 && <p>
          Рабочие: {volume.working.total > 0 ? `${fmt(volume.working.total)} кг` : "—"} · Разминка: {volume.warmup.total > 0 ? `${fmt(volume.warmup.total)} кг` : "—"}
        </p>}
        {volume.all.omittedSets > 0 && <p className="tiny">Не входят в тоннаж: {volume.all.omittedSets} подх. со своим весом, на тренажёрах, на время или без правила веса.</p>}
      </div>

      {onStrength && <SessionProgress compact config={sessionOptions} accountId={readOnly ? undefined : account?.id} workout={workout} history={allWorkouts} timeZone={zone} onStrength={onStrength} />}
      {!compact && analysis}
      {volume.all.invalidSets > 0 && <p role="status">Исключено повреждённых подходов: {volume.all.invalidSets}. Проверь значения в журнале.</p>}
      {/* R06-REQ05: итог не вытесняет список — мышцы, тренажёры и пояснения про разминку раскрываются по касанию. */}
      <details className="insights-more" onToggle={e => setMore(e.currentTarget.open)}>
        <summary>{compact ? "Подробнее: нагрузка и мышцы" : "Подробнее: мышцы, тренажёры, разминка"}{compact && workout.sessionTiming && " · время"}{account && !readOnly && " · самочувствие"}</summary>
        {more && <>
          {account && !readOnly && <FeelingPicker key={`${account.id}:${workout.id}`} account={account.id} id={workout.id} />}
          <WorkLine detailed work={work} minutes={workout.duration} />
          <WeekLoad workout={workout} history={allWorkouts} settings={settings} />
        </>}
        {compact && analysis}
        {compact && workout.sessionTiming ? (() => {
          const st = workout.sessionTiming;
          const activeMin = Math.max(1, Math.round(st.activeWorkoutSec / 60));
          const workMin = Math.round(st.workSec / 60);
          const restMin = Math.round(st.restSec / 60);
          const idleMin = Math.round((st.idlePauseSec + st.tailIdleSec) / 60);
          const wallMin = Math.max(activeMin, Math.round(st.wallClockSec / 60));
          return (
            <section className="detail-timing-strip" aria-label="Разбивка времени тренировки">
              <p className="detail-timing-line">
                <b>Активно {activeMin} мин</b>
                <span> · Работа {workMin} мин</span>
                <span> · Отдых {restMin} мин</span>
                {idleMin > 0 ? <span> · Простои {idleMin} мин (Всего {wallMin} мин)</span> : null}
              </p>
              <p className="detail-timing-sub">
                {st.effectiveSetsPerActiveHour > 0 ? `${fmt(st.effectiveSetsPerActiveHour)} подх./акт. час` : null}
                {st.medianRestAdherenceRatio !== null
                  ? `${st.effectiveSetsPerActiveHour > 0 ? " · " : ""}Отдых к плану: ${Math.round(st.medianRestAdherenceRatio * 100)}%`
                  : null}
                {st.shortRestSharePct >= 35 ? ` · Коротких пауз: ${st.shortRestSharePct}%` : null}
              </p>
            </section>
          );
        })() : null}
      {report.machineVolume.length > 0 && <section className="session-machine-volume"><h3>Тоннаж на отдельных тренажёрах</h3>
        {report.machineVolume.map((row)=><p key={row.key}>{row.label}: {fmt(row.volume)} кг·повт. · {row.sets} подх.{row.calibratedVolume !== undefined && row.calibrationFactor !== undefined ? ` (с коэф. ×${fmt(row.calibrationFactor)}: ${fmt(row.calibratedVolume)} кг·повт.)` : ""}</p>)}
        <p className="tiny">Значения стека сравниваются только на той же машине в том же варианте движения.</p></section>}
      {report.density.supersetGroups > 0 && <p className="tiny">Групп суперсетов: {report.density.supersetGroups} · {report.density.setsPerMinute === null ? "длительность не указана" : `${fmt(report.density.setsPerMinute)} рабочих подхода/мин`}. Плотность записи не измеряет усталость.</p>}
      {report.muscles.length > 0 && (
        <div className="session-muscle-table">
          <div className="muscle-table-head">
            <span>Прямое участие</span>
            <span>Рабочие</span>
            <span>Разминка</span>
          </div>
          {report.muscles.map((m) => (
            <div key={m.id}>
              <span>
                {m.short}
                {m.indirect > 0 && <small>Помощь: {workingSets(m.indirect)}</small>}
              </span>
              <b>{m.direct || "—"}</b>
              <b className="warmup-value">{m.warmup || "—"}</b>
            </div>
          ))}
        </div>
      )}

      {report.unmappedSets > 0 && (
        <p className="tiny">
          Для {report.unmappedSets} записанных подходов разметка мышц ещё не проверена. Они сохраняются в истории и общем количестве.
        </p>
      )}

      <details className="warmup-science">
        <summary>Как учитывается разминка</summary>
        <p>
          Разминка готовит движение и может улучшать последующие подходы. Все выполненные разминочные подходы входят в количество и внешний тоннаж. На карте выше её прямое участие показано отдельно.
        </p>
        <p>
          Недельный ориентир по умолчанию считает рабочие подходы. Нет доказанного универсального «процента роста» от разминки. Если подход стал полноценным тяжёлым рабочим, измени его тип и укажи реальный RIR.
        </p>
        <a href="https://pubmed.ncbi.nlm.nih.gov/39593476/" target="_blank" rel="noreferrer">
          Viveiros et al., 2024 — исследование разминки
        </a>
        <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC7558980/" target="_blank" rel="noreferrer">
          Ribeiro et al., 2020 — жим и присед
        </a>
      </details>
      </details>
    </section>
  );
}
