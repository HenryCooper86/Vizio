# Vizio for makers: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the old mobility app with a small browser app where a maker designs a robot's wiring with real pins, gets plain-language warnings, and leaves with a pin table, parts list, exports and a share link.

**Architecture:** One React app with no server. The core is pure TypeScript and fully unit-tested: part data (`src/parts`), the design document and its commands (`src/design`), net/power analysis plus warning rules (`src/checks`), and derived tables (`src/tables`). The UI (`src/ui`) only renders that core and dispatches commands. One SVG diagram component draws both the screen and the exports.

**Tech stack:** React 19, TypeScript, Vite, Vitest + Testing Library + jsdom, zod (validation), lucide-react (icons). The versions already in `package.json` stay. Remove every other runtime dependency.

**Spec:** `docs/superpowers/specs/2026-11-02-vizio-maker-design.md`. Read it before starting any task. It holds the why, and this plan doesn't repeat it.

## Global constraints

- Browser-only static site. No server, accounts, analytics or network calls at runtime.
- Node.js 22.12+ (as before). `npm test`, `npm run build` must pass at the end of every task.
- Runtime dependencies are limited to: `react`, `react-dom`, `zod`, `lucide-react`. Adding any other needs a note in the task's commit message explaining why.
- No 3D, physics, AI, vehicles, review reports, revisions or uploads. If a task seems to need one, stop and ask.
- Copy is plain, short, sentence case. Warnings: what's wrong (one sentence naming parts and pins) → why it matters (one sentence) → how to fix (concrete). Use "about"/"may" when a figure is an estimate.
- Wire colors by type: power red, ground dark (black/near-black), signal green, each also distinguished by a line style or label so they don't depend on color alone.
- Prices: USD, labelled "approx.", user-overridable per part type.
- Warnings never block an action. The warnings list footer reads: "These checks catch common mistakes. They don't guarantee a design is safe."
- Every voltage/current figure a rule uses has a source URL, and `estimate: true` when not from a reliable source.
- Storage keys start with `vizio-maker-v1:`. Never read, migrate or delete the old app's storage.
- Share fragments start with `#d=`. Old-app fragments (`#c=`) show: "This link was made with an older version of Vizio that's no longer available."
- Desktop/laptop first. At 390 px width a shared design is readable (diagram, pin table, parts list), with no horizontal page scroll.
- All controls have accessible names and visible keyboard focus. Some keyboard path exists to connect two pins.

## Review focus

The tests named below are added to the task that owns the code:

1. **Damaged, tampered or oversized share links and JSON imports** (unknown part type, a wire to a pin that doesn't exist, duplicate IDs, wrong schema version, invalid base64). Expect a friendly message, nothing saved, no crash. Tests: Task 5 `parseDesign rejects …`, Task 12 `decodeShare rejects …`.
2. **Browser storage unavailable or full** (private mode, quota exceeded, `localStorage` throwing). Expect a visible "Couldn't save", the design kept in memory, JSON export still working. Test: Task 11 `reports failure when storage throws`.
3. **Names containing markup, formulas or huge text** (a shared link from a friend, `<script>`, `=HYPERLINK(...)`, 10,000 characters). Expect text rendered as text everywhere, SVG/summary export escaped, CSV cells neutralized, names capped at 60 characters. Tests: Task 5 `renamePart caps length`, Task 13 `csv neutralizes formulas`, `svg escapes names`.
4. **Degenerate wiring gestures** (a pin to itself, to another pin on the same part when that makes no sense, a duplicate of an existing wire, dropping on empty space). Expect a no-op with no history entry. Same-part wires are allowed, since a part may need a jumper wire between its own pins. Test: Task 5 `addWire ignores self and duplicates`.
5. **Price input that isn't a valid price** (empty, negative, `abc`, `1e9`). Expect empty to restore the catalog price, invalid input rejected with the previous value kept, and a cap of $10,000. Test: Task 5 `setPrice validates`.

---

## File structure

```
src/
  main.tsx, App.tsx, styles.css
  parts/
    types.ts             PartDef, PinDef, PinKind, SettingDef, Figure, resolvePins
    catalog.ts           registry: CATALOG, getPart, CATEGORIES, searchParts
    defs/*.ts            one file per part (arduino-uno.ts, esp32-devkitc.ts, …)
    catalog.test.ts      data integrity + known-facts tests
  design/
    types.ts             Design, PlacedPart, Wire, PinRef
    schema.ts            parseDesign (zod), newDesign
    commands.ts          pure Design -> Design commands
    history.ts           undo/redo (ported pattern)
    *.test.ts
  checks/
    nets.ts              buildNets, analyzePower
    rules/*.ts           one file per rule
    index.ts             runChecks
    *.test.ts
  tables/
    pinTable.ts, partsList.ts, *.test.ts
  examples/
    obstacleCar.ts, obstacleCar.test.ts
  storage/
    store.ts, store.test.ts
  share/
    base64url.ts (ported), share.ts, share.test.ts
  export/
    csv.ts, diagramSvg.ts, png.ts, summary.ts, json.ts, *.test.ts
  ui/
    useDesign.ts         history + autosave + selection state hook
    TopBar.tsx, Library.tsx, Diagram.tsx, PartBox.tsx, WireView.tsx,
    SelectionCard.tsx, BottomPanel.tsx, PinTable.tsx, PartsList.tsx,
    WarningsPanel.tsx, DesignsDialog.tsx, ShareBanner.tsx, ExportMenu.tsx
    layout.ts            part box geometry (pin positions) shared with export
    *.test.tsx
ops/
  deploy-lightsail.sh, nginx-vizio.conf, test-release.py, README.md (static-only)
```

---

### Task 1: Clean start

**Files:**
- Delete: everything under `src/`, `server/`, `shared/`, `scripts/`, `docs/` except `docs/superpowers/specs/2026-11-02-vizio-maker-design.md` and `docs/superpowers/plans/2026-11-02-vizio-maker.md`. Delete `ops/vizio-ai.service`.
- Rewrite: `package.json`, `vite.config.ts`, `index.html`, `README.md` (stub), `THIRD_PARTY_NOTICES.md`
- Create: `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/test/setup.ts`, `src/App.test.tsx`

**Interfaces:**
- Produces: `npm run dev|build|test|preview` scripts. `App` default export.

- [ ] **Step 1: Tag the old app.** Run `git tag v0-mobility 1b4f8ae` (the last old-app commit on `main`). Verify with `git show -s --format=%s v0-mobility`, which should print `Record engineering handoff deployment`. Don't push.
- [ ] **Step 2: Delete the old code and docs** as listed. Remove the `ai:serve`/`test:server` scripts. Remove dependencies other than `react`, `react-dom`, `zod`, `lucide-react`, and dev dependencies other than `@testing-library/*`, `@types/node`, `@types/react*`, `@vitejs/plugin-react`, `jsdom`, `prettier`, `typescript`, `vite`, `vitest`. Bump `version` to `1.0.0-dev`. In `vite.config.ts`, drop the `/api/ai` proxy and `server/**` exclude, and keep the third-party-notices plugin. Rewrite `THIRD_PARTY_NOTICES.md` for the remaining runtime dependencies only (license text from each package's `node_modules/*/LICENSE`).
- [ ] **Step 3: Write the failing test** `src/App.test.tsx`: `render(<App />)` shows a heading or landmark with accessible name `Vizio`.
- [ ] **Step 4:** Run `npm install && npx vitest run src/App.test.tsx`. Expect FAIL (no App).
- [ ] **Step 5:** Create a minimal `App`, `main.tsx` and `styles.css`. Define color tokens from the spec's original palette (canvas `#F3F6F8`, panels `#FFFFFF`, text `#263746`, muted `#617583`, accent `#246BCE`, warning `#E48937`). Update `index.html`: title `Vizio — Plan your robot's wiring`, description "Plan a robot's parts and wiring with real pins, catch mistakes, and share the design by link."
- [ ] **Step 6:** Run `npm test && npm run build`. Expect PASS with no reference to `three`, `rapier` or `pdfjs` in `dist/`.
- [ ] **Step 7: Commit** `chore: clean start for Vizio maker app (old app tagged v0-mobility)`.

---

### Task 2: Part data model and Arduino Uno

**Files:**
- Create: `src/parts/types.ts`, `src/parts/defs/arduino-uno.ts`, `src/parts/catalog.ts`, `src/parts/catalog.test.ts`

**Interfaces:**
- Produces (exact):

```ts
export type Figure = { value: number; source: string; estimate?: boolean };
export type Capability =
  | "out" | "pwm" | "analog" | "i2c-sda" | "i2c-scl" | "uart-tx" | "uart-rx";
export type PinKind =
  | "ground"
  | "power-out"   // supplies power while its part is powered (regulator OUT, battery +, Uno 3.3V)
  | "power-rail"  // supplies power if the part is powered some other way, otherwise it can power the part (Uno 5V, ESP32 5V/3V3, Pi 5V)
  | "power-in"    // consumes power (sensor VCC, servo V+, Uno VIN, driver VS)
  | "io"          // general-purpose board pin (direction unknown)
  | "input"       // a part's signal input (driver IN1, servo signal, Trig)
  | "output"      // a part's signal output (Echo, IR DO)
  | "shifted"     // level-shifter channel side; level follows its rail
  | "motor-out"   // driver output terminal
  | "motor-in"    // motor terminal
  | "reserved";   // exposed but not for user wiring (ESP32 flash pins, RESET, AREF…)
export type PinDef = {
  id: string;                 // stable across all settings
  label: string;              // as printed on the board: "D9", "5V", "IN1", "Trig"
  kind: PinKind;
  group: string;              // layout grouping, e.g. "digital", "power", "analog"
  side: "left" | "right" | "top" | "bottom";
  caps?: Capability[];        // io pins
  logic?: Figure | { followsPin: string }; // io/input/output/shifted level in volts
  tolerant5V?: boolean;       // io/input: accepts 5 V signals
  volts?: Figure;             // power-out/power-rail nominal
  maxVolts?: Figure;          // power-out max (e.g. LiPo full 8.4 V)
  maxCurrentMa?: Figure;      // power-out/power-rail budget; io per-pin limit
  minInVolts?: Figure;        // power-in/power-rail accepted range
  maxInVolts?: Figure;
  drawMa?: Figure;            // power-in worst-case draw (stall/peak)
  powersPart?: boolean;       // power-in/power-rail: feeding it powers the whole part
  required?: boolean;         // must be connected for the part to work (rule 7)
  needs?: Capability[];       // input: capabilities the connected board pin must have
};
export type SettingDef =
  | { id: string; label: string; type: "boolean"; default: boolean; help: string }
  | { id: string; label: string; type: "number"; default: number; min: number; max: number; step: number; unit: string; help: string }
  | { id: string; label: string; type: "choice"; default: string; options: { value: string; label: string }[]; help: string };
export type SettingValues = Record<string, boolean | number | string>;
export type Category = "Boards" | "Motors" | "Drivers" | "Sensors" | "Power" | "Helpers";
export type PartDef = {
  id: string;                 // "arduino-uno-r3"
  name: string;               // "Arduino Uno R3"
  category: Category;
  description: string;        // states the exact variant
  keywords: string[];         // search aliases
  priceUsd: number;           // approx typical
  sources: string[];          // all URLs used
  settings?: SettingDef[];
  ties?: string[][];          // pin ids internally connected (e.g. all GND pins)
  pins: PinDef[] | ((s: SettingValues) => PinDef[]);
  alwaysPowered?: boolean;    // batteries
  poweredBySetting?: string;  // boolean setting id that powers the part (USB)
};
export function resolvePins(part: PartDef, settings: SettingValues): PinDef[]; // fills defaults
export function defaultSettings(part: PartDef): SettingValues;
// catalog.ts
export const CATALOG: PartDef[];
export function getPart(id: string): PartDef | undefined;
export function searchParts(query: string): PartDef[]; // name + keywords, case-insensitive, all words must match
```

- [ ] **Step 1: Write failing tests** in `catalog.test.ts`. Write them as checks over every part so later parts are covered automatically:
  - `every part has unique id and unique pin ids` (for every settings combination: booleans both ways, choices each option, numbers default).
  - `pin ids are identical across settings`.
  - `every figure has an http(s) source listed in part.sources`.
  - `ties reference existing pins`. `followsPin references an existing pin`.
  - `every io pin has logic and tolerant5V defined`.
  - `uno facts`: PWM caps on exactly D3, D5, D6, D9, D10, D11. I²C SDA on A4, SCL on A5. UART RX on D0, TX on D1. All io `tolerant5V: true` with logic 5. VIN is `power-in` with `powersPart`. 5V is `power-rail`. 3.3V is `power-out`. Every GND is tied. `poweredBySetting: "usb"` with default `true`.
  - `searchParts("ultrasonic")` returns HC-SR04 once it exists (skip until Task 3, marked `it.todo` here).
- [ ] **Step 2:** Run `npx vitest run src/parts`. Expect FAIL.
- [ ] **Step 3:** Implement the types, `resolvePins`, `defaultSettings` and the catalog registry. Write `arduino-uno.ts` from the official Arduino Uno R3 pinout and datasheet (docs.arduino.cc). It includes every header pin (D0–D13, A0–A5, IOREF, RESET, 3.3V, 5V, GND×3, VIN, AREF), with `RESET`/`AREF`/`IOREF` as `reserved`. Settings: `usb` boolean "Powered by USB", default true, help "Turn off when the board runs from a battery or the VIN pin." Figures to look up and source: io per-pin current limit, 5V budget when on USB, 5V budget when on VIN (regulator), 3.3V budget, VIN accepted range. Mark as `estimate` any figure not printed in an official document.
- [ ] **Step 4:** Run `npx vitest run src/parts`. Expect PASS.
- [ ] **Step 5: Commit** `feat: part data model with Arduino Uno R3`.

---

### Task 3: Remaining parts

**Files:**
- Create: `src/parts/defs/` → `esp32-devkitc.ts`, `raspberry-pi-5.ts`, `tt-gear-motor.ts`, `sg90.ts`, `mg996r.ts`, `l298n.ts`, `tb6612fng.ts`, `hc-sr04.ts`, `tcrt5000.ts`, `mpu6050-gy521.ts`, `aa-pack-4.ts`, `aa-pack-6.ts`, `lipo-2s.ts`, `lm2596.ts`, `level-shifter-bss138.ts`
- Modify: `src/parts/catalog.ts` (register), `src/parts/catalog.test.ts` (facts)

**Interfaces:**
- Consumes: Task 2 types. Produces: these catalog ids, which later tasks reference exactly: `esp32-devkitc`, `raspberry-pi-5`, `tt-gear-motor`, `sg90`, `mg996r`, `l298n`, `tb6612fng`, `hc-sr04`, `tcrt5000`, `mpu6050-gy521`, `aa-pack-4`, `aa-pack-6`, `lipo-2s`, `lm2596`, `level-shifter-bss138`.

Settings (exact ids, from the spec):
- ESP32, Pi 5: `usb` boolean "Powered by USB", default true. (For the Pi, help text mentions USB-C.)
- L298N: `reg5v` boolean "5V regulator jumper fitted", default true. When true, `5V` is `power-out` (live only while `+12V` ≤ 12 V). When false, it's `power-in`. `enJumpers` boolean "ENA/ENB jumpers fitted", default true. When true, ENA/ENB aren't required. When false, they're `required` with `needs: ["pwm"]`.
- LM2596: `outVolts` number "Output voltage", default 5.0, min 1.25, max 35, step 0.1, unit "V".
- AA packs: `cells` choice "Cell type", `alkaline` (1.5 V, default) | `nimh` (1.2 V). Pack voltage = cells × cell volts.

- [ ] **Step 1: Write failing facts tests** for each part. Required facts:
  - ESP32: GPIO34, 35, 36 (VP), 39 (VN) lack `out`. All io `tolerant5V: false`, logic 3.3. GPIO6–11 are `reserved`. GPIO21 has `i2c-sda`, GPIO22 has `i2c-scl`. Every output-capable GPIO has `pwm`.
  - Pi 5: header pins 1–40 all present, with labels showing both the physical number and the GPIO name ("GPIO18 (pin 12)"). GPIO2 `i2c-sda`, GPIO3 `i2c-scl`. Hardware `pwm` on exactly GPIO12, 13, 18, 19. GPIO14 `uart-tx`, GPIO15 `uart-rx`. All io 3.3 V, not 5 V tolerant. GND on physical pins 6, 9, 14, 20, 25, 30, 34, 39, all tied.
  - HC-SR04: `Echo` is `output` with `logic: { followsPin: "vcc" }`. `Trig` is `input`, `required`. `VCC` is `power-in`, `required`, `minInVolts` and `maxInVolts` set.
  - SG90 and MG996R: `signal` input with `needs: ["pwm"]`, `required`. `drawMa` is the stall figure.
  - TT motor: two `motor-in` pins, both `required`.
  - L298N, both jumper settings: pin ids unchanged. `5V` kind flips as above. `OUT1..OUT4` are `motor-out`.
  - TCRT5000: `DO` output `followsPin: "vcc"`. `AO` output.
  - GY-521: `SDA` input `needs: ["i2c-sda"]`, `SCL` input `needs: ["i2c-scl"]`, logic 3.3 (onboard pull-ups).
  - Level shifter: `HV1..4` and `LV1..4` are `shifted`, following `HV` and `LV` respectively. Both GND pins tied.
  - Batteries: `alwaysPowered`. `+` is `power-out`. 4×AA alkaline is 6.0 V and NiMH 4.8 V. 6×AA alkaline is 9.0 V. 2S LiPo is 7.4 V nominal, `maxVolts` 8.4.
  - Un-todo the `searchParts("ultrasonic")` test. Also `searchParts("motor driver")` returns L298N and TB6612FNG.
- [ ] **Step 2:** Run the tests. Expect FAIL.
- [ ] **Step 3:** Write each part file from its sources, following the spec's source rules (per-figure source, `estimate` where needed, the most common variant named in `description`). Use approximate USD prices from typical hobby retail and set `keywords`.
- [ ] **Step 4:** Run the tests. Expect PASS.
- [ ] **Step 5: Commit** `feat: add maker parts catalog`.

---

### Task 4: Independent pin-data review

Not code. A fresh reviewer (subagent or person) who didn't write Tasks 2–3 checks `arduino-uno.ts`, `esp32-devkitc.ts`, `raspberry-pi-5.ts` and `l298n.ts` pin by pin, and every figure in all parts, against the recorded sources.

- [ ] **Step 1:** Dispatch the reviewer with the spec's "Where the numbers come from" section and the four files. They report each mismatch as `file:pin — recorded vs source`.
- [ ] **Step 2:** Fix each confirmed mismatch, adding a facts test for it to `catalog.test.ts`.
- [ ] **Step 3:** Run `npx vitest run src/parts`. Expect PASS. **Commit** `fix: correct pin data from review` (skip if nothing changed, and note "review clean" in the task log).

---

### Task 5: Design document, commands and history

**Files:**
- Create: `src/design/types.ts`, `schema.ts`, `commands.ts`, `history.ts`, `commands.test.ts`, `schema.test.ts`, `history.test.ts`

**Interfaces:**
- Consumes: `getPart`, `resolvePins`, `defaultSettings`.
- Produces:

```ts
export type PinRef = { part: string; pin: string };      // placed-part id + pin id
export type Wire = { id: string; a: PinRef; b: PinRef };
export type PlacedPart = { id: string; type: string; name: string; x: number; y: number; settings: SettingValues };
export type Design = {
  schema: 1; id: string; name: string; createdAt: string; updatedAt: string;
  parts: PlacedPart[]; wires: Wire[]; prices: Record<string, number>; // by part type
};
export const NAME_MAX = 60;
export const PRICE_MAX = 10_000;
// schema.ts
export function newDesign(name?: string): Design;                // name default "Untitled robot"
export function parseDesign(raw: unknown): Design;               // throws Error with a friendly message
// commands.ts — all pure; return the same object when nothing changes
export function addPart(d: Design, type: string, at: { x: number; y: number }): { design: Design; partId: string };
export function movePart(d: Design, partId: string, to: { x: number; y: number }): Design;
export function renamePart(d: Design, partId: string, name: string): Design;
export function renameDesign(d: Design, name: string): Design;
export function duplicatePart(d: Design, partId: string): { design: Design; partId: string };
export function deletePart(d: Design, partId: string): Design;    // also removes its wires
export function addWire(d: Design, a: PinRef, b: PinRef): { design: Design; wireId: string | null };
export function deleteWire(d: Design, wireId: string): Design;
export function setSetting(d: Design, partId: string, key: string, value: boolean | number | string): Design;
export function setPrice(d: Design, type: string, input: string): { design: Design; error: string | null };
// history.ts — port of old src/editor/history.ts (git show v0-mobility:src/editor/history.ts)
export type History = { past: Design[]; present: Design; future: Design[] };
export function createHistory(d: Design): History;
export function record(h: History, d: Design): History; // limit 100
export function undo(h: History): History;
export function redo(h: History): History;
```

Names default to the catalog name. A second copy of the same type gets a number ("TT gear motor 2"). Duplicates are offset +24/+24 and don't copy wires.

- [ ] **Step 1: Write failing tests:**
  - `addPart uses catalog defaults` (settings equal `defaultSettings`, name = part name).
  - `second part of same type is numbered`.
  - `deletePart removes its wires`.
  - `addWire ignores self and duplicates`: the same `PinRef` twice gives `wireId: null` and the same object. A→B when B→A exists gives null. A non-existent pin gives null.
  - `addWire allows two wires on one pin` (GND fan-out).
  - `renamePart caps length`: 100 chars becomes 60. Whitespace-only is ignored.
  - `setPrice validates`: `""` deletes the override. `"12.5"` sets 12.5. `"-1"`, `"abc"` and `"20000"` return an error and leave the design unchanged.
  - `setSetting rejects unknown keys and wrong types`.
  - `parseDesign rejects …`, one case each: unknown part type, wire to an unknown pin, duplicate part ids, duplicate wire ids, `schema: 2`, non-finite x, a name over 60 characters (cap rather than reject). Unknown settings keys are dropped.
  - `parseDesign round-trips a design`.
  - History: undo/redo restores. `record` with the same object is a no-op. Past is capped at 100.
- [ ] **Step 2:** Run. Expect FAIL.
- [ ] **Step 3:** Implement with zod. IDs come from `crypto.randomUUID()`.
- [ ] **Step 4:** Run. Expect PASS.
- [ ] **Step 5: Commit** `feat: design document, commands and history`.

---

### Task 6: Nets and power analysis

**Files:**
- Create: `src/checks/nets.ts`, `src/checks/nets.test.ts`

**Interfaces:**
- Consumes: `Design`, `getPart`, `resolvePins`.
- Produces:

```ts
export type NetPin = { ref: PinRef; def: PinDef; partType: string };
export type Net = { id: string; pins: NetPin[]; wireIds: string[] };
export type PowerState = {
  poweredParts: Set<string>;                       // placed-part ids
  netVolts: Map<string, { volts: number; maxVolts: number; estimate: boolean; sources: NetPin[] }>;
  levels: Map<string, number>;                    // resolved logic level per pin key `${part}:${pin}`
};
export function pinKey(r: PinRef): string;
export function buildNets(d: Design): Net[];      // union-find over wires + part ties; unconnected pins are not nets
export function analyzePower(d: Design, nets: Net[]): PowerState;
```

`analyzePower` algorithm (fixed point, at most `parts.length + 1` passes):
1. A part is powered if it's `alwaysPowered`, or its `poweredBySetting` is true, or one of its `powersPart` pins (`power-in`/`power-rail`) sits on a net that has a live source.
2. A pin is a live source if it's `power-out` or `power-rail` on a powered part, **except** a `power-rail` whose part is powered *only* through that same rail (then it's a sink).
3. Special case for L298N: `5V` is a live source only if `reg5v` is true and the `+12V` net's `maxVolts` ≤ 12.
4. Net voltage comes from its live sources. LM2596's OUT+ uses `outVolts`. AA packs use cells × cell volts.
5. `followsPin` levels resolve to the voltage of the net on the followed pin (unresolved: no level).

- [ ] **Step 1: Write failing tests:**
  - `ties join GND pins`: two Uno GND pins wired to different parts end up on one net.
  - `usb-powered uno rail is a source`.
  - `uno with usb off is unpowered until VIN gets 9V`.
  - `uno 5V fed from external 5V powers the uno and is a sink`.
  - `L298N 5V is a source only with jumper and ≤12V supply`: 2S LiPo on `+12V` yes. An LM2596 set to 14 V on `+12V` no (the test only exercises the 12 V threshold, not whether that supply chain is realistic). Jumper removed, no.
  - `HC-SR04 echo level follows its VCC net` (5 V on the Uno 5V, 3.3 V on the ESP32 3V3).
  - `level shifter LV side resolves to LV rail`.
- [ ] **Step 2:** Run. Expect FAIL. **Step 3:** Implement. **Step 4:** Run. Expect PASS.
- [ ] **Step 5: Commit** `feat: build nets and resolve power`.

---

### Task 7: Signal warning rules (1, 2, 6, 8)

**Files:**
- Create: `src/checks/types.ts`, `src/checks/rules/motorOnPin.ts`, `voltageMismatch.ts`, `outputsFighting.ts`, `pinCapability.ts`, `src/checks/index.ts`, `src/checks/signal.test.ts`

**Interfaces:**
- Consumes: `buildNets`, `analyzePower`, `getPart`.
- Produces:

```ts
export type Warning = {
  id: string;            // stable: `${rule}:${sorted target keys}`
  rule: "motor-on-pin" | "voltage-mismatch" | "power-wrong-place" | "too-much-current"
      | "missing-ground" | "outputs-fighting" | "unfinished" | "pin-capability";
  severity: "problem" | "todo";   // only "unfinished" is "todo"
  what: string; why: string; fix: string;
  parts: string[]; wires: string[]; estimate: boolean;
};
export type Rule = (ctx: { design: Design; nets: Net[]; power: PowerState }) => Warning[];
export function runChecks(d: Design): Warning[]; // problems first, then todos; stable order
```

Each test asserts the rule fires, plus a key substring in `what` and `fix`. Text must name the placed-part names and pin labels.

- [ ] **Step 1: Write failing tests:**
  - motor-on-pin: TT motor `M+` wired to Uno D5 gives one problem. `fix` contains "motor driver" and "L298N". Through an L298N OUT1, nothing.
  - voltage-mismatch: HC-SR04 on Uno 5V, Echo → ESP32 GPIO18 gives a problem whose `fix` contains "level shifter". The same through a level shifter (HV1/LV1 with HV=5V, LV=3V3) gives none. Echo → Uno D12 gives none.
  - outputs-fighting: two HC-SR04 Echo pins on one net give a problem.
  - pin-capability: SG90 signal on Uno D4 gives a problem whose `fix` names a PWM pin, such as "D3, D5, D6, D9, D10 or D11". On D9, none. Any wire to ESP32 GPIO34 from an `input` gives a problem ("input-only"). GY-521 SDA on Uno D2 gives a problem naming A4.
  - `no warnings for an empty design`.
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Run, expect PASS.
- [ ] **Step 5: Commit** `feat: signal wiring warnings`.

---

### Task 8: Power warning rules (3, 4, 5, 7)

**Files:**
- Create: `src/checks/rules/powerWrongPlace.ts`, `tooMuchCurrent.ts`, `missingGround.ts`, `unfinished.ts`, `src/checks/power.test.ts`
- Modify: `src/checks/index.ts` (register)

Rule details:
- **power-wrong-place:** a source's `maxVolts` (or `volts`) above a `power-in`/`power-rail` `maxInVolts` on the same net. A live source on a net with an `io`/`input` pin. Two live sources of different voltage on one net.
- **too-much-current:** on each net with exactly one live source that has `maxCurrentMa`, the sum of `drawMa` over its `power-in` pins exceeds it. Text: "can draw up to N mA", and "about" if any figure is an estimate.
- **missing-ground:** for each pair of parts joined by a signal net (io/input/output/shifted), the parts' ground pins share no net. Batteries count through their `−`.
- **unfinished (todo):** a `required` pin with no wire, or a part with `powersPart` pins that is unpowered. One todo per part listing its missing pins ("HC-SR04 still needs: VCC, GND, Echo").

- [ ] **Step 1: Write failing tests:**
  - 2S LiPo `+` → Uno 5V gives power-wrong-place. LiPo → VIN gives none.
  - battery `+` → Uno D3 gives power-wrong-place.
  - two SG90s on the USB-powered Uno 5V give too-much-current (the threshold comes from the data; if the data says otherwise, fix the test to match the data, per the spec). One MG996R gives too-much-current.
  - Uno (USB) → L298N IN1 with L298N GND only wired to its battery gives missing-ground. Adding Uno GND → battery `−` clears it.
  - lone HC-SR04 gives one todo listing VCC, GND, Trig, Echo, and no problems.
  - ESP32 with `usb` off and nothing on 5V/3V3 gives a todo "has no power".
- [ ] **Step 2:** Run, expect FAIL. **Step 3:** Implement. **Step 4:** Run, expect PASS.
- [ ] **Step 5: Commit** `feat: power and ground warnings`.

---

### Task 9: Pin table and parts list

**Files:**
- Create: `src/tables/pinTable.ts`, `src/tables/partsList.ts`, `src/tables/tables.test.ts`

**Interfaces:**

```ts
export type WireType = "power" | "ground" | "signal";
export function wireType(d: Design, w: Wire): WireType; // ground if either end is ground; power if either end is power-*; else signal
export type PinRow = { wireId: string; from: string; to: string; type: WireType }; // "Arduino Uno R3 · D5"
export function pinTable(d: Design): PinRow[];
export function freePins(d: Design): { part: string; pins: string[] }[]; // boards only, io pins with no wire
export type PartRow = { type: string; name: string; qty: number; unitUsd: number; lineUsd: number; overridden: boolean };
export function partsList(d: Design): { rows: PartRow[]; totalUsd: number };
```

Pin-table order: rows touching a board come first, grouped by board in design order and sorted by the board pin's order in its `PinDef[]`. The board end always goes in `from`. Other rows follow, ordered by `from` text. Parts-list rows follow catalog order.

- [ ] **Step 1: Write failing tests:** `board end is always from`, `rows sorted by board pin order`, `ground wire typed ground`, `freePins excludes reserved and wired pins`, `parts list groups quantities and applies price override`, `total sums lines` (exact numbers).
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** `feat: pin table and parts list`.

---

### Task 10: Obstacle-avoiding car example

**Files:**
- Create: `src/examples/obstacleCar.ts`, `src/examples/obstacleCar.test.ts`

**Interfaces:**
- Produces: `export function obstacleCar(): Design` (new ids each call, name "Obstacle-avoiding car").

Parts: Arduino Uno R3 (`usb` false), L298N (default jumpers), TT gear motor ×2 named "Left motor"/"Right motor", HC-SR04, 6×AA pack (alkaline). Wiring is the builder's choice within these constraints: pack `+` → L298N `+12V` and Uno `VIN`, common ground, Uno digital pins → IN1–IN4, motors on OUT1/2 and OUT3/4, HC-SR04 on Uno 5V/GND with Trig/Echo on free digital pins. Lay the parts out readably (no overlapping boxes, using `layout.ts` sizes once Task 14 exists, or fixed sizes now).

- [ ] **Step 1: Write failing tests:** `runChecks(obstacleCar())` returns `[]`. `parseDesign` round-trips it. `partsList` gives qty 2 for TT motor. `pinTable` has ≥ 12 rows.
- [ ] **Step 2–4:** fail → implement → pass. If a rule fires on wiring that is correct in the real world, fix the rule or data (with a test), never the example.
- [ ] **Step 5: Commit** `feat: obstacle-avoiding car example`.

---

### Task 11: Storage

**Files:**
- Create: `src/storage/store.ts`, `src/storage/store.test.ts`

**Interfaces:**

```ts
export type DesignSummary = { id: string; name: string; updatedAt: string };
export type SaveResult = { ok: true } | { ok: false; message: string };
export function listDesigns(storage?: Storage): DesignSummary[];   // newest first; skips unreadable records
export function loadDesign(id: string, storage?: Storage): Design | null;
export function saveDesign(d: Design, storage?: Storage): SaveResult; // sets updatedAt
export function deleteDesign(id: string, storage?: Storage): void;
export function lastOpenedId(storage?: Storage): string | null;
export function setLastOpened(id: string, storage?: Storage): void;
```

Keys: `vizio-maker-v1:index`, `vizio-maker-v1:design:<id>`, `vizio-maker-v1:last`. `storage` defaults to `localStorage`, accessed inside try/catch.

- [ ] **Step 1: Write failing tests:** `saves and lists`, `skips a corrupted record without throwing and leaves it in place`, `reports failure when storage throws` (a stub whose `setItem` throws `QuotaExceededError` gives `{ok:false}`, message "Couldn't save on this device. Export a JSON backup to keep your work."), `never touches keys outside the prefix` (pre-seed foreign keys and assert they're unchanged).
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** `feat: browser storage for designs`.

---

### Task 12: Share links

**Files:**
- Create: `src/share/base64url.ts` (port from `git show v0-mobility:src/export/base64url.ts`), `src/share/share.ts`, `src/share/share.test.ts`

**Interfaces:**

```ts
export const SHARE_PREFIX = "#d=";
export type ShareFragment = { kind: "design"; payload: string } | { kind: "legacy" } | { kind: "none" };
export function classifyFragment(hash: string): ShareFragment; // "#c=" → legacy
export async function encodeShare(d: Design, base: string): Promise<string>; // `${base}#d=z.<b64>` or `p.` fallback
export async function decodeShare(payload: string): Promise<Design>;         // throws friendly Error
export const LEGACY_LINK_MESSAGE = "This link was made with an older version of Vizio that's no longer available.";
```

Adapt the deflate-raw/inflate approach from `v0-mobility:src/export/share.ts`. The decoded design goes through `parseDesign`. `createdAt`, `updatedAt` and `id` are kept in the payload, but the read-only view never saves under them (Task 17).

- [ ] **Step 1: Write failing tests:** `round-trips the example car`, `classifies #c= as legacy`, `decodeShare rejects …` (invalid base64, valid base64 of garbage, a valid JSON design with an unknown part, schema 2), each with a message starting "This link".
- [ ] **Step 2–4:** fail → implement → pass. Also assert the example car's link is under 4,000 characters (log the actual length in the test name if it's larger, and raise this with the owner rather than silently accepting it).
- [ ] **Step 5: Commit** `feat: share links`.

---

### Task 13: Export builders

**Files:**
- Create: `src/export/csv.ts`, `src/export/json.ts`, `src/export/export.test.ts`

**Interfaces:**

```ts
export function partsListCsv(d: Design): string;   // header: Part,Quantity,Unit price (USD approx.),Line total (USD approx.)
export function pinTableCsv(d: Design): string;    // header: From,To,Type
export function designJson(d: Design): string;     // pretty, parseDesign-compatible
export function importDesignJson(text: string): Design; // parseDesign, then a fresh id so it never overwrites an existing design
```

- [ ] **Step 1: Write failing tests:** `csv neutralizes formulas` (a part named `=HYPERLINK("x")` becomes the cell `"'=HYPERLINK(""x"")"`, and the same for leading `+ - @`), `csv quotes commas and quotes`, `import gives a fresh id`, `import rejects bad json` with "This file isn't a Vizio design."
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** `feat: csv and json export`.

The SVG, PNG and printable summary come in Task 19, after the diagram exists.

---

### Task 14: App shell, state hook and parts library

**Files:**
- Create: `src/ui/useDesign.ts`, `src/ui/TopBar.tsx`, `src/ui/Library.tsx`, `src/ui/layout.ts`, `src/ui/shell.test.tsx`
- Modify: `src/App.tsx`, `src/styles.css`

**Interfaces:**

```ts
// layout.ts — single source of part-box geometry for screen and export
export type PinPos = { pin: string; x: number; y: number; side: PinDef["side"] };
export function partBox(part: PlacedPart): { width: number; height: number; pins: PinPos[] }; // pins relative to part x/y, ordered by group
// useDesign.ts
export type Selection = { kind: "part"; id: string } | { kind: "wire"; id: string } | { kind: "pin"; ref: PinRef } | null;
export function useDesign(initial: Design): {
  design: Design; history: History; selection: Selection; saveState: "saved" | "saving" | "error"; saveMessage: string | null;
  apply(next: Design): void;           // records history + debounced save (400 ms)
  preview(next: Design): void;         // live drag update without history
  commit(): void;                      // end of drag: one history entry
  undo(): void; redo(): void; select(s: Selection): void; load(d: Design): void;
  readOnly: boolean;
};
```

Layout per the spec's screen sketch: top bar (editable design name, Undo, Redo, Designs, Share, Export, save state), left library, center diagram placeholder, bottom panel placeholder. Below 760 px the library becomes a drawer opened from the top bar, and the bottom panel stacks under the diagram, with no horizontal page scroll at 390 px.

- [ ] **Step 1: Write failing tests:** `library groups by category in order Boards, Motors, Drivers, Sensors, Power, Helpers`, `search filters ("servo" shows SG90 and MG996R only)`, `clicking a part adds it` (design gains a part, Undo removes it), `Cmd/Ctrl+Z undoes, Shift+Cmd/Ctrl+Z redoes, not while typing in an input`, `save state shows "Saved on this device" then "Couldn't save" when the store fails` (inject the store).
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** `feat: app shell, parts library and design state`.

---

### Task 15: Wiring diagram rendering, pan/zoom and moving parts

**Files:**
- Create: `src/ui/Diagram.tsx`, `src/ui/PartBox.tsx`, `src/ui/WireView.tsx`, `src/ui/viewport.ts`, `src/ui/diagram.test.tsx`, `src/ui/viewport.test.ts`

**Interfaces:**

```ts
// viewport.ts — pure math
export type Viewport = { x: number; y: number; zoom: number }; // zoom 0.25–4
export function screenToCanvas(v: Viewport, p: { x: number; y: number }): { x: number; y: number };
export function zoomAt(v: Viewport, screen: { x: number; y: number }, factor: number): Viewport;
export function fitTo(bounds: { x: number; y: number; w: number; h: number }, size: { w: number; h: number }, margin?: number): Viewport;
// Diagram props
type DiagramProps = { design: Design; warnings: Warning[]; selection: Selection; highlight: { parts: string[]; wires: string[] } | null;
  readOnly: boolean; onSelect(s: Selection): void; onPreview(d: Design): void; onCommit(): void; onApply(d: Design): void };
```

`PartBox` and `WireView` are pure SVG, used again by export in Task 19. Draw wires as orthogonal or straight lines (builder's call). Color and dash come from `wireType`. Pin labels are always visible. Parts with a warning get a warning-colored outline.

- [ ] **Step 1: Write failing tests:** viewport (`zoomAt keeps the point under the cursor fixed`, `zoom clamps`, `fitTo centers`). Diagram: `renders a box per part with every non-reserved pin label` (Uno shows "D9"), `wires render with data-type`, `parts with warnings have data-warning`, `text with markup renders as text` (a part named `<b>x</b>` shows literally).
- [ ] **Step 2–4:** fail → implement (wheel zoom on pointer, drag empty space to pan, drag a part to move: `preview` during, `commit` on release, Escape cancels to the start position; zoom +/−/fit buttons) → pass.
- [ ] **Step 5: Commit** `feat: wiring diagram rendering and navigation`.

---

### Task 16: Making wires and the selection card

**Files:**
- Create: `src/ui/SelectionCard.tsx`, `src/ui/wiring.test.tsx`
- Modify: `src/ui/Diagram.tsx`, `src/ui/PartBox.tsx`

Behavior:
- **Pointer:** press on a pin, drag (live line), release on another pin to `addWire` through `apply`. Release elsewhere or press Escape to cancel.
- **Keyboard:** pins are focusable (roving tabindex within a part). Enter/Space on a pin starts a wire, Enter/Space on a second pin completes it, Escape cancels.
- Clicking a wire selects it. Delete/Backspace deletes the selected wire or part (not while typing).
- **Selection card** (floating, top-right of the diagram). For a part: name field (commit on blur/Enter, Escape reverts), settings controls from `SettingDef` (with `help` as the description), Duplicate, Delete. For a pin: label and a description such as "D9 · digital, PWM, 5 V logic". For a wire: from/to and Delete.

- [ ] **Step 1: Write failing tests:** `keyboard connect creates one wire and one undo step`, `Escape cancels a pending wire`, `Delete removes selected part and its wires`, `rename commits on blur and reverts on Escape`, `toggling L298N "5V regulator jumper fitted" is one undo step and changes warnings`, `pin card describes D9 as PWM`.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** `feat: wire creation and selection card`.

---

### Task 17: Bottom panel and warnings

**Files:**
- Create: `src/ui/BottomPanel.tsx`, `src/ui/PinTable.tsx`, `src/ui/PartsList.tsx`, `src/ui/WarningsPanel.tsx`, `src/ui/panels.test.tsx`

Behavior:
- The bottom panel has tabs **Pin table** and **Parts list** (side by side when wider than 1100 px). It's resizable by drag and keyboard.
- The pin table shows rows from `pinTable` with type swatches, then a "Free pins" line per board.
- The parts list shows each row's unit price as an input (commit on blur through `setPrice`, error shown inline, value reverted). Prices are labelled "approx." and the total is shown.
- The warnings badge sits top-right of the diagram: "⚠ N problems" (plus "· M to finish" when there are todos), or "No problems" in a calm color. Clicking it opens the list. Clicking an item sets `highlight` and selects the first target. The footer copy comes from Global constraints.

- [ ] **Step 1: Write failing tests:** `pin table lists the example car rows`, `price edit updates total and undo restores`, `invalid price shows error and keeps value`, `badge counts problems and todos separately`, `clicking a warning highlights its wire`.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** `feat: pin table, parts list and warnings panel`.

---

### Task 18: Designs, first visit and shared links

**Files:**
- Create: `src/ui/DesignsDialog.tsx`, `src/ui/ShareBanner.tsx`, `src/ui/startup.test.tsx`
- Modify: `src/App.tsx`, `src/ui/TopBar.tsx`

Startup order in `App`:
1. `classifyFragment(location.hash)`. For `design`: decode and open **read-only** with a banner: "You're viewing a shared design." plus a **Make my own copy** button, which saves under a fresh id, clears the hash and makes it editable. For `legacy`: show `LEGACY_LINK_MESSAGE` as a dismissible notice and continue to step 2. On a decode error, show the error notice and continue.
2. Otherwise open `lastOpenedId()`. If none exists (first visit), create and save `obstacleCar()`.

The designs dialog lists designs with New design, Open, Rename and Delete (confirm: "Delete "<name>"? This can't be undone."), plus **Import JSON**. **Share** copies `encodeShare(design, location.origin + location.pathname)` to the clipboard and shows "Link copied", falling back to a selectable text field if the clipboard is unavailable. An empty design shows the hint "Add parts from the library on the left, then drag between pins to wire them."

- [ ] **Step 1: Write failing tests:** `first visit opens the example car`, `shared link opens read-only and editing controls are disabled`, `make my own copy saves a new design and the original id is untouched`, `legacy link shows the notice and opens normally`, `bad link shows the error`, `delete asks for confirmation`.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** `feat: designs list, first visit and shared links`.

---

### Task 19: Diagram exports and printable summary

**Files:**
- Create: `src/export/diagramSvg.ts`, `src/export/png.ts`, `src/export/summary.ts`, `src/ui/ExportMenu.tsx`, `src/export/visual.test.ts`
- Modify: `src/ui/TopBar.tsx`

**Interfaces:**

```ts
export function diagramSvg(d: Design): string;        // static SVG via renderToStaticMarkup of PartBox/WireView; cropped to content + 32 margin; white background; no selection/handles
export async function diagramPng(d: Design, scale?: number): Promise<Blob>; // scale default 2
export function summaryHtml(d: Design): string;       // standalone printable page: name, date, diagram SVG, pin table, free pins, parts list, warnings, checks footer
```

The Export menu offers: Parts list (CSV), Pin table (CSV), Diagram (PNG), Diagram (SVG), Printable summary (opens in a new tab, ready for Print → Save as PDF), Design backup (JSON). File names come from a slug of the design name.

- [ ] **Step 1: Write failing tests:** `svg escapes names` (`<script>` appears as `&lt;script&gt;`), `svg has no selection classes`, `summary contains every pin table row and the total`, `summary escapes names`.
- [ ] **Step 2–4:** fail → implement → pass. PNG gets a manual check in Task 21 (jsdom can't rasterize).
- [ ] **Step 5: Commit** `feat: diagram and summary exports`.

---

### Task 20: Static-only deployment

**Files:**
- Modify: `ops/deploy-lightsail.sh`, `ops/nginx-vizio.conf`, `ops/test-release.py`, `ops/README.md`

Changes:
- `deploy-lightsail.sh`: run `npm test -- --maxWorkers=2` and `npm run build`. Archive `dist` + `THIRD_PARTY_NOTICES.md` only. Drop the node/systemd checks and `relay_healthy`. The health check is just the index comparison. Rollback keeps the symlink swap and shared assets and removes the relay restart/stop.
- `nginx-vizio.conf`: remove the `/api/ai` locations, the `/server/` block and the `.mjs` worker note if unused. Keep TLS, the ACME path, the redirects and asset caching.
- `test-release.py`: drop relay stubs, keep the asset-retention and rollback tests.
- `README.md` (ops): describe static hosting, plus a **one-time cutover runbook**, run only with the owner's go-ahead: `sudo systemctl disable --now vizio-ai.service`, remove `/etc/systemd/system/vizio-ai.service`, `sudo systemctl daemon-reload`, install the new nginx config, `sudo nginx -t`, reload, then deploy.

- [ ] **Step 1:** Edit `test-release.py` first so it expects no relay calls. Run `python3 ops/test-release.py`. Expect FAIL against the old script (on macOS, use the shims already in the test).
- [ ] **Step 2:** Edit the script and config. Run `python3 ops/test-release.py`. Expect PASS. Run `bash -n ops/deploy-lightsail.sh`.
- [ ] **Step 3: Commit** `ops: static-only deployment and relay retirement runbook`.

Don't deploy or touch the server in this task.

---

### Task 21: README and the success test

**Files:**
- Rewrite: `README.md`

- [ ] **Step 1:** Write `README.md` in under 80 lines: what Vizio is (one paragraph, from the spec's Why), how to run (`npm install`, `npm run dev`, `npm test`, `npm run build`), the parts list with a pointer to `src/parts/defs`, how to add a part (one file + register + facts test), what the checks do and don't do, and deployment (pointer to `ops/README.md`).
- [ ] **Step 2: Run the spec's success test in a real browser** (use the `run` skill or Claude in Chrome). Starting from New design: add Uno, L298N, 2 TT motors, HC-SR04, 6×AA. Wire a motor straight to D5 and confirm the motor warning and its fix text. Fix it. Leave grounds unjoined and confirm missing-ground. Finish the wiring until there are 0 problems and 0 todos. Copy the share link, open it in a private window, confirm read-only view and Make my own copy. Download every export and open each (PNG and SVG render, CSV opens in a spreadsheet, the summary prints to PDF). Check 390 px width on the shared view. Save screenshots to the scratchpad and report any failure as a bug to fix before Step 3.
- [ ] **Step 3:** `npm test && npm run build`. Expect PASS. **Commit** `docs: README for Vizio maker app`.
- [ ] **Step 4:** Stop. Report to the owner with screenshots, and ask for the go-ahead to merge to `main`, run the cutover runbook and deploy. Don't merge, deploy or touch the server without that go-ahead.
