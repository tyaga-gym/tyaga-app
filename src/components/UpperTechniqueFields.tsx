import { useId } from "react";
import { elbowLabels, pressElbowLabels, rowPath, supportsGripWidth, type UpperTechnique } from "@tyaga-app/core/domain/UpperBodyTechnique";
import type { ExecutionProfile } from "@tyaga-app/core/lib/types";
import { AngleSelect } from "./LowerTechniqueFields";

const flexionAngles = Array.from({ length: 31 }, (_, i) => i * 5);
const gripWidths = Array.from({ length: 150 - 5 + 1 }, (_, i) => i + 5);
const widthLabel = (cm: number) => `${String(cm).replace(".", ",")} см`;
const gripOptions = gripWidths.map(cm => <option key={cm} value={cm}>{widthLabel(cm)}</option>);

function GripWidthSelect({ current, inherited, onChange }: {
  current?: number;
  inherited?: number;
  onChange: (width?: number) => void;
}) {
  const hintId = useId();
  const extra = [current, inherited].filter((value): value is number => value != null && !gripWidths.includes(value));
  return (
    <label>Ширина хвата, см
      <select aria-label="Ширина хвата, см" aria-describedby={hintId} value={current ?? ""}
        onChange={event => onChange(event.currentTarget.value === "" ? undefined : Number(event.currentTarget.value))}>
        <option value="">{inherited == null ? "Не указана" : `Как в упражнении: ${widthLabel(inherited)}`}</option>
        {[...new Set(extra)].map(cm => <option key={cm} value={cm}>{widthLabel(cm)}</option>)}
        {gripOptions}
      </select>
      <small className="tiny" id={hintId}>Расстояние между центрами кистей при симметричном хвате.</small>
    </label>
  );
}

type Props = {
  exerciseId: string;
  kind: "press" | "row" | "bentRow";
  value?: ExecutionProfile;
  defaults?: ExecutionProfile;
  onEdit: (patch: UpperTechnique) => void;
  live?: boolean;
};

export function UpperTechniqueFields({ exerciseId, kind, value, defaults, onEdit, live }: Props) {
  const inheritedPath = rowPath(exerciseId, { ...defaults, grip: value?.grip ?? defaults?.grip });
  const press = kind === "press";
  return (
    <div className="session-technique-fields">
      {press ? <>
        {!live && exerciseId !== "close-grip-bench" && <AngleSelect label="Угол скамьи" angles={[0, 15, 30, 45, 60]} current={value?.benchAngle}
          inherited={defaults?.benchAngle} onChange={benchAngle => onEdit({ benchAngle })} />}
        <label>Локти в жиме
          <select value={value?.pressElbows ?? ""}
            onChange={event => onEdit({ pressElbows: (event.currentTarget.value || undefined) as UpperTechnique["pressElbows"] })}>
            <option value="">{defaults?.pressElbows ? `Как в упражнении: ${pressElbowLabels[defaults.pressElbows]}` : "Не указано"}</option>
            {Object.entries(pressElbowLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </> : !live && <>
        <label>Траектория локтей
          <select value={value?.elbowPath ?? ""}
            onChange={event => onEdit({ elbowPath: (event.currentTarget.value || undefined) as UpperTechnique["elbowPath"] })}>
            <option value="">{inheritedPath ? `Как в упражнении: ${elbowLabels[inheritedPath]}` : "Не указана"}</option>
            {Object.entries(elbowLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {kind === "bentRow" && <AngleSelect label="Угол корпуса к полу" angles={[0, 15, 30, 45, 60, 75, 90]}
          current={value?.torsoAngle} inherited={defaults?.torsoAngle} onChange={torsoAngle => onEdit({ torsoAngle })} />}
      </>}
      <AngleSelect label="Сгибание локтя" angles={flexionAngles} current={value?.elbowFlexionDeg}
        inherited={defaults?.elbowFlexionDeg} onChange={elbowFlexionDeg => onEdit({ elbowFlexionDeg })}
        hint={`${press ? "Внизу жима" : "В конце тяги"}: 0° — рука прямая, 90° — прямой угол. Это не разведение локтей.`} />
      {supportsGripWidth(exerciseId) && <GripWidthSelect current={value?.gripWidthCm}
        inherited={defaults?.gripWidthCm} onChange={gripWidthCm => onEdit({ gripWidthCm })} />}
    </div>
  );
}
