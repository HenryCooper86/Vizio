# Vizio Smoke Test and Hands-on Tutorial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A six-step hands-on tutorial (Uno + HC-SR04, offered once, restartable from a Help button) and a Playwright smoke test that runs the tutorial and the core outputs in real Chromium on every CI run.

**Architecture:** The tutorial's step is a pure function of the design, its warnings, and one "Next pressed" flag (`src/tutorial/steps.ts`). A small hook (`useTutorial`) in `App` owns the offer, start, skip, finish, leave and resume rules, using a localStorage record (`src/tutorial/memory.ts`) and a "create and open a new design" path extracted from the Designs dialog. A non-modal `TutorialCard` shows the copy and points at targets through `data-tour` attributes and a pin ring the diagram draws. Playwright drives the production build served by `vite preview`.

**Tech Stack:** React 19, TypeScript, Vite, vitest + Testing Library, zod; new dev dependency `@playwright/test` (Chromium only).

**Spec:** `docs/superpowers/specs/2026-11-07-vizio-smoke-and-tutorial-design.md` (read it before every task).

## Global Constraints

- No new runtime dependencies. One new dev dependency: `@playwright/test`, at an exact version (no `^`).
- No change to `src/checks/`, part data in `src/parts/defs/`, the design schema, or warning copy. `__snapshots__/catalog.pins.json` must not change.
- Tutorial parts: `arduino-uno-r3` (board) and `hc-sr04` (sensor). Wires: sensor `vcc`→board `5v`, `trig`→`d9`, `echo`→`d10`, sensor `gnd`→any board pin whose `kind` is `"ground"` (`gnd1`/`gnd2`/`gnd3`). Wire direction (which end is `a`) never matters.
- Every part name and pin label in tutorial copy comes from the catalog (`getPart(type).name`, the resolved pin's `label`). The step 5 sentence uses the live `unfinished` warning's `what` and `fix`.
- Tutorial record: localStorage key `vizio-maker-v1:tutorial`, JSON `{ answer?: "started" | "dismissed" | "finished"; running?: string }` (`running` = the tutorial design's id). Every read and write is in try/catch. A bad value reads as `{}`.
- Tutorial design name: `"My first robot"`, or `"My first robot 2"`, `"3"`… when a stored design already has that name.
- The card is non-modal. It never handles Escape, never blocks clicks or keys meant for the app, and moves focus only when opened by Start or Help.
- Breakpoints: the card docks at the bottom at `max-width: 759px`. The pin table target is the Pin table tab when `window.innerWidth <= 1100` (BottomPanel's `WIDE`), and the pin table section above that.
- Smoke: Chromium, viewport 1280×800, against `vite preview` of `dist/`, retries 1 in CI and 0 locally. Every test fails on `pageerror`, any `console.error`, or a failed request to the app's own origin.
- Commits: `area: what changed` style, with no Co-Authored-By and no AI mention. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A wire drawn from the board pin to the sensor pin** (reverse direction) counts the same as sensor→board. *(Task 1 test.)*
2. **localStorage throws** (private window): the app boots, the offer shows, Start reports the store's save failure in the card instead of crashing, and nothing is written. *(Task 3 test.)*
3. **A share link pasted mid-tutorial** (hashchange): the tutorial ends quietly, no card shows on the read-only design, and the record keeps no `running`. *(Task 3 test.)*
4. **Help pressed while the tutorial is running** focuses the card and does not make a second design. *(Task 3 test.)*
5. **The maker renames the sensor or the design mid-tutorial:** the step doesn't change, and the copy keeps the catalog names. *(Task 1 test.)*

---

### Task 1: Tutorial steps and copy (pure)

**Files:**
- Create: `src/tutorial/steps.ts`
- Test: `src/tutorial/steps.test.ts`

**Interfaces:**
- Consumes: `Design`, `PinRef` (`src/design/types.ts`), `Warning` (`src/checks/types.ts`), `getPart` (`src/parts/catalog.ts`), `resolvePins` (`src/parts/types.ts`).
- Produces:
  ```ts
  export const TOUR_BOARD = "arduino-uno-r3";
  export const TOUR_SENSOR = "hc-sr04";
  export type StepId = "board" | "sensor" | "power" | "signals" | "ground" | "pins" | "done";
  export const TOUR_STEPS = 6; // "Step N of 6"
  export type TourTarget =
    | { kind: "parts-button" }
    | { kind: "tile"; type: string }
    | { kind: "pin"; ref: PinRef }
    | { kind: "warnings" }
    | { kind: "pin-table" };
  export type WrongWire = { wireId: string; from: string; to: string }; // pin labels, e.g. "Trig", "D8"
  export type TourState = { step: StepId; number: number | null; targets: TourTarget[]; wrongWire: WrongWire | null };
  export function tourState(d: Design, warnings: Warning[], nextPressed: boolean): TourState;
  export type TourCopy = { title: string; body: string; hint: string | null };
  export function tourCopy(s: TourState, d: Design, warnings: Warning[]): TourCopy;
  ```

Rules `tourState` implements:
- `number`: board 1, sensor 2, power 3, signals 4, ground 5, pins 6, done `null`.
- `nextPressed` → `done`, whatever the design. Otherwise the step is the first unmet one of: board (some part is `TOUR_BOARD`), sensor (some part is `TOUR_SENSOR`), power, signals, ground; `pins` once all are met.
- A wire satisfies a pair when one end is a sensor's pin and the other is a board's target pin, on any board and any sensor (duplicates allowed).
- A **wrong wire** is any wire with one end on a sensor's `vcc`/`trig`/`echo`/`gnd` whose other end isn't that pin's target. For `gnd`, the target is any board ground. power, signals and ground are unmet while a wrong wire touches one of their sensor pins. ground is also unmet while `warnings` is non-empty. `wrongWire` reports the first wrong wire found, or `null`.
- `targets`: board → `[parts-button, tile TOUR_BOARD]`. sensor → `[parts-button, tile TOUR_SENSOR]`. power/signals/ground → the `pin` targets of the unmet pairs, on the first board and first sensor in `d.parts` order (ground: the board's first ground pin). ground also gets `warnings`. pins → `[pin-table]`. done → `[]`.

- [ ] **Step 1: Write failing tests** in `src/tutorial/steps.test.ts`. Build designs with `newDesign`, `addPart` and `addWire` from `src/design/commands.ts`, and run `runChecks` for the warnings argument.
  - `"matches the checks at every step"`: Uno + HC-SR04 with no wires gives exactly one warning, rule `"unfinished"`. After vcc→5v, trig→d9, echo→d10, exactly one warning, rule `"unfinished"`, `what === "HC-SR04 ultrasonic sensor still needs: GND."`, `fix === "Wire GND to a GND pin."`. After gnd→gnd1, `runChecks` returns `[]`. The `tourState` steps along the way are board, sensor, power, signals, signals (after trig only), ground, pins.
  - `"reverse wires count"`: addWire(board 5v, sensor vcc) moves power → signals.
  - `"out of order"`: wiring trig and echo before vcc gives `power`. Undoing to an earlier design returns the earlier step.
  - `"duplicates"`: two Unos and one sensor wired to the second Uno complete the steps. Targets use the first Uno only while pairs are unmet.
  - `"wrong wire holds the step"`: trig→d8 at signals gives `step: "signals"` and `wrongWire.from === "Trig"` / `to === "D8"`, where `from` and `to` equal the catalog labels (read them from `resolvePins`, don't type them).
  - `"next pressed is done"`: `tourState(anyDesign, [], true).step === "done"` with `number === null`.
  - `"renames don't matter"`: `renamePart` on the sensor and `renameDesign` change neither the step nor `tourCopy(...).body`.
  - `"copy uses catalog names"`: board and sensor titles/bodies contain the full `getPart(type)!.name`; power's body contains both full part names and the resolved labels of `vcc` and `5v` (copy always uses full catalog names, no short forms). Ground's body contains the live warning's `what` and `fix`. The wrong-wire `hint` names both labels and says "Delete" and "Undo".
- [ ] **Step 2: Run** `npx vitest run src/tutorial`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `src/tutorial/steps.ts`. Draft copy is in the spec's step list. Step 1 says "Open Parts and add an Arduino Uno R3." and step 2 says "Open Parts again and add the HC-SR04 ultrasonic sensor…", with the names taken from the catalog. done's title is "That's it" and its body names Export, Share and Designs.
- [ ] **Step 4: Run** `npx vitest run src/tutorial`. Expected: PASS.
- [ ] **Step 5:** `npm test && npm run build`, then commit: `tutorial: steps and copy from the design and its warnings`.

### Task 2: One "new design and open it" path

**Files:**
- Create: `src/ui/openNewDesign.ts`
- Modify: `src/ui/DesignsDialog.tsx` (the "New design" button, about line 255)
- Test: `src/ui/openNewDesign.test.ts`, plus the existing `DesignsDialog` tests (find them with `grep -rl "New design" src/ui/*.test.tsx`)

**Interfaces:**
- Consumes: `newDesign(name?)` (`src/design/schema.ts`), `Store` (`src/storage/store.ts`), `LoadResult` (`src/ui/useDesign.ts`).
- Produces:
  ```ts
  export type NewDesignResult =
    | { ok: true; design: Design }
    | { ok: false; reason: "unsaved" | "conflict"; design: Design }
    | { ok: false; reason: "store"; message: string };
  export function openNewDesign(
    store: Pick<Store, "saveDesign" | "deleteDesign">,
    name: string | undefined,
    open: (d: Design) => LoadResult,
  ): NewDesignResult;
  ```
  It saves `newDesign(name)` first. A failed save returns `"store"` with the store's message and doesn't call `open`. A refused `open` deletes the saved design again and returns the refusal with the design, so the dialog's "Open anyway" can re-save it as it does today.

- [ ] **Step 1: Write failing tests:** `"saves then opens"`, `"store failure returns its message and never opens"`, `"refused open deletes the new design and returns the reason"`. Add one Designs dialog test: when `saveDesign` fails, "New design" shows the store's message in the dialog's error line and doesn't open anything. *(Plan call: today the dialog ignores that failure and opens an unsaved design.)*
- [ ] **Step 2: Run** `npx vitest run src/ui/openNewDesign.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `openNewDesign`, and make the dialog's "New design" use it. Keep the dialog's `refused` and "Open anyway" flow exactly as it is.
- [ ] **Step 4: Run** `npx vitest run src/ui`. Expected: PASS, with every existing dialog test unchanged.
- [ ] **Step 5:** `npm test && npm run build`, then commit: `ui: one path for making and opening a new design`.

### Task 3: Tutorial lifecycle, offer and Help button

**Files:**
- Create: `src/tutorial/memory.ts`, `src/tutorial/useTutorial.ts`, `src/ui/TutorialCard.tsx`
- Modify: `src/App.tsx` (boot initializer, render), `src/ui/TopBar.tsx` (Help button), `src/styles.css` (card base styles)
- Test: `src/tutorial/memory.test.ts`, `src/ui/tutorial.test.tsx`

**Interfaces:**
- Consumes: `tourState`, `tourCopy`, `TourState`, `TourCopy` (Task 1), `openNewDesign`, `NewDesignResult` (Task 2), `refusalMessage` and `READ_ONLY_REASON` (existing).
- Produces in `src/tutorial/memory.ts`:
  ```ts
  export const TUTORIAL_KEY = "vizio-maker-v1:tutorial";
  export type TutorialMemory = { answer?: "started" | "dismissed" | "finished"; running?: string };
  export function readTutorial(): TutorialMemory;          // {} on throw or bad JSON
  export function writeTutorial(m: TutorialMemory): void;  // swallows failures
  export const TUTORIAL_DESIGN_NAME = "My first robot";
  export function tutorialDesignName(existing: string[]): string;
  ```
- Produces in `src/tutorial/useTutorial.ts`:
  ```ts
  export type TutorialView =
    | { kind: "off" }
    | { kind: "offer" }
    | { kind: "running"; state: TourState; copy: TourCopy; error: string | null; focusToken: number };
  export function useTutorial(o: {
    boot: { offer: boolean; resume: boolean };  // decided in App's boot initializer
    design: Design;
    warnings: Warning[];
    readOnly: boolean;
    startDesign(name: string): NewDesignResult;  // App: openNewDesign(storeAll, name, (x) => openDesign(x))
    designNames(): string[];                      // App: storeAll.listDesigns().map((s) => s.name)
  }): { view: TutorialView; start(): void; help(): void; noThanks(): void; skip(): void; next(): void; finish(): void };
  ```
- Produces `TutorialCard` props: `{ view: TutorialView; onStart; onNoThanks; onSkip; onNext; onFinish }` (all `() => void`). Task 4 adds positioning props.
- Produces on `TopBar`: `onTutorial(): void`. The new button has accessible name "Tutorial", uses a lucide question/help icon, and is disabled with `title={READ_ONLY_REASON}` when `readOnly`.

Lifecycle rules:
- Boot (inside App's existing `useState` initializer, so StrictMode's double call decides the same thing and writes nothing): `offer = !initial && fragment.kind !== "design" && !readTutorial().answer`; `resume = !initial && fragment.kind !== "design" && readTutorial().running === <picked design>.id`. resume wins over offer.
- Offer: Start → `start()`. No thanks or the card's close (×) → `writeTutorial({ ...m, answer: "dismissed" })`.
- `start()` and `help()` when not running: name from `tutorialDesignName(designNames())`, then `startDesign`. ok → `writeTutorial({ ...m, running: id })`, view running, focus the card. Refused → stay off (or offer), and the card shows `refusalMessage(reason)` or the store message as `error`, with no Open anyway. Starting writes `answer: "started"` when there is no answer yet, so the offer never returns (spec: both offer buttons record the choice). `help()` while running only bumps `focusToken`.
- `next()` only in step `pins`. `skip()` → `{ answer: "dismissed" }` and off. `finish()` → `{ answer: "finished" }` and off. Both drop `running`.
- Leave: once running, if `design.id !== running` or `readOnly`, go off and drop `running`, keeping `answer` as it was.

- [ ] **Step 1: Write failing tests.** In `memory.test.ts`: round-trip; `{}` on bad JSON; `{}` and no throw when `localStorage.getItem` throws (`vi.spyOn(Storage.prototype, "getItem")`); names "My first robot", then "My first robot 2" when the first exists, "My first robot 3" when both do. In `tutorial.test.tsx`, render `<App />` without `initial`, using jsdom localStorage the way `startup.test.tsx` does:
  - `"offer on a normal start, not after No thanks"`: offer visible, click No thanks, unmount, re-render, no offer.
  - `"Start answers the offer"`: Start from the offer, open another design (tutorial ends), re-render: no offer.
  - `"no offer or card on a share link"`: boot with a `#d=` hash from `encodeShare(obstacleCar())`.
  - `"Start makes My first robot and leaves the example untouched"`: the stored example's `updatedAt` and wires are unchanged, and the open design is named "My first robot" with zero parts. The card shows "Step 1 of 6" and has focus.
  - `"walks to done"`: drive the app with the library and keyboard wiring (as `wiring.test.tsx` does) through all steps. Next, then Finish, writes `answer: "finished"`.
  - `"reload resumes"`: after step 3, unmount and re-render. The card shows step 4.
  - `"opening another design ends it quietly"`: through the Designs dialog. No card, and the record has no `running` and no `answer`.
  - `"share link mid-tutorial ends it"` (Review Focus 3): dispatch `hashchange` with a share hash.
  - `"Help while running focuses the card, no second design"` (Review Focus 4): the store's design count is unchanged.
  - `"refused Start keeps everything"`: a store whose `saveDesign` fails. The card shows the store message, and the open design and record are unchanged.
  - `"storage that throws"` (Review Focus 2): `Storage.prototype.getItem`/`setItem` throw. The app renders, the offer shows, and Start shows the save failure message.
  - `"Help disabled read-only"`: on a shared design the Tutorial button is disabled, with the read-only reason.
  - `"StrictMode boot offers once"`: render under `<StrictMode>`. One offer, and no write to `TUTORIAL_KEY` at boot.
- [ ] **Step 2: Run** `npx vitest run src/tutorial src/ui/tutorial.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** memory, the hook, a plain `TutorialCard` (a fixed card at the bottom right for now: "Step N of 6", title, body, hint, error, the buttons for the view, and a "Skip tutorial" link-styled button), the TopBar button, and the App wiring. Give the card `role="region"` with `aria-label="Tutorial"`.
- [ ] **Step 4: Run** `npx vitest run src`. Expected: PASS, with existing startup, shell and wiring tests unchanged. If any rely on the top bar's button count or on no extra region, update them only for the new button or card, and say so in the report.
- [ ] **Step 5:** `npm test && npm run build`, then commit: `tutorial: offer, Help button, start, skip, finish, leave and resume`.

### Task 4: Pointing, highlights and layout

**Files:**
- Modify: `src/ui/TutorialCard.tsx`, `src/ui/TopBar.tsx` (Parts button), `src/ui/Library.tsx` (tile), `src/ui/WarningsPanel.tsx`, `src/ui/BottomPanel.tsx`, `src/ui/Diagram.tsx` (pin ring), `src/App.tsx`, `src/styles.css`, `README.md`, `CHANGELOG.md`
- Test: `src/ui/tutorialPointing.test.tsx`

**Interfaces:**
- Consumes: `TourTarget`, `TourState` (Task 1), `TutorialView` (Task 3), `DiagramControls.fit()` (existing).
- Produces these attributes: `data-tour="parts"` on the Parts button, `data-part-type={part.id}` on each library tile, `data-tour="warnings"` on the warnings root, `data-tour="pin-table"` on the pin table's section, `data-tour="pin-table-tab"` on the Pin table tab.
- Produces `Diagram` prop `tourPins?: PinRef[]`. It draws one ring per pin (`<circle data-tour-pin="<part>:<pin>">`, `pointer-events: none`) inside the canvas's transformed group, so rings follow pan and zoom.
- Produces `TutorialCard` extra props: `drawerOpen: boolean`.

Rules:
- Which target to ring: for board and sensor, the tile when `drawerOpen`, otherwise the Parts button. For pin-table, the tab at `innerWidth <= 1100`, otherwise the section. HTML targets get one overlay ring (`<div data-tour-ring>`, `pointer-events: none`) placed from `getBoundingClientRect`. It re-measures on resize, scroll, design change, drawer change and step change.
- Card placement above 759 px: beside the ringed target, kept inside the viewport. At 759 px or less it docks full-width at the bottom (class `tutorial-card is-docked`) above the bottom panel. Pin steps place the card by the diagram's corner, not over the pins.
- When a pin step starts and any target pin's rect lies outside the diagram section's rect, call `diagram.current?.fit()` once for that step. It adds no undo step.
- One polite live region inside the card (`data-tour-announce`) says the step title when the step changes. The card's title is not also announced elsewhere.
- `@media (prefers-reduced-motion: reduce)`: no ring or card transitions. Colours come from the existing tokens only, for light and dark.

- [ ] **Step 1: Write failing tests** (mock `getBoundingClientRect` where needed): `"rings the Parts button, then the tile once the drawer opens"`; `"rings both pins at step 3 in the SVG"` (`[data-tour-pin]` count 2, with the right ids); `"rings the Pin table tab at 1000 px and the section at 1280 px"`; `"docks at 700 px"`; `"announces each new step once"`; `"rings ignore pointer events"`; `"Escape still cancels a pending wire while the card is open"`; `"fit runs once when a target pin is off-screen"` (spy `fit`).
- [ ] **Step 2: Run** `npx vitest run src/ui/tutorialPointing.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add the attributes, the ring, placement and CSS. Add the README sentence (tutorial and the Help button) and a CHANGELOG "Added" line under Unreleased.
- [ ] **Step 4: Run** `npx vitest run src`. Expected: PASS.
- [ ] **Step 5:** `npm test && npm run build`, then commit: `tutorial: point at each step's target, dock on narrow screens`.
- [ ] **Step 6 (controller):** visual check in Chrome at 1280×800 and 700×800, in light and dark: walk the tutorial, and check that the ring sits on each target and the card never covers the target pins.

### Task 5: Browser smoke test in CI

**Files:**
- Create: `playwright.config.ts`, `e2e/fixtures.ts`, `e2e/smoke.spec.ts`
- Modify: `package.json` (dev dep and `smoke` script), `vite.config.ts` (`test.exclude`), `tsconfig.json` (`include` adds `"e2e"` and `"playwright.config.ts"`), `.github/workflows/ci.yml`, `.gitignore` (`test-results/`, `playwright-report/`), `README.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `CHANGELOG.md`

**Interfaces:**
- Consumes: the attributes from Task 4 (`data-tour`, `data-part-type`, `data-pin`, `data-part`), accessible names "Tutorial", "Parts", "Share", "Export", the export item labels "Design backup (JSON)", "Parts list (CSV)" and "Diagram (PNG)", and the card's buttons "Start", "Next" and "Finish".
- Produces: `npm run smoke` = `npm run build && playwright test`. `playwright.config.ts` has `webServer.command: "npx vite preview --host 127.0.0.1 --port 4173 --strictPort"`, `use.baseURL: "http://127.0.0.1:4173"`, `viewport: { width: 1280, height: 800 }`, a Chromium project only, `retries: process.env.CI ? 1 : 0`, and `trace: "retain-on-failure"`. `e2e/fixtures.ts` exports a `test` whose page fixture collects `pageerror`, `console` errors and failed same-origin requests, and fails the test when any were collected. It also exports `dragPin(page, from: string, to: string)`, where `from`/`to` are `data-pin` values. It moves the real mouse from one pin's on-screen centre to the other's in a few steps.

- [ ] **Step 1:** install `@playwright/test` at its latest version as an exact devDependency (`npm i -D -E @playwright/test`), then `npx playwright install chromium`. Exclude `e2e/**` from vitest with `configDefaults.exclude` plus `"e2e/**"`. Then `npm test` still shows 42+ files and doesn't pick up `e2e`.
- [ ] **Step 2: Write the scenarios** in `e2e/smoke.spec.ts`. Each test starts with fresh storage. Get part ids from `[data-part]` and tile clicks via `[data-part-type=...]`.
  1. `"first visit shows the example and the offer"`: at least 1 `[data-part]` and 1 `[data-wire]`, the offer is visible, and opening Export lists six items.
  2. `"the tutorial, end to end"`: Start, add the Uno and the HC-SR04, drag vcc→5v, trig→d9, echo→d10. Then the warnings show the GND to-do with text equal to "HC-SR04 ultrasonic sensor still needs: GND.". Drag gnd→gnd1, and the warnings badge shows no problems. The pin table lists 4 wires. Next, then Finish, and the card is gone.
  3. `"reload keeps the tutorial design and no offer"`: after scenario 2's steps in the same test (or a shared helper), `page.reload()`. The design is named "My first robot" with 4 wires, and there's no offer.
  4. `"exports download real files"`: on the example car, the JSON download parses and has `parts.length > 0`. The CSV is non-empty and its first line has a header. The PNG's first 8 bytes are `89 50 4E 47 0D 0A 1A 0A`.
  5. `"share link opens read-only"`: grant `clipboard-read` and `clipboard-write`, click Share, then read `navigator.clipboard.readText()`. Open it in a new page: the shared banner is visible, the part count matches, there's no offer, and Tutorial is disabled.
- [ ] **Step 3: Run** `npm run smoke`. Expected: 5 passed. Run it 3 times in a row, and it must pass every time. Wait on app state (locators, `expect.poll`), never on `waitForTimeout`.
- [ ] **Step 4: Break it on purpose:** temporarily rename the "Start" button text, run `npx playwright test` (after `npm run build`), and see scenario 2 fail. Restore it.
- [ ] **Step 5: CI.** After "Type-check and build" in `.github/workflows/ci.yml`, add "Install Chromium" (`npx playwright install --with-deps chromium`) and "Smoke test" (`npx playwright test`). Then add an upload of `test-results/` on failure with `actions/upload-artifact`, pinned by full commit SHA with a version comment, like the other actions. Look the SHA up with `gh api repos/actions/upload-artifact/git/ref/tags/<tag>`.
- [ ] **Step 6: Docs.** README "Run it" gets `npm run smoke` (with the one-time `npx playwright install chromium`). The CLAUDE.md Commands block gets the same. CONTRIBUTING says to run the smoke test before a pull request that touches the UI. CHANGELOG gets an "Added" line.
- [ ] **Step 7:** `npm test && npm run build && python3 ops/test-release.py && npx playwright test`, then commit: `test: browser smoke test of the tutorial, exports and share link, in CI`.
- [ ] **Step 8 (controller):** after the branch is pushed, the CI run is green and its smoke step's time is noted. If it takes over 2 minutes, add the Playwright browser cache.
