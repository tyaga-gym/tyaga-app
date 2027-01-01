import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, RefreshCw, Send, Sparkles } from "lucide-react";
import { NutritionApiV2 } from "../../services/NutritionApiV2";
import type { MiniAppDashboard } from "../../services/MiniAppClient";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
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

const QUICK_PROMPTS = [
  "Съел примерно 200г гречки и 180г курицы",
  "Что поесть, чтобы добрать белок?",
  "Отмени сегодняшнюю тренировку",
  "Удали последнюю запись",
  "Выпил креатин",
];

/**
 * Dedicated AI Nutrition Assistant tab inside Telegram Mini App:
 *   - Connected to Tyaga's full multi-provider fallback LLM chain
 *   - Executes live diary mutations (log food, edit grams, delete, weight, cancel workout, supplements)
 */
export function MiniAppAiChatTab({
  date,
  bearerToken,
  remainingKcal,
  remainingProteinG,
  onDashboardUpdated,
}: MiniAppAiChatTabProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: `Привет! Пиши в свободной форме: «съел примерно тарелку плова и два яйца», «измени гречку на 250г», «удали последнее», «запиши вес 82.1» или «отмени тренировку на сегодня». Сейчас в запасе ${remainingKcal} ккал и ${Math.max(0, remainingProteinG)} г белка.`,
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
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text };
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

  return (
    <section className="nut-chat-shell" aria-label="ИИ-ассистент питания">
      <div className="nut-chat-head">
        <div className="nut-chat-title">
          <Sparkles size={16} aria-hidden="true" />
          <div>
            <h2>ИИ-ассистент «Тяги»</h2>
            <span>Добавит еду, поправит граммы, запишет вес и скорректирует план</span>
          </div>
        </div>
      </div>

      <div className="nut-chat-prompts" role="group" aria-label="Быстрые команды">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={sending}
            className="nut-chip"
            onClick={() => void sendMessage(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <div className="nut-chat-feed">
        {messages.map((m) => (
          <div key={m.id} className={`nut-chat-bubble is-${m.role}`}>
            <p>{m.text}</p>
            {m.actions && m.actions.length > 0 && (
              <div className="nut-chat-actions">
                {m.actions.map((a, idx) => (
                  <span key={`${m.id}-act-${idx}`} className="nut-chat-action-pill">
                    <CheckCircle2 size={12} aria-hidden="true" />
                    {a.labelRu}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="nut-chat-bubble is-assistant is-thinking">
            <RefreshCw size={14} className="nut-spin" aria-hidden="true" />
            <span>Обрабатываю запрос и обновляю дневник…</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="nut-chat-composer">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Напиши, что съел, попроси удалить или изменить вес…"
          className="nut-input"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="button primary nut-ma-send-btn"
          aria-label="Отправить"
        >
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}
