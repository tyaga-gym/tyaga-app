import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AgentInterface,
  ThemeProvider,
  fetchLLM,
  openAIAdapter,
  openAIMessageFormat,
} from "@openuidev/react-ui";
import type { ActionEvent } from "@openuidev/react-lang";
import { BarChart3, Calculator, Dumbbell, Flame, Layers, Sparkles } from "lucide-react";
import { getResolvedColorScheme, subscribeColorScheme } from "../../lib/colorScheme";
import type { ProgressTab } from "../progress/ProgressScreen";
import { library } from "./openuiLibrary";
import type { AiRoutineDayInput } from "./resolveAiExercises";
import { tyagaOpenUiDarkTheme, tyagaOpenUiLightTheme } from "./openuiTheme";
import "../../styles/ai-coach.css";

type CoachStatus = {
  configured: boolean;
  model: string;
  isFreeModel: boolean;
};

export interface AiCoachScreenProps {
  accountName: string;
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
  onStartSuggestedWorkout: (title: string, exerciseNames: string[]) => void;
  onSaveRoutineProgram: (programTitle: string, days: AiRoutineDayInput[]) => Promise<void>;
  onOpenProgressSection: (tab: ProgressTab) => void;
  onToast: (text: string) => void;
}

const coachLLM = fetchLLM({
  url: "/api/ai-coach/chat",
  streamAdapter: openAIAdapter(),
  messageFormat: openAIMessageFormat,
  headers: {
    "Content-Type": "application/json",
  },
});

const COACH_STARTERS = [
  {
    displayText: "Рассчитай 1ПМ: жим 80 кг × 5",
    prompt: "Я пожал 80 кг на 5 повторений. Посчитай мой 1ПМ, распиши рабочие проценты таблицей и дай совет на следующую тренировку.",
    icon: <Calculator size={16} aria-hidden="true" />,
  },
  {
    displayText: "Собери тренировку на верх тела",
    prompt: "Собери сбалансированную тренировку на верх тела на 45 минут с конкретными подходами, весами, RIR и кнопкой запуска в Тяге.",
    icon: <Dumbbell size={16} aria-hidden="true" />,
  },
  {
    displayText: "Разбери мои последние тренировки",
    prompt: "Проанализируй мои последние тренировки в журнале: покажи баланс объёма на графике, готовность мышц и 2–3 главных шага.",
    icon: <BarChart3 size={16} aria-hidden="true" />,
  },
  {
    displayText: "Собери сплит на 4 дня и сохрани в Программы",
    prompt: "Собери сбалансированный сплит Верх / Низ на 4 дня в неделю (Пн, Вт, Чт, Пт) с подходами, повторениями и карточкой сохранения в «Программы».",
    icon: <Layers size={16} aria-hidden="true" />,
  },
  {
    displayText: "План выхода из плато в жиме",
    prompt: "Составь 4-недельный план выхода из плато в жиме лёжа с волновой прогрессией, таблицей недель и ключевыми техническими акцентами.",
    icon: <Flame size={16} aria-hidden="true" />,
  },
];

const VALID_PROGRESS_TABS = new Set<ProgressTab>([
  "analytics",
  "strength",
  "records",
  "balance",
  "anatomy",
  "bodyweight",
]);

export default function AiCoachScreen({
  accountName,
  initialPrompt,
  onClearInitialPrompt,
  onStartSuggestedWorkout,
  onSaveRoutineProgram,
  onOpenProgressSection,
  onToast,
}: AiCoachScreenProps) {
  const mode = useSyncExternalStore(
    subscribeColorScheme,
    getResolvedColorScheme,
    () => "light" as const,
  );
  const [status, setStatus] = useState<CoachStatus | null>(null);

  const starters = useMemo(() => {
    const trimmed = initialPrompt?.trim();
    if (!trimmed) return COACH_STARTERS;
    return [
      {
        displayText: "Запустить сборку программы по запросу из «Программ»",
        prompt: trimmed,
        icon: <Sparkles size={16} aria-hidden="true" />,
      },
      ...COACH_STARTERS.slice(0, 3),
    ];
  }, [initialPrompt]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/ai-coach/status", { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<CoachStatus>) : null))
      .then((data) => {
        if (data && !controller.signal.aborted) setStatus(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const handleAction = useMemo(
    () => (event: ActionEvent) => {
      if (event.type === "StartSuggestedWorkout") {
        const title =
          typeof event.params?.title === "string" && event.params.title.trim()
            ? event.params.title.trim()
            : "Тренировка от ИИ-коуча";
        const names = Array.isArray(event.params?.exerciseNames)
          ? event.params.exerciseNames.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          : [];
        onStartSuggestedWorkout(title, names);
        return;
      }
      if (event.type === "SaveRoutineProgram") {
        const programTitle =
          typeof event.params?.programTitle === "string" && event.params.programTitle.trim()
            ? event.params.programTitle.trim()
            : "Программа от ИИ-коуча";
        const rawDays = Array.isArray(event.params?.days) ? event.params.days : [];
        const parsedDays: AiRoutineDayInput[] = rawDays
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
          .map((item, idx) => ({
            name:
              typeof item.name === "string" && item.name.trim()
                ? item.name.trim()
                : `${programTitle} · День ${idx + 1}`,
            days: Array.isArray(item.weekdays)
              ? item.weekdays.filter((d): d is number => typeof d === "number")
              : undefined,
            restSeconds: typeof item.restSeconds === "number" ? item.restSeconds : undefined,
            exercises: Array.isArray(item.exercises)
              ? item.exercises
                  .filter(
                    (ex): ex is Record<string, unknown> =>
                      Boolean(ex) && typeof ex === "object" && typeof (ex as Record<string, unknown>).name === "string",
                  )
                  .map((ex) => ({
                    name: String(ex.name),
                    sets: typeof ex.sets === "number" ? ex.sets : undefined,
                    repMin: typeof ex.repMin === "number" ? ex.repMin : undefined,
                    repMax: typeof ex.repMax === "number" ? ex.repMax : undefined,
                  }))
              : [],
          }))
          .filter((day) => day.exercises.length > 0);
        if (parsedDays.length === 0) {
          onToast("Не нашлось упражнений в карточке программы.");
          return;
        }
        onClearInitialPrompt?.();
        void onSaveRoutineProgram(programTitle, parsedDays);
        return;
      }
      if (event.type === "OpenProgressSection") {
        const raw = typeof event.params?.tab === "string" ? event.params.tab : "analytics";
        const tab: ProgressTab = VALID_PROGRESS_TABS.has(raw as ProgressTab)
          ? (raw as ProgressTab)
          : "analytics";
        onOpenProgressSection(tab);
        return;
      }
      if (event.humanFriendlyMessage) {
        onToast(event.humanFriendlyMessage);
      }
    },
    [onStartSuggestedWorkout, onSaveRoutineProgram, onOpenProgressSection, onToast, onClearInitialPrompt],
  );

  return (
    <section className="ai-coach-screen journal-in" aria-labelledby="ai-coach-title">
      <header className="ai-coach-head">
        <div className="ai-coach-head-copy">
          <span className="ai-coach-eyebrow">
            <Sparkles size={13} aria-hidden="true" />
            OpenUI Generative Coach
          </span>
          <h1 id="ai-coach-title">ИИ-коуч</h1>
          <p className="ai-coach-head-sub">
            Спрашивай про 1ПМ, усталость, прогрессию или план на день — ответы стримятся как живые
            карточки, таблицы и графики поверх твоего журнала.
          </p>
        </div>

        <div
          className={`ai-coach-status-pill${status && !status.configured ? " is-unconfigured" : ""}`}
          role="status"
        >
          <span className="ai-coach-status-dot" aria-hidden="true" />
          <span>
            {status
              ? status.configured
                ? `OpenUI · ${status.model}`
                : "Нет ключа THESYS_API_KEY"
              : "Подключаем OpenUI…"}
          </span>
        </div>
      </header>

      <div className="ai-coach-frame">
        <ThemeProvider
          mode={mode}
          lightTheme={tyagaOpenUiLightTheme}
          darkTheme={tyagaOpenUiDarkTheme}
          cssSelector=".ai-coach-frame"
        >
          <AgentInterface
            llm={coachLLM}
            componentLibrary={library}
            disableThemeProvider
            agentName="Тяга ИИ-коуч"
            starters={starters}
            starterVariant="short"
            scrollVariant="user-message-anchor"
            onAction={handleAction}
          >
            <AgentInterface.Welcome
              title={`Привет, ${accountName || "атлет"}`}
              description="Разберём твои тренировки, посчитаем 1ПМ и соберём план — с живыми графиками, карточками упражнений и запуском в один клик."
            />
            <AgentInterface.Composer placeholder="Спроси про 1ПМ, программу, восстановление или технику…" />
          </AgentInterface>
        </ThemeProvider>
      </div>
    </section>
  );
}
