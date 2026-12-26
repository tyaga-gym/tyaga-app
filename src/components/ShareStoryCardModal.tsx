import { setsWord, workingSets } from "@tyaga-app/core/lib/quantity";
import { useState, useRef, useEffect, useMemo } from "react";
import { Download, Image as ImageIcon, Share2, Smartphone } from "lucide-react";
import type { AccountProfile } from "@tyaga-app/core/lib/account";
import { fmt, muscleLoad, recordingLabel, recordedLoad, type Workout, type SetEntry, type Muscle } from "@tyaga-app/core/lib/model";
import { TextFitter } from "@tyaga-app/core/domain/TextFitter";
import { sessionResults, type ExerciseResults } from "@tyaga-app/core/domain/ExerciseResults";
import { achievements, storyRows, workLines, workSummary } from "@tyaga-app/core/domain/SessionOutcome";

const DISPLAY = '"Sofia Sans Condensed", "Arial Narrow", sans-serif';
const BODY = '"Golos Text", system-ui, sans-serif';
const MONO = '"JetBrains Mono Variable", ui-monospace, monospace';
const font = (weight: number, size: number, family = BODY) => `${weight} ${size}px ${family}`;

/** Canvas рисует только уже загруженные шрифты, поэтому подгружаем их заранее. */
const FONT_FACES = [
  font(700, 64, DISPLAY),
  font(800, 64, DISPLAY),
  font(500, 24),
  font(600, 24),
  font(700, 24),
  font(700, 26, MONO),
];
const FONT_SAMPLE = "Тяга ТЯГА тренировка 0123456789 кг мин";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function setLabel({ spec, entry }: ExerciseResults, set: SetEntry) {
  if (spec.type === "duration") return `${set.durationSeconds} с`;
  const load = recordedLoad(entry, set);
  if (spec.loadMode === "bodyweight" || (spec.loadMode === "added_bodyweight" && !load)) return `${set.reps} повт.`;
  return `${fmt(load)} ${recordingLabel(entry)} × ${set.reps}`;
}

/** В подписи рекорда — только его собственное упражнение и подход. В отсутствие
 * рекорда показываем лучший подход по допустимой оценке, не называя его PR. */
function highlight(results: ExerciseResults[]) {
  let strongest: { series: ExerciseResults; set: SetEntry; value: number } | undefined;
  for (const series of results) {
    const { labels, best, recordSet } = achievements(series);
    if (recordSet) return { title: labels[0], name: series.name, value: setLabel(series, recordSet) };
    if (best && (!strongest || best.value > strongest.value)) strongest = { ...best, series };
  }
  if (!strongest) return null;
  const { series, set, value } = strongest;
  return { title: "Лучший подход по расчётному 1ПМ", name: series.name, value: `${setLabel(series, set)} · 1ПМ ≈ ${fmt(value)} кг` };
}

function drawMiniBodyCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  bodyMap: ReadonlyMap<Muscle, "primary" | "secondary">,
) {
  const fillFor = (m: Muscle) => {
    const entry = bodyMap.get(m);
    if (!entry) return "rgba(255, 255, 255, 0.12)";
    if (entry === "primary") return "#cafa64";
    return "rgba(202, 250, 100, 0.48)";
  };
  const headFill = "rgba(255, 255, 255, 0.16)";
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Front silhouette (0..88)
  ctx.fillStyle = headFill;
  ctx.beginPath(); ctx.arc(44, 14, 9.5, 0, Math.PI * 2); ctx.fill();
  roundRect(ctx, 39, 23, 10, 7, 3); ctx.fill();
  // Shoulders
  ctx.fillStyle = fillFor("shoulders");
  ctx.beginPath(); ctx.ellipse(22, 39, 7.5, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(66, 39, 7.5, 9, 0, 0, Math.PI * 2); ctx.fill();
  // Chest
  ctx.fillStyle = fillFor("chest");
  roundRect(ctx, 29, 32, 14, 17, 5); ctx.fill();
  roundRect(ctx, 45, 32, 14, 17, 5); ctx.fill();
  // Core
  ctx.fillStyle = fillFor("core");
  roundRect(ctx, 33, 52, 22, 26, 6); ctx.fill();
  // Biceps
  ctx.fillStyle = fillFor("biceps");
  roundRect(ctx, 14, 47, 9, 23, 4.5); ctx.fill();
  roundRect(ctx, 65, 47, 9, 23, 4.5); ctx.fill();
  // Quads
  ctx.fillStyle = fillFor("quads");
  roundRect(ctx, 28, 81, 14, 35, 7); ctx.fill();
  roundRect(ctx, 46, 81, 14, 35, 7); ctx.fill();
  // Calves
  ctx.fillStyle = fillFor("calves");
  roundRect(ctx, 30, 119, 10.5, 28, 5); ctx.fill();
  roundRect(ctx, 47.5, 119, 10.5, 28, 5); ctx.fill();

  // Back silhouette (+94px right)
  ctx.translate(94, 0);
  ctx.fillStyle = headFill;
  ctx.beginPath(); ctx.arc(44, 14, 9.5, 0, Math.PI * 2); ctx.fill();
  roundRect(ctx, 39, 23, 10, 7, 3); ctx.fill();
  ctx.fillStyle = fillFor("shoulders");
  ctx.beginPath(); ctx.ellipse(22, 39, 7.5, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(66, 39, 7.5, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = fillFor("back");
  roundRect(ctx, 29, 31, 30, 33, 7); ctx.fill();
  ctx.fillStyle = fillFor("triceps");
  roundRect(ctx, 14, 47, 9, 23, 4.5); ctx.fill();
  roundRect(ctx, 65, 47, 9, 23, 4.5); ctx.fill();
  ctx.fillStyle = fillFor("glutes");
  ctx.beginPath(); ctx.ellipse(36, 76, 9, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(52, 76, 9, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = fillFor("hamstrings");
  roundRect(ctx, 28, 86, 14, 30, 7); ctx.fill();
  roundRect(ctx, 46, 86, 14, 30, 7); ctx.fill();
  ctx.fillStyle = fillFor("calves");
  roundRect(ctx, 30, 119, 10.5, 28, 5); ctx.fill();
  roundRect(ctx, 47.5, 119, 10.5, 28, 5); ctx.fill();

  ctx.restore();
}

export function ShareStoryCardModal({
  workout,
  allWorkouts,
  timeZone,
  account,
}: {
  workout: Workout;
  allWorkouts?: Workout[];
  timeZone?: string;
  account: AccountProfile;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [format, setFormat] = useState<"story" | "post">("story");
  const [exporting, setExporting] = useState<"download" | "share" | null>(null);
  const [error, setError] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);

  const zone = workout.timeZone ?? timeZone ?? account.timeZone;
  const { work, rows, result, bodyMap, muscles } = useMemo(() => {
    const work = workSummary([workout], zone);
    const rows = storyRows(work);
    const first = rows[0];
    const result = highlight(sessionResults(workout, allWorkouts ?? [], zone)) ?? (first && {
      title: "Рабочая серия", name: first.name, value: `${workingSets(first.count)} · ${first.mark}`,
    });
    const zones = muscleLoad([workout], undefined, { timeZone: zone, setKind: "working" });
    const bodyMap = new Map<Muscle, "primary" | "secondary">();
    for (const z of zones) if (z.direct || z.indirect) bodyMap.set(z.id, z.direct ? "primary" : "secondary");
    const muscles = zones.filter(z => z.direct).sort((a, b) => b.direct - a.direct).slice(0, 3).map(z => z.short).join(" · ");
    return { work, rows, result, bodyMap, muscles };
  }, [workout, allWorkouts, zone]);
  const durationMin = Number.isFinite(workout.duration) && workout.duration > 0 ? fmt(workout.duration) : null;
  const shareText = [workingSets(work.sets), ...workLines(work), durationMin && `${durationMin} мин`].filter(Boolean).join(" • ");

  useEffect(() => {
    let live = true;
    void Promise.all(FONT_FACES.map((face) => document.fonts.load(face, FONT_SAMPLE)))
      .catch(() => undefined)
      .then(() => {
        if (live) setFontsReady(true);
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!fontsReady) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const fitter = new TextFitter((face, text) => {
      ctx.font = face;
      return ctx.measureText(text).width;
    });

    const story = format === "story";
    const width = 1080;
    const height = story ? 1920 : 1350;
    const inner = width - 160;
    canvas.width = width;
    canvas.height = height;

    // Фон
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, "#161b17");
    bgGrad.addColorStop(0.5, "#0f1310");
    bgGrad.addColorStop(1, "#0a0c0a");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const radial = ctx.createRadialGradient(width / 2, height * 0.38, 50, width / 2, height * 0.38, 500);
    radial.addColorStop(0, "rgba(202, 250, 100, 0.08)");
    radial.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.02)";
    ctx.lineWidth = 1;
    for (let x = 60; x < width; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Шапка: марка слева, имя и дата справа
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#cafa64";
    ctx.font = font(800, 68, DISPLAY);
    ctx.textAlign = "left";
    ctx.fillText("тяга.", 80, 140);

    ctx.textAlign = "right";
    ctx.fillStyle = "#a4af9e";
    ctx.font = font(600, 32);
    const nameText = fitter.ellipsize(account.displayName, 480, font(600, 32));
    ctx.fillText(nameText, width - 80, 128);

    ctx.font = font(500, 26);
    ctx.fillStyle = "#768271";
    const dateStr = new Date(workout.date + "T12:00:00").toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    ctx.fillText(dateStr, width - 80, 170);

    ctx.strokeStyle = "rgba(202, 250, 100, 0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, 210);
    ctx.lineTo(width - 80, 210);
    ctx.stroke();

    // Название тренировки подгоняем по ширине, а не даём вылезти за край
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    const titleText = (workout.name.trim() || "Тренировка").toUpperCase();
    const titleSize = fitter.fitSize(titleText, inner, 104, 44, (size) => font(800, size, DISPLAY));
    ctx.font = font(800, titleSize, DISPLAY);
    ctx.fillText(fitter.ellipsize(titleText, inner, font(800, titleSize, DISPLAY)), 80, 215 + titleSize * 0.95);

    const counts = [
      work.reps && `${fmt(work.reps)} повт.${work.perSide ? " по записи" : ""}`,
      work.seconds && `${fmt(work.seconds)} с на время`,
    ].filter(Boolean).join(" · ");
    ctx.fillStyle = "#cafa64";
    ctx.font = font(700, 28);
    const caption = counts ? `Рабочие подходы · ${counts}` : "Нет выполненных рабочих подходов";
    ctx.fillText(caption, 80, 215 + titleSize * 0.95 + 52, inner);

    // Не выдаём отсутствие тоннажа (вес тела, время, тренажёр) за нулевую нагрузку.
    const cardY = story ? 440 : 393;
    const cardW = 280;
    const cardH = 220;
    const gap = (inner - cardW * 3) / 2;
    const primary = work.kg > 0 ? { val: fmt(work.kg), unit: "кг", label: "Тоннаж · своб. веса" }
      : work.reps ? { val: fmt(work.reps), unit: "повт.", label: "Сумма повторов" }
      : work.seconds ? { val: fmt(work.seconds), unit: "с", label: "На время" }
      : { val: "—", unit: "", label: "Повторы" };
    const metrics = [
      { ...primary, accent: "#cafa64" },
      { val: durationMin ?? "—", unit: durationMin ? "мин" : "не указано", label: "Время", accent: "#ffffff" },
      { val: String(work.sets), unit: setsWord(work.sets), label: "Рабочий объём", accent: "#58c0ff" },
    ];
    metrics.forEach((m, i) => {
      const cx = 80 + i * (cardW + gap);
      ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 2;
      roundRect(ctx, cx, cardY, cardW, cardH, 24);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = m.accent;
      const valueSize = fitter.fitSize(m.val, cardW - 40, 92, 48, (size) => font(800, size, DISPLAY));
      ctx.font = font(800, valueSize, DISPLAY);
      ctx.fillText(m.val, cx + cardW / 2, cardY + 108, cardW - 40);

      ctx.fillStyle = "#a4af9e";
      ctx.font = font(600, 24);
      ctx.fillText(m.unit, cx + cardW / 2, cardY + 148, cardW - 32);

      ctx.fillStyle = "#a4af9e";
      ctx.font = font(600, 22);
      ctx.fillText(m.label, cx + cardW / 2, cardY + 188, cardW - 32);
    });

    const panelY = cardY + cardH + (story ? 44 : 27);
    if (result) {
      ctx.fillStyle = "rgba(202, 250, 100, 0.08)";
      ctx.strokeStyle = "rgba(202, 250, 100, 0.36)";
      ctx.lineWidth = 2;
      roundRect(ctx, 80, panelY, inner, 210, 24);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#cafa64";
      roundRect(ctx, 80, panelY, 10, 210, 5);
      ctx.fill();
      if (bodyMap.size) drawMiniBodyCanvas(ctx, width - 80 - 210, panelY + 22, 1.08, bodyMap);
      const copyMaxW = inner - (bodyMap.size ? 270 : 76);
      ctx.textAlign = "left";
      ctx.font = font(700, 25);
      ctx.fillText(result.title.toUpperCase(), 118, panelY + 52, copyMaxW);

      // Величина всегда на отдельной строке: даже у длинного названия она не теряется.
      ctx.fillStyle = "#ffffff";
      const nameSize = fitter.fitSize(result.name, copyMaxW, 42, 28, size => font(700, size));
      ctx.font = font(700, nameSize);
      ctx.fillText(fitter.ellipsize(result.name, copyMaxW, ctx.font), 118, panelY + 112);
      ctx.fillStyle = "#d8e2d4";
      ctx.font = font(600, 32);
      ctx.fillText(result.value, 118, panelY + 169, copyMaxW);
    }

    // В формате 4:5 последняя из четырёх строк заканчивается на y=1201, до подписи.
    const exY = panelY + 210 + (story ? 85 : 55);
    const shown = rows.slice(0, story ? 8 : 4);
    if (shown.length) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#a4af9e";
      ctx.font = font(700, 26);
      const heading = rows.length > shown.length ? `Упражнения · ${shown.length} из ${rows.length}` : "Упражнения";
      ctx.fillText(heading, 80, exY);
      const room = inner - ctx.measureText(heading).width - 24;
      ctx.textAlign = "right";
      ctx.font = font(600, 24);
      if (muscles) ctx.fillText(fitter.ellipsize(muscles, room, ctx.font), width - 80, exY);
    }
    shown.forEach((e, idx) => {
      const ey = exY + 60 + idx * (story ? 90 : 72);

      ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
      roundRect(ctx, 80, ey - 40, inner, 60, 14);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = "#cafa64";
      ctx.font = font(700, 26, MONO);
      ctx.fillText(String(idx + 1).padStart(2, "0"), 105, ey);

      // Резервируем место для двух числовых колонок до подгонки имени.
      ctx.textAlign = "right";
      ctx.fillStyle = "#cafa64";
      ctx.font = font(700, 30);
      const markWidth = Math.min(ctx.measureText(e.mark).width, 360);
      ctx.fillText(e.mark, width - 110, ey, 360);

      ctx.fillStyle = "#a4af9e";
      ctx.font = font(600, 24);
      const setsText = `${e.count} подх.`;
      ctx.fillText(setsText, width - 110 - markWidth - 28, ey);
      const setsWidth = ctx.measureText(setsText).width;

      ctx.textAlign = "left";
      ctx.fillStyle = "#ffffff";
      ctx.font = font(600, 30);
      const room = width - 110 - markWidth - 28 - setsWidth - 24 - 170;
      ctx.fillText(fitter.ellipsize(e.name, room, ctx.font), 170, ey);
    });

    ctx.textAlign = "center";
    ctx.fillStyle = "#a4af9e";
    ctx.font = font(600, 24);
    ctx.fillText("Тяга · силовой журнал", width / 2, height - (story ? 100 : 78));
  }, [workout, account.displayName, format, fontsReady, work, rows, result, bodyMap, muscles, durationMin]);

  const exportCard = async (action: "download" | "share") => {
    const canvas = canvasRef.current;
    if (!canvas || exporting || !fontsReady) return;
    setError(false);
    setExporting(action);
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) { setError(true); return; }
      const name = `tyaga-${workout.date}-${format}.png`;
      if (action === "share" && typeof navigator.canShare === "function" && typeof navigator.share === "function") {
        const file = new File([blob], name, { type: "image/png" });
        const data = { files: [file], title: `Тренировка в Тяге: ${workout.name}`, text: shareText };
        if (navigator.canShare(data)) {
          await navigator.share(data);
          return;
        }
      }
      const url = URL.createObjectURL(blob);
      try {
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) setError(true);
    } finally {
      setExporting(null);
    }
  };
  const busy = exporting !== null;
  const actionStyle = { flex: "1 1 11rem", minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere" } as const;
  const pillStyle = { ...actionStyle, minHeight: 44, justifyContent: "center", flex: "1 1 auto" };

  return (
    <div className="story-card-modal-content">
      <div className="story-format-pills" style={{ maxWidth: "100%", flexWrap: "wrap", gap: 8 }}>
        <button
          type="button"
          style={pillStyle}
          disabled={busy}
          className={`format-pill ${format === "story" ? "active" : ""}`}
          aria-pressed={format === "story"}
          onClick={() => setFormat("story")}
        >
          <Smartphone size={16} aria-hidden="true" /> Сторис 9:16
        </button>
        <button
          type="button"
          style={pillStyle}
          disabled={busy}
          className={`format-pill ${format === "post" ? "active" : ""}`}
          aria-pressed={format === "post"}
          onClick={() => setFormat("post")}
        >
          <ImageIcon size={16} aria-hidden="true" /> Пост 4:5
        </button>
      </div>

      <div className="story-canvas-preview-wrap">
        <canvas ref={canvasRef} className={`story-render-canvas ${format}`} role="img" aria-label="Предпросмотр карточки тренировки"
          aria-description={result ? `${shareText}. ${result.title}: ${result.name}, ${result.value}` : shareText} />
      </div>

      <div className="story-card-actions" style={{ flexWrap: "wrap" }}>
        <button type="button" className="button primary story-action-btn" style={actionStyle}
          onClick={() => void exportCard("share")} disabled={busy || !fontsReady}>
          <Share2 size={18} aria-hidden="true" />
          <span>Поделиться карточкой</span>
        </button>

        <button type="button" className="button secondary story-action-btn" style={actionStyle}
          onClick={() => void exportCard("download")} disabled={busy || !fontsReady}>
          <Download size={18} aria-hidden="true" />
          <span>{exporting === "download" ? "Сохраняем…" : "Скачать PNG"}</span>
        </button>
      </div>
      {error && <p role="alert">Не удалось отправить или сохранить карточку. Попробуй скачать PNG ещё раз.</p>}
    </div>
  );
}
