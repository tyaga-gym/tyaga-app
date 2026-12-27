export type ColorSchemePreference = "system" | "light" | "dark";
export type ResolvedColorScheme = "light" | "dark";

const STORAGE_KEY = "tyaga_color_scheme";
const THEME_COLORS: Record<ResolvedColorScheme, string> = {
  light: "#f6f2ea",
  dark: "#0f0f0d",
};

const listeners = new Set<() => void>();
let inMemoryPref: ColorSchemePreference | null = null;
let globalListenersAttached = false;

function readStoredPreference(): ColorSchemePreference {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    }
  } catch {
    // Storage may be unavailable in restricted contexts.
  }
  return "system";
}

function systemColorScheme(): ResolvedColorScheme {
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getColorSchemePreference(): ColorSchemePreference {
  if (inMemoryPref !== null) return inMemoryPref;
  return readStoredPreference();
}

export function getResolvedColorScheme(
  pref: ColorSchemePreference = getColorSchemePreference(),
): ResolvedColorScheme {
  return pref === "system" ? systemColorScheme() : pref;
}

function syncMeta(pref: ColorSchemePreference): void {
  if (typeof document === "undefined") return;
  const metaContent = pref === "system" ? "light dark" : pref;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta && document.head) {
    meta = document.createElement("meta");
    meta.name = "color-scheme";
    document.head.appendChild(meta);
  }
  if (meta) {
    meta.content = metaContent;
  }

  const resolved = getResolvedColorScheme(pref);
  document.documentElement.style.colorScheme = metaContent;
  document.documentElement.dataset.colorScheme = resolved;

  const themeMetas =
    typeof document.querySelectorAll === "function"
      ? document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      : [];
  for (const themeMeta of themeMetas) {
    const media = themeMeta.getAttribute?.("media") ?? themeMeta.media ?? "";
    if (pref === "system" && media.includes("light")) {
      themeMeta.content = THEME_COLORS.light;
    } else if (pref === "system" && media.includes("dark")) {
      themeMeta.content = THEME_COLORS.dark;
    } else {
      themeMeta.content = THEME_COLORS[resolved];
    }
  }
}

function ensureGlobalListeners(): void {
  if (globalListenersAttached || typeof window === "undefined") return;
  globalListenersAttached = true;

  window.addEventListener("storage", (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      inMemoryPref = readStoredPreference();
      syncMeta(inMemoryPref);
      notifyListeners();
    }
  });

  const mql =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
  mql?.addEventListener?.("change", () => {
    syncMeta(getColorSchemePreference());
    notifyListeners();
  });
}

export function applyColorScheme(pref: ColorSchemePreference, persist = true): void {
  inMemoryPref = pref;
  try {
    if (persist && typeof localStorage !== "undefined") {
      if (pref === "system") localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, pref);
    }
  } catch {
    // Keep visual & in-memory state working even if persistence fails.
  }
  syncMeta(pref);
  notifyListeners();
}

/**
 * Two-state quick toggle: switches to the opposite of the currently rendered scheme.
 * When the target matches the OS preference, removes the stored override so the app
 * resumes tracking the system automatically.
 */
export function toggleColorScheme(): ColorSchemePreference {
  const rendered = getResolvedColorScheme();
  const target: ResolvedColorScheme = rendered === "dark" ? "light" : "dark";
  const next: ColorSchemePreference = target === systemColorScheme() ? "system" : target;
  applyColorScheme(next, true);
  return next;
}

export function subscribeColorScheme(listener: () => void): () => void {
  ensureGlobalListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test-only helper to reset cached module state between isolated DOM tests. */
export function _resetColorSchemeForTests(): void {
  inMemoryPref = null;
  globalListenersAttached = false;
  listeners.clear();
}

if (typeof window !== "undefined") {
  inMemoryPref = readStoredPreference();
  syncMeta(inMemoryPref);
  ensureGlobalListeners();
}
