# Vizio Dark Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Light / Dark / Match system theme (default Match system), remembered on the device. The on-screen diagram goes dark; exports and the summary stay light.

**Architecture:**
- **App chrome:** CSS tokens with a dark block, selected by `prefers-color-scheme` or by `data-theme`.
- **Diagram:** a TS palette (`LIGHT`/`DARK`), because the diagram's colours are SVG attributes. Exports always pass `LIGHT`.
- **State:** `ThemeProvider` holds the choice. An inline head script applies a stored forced choice before first paint.

**Tech Stack:** React 19, TypeScript, plain CSS, vitest, Playwright `colorScheme`.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-dark-mode-design.md`.

**Research:** `/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/recon-dark.md` lists every token, every hard-coded colour with file:line, and the export path.

## Global Constraints

- **Light stays as it is:** every light-theme colour value is unchanged. Exports render byte-identical SVG whatever the theme.
- **Wire meaning:** the type → hue + dash mapping is kept in both themes.
- **Contrast:** dark text is at least 4.5:1 on its surface. Dark wires, borders, pins and kind colours are at least 3:1 on the dark canvas and panel.
- **Storage:** the theme is stored under `vizio-maker-v1:theme` with the values `"light" | "dark" | "system"`. Reads and writes are wrapped in try/catch.
- **Missing `matchMedia`:** with no `matchMedia`, the theme resolves to light.
- **Top bar:** it stays one row from 760 px. The existing e2e checks at 800/940 px must keep passing, and new checks are added at 760, 960 and 1119 px.
- **Dependencies:** no new runtime dependency.
- **Text:** every string goes through `src/i18n/ui.ts` in English and Chinese: 主题 · 浅色 · 深色 · 跟随系统.
- **Commits:**
  - The message format is `area: what changed`.
  - There's no Co-Authored-By line and no mention of AI.
  - Stage only your own files and commit with `git commit -- <paths>`.
- **Each task ends** with `npm test && npm run build` passing. Task 3 also runs `python3 ops/test-release.py && npx playwright test`.

## Review Focus

1. **A stored "dark" with the OS in light:** the first paint is already dark, with no light flash. *(Task 1, e2e in Task 3.)*
2. **Storage that throws, or a stored value that isn't one of the three:** the theme falls back to Match system, and choosing still works for the visit. *(Task 1.)*
3. **Exporting SVG or PNG while dark:** the file is identical to a light-mode export. *(Task 2.)*
4. **The diagram's ground wire, selection ring and warning badge on the dark canvas:** each is visible at ≥ 3:1. *(Task 2.)*
5. **Choosing a theme on desktop at 760 px in Chinese:** the top bar stays one row, and the menu closes with Escape. *(Task 3.)*

---

### Task 1: Theme state, tokens and first paint

**Files:**
- Create: `src/ui/theme.ts`, `src/ui/ThemeProvider.tsx` (exports `ThemeProvider` and `useTheme`), `src/ui/theme.test.ts(x)`
- Modify: `src/main.tsx` (wrap in `ThemeProvider`), `src/styles.css` (new tokens, the dark blocks, `color-scheme`), `index.html` (inline head script, `color-scheme` meta, two `theme-color` metas), `src/export/summary.ts` (`color-scheme: light`, meta), `ops/README.md` (the CSP hash note)

**Interfaces:**
- Produces:
  ```ts
  // theme.ts
  export type ThemeChoice = "light" | "dark" | "system";
  export type Theme = "light" | "dark";
  export const THEME_KEY = "vizio-maker-v1:theme";
  export function initialThemeChoice(): ThemeChoice;
  export function storeThemeChoice(c: ThemeChoice): void;
  export function resolveTheme(c: ThemeChoice, prefersDark: boolean): Theme;
  // ThemeProvider.tsx
  export function useTheme(): { choice: ThemeChoice; theme: Theme; setChoice(c: ThemeChoice): void };
  ```
  - **`data-theme` on `<html>`:** `"light"` or `"dark"` only when forced, and removed for `system`.
  - **`theme-color` metas:** they follow the resolved theme.

- [ ] **Step 1: Failing tests:**
  - **`initialThemeChoice`:**
    - With nothing stored, it returns `"system"`.
    - A stored `"dark"` gives `"dark"`.
    - A stored `"blue"` gives `"system"`.
    - When `localStorage.getItem` throws, it gives `"system"`.
  - **`storeThemeChoice`:** it swallows a throwing `setItem`.
  - **`resolveTheme`:** check every combination.
  - **The provider:**
    - `setChoice("dark")` sets `document.documentElement.dataset.theme === "dark"` and stores the value.
    - `setChoice("system")` removes the attribute.
    - In system mode, a mocked `matchMedia` change flips `theme`.
    - With no `matchMedia`, `theme` is `"light"`.
  - **Tokens:** a test reads `src/styles.css` as text and asserts:
    - the `:root` light values are unchanged (snapshot the light token block)
    - a `:root[data-theme="dark"]` block and a `@media (prefers-color-scheme: dark)` block exist and define the same token names
    - no hard-coded colour remains outside the token blocks
  - **Summary export:** `summary.ts` output contains `color-scheme` and `content="light"`.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec "What the maker sees" (the first-paint part) and "How it's built" items 1 and 5–6.
  - **The inline script:** it's a classic script before the stylesheet. It reads `THEME_KEY` in try/catch and sets `data-theme` only for `"light"`/`"dark"`. It must not call `matchMedia`.
  - **The dark values:** pick them to pass the contrast test in Task 2. You may add that test's token half here.
- [ ] **Step 4:** Run `npm test && npm run build && python3 ops/test-release.py`. All must pass. Commit with the message `ui: theme state, dark tokens and first-paint theme`.

### Task 2: Diagram palette

**Files:**
- Create: `src/ui/palette.ts`, `src/ui/palette.test.ts`
- Modify: `src/ui/PartBox.tsx`, `src/ui/WireView.tsx`, `src/ui/CableView.tsx`, `src/ui/partLook.tsx` (with `partLook.test.ts`), `src/ui/Diagram.tsx` (the `:910` stroke, and passing the palette), `src/ui/Library.tsx` (the tint vars), `src/export/diagramSvg.ts` (passes `LIGHT` explicitly)

**Interfaces:**
- Consumes: `useTheme()` from Task 1.
- Produces:
  ```ts
  export type Palette = {
    canvas: string; partFill: string; partBorder: string; boardHeader: string; onBoard: string;
    text: string; sub: string; pin: string; muted: string; reserved: string;
    accent: string; warning: string; halo: string; labelPill: string; labelText: string;
    wire: Record<"power" | "ground" | "signal", { color: string; dash?: string }>;
    kind: Record<KindKey, { color: string; tint: string }>;
  };
  export const LIGHT: Palette; // exactly today's constants
  export const DARK: Palette;
  ```
  - PartBox, WireView and CableView take `palette?: Palette` (default `LIGHT`).

- [ ] **Step 1: Failing tests:**
  - **`palette.test.ts`:**
    - `LIGHT` equals today's constants, value for value. List them from the recon.
    - `DARK` text and sub are ≥ 4.5:1 on partFill and canvas.
    - Every `DARK.wire` colour, plus pin, partBorder, accent and warning, is ≥ 3:1 on canvas and on partFill.
    - The `DARK.kind` colours are ≥ 3:1 on their tint and distinct from each other.
    - The dash patterns are equal between `LIGHT` and `DARK`.
  - **Exports:** with `data-theme="dark"` and a dark `useTheme` mocked, `diagramSvg(design)` equals the light output byte for byte.
  - **On screen:** with dark, the on-screen diagram's ground wire stroke equals `DARK.wire.ground.color`.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec "How it's built" items 2–4. Move every diagram colour constant into the palette; no hex stays in those components.
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass. Commit with the message `ui: dark diagram palette; exports stay light`.

### Task 3: Theme controls, e2e and docs

**Files:**
- Modify: `src/ui/MoreMenu.tsx` (the Theme group for phones), `src/ui/TopBar.tsx` (the theme button for desktop), `src/styles.css`, `src/i18n/ui.ts`
- Create: `src/ui/ThemeMenu.tsx` (the button and three-row menu, shared by the top bar; MoreMenu renders the rows inline)
- Modify: `e2e/smoke.spec.ts`, `e2e/phone.spec.ts`, `e2e/zh.spec.ts`
- Modify: `README.md`, `CHANGELOG.md`, `CLAUDE.md` (a sentence on theme and palette under `src/ui/`), `docs/rulings-2026-11-02.md` (a ruling numbered after the warnings round's last: the desktop placement, exports light, Ctrl+P out of scope)
- Test: `src/ui/themeMenu.test.tsx`

**Interfaces:**
- Consumes: `useTheme()` from Task 1.

- [ ] **Step 1: Failing tests:**
  - **The desktop button:**
    - Its `aria-label` is "Theme: Match system" / 「主题：跟随系统」.
    - It opens a `role="menu"` with three `menuitemradio` items, and exactly one has `aria-checked="true"`.
    - Choosing Dark sets the theme and closes the menu.
    - Escape closes it and returns focus.
  - **The phone More group:** the same three items appear inside More.
  - **Chinese labels:** 浅色 · 深色 · 跟随系统.
  - **`strayEnglish`** passes over both.
- [ ] **Step 2: Failing e2e tests:**
  - **`smoke.spec.ts`, `colorScheme: "dark"`, nothing stored:** the canvas background computes to the dark canvas value.
  - **Override:** choose Light, reload, and it's still light. Choosing Dark with the OS in light then reloading gives `data-theme="dark"` at first paint.
  - **Match system:** after `page.emulateMedia({ colorScheme: "light" })`, the page follows.
  - **Export:** the exported SVG downloaded in dark mode has `fill="#FFFFFF"` on its background.
  - **Top bar:** it stays one row at 760, 960 and 1119 px.
  - **`phone.spec.ts`:** Theme in More works.
  - **`zh.spec.ts`:** the labels, and one row at 760 px in Chinese.
- [ ] **Step 3: Implement.** Then write the docs listed above.
- [ ] **Step 4:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`. All must pass. Commit with the message `ui: theme menu on desktop and phone; docs`.
