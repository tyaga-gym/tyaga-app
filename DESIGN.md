# Tyaga Design System — Editorial Biometrics & Precision Strength

> Inspired by **Oura** (warm archival paper canvas, editorial serif warmth, earth-neutral calm), **Claude** (warm stone neutrals, ring-based containment), **Vercel** (shadow-as-border architecture, disciplined weight ladder), **Linear** (precision dark luminance stepping, whisper-thin hairlines), **Notion** (document-calm hairline tables), **Cal.com** (polarity-flipped focus surfaces), and **Tesla** (radical subtraction) from [`VoltAgent/awesome-design-md`](https://github.com/VoltAgent/awesome-design-md).

## 1. Visual Theme & Atmosphere

**Тяга** is a precision strength & biomechanics training journal — calm, legible under bright gym lighting and late-night review alike, and completely free of loud "dark-orange gym-bro" chrome.

The interface lives natively in **two calibrated polarity worlds** driven by CSS `light-dark()` and `<meta name="color-scheme">`:

- **Warm Studio Paper (Light):** A warm archival paper canvas (`#f6f2ea`) with crisp elevated ivory-white cards (`#ffffff`) separated by whisper-soft warm hairlines and Vercel-style `0 0 0 1px` shadow rings. Every neutral carries a subtle warm stone undertone — never sterile blue-gray or glaring `#ffffff` backgrounds.
- **Warm Obsidian (Dark):** A warm near-black canvas (`#0f0f0d`) with stepped charcoal-stone surfaces (`#151513` → `#1b1a17` → `#24231f` → `#2f2e29`), warm parchment ink (`#f3efe6`), and semi-transparent warm-white hairlines (`rgba(243, 239, 230, 0.08)`).

**Core Design Pillars:**
1. **Serif for editorial voice, sans for data & UI:** `Lora Variable` (400–600, sentence-case, tight `-0.025em` tracking) gives page titles, workout names, and auth headlines editorial poise; `Golos Text` handles all UI, navigation, and big tabular telemetry figures (`tabular-nums`); `JetBrains Mono Variable` is reserved strictly for technical metadata, timers, set numbers, and letterspaced uppercase eyebrows (`letter-spacing: 0.08em`).
2. **Accent scarcity & WCAG discipline:** Neutrals carry 85–90% of the viewport. Every accent theme (`ember`, `cyan`, `emerald`, `gold`, `violet`, `lime`) provides mode-aware light/dark values guaranteeing ≥ 4.5:1 text contrast on both light paper and dark obsidian surfaces.
3. **De-boxed hierarchy:** Prefer whitespace and subtle hairline dividers inside cards over nested bordered boxes.
4. **Tactile capsule geometry:** Primary CTAs and filter tabs use confident pill/capsule geometry (`999px`) paired with generously rounded cards (`20px`) and crisp fields (`12px`).

---

## 2. Color Palette & Roles

All colors resolve automatically via CSS `light-dark(lightVal, darkVal)` tied to `color-scheme`:

| Token | Light ("Warm Paper") | Dark ("Warm Obsidian") | Role |
|---|---|---|---|
| `--bg` | `#f6f2ea` | `#0f0f0d` | Primary page canvas |
| `--bg-elevated` | `#ede8dd` | `#151513` | Sidebar rail, recessed controls, switches |
| `--surface` | `#ffffff` | `#1b1a17` | Primary cards, dialogs, modals |
| `--surface-2` | `#f4f0e7` | `#24231f` | Secondary buttons, nested wells, hover surfaces |
| `--surface-3` | `#e7e1d5` | `#2f2e29` | Pressed states, progress tracks, avatars |
| `--text` | `#191815` | `#f3efe6` | Primary headlines, body, key numbers |
| `--text-soft` | `#4a463f` | `#c5bfb2` | Secondary copy, subtitles, descriptions |
| `--muted` | `#5c574f` | `#9c968a` | Metadata, helper text, inactive nav (≥ 4.8:1 AA across surfaces) |
| `--faint` | `#6c675e` | `#8d877c` | Quiet icons, decorative markers (≥ 4.5:1 on canvas & cards) |
| `--line-soft` | `rgba(25, 24, 21, 0.065)` | `rgba(243, 239, 230, 0.06)` | Subtle row dividers |
| `--line` | `rgba(25, 24, 21, 0.105)` | `rgba(243, 239, 230, 0.10)` | Standard card & input borders |
| `--line-strong` | `rgba(25, 24, 21, 0.18)` | `rgba(243, 239, 230, 0.18)` | Emphasized boundaries, hover edges |
| `--success` | `#136d47` | `#34d399` | Completion, growth zone, active friend dot |
| `--warn` / `--over` | `#935205` | `#f2b23b` | Caution, fatigue/deload notice |
| `--danger` | `#b82834` | `#f4626f` | Destructive actions (`--on-danger`: `#ffffff` / `#1c0507`), overload warning |
| `--stabilize` | `#0f6f9e` | `#56c2f0` | Stabilization / informational metric |

### Mode-Calibrated Brand Accents (`data-theme-accent`)

| Theme ID | Name | Light Fill / Text | Dark Fill / Text | On-Accent |
|---|---|---|---|---|
| `ember` (default) | Коралл | `#b93d1b` | `#ea6a47` | `#ffffff` / `#180c08` |
| `cyan` | Бирюзовый | `#0b748f` | `#38d9f5` | `#ffffff` / `#051318` |
| `emerald` | Изумрудный | `#0c7a56` | `#34d399` | `#ffffff` / `#05140e` |
| `gold` | Янтарный | `#9c5c05` | `#f5b83d` | `#ffffff` / `#1a1103` |
| `violet` | Фиолетовый | `#6d3bd9` | `#a78bfa` | `#ffffff` / `#120b24` |
| `lime` | Лайм | `#446a0a` | `#b9ed4c` | `#ffffff` / `#0d1504` |

---

## 3. Typography Rules

- **Display (`--font-display`)**: `"Lora Variable", "Golos Text", Georgia, serif` — Page H1, Hero title (`#plan-title`), Auth H1, Empty State titles. Weight `500`–`600`, sentence case (NEVER all-caps shouting), `line-height: 1.06–1.12`, `letter-spacing: -0.025em`.
- **UI & Telemetry (`--font-body`)**: `"Golos Text", system-ui, -apple-system, sans-serif` — Navigation, card section titles (weight `600`, sentence case), body text (`400`, `line-height: 1.55`), and large KPI numerals (`600`–`700`, `font-variant-numeric: tabular-nums`, `-0.025em` tracking).
- **Technical Mono (`--font-mono`)**: `"JetBrains Mono Variable", ui-monospace, monospace` — Set indices (`01`), rest timers, uppercase eyebrows (`11px`, `letter-spacing: 0.08em`), dates, and compact load specs.

---

## 4. Component Stylings & Elevation

- **Cards (`.panel`, `.plan-preview`, `.routine-card`, `.exercise-card`, `.history-month`)**: `--surface` fill, `20px` radius (`--r-panel`), Vercel ring elevation (`--shadow-card`), zero nested box-on-box clutter.
- **Buttons**:
  - `.button.primary`: `--accent` fill, `--on-accent` text, full pill (`999px`) on hero/auth/CTAs or `12px` in tight toolbars, `min-height: 48px`, `font-weight: 600`.
  - `.button.secondary`: `--surface-2` fill, `1px solid var(--line)`, `--text` ink, calm hover lift to `--surface-3`.
- **Inputs**: `--bg-elevated` / `--surface` fill, `1px solid var(--line-strong)`, `12px` radius, `min-height: 44px`, crisp 3px focus halo.
- **Dialogs (`<dialog>`)**: Native top-layer modal with `overscroll-behavior: contain` on both `dialog:modal` and `dialog::backdrop`, `24px` desktop radius, bottom sheet on mobile (`≤ 760px`), warm backdrop scrim.
- **Navigation**:
  - Desktop (`≥ 961px`): `236px` warm stone sidebar (`--bg-elevated`) with crisp wordmark, smooth spring `.journal-tab-marker`, and bottom utility + profile footer.
  - Mobile (`≤ 960px`): Translucent frosted top bar and bottom tab bar (`min-height: 48px` targets, zero label clipping at `320px`).

---

## 5. Active Workout Studio ("Tyaga Session Atelier")

The active workout screen applies **radical subtraction** (Tesla × Notion × Linear × Cal.com) so nothing competes with the weight, reps, and rest countdown:

- **Editorial Title & Ghost Utility Rail:** `Lora Variable` session title inline-editable at rest with zero input chrome; borderless ghost utility controls (`44×44px`) that illuminate softly only on interaction.
- **Sticky Architectural Telemetry Ribbon:** A single frosted ribbon (`~60px` pinned) housing flat, hairline-separated metrics (live clock, sets completed, tonnage), a full-pill primary `Завершить` CTA, and a flush `2.5px` bottom progress hairline. Mode toggle (`Режим «В зале»`) floats de-boxed directly on the warm studio canvas.
- **De-boxed Hairline Exercise Sheets:** Bare tabular mono index (`01`, `02`), crisp title + compact `done/total` fraction, single calm muscle/scheme metadata line (zero pill soup), whisper single-row ghost actions (horizontally scrollable on narrow phones — never wrapping into two rows), and a borderless hairline set ledger directly on `--surface` with recessed soft-stone numeric wells (`≤ 56px` row height) and a quiet hairline `+ Подход` footer.
- **Polarity-Inverted Instrument Dock:** The floating **Rest Timer** and **Undo Capsule** invert to Warm Obsidian (`#1a1916` in Light / `#24231f` elevated in Dark) with ivory tabular numerals (`#f6f2ea`), translucent glass controls, and a flush `2.5px` top countdown hairline for unmistakable figure-ground separation over cards.
- **Sculptural Focus / Gym Mode:** Monumental `Lora Variable` exercise stage, hairline-bounded set pills, oversized tabular inputs, one-handed thumb console, and de-boxed next-set preview.

---

## 6. OpenUI Generative Coach & Flagship Materiality

**Тяга** integrates [`thesysdev/openui`](https://github.com/thesysdev/openui) (`@openuidev/react-ui`, `@openuidev/react-lang`, `@openuidev/lang-core`) as a lazy-loaded, Tyaga-themed **ИИ-коуч** studio backed by OpenUI Gateway (`/api/ai-coach/chat`):

- **Cascade Isolation:** `layers.css` preserves the canonical `@layer tokens, base, layout, components, screens, utilities;` followed by `@layer openui, product;`, and `@openuidev/react-ui/layered/styles/index.css` is imported once inside `src/styles/ai-coach.css` so OpenUI component styles never leak into existing screens and `@layer product` overrides always win cleanly.
- **Native Token Bridge (`src/features/ai-coach/openuiTheme.ts`):** `ThemeProvider` maps every OpenUI surface, text, border, chart palette, radius, and typography token directly to Tyaga's CSS custom properties and live `light`/`dark` scheme.
- **Bespoke Strength Components (`src/features/ai-coach/openuiLibrary.tsx`):** Extends `openuiChatLibrary` with `LiftPrescriptionCard`, `ReadinessGaugeGrid`, and `StrengthMilestoneCard`, plus custom actions `StartSuggestedWorkout` and `OpenProgressSection`.
- **Flagship Tactile Craft (`src/styles/screens/atelier-flagship.css`):** Dual-ring card elevation (`--shadow-card` / `--shadow-card-hover`), progressive `corner-shape: squircle`, frosted navigation chrome, polarity-inverted Warm Obsidian Strength Total showcase on Today, and bento KPI tiles in Progress.

---

## 7. Performance & Craft Guardrails

- **Zero fixed GPU noise overlays** and zero `background-attachment: fixed` repaints.
- **Self-hosted variable fonts only** (`@fontsource-variable/lora`, `Golos Text`, `@fontsource-variable/jetbrains-mono`) to respect strict `font-src 'self'` CSP.
- **Zero infinite animations** on idle screens; full `prefers-reduced-motion` and `forced-colors: active` support.
- **`content-visibility: auto`** on monthly history groups and **`contain: layout style`** on exercise catalog cards.
- **Minimum 44×44px** interactive touch targets everywhere.
