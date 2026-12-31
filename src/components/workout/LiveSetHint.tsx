import { X } from "lucide-react";
import { extendLiveRest } from "@tyaga-app/core/domain/LiveSetAction";
import type { LiveSetAdvice } from "@tyaga-app/core/domain/LiveSetAdvice";
import { SmartRestPlanner } from "@tyaga-app/core/domain/SmartRestPlanner";
import type { Draft } from "@tyaga-app/core/lib/draft";
import { exerciseForEntry, recordingLabel, type WorkoutExercise } from "@tyaga-app/core/lib/model";
import { useNow } from "../../lib/useNow";

const duration = SmartRestPlanner.formatShort;
const number = (n: number | null) => n === null ? "—" : String(n).replace(".", ",");

function copy(a: LiveSetAdvice, entry: WorkoutExercise) {
  const d = a.decision;
  const mode = exerciseForEntry(entry)?.recording.loadMode;
  const body = mode === "bodyweight", assist = mode === "assisted_bodyweight";
  const unit = recordingLabel(entry);
  const keep = body ? "Сохрани нагрузку" : assist ? `Оставь ${number(a.load)} кг помощи` : `Оставь ${number(a.load)} ${unit}`;
  if (d.kind === "hold") {
    switch (d.reason) {
      case "baseline": return [keep, "Первый рабочий подход — ориентир для следующих."];
      case "steady": return [keep, "Повторы и запас близки к первому подходу или выше."];
      case "mass": return ["Оставь запас повторов", "Не хватает данных о нагрузке с учётом массы тела. Ориентируйся на технику и запас."];
      case "reserve": return ["Оставь запас повторов", "Не добирай повторы ценой техники. Остановись, пока есть запас."];
      case "missingRir": return ["Проверь запас повторов", "Без RIR нельзя точно сравнить усилие. Не гонись за числом повторов."];
      case "long": return ["Вернись к обычной паузе", "После долгого отдыха сравнение с первым подходом менее надёжно."];
      case "unmeasured": return ["Проверь паузу", "Нет надёжного замера. Нажми «Начать подход» перед первым повтором, чтобы измерить отдых."];
    }
  }
  if (d.kind === "rest") return [`Отдохни ${duration(d.seconds)} всего`, d.reason === "short"
    ? "Пауза была короткой. Сначала отдохни дольше, нагрузку пока не меняй."
    : "Снизились повторы или запас. Перед сменой веса попробуй отдохнуть дольше."];
  if (d.kind === "finish") return ["Закончи упражнение на сегодня", "Два сильных спада подряд при полном отдыхе и почти без запаса. Остальные упражнения сохранятся."];
  const title = d.kg === undefined ? "Облегчи следующий подход" : assist ? `Увеличь помощь до ${number(d.kg)} кг` : `Снизь до ${number(d.kg)} ${unit}`;
  const why = d.reason === "miss" ? "Меньше минимума по плану, запас почти исчерпан." : d.reason === "repeat"
    ? "Спад повторился после полного отдыха." : "Сильный спад относительно первого подхода после достаточной паузы.";
  return [title, `${why} ${d.kg === undefined ? "Сделай меньше повторов с запасом." : "Только на следующий подход."}${d.drop ? " Можно убрать 1 подход в конце." : ""}`];
}

export function LiveSetHint({ advice: a, entry, draft, onApply, onDismiss }: {
  advice: LiveSetAdvice;
  entry: WorkoutExercise;
  draft: Draft;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const now = useNow(true, 5000);
  const d = a.decision;
  if (now - a.at >= 900_000) return null;
  const label = d.kind === "rest" ? (extendLiveRest(draft, a, now) === draft ? null : `Продлить до ${duration(d.seconds)}`)
    : d.kind === "finish" ? `Снять оставшиеся (${d.drop.length})`
    : d.kind === "ease" && d.kg !== undefined ? "Применить"
    : d.kind === "ease" && d.drop ? "Снять последний подход" : null;
  const [title, why] = copy(a, entry);
  const status = d.kind === "finish" || (d.kind === "ease" && d.drop) ? "severe_drop" : d.kind;
  const multi = a.number > 1;
  return (
    <section className={`intra-autoreg-bar live-set-hint status-${status}`} data-action={d.kind} aria-label="Следующий подход">
      <div className="live-set-copy" role="status" aria-atomic="true">
        <strong>{title}</strong>
        <div className="live-set-facts">
          <span>{multi ? `1-й → ${a.number}-й` : "1-й рабочий"}</span>
          <span>{multi ? `${a.first.reps} → ` : ""}{a.last.reps} повт.</span>
          <span>RIR {multi ? `${number(a.first.rir)} → ` : ""}{number(a.last.rir)}</span>
          {!multi && a.minimum ? <span>План от {a.minimum} повт.</span> : null}
          {a.pause ? <span>Пауза {duration(a.pause.actual)} · план {duration(a.pause.planned)}</span> : null}
        </div>
        <span>{why}</span>
      </div>
      <button type="button" className="icon-button intra-autoreg-dismiss" aria-label="Скрыть подсказку" onClick={onDismiss}>
        <X size={16} aria-hidden="true" />
      </button>
      {label && <button type="button" className="button secondary intra-autoreg-apply" onClick={onApply}>{label}</button>}
    </section>
  );
}
