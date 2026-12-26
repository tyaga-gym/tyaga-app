import { m, useReducedMotion } from "motion/react";
import { CalendarDays, ChevronRight, Clock, Plus, Sparkles } from "lucide-react";
import { TEMPLATE_GALLERY, type TemplateGalleryItem } from "./splitAudit";

type Props = {
  busy: boolean;
  hasLaidCycle: boolean;
  hasV2Cycle: boolean;
  onSelectTemplate: (template: TemplateGalleryItem) => void;
  onOpenAiBuilder?: (prompt: string) => void;
};

export default function TemplateGallery({
  busy,
  hasLaidCycle,
  hasV2Cycle,
  onSelectTemplate,
  onOpenAiBuilder,
}: Props) {
  const reduceMotion = useReducedMotion();
  const featured = TEMPLATE_GALLERY.filter((t) => t.featured);
  const standard = TEMPLATE_GALLERY.filter((t) => !t.featured);

  const resolvedNote = (item: TemplateGalleryItem) => {
    if (item.id === "laid") return hasLaidCycle ? "Настроить цикл" : "Веса от 1ПМ";
    if (item.id === "v2")
      return hasV2Cycle ? "Добавить недостающие дни" : "Разгрузка каждую пятую неделю";
    return item.note;
  };

  const renderCard = (item: TemplateGalleryItem, isFeatured: boolean) => {
    const isWizard = item.id === "laid" || item.id === "adaptive";
    return (
      <m.button
        key={item.id}
        type="button"
        className={`starter-card gallery-card is-accent-${item.accent}${isFeatured ? " is-featured" : ""}`}
        disabled={busy}
        whileTap={reduceMotion ? undefined : { scale: 0.985 }}
        onClick={() => onSelectTemplate(item)}
      >
        <div className="gallery-card-head">
          <span className="gallery-card-tag">{item.tag}</span>
          <span className="gallery-card-chips">
            <span>
              <CalendarDays size={12} aria-hidden="true" />
              {item.daysLabel}
            </span>
            <span>
              <Clock size={12} aria-hidden="true" />
              {item.durationLabel}
            </span>
          </span>
        </div>

        <div className="gallery-card-body">
          <b>{item.name}</b>
          <small>{resolvedNote(item)}</small>
        </div>

        <div className="gallery-card-foot">
          <span className="gallery-card-highlights">
            {item.highlights.slice(0, isFeatured ? 3 : 2).map((h) => (
              <span key={h} className="gallery-card-pill">
                {h}
              </span>
            ))}
          </span>
          <span className="gallery-card-cta" aria-hidden="true">
            {isWizard ? <ChevronRight size={18} /> : <Plus size={18} />}
          </span>
        </div>
      </m.button>
    );
  };

  return (
    <section className="starter-plans template-gallery" aria-labelledby="starter-plans-title">
      <header className="section-heading template-gallery-head">
        <div>
          <h2 id="starter-plans-title">Шаблоны</h2>
          <p className="template-gallery-sub">
            Готовые сплиты с прогрессией, расписанием и авторазгрузкой — добавляй за секунду или собери свой через ИИ.
          </p>
        </div>
      </header>

      <div className="gallery-featured-grid">
        {featured.map((item) => renderCard(item, true))}
      </div>

      <div className="starter-grid gallery-standard-grid">
        {standard.map((item) => renderCard(item, false))}

        {onOpenAiBuilder ? (
          <m.button
            type="button"
            className="starter-card gallery-card is-ai-builder"
            disabled={busy}
            whileTap={reduceMotion ? undefined : { scale: 0.985 }}
            onClick={() =>
              onOpenAiBuilder(
                "Собери для меня персональную программу тренировок: спроси или учти мой уровень, цель (гипертрофия/сила) и дни недели, и оформи её карточкой с кнопкой сохранения в Программы.",
              )
            }
          >
            <div className="gallery-card-head">
              <span className="gallery-card-tag is-ai">
                <Sparkles size={12} aria-hidden="true" />
                OpenUI ИИ-коуч
              </span>
              <span className="gallery-card-chips">
                <span>1 клик в Программы</span>
              </span>
            </div>
            <div className="gallery-card-body">
              <b>Собрать персональный сплит с ИИ</b>
              <small>Под твоё оборудование, слабые мышцы и свободные дни недели</small>
            </div>
            <div className="gallery-card-foot">
              <span className="gallery-card-highlights">
                <span className="gallery-card-pill">Учитывает журнал</span>
                <span className="gallery-card-pill">Живая карточка</span>
              </span>
              <span className="gallery-card-cta" aria-hidden="true">
                <ChevronRight size={18} />
              </span>
            </div>
          </m.button>
        ) : null}
      </div>
    </section>
  );
}
