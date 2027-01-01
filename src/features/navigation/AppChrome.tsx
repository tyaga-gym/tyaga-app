import { useEffect, useRef, useSyncExternalStore } from "react";
import { AnimatePresence, LayoutGroup, m } from "motion/react";
import {
  Check,
  ChevronRight,
  Pill,
  LayoutGrid,
  RotateCcw,
  Moon,
  Sparkles,
  Sun,
  TriangleAlert,
  X,
} from "lucide-react";
import { browserTabs, deviceJournal, deviceSections, deviceTabs } from "./journalNavigation";
import {
  getResolvedColorScheme,
  subscribeColorScheme,
  toggleColorScheme,
} from "../../lib/colorScheme";
import type { AccountProfile } from "@tyaga-app/core/lib/account";
import type { Draft } from "@tyaga-app/core/lib/draft";
import { BackdatedWorkout } from "@tyaga-app/core/domain/BackdatedWorkout";
import { useWorkoutClock } from "../../hooks/useWorkoutClock";

export type ProductView =
  | "overview"
  | "workout"
  | "history"
  | "nutrition"
  | "library"
  | "progress"
  | "programs"
  | "friends"
  | "profile"
  | "supplements"
  | "ai_coach";

function Wordmark() {
  return <>
    <svg className="tyaga-symbol" aria-hidden="true" viewBox="0 0 40 36" fill="currentColor">
      <path d="M0 13h5v10H0zm7-7h6v24H7zm8-5h7v34h-7zm9 5h6v24h-6zm8 7h8v10h-8z" transform="translate(5) skewX(-15)" />
    </svg>
    <span className="brand-type">Тяга</span>
  </>;
}

function ResumePillClock({ draft, timeZone }: { draft: Draft; timeZone?: string }) {
  const manual = BackdatedWorkout.manualDuration(draft, timeZone);
  const { formatted } = useWorkoutClock(draft, manual);
  return <b>{formatted}</b>;
}

function ThemeToggleButton({ className = "" }: { className?: string }) {
  const resolved = useSyncExternalStore(
    subscribeColorScheme,
    getResolvedColorScheme,
    () => "light" as const,
  );
  const isDark = resolved === "dark";
  return (
    <button
      type="button"
      className={`theme-mode-toggle ${className}`.trim()}
      aria-label={isDark ? "Включить светлую тему" : "Включить тёмную тему"}
      title={isDark ? "Светлая тема" : "Тёмная тема"}
      onClick={() => {
        toggleColorScheme();
      }}
    >
      {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
    </button>
  );
}

export function AppSidebar({
  view,
  reduceMotion,
  onNavigate,
  onOpenTools,
  onStartWorkout,
  hasDraft,
  workoutDisabled,
}: {
  view: ProductView;
  reduceMotion: boolean | null;
  onNavigate: (v: ProductView) => void;
  onOpenTools: () => void;
  onStartWorkout: () => void;
  hasDraft?: boolean;
  workoutDisabled?: boolean;
}) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = nav.current;
    const shell = bar?.closest<HTMLElement>(".app-shell");
    if (!deviceJournal || !bar || !shell || typeof ResizeObserver === "undefined") return;
    // При крупном шрифте подписи переносятся. Нижний отступ нужен и странице, и таймеру.
    const observer = new ResizeObserver(() => {
      shell.style.setProperty("--device-nav-height", `${bar.offsetHeight}px`);
    });
    observer.observe(bar);
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--device-nav-height");
    };
  }, []);
  const tabs = deviceJournal ? deviceTabs : browserTabs;
  const active = deviceJournal && deviceSections.some((item) => item.id === view) ? "more" : view;
  return (
    <m.aside className={deviceJournal ? "sidebar device-sidebar" : "sidebar"} layoutRoot layoutScroll>
      <div className="sidebar-brand-row">
        <a
          className="brand"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            onNavigate("overview");
          }}
        >
          <Wordmark />
        </a>
        <ThemeToggleButton className="sidebar-theme-toggle" />
      </div>
      <LayoutGroup id="journal-nav">
        <m.nav ref={nav} aria-label="Основная навигация" layoutScroll>
          {tabs.map((item) => (
            <button
              type="button"
              className={`nav-item${active === item.id ? " active" : ""}${item.id === "workout" ? " device-start" : ""}`}
              key={item.id}
              disabled={item.id === "workout" && workoutDisabled}
              onClick={() => {
                if (item.id === "workout") onStartWorkout();
                else if (item.id === "more") onOpenTools();
                else onNavigate(item.id);
              }}
              aria-current={active === item.id ? "page" : undefined}
              aria-description={item.id === "workout" && hasDraft ? "Продолжить начатую тренировку" : undefined}
              aria-haspopup={item.id === "more" ? "dialog" : undefined}
            >
              {active === item.id && (
                <m.span
                  className="journal-tab-marker"
                  aria-hidden="true"
                  layoutId={reduceMotion ? undefined : "active-tab"}
                  initial={false}
                  transition={{
                    layout: { type: "spring", stiffness: 460, damping: 40, mass: 0.78 },
                  }}
                />
              )}
              {item.id === "workout" && hasDraft
                ? <RotateCcw size={20} aria-hidden="true" />
                : <item.icon size={20} aria-hidden="true" />}
              <span>{item.label}</span>
            </button>
          ))}
        </m.nav>
      </LayoutGroup>
      {!deviceJournal && (
        <div className="sidebar-bottom">
          <button
            type="button"
            className={`nav-item nav-item-ai ${view === "ai_coach" ? "active" : ""}`}
            aria-current={view === "ai_coach" ? "page" : undefined}
            onClick={() => onNavigate("ai_coach")}
          >
            <Sparkles size={20} aria-hidden="true" />
            <span>ИИ-коуч</span>
          </button>
          <button
            type="button"
            className={`nav-item ${view === "supplements" ? "active" : ""}`}
            aria-current={view === "supplements" ? "page" : undefined}
            onClick={() => onNavigate("supplements")}
          >
            <Pill size={20} aria-hidden="true" />
            <span>Добавки</span>
          </button>
          <button type="button" className="nav-item" onClick={onOpenTools}>
            <LayoutGrid size={20} aria-hidden="true" />
            <span>Ещё</span>
          </button>
        </div>
      )}
    </m.aside>
  );
}

export function AppTopbar({
  account,
  view,
  onNavigate,
  onOpenTools,
}: {
  account: AccountProfile;
  view?: ProductView;
  onNavigate: (v: ProductView) => void;
  onOpenTools: () => void;
}) {
  const avatar = account.displayName.slice(0, 1).toUpperCase();
  return (
    <header className="journal-topbar">
      <div className="journal-topbar-inner">
        <a
          className="brand mobile-brand"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            onNavigate("overview");
          }}
        >
          <Wordmark />
        </a>
        <div className="journal-topbar-actions">
          <button
            type="button"
            className={`topbar-ai-pill ${view === "ai_coach" ? "active" : ""}`}
            aria-label="ИИ-коуч"
            aria-current={view === "ai_coach" ? "page" : undefined}
            onClick={() => onNavigate("ai_coach")}
          >
            <Sparkles size={16} aria-hidden="true" />
            <span>ИИ</span>
          </button>
          <ThemeToggleButton className="topbar-theme-toggle" />
          {!deviceJournal && (
            <button
              type="button"
              className="button secondary journal-more"
              aria-haspopup="dialog"
              onClick={onOpenTools}
            >
              <LayoutGrid size={18} aria-hidden="true" /> Ещё
            </button>
          )}
          <button
            type="button"
            className="profile-button journal-profile"
            aria-label="Мой профиль"
            aria-current={view === "profile" ? "page" : undefined}
            onClick={() => onNavigate("profile")}
          >
            <span className="profile-avatar" aria-hidden="true">
              {avatar}
            </span>
            <span className="journal-profile-name" aria-hidden="true">
              {account.displayName}
            </span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}

export function AppOverlays({
  draft,
  view,
  timeZone,
  notice,
  onResume,
  onDismissToast,
}: {
  draft: Draft | null;
  view: ProductView;
  timeZone?: string;
  notice: { text: string; tone: "ok" | "warn" };
  onResume: () => void;
  onDismissToast: () => void;
}) {
  return (
    <>
      <AnimatePresence>
        {draft && view !== "workout" && view !== "overview" ? (
          <m.button
            key="resume"
            className="resume-pill"
            style={{ x: "-50%" }}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24, transition: { duration: 0.18 } }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            onClick={onResume}
          >
            <span className="resume-dot" aria-hidden="true" />
            Вернуться к тренировке
            <ResumePillClock draft={draft} timeZone={timeZone} />
          </m.button>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {notice.text ? (
          <m.div
            key="toast"
            className={`toast ${notice.tone === "warn" ? "toast-warn" : ""}`}
            role="status"
            style={{ x: "-50%" }}
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.16 } }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
          >
            {notice.tone === "warn" ? <TriangleAlert size={17} /> : <Check size={17} />}
            <span>{notice.text}</span>
            <button
              className="icon-button"
              aria-label="Скрыть уведомление"
              onClick={onDismissToast}
            >
              <X size={16} />
            </button>
          </m.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
