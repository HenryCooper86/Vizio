# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Vizio is a browser-only wiring planner for hobby robot makers (React 19, TypeScript, Vite, zod; no server). Users place real boards/parts, wire real pins, and get live plain-language warnings, a pin table, parts list, exports and a read-only share link. The older mobility app lives at git tag `v0-mobility`. Wrong pin data is the worst bug this app can have.

## Commands

Requires Node 22.12+.

```
npm install
npm run dev                      # vite on 127.0.0.1:5173 (strictPort)
npm test                         # vitest run (jsdom, globals, setup in src/test/setup.ts)
npx vitest run src/checks/power.test.ts            # single file
npx vitest run -t "some test name"                 # single test by name
npm run build                    # tsc --noEmit && vite build -> dist/
npm run preview
npx playwright install chromium  # once
npm run smoke                    # build, then e2e/ smoke test in Chromium against vite preview (port 4173)
python3 ops/test-release.py      # deploy-script regression check; run after `npm run build`
```

There is no lint script; `prettier` is a devDependency only, and type-checking happens through `npm run build` (`tsc --noEmit`).

## Architecture

Data flows one way: part catalog -> design model -> checks -> tables/exports/UI.

- `src/parts/`: static data. Each part is one `PartDef` file in `defs/` (pins with `kind`/`caps`/`logic`/voltage/current figures, settings, ports, ties), registered in `catalog.ts` (`CATALOG`, in library order). Every numeric `Figure` carries a `source` URL from the part's datasheet, or `estimate: true` with a comment. `resolvePins` expands a part's pins for its current settings. A `contact` pin (a push button or relay terminal) is a plain switch leg: it carries no voltage or current figures, never counts as unfinished, and its own wires stay still in `wireFlow`; rule 11 `switch-same-side` flags both wires on legs a part joins inside. A part's `switches` (`{ a, b, when }` pairs, read through `switchPairs`/`farContacts` in `src/checks/switches.ts`) say which contacts its switch joins and when; rule 12 `switch-short` uses them to flag a switch that would join a supply to ground or to another supply. A pin's `noInternalPull` (ESP32 GPIO34–39) lets rule 8 flag a button input that floats, and an input's `minHigh` (volts, or `{ ofLevel }` of its own logic level, resolved by `resolveMinHigh`) lets rule 2 flag a logic high that is too low. A pin with `noInternalPullDown` (the Uno's and Nano's io pins except A6/A7, and the Pico 2's GP pins) raises the rule 8 to-finish note for a button to a supply; `src/checks/pullPhrase.ts` (with `src/i18n/checks/pull.ts`) words pull-up and pull-down advice per board. Adding a part also needs facts/pinned-figure tests in `catalog.test.ts`; `catalog.snapshot.test.ts` snapshots every part's pins for every settings combination against `__snapshots__/catalog.pins.json`, so only update that snapshot when part data is meant to change. Adding a part also needs its Chinese text, a `PARTS_ZH` entry in `src/i18n/parts.zh.ts`; a new cable type needs a Chinese name (`cableTypeName` in `src/i18n/partText.ts`); a new error code (`ErrorCode`, `src/design/errors.ts`) needs its Chinese text in `src/i18n/errors.ts`. The coverage tests (`parts.zh.test.ts`, `tables.test.tsx`) and the type check enforce these.
- `src/design/`: the `Design` model (`schema: 2`; parts, pin-level `wires`, port-level `cables`, per-type `prices`) with caps (`MAX_PARTS/WIRES/CABLES`, `NAME_MAX`). `commands.ts` holds pure edit functions returning new designs (at a cap they return the same design); `history.ts` is undo/redo; `schema.ts` (`parseDesign`, zod) validates and migrates anything loaded from storage, files or share links. Old-schema fixtures are covered by `v1Designs.*` tests.
- `src/checks/`: `runChecks(design)` builds nets (`nets.ts`: `buildNets`, `analyzePower`), then runs each rule in `rules/` (twelve, registered in `RULES` in `index.ts`) and sorts by `RULE_ORDER` (problems before todos). Rules return `Warning`s whose copy explains problem, why, and fix; warnings never block editing. Design principle: one mistake, one warning, so rules pre-empt or skip nets another rule already covers. `flow.ts` (`wireFlow(design)`, cached per design) gives each wire's direction for the diagram's Show flow animation from the same nets and power state; any doubt leaves a wire out of the map, so it stays still (rulings R68); next to a switch, a wire moves only if it runs the same way with the switches open and closed (R81). `checks/testing.ts` has test helpers.
- `src/storage/store.ts`: localStorage persistence under the `vizio-maker-v1:` prefix with an index (rebuilt by scanning if corrupt, raw copy backed up to `index.corrupt`) and a `last` pointer.
- `src/share/`: a share link is the whole design in the URL fragment (`#d=`, deflate-raw `z.` or plain `p.` payload, base64url), size-capped on decode. `#c=` is a legacy-link message. Shared links open read-only.
- `src/export/` and `src/tables/`: CSV, JSON backup, diagram SVG/PNG, summary, pin table and parts list, plus pin setup code (`pinSetup.ts`, shown by `src/ui/PinSetupDialog.tsx` from the Export menu). These derive from the design plus catalog.
- `src/ui/` and `src/App.tsx`: the diagram, library, cards and panels. `useMenuKeys.ts` is the keyboard handling (arrows, Home, End, Escape, Tab) shared by the Export, More and Theme menus. `useDesign` (in `src/ui/`) wraps design state with history, debounced save (flushed on pagehide/unmount), preview/commit for drags, and `readOnly` loading. `layout.ts`/`routing.ts` compute part boxes and wire routes. Theme: `theme.ts` (the `vizio-maker-v1:theme` choice, Light/Dark/Match system), `ThemeProvider`/`useTheme` (sets `<html data-theme>` for a forced choice; an inline script in `index.html` does it before first paint), `ThemeMenu.tsx` (the desktop top-bar button; More renders the same rows on a phone) and `palette.ts` (`LIGHT`/`DARK` diagram colours; the diagram takes the active one, while exports always pass `LIGHT`, so they stay light whatever the theme).
- `src/tutorial/`: the hands-on tutorials (five, listed by Help). `defs.ts` holds the tutorial definitions (parts and ordered steps as data); `steps.ts` is the pure engine that runs a definition against the design plus warnings, with copy from `copy.ts` and `src/i18n/tutorials.ts` (`tutorial.ts` has the shared text and the list titles); `memory.ts` the `vizio-maker-v1:tutorial` record (answer, running tutorial, done marks); `useTutorial.ts` the lifecycle (offer, start, resume, skip, finish). Help opens the list in `src/ui/TutorialsDialog.tsx`. The card is `src/ui/TutorialCard.tsx`, with its targets and placement in `src/ui/tourTargets.ts`.
- `e2e/`: Playwright smoke tests (`npm run smoke`; projects `chromium`, `phone`, and `zh` for the Chinese interface, `e2e/zh.spec.ts`) against `vite preview` of `dist/`; runs in CI.
- Touch support: `src/ui/touchPick.ts` (which pin a tap means, or zoom when unclear), `src/ui/touchTargets.ts` (what a finger is over, pin positions, the waiting hint, pinch maths), `src/ui/inputMode.ts` (`useLastPointerType`, tracker installed in `main.tsx`; the tutorial words wiring steps as "tap" after a touch) and `src/ui/useMedia.ts` (phone layout breakpoint). The Playwright `phone` project (`e2e/phone.spec.ts`, 390x844 touch) runs beside the desktop `chromium` project (`e2e/smoke.spec.ts`) and the `zh` project (`e2e/zh.spec.ts`, Chinese locale); `npm run smoke` runs all three.
- `src/i18n/`: English and Simplified Chinese. `LangProvider`/`useLang` hold the language (stored under `vizio-maker-v1:lang`, default from `navigator.language`); `lang.ts` has the plain-TS parts. Message modules hold the text per language: `ui.ts` (shell and workspace), `errors.ts`, `partText.ts`/`parts.zh.ts` (part descriptions, settings, ports; `partText` and `pinLabelText`, which shows a pin label's annotation in the chosen language while keeping the printed label), `tutorial.ts`, `tables.ts`, `export.ts`, `names.ts`, and `checks/` (one module per rule, used by `runChecks(design, lang)`). `GLOSSARY.md` fixes the Chinese terms. New user-facing text goes through a message module in both languages, never inline in a component; English must stay as it was. Part names, pin labels and numbers are passed in as parameters, and Chinese never goes through the English grammar helpers. `strayEnglish(text, extra?)` in `testing.ts` finds English words left in Chinese text; `app.zh.test.tsx` runs it over the whole app, and `checks/fixtures.ts` has designs that raise every warning branch.
- `src/assistant/`: the optional assistant panel (lazy-loaded from `App.tsx`; the top-bar button, or More on a phone). `providers.ts` (presets, `checkBaseUrl`, request building), `stream.ts` (plain fetch + ReadableStream, Claude and OpenAI-compatible SSE), `context.ts` (`assistantContext`: the design, warnings and pin table as text), `storage.ts` (key and settings under `vizio-maker-v1:ai`, only after the "Remember on this device" opt-in), `useAssistant.ts` (chat state; aborts and clears when the design id changes) and `AssistantPanel.tsx`/`Answer.tsx` (model output is rendered as text nodes, never HTML). Text is in `src/i18n/assistant.ts`. The key goes only into the provider request headers; never log it or put it in an error. Rulings R75.
- `src/examples/obstacleCar.ts`: the bundled example design; its tests act as an integration check across catalog, checks and share-link length.

## Conventions and context

- Domain decisions (why a rule behaves as it does, trade-offs on specific part figures) are logged in `docs/rulings-2026-11-02.md`; specs and plans from past work are under `docs/superpowers/`. Check them before changing check semantics or part figures.
- `tsconfig.tsbuildinfo` and `dist/` are build artifacts (gitignored).
- `THIRD_PARTY_NOTICES.md` is emitted into the build as `THIRD_PARTY_NOTICES.txt` by a plugin in `vite.config.ts`.

## Deploying

Static site on Lightsail behind Nginx at https://vizio.bionicloud.net/. From a clean, committed tree: `VIZIO_SSH_KEY=/abs/path/key.pem ./ops/deploy-lightsail.sh` (runs tests and build, uploads a timestamped release, flips the `current` symlink, health-checks and auto-rolls back). Keep the SSH key outside the repo. Server setup, rollback, and the append-only `shared/assets` rule (never prune it) are in `ops/README.md`.
