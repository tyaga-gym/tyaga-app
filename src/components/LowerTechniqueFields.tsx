import { useId } from "react";
import { fieldsByKind, lowerFields, lowerLabels, type LowerTechnique } from "@tyaga-app/core/domain/LowerBodyTechnique";
import { leverMovement } from "@tyaga-app/core/domain/LeverGuide";
import type { ExecutionProfile } from "@tyaga-app/core/lib/types";

const torsoAngles = Array.from({ length: 19 }, (_, i) => i * 5);
export function AngleSelect({ label, current, inherited, angles, onChange, hint }: {
  label: string;
  current?: number;
  inherited?: number;
  angles: number[];
  onChange: (value?: number) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <label>{label}
      <select value={current ?? ""} aria-label={label} aria-describedby={hint ? id : undefined}
        onChange={event => onChange(event.target.value === "" ? undefined : Number(event.target.value))}>
        <option value="">{inherited == null ? "Не указан" : `Как в упражнении: ${inherited}°`}</option>
        {current != null && !angles.includes(current) && <option value={current}>{current}°</option>}
        {angles.map(angle => <option key={angle} value={angle}>{angle}°</option>)}
      </select>
      {hint && <small className="tiny" id={id}>{hint}</small>}
    </label>
  );
}

export function TorsoAngle({ value, inherited, onChange }: { value?: number; inherited?: number; onChange: (angle?: number) => void }) {
  return <AngleSelect label="Угол корпуса к полу" current={value} inherited={inherited} angles={torsoAngles} onChange={onChange}
    hint="В нижней точке, вид сбоку: линия от таза до плеча. 0° — горизонтально, 90° — вертикально. Если не уверен, оставь пустым." />;
}

type LowerFields = LowerTechnique & Pick<ExecutionProfile, "torsoAngle">;

/** Одни и те же варианты на уровне программы и подхода. Пустое значение снимает только этот параметр. */
export function LowerTechniqueFields({ exerciseId, kind, value, defaults, onEdit }: {
  exerciseId: string;
  kind: keyof typeof fieldsByKind;
  value?: LowerFields;
  defaults?: LowerFields;
  onEdit: (patch: LowerFields) => void;
}) {
  return (
    <div className="session-technique-fields">
      {fieldsByKind[kind].map(field => {
        const labels: Readonly<Record<string, string>> = lowerLabels[field];
        const inherited = defaults?.[field];
        return (
          <label key={field}>{lowerFields[field]}
            <select value={value?.[field] ?? ""} onChange={event => onEdit({ [field]: event.currentTarget.value || undefined })}>
              <option value="">{inherited ? `Как в упражнении: ${labels[inherited]}` : "Не указано"}</option>
              {Object.entries(labels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select>
          </label>
        );
      })}
      {(kind === "squat" || kind === "rdl") && leverMovement(exerciseId) && (
        <TorsoAngle value={value?.torsoAngle} inherited={defaults?.torsoAngle} onChange={torsoAngle => onEdit({ torsoAngle })} />
      )}
    </div>
  );
}
