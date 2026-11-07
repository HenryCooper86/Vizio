# Vizio Flow Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Show flow" toggle (off by default) animates power from each supply to its loads, and one-way signals from their driver to the pins they drive. Direction comes only from the design's own data, and every uncertain wire stays still.

**Architecture:**
- A pure `wireFlow(design)` in `src/checks/flow.ts` maps each wire id to forward or backward. It uses `buildNets` and `analyzePower` and is cached per design.
- `WireView` gets opt-in overlay and arrowhead props. Diagram passes them only when the toggle is on.
- The toggle lives in the top bar's zoom group, or in the More menu on phones, and is remembered per browser.

**Tech Stack:** React 19, TypeScript, CSS animation, vitest + Testing Library, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-07-vizio-flow-animation-design.md`. Read it in full, especially the direction rules and "Settled after the builder check".

## Global Constraints

- **Direction only from data.** When in doubt, a wire stays still. A wrong direction counts as wrong pin data, the worst bug this app can have.
- **Rules (exact):**
  - **Power net:** a live source, with exactly one source *part* (tied pins of one part count once). Flow runs away from that part's live pins.
  - **Signal net:** no live source, and exactly one driver part. The driver is the only `output` pin. Failing that, it is the only `io` pin on a net that has `input` pins and no `output`.
  - **Still:** ground nets, `shifted` nets, `motor-out`/`motor-in` wires, nets made only of `io` pins, nets with `reserved` pins, nets with two or more sources or drivers, nets that run through a cable, cables themselves, and a wire whose two ends are equally far from the driver.
  - **Distance** is measured over the net's wires plus each part's tie groups.
  - **"Forward"** means from the wire's `a` end to its `b` end.
- **Off by default.** The toggle is stored under the key `vizio-maker-v1:flow` (try/catch). English label "Show flow", Chinese 显示流向.
  - Desktop: a button in the zoom group with `aria-pressed`.
  - At 759 px or narrower: a More menu `menuitemcheckbox` with `aria-checked`.
- **Display only.** Exports, selection, hit areas, wire styling and every existing test are unchanged. The overlay has `pointer-events: none`. `WireView`'s new props default to off.
- **Reduced motion** (`prefers-reduced-motion: reduce`): nothing moves. A static arrowhead at each flowing wire's midpoint shows the direction.
- **Commits** use the `area: what changed` style, with no Co-Authored-By line and no mention of AI. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A Pi 5 powered over USB** feeding a sensor's VCC from its 5V pin: the wire flows away from the Pi, even though the Pi's tied 5V pins are all live. *(Task 1 test.)*
2. **Two batteries on one net** stay still. *(Task 1 test.)*
3. **A wire drawn from the load end**, like the example car's `[sensor.vcc, uno.5v]`, gives "backward". *(Task 1 test.)*
4. **A net through a cable** stays still. *(Task 1 test.)*
5. **The toggle on, then a part dragged:** nothing breaks, and the overlay comes back after the drop. *(Task 2 test.)*

---

### Task 1: `wireFlow`, the direction of each wire

**Files:**
- Create: `src/checks/flow.ts`, `src/checks/flow.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Flow = "forward" | "backward";
  export function wireFlow(d: Design): Map<string, Flow>;
  ```
  It is cached with a WeakMap keyed on the design object.
- Consumes: `buildNets`, `analyzePower`, `pinKey` and `Net` from `src/checks/nets.ts`, plus part ties from the catalog via `getPart`.

- [ ] **Step 1: Write failing tests.** Build the designs with `newDesign`, `addPart` and `addWire`.
  - A 2S LiPo `plus` wired to an L298N `vs` flows from the LiPo.
  - An LM2596 chain: the battery to `in_plus` flows toward the LM2596, and `out_plus` to a load flows from the LM2596.
  - Uno D9 to a servo signal flows from D9.
  - HC-SR04 Echo to Uno D10 flows from Echo.
  - Still: an I²C pair between two boards, any ground wire, two batteries on one net, motor wires, a level shifter's channel wires, and a loop (three wires in a cycle on one signal net).
  - A wire added from the load end (`a` = load) gives "backward". So does the example car's `[sensor.vcc, uno.5v]` wire.
  - The Pi 5 with its USB setting on: its 5V pin to a sensor's VCC flows from the Pi (Review Focus 1).
  - A net that runs through a cable stays still (Review Focus 4). Use `installTestPorts` from `src/checks/testing.ts` if no catalog pair is simple enough.
  - The example car's full map equals an explicit expected list of wire ids and directions.
- [ ] **Step 2:** Run `npx vitest run src/checks/flow.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS. Then commit: `checks: work out which way power and one-way signals flow on each wire`.

### Task 2: The toggle and the moving wires

**Files:**
- Modify: `src/ui/WireView.tsx`, `src/ui/Diagram.tsx`, `src/App.tsx`, `src/ui/TopBar.tsx`, `src/ui/MoreMenu.tsx`, `src/i18n/ui.ts`, `src/styles.css`, `README.md`, `CHANGELOG.md`, `e2e/smoke.spec.ts`, `e2e/phone.spec.ts`
- Create: `src/ui/useFlow.ts` (the toggle state hook), `src/ui/flow.test.tsx`

**Interfaces:**
- Consumes: `wireFlow` and `Flow` (Task 1).
- Produces:
  - `useFlow(): [boolean, (on: boolean) => void]`, stored under the key `vizio-maker-v1:flow`.
  - The `WireView` prop `flow?: Flow`. When it's set, `WireView` renders `<path data-flow="forward|backward" class="wire-flow …" pointer-events="none">` plus a midpoint arrowhead `<path data-flow-arrow>`. The arrowhead is shown only under reduced motion, via CSS.
  - The `Diagram` prop `showFlow?: boolean`.

- [ ] **Step 1: Write failing tests.**
  - The toggle is off by default, turns on and is remembered across a re-render. Blocked storage doesn't throw.
  - The desktop button has `aria-pressed`. Below 759 px, More has a `menuitemcheckbox` with `aria-checked`. Both are labelled in English and Chinese.
  - With the toggle on, each wire in `wireFlow(example)` has a `[data-flow]` overlay with the right direction, and no other wire has one. With the toggle off, there is no `[data-flow]` anywhere.
  - The SVG export (`diagramSvg`) contains no `data-flow`, even with the toggle on.
  - During a part drag (simple routing) the overlay is hidden, and it returns after the drop (Review Focus 5).
  - The CSS has a `prefers-reduced-motion` rule that stops the animation and shows `[data-flow-arrow]`. Assert it against `src/styles.css` the way the phone layout test does.
- [ ] **Step 2:** Implement. The dash pattern and opacity are the builder's choice. Use the wire type's colour, and one cycle takes roughly one second.
- [ ] **Step 3: Smoke.**
  - Desktop: turn on Show flow on the example car. At least one `[data-flow="forward"]` and one `[data-flow="backward"]` appear, with no console errors.
  - Phone: turn it on from More and check one `[data-flow]` appears.
- [ ] **Step 4: Docs.** One README sentence about Show flow, and a CHANGELOG "Added" line.
- [ ] **Step 5:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`. Expected: all pass. Then commit: `ui: Show flow animates power and one-way signals`.
