import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { Camera, ChevronDown } from "lucide-react";
import { BodyMeasurementsStore, MEASUREMENT_FIELDS, type BodyMeasurementEntry } from "@tyaga-app/core/domain/BodyMeasurements";
import { DateText } from "@tyaga-app/core/domain/DateText";
import { fmt } from "@tyaga-app/core/lib/model";

const formats = ["image/jpeg", "image/png", "image/webp"];
const slots = [
  { photo: "Первое фото", date: "Первая дата" },
  { photo: "Второе фото", date: "Вторая дата" },
] as const;

type ComparisonProps = { entries: readonly BodyMeasurementEntry[]; today: string };

function LocalPhoto({ label }: { label: string }) {
  const picker = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  // Временная ссылка принадлежит только этому снимку и не попадает в журнал или настройки.
  useEffect(() => {
    const image = preview.current;
    if (!file || !image) return;
    const url = URL.createObjectURL(file);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function select(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!selected) return;
    if (!formats.includes(selected.type) || selected.size > 15 * 1024 * 1024) {
      setError("Выбери JPG, PNG или WebP до 15 МБ.");
      return;
    }
    setError("");
    setFile(selected);
  }

  const action = file ? "Заменить" : "Выбрать";
  return (
    <div className="bw-photo-slot">
      <strong>{label}</strong>
      <div className="bw-photo-frame">
        {file ? (
          <img ref={preview} alt={label} onError={() => {
            setFile(null);
            setError("Не удалось открыть фото. Выбери другой файл.");
          }} />
        ) : <Camera size={24} aria-hidden="true" />}
      </div>
      <input ref={picker} hidden type="file" autoComplete="off" aria-label={label} accept={formats.join(",")} onChange={select} />
      <button ref={choose} className="button secondary" type="button" aria-label={`${action} ${label.toLowerCase()}`}
        onClick={() => picker.current?.click()}>{action}</button>
      {file && <button type="button" aria-label={`Убрать ${label.toLowerCase()}`} onClick={() => {
        setFile(null);
        setError("");
        choose.current?.focus();
      }}>Убрать</button>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

function MeasurementChanges({ first, second }: { first?: BodyMeasurementEntry; second?: BodyMeasurementEntry }) {
  if (!first || !second) return <p>Для сравнения мерок нужны замеры за два дня. Фото можно сравнивать и без них.</p>;
  if (first.date === second.date) return <p>Для сравнения замеров выбери разные даты.</p>;
  const changes = MEASUREMENT_FIELDS.flatMap(({ key, label }) => {
    if (first[key] === undefined || second[key] === undefined) return [];
    const stat = BodyMeasurementsStore.delta([first, second], key);
    if (!stat) return [];
    return [
      <div key={key}>
        <dt>{label}</dt>
        <dd>
          <span>{fmt(stat.previous)} → {fmt(stat.latest)} см</span>
          <strong>{stat.delta > 0 ? "+" : ""}{fmt(stat.delta)} см</strong>
        </dd>
      </div>,
    ];
  });
  if (!changes.length) return <p>Нет общих замеров за эти даты.</p>;
  return <dl className="bw-photo-changes">{changes}</dl>;
}

function Comparison({ entries, today }: ComparisonProps) {
  const [selected, setSelected] = useState<[string, string]>(["", ""]);
  const first = entries.find(e => e.date === selected[0]) ?? entries[0];
  const second = entries.find(e => e.date === selected[1]) ?? (entries.length > 1 ? entries.at(-1) : undefined);
  const dates = entries.length ? [first?.date ?? "", second?.date ?? ""] : selected;
  const changeDate = (index: number, date: string) => {
    setSelected(previous => index === 0 ? [date, previous[1]] : [previous[0], date]);
  };

  return (
    <section className="bw-photo-content" aria-label="Сравнение фото">
      <p>Снимки остаются на устройстве. Приложение не сохраняет и не отправляет их. При смене даты выбери фото заново.</p>
      <div className="bw-photo-dates">
        {slots.map(({ date }, i) => (
          <label key={date}>
            {date}
            {entries.length ? (
              <select aria-label={date} value={dates[i]} onChange={e => changeDate(i, e.target.value)}>
                {entries.length === 1 && i === 1 && <option value="">Без замеров</option>}
                {entries.map(entry => <option key={entry.date} value={entry.date}>{DateText.day(entry.date)}</option>)}
              </select>
            ) : (
              <input aria-label={date} type="date" max={today} value={dates[i]} autoComplete="off"
                onChange={e => changeDate(i, e.target.value)} />
            )}
          </label>
        ))}
      </div>
      <div className="bw-photo-pair">
        {slots.map(({ photo }, i) => <LocalPhoto key={`${i}:${dates[i]}`} label={photo} />)}
      </div>
      <div aria-live="polite">
        <MeasurementChanges first={first} second={second} />
      </div>
    </section>
  );
}

export default function PhotoComparison(props: ComparisonProps) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div className="bw-photo-comparison">
      <button type="button" className="bw-photo-toggle" aria-expanded={open} aria-controls={panel}
        onClick={() => setOpen(value => !value)}>
        <Camera size={18} aria-hidden="true" /> Фото и замеры <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div id={panel} hidden={!open}>{open && <Comparison {...props} />}</div>
    </div>
  );
}
