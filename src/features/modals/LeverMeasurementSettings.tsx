import { useId, useState } from "react";
import {
  leverFields,
  measurementSummary,
  parseLeverInput,
  type LeverMeasurements,
} from "@tyaga-app/core/domain/LeverMeasurements";

type Field = keyof LeverMeasurements;
const fields = Object.keys(leverFields) as Field[];
const formatInput = (value?: number) => value === undefined ? "" : String(value).replace(".", ",");

type Props = {
  saved?: LeverMeasurements;
  initiallyOpen?: boolean;
  onSave: (measurements: LeverMeasurements | undefined) => boolean;
};

export function LeverMeasurementSettings({ saved, initiallyOpen, onSave }: Props) {
  const id = useId();
  const [openOnMount] = useState(initiallyOpen);
  // Храним только правки: смена режима или запись ширины плеч не сбрасывает незавершённый ввод.
  const [edits, setEdits] = useState<Partial<Record<Field, string>>>({});
  const [feedback, setFeedback] = useState<"invalid" | "failed" | "saved" | "cleared" | null>(null);
  const input = (key: Field) => edits[key] ?? formatInput(saved?.[key]);
  const changed = fields.some(key => input(key) !== formatInput(saved?.[key]));
  const summary = saved ? measurementSummary(saved) : [];
  const measurements: LeverMeasurements = {};
  const invalid: Field[] = [];
  for (const key of fields) {
    const value = parseLeverInput(key, input(key));
    if (value === null) invalid.push(key);
    else if (value !== undefined) measurements[key] = value;
  }

  function commit(next: LeverMeasurements | undefined) {
    if (!onSave(next)) {
      setFeedback("failed");
      return;
    }
    setEdits({});
    setFeedback(next ? "saved" : "cleared");
  }

  return (
    <details className="settings-measurements" open={openOnMount}>
      <summary id={id}>Пропорции и подвижность</summary>
      <form aria-labelledby={id} autoComplete="off" onSubmit={event => {
        event.preventDefault();
        if (!changed) return;
        if (invalid.length) {
          setFeedback("invalid");
          const first = event.currentTarget.elements.namedItem(invalid[0]);
          if (first instanceof HTMLInputElement) first.focus();
          return;
        }
        commit(Object.keys(measurements).length ? measurements : undefined);
      }}>
        <p className="tiny">Все поля необязательны. Замеры работают и без режима длинных конечностей. Измеряй длину, а не обхват. Для теста у стены 0 см — тоже результат.</p>
        <p className="tiny">Все замеры руки делай с одной стороны. Длину до хвата измеряй отдельно: предплечье заканчивается у запястья.</p>
        <div className="measurement-grid">
          {fields.map(key => {
            const { label, hint, min, max } = leverFields[key];
            const fieldId = `${id}-${key}`;
            const error = feedback === "invalid" && invalid.includes(key);
            return (
              <div key={key}>
                <label htmlFor={fieldId}>{label}, см</label>
                <input
                  id={fieldId} name={key} type="text" inputMode="decimal" value={input(key)}
                  aria-invalid={error || undefined}
                  aria-describedby={error ? `${fieldId}-error ${fieldId}-hint` : `${fieldId}-hint`}
                  onChange={event => {
                    setEdits({ ...edits, [key]: event.target.value });
                    if (feedback !== "invalid") setFeedback(null);
                  }}
                />
                {error && <p className="form-error" role="alert" id={`${fieldId}-error`}>Укажи от {min} до {max} см, не больше одной цифры после запятой.</p>}
                <small className="tiny" id={`${fieldId}-hint`}>{hint}</small>
              </div>
            );
          })}
        </div>
        <p className="tiny">Замеры сохраняются на устройстве, синхронизируются с твоим аккаунтом и входят в резервную копию. Напарники их не видят. Ширина плеч сохраняется и удаляется отдельно.</p>
        <div className="measurement-grid">
          <button type="submit" className="button secondary" disabled={!changed}>Сохранить замеры</button>
          <button type="button" className="text-button" disabled={!saved && !changed} onClick={() => commit(undefined)}>Очистить замеры</button>
        </div>
        {feedback === "failed" && <p className="form-error" role="alert">Не удалось записать изменения на устройстве. Повтори попытку.</p>}
        {feedback === "saved" && <p className="success-message" role="status">Замеры сохранены на устройстве.</p>}
        {feedback === "cleared" && <p className="success-message" role="status">Замеры удалены с устройства.</p>}
        {summary.length > 0 && <div className="settings-inventory-row tiny">
          <b>По сохранённым замерам</b>
          {summary.map(line => <p key={line}>{line}</p>)}
        </div>}
      </form>
    </details>
  );
}
