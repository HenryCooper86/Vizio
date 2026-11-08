# Vizio: dark mode

Date: 2026-11-08. Base: main after the small-fixes and warnings rounds.

## Why

The owner asked for dark mode that follows the system setting. Makers often plan wiring in the evening, and an app stuck in light mode is out of place on a dark desktop or phone.

## Decisions the owner made (2026-11-08)

1. **A three-way choice:** Light, Dark, and Match system. Match system is the default. The choice is remembered on the device.
2. **The on-screen diagram goes dark too.**
3. **What stays light:**
   - exported SVG and PNG
   - the summary export
   - the summary's print, since those are for paper and for sharing
4. **Release:** merge to main locally once the final review passes. Push and deploy only when the owner says so (asked once, at the end of all three rounds).

## What the maker sees

- **Where the choice lives:**
  - **Phone (below 760 px):** the More menu gets a Theme group next to Language, with three rows: Light, Dark, Match system.
  - **Desktop:** More doesn't exist there; Language is a two-button group in the top bar. Theme gets one icon-only button beside the language group. The icon shows the current choice: sun, moon, or monitor. The button opens a small menu with the same three rows, and its `aria-label` is "Theme: Match system" (and the Chinese). The top bar's one-row e2e checks at 760–1119 px must still pass. If they don't, drop the brand text at the narrowest step, as the cleanup round allowed. *(Claude's call, after the builder check found there's no More menu on desktop.)*
  - The current choice shows a check and has `aria-checked`, as a `menuitemradio`.
  - Chinese: 主题 · 浅色 · 深色 · 跟随系统.
  - On a phone, the same group is in More.
- **Match system:** follows `prefers-color-scheme` live. Switching the OS while Vizio is open changes Vizio at once.
- **No flash of the wrong theme on load:**
  - The dark tokens are written under `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { … } }` and again under `:root[data-theme="dark"] { … }`. So Match system needs no script.
  - A small inline classic `<script>` in `index.html`'s `<head>` reads `vizio-maker-v1:theme` (inside try/catch) and sets `data-theme` only for an explicit Light or Dark. There is no CSP today. If one is added, this script needs its hash. Note that in `ops/README.md`.
- **Browser chrome:**
  - `color-scheme: light dark` on `:root`, and the matching single value under each forced theme, so scrollbars, form controls and `<dialog>` backdrops follow.
  - Two `theme-color` metas with `media` queries. The app updates them at runtime when the choice is forced.

## How it's built

1. **Tokens.**
   - `styles.css` `:root` keeps today's light values.
   - The dark block redefines all 17 colour tokens and the shadow.
   - New tokens replace the eight hard-coded colours outside `:root`: `--on-accent`, `--scrim`, `--shadow-ink`, `--danger-soft`, `--ok-line`. The light values stay exactly what they are today, so light mode looks the same, pixel for pixel.
2. **Diagram palette.**
   - **What's wrong today:** the diagram's colours are TS constants, not CSS:
     - PartBox `C`
     - WireView `WIRE_STYLE`, ACCENT and WARNING
     - CableView constants
     - `partLook` `KIND_LOOK`
     - `Diagram.tsx` in-progress wire stroke
   - **Fix:** a new `src/ui/palette.ts` exports `LIGHT` and `DARK` palettes with one shape. PartBox, WireView, CableView and the kind look take a `palette` prop that defaults to `LIGHT`.
   - **On screen:** the diagram passes the active palette from `useTheme()`.
   - **Exports:** `diagramSvg.ts` passes `LIGHT` explicitly and never reads the DOM or CSS. That's how exports stay light by construction.
3. **Dark diagram.** Parts are fully dark: dark panel bodies with lighter borders and light text, not white cards on a dark canvas.
4. **Wire meaning is kept.** A wire's type still sets both its hue and its dash:
   - power: red, solid
   - ground: grey, dashed 10 4
   - signal: green, dashed 3 3
   - **In dark mode:** the same hue, lightened. Ground becomes a light neutral grey, since the light theme's near-black would vanish. The dash patterns don't change.
   - **Halos:** flow-arrow halos and cable label pills use the panel colour, not `#fff`.
   - **Category colours:** `KIND_LOOK` gets dark variants for the library cards and part headers.
5. **Theme state.**
   - **Storage:** `src/ui/theme.ts` (plain TS) has `THEME_KEY = "vizio-maker-v1:theme"`, `initialThemeChoice()`, `storeThemeChoice()` and `resolveTheme(choice, prefersDark)`. Storage reads and writes are wrapped in try/catch, the same pattern as `src/i18n/lang.ts`.
   - **Provider:** a `ThemeProvider`/`useTheme` mirrors `LangProvider`. It:
     - holds the choice
     - listens to the media query only while the choice is `system`
     - sets `documentElement.dataset.theme` and the `theme-color` metas
   - **No `matchMedia`:** when `matchMedia` is missing (jsdom, very old browsers), the theme resolves to light.
6. **Stays light.**
   - `summary.ts` adds `<meta name="color-scheme" content="light">` and `color-scheme: light`, so a dark browser won't auto-darken it.

## Contrast

- **Text:** every dark text token is at least 4.5:1 on the surface it sits on. That covers `--text` and `--muted` on `--panel`, `--panel-2` and `--canvas`; the warning and ok inks on their soft fills; `--on-accent` on `--accent`.
- **Graphics:** every wire colour, part border, pin colour and kind colour in `DARK` is at least 3:1 against the dark canvas and panel.
- **Kind colours:** they stay distinct from each other and from accent and warning, as `partLook.test.ts` checks today for light.
- **Tests:** a palette contrast test asserts each of these with the existing WCAG ratio helper.

## Tests

- **Unit:**
  - `theme.ts`: the stored value, an invalid value falling back to system, throwing storage, and resolve with a mocked `matchMedia`.
  - **The provider:** it sets `data-theme` and the storage, and in system mode it follows a media change.
  - **The theme menus:** the More group (phone) and the top-bar menu (desktop), with roles and `aria-checked` in English and Chinese.
  - **Light export check:** the exported diagram SVG string is identical whether the app theme is light or dark. `summary.ts` contains `color-scheme`.
  - **Contrast tests** as above.
- **Playwright:**
  - **Dark system, nothing stored:** with `colorScheme: "dark"`, the canvas background computes to the dark value, and no `data-theme` attribute is needed.
  - **Override:** choose Light in More, reload, and it stays light.
  - **Match system:** after `emulateMedia` flips, the page follows.
  - **Export:** an exported SVG downloaded in dark mode has a `#FFFFFF` background.
  - **Phone:** the Theme group is reachable from More.
  - **Desktop:** the top-bar theme button opens its menu. The top bar stays one row at 760, 800, 940, 960 and 1119 px in English and Chinese.
  - **Chinese:** the zh project shows the Chinese labels.

## Anti-goals

- Any change to the light theme's look.
- Colour carrying meaning that the dash or the label doesn't also carry.
- Dark exports, or a dark summary print. Printing the app page itself (Ctrl+P) isn't a supported print path, and it's left as it is.
- New runtime dependencies.

## Left to the builder

- The exact dark hex values, within the contrast tests. Start from the recon's suggestions (power ≈ #EF5350, ground ≈ #CFD8DC, signal ≈ #66BB6A) and the light hues.
- How the menu group renders, within the roles above.
