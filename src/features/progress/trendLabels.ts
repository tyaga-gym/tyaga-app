import { ExecutionIdentity } from "@tyaga-app/core/domain/ExecutionIdentity";
import type { ExerciseResults } from "@tyaga-app/core/domain/ExerciseResults";
import { recordingLabel } from "@tyaga-app/core/lib/catalog";

export const trendAmount = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 3 });

export function trendMark(series: ExerciseResults, load: number): string {
  return series.spec.loadMode === "bodyweight" ? "Свой вес" : `${trendAmount(load)} ${recordingLabel(series.entry)}`;
}

export function trendVariant(series: ExerciseResults): string {
  const { entry, spec } = series;
  return [ExecutionIdentity.describe(entry), !entry.machineSnapshot?.nickname && (entry.equipmentNote || entry.machineInstanceId),
    entry.execution?.tempo && `темп ${entry.execution.tempo}`, entry.execution?.startAngle != null && `от ${entry.execution.startAngle}°`,
    entry.execution?.endAngle != null && `до ${entry.execution.endAngle}°`, spec.repsMode === "per_side" && "на сторону"].filter(Boolean).join(" · ");
}
