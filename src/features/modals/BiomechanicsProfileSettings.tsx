import { useId, useState } from "react";
import {
  BiomechanicsProfileStore,
  type BiomechanicsProfile,
} from "@tyaga-app/core/domain/BiomechanicsProfile";
import { useBiomechanicsProfile } from "../../lib/useBiomechanicsProfile";
import { LeverMeasurementSettings } from "./LeverMeasurementSettings";

type Props = { accountId: string; initiallyOpen?: boolean };

export function BiomechanicsProfileSettings({ accountId, initiallyOpen }: Props) {
  const hintId = useId();
  const errorId = useId();
  const profile = useBiomechanicsProfile(accountId);
  const savedInput = profile.biacromialCm === null ? "" : String(profile.biacromialCm).replace(".", ",");
  const [shoulderEdit, setShoulderInput] = useState<string>();
  const shoulderInput = shoulderEdit ?? savedInput;
  const [invalid, setInvalid] = useState(false);
  const [writeFailed, setWriteFailed] = useState(false);
  const [status, setStatus] = useState("");
  const grip = profile.longLevers ? BiomechanicsProfileStore.flatBenchGripReferenceCm(profile.biacromialCm) : null;

  const persist = (patch: Partial<BiomechanicsProfile>) => {
    const next = BiomechanicsProfileStore.trySave({ ...BiomechanicsProfileStore.read(undefined, accountId), ...patch }, undefined, accountId);
    // Для замеров сообщение об ошибке находится рядом с их собственной кнопкой сохранения.
    setWriteFailed(!next && !("measurements" in patch));
    setStatus("");
    return next;
  };

  const saveShoulder = () => {
    const raw = shoulderInput.trim();
    const value = raw === "" ? null : Number(raw.replace(",", "."));
    if (value !== null && (!/^\d{2}(?:[.,]\d)?$/.test(raw) || value < 30 || value > 60)) {
      setInvalid(true);
      return;
    }
    const next = persist({ biacromialCm: value });
    if (!next) return;
    setShoulderInput(undefined);
    setInvalid(false);
    setStatus(value === null ? "Ширина плеч удалена." : "Ширина плеч сохранена.");
  };

  return (
    <section className="settings-inventory settings-biomechanics" aria-label="Антропометрия и длинные рычаги">
      <label className="settings-safety-toggle" style={{ marginTop: 0 }}>
        <input
          type="checkbox"
          checked={profile.longLevers}
          onChange={(e) => persist({ longLevers: e.target.checked })}
        />
        <span>
          <b>Учитывать длинные конечности</b>
          <small>Меняет подсказки по технике и оценку нагрузки. Один только рост не определяет пропорции тела.</small>
        </span>
      </label>
      {writeFailed && <p className="tiny" role="alert">Не удалось сохранить настройку на устройстве. Повтори попытку.</p>}
      <div className="settings-inventory-row">
        <label>
          Ширина плеч между костными выступами, см (необязательно)
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Например, 40,5"
            value={shoulderInput}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${errorId} ${hintId}` : hintId}
            onChange={(e) => {
              setShoulderInput(e.target.value);
              setInvalid(false);
              setWriteFailed(false);
              setStatus("");
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (shoulderInput !== savedInput) saveShoulder();
            }}
          />
        </label>
        <small className="tiny" id={hintId}>Измерь по прямой между костными точками на краях плеч. 30–60 см, до одной цифры после запятой. Чтобы удалить замер, сохрани пустое поле.</small>
        {invalid && <p className="tiny" id={errorId} role="alert">Укажи число от 30 до 60, например 40,5.</p>}
        <button type="button" className="button secondary" onClick={saveShoulder} disabled={shoulderInput === savedInput}>
          Сохранить ширину плеч
        </button>
        {status && <p className="tiny" role="status">{status}</p>}
        {grip !== null && <small className="tiny">
          По сохранённому замеру: ориентир хвата для жима на горизонтальной скамье около {grip} см между руками (1,5× ширины плеч). Это не персональная норма и не гарантия безопасности.
        </small>}
      </div>
      <LeverMeasurementSettings
        initiallyOpen={initiallyOpen}
        saved={profile.measurements}
        onSave={measurements => persist({ measurements }) !== null}
      />
    </section>
  );
}
