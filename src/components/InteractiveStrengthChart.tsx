import ProgressChart from "./ProgressChart";
import { VolumeLabel } from "@tyaga-app/core/domain/VolumeLabel";
import { quantity } from "@tyaga-app/core/lib/quantity";
import { ProgressSeries, type StrengthPoint } from "@tyaga-app/core/domain/ProgressSeries";
export type { StrengthPoint } from "@tyaga-app/core/domain/ProgressSeries";
export type StrengthChartMode = "max" | "e1rm" | "volume";

export default function InteractiveStrengthChart({
  points,
  unit = "кг",
  isDuration = false,
  exerciseName = "",
  mode = "max",
  lowerIsBetter = false,
}: {
  points: StrengthPoint[];
  unit?: string;
  isDuration?: boolean;
  exerciseName?: string;
  mode?: StrengthChartMode;
  lowerIsBetter?: boolean;
}) {
  const source =
    mode === "e1rm"
      ? points.filter((p) => p.e1rm > 0)
      : mode === "volume"
        ? points.filter((p) => p.volume > 0)
        : points;
  const chartLabel =
    mode === "e1rm"
      ? `1ПМ: ${exerciseName}`
      : mode === "volume"
        ? `Объём: ${exerciseName}`
        : `Динамика: ${exerciseName}`;
  const secondaryLabel =
    mode === "e1rm"
      ? "Расчётный 1ПМ"
      : mode === "volume"
        ? "Рабочий тоннаж"
        : isDuration
          ? "Время лучшего подхода"
          : "Лучший подход";

  const reversePr = mode === "max" && lowerIsBetter;
  const values = source.map(p => ({
    date: p.date,
    createdAt: p.createdAt,
    value: mode === "e1rm" ? Math.round(p.e1rm * 10) / 10
      : mode === "volume" ? Math.round(p.volume) : p.max,
  }));
  const previous = ProgressSeries.previousBests(values, reversePr);
  const mapped = source.map((p, index) => {
    const { value } = values[index];
    const best = previous[index];
    const isPr = best !== null && (reversePr ? value < best : value > best);
    return {
      id: p.id,
      date: p.date,
      value,
      isPr,
      detail:
        mode === "volume"
          ? `${quantity(p.sets.length, "рабочий подход", "рабочих подхода", "рабочих подходов")} · ${VolumeLabel.short(p.volume)}`
          : isDuration
            ? `${quantity(p.sets.length, "рабочий подход", "рабочих подхода", "рабочих подходов")}`
            : `${quantity(p.reps, "повторение", "повторения", "повторений")} · ${quantity(p.sets.length, "рабочий подход", "рабочих подхода", "рабочих подходов")}`,
    };
  });

  return (
    <ProgressChart
      label={chartLabel}
      unit={mode === "max" ? unit : "кг"}
      secondaryLabel={secondaryLabel}
      legend={mode === "volume" ? "Тоннаж за тренировку" : mode === "e1rm" ? "Расчётный максимум за тренировку" : undefined}
      points={mapped}
    />
  );
}
