import assert from "node:assert/strict";
import test from "node:test";
import {
  _resetColorSchemeForTests,
  applyColorScheme,
  getColorSchemePreference,
  getResolvedColorScheme,
  subscribeColorScheme,
  toggleColorScheme,
} from "../src/lib/colorScheme.ts";

interface MockThemeMeta {
  name: string;
  content: string;
  media: string;
  getAttribute: (attr: string) => string | null;
}

function installDom(initialSystemDark: boolean, throwStorage = false) {
  _resetColorSchemeForTests();
  let systemDark = initialSystemDark;
  const store = new Map<string, string>();
  const winListeners = new Map<string, Set<(ev: unknown) => void>>();
  const mqlListeners = new Set<() => void>();

  const metaColorScheme = { name: "color-scheme", content: "light dark" };
  const makeThemeMeta = (content: string, media: string): MockThemeMeta => ({
    name: "theme-color",
    content,
    media,
    getAttribute: (attr: string) => (attr === "media" ? media : attr === "content" ? content : null),
  });
  const themeMetaLight = makeThemeMeta("#f6f2ea", "(prefers-color-scheme: light)");
  const themeMetaDark = makeThemeMeta("#0f0f0d", "(prefers-color-scheme: dark)");
  const themeMetas = [themeMetaLight, themeMetaDark];

  const docEl = {
    style: { colorScheme: "" },
    dataset: {} as Record<string, string>,
  };

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevStorage = globalThis.localStorage;

  const fakeStorage = {
    getItem: (k: string) => {
      if (throwStorage) throw new Error("storage blocked");
      return store.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (throwStorage) throw new Error("storage blocked");
      store.set(k, v);
    },
    removeItem: (k: string) => {
      if (throwStorage) throw new Error("storage blocked");
      store.delete(k);
    },
  };

  const fakeWindow = {
    matchMedia: (q: string) => ({
      get matches() {
        return q.includes("dark") ? systemDark : !systemDark;
      },
      addEventListener: (_type: string, fn: () => void) => {
        mqlListeners.add(fn);
      },
      removeEventListener: (_type: string, fn: () => void) => {
        mqlListeners.delete(fn);
      },
    }),
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: unknown) => void) => {
      winListeners.get(type)?.delete(fn);
    },
  };

  const fakeDocument = {
    documentElement: docEl,
    head: { appendChild: () => {} },
    querySelector: (sel: string) => {
      if (sel.includes('meta[name="color-scheme"]')) return metaColorScheme;
      return null;
    },
    querySelectorAll: (sel: string) => {
      if (sel.includes('meta[name="theme-color"]')) return themeMetas;
      return [];
    },
  };

  Object.defineProperty(globalThis, "window", { value: fakeWindow, configurable: true });
  Object.defineProperty(globalThis, "document", { value: fakeDocument, configurable: true });
  Object.defineProperty(globalThis, "localStorage", { value: fakeStorage, configurable: true });

  return {
    store,
    metaColorScheme,
    themeMetaLight,
    themeMetaDark,
    docEl,
    setSystemDark(next: boolean) {
      systemDark = next;
      for (const fn of mqlListeners) fn();
    },
    fireStorage(key: string | null) {
      for (const fn of winListeners.get("storage") ?? []) fn({ key });
    },
    restore() {
      _resetColorSchemeForTests();
      Object.defineProperty(globalThis, "window", { value: prevWindow, configurable: true });
      Object.defineProperty(globalThis, "document", { value: prevDocument, configurable: true });
      Object.defineProperty(globalThis, "localStorage", { value: prevStorage, configurable: true });
    },
  };
}

test("colorScheme syncs meta, theme-color, root style, storage, OS media & cross-tab events", () => {
  const dom = installDom(true);
  try {
    assert.equal(getColorSchemePreference(), "system");
    assert.equal(getResolvedColorScheme(), "dark");

    let notified = 0;
    const unsub = subscribeColorScheme(() => {
      notified += 1;
    });

    // Quick toggle from system-dark -> explicit light updates both media-qualified theme-color tags
    const first = toggleColorScheme();
    assert.equal(first, "light");
    assert.equal(getColorSchemePreference(), "light");
    assert.equal(getResolvedColorScheme(), "light");
    assert.equal(dom.metaColorScheme.content, "light");
    assert.equal(dom.docEl.style.colorScheme, "light");
    assert.equal(dom.docEl.dataset.colorScheme, "light");
    assert.equal(dom.themeMetaLight.content, "#f6f2ea");
    assert.equal(dom.themeMetaDark.content, "#f6f2ea");
    assert.equal(dom.store.get("tyaga_color_scheme"), "light");
    assert.equal(notified, 1);

    // Quick toggle back -> matches OS dark -> clears override & restores dual theme-color tags
    const second = toggleColorScheme();
    assert.equal(second, "system");
    assert.equal(getColorSchemePreference(), "system");
    assert.equal(getResolvedColorScheme(), "dark");
    assert.equal(dom.metaColorScheme.content, "light dark");
    assert.equal(dom.docEl.style.colorScheme, "light dark");
    assert.equal(dom.docEl.dataset.colorScheme, "dark");
    assert.equal(dom.themeMetaLight.content, "#f6f2ea");
    assert.equal(dom.themeMetaDark.content, "#0f0f0d");
    assert.equal(dom.store.has("tyaga_color_scheme"), false);
    assert.equal(notified, 2);

    // OS matchMedia change updates resolved scheme & dataset while in system mode
    dom.setSystemDark(false);
    assert.equal(getResolvedColorScheme(), "light");
    assert.equal(dom.docEl.dataset.colorScheme, "light");
    assert.equal(notified, 3);

    // Cross-tab storage event updates in-memory preference & DOM
    dom.store.set("tyaga_color_scheme", "dark");
    dom.fireStorage("tyaga_color_scheme");
    assert.equal(getColorSchemePreference(), "dark");
    assert.equal(getResolvedColorScheme(), "dark");
    assert.equal(dom.metaColorScheme.content, "dark");
    assert.equal(dom.themeMetaLight.content, "#0f0f0d");
    assert.equal(notified, 4);

    // Non-persisted applyColorScheme updates in-memory state without touching storage
    applyColorScheme("light", false);
    assert.equal(getColorSchemePreference(), "light");
    assert.equal(dom.store.get("tyaga_color_scheme"), "dark");
    assert.equal(notified, 5);

    unsub();
  } finally {
    dom.restore();
  }
});

test("colorScheme toggle remains functional when localStorage throws", () => {
  const dom = installDom(true, true);
  try {
    assert.equal(getColorSchemePreference(), "system");
    assert.equal(getResolvedColorScheme(), "dark");

    assert.equal(toggleColorScheme(), "light");
    assert.equal(getColorSchemePreference(), "light");
    assert.equal(getResolvedColorScheme(), "light");
    assert.equal(dom.docEl.dataset.colorScheme, "light");

    // Second toggle flips cleanly back to dark/system instead of getting stuck
    assert.equal(toggleColorScheme(), "system");
    assert.equal(getColorSchemePreference(), "system");
    assert.equal(getResolvedColorScheme(), "dark");
    assert.equal(dom.docEl.dataset.colorScheme, "dark");
  } finally {
    dom.restore();
  }
});
