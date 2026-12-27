import { m, useReducedMotion } from "motion/react";
import {
  Activity,
  CalendarDays,
  Clock,
  Eye,
  Flame,
  Layers,
  Play,
  Plus,
  Sparkles,
} from "lucide-react";
import type { Routine } from "@tyaga-app/core/lib/types";
import type { ScheduledTraining } from "@tyaga-app/core/domain/TrainingCalendar";
import { quantity } from "@tyaga-app/core/lib/quantity";
import { formatDurationCompact, type SplitAuditReport } from "./splitAudit";

type Props = {
  report: SplitAuditReport;
  onStartNext: (routine: Routine, slot?: ScheduledTraining) => void;
  onPreviewNext: (routine: Routine, date: string) => void;
  onCreateNew: () => void;
  onOpenAiBuilder?: (prompt?: string) => void;
};

export default function ProgramsHeroDeck({
  report,
  onStartNext,
  onPreviewNext,
  onCreateNew,
  onOpenAiBuilder,
}: Props) {
  const reduceMotion = useReducedMotion();
  const next = report.nextTraining;

  if (report.totalRoutineCount === 0) {
    return (
      <section className="programs-hero-deck is-empty" aria-label="Быстрый старт программ">
        <div className="programs-hero-main">
          <span className="programs-hero-eyebrow">
            <Sparkles size={13} aria-hidden="true" />
            <span>Training Studio</span>
          </span>
          <h2 className="programs-hero-title">Собери сплит под свой ритм</h2>
          <p className="programs-hero-sub">
            Выбери проверенный шаблон ниже, создай тренировку вручную или попроси ИИ-коуча
            собрать программу по дням с сохранением в один клик.
          </p>
          <div className="programs-hero-actions">
            <m.button
              type="button"
              className="button primary programs-hero-primary"
              whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              onClick={onCreateNew}
            >
              <Plus size={17} aria-hidden="true" />
              <span>Создать с нуля</span>
            </m.button>
            {onOpenAiBuilder ? (
              <m.button
                type="button"
                className="programs-hero-ghost"
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                onClick={() =>
                  onOpenAiBuilder(
                    "Собери для меня сбалансированную программу тренировок на 4 дня (Верх / Низ) с конкретными упражнениями, подходами, повторениями и кнопкой сохранения в Программы.",
                  )
                }
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>Собрать с ИИ-коучем</span>
              </m.button>
            ) : null}
          </div>
        </div>
        <div className="programs-hero-metrics" aria-label="Возможности программ">
          <div className="programs-hero-kpi">
            <span className="programs-hero-kpi-label">
              <Layers size={13} aria-hidden="true" />
              Шаблоны
            </span>
            <strong>7 сплитов</strong>
            <small>от базы 5×5 до DUP v2</small>
          </div>
          <div className="programs-hero-kpi">
            <span className="programs-hero-kpi-label">
              <Activity size={13} aria-hidden="true" />
              Аудит объёма
            </span>
            <strong>MEV–MRV</strong>
            <small>баланс по 10 группам</small>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="programs-hero-deck" aria-label="Обзор тренировочного сплита">
      <div className="programs-hero-main">
        <span className={`programs-hero-eyebrow${next?.isToday ? " is-today" : ""}`}>
          <span className="programs-hero-dot" aria-hidden="true" />
          <span>{next ? next.dayLabel : "Твой сплит"}</span>
        </span>

        <p className="programs-hero-title">
          {next ? next.routine.name : "Программы готовы"}
        </p>

        {next ? (
          <p className="programs-hero-sub">
            {quantity(next.routine.exercises.length, "упражнение", "упражнения", "упражнений")}
            {" · "}
            {quantity(next.workingSets, "рабочий подход", "рабочих подхода", "рабочих подходов")}
            {next.etaLabel ? ` · ${next.etaLabel}` : ""}
            {next.laidSummary ? ` · ${next.laidSummary}` : ""}
          </p>
        ) : null}

        <div className="programs-hero-actions">
          {next ? (
            <m.button
              type="button"
              className="button primary programs-hero-primary"
              whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              onClick={() => onStartNext(next.routine, next.slot)}
            >
              <Play size={16} fill="currentColor" aria-hidden="true" />
              <span>{next.isToday ? "Начать сегодня" : "Начать следующую"}</span>
            </m.button>
          ) : null}

          {next ? (
            <button
              type="button"
              className="programs-hero-ghost"
              onClick={() => onPreviewNext(next.routine, next.date)}
            >
              <Eye size={16} aria-hidden="true" />
              <span>Превью</span>
            </button>
          ) : null}

          {onOpenAiBuilder ? (
            <button
              type="button"
              className="programs-hero-ghost is-ai"
              onClick={() =>
                onOpenAiBuilder(
                  "Собери для меня новый тренировочный сплит с учётом моих текущих программ и журнала — с расписанием по дням и кнопкой сохранения в Программы.",
                )
              }
            >
              <Sparkles size={16} aria-hidden="true" />
              <span>Собрать с ИИ</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="programs-hero-metrics" aria-label="Недельная сводка сплита">
        <div className="programs-hero-kpi">
          <span className="programs-hero-kpi-label">
            <CalendarDays size={13} aria-hidden="true" />
            Ритм недели
          </span>
          <strong>
            {report.trainingDaysPerWeek} {report.trainingDaysPerWeek === 1 ? "день" : report.trainingDaysPerWeek <= 4 ? "дня" : "дней"}
          </strong>
          <small>
            {report.scope === "scheduled" ? "по расписанию" : "по всем программам"}
          </small>
        </div>

        <div className="programs-hero-kpi">
          <span className="programs-hero-kpi-label">
            <Flame size={13} aria-hidden="true" />
            Объём недели
          </span>
          <strong>{report.totalWeeklySets} подх.</strong>
          <small>
            {quantity(report.activeRoutineCount, "программа", "программы", "программ")}
          </small>
        </div>

        <div className="programs-hero-kpi">
          <span className="programs-hero-kpi-label">
            <Clock size={13} aria-hidden="true" />
            Время в зале
          </span>
          <strong>
            {report.totalWeeklyMinutes > 0
              ? formatDurationCompact(report.totalWeeklyMinutes)
              : "—"}
          </strong>
          <small>
            {report.avgSessionMinutes > 0
              ? `~${report.avgSessionMinutes} мин / сессия`
              : "добавь упражнения"}
          </small>
        </div>

        <div className="programs-hero-kpi">
          <span className="programs-hero-kpi-label">
            <Activity size={13} aria-hidden="true" />
            Баланс мышц
          </span>
          <strong>{report.optimalCount} / 10</strong>
          <small>в зоне роста MEV–MAV</small>
        </div>
      </div>
    </section>
  );
}
