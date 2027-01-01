import { useMemo, useState, type FormEvent } from "react";
import { Check, CheckCheck, Droplets, Flame, Pill, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  ALL_WEEKDAYS,
  SUPPLEMENT_CATALOG,
  SUPPLEMENT_CATEGORIES,
  SUPPLEMENT_DOSE_UNITS,
  SUPPLEMENT_TIMINGS,
  SupplementsStore,
  type CreatineWindowDetection,
  type SupplementCategory,
  type SupplementDoseUnit,
  type SupplementTiming,
  type SupplementsState,
} from "@tyaga-app/core/domain/Supplements";

interface MiniAppSupplementsTabProps {
  date: string;
  supplements: SupplementsState;
  creatineWindow?: CreatineWindowDetection;
  busy?: boolean;
  onChangeSupplements: (next: SupplementsState, toastMsg?: string) => Promise<void>;
}

export function MiniAppSupplementsTab({
  date,
  supplements,
  creatineWindow,
  busy = false,
  onChangeSupplements,
}: MiniAppSupplementsTabProps) {
  const [catFilter, setCatFilter] = useState<"all" | SupplementCategory>("all");
  const [showCatalog, setShowCatalog] = useState(supplements.stack.length === 0);
  const [showCustom, setShowCustom] = useState(false);

  // Custom supplement form
  const [customName, setCustomName] = useState("");
  const [customAmount, setCustomAmount] = useState("5");
  const [customUnit, setCustomUnit] = useState<SupplementDoseUnit>("г");
  const [customTiming, setCustomTiming] = useState<SupplementTiming>("morning");
  const [customCat, setCustomCat] = useState<SupplementCategory>("base");

  const summary = useMemo(() => SupplementsStore.summary(supplements, date), [supplements, date]);
  const scheduledToday = useMemo(
    () => SupplementsStore.scheduledForDate(supplements.stack, date),
    [supplements.stack, date],
  );
  const catalogIds = useMemo(
    () => new Set(supplements.stack.map((s) => s.catalogId).filter(Boolean)),
    [supplements.stack],
  );
  const filteredCatalog = useMemo(
    () => SUPPLEMENT_CATALOG.filter((c) => catFilter === "all" || c.category === catFilter),
    [catFilter],
  );

  const handleToggle = (id: string) => {
    const next = SupplementsStore.toggleTaken(supplements, date, id);
    void onChangeSupplements(next);
  };

  const handleMarkAll = () => {
    const allDone = summary.total > 0 && summary.taken >= summary.total;
    const next = SupplementsStore.markAllTaken(supplements, date, !allDone);
    void onChangeSupplements(next, allDone ? "Отметки за день сняты" : "Все добавки на сегодня приняты ✓");
  };

  const handleEvidenceStack = () => {
    const { nextState, addedCount } = SupplementsStore.applyEvidenceStack(supplements);
    if (addedCount === 0) {
      void onChangeSupplements(nextState, "Доказательный стек уже добавлен");
      return;
    }
    setShowCatalog(false);
    void onChangeSupplements(nextState, `Добавлено в стек: ${addedCount}`);
  };

  const handleAddCatalog = (catalogId: string) => {
    const next = SupplementsStore.addFromCatalog(supplements, catalogId);
    const item = SUPPLEMENT_CATALOG.find((c) => c.id === catalogId);
    void onChangeSupplements(next, item ? `Добавлено: ${item.shortName}` : "Добавлено в стек");
  };

  const handleRemove = (id: string) => {
    const next = SupplementsStore.remove(supplements, id);
    void onChangeSupplements(next, "Удалено из стека");
  };

  const handleAddCustom = (ev: FormEvent) => {
    ev.preventDefault();
    const amount = SupplementsStore.validateDoseAmount(customAmount);
    if (!customName.trim() || amount === null) return;
    const next = SupplementsStore.addCustom(supplements, {
      name: customName.trim(),
      doseAmount: amount,
      doseUnit: customUnit,
      timing: customTiming,
      category: customCat,
      days: [...ALL_WEEKDAYS],
    });
    setCustomName("");
    setShowCustom(false);
    void onChangeSupplements(next, `Добавлено: ${customName.trim()}`);
  };

  const timingShort = (t: SupplementTiming) => SUPPLEMENT_TIMINGS.find((x) => x.id === t)?.short ?? "Любое";

  return (
    <div className="nut-sup-shell">
      {/* Daily progress & 7-day adherence */}
      <section className="nut-ma-panel nut-sup-hero">
        <div className="nut-card-head">
          <div>
            <h2 className="nut-ma-serif-h2">Добавки</h2>
            <p className="nut-ma-muted">
              {summary.total > 0
                ? `Принято ${summary.taken} из ${summary.total} на сегодня`
                : "Собери свой ежедневный стек — креатин, D3, омега-3"}
            </p>
          </div>
          {summary.streak > 0 && (
            <span className="nut-sup-streak">
              <Flame size={13} aria-hidden="true" />
              {summary.streak} дн.
            </span>
          )}
        </div>

        {summary.total > 0 && (
          <>
            <div className="nut-runway is-compact" aria-hidden="true">
              <div className="nut-runway-track">
                <div className="nut-runway-fill" style={{ width: `${summary.percent}%` }} />
              </div>
            </div>
            <div className="nut-sup-week" aria-label="Приём добавок за 7 дней">
              {summary.weekDays.map((d) => (
                <div
                  key={d.date}
                  className={`nut-sup-day${d.done ? " is-done" : d.partial ? " is-part" : ""}`}
                >
                  <span className="nut-sup-dot" />
                  <small>{d.date.slice(8)}</small>
                </div>
              ))}
            </div>
          </>
        )}

        {creatineWindow?.active && (
          <div className="nut-sup-creatine-note">
            <Droplets size={14} aria-hidden="true" />
            <span>
              {creatineWindow.mode === "washout"
                ? "Окно вымывания креатина активно — сдвиги водного веса учитываются в тренде TDEE."
                : "Маска задержки воды от креатина активна — фильтр веса не путает воду с набором жира."}
            </span>
          </div>
        )}

        <div className="nut-ma-quick-actions">
          {summary.total > 0 && (
            <button type="button" disabled={busy} className="nut-chip is-active" onClick={handleMarkAll}>
              <CheckCheck size={14} />
              {summary.taken >= summary.total ? "Снять все" : "Принять всё"}
            </button>
          )}
          <button type="button" disabled={busy} className="nut-chip" onClick={handleEvidenceStack}>
            <Sparkles size={13} /> Доказательный стек
          </button>
          <button type="button" className="nut-chip" onClick={() => setShowCatalog((v) => !v)}>
            <Plus size={13} /> {showCatalog ? "Скрыть каталог" : "Каталог"}
          </button>
          <button type="button" className="nut-chip" onClick={() => setShowCustom((v) => !v)}>
            Своя добавка
          </button>
        </div>
      </section>

      {/* Active Stack Checklist */}
      {scheduledToday.length > 0 && (
        <section className="nut-ma-panel" aria-label="Приём на сегодня">
          <div className="nut-sup-list">
            {scheduledToday.map((item) => {
              const taken = summary.takenIds.has(item.id);
              return (
                <div key={item.id} className={`nut-sup-row${taken ? " is-taken" : ""}`}>
                  <button
                    type="button"
                    disabled={busy}
                    className="nut-sup-check-btn"
                    onClick={() => handleToggle(item.id)}
                    aria-pressed={taken}
                  >
                    <span className={`nut-sup-box${taken ? " is-checked" : ""}`} aria-hidden="true">
                      {taken && <Check size={14} />}
                    </span>
                    <span className="nut-sup-info">
                      <strong>{item.name}</strong>
                      <small>
                        {item.dose} · {timingShort(item.timing)}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="nut-ma-mini-btn"
                    aria-label={`Удалить ${item.name}`}
                    onClick={() => handleRemove(item.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Custom Supplement Form */}
      {showCustom && (
        <section className="nut-ma-panel">
          <h3 className="nut-ma-serif-h2">Своя добавка</h3>
          <form onSubmit={handleAddCustom} className="nut-ma-form-grid">
            <label className="nut-ma-field nut-ma-full">
              <span>Название</span>
              <input
                type="text"
                required
                maxLength={80}
                placeholder="Например: L-теанин"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="nut-input"
              />
            </label>
            <label className="nut-ma-field">
              <span>Дозировка</span>
              <input
                type="text"
                inputMode="decimal"
                required
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                className="nut-input"
              />
            </label>
            <label className="nut-ma-field">
              <span>Единица</span>
              <select
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value as SupplementDoseUnit)}
                className="nut-input"
              >
                {SUPPLEMENT_DOSE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            <label className="nut-ma-field">
              <span>Когда принимать</span>
              <select
                value={customTiming}
                onChange={(e) => setCustomTiming(e.target.value as SupplementTiming)}
                className="nut-input"
              >
                {SUPPLEMENT_TIMINGS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="nut-ma-field">
              <span>Категория</span>
              <select
                value={customCat}
                onChange={(e) => setCustomCat(e.target.value as SupplementCategory)}
                className="nut-input"
              >
                <option value="base">База</option>
                <option value="protein">Белок и масса</option>
                <option value="vitamins">Витамины</option>
                <option value="performance">Энергия</option>
              </select>
            </label>
            <button type="submit" disabled={busy} className="button primary nut-ma-full nut-ma-full-btn">
              <Plus size={15} /> Добавить в стек
            </button>
          </form>
        </section>
      )}

      {/* Curated Evidence Catalog */}
      {showCatalog && (
        <section className="nut-ma-panel">
          <div className="nut-card-head">
            <h3 className="nut-ma-serif-h2">Каталог добавок</h3>
            <Pill size={16} aria-hidden="true" />
          </div>
          <div className="nut-chip-row">
            {SUPPLEMENT_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`nut-chip${catFilter === c.id ? " is-active" : ""}`}
                onClick={() => setCatFilter(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="nut-sup-cat-list">
            {filteredCatalog.map((item) => {
              const added = catalogIds.has(item.id);
              return (
                <div key={item.id} className="nut-sup-cat-item">
                  <div className="nut-sup-cat-copy">
                    <strong>{item.name}</strong>
                    <span>
                      {item.defaultDose} · {timingShort(item.defaultTiming)} — {item.tagline}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy || added}
                    className={`nut-chip${added ? " is-active" : ""}`}
                    onClick={() => handleAddCatalog(item.id)}
                  >
                    {added ? <Check size={13} /> : <Plus size={13} />}
                    {added ? "В стеке" : "Добавить"}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
