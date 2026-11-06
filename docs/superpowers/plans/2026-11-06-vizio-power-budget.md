# Vizio Power Budget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A read-only Power view that shows, per supply, every load's typical and peak current, what the supply can give, and a battery runtime estimate.

**Architecture:** Three new sourced data fields on `PinDef` (`typicalMa`, `drawsFrom`, `usableFraction`) and a `capacityMah` setting on battery parts. A pure `powerBudget(design)` in `src/tables/powerBudget.ts` reuses `buildNets`/`analyzePower` and walks down from each supply. It feeds a `PowerBudget.tsx` tab in the bottom panel and a section of the HTML summary. Warnings and `src/checks/rules/` are untouched.

**Tech Stack:** React 19, TypeScript, Vite, vitest + Testing Library (jsdom), zod. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-06-vizio-power-budget-design.md` (read it before every task; it holds the walk rules and copy).

## Global Constraints

- Node 22.12+; no new dependencies.
- **No warning changes:** `runChecks`, every file in `src/checks/rules/`, ruling R6 and every existing warning test stay as they are. The obstacle-car example still has no warnings.
- Every new numeric figure is a `Figure` whose `source` is one of the part's `sources`, or `estimate: true` with a comment saying how it was arrived at. Every new figure is pinned (value and estimate flag) in `catalog.test.ts`, the way existing figures are (`fig()`).
- `typicalMa.value <= drawMa.value` on every pin.
- Update `src/parts/__snapshots__/catalog.pins.json` with `npx vitest run src/parts/catalog.snapshot.test.ts -u` only in tasks that change part data, and check the diff touches only that task's parts.
- Runtime copy is always "about", rounded to 5 min under 1 h and 10 min from 1 h up.
- Judgment calls about figures or the calculation are recorded as new numbered rulings in `docs/rulings-2026-11-02.md` (continue the existing numbering).
- Commits use the `area: what changed` style and carry **no** Co-Authored-By or AI mention.
- Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A supply with nothing drawing from it** (battery placed, nothing wired): a block with zero total, no runtime line, and no division by zero. *(Task 5 test.)*
2. **An LM2596 whose input net has no voltage yet**, or the switching conversion meeting Vin = 0: the load still lists, and the conversion falls back to input = output (marked estimate) rather than producing Infinity or NaN. *(Task 5 test.)*
3. **Old designs and share links without `capacityMah`** open with the default capacity (`parseDesign` already fills defaults), and an out-of-range value from a hand-edited file falls back to the default. *(Task 2 test.)*
4. **A 200-part design** computes the budget once per design change, not once per render (`useMemo` on the design). *(Task 6: the component test asserts `powerBudget` is called once across two re-renders with the same design.)*
5. **Part names with HTML characters** (`<b>`, `&`) in the summary's Power section are escaped. *(Task 7 test.)*

---

### Task 1: Data fields and catalog invariants

**Files:**
- Modify: `src/parts/types.ts` (add three optional `PinDef` fields)
- Modify: `src/parts/catalog.test.ts` (invariants, with a pending list)

**Interfaces:**
- Produces, on `PinDef`:
  ```ts
  typicalMa?: Figure; // power-in / motor-in / port power line: draw while doing its normal job
  drawsFrom?: { pins: string[]; converter: "linear" | "switching"; efficiency?: Figure };
  usableFraction?: Figure; // battery + pin: share of the rated capacity a robot can use (0–1)
  ```
- Produces, in `catalog.test.ts`: `const PENDING_POWER: Set<string>` of part ids skipped by the invariants. Tasks 2–4 remove ids from it; Task 4 deletes it.

- [ ] **Step 1: Add the three fields to `PinDef`** with the comments from the spec's "Data changes".
- [ ] **Step 2: Write the invariant tests** in a new `describe("power budget data")` block, iterating every part and every settings combination (`settingsCombos`) and skipping ids in `PENDING_POWER` (initially every catalog id):
  - `every drawMa pin has a typicalMa no larger`: `expect(pin.typicalMa).toBeDefined(); expect(pin.typicalMa!.value).toBeLessThanOrEqual(pin.drawMa!.value)`.
  - `every pass-through pin has drawsFrom`: for parts without `alwaysPowered`, each pin of kind `power-out`, `power-rail` or `motor-out` has `drawsFrom`, `drawsFrom.pins.length >= 1`, and every id in it is a pin id of the same resolved pin list; `converter === "switching"` implies `efficiency` is defined with `0 < value <= 1`.
  - `every battery has a capacity and a usable fraction`: a part whose settings include `capacityMah` has a `power-out` pin with `usableFraction` (`0 < value <= 1`), and every `alwaysPowered` part whose name says battery/pack (ids `aa-pack-4`, `aa-pack-6`, `lipo-2s`) has `capacityMah`.
  - New figures' `source` is in `part.sources` (the existing `figures()` helper already picks up any `Figure` field; confirm the existing source test now covers the new fields and add them if it doesn't).
- [ ] **Step 3: Run** `npx vitest run src/parts/catalog.test.ts`. Expected: PASS (every part pending).
- [ ] **Step 4: Temporarily remove `tt-gear-motor` from `PENDING_POWER`**, run again, expect FAIL on "typicalMa", then restore it. This proves the invariant bites.
- [ ] **Step 5: `npm test && npm run build`**, then commit: `parts: typical draw, pass-through and usable-fraction fields with catalog invariants`.

### Task 2: Battery capacity and usable fraction

**Files:**
- Modify: `src/parts/defs/aa-cells.ts`, `aa-pack-4.ts`, `aa-pack-6.ts`, `lipo-2s.ts`
- Modify: `src/parts/catalog.test.ts`, `src/parts/__snapshots__/catalog.pins.json`
- Modify: `src/design/schema.test.ts` (old design and out-of-range capacity)
- Modify: `docs/rulings-2026-11-02.md`

**Interfaces:**
- Produces: a number setting with `id: "capacityMah"`, `label: "Capacity (mAh)"`, `min: 100`, `max: 20000`, `step: 50`, `unit: "mAh"` on all three battery parts. `aa-cells.ts` exports `CAPACITY_SETTING: SettingDef` for both AA packs.
- Produces: `usableFraction` on each battery's `+` pin; for AA packs it comes from a new `usableFraction: Figure` on each entry of `CELLS`.

- [ ] **Step 1: Write failing tests** in `catalog.test.ts`: pinned figures for the default capacity of each battery and each `usableFraction` (per AA cell type, and LiPo). LiPo default capacity is `1000` (the `PACK` it is modelled on). AA default and AA usable fractions are whatever the builder sources from `E91` and `ENELOOP` (spec: one AA default for both cell types, the lower at a robot-sized current of a few hundred mA). Remove the three ids from `PENDING_POWER`.
- [ ] **Step 2: Write failing tests** in `schema.test.ts`: `a design saved before capacityMah opens with the default` (parse a design whose `aa-pack-6` settings are `{ cells: "alkaline" }` and expect `capacityMah` to equal the default); `an out-of-range capacityMah falls back to the default` (value `999999`).
- [ ] **Step 3: Run** both files; expected FAIL.
- [ ] **Step 4: Implement** the setting and figures. Help text (spec): "The mAh printed on your pack. For AA packs, enter one cell's rating: cells in series add volts, not mAh. Alkaline cells give much less than their rating at a robot's current." (LiPo drops the AA sentences.) Comments on each figure quote the datasheet line or explain the estimate.
- [ ] **Step 5: Update the snapshot** with `-u`; confirm with `git diff --stat src/parts/__snapshots__` and a skim that only the three battery parts changed.
- [ ] **Step 6: Record rulings** for the AA default capacity and each usable fraction.
- [ ] **Step 7: `npm test && npm run build`** (the obstacle-car share-link length test must still pass), then commit: `parts: battery capacity setting and usable fraction`.

### Task 3: Typical draw and pass-through for non-board parts

**Files:**
- Modify: every def in `src/parts/defs/` that is not a board (category other than `Boards`) and has a `drawMa` or a `power-out`/`power-rail`/`motor-out` pin without `alwaysPowered`: motors (`tt-gear-motor`, `sg90`, `mg996r`, `sts3215`), drivers (`l298n`, `tb6612fng`, `bus-servo-adapter`), sensors and cameras (`hc-sr04`, `tcrt5000`, `mpu6050-gy521`, `ld19-lidar`, `pi-camera-module-3`, the RDK cameras, `yahboom-imx219-camera`, `realsense-d457`), power (`lm2596`), helpers (`level-shifter-bss138`, `rdk-x3-camera-adapter`, `rdk-s100-camera-board`). The invariant test is the authority on which pins need what.
- Modify: `src/parts/catalog.test.ts`, the snapshot, `docs/rulings-2026-11-02.md`

**Interfaces:**
- Consumes: Task 1's fields and `PENDING_POWER`.
- Produces: `typicalMa` on every `drawMa` pin of these parts; `drawsFrom` on their pass-through pins:
  - L298N: each `motor-out` → `{ pins: ["vs"], converter: "linear" }`; its 5V output → `{ pins: ["vs"], converter: "linear" }` (use the actual pin ids in `l298n.ts`).
  - TB6612FNG: each `motor-out` → `{ pins: [<VM pin id>], converter: "linear" }`.
  - LM2596: `OUT+` → `{ pins: ["in_plus"], converter: "switching", efficiency }`, efficiency sourced from the TI `LM2596` datasheet's efficiency curves (estimate if read off a curve).
  - Bus servo adapter and camera boards/adapters: their power-giving port lines draw from the pin or port line that feeds them, `linear`.

- [ ] **Step 1: Write failing pinned-figure tests** for every new `typicalMa` and efficiency, and remove these parts from `PENDING_POWER`. Typical meanings per kind are in the spec's "Typical draw" list; each figure's comment says which.
- [ ] **Step 2: Run** `npx vitest run src/parts/catalog.test.ts`; expected FAIL.
- [ ] **Step 3: Add the figures and `drawsFrom` data.** Add a source URL to a part's `sources` only when it is a datasheet or official page for that exact part.
- [ ] **Step 4: Run** the catalog tests; expected PASS. Update the snapshot with `-u` and check the diff only touches these parts.
- [ ] **Step 5: Record rulings** for every estimate and any judgment on what "typical" means for a part.
- [ ] **Step 6: `npm test && npm run build`**, commit: `parts: typical draw and pass-through for motors, drivers, sensors, cameras and power parts`.

### Task 4: Typical draw and pass-through for boards

**Files:**
- Modify: the ten board defs (`arduino-uno`, `arduino-nano`, `esp32-devkitc`, `esp32-s3-devkitc-1`, `raspberry-pi-5`, `pi-pico-2`, `rdk-x5`, `rdk-x3`, `rdk-x3-module`, `rdk-s100`)
- Modify: `src/parts/catalog.test.ts` (delete `PENDING_POWER`), the snapshot, `docs/rulings-2026-11-02.md`

**Interfaces:**
- Produces: `typicalMa` on every board `drawMa` pin (board running a typical program, no peripherals, from official documentation). `drawsFrom` on every board rail: each rail lists every pin or port line that can feed it (for the Uno's 5V: its VIN pin and its USB port's power line, if it has one; its 3.3V: its 5V). Use `linear` for linear regulators and polyfuse paths, `switching` with a sourced or estimated efficiency where the board's documentation names a switching regulator. Keep `fedFrom` unchanged.

- [ ] **Step 1: Write failing pinned-figure tests**, and delete `PENDING_POWER` and its uses.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Add the data.**
- [ ] **Step 4: Run** the catalog tests; expected PASS. Update the snapshot with `-u`; diff touches only boards.
- [ ] **Step 5: Record rulings**, `npm test && npm run build`, commit: `parts: typical draw and rail feeds for every board`.

### Task 5: The budget calculation

**Files:**
- Create: `src/tables/powerBudget.ts`
- Create: `src/tables/powerBudget.test.ts`

**Interfaces:**
- Consumes: `buildNets`, `analyzePower`, `pinKey` (`src/checks/nets.ts`); `tieGroup`, `partName`, `ma` (`src/checks/rules/shared.ts`, read-only use); `getPart`, `resolvePins`.
- Produces:
  ```ts
  export type BudgetLoad = {
    part: string;          // placed-part id
    label: string;         // "Arduino Uno R3 (Uno) VIN" or "TT gear motor (Left) via L298N (Driver) OUT1"
    typicalMa: number;
    peakMa: number;
    estimate: boolean;
  };
  export type SupplyBlock = {
    supplies: string[];    // placed-part ids; more than one = shared net
    title: string;         // "6×AA battery pack (Battery)", "USB (from the computer or a charger): Arduino Uno R3 (Uno)", or both names joined
    canGiveMa?: number;    // absent for shared blocks and supplies with no budget
    loads: BudgetLoad[];
    typicalMa: number;
    peakMa: number;
    runtimeMin?: number;   // batteries only, rounded per Global Constraints; absent when typicalMa is 0
    capacityMah?: number;
    usablePct?: number;    // 80 for 0.8
    overPeak: boolean;     // canGiveMa defined and peakMa > canGiveMa
    shared: boolean;
    loopNote: boolean;     // a cycle stopped the walk somewhere under this block
    estimate: boolean;     // any figure on any path is an estimate
  };
  export function powerBudget(design: Design): SupplyBlock[];
  export function runtimeText(minutes: number): string; // "about 45 min", "about 3 h 40 min"
  ```

The walk (steps 1–8 of the spec's "How the budget is computed") is the algorithm to implement; follow it exactly. Points the spec leaves to code:
- Supplies are found from `analyzePower(...).netVolts`: each net's `sources` are its live source pins. A setting-powered board is a root only when none of its `powersPart` feed pins sits on a net whose live sources include a pin of another part. Its own draw is listed as a load ("Arduino Uno R3 (Uno) itself"), the largest `typicalMa`/`drawMa` among its feed pins; its "can give" is the `maxCurrentMa` of its highest-volt live source pin with no `fedFrom`.
- Entering part P through pin X, follow every output O of P with `X ∈ O.drawsFrom.pins`, then every output listing O, transitively, with the visited set.
- Switching conversion: `in = out × Vout / (Vin × efficiency)`, with `Vout` and `Vin` from `netVolts` of the output and input nets. If either voltage is missing or `Vin <= 0`, use `in = out` and mark the load estimate.
- `runtimeMin = round(capacityMah × usableFraction / typicalMa × 60)` to 5 min under 60, else to 10 min.

- [ ] **Step 1: Write the failing tests**, building designs with `builder()` from `src/checks/testing.ts` and real catalog parts. Expected numbers are computed in the test from the catalog figures (read via `getPart(...)` and `resolvePins`), never hard-coded copies of them:
  - `a battery feeding one load`: 4×AA → HC-SR04 VCC/GND. One block, one load, `typicalMa` equals the HC-SR04 typical, `canGiveMa` equals the pack budget, `runtimeMin` computed from the default capacity.
  - `a load via a board's 5V rail`: 6×AA → Uno VIN, HC-SR04 on Uno 5V. Loads are the Uno's own VIN draw and "HC-SR04 … via Arduino Uno R3 … 5V".
  - `motors through an L298N`, `motors through a TB6612FNG`: each motor appears once, labelled via the driver.
  - `a motor on both outputs of one channel counts once`.
  - `a load behind an LM2596`: 2S LiPo → LM2596 (out 5 V) → HC-SR04; the battery-side typical equals `hc × 5 / (7.4 × efficiency)` within 0.01.
  - `an LM2596 whose input has no voltage` (Review Focus 2): no NaN or Infinity anywhere in the result.
  - `two supplies on one net`: one block, `shared: true`, `canGiveMa` undefined, no runtime.
  - `no supply`: `powerBudget(design)` returns `[]`.
  - `a supply with nothing wired` (Review Focus 1): one block, `loads: []`, `typicalMa: 0`, `runtimeMin` undefined.
  - `an unpowered part is left out`.
  - `a USB-powered board is its own supply; fed from a battery it is a load`.
  - `peak over what the pack gives sets overPeak`.
  - `any estimate on the path marks the block estimate`.
  - `a wiring loop stops the walk and sets loopNote` (battery → Uno VIN, Uno 5V → LM2596 IN+, LM2596 OUT+ set to 9 V → Uno VIN: the walk comes back to the Uno), and the call returns.
  - `runtimeText`: `45 → "about 45 min"`, `220 → "about 3 h 40 min"`, `60 → "about 1 h"`.
  - `warnings are unchanged`: `runChecks` on each test design deep-equals its result before `powerBudget` is called and after.
- [ ] **Step 2: Run** `npx vitest run src/tables/powerBudget.test.ts`; expected FAIL (module missing).
- [ ] **Step 3: Implement** `powerBudget` and `runtimeText`.
- [ ] **Step 4: Run**; expected PASS.
- [ ] **Step 5: `npm test && npm run build`**, commit: `tables: the power budget per supply`.

### Task 6: The Power tab

**Files:**
- Create: `src/ui/PowerBudget.tsx`
- Modify: `src/ui/BottomPanel.tsx`, `src/styles.css`
- Modify: `src/ui/panels.test.tsx`

**Interfaces:**
- Consumes: `powerBudget`, `runtimeText`, `SupplyBlock` (Task 5).
- Produces: `export function PowerBudget(p: { design: Design }): JSX.Element`, rendering one `<section aria-label={block.title}>` per block, and the empty-state line.

Copy (exact, from the spec):
- Empty: "Add a battery or power supply to see the power budget."
- Runtime: "Runs {runtimeText} at typical draw ({capacity} mAh, {usablePct}% usable)."
- Over peak: "If everything starts or stalls at once, this can need more than the pack gives, which can reset the board." (use "supply" in place of "pack" for non-batteries).
- Shared: "Shared, can't tell how they split."
- Loop: "Part of this supply's load couldn't be followed (a loop in the wiring)."
- Estimate marker: figures from an estimate get "*", with a "* estimate" footnote under the block. Totals and "can give" are formatted with `ma()`; runtime is always shown for batteries with a nonzero typical total.

- [ ] **Step 1: Write failing tests** in `panels.test.tsx`:
  - `the Power tab lists the supply and its loads` for the obstacle car (`obstacleCar()`), at narrow width: click the "Power" tab and find the pack's section, both motors, and a "Runs about" line.
  - `arrow keys move across three tabs`: from "Pin table", ArrowRight twice selects "Power"; End selects "Power"; ArrowRight from "Power" wraps to "Pin table".
  - `the empty state` for a new design.
  - `a shared link shows the Power view` (render with `readOnly`).
  - `wide screens show the Power view` (`window.innerWidth` above 1100): a region named "Power" is present.
  - `the budget is computed once per design` (Review Focus 4): spy on `powerBudget` (`vi.spyOn` on the module namespace), re-render twice with the same design object, expect one call.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement** `PowerBudget.tsx` (memoised with `useMemo(() => powerBudget(design), [design])`) and add `{ id: "power", label: "Power" }` to `TABS` in `BottomPanel.tsx`. On wide screens add a third column `<section aria-label="Power">` with an `h2` "Power". If three columns are too cramped at 1100 px, put Parts list and Power as tabs in the right-hand column instead (spec allows either); the tests above must pass either way. Update the panel's `aria-label` to "Pin table, parts list and power".
- [ ] **Step 4: Run**; expected PASS. Start `npm run dev` and look at the obstacle car's Power view at 1280 px and 390 px widths; fix anything unreadable.
- [ ] **Step 5: `npm test && npm run build`**, commit: `ui: a Power tab in the bottom panel`.

### Task 7: Summary export, example check and docs

**Files:**
- Modify: `src/export/summary.ts`, `src/export/export.test.ts`
- Modify: `src/examples/obstacleCar.test.ts`
- Modify: `README.md`, `CHANGELOG.md`

**Interfaces:**
- Consumes: `powerBudget`, `runtimeText` (Task 5); `esc` (`summary.ts`).

- [ ] **Step 1: Write failing tests**:
  - `export.test.ts`: `the summary has a Power section` (an `<h2>Power</h2>` after "Parts list" and before "Warnings", listing the obstacle car's pack and a "Runs about" line); `power section escapes part names` (Review Focus 5: rename a motor to `<b>&</b>` and expect `&lt;b&gt;&amp;&lt;/b&gt;` in the output and no `<b>&</b>`).
  - `obstacleCar.test.ts`: `the power budget has one supply with every part`: one block whose supplies are the 6×AA pack, with loads for the Uno, the HC-SR04 (via the Uno's 5V), the L298N and each TT motor once (via the L298N); `runChecks(obstacleCar())` is still `[]`.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement** the summary section with the same copy as Task 6, as a table per block (Load, Typical, Peak) with the supply as a caption.
- [ ] **Step 4: Run**; expected PASS.
- [ ] **Step 5: Docs.** README: add a "Power budget" paragraph after the checks section saying what it shows, that runtime assumes everything runs all the time, and that it never adds warnings. CHANGELOG: an "Unreleased" section listing the Power view, typical draws, the battery capacity setting and the summary section.
- [ ] **Step 6: `npm test && npm run build && python3 ops/test-release.py`**, commit: `export: power budget in the summary, the example's budget checked, and docs`.
