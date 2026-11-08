# Vizio Pin Setup Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Pin setup code…" in the Export menu. It writes starter code with the pins the maker wired: Arduino C++, MicroPython, gpiozero or Hobot.GPIO, depending on the board.

**Architecture:**
- **A pure model:** `pinSetupModel(design, boardPartId)` in `src/export/pinSetupModel.ts` holds the numbers, names, modes and notes.
- **Writers:** four language writers, plus `pinSetup(design, boardPartId, lang)` in `src/export/pinSetup.ts`.
- **The dialog:** `src/ui/PinSetupDialog.tsx`, opened from `ExportMenu`.

**Tech Stack:** TypeScript, React 19, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-pin-setup-design.md`. Read the "Settled after the builder check" section too.

**Research:** `/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/code-research.md`

## Global Constraints

- **Pin numbers are never guessed.** A board pin with no number goes into the "not in this code" comment.
- **Code and identifiers are ASCII.** Comments follow `lang` through `src/i18n/export.ts`. English text elsewhere doesn't change.
- **Other exports** (CSV, JSON, SVG/PNG, summary) don't change.
- **Commits:** `area: what changed`, no Co-Authored-By line, no mention of AI. Stage only your files.
- **Each task ends with** `npm test && npm run build` green. Task 3 also runs `npx playwright test`.

## Review Focus

1. **A board pin wired to two partner pins with opposite directions:** constant only plus the comment, no mode. *(Task 1.)*
2. **ESP32 GPIO34 with a button:** plain input plus the "add a 10 kΩ pull-up" comment. Never `INPUT_PULLUP`. *(Tasks 1 and 2.)*
3. **A part renamed in Chinese, or two parts with the same name:** ASCII names that are unique and at most 32 characters long. *(Task 1.)*
4. **A design with no board:** the dialog says "Add a board first." and offers no Copy. *(Task 3.)*
5. **The generated Python parses.** *(Task 2.)*

---

### Task 1: The model (numbers, partners, names, modes)

**Files:**
- Create: `src/export/pinSetupModel.ts`, `src/export/pinSetupModel.test.ts`
- Modify: `src/checks/flow.ts` (export its I²C test as `isI2cPin(pin: PinDef): boolean`, used by both)

**Interfaces (produces):**
```ts
export type CodeLanguage = "arduino" | "micropython" | "gpiozero" | "hobot";
export function boardLanguage(partType: string): CodeLanguage | null; // keyed on the ten real board ids
export function pinNumber(partType: string, pin: PinDef): string | null; // "9", "A4", "32", "15", "17", "11"; null = no number
export type SetupPin = {
  boardPin: string;             // pin id on the board
  number: string;
  name: string;                 // ASCII UPPER_SNAKE, unique per board, ≤32
  partners: { part: string; pin: string }[]; // part ids and pin ids, in design order
  mode: "output" | "input" | "pullup" | null;
  note: null | "both-directions" | "shifter" | "other-board" | "analog-only" | "no-internal-pullup" | "motor";
  bus: null | "i2c-sda" | "i2c-scl" | "uart";
  otherBoard?: { part: string; pin: string };
};
export type SetupModel = { language: CodeLanguage; pins: SetupPin[]; unnumbered: string[] /* board pin ids */ };
export function pinSetupModel(d: Design, boardPartId: string): SetupModel | null;
```

- [ ] **Step 1: Failing tests:**
  - **The mapping test** from the spec, run over every `io` pin of every board in the catalog:
    - S100 `mcu*` pins are exempt: they return null.
    - Spot values: Uno `d9`→"9" and `a4`→"A4", Nano `d0`→"0", ESP32 `gpio32`→"32", Pico "GP15"→"15", Pi "GPIO17 (pin 11)"→"17", X5 `pin11`→"11".
  - **Partner rules:** each row of settled call 1's table, plus:
    - Nano A6 gives "analog-only".
    - ESP32 GPIO34 with a button gives mode "input" and note "no-internal-pullup".
    - An RDK button gives "input" with "no-internal-pullup".
    - The OLED SDA partner gives `bus` "i2c-sda". The HC-05 RXD partner gives `bus` "uart".
  - **Names:**
    - The HC-SR04 Trig gives `HC_SR04_TRIG`.
    - A Chinese display name falls back to the catalog name.
    - Duplicates get `_2`.
    - Names are capped at 32 characters.
  - **Exclusions:** power, ground and reserved pins are excluded. A `motor-in` partner gives note "motor" and no mode.
- [ ] **Step 2: Implement** using `buildNets` and `resolvePins`.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `export: pin setup model with board pin numbers`.

### Task 2: The four writers and `pinSetup`

**Files:**
- Create: `src/export/pinSetup.ts`, `src/export/pinSetup.test.ts`, `src/export/__fixtures__/` (golden files) or inline snapshots
- Modify: `src/i18n/export.ts` (comment text, en and zh)

**Interfaces:**
- Consumes: Task 1.
- Produces: `pinSetup(d: Design, boardPartId: string, lang: Lang): { code: string; filename: string; language: CodeLanguage } | null`. The filename uses the existing safe-filename helper used by the other exports.

- [ ] **Step 1: Failing tests:**
  - **Golden outputs:**
    - the example car (Uno) in English and Chinese
    - a Pico 2 with a button and the OLED
    - a Pi 5 with an HC-SR04
    - an RDK X5 with a relay
    - an ESP32 with a button on GPIO34
  - **Header:** the warning count line shows only when `runChecks` returns warnings.
  - **Python parses:**
    - Run `python3 -c "import ast,sys; ast.parse(sys.stdin.read())"` via `child_process.spawnSync` on every Python output.
    - Use `it.skipIf(!hasPython)` with a clear message.
  - **Arduino structure:**
    - braces are balanced
    - `void setup()` and `void loop()` are present
    - every non-bus constant with a mode appears in a `pinMode` line
  - **Bus comments** match the spec's fallbacks.
  - **Chinese:** comments pass `strayEnglish`, allowing the code identifiers and library names.
- [ ] **Step 2: Implement** the writers.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `export: pin setup code for Arduino, MicroPython, gpiozero and Hobot.GPIO`.

### Task 3: The dialog, menu item, docs and smoke

**Files:**
- Create: `src/ui/PinSetupDialog.tsx`, `src/ui/pinSetup.test.tsx`
- Modify: `src/ui/ExportMenu.tsx`, `src/i18n/ui.ts` or `src/i18n/export.ts` (labels), `src/styles.css`, `README.md`, `CHANGELOG.md`, `CLAUDE.md` (one line in the `src/export/` bullet), `e2e/smoke.spec.ts`, `e2e/phone.spec.ts`

- [ ] **Step 1: Failing tests:**
  - **Menu and dialog:**
    - The menu item "Pin setup code…" / 「引脚设置代码…」 opens the dialog.
    - It shows the code and names the language.
    - Two boards show a picker, and switching boards changes the code.
    - With no board it says "Add a board first." and offers no Copy.
  - **Actions:**
    - Copy calls a mocked `navigator.clipboard.writeText` with the code and shows "Copied".
    - Download calls `downloadBlob` with the filename.
    - Escape and the close button return focus to the Export button.
  - **Shared designs:** read-only shared designs can open it.
  - **e2e:**
    - desktop: open the example car, open the dialog, see `pinMode(`
    - phone: More → Export → Pin setup code shows the dialog with no page scroll at 390 px
- [ ] **Step 2: Implement.**
  - The code area is a `<pre>` that scrolls sideways.
  - Docs: a README paragraph and a CHANGELOG "Added" line.
- [ ] **Step 3:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`, then commit: `ui: pin setup code dialog in the Export menu`.
