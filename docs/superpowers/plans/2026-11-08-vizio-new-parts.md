# Vizio New Parts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add six parts (SSD1306 OLED, A4988, NEMA 17, HC-05, 5 V relay module, push button), a `contact` pin kind, and rule 11 `switch-same-side`.

**Architecture:** Each part is one `PartDef` in `src/parts/defs/`, registered in `CATALOG`. `contact` joins `PinKind`. Checks and flow ignore it, apart from the new rule in `src/checks/rules/`.

**Tech Stack:** TypeScript, vitest.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-new-parts-design.md`. Read the "Settled after the builder check" section too.

**Research:** `/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/parts-research.md`

## Global Constraints

- **Figures:**
  - Every numeric `Figure` has a `source` URL listed in the part's sources, printed there; the implementer re-opens it to confirm.
  - Otherwise the figure gets `estimate: true` with a comment saying why.
  - Existing parts' figures and warnings don't change.
- **What each part needs:**
  - a `PARTS_ZH` entry
  - facts and pinned-figure tests in `catalog.test.ts`
  - the snapshot (`npx vitest run src/parts/catalog.snapshot.test.ts -u`, new parts only; check the diff adds and changes nothing else)
  - a README parts line
  - USD and ¥ via `estimatedCny` with `searchBuy` (R62–R64)
- **Chinese:** follow GLOSSARY.md. Part names and pin labels stay as printed.
- **Commits:** `area: what changed`, no Co-Authored-By line, no mention of AI. Stage only your files.
- **Each task ends with** `npm test && npm run build` green.

## Review Focus

1. **A same-side button on a board pin and GND:** exactly one warning, `switch-same-side`, or the documented alternative from spec settled call 1. *(Task 1.)*
2. **Existing designs** (`checks/fixtures.ts`, the example car, the tutorials' walks) raise exactly the warnings they raised before. *(Every task: the existing suite.)*
3. **Uno D1 → HC-05 RXD:** one voltage warning. Through the BSS138 shifter: clean. *(Task 2.)*
4. **A4988 on 4×AA:** "may be too low" on VMOT. On 6×AA with RST/SLP wired and a shared ground: clean. *(Task 3.)*
5. **The relay's COM/NO/NC** wired to anything raises nothing, and `wireFlow` leaves those nets still. *(Tasks 1 and 2.)*

---

### Task 1: `contact` kind, push button, rule 11

**Files:**
- Modify: `src/parts/types.ts`, `src/checks/flow.ts`, `src/checks/rules/index.ts` (or wherever `RULES`/`RULE_ORDER` live), `src/checks/rules/unfinished.ts` if needed, `src/ui/SelectionCard.tsx`, `src/i18n/ui.ts`, `src/design/errors.ts` (if warnings carry codes), `src/parts/catalog.ts`, `src/i18n/parts.zh.ts`, `README.md`
- Create: `src/checks/rules/switchSameSide.ts`, `src/i18n/checks/switchSameSide.ts`, `src/parts/defs/push-button-6mm.ts`
- Test: `src/checks/switchSameSide.test.ts`, `src/checks/flow.test.ts`, `src/parts/catalog.test.ts`, the snapshot

**Interfaces:**
- Produces:
  - `PinKind` gains `"contact"`.
  - Rule id `"switch-same-side"`.
  - Part id `push-button-6mm` with pins `p1`..`p4` (labels "1".."4") and `ties: [["p1","p2"],["p3","p4"]]`.

- [ ] **Step 1: Failing tests.**
  - **Rule 11:**
    - p1 and p2 wired to Uno D2 and GND: only `switch-same-side`, or per settled call 1.
    - p1 and p3 wired: quiet.
    - One wire: quiet.
    - 5V on p1 and GND on p2: per settled call 1.
    - The Chinese copy passes `strayEnglish`.
  - **`contact`:**
    - `wireFlow` leaves a net with a contact pin still.
    - No contact pin in the catalog is `required`.
  - **Clean button:** Uno D2 → p1 and GND → p3 gives no warnings.
- [ ] **Step 2: Implement.**
  - The type check finds every exhaustive `PinKind` switch.
  - Rule 11 pre-empts per settled call 1.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `parts, checks: push button, switch contact pins, rule switch-same-side`.

### Task 2: SSD1306 OLED, HC-05, 5 V relay module

**Files:**
- Create: `src/parts/defs/ssd1306-oled-i2c.ts`, `src/parts/defs/hc05-bluetooth.ts`, `src/parts/defs/relay-module-5v-1ch.ts`
- Modify: `src/parts/catalog.ts`, `src/i18n/parts.zh.ts`, `README.md`
- Test: `src/parts/catalog.test.ts`, snapshot, `src/checks/newParts.test.ts` (new)

**Interfaces:**
- Consumes: `contact` (Task 1).
- Produces: the part ids above. Relay pins `in`, `vcc`, `gnd`, `com`, `no`, `nc`.

- [ ] **Step 1: Failing tests** (in `newParts.test.ts`, using `checks/testing.ts` helpers):
  - **HC-05:**
    - Uno D1 → RXD gives exactly one voltage warning.
    - Uno D1 through `level-shifter-bss138` to RXD (HV side to the Uno, LV to the HC-05, with both rails and grounds wired) is clean.
  - **OLED:**
    - On A4/A5 with 5V and GND: clean.
    - SDA on D7: a capability warning.
  - **Relay:**
    - IN on D7, VCC on 5V, GND: clean.
    - COM wired to Uno 5V and NO to GND: no warning.
    - `wireFlow` leaves the COM and NO nets still.
- [ ] **Step 2: Implement** the three defs from the research file, re-confirming each cited figure.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `parts: SSD1306 OLED, HC-05 Bluetooth, 5 V relay module`.

### Task 3: A4988 and NEMA 17

**Files:**
- Create: `src/parts/defs/a4988.ts`, `src/parts/defs/nema17-stepper.ts`
- Modify: `src/parts/catalog.ts`, `src/i18n/parts.zh.ts`, `README.md`
- Test: `src/parts/catalog.test.ts`, snapshot, `src/checks/newParts.test.ts`

- [ ] **Step 1: Failing tests:**
  - VMOT on a 4×AA pack gives "may be too low" (`power-wrong-place`).
  - A NEMA 17 coil pin on Uno D8 gives `motor-on-pin`.
  - The clean fixture ends with no warnings:
    - Uno, A4988 and NEMA 17 on a 6×AA pack
    - STEP→D3, DIR→D4, RST joined to SLP and SLP to D5 (or RST–SLP joined, per what `unfinished` accepts)
    - VDD on 5V and shared grounds
    - 1A/1B to A+/A−, 2A/2B to B+/B−

    If it doesn't end clean, report the rule and why (settled call 2). Don't change figures to make it pass.
  - The Power tab lists the stepper once.
- [ ] **Step 2: Implement.** Confirm the coil pin labels from Pololu's page or pinout. If they can't be confirmed, say so in a comment.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `parts: A4988 stepper driver and NEMA 17 stepper motor`.

### Task 4: Rulings, changelog, smoke

**Files:**
- Modify: `docs/rulings-2026-11-02.md` (R72: `contact` and rule 11; R73: the figures marked estimate in the six parts and why), `CHANGELOG.md` ("Added"), `CLAUDE.md` (eleven rules, the `contact` kind in one line), `e2e/smoke.spec.ts` (add the push button from the library and see it in the parts list)

- [ ] **Step 1:** Write the smoke test, then the docs.
- [ ] **Step 2:** Run `npm test && npm run build && npx playwright test`, then commit: `docs, e2e: new parts rulings, changelog, smoke`.
