import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CalendarOff, CheckCircle2, Pill, Scale, Send, Sparkles, Utensils } from "lucide-react";
import { NutritionApiV2 } from "../../services/NutritionApiV2";
import type { MiniAppDashboard } from "../../services/MiniAppClient";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  time: string;
  actions?: Array<{ kind: string; labelRu: string }>;
  providerModel?: string;
}

interface MiniAppAiChatTabProps {
  date: string;
  bearerToken?: string;
  remainingKcal: number;
  remainingProteinG: number;
  onDashboardUpdated: (nextDash: MiniAppDashboard) => void;
}

const QUICK_PROMPTS: ReadonlyArray<{ label: string; prompt: string; kind: "food" | "sup" | "wk" | "wt" }> = [
  { label: "Гречка + курица", prompt: "Съел примерно 200г гречки и 180г куриной грудки", kind: "food" },
  { label: "+ Креатин 5г", prompt: "Добавь креатин 5 г в стек и отметь на сегодня", kind: "sup" },
  { label: "+ Витамин D3", prompt: "Добавь витамин D3 4000 МЕ утром", kind: "sup" },
  { label: "Добрать белок", prompt: "Что лучше съесть, чтобы добрать остаток белка?", kind: "food" },
  { label: "Отменить тренировку", prompt: "Отмени тренировку на сегодня", kind: "wk" },
  { label: "Удалить последнее", prompt: "Удали последнюю запись", kind: "food" },
];

function nowHhmm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function ActionIcon({ kind }: { kind: string }) {
  if (kind === "supplement") return <Pill size={13} aria-hidden="true" />;
  if (kind === "log_weight") return <Scale size={13} aria-hidden="true" />;
  if (kind === "set_day_type" || kind === "restore_workout") return <CalendarOff size={13} aria-hidden="true" />;
  if (kind === "log_food" || kind === "update_grams" || kind === "delete_entry") {
    return <Utensils size={13} aria-hidden="true" />;
  }
  return <CheckCircle2 size={13} aria-hidden="true" />;
}

/**
 * Upgraded Conversational AI Nutrition & Supplements Assistant inside Telegram Mini App:
 *   - Logs food, edits grams, deletes entries, tracks bodyweight, cancels/restores workouts
 *   - Adds, removes, and checks off supplements right from chat ("добавь креатин 5г", "добавь витамин D утром")
 *   - IME-safe Enter submission + declarative scroll-initial-target anchor with smooth fallback
 */
export function MiniAppAiChatTab({
  date,
  bearerToken,
  remainingKcal,
  remainingProteinG,
  onDashboardUpdated,
}: MiniAppAiChatTabProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "welcome",
      role: "assistant",
      time: nowHhmm(),
      text: `Привет! Пиши свободно: я запишу еду, поправлю граммы, добавлю или отмечу добавки («добавь магний на вечер», «выпил креатин»), запишу вес или отменю сегодняшнюю тренировку.`,
    },
  ]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text, time: nowHhmm() };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft("");
    setSending(true);

    try {
      const res = await NutritionApiV2.sendAiChat(
        {
          message: text,
          date,
          history: nextHistory
            .filter((m) => m.id !== "welcome")
            .slice(-6)
            .map((m) => ({ role: m.role, text: m.text })),
        },
        bearerToken,
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.replyRu,
          time: nowHhmm(),
          actions: res.executedActions,
          providerModel: res.providerModel,
        },
      ]);
      if (res.dashboard) {
        onDashboardUpdated(res.dashboard as MiniAppDashboard);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          time: nowHhmm(),
          text: err instanceof Error ? err.message : "Не удалось связаться с ассистентом. Попробуй ещё раз.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    void sendMessage(draft);
  };

  const handleKeyDown = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing) {
      ev.preventDefault();
      void sendMessage(draft);
    }
  };

  return (
    <section className="nut-chat-shell" aria-label="ИИ-ассистент питания и добавок">
      <header className="nut-chat-head">
        <div className="nut-chat-title">
          <span className="nut-chat-orb" aria-hidden="true">
            <Sparkles size={16} />
          </span>
          <div>
            <h2>ИИ-ассистент «Тяги»</h2>
            <span>Еда · добавки · вес · тренировки</span>
          </div>
        </div>
        <div className="nut-chat-budget-pill">
          <strong>{remainingKcal >= 0 ? `${remainingKcal}` : `+${Math.abs(remainingKcal)}`} ккал</strong>
          <span>Б {Math.max(0, remainingProteinG)}г</span>
        </div>
      </header>

      <div className="nut-chat-prompts" role="group" aria-label="Быстрые команды">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={sending}
            className={`nut-chat-quick-pill is-${q.kind}`}
            onClick={() => void sendMessage(q.prompt)}
          >
            {q.label}
          </button>
        ))}
      </div>

      <div className="nut-chat-feed" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`nut-chat-row is-${m.role}`}>
            {m.role === "assistant" && (
              <span className="nut-chat-avatar" aria-hidden="true">
                <Sparkles size={13} />
              </span>
            )}
            <div className={`nut-chat-bubble is-${m.role}`}>
              <p>{m.text}</p>
              {m.actions && m.actions.length > 0 && (
                <div className="nut-chat-actions">
                  {m.actions.map((a, idx) => (
                    <span key={`${m.id}-act-${idx}`} className={`nut-chat-action-pill is-${a.kind}`}>
                      <ActionIcon kind={a.kind} />
                      <span>{a.labelRu}</span>
                    </span>
                  ))}
                </div>
              )}
              <span className="nut-chat-time">{m.time}</span>
            </div>
          </div>
        ))}
        {sending && (
          <div className="nut-chat-row is-assistant">
            <span className="nut-chat-avatar" aria-hidden="true">
              <Sparkles size={13} />
            </span>
            <div className="nut-chat-bubble is-assistant is-thinking" aria-label="Ассистент печатает">
              <span className="nut-typing-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>Обновляю дневник…</span>
            </div>
          </div>
        )}
        <div ref={endRef} className="nut-chat-scroll-anchor" />
      </div>

      <form onSubmit={handleSubmit} className="nut-chat-composer">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Еда, добавки, вес или отмена тренировки…"
          className="nut-chat-input"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="button primary nut-chat-send-btn"
          aria-label="Отправить"
        >
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}
