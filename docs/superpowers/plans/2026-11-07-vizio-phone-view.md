# Vizio Phone View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vizio works on a phone for checking a design at the bench and making light edits: pinch and pan, tap one pin and then another to wire, a one-row top bar, a pin list, and a selection sheet. The desktop stays unchanged.

**Architecture:**
- **Touch behaviour** lives in `Diagram.tsx` behind `pointerType === "touch"`. It is supported by two small pure modules: `touchPick.ts` (the clear-winner rule) and `inputMode.ts` (last pointer type).
- **Layout** switches with a `useMedia(query)` hook, so jsdom tests (where `matchMedia` reports false) render the desktop as today. CSS handles sizing.
- **The smoke test** gains a phone project.

**Tech Stack:** React 19, TypeScript, Vite, vitest + Testing Library, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-07-vizio-phone-view-design.md` (read it before every task).

## Global Constraints

- **Desktop unchanged.** Layout above 759 px and mouse, pen and keyboard behaviour stay as they are. Every existing test keeps passing unchanged. If one must change, the report names it and says why.
- **Touch only.** Touch-only behaviour is keyed on `pointerType === "touch"`, at any width.
- **Breakpoints:**
  - narrow is `(max-width: 759px)`
  - phone is `(max-width: 480px)`
  - 44 px tap targets apply under narrow or `(pointer: coarse)`
- **No sideways page scroll** at 360 px wide in any state.
- **Pin picking:** `TOUCH_RADIUS = 22` screen px and `CLEAR_MARGIN = 8` screen px. An ambiguous tap zooms ×2 around the touch point, clamped to `MAX_ZOOM` (4), and wires nothing. Never guess between two close pins: wrong pin data is the worst bug this app can have.
- **Exact copy:**
  - hint `"<part name> · <pin label> — tap the other pin"` (for a port: `"<part name> · <port label> — tap the other port"`), with buttons `"Details"` and `"Cancel"`
  - ambiguous tap `"Zoomed in — tap the pin you want."`
  - names come from the placed part and the catalog label, never typed by hand
- **No new runtime dependencies.** No changes to `src/checks/`, `src/parts/defs/`, the design schema or exports.
- **Commits:** style is `area: what changed`, with no Co-Authored-By line and no mention of AI. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A stale pending pin:** a pin tapped, then Undo (or another design opened), then a later pin tap must start fresh, never wire from the old pin. *(Task 3 test.)*
2. **A second finger mid part-move** cancels the move, leaves the design unchanged and adds no undo step. *(Task 2 test.)*
3. **A read-only shared design on touch:** taps select, pinch works, and nothing is ever pending. *(Task 3 test.)*
4. **The pending pin removed** (Undo removes its part) clears the pending state and the hint. *(Task 3 test.)*
5. **Rotating or resizing across 759 px** with More open, or with a wire pending, causes no crash. The top bar switches to the desktop layout. *(Task 4 test.)*

---

### Task 1: Input mode and touch pin picking (pure)

**Files:**
- Create: `src/ui/touchPick.ts`, `src/ui/inputMode.ts`, `src/ui/useMedia.ts`
- Test: `src/ui/touchPick.test.ts`, `src/ui/inputMode.test.ts`

**Interfaces (produces):**
```ts
// touchPick.ts
export const TOUCH_RADIUS = 22;
export const CLEAR_MARGIN = 8;
export type TouchPick<T> = { kind: "pick"; item: T } | { kind: "ambiguous" } | { kind: "none" };
export function pickNearest<T>(candidates: { item: T; x: number; y: number }[], at: { x: number; y: number }): TouchPick<T>;
// inputMode.ts
export function lastPointerType(): "mouse" | "pen" | "touch";   // starts from matchMedia("(pointer: coarse)") → "touch", else "mouse"
export function installPointerTracker(target?: Window): () => void; // window pointerdown, capture phase; returns uninstall
export function useLastPointerType(): "mouse" | "pen" | "touch";    // re-renders when it changes
// useMedia.ts
export function useMedia(query: string): boolean;                   // false when matchMedia is missing; follows "change"
export const NARROW = "(max-width: 759px)";
export const PHONE = "(max-width: 480px)";
```

- [ ] **Step 1: Write failing tests.**
  - `pickNearest`:
    - one candidate at distance 5 with none other within reach → pick
    - nearest at 4 and runner-up at 11 → pick, since 11 − 4 ≥ 8
    - nearest at 4 and runner-up at 10 → ambiguous
    - nothing within 22 → none
    - candidates at 12 px spacing tapped 2 px from one → pick
    - the same layout scaled ×2 (zoomed) and tapped 4 px off → pick, where unscaled it was ambiguous
  - `inputMode`: defaults to "touch" when `matchMedia("(pointer: coarse)").matches`, else "mouse". A dispatched `pointerdown` with `pointerType: "touch"` changes it. The hook re-renders, and uninstall stops tracking.
  - `useMedia`: follows a stubbed `matchMedia` change event, and returns false when `matchMedia` is undefined.
- [ ] **Step 2:** Run `npx vitest run src/ui/touchPick.test.ts src/ui/inputMode.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Call `installPointerTracker()` once from `src/main.tsx`, not from App, so tests stay isolated. Add a `useMedia` test in `inputMode.test.ts` or in a `useMedia.test.ts` of its own.
- [ ] **Step 4:** The tests pass. Then run `npm test` and `npm run build`.
- [ ] **Step 5: Commit.** `ui: touch pin picking, last pointer type and media query hooks`.

### Task 2: Touch pan, pinch, tap-to-select and part moves

**Files:**
- Modify: `src/ui/Diagram.tsx` (pointer handlers and gesture state). Optionally add `src/ui/touchGestures.ts` if the state machine grows.
- Test: `src/ui/touch.test.tsx` (new)

**Interfaces:**
- Consumes: `Viewport`, `zoomTo`, `panBy`, `clampZoom`, `MAX_ZOOM` (`src/ui/viewport.ts`).
- Produces: no new exports. Behaviour applies only to touch pointers.

Rules (from the spec, *Touch on the diagram*):
- Track active touch pointers in a map.
- **One finger:**
  - On empty canvas, a pin, a port, a wire, a cable, or an unselected part, a drag pans.
  - On a part that was selected when the finger touched down, a drag moves it, as one undo step via the existing preview and commit.
  - A tap (no move past the existing `far` threshold) does that target's normal action on lift: select a part, wire or cable; clear on empty canvas. Pins and ports are Task 3's job, so leave a clearly named hook point.
- **Two fingers:** pinch-zoom about the midpoint, using `zoomTo` with the distance ratio clamped by `clampZoom`, and pan with the midpoint.
  - A second finger cancels a one-finger move or connect gesture already in progress. Use the existing cancel path, so the design is unchanged and no undo step is added.
  - When one finger lifts, the remaining one continues as a pan from where it is, with no jump.
- **Mouse and pen:** the code paths stay byte-for-byte equivalent in behaviour. The existing `wiring.test.tsx` and `diagram.test.tsx` pass untouched.

- [ ] **Step 1: Write failing tests** in `touch.test.tsx`. Use `fireEvent.pointerDown/Move/Up` with `pointerType: "touch"` and distinct `pointerId`s.
  - `"one finger on empty canvas pans"`: the viewport transform changes.
  - `"a drag starting on a pin pans and makes no wire"`.
  - `"a drag on an unselected part pans; the part stays put"`.
  - `"a drag on a selected part moves it as one undo step"`.
  - `"a tap selects a part only on lift"`: no selection after pointerdown, selected after pointerup.
  - `"a pan that starts on a part selects nothing"`.
  - `"pinch zooms about the midpoint"`: zoom up, and the canvas point under the midpoint stays under it within 1 px.
  - `"a second finger cancels a part move"`: the part is back where it was, and Undo is disabled (Review Focus 2).
  - `"lifting one finger of a pinch keeps panning without a jump"`.
  - `"mouse drag from a pin still drafts a wire"`: a regression guard.
- [ ] **Step 2:** Run `npx vitest run src/ui/touch.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src/ui`. Expected: PASS, with existing tests unchanged.
- [ ] **Step 5: Commit.** `ui: pan and pinch by touch, select on tap, move only a selected part`.

### Task 3: Tap one pin, then another, to wire

**Files:**
- Modify: `src/ui/Diagram.tsx`, `src/App.tsx` (clearing pending from outside the diagram), `src/styles.css` (hint strip)
- Create: `src/ui/WireHint.tsx` (the hint strip)
- Test: `src/ui/touchWiring.test.tsx`

**Interfaces:**
- Consumes: `pickNearest`, `TOUCH_RADIUS` and `CLEAR_MARGIN` (Task 1), and the touch tap hook point (Task 2).
- Produces: `DiagramControls` gains `cancelPending(): void`. App calls it on Undo, on Redo, on opening the drawer, More, Designs or Export, and when `d.design.id` changes. More doesn't exist until Task 4, so Task 4 calls `cancelPending` from its More button.
- Produces: `WireHint` props `{ text: string; onDetails(): void; onCancel(): void }`.

Rules (from the spec, *Pins and ports* and *Hitting a pin with a finger*):
- **A touch tap.** Find candidates: every rendered `[data-pin]` and `[data-port]`, with screen centres from their elements' rects. Then:
  - Directly on a hit area, or a `pickNearest` pick: treat the result as the tapped end.
  - `ambiguous`: zoom ×2 about the touch point (`zoomTo`, clamped) and announce "Zoomed in — tap the pin you want.". Wire nothing.
  - `none`: an ordinary canvas tap.
- **Tapped end with nothing pending:** set it pending (the existing `setPending`) and show `WireHint` with the hint text. No card opens. Details does `onSelect(end)` and keeps the pending state. Cancel clears it.
- **Tapped end with something pending:**
  - the same end → clear the pending state
  - another end → the same commit path as the keyboard's second activation (`addWire` or `addCable`, with messages for mixing, duplicates, caps, same part or busy port). Then clear the pending state. On success, select the new wire or cable.
- **A touch tap on anything that isn't an end** clears the pending state first, then does its normal action.
- **Read-only:** a tapped end is selected, and nothing is pending.
- The hint strip sits at the top of the diagram, with buttons at least 44 px tall. Its text is visible. Announcements go through the diagram's existing announcer, with no second live region.

- [ ] **Step 1: Write failing tests** with touch pointer events on Uno + HC-SR04. Use `getBoundingClientRect` mocks for pin centres where needed.
  - `"tap VCC then 5V makes one wire, one undo step, and opens the wire card naming both ends"`.
  - `"the hint names the first pin from the placed part and catalog label"`: "HC-SR04 ultrasonic sensor · VCC — tap the other pin".
  - `"Details opens the pin card and keeps the wire pending"`.
  - `"tapping the same pin cancels"`, `"tapping empty canvas cancels"`, `"tapping a part cancels and selects it"`.
  - `"Undo clears a pending wire and a later tap starts fresh"` (Review Focus 1). Also the same via `cancelPending` when the design id changes.
  - `"removing the pending pin's part clears the hint"` (Review Focus 4).
  - `"a tap between two close pins zooms in and wires nothing"`. Mock the rects 10 px apart and tap at the midpoint.
  - `"read-only: a tapped pin is selected, nothing pending, pinch still zooms"` (Review Focus 3).
  - `"tap a port then a port makes a cable"`. Use the existing test ports helper (`installTestPorts`).
  - `"a failed second tap (duplicate wire) shows the message and clears pending"`.
- [ ] **Step 2:** Run `npx vitest run src/ui/touchWiring.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src/ui`. Expected: PASS.
- [ ] **Step 5: Commit.** `ui: tap one pin then another to wire, with a hint and no guessing`.

### Task 4: Phone layout

**Files:**
- Modify: `src/ui/TopBar.tsx`, `src/ui/PinTable.tsx`, `src/ui/SelectionCard.tsx` (part description), `src/ui/BottomPanel.tsx` (if needed for sideways-scrolling tables), `src/App.tsx`, `src/styles.css`
- Create: `src/ui/MoreMenu.tsx`
- Test: `src/ui/phoneLayout.test.tsx`

**Interfaces:**
- Consumes: `useMedia`, `NARROW` and `PHONE` (Task 1), and `DiagramControls.cancelPending` (Task 3).
- Produces: `MoreMenu` props `{ readOnly: boolean; onOpenDesigns(): void; onShare(): void; onTutorial(): void; onOpen?(): void }`. Its items are named "Designs", "Share" and "Tutorial". Tutorial is disabled when read-only, with `READ_ONLY_REASON`. Follow the menu pattern from `ExportMenu.tsx`: roles, arrow keys, Escape and outside-tap close.

Rules (from the spec, *Layout*):
- **Top bar under `NARROW`:**
  - Parts, the design name (ellipsis), Undo and Redo.
  - Fit only, from the Zoom group. The zoom +/−/% buttons aren't rendered.
  - `ExportMenu` with an icon-only button that keeps its accessible name "Export", then `MoreMenu`.
  - The Designs, Share and Tutorial buttons aren't rendered (they live in More).
  - Save status shows icon-only, with its full text in `title` and in `sr-only` text.
  - Above `NARROW`, the top bar renders exactly as today.
- **Diagram:** `height: min(60svh, 560px)` under narrow, replacing the 320 px.
- **Selection card:** under narrow, a bottom sheet over the diagram. It's full width, `max-height: 50%`, scrolls inside, and its controls are at least 44 px.
- **Library:** under phone, `width: 100vw`.
- **Pin table:** under `PHONE`, render a list (`ul.pin-list`) instead of the `<table>`.
  - One `li` per `pinTable()` row: `"<from> → <to>"`, using the row's own `from` and `to` strings, plus the type tag (the existing `Swatch` and type name).
  - Tapping an entry selects the wire or cable, as a table row does.
- **Parts list and power tables:** wrapped so they scroll sideways inside the panel (`overflow-x: auto`), never the page.
- **Part card:** shows the catalog `description` at every width, as a short paragraph under the title.
- **44 px targets** under narrow or `(pointer: coarse)` for:
  - top-bar buttons
  - menu items
  - the warnings badge
  - card buttons
  - the hint buttons
  - library tiles (already large)
  - the tutorial card's buttons
- **No sideways page scroll at 360 px.** Check the fixed widths of the share popover, the notices, the Designs dialog, the shared banner and the tutorial card.

- [ ] **Step 1: Write failing tests.** Stub `matchMedia` per test so narrow and phone match, and restore it after.
  - `"narrow top bar: Parts, name, Undo, Redo, Fit, Export, More; no zoom +/-; Designs/Share/Tutorial inside More"`.
  - `"More's Tutorial is disabled read-only"`.
  - `"wide top bar unchanged"`: a snapshot of the buttons' accessible names equals today's list.
  - `"resizing across 759 px with More open or a wire pending doesn't throw and switches the bar"` (Review Focus 5). Fire the stub's change event.
  - `"phone pin table is a list with one entry per pinTable row, and tapping selects"`.
  - `"part card shows the catalog description"`.
  - `"opening More cancels a pending wire"`.
- [ ] **Step 2:** Run `npx vitest run src/ui/phoneLayout.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS.
- [ ] **Step 5: Commit.** `ui: phone layout: one-row top bar with More, pin list, bottom sheet, larger targets`.
- [ ] **Step 6 (controller):** a visual check in Chrome device emulation at 360×740 and 390×844, plus at 1280×800 to confirm the desktop is unchanged.

### Task 5: Touch copy in the tutorial, phone smoke test, docs

**Files:**
- Modify: `src/tutorial/steps.ts`, `src/tutorial/steps.test.ts`, `src/App.tsx` (pass `touch`), `playwright.config.ts`, `README.md`, `CHANGELOG.md`, `CLAUDE.md`
- Create: `e2e/phone.spec.ts`

**Interfaces:**
- Consumes: `useLastPointerType` (Task 1).
- Produces: `tourCopy(s, d, warnings, opts?: { libraryShown?: boolean; touch?: boolean })`.
  - power with touch: `"Tap the <sensor>'s <VCC>, then the <board>'s <5V>."`
  - signals with touch: `"Tap <Trig>, then <D9>. Then tap <Echo>, then <D10>."`
  - Names and labels come from the catalog, as the existing copy does. The ground step is unchanged.
- Produces: Playwright projects.
  - `chromium` stays desktop with `testMatch: /smoke\.spec\.ts/`.
  - New `phone`: `{ ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }` with `testMatch: /phone\.spec\.ts/`.
  - Both use the fixtures in `e2e/fixtures.ts`.

- [ ] **Step 1: Write failing tests.** In `steps.test.ts`, the touch copy for power and signals contains "Tap", has no "drag" or "Keyboard", and uses catalog labels. Omitting `touch` keeps today's copy.
- [ ] **Step 2: Implement** the copy and pass `touch: lastPointerType === "touch"` from App.
- [ ] **Step 3: Write `e2e/phone.spec.ts`:**
  1. `"phone: the example fits with no sideways scroll"`: `scrollWidth <= innerWidth` on load, with the drawer open, with a part selected (the sheet open), and with More open.
  2. `"phone: tap one pin then another makes a wire"`:
     - No Thanks on the offer.
     - Make a new design via More → Designs → New design.
     - Add an Uno and an HC-SR04 through Parts → tile.
     - Tap the `[data-pin]` centres for vcc and 5v with `page.touchscreen.tap`. If the first tap zooms in, because it was ambiguous, re-read the centres and tap again.
     - Expect one `[data-wire]` and a wire card naming both ends.
  3. `"phone: the pin table is a list"`: after scenario 2, `ul.pin-list li` has count 1.
  4. `"phone: a share link opens read-only"`.
- [ ] **Step 4: Run** `npm run smoke`. Expected: all desktop and phone scenarios pass, three runs in a row, with no `waitForTimeout`.
- [ ] **Step 5: Docs.**
  - README: one sentence on using Vizio on a phone (tap a pin, then another; pinch to zoom).
  - CHANGELOG: an "Added" line.
  - CLAUDE.md: note the touch helpers (`touchPick.ts`, `inputMode.ts`, `useMedia.ts`) and the phone smoke project.
- [ ] **Step 6:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`. Then commit: `test: phone smoke test and touch wording in the tutorial`.
