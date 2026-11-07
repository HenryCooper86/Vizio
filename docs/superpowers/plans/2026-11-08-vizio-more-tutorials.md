# Vizio More Tutorials Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four new hands-on tutorials (Drive a motor, Power a board from a battery, Move a servo, Read an I²C sensor) beside the first one, chosen from a list that Help opens.

**Architecture:**
- The hard-wired Uno + HC-SR04 engine in `src/tutorial/steps.ts` becomes a generic engine that runs a `TutorialDef`: parts by key plus ordered steps of four kinds.
- The first tutorial is ported to a def. `tourState`/`tourCopy` stay as thin wrappers for it, so its behaviour and copy are byte-identical.
- Memory gains the running tutorial's id and done marks. `useTutorial` runs any def. A `TutorialsDialog` lists them.

**Tech Stack:** React 19, TypeScript, vitest + Testing Library, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-more-tutorials-design.md`. Read it in full, especially "Settled after the builder check".

## Global Constraints

- **The first tutorial must not change.** `src/tutorial/steps.test.ts` and `src/tutorial/memory.test.ts` pass **unchanged**. The first tutorial's copy is byte-identical in English and Chinese. UI tests that clicked Help to start it now click Help, then its list entry. That is the only allowed change to existing tests.
- **True to the checks.** In every tutorial, at every step:
  - only `unfinished` notes or a warning that step's copy quotes may be present;
  - the last step before the panel holds while any warning is left;
  - the finish has `runChecks(d)` empty.
- **If `runChecks` gives anything else** than the sequences below, stop and report it (status DONE_WITH_CONCERNS or BLOCKED). Never change the wiring silently. A tutorial that describes a warning that doesn't happen is wrong pin data.
- **Ids:** `first-wiring`, `drive-motor`, `battery-board`, `servo`, `i2c-sensor`. The list shows them in this order.
- **Design names:**
  - English: My first robot, Motor practice, Battery practice, Servo practice, I²C practice
  - Chinese: 我的第一个机器人, 电机练习, 电池练习, 舵机练习, I²C 练习
  - Each is numbered " 2", " 3" when taken.
- **List titles:**
  - English: First wiring, Drive a motor, Power a board from a battery, Move a servo, Read an I²C sensor
  - Chinese: use `src/i18n/GLOSSARY.md` terms, for example 第一次接线, 驱动电机, 用电池给开发板供电, 控制舵机, 读取 I²C 传感器
  - Dialog title "Tutorials" / 「教程」. Running mark "In progress" / 「进行中」. Done mark ✓ with the accessible text "Done" / 「已完成」.
- **Memory:** `{ answer?, running?: designId, tutorial?: TutorialId, done?: TutorialId[] }` under `vizio-maker-v1:tutorial`.
  - A record with `running` and no `tutorial` means `first-wiring`.
  - Unknown ids in `done` are dropped on read.
  - `done` survives finish, skip and a quiet end. Skipping never changes `done`.
- **Copy:**
  - All copy goes in the i18n message modules, in English and Chinese.
  - Part names come from the catalog, and pin labels go through `pinLabelText`.
  - Chinese has no stray English (`strayEnglish`) and doesn't go through English grammar helpers.
  - Wiring steps have a touch variant ("tap"). Add steps have a library-shown variant.
- **Commits:** `area: what changed` style, with no Co-Authored-By line and no mention of AI. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A maker wires a later step's pins first.** For example, in the motor tutorial they wire Uno GND → L298N GND before the inputs. The engine shows the first unmet step, the ground step passes as already met, and nothing crashes. *(Task 3 test.)*
2. **A wrong wire on a strict pin.** For example, servo Signal → D8. It holds the step with the wrong-wire hint naming both labels, and Undo clears it. *(Task 4 test.)*
3. **An old memory record** `{answer:"started", running:"<id>"}` on boot resumes the first tutorial. *(Task 2 test.)*
4. **Choosing another tutorial from the list while one runs** starts the new one and ends the old one quietly. Its done mark survives. *(Task 2 test.)*
5. **The battery tutorial's setting step done early** (USB off before wiring). The passing "has no power" note doesn't break the step order, and it finishes clean. *(Task 4 test.)*

---

### Task 1: The generic engine, with the first tutorial ported

**Files:**
- Create: `src/tutorial/defs.ts` (types, `FIRST_WIRING` def, `TUTORIALS` list), `src/tutorial/defs.test.ts`
- Modify: `src/tutorial/steps.ts`, `src/ui/TutorialCard.tsx`, `src/ui/tourTargets.ts`

**Interfaces (produces):**
```ts
export type TutorialId = "first-wiring" | "drive-motor" | "battery-board" | "servo" | "i2c-sensor";
export type PinEnd = { key: string; pin: string };                      // key = a key of def.parts
export type Pair = { pin: PinEnd; to: { key: string; pin: string } };    // to.pin may be "ground" (any ground pin of that part)
export type StepDef =
  | { id: string; kind: "add"; keys: string[] }                          // met when a part of each key's type is placed
  | { id: string; kind: "wire"; pairs: Pair[]; hold?: boolean; quote?: { rule: string; key: string } }
  | { id: string; kind: "setting"; key: string; setting: string; value: boolean | string; hold?: boolean }
  | { id: string; kind: "panel"; panel: "pin-table" | "power" };        // met only by Next
export type TutorialDef = { id: TutorialId; parts: Record<string, string>; steps: StepDef[] };
export const FIRST_WIRING: TutorialDef;
export const TUTORIALS: TutorialDef[];   // grows in Tasks 3–4; list order = the ids order above

// steps.ts
export type TourState = { step: string; kind: StepDef["kind"] | "done"; number: number | null; total: number; targets: TourTarget[]; wrongWire: WrongWire | null };
export function stepState(def: TutorialDef, d: Design, warnings: Warning[], nextPressed: boolean): TourState;
export function stepCopy(def: TutorialDef, s: TourState, d: Design, warnings: Warning[], opts?: { libraryShown?: boolean; touch?: boolean; lang?: Lang }): TourCopy;
// tourState(d, w, n) and tourCopy(s, d, w, opts) keep their signatures and call these with FIRST_WIRING.
// TourTarget gains { kind: "part"; part: string } (setting steps) and { kind: "power-tab" }.
```

**Engine rules (exact):**
- **Which step shows.** The engine shows the first step that isn't met. When every step before the panel is met and Next has been pressed, it shows `done`. `number` is the step's index + 1, and `total` is `def.steps.length`.
- **Matching parts to keys.** A key matches any placed part of its type, and targets use the first one. Every add step's key must be placed before a later step can be met.
- **When a wire step is met.** Every pair has a wire joining `pin` to `to`, where `to.pin: "ground"` means any `kind === "ground"` pin of that part. No wrong wire may touch any pair's `pin` end.
- **What counts as a wrong wire.** A wire touching a pair's `pin` end (the strict side) is wrong unless it joins the two ends of **some** pair in the def. A `to` end is never strict. `wrongWire` is the first wrong wire in `d.wires` order, checking `[a,b]` then `[b,a]`, as today.
- **Holding steps.** A `hold` step also stays while `warnings.length > 0`. A setting step is met when the first part of that key has `settings[setting] === value`. If the setting is unset, its default from the part def counts.
- **Targets:**
  - add steps: `parts-button` plus the tile of the first missing key
  - wire steps: the unmet pairs' pins, `pin` end first, then the `to` end's first target pin; then `warnings` when `hold`
  - setting steps: `part`
  - panel steps: `pin-table` or `power-tab`
- **The ported first tutorial.** Its steps are `board` add [board], `sensor` add [sensor], `power` wire vcc→5v, `signals` wire trig→d9 and echo→d10, `ground` wire gnd→ground with `hold` and `quote: {rule:"unfinished", key:"sensor"}`, and `pins` panel pin-table. Its copy keeps using `TutorialMessages` exactly, including the `gndMissing`, `noticed`, `oneMore` and `noticedPlain` branches.

- [ ] **Step 1: Write failing tests** in `src/tutorial/defs.test.ts`.
  - For every def in `TUTORIALS`: every step id is unique; every key used in a step exists in `parts`; every part type exists in the catalog (`getPart`); and every `pin` id and every non-"ground" `to.pin` exists in `resolvePins(def, {})` for that part.
  - Running `stepState(FIRST_WIRING, …)` over a scripted design gives the same states as `tourState` at every step.
  - `total` is 6 for the first tutorial.
- [ ] **Step 2:** Run `npx vitest run src/tutorial`. Expected: the new tests FAIL and the existing ones pass.
- [ ] **Step 3: Implement the engine.**
  - `TutorialCard` reads `state.total` instead of `TOUR_STEPS`. It shows Next when `state.kind === "panel"`.
  - `tourTargets.htmlTarget` handles `power-tab`: add `data-tour="power-tab"` to the Power tab and `data-tour="power"` to the wide Power section, using the same width split as the pin table.
  - It handles `part` by pointing at that part's element on the diagram.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS, with `steps.test.ts`, `memory.test.ts` and every UI tutorial test unchanged. Then commit: `tutorial: a generic step engine, with the first tutorial as its first definition`.

### Task 2: Memory, running any tutorial, and the list

**Files:**
- Create: `src/ui/TutorialsDialog.tsx` (follow the `DesignsDialog` pattern: modal, focus trap, Escape closes), `src/ui/tutorials.test.tsx`
- Modify: `src/tutorial/memory.ts`, `src/tutorial/useTutorial.ts`, `src/App.tsx`, `src/i18n/names.ts`, `src/i18n/ui.ts`, `src/i18n/tutorial.ts` (list titles and one-liners), the UI tests that click Help to start, `e2e/smoke.spec.ts`, `e2e/phone.spec.ts`, `e2e/zh.spec.ts` (only where they click Help)

**Interfaces:**
- Consumes: `TutorialId`, `TutorialDef`, `TUTORIALS`, `stepState` and `stepCopy` (Task 1).
- Produces:
  - `TutorialMemory` gains `tutorial?: TutorialId` and `done?: TutorialId[]`.
  - `tutorialDesignName(existing, lang = "en", id: TutorialId = "first-wiring")`.
  - `useTutorial` returns `start(id: TutorialId = "first-wiring")`, `current: TutorialId | null`, and `done: TutorialId[]`, beside the existing `view`/`noThanks`/`skip`/`next`/`finish`.
  - `help` is removed. App's Help (top bar and More → Tutorial) opens `TutorialsDialog`. The offer's Start still calls `start("first-wiring")`.
  - A copy lookup `tutorialListText(lang, id): { title: string; oneLine: string }`.
  - The `TutorialsDialog` props are `{ open, current, done, onPick(id), onClose }`.

- [ ] **Step 1: Write failing tests.**
  - **Memory:**
    - An old record `{answer:"started", running:"x"}` reads as tutorial `first-wiring` (Review Focus 3).
    - Unknown `done` ids are dropped.
    - Finish adds the id to `done` once.
    - Skip and a quiet end keep `done`.
    - Blocked storage doesn't throw.
  - **App:**
    - Help opens a dialog named "Tutorials" listing five entries in order.
    - After finishing `first-wiring` (by keyboard wiring, as the existing App test does), the list shows ✓ with the text "Done".
    - The running one shows "In progress". Picking it closes the list and focuses the card.
    - Picking another while one runs starts the new one in a new design named e.g. "Motor practice", and the first's done mark survives (Review Focus 4). Until Task 3 lands, use a test-only def or the first tutorial twice.
    - Help is disabled read-only.
    - The phone More → Tutorial opens the list.
  - **Chinese:** the dialog title, the marks and all five titles, with no stray English.
- [ ] **Step 2:** Run `npx vitest run src/ui/tutorials.test.tsx src/tutorial`. Expected: FAIL.
- [ ] **Step 3:** Implement. Update the Help-clicking UI and e2e tests to click Help and then the first entry, and nothing else in them.
- [ ] **Step 4:** Run `npm test && npm run build && npx playwright test`. Expected: PASS. Then commit: `tutorial: Help opens a list of tutorials, with done marks`.

### Task 3: Drive a motor

**Files:**
- Modify: `src/tutorial/defs.ts` (`DRIVE_MOTOR`), `src/i18n/tutorial.ts` (its step copy), `src/tutorial/defs.test.ts` or a new `src/tutorial/walks.test.ts`, `src/ui/tutorials.test.tsx`

**The def:**
- Parts: `board` arduino-uno-r3, `battery` aa-pack-6, `driver` l298n, `motor` tt-gear-motor.
- Steps:
  1. `parts` add [board, battery]
  2. `driver` add [driver, motor]
  3. `power` wire battery.plus→driver.vs, battery.minus→driver.gnd
  4. `motor` wire motor.m1→driver.out1, motor.m2→driver.out2
  5. `inputs` wire driver.in1→board.d7, driver.in2→board.d8, driver.in3→board.d4, driver.in4→board.d5
  6. `ground` wire driver.gnd→board "ground", with `hold` and `quote: {rule:"missing-ground", key:"driver"}`
  7. `pins` panel pin-table
- **Copy points.** Motor power comes from the pack, not the board; a motor never goes on a board pin; the second channel's inputs get pins so it can't switch on by itself; and "Vizio noticed something: <the missing-ground warning, quoted live>". If the warning is absent (grounds wired early), say plainly that the grounds must be joined.

- [ ] **Step 1: Write failing tests.**
  - **Warning walk.** Add the parts, then wire in step order, recording `runChecks(d)` rule ids after each action. The expected sequence, from the probe:
    - [] after the board and the battery
    - [unfinished] after the driver
    - [unfinished, unfinished] after the motor
    - the same after vs and gnd
    - [unfinished] after out1 and out2
    - [missing-ground, unfinished] after in1, in2 and in3
    - [missing-ground] after in4
    - [] after the ground wire
  - **`stepState` at each point:**
    - `ground` while missing-ground shows, with its copy containing that warning's `what`
    - `pins` after the ground wire
    - `done` after Next
  - **Review Focus 1.** Wire board GND → driver GND before the inputs. The `inputs` step shows, then `pins` follows the inputs with no ground step held, and the finish is clean.
  - **Copy.** English and Chinese for every step, with the touch and library variants. No stray English; the catalog names (`L298N motor driver` and so on) are carried through.
  - **App walk.** In App, pick "Drive a motor", add the parts by keyboard or the library, wire by keyboard to the finish card. Assert the card's step texts "Step 6 of 7" and the done card.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement the def and the copy.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS. Then commit: `tutorial: Drive a motor`.

### Task 4: Battery, servo and I²C

**Files:**
- Modify: `src/tutorial/defs.ts`, `src/i18n/tutorial.ts`, `src/tutorial/walks.test.ts`, `src/ui/tutorials.test.tsx`

**The defs** (copy points in brackets):
- **`battery-board`.** Parts: `board` arduino-uno-r3, `battery` aa-pack-6. Steps:
  1. `parts` add [board, battery]
  2. `wire` battery.plus→board.vin, battery.minus→board "ground" [VIN takes 7–12 V through the board's regulator; 5V would skip it]
  3. `usb` setting board.usb = false, with `hold` [turn off Powered by USB so the pack is what powers it]
  4. `power` panel power [read the runtime and the budget]
- **`servo`.** Parts: `board` arduino-uno-r3, `servo` sg90, `battery` aa-pack-4. Steps:
  1. `board` add [board]
  2. `parts` add [servo, battery] [a servo can stall near 825 mA, more than the board's 5V gives, so it gets its own pack]
  3. `signal` wire servo.signal→board.d9 [D9 is a PWM pin, marked ~]
  4. `power` wire servo.vplus→battery.plus, battery.minus→servo.gnd
  5. `ground` wire servo.gnd→board "ground", with `hold` [the board and the pack share ground]. If the walk shows `missing-ground` before this step, add `quote: {rule:"missing-ground", key:"servo"}` and quote it.
  6. `pins` panel pin-table
- **`i2c-sensor`.** Parts: `board` arduino-uno-r3, `sensor` mpu6050-gy521. Steps:
  1. `board` add [board]
  2. `sensor` add [sensor]
  3. `power` wire sensor.vcc→board.5v
  4. `bus` wire sensor.sda→board.a4, sensor.scl→board.a5 [I²C uses the board's fixed SDA/SCL pins: A4 and A5 on the Uno]
  5. `ground` wire sensor.gnd→board "ground", with `hold` and `quote: {rule:"unfinished", key:"sensor"}`
  6. `pins` panel pin-table

  Check the pin ids against `resolvePins` (the Task 1 def test does this). If an id differs, use the real one and say so in the report.

- [ ] **Step 1: Write failing tests.**
  - **Warning walks.** For each def, walk in step order and pin the rule ids after each action, under the Global Constraints rule. Known from the probe:
    - **Battery:** [] at every step.
    - **I²C:** [unfinished] through the sensor wires, then [] after GND.
    - **Servo:** ends []. Record its actual intermediate steps.
  - **Review Focus 2.** Servo Signal → D8 holds the `signal` step. `wrongWire` names "Signal" and "D8" (labels via the catalog). Removing the wire (Undo in the App test) clears it.
  - **Review Focus 5.** In the battery tutorial, setting USB off first gives the `wire` step with an `unfinished` "has no power" note present. After the wires, the step goes straight to `power` and the finish is clean.
  - **Copy.** English and Chinese, with the variants and no stray English.
  - **App walks.** One per tutorial to its done card. The battery walk turns off Powered by USB through the part's settings control, and its last step points at the Power tab.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS. Then commit: `tutorial: Power a board from a battery, Move a servo, Read an I²C sensor`.

### Task 5: Smoke, docs and rulings

**Files:**
- Modify: `e2e/smoke.spec.ts`, `e2e/zh.spec.ts`, `e2e/phone.spec.ts`, `README.md`, `CHANGELOG.md`, `docs/rulings-2026-11-02.md`, `CLAUDE.md` (the `src/tutorial/` line: defs.ts and the list)

- [ ] **Step 1: Smoke.**
  - **Desktop:** each new tutorial end to end with real drags from the library and real pin drags, reaching the done card with no console errors. Follow the existing first-tutorial smoke. Remember step 5's ground pin can be any ground pin: read the ringed target, don't hard-code `gnd1`.
  - **zh:** Drive a motor in Chinese to the done card.
  - **Phone:** More → Tutorial opens the list, and picking "Move a servo" shows its first card.
- [ ] **Step 2: Docs.**
  - **README:** one sentence saying Help lists five tutorials.
  - **CHANGELOG:** an "Added" line.
  - **R70** in the rulings file covers:
    - 6×AA for the battery and motor tutorials (VIN and +12V need 7 V)
    - the servo's own 4×AA pack (stall about 825 mA against the board's 5V)
    - the motor tutorial's signals-before-ground order, so `missing-ground` is quoted live
    - IN3/IN4 wired with the enable jumpers fitted
    - the memory format and the old-record rule
- [ ] **Step 3:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`. Expected: all pass. Then commit: `tutorial: smoke tests and docs for the new tutorials`.
