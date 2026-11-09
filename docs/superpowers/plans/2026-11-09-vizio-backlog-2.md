# Vizio Second Backlog Round Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the four open backlog items: an over-voltage through a switch (problem), the Pico VSYS borderline case ("may" warning), the over-voltage shifter fix text, and a to-finish note for a shifter channel that drives nothing.

**Architecture:**
- **Data:** one new io field (`maxSignalVolts`, Uno and Nano) and a `maxVolts` on the Pico 2's VSYS.
- **Rules:** a shared switch reader (`switchReads`) used by rule 8 and a new rule 2 branch; a top-of-estimate need in rule 2's too-low branch; the over-voltage shifter fix rebuilt on rule 2's free-channel helpers; a new rule 7 branch.
- **Export:** a fourth `farSide` answer in the pin setup model.

**Tech Stack:** React 19, TypeScript, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-09-vizio-backlog-2-design.md`. Read its "Settled after the builder check" paragraph under §1.

## Global Constraints

- **Pin data:** every figure is sourced from a document in the part's `sources`, with the quote in a comment. No limit is guessed for a pin whose data has none. Wrong pin data is the worst bug.
- **One mistake, one warning:** the new rule 2 switch branch never appears beside the R93 note or rule 8's floating problem for the same pin; the rule 7 channel note never appears beside the shifter's own "still needs" warning.
- **Wording that stays:** existing English warning text is byte-identical except where the spec names a change (a shifter channel as the over-voltage sender; channel 1 wired; the estimated-level "may" case).
- **Fixtures:** `v1Designs.test.ts` does not change. `RULE_FIXTURES` gains a fixture for every new branch (so Chinese is checked), and no existing fixture's `says` phrase is lost.
- **Text:** every new string is in English and Chinese through a message module; each field ≤ 160 characters; Chinese follows `GLOSSARY.md`; `strayEnglish` passes.
- **Snapshot:** `catalog.pins.json` changes only by `maxSignalVolts` (Uno, Nano io pins) and VSYS's `maxVolts`.
- **Commits:** message format `area: what changed`; no Co-Authored-By line and no mention of AI; stage only your own files and commit with `git commit -- <paths>`.
- **Each task ends** with `npm test && npm run build` passing.

## Review Focus

1. **A relay with COM on a Pico GP pin, NO on VBUS and NC on GND:** one problem naming VBUS (5 V), no R93 note. *(Task 2.)*
2. **An Uno D2 button to the Uno's own 5V:** no over-voltage (5 V ≤ 5.5 V), and the R93 note exactly as today. *(Task 2.)*
3. **A Pico GP pin to a button whose other side is VBUS while the Pico's USB setting is off:** quiet (VBUS not live). *(Task 2.)*
4. **A TB6612 or L298N fed from a firm rail:** the too-low warning text is unchanged by the estimated-top rule. *(Task 3.)*
5. **A shifter channel feeding an I²C line (pulled-up input) with the far side unwired:** no channel note. *(Task 5.)*

---

### Task 1: Data: `maxSignalVolts` and VSYS's top

**Files:**
- Modify: `src/parts/types.ts`, `src/parts/defs/arduino-uno.ts`, `src/parts/defs/arduino-nano.ts`, `src/parts/defs/pi-pico-2.ts`, `src/parts/__snapshots__/catalog.pins.json`
- Test: `src/parts/catalog.test.ts`

**Interfaces:**
- Produces: `PinDef.maxSignalVolts?: Figure` (io/input: the most a signal pin may be driven to). Uno and Nano io pins (D0–D13, A0–A5; not the Nano's A6/A7): `{ value: 5.5, source: ATMEGA328P }`. Pico 2 VSYS: `maxVolts: { value: 5, source: DATASHEET, estimate: true }`.

- [ ] **Step 1: Failing tests** in `catalog.test.ts`:
  - every Uno and Nano io pin has `maxSignalVolts` 5.5 with a source; A6/A7 have none; no other part's pin has the field;
  - the Pico 2 VSYS pin's `maxVolts` is 5 and an estimate, and its `volts` is still 4.7;
  - `sourceVolts(VSYS)` top is 5.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement.** The ATmega328P absolute-maximum line is quoted in a comment with its section; the VSYS comment says 5 V is an upper bound (VBUS "nominally 5V" minus the diode drop, datasheet §5.4/§5.5). Regenerate the snapshot: only those fields change (check the diff).
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass (the existing fixtures must not change; if `fits` now rejects VSYS somewhere, stop and report). Commit: `parts: signal-pin maximum for the Uno and Nano; VSYS upper bound`.

### Task 2: Over-voltage through a switch

**Files:**
- Create: `src/checks/rules/switchReads.ts` (the shared reader, moved from `pinCapability.ts`)
- Modify: `src/checks/rules/pinCapability.ts`, `src/checks/rules/voltageMismatch.ts`, `src/i18n/checks/voltageMismatch.ts`, `src/i18n/checks/fixtures.ts`, `src/export/pinSetupModel.ts`, `src/i18n/export.ts`
- Test: `src/checks/voltageMismatch.test.ts`, `src/checks/signal.test.ts`, `src/i18n/checks/rules1to5.test.ts`, `src/export/pinSetup.test.ts`

**Interfaces:**
- Produces: `switchReads(ctx, net, io): FarNet[] | undefined` where `FarNet = { net: Net; kind: "ground" | "supply"; live?: NetVolts; supply?: NetPin; contact: NetPin; buttons: boolean }` (undefined when something else sets the net's level, exactly as `switchRead` decides today). `switchRead` in `pinCapability.ts` is rebuilt on it with the same results. `switchedOver(ctx, net, io): { supply: NetPin; volts: Figure-like; limit: Limit } | undefined` is exported for rule 8 and the export.
- Export: `SetupNote` gains `"switch-over"`; `farSide` returns `"over"` for it.

- [ ] **Step 1: Failing tests:**
  - **Fires (problem, `voltage-mismatch`):** Pico GP15 → button → VBUS; Pi 5 GPIO17 → button → 5V; ESP32 IO18 → button → 5V; Uno D2 → button → a 2S LiPo's + (with − on GND, USB off): what names the supply and the pin, fix says GND and the board's pull-up (Pin.PULL_UP, gpiozero's Button, INPUT_PULLUP). Relay COM on GP15, NO on VBUS, NC on GND: fires, names VBUS. Pico GP15 → button → VSYS: fires with "may"/"about 4.7 V".
  - **No second warning:** in each firing case, no `pin-capability` warning for that pin.
  - **Quiet:** Uno D2 → button → Uno 5V (R93 note only, text byte-identical to today); Pico with USB off; far side on GND; far side unwired; a rule 12 case (button across VBUS and GND); the pin's net also holding an output; an RDK pin whose level is unknown; an ESP32 input-only pin (GPIO34, `noInternalPull`) → button → 5V gives the new problem and no floating warning.
  - **Export:** Pico GP15 → button → VBUS gives `Pin(15, Pin.IN)` with the `switch-over` note and no pull-down note, in both languages; the existing golden files are unchanged.
  - **Fixture:** a new `RuleFixture` for the branch.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §1. The branch runs inside rule 2 before the per-net loop skips nets (a switch's io net has no live source, so today's loop never skips it for that reason; place it so that nothing else in rule 2 fires for the same net). Rule 8's `floatingInput` and `noPullDown` return undefined when `switchedOver` is set for the pin.
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass. Commit: `checks: a switch that puts a supply above a pin's limit onto it`.

### Task 3: The estimated-level need

**Files:**
- Modify: `src/checks/rules/voltageMismatch.ts`, `src/i18n/checks/fixtures.ts`
- Test: `src/checks/voltageMismatch.test.ts`

- [ ] **Step 1: Failing tests:**
  - Pico (USB on) GP0 → A4988 STEP, GP1 → DIR, VDD → VSYS, GND, RST↔SLP: exactly one `voltage-mismatch`, estimate true, what says "may need at least about 3.5 V", fix names 3V3(OUT) (pin 36).
  - Pico VBUS → VDD: unchanged ("needs at least 3.5 V", firm).
  - A NiMH pack (4.8 V) on VSYS: unchanged from today.
  - ESP32 into an A4988 on 5V: byte-identical to today.
  - New fixture.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §2 in `lowVictims`: when the net's `NetVolts.estimate` is true, resolve the need at `maxVolts` too and keep the larger.
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass. Commit: `checks: an estimated supply level is judged at its top`.

### Task 4: The over-voltage shifter fix

**Files:**
- Modify: `src/checks/rules/voltageMismatch.ts`, `src/i18n/checks/voltageMismatch.ts`, `src/i18n/checks/fixtures.ts`
- Test: `src/checks/voltageMismatch.test.ts`

- [ ] **Step 1: Failing tests:**
  - ESP32 IO18 on a lone HV1 (shifter powered): fix is "Move IO18 from HV1 to LV1, with LV on 3.3 V." No fix string contains "HV1 → HV1" or "LV1 → LV1".
  - ESP32 IO18 on HV1 with LV1 wired to something: per-signal copy with no pin names.
  - Uno D3 → ESP32 IO19 directly while channel 1 is wired: the fix names channel 2 (HV2/LV2).
  - Uno D2 → ESP32 IO18 directly with the shifter free: byte-identical to today.
  - New fixture(s).
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §3: `shifterFix` takes a channel from `freeChannels`; a `shifted` source gets a move message (new `downMove`, mirroring `upMove`) or a per-signal fallback; `shifterOne`/`shifterNamed` take the channel number(s).
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass. Commit: `checks: the over-voltage shifter fix names a free channel or moves the pin`.

### Task 5: A shifter channel that drives nothing

**Files:**
- Modify: `src/checks/rules/unfinished.ts`, `src/i18n/checks/unfinished.ts`, `src/i18n/checks/fixtures.ts`
- Test: `src/checks/power.test.ts` (rule 7's tests) or `src/checks/newParts.test.ts`, `src/i18n/checks/rules6to9.test.ts`

- [ ] **Step 1: Failing tests:**
  - **Fires (todo, `unfinished`, its own id):** powered shifter, LV1 → A4988 STEP, HV1 unwired; the HV1 → STEP, LV1 unwired version; LV1 → STEP and HV1 → another input with no driver (one note).
  - **Quiet:** HV1 → ESP32 IO18 (a driver on the far side); LV1 → STEP with an Uno D2 on HV1; the shifter unpowered (only "still needs: LV, HV, GND"); LV1 → an OLED's SDA (pulled-up input).
  - New fixture.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §4 after rule 7's per-part loop.
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass. Commit: `checks: to-finish note for a shifter channel that drives nothing`.

### Task 6: Docs

**Files:**
- Modify: `docs/rulings-2026-11-02.md` (R95–R98; amend R74, R89, R90, R93), `CHANGELOG.md`, `CLAUDE.md`, `docs/superpowers/specs/backlog/2026-11-08-open-notes.md`

- [ ] **Step 1:** Write the rulings per spec §5 in the file's house style (one paragraph each, "cost if wrong" at the end; amendments as parenthetical additions to the existing ruling). CHANGELOG under Unreleased. CLAUDE.md: a sentence on `maxSignalVolts` and `switchReads`. Backlog note: items 2–5 built 2026-11-09 with ruling numbers.
- [ ] **Step 2:** Run `npm test && npm run build`. Commit: `docs: rulings R95–R98, changelog and backlog note for the second backlog round`.
