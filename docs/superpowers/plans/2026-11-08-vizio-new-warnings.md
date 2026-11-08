# Vizio New Warnings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Warn about switch shorts, floating ESP32 inputs and logic highs that are too low. Also stop the ESP32 3V3 relay from getting two warnings, and keep Show flow moving near switches.

**Architecture:**
- **Part data:** three new fields carry the facts: `switches` on a part, and `noInternalPull` and `minHigh` on pins.
- **Rules:** one new rule, 12 `switch-short`. Two existing rules gain branches: rule 2 `voltage-mismatch` gets "too low", and rule 8 `pin-capability` gets "floating".
- **Pre-emption:** `too-much-current` gives way to under-fed loads.
- **Show flow:** `flow.ts` keeps a wire's direction only when the switch open and the switch closed agree.

**Tech Stack:** TypeScript, vitest.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-new-warnings-design.md`. It holds the exact copy, the fire and quiet conditions, and the fixture list.

**Research:** `/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/recon-rules.md`. It has file:line notes, probe designs and the source quotes. Read the section for your task.

## Global Constraints

- **Figures and sources:**
  - Every new figure carries a `source` URL from a document already in the part's `sources`, with the quote in a comment.
  - There's no relay minimum-high figure.
  - Wrong pin data is the worst bug.
- **One mistake, one warning.**
  - Every new branch states which existing warning gives way, and a test proves the pair doesn't double up.
  - The v1 fixtures' warnings don't change (`v1Designs.test.ts`).
- **Text:**
  - Existing English warning text doesn't change, except the A4988 to-finish hint.
  - New copy goes in English and Chinese through `src/i18n/checks/`. Each field is ≤ 160 characters (`COPY_MAX`), and Chinese follows `GLOSSARY.md`.
- **Pins snapshot:** `catalog.pins.json` changes only in Task 1, and only by the new fields.
- **Commits:**
  - The message format is `area: what changed`.
  - There's no Co-Authored-By line and no mention of AI.
  - Stage only your own files and commit with `git commit -- <paths>`.
- **Each task ends** with `npm test && npm run build` passing.

## Review Focus

1. **A switch whose supply side is an unpowered board** (Uno with USB off and nothing on VIN): quiet until the board has power. *(Task 2.)*
2. **The rule-11 rerun that `preEmpt` does without the button's legs:** rule 12 can't appear only in that rerun, so it isn't dropped wrongly or kept twice. *(Task 2.)*
3. **An A4988 whose VDD is unwired:** no too-low warning (the level is unresolved). The to-finish hint stays the only note. *(Task 4.)*
4. **ESP32 GPIO34 with a button and an external sensor output on the same net:** quiet. *(Task 3.)*
5. **Show flow on a design with a relay but no wires on its contacts:** identical to today's map. *(Task 6.)*

---

### Task 1: Part data and the shared switch helper

**Files:**
- Modify: `src/parts/types.ts`, `src/parts/schema` (if `PartDef` is zod-validated), `src/parts/defs/{push-button-6mm,relay-module-5v-1ch,esp32-devkitc,a4988,tb6612fng,l298n}.ts`
- Modify: `src/parts/__snapshots__/catalog.pins.json` (regenerate), `src/parts/catalog.test.ts`
- Create: `src/checks/switches.ts`
- Modify: `src/export/pinSetupModel.ts` (use `farContacts` from `switches.ts`, and `noInternalPull`)
- Modify: `src/i18n/parts.zh.ts` (only where a description changes)

**Interfaces:**
- Produces:
  ```ts
  // types.ts
  export type SwitchPair = { a: string; b: string; when: "pressed" | "on" | "off" };
  // PartDef: switches?: SwitchPair[]
  // PinDef:  noInternalPull?: boolean;  minHigh?: Figure | { ofLevel: Figure };
  // switches.ts
  export function switchPairs(def: PartDef): SwitchPair[];
  export function farContacts(def: PartDef, pinId: string): string[]; // contact pins this pin's switch can join, tie-expanded
  export function resolveMinHigh(pin: PinDef, ownLevel: number | undefined): { volts: number; estimate: boolean } | null;
  ```

- [ ] **Step 1: Failing tests:**
  - **`catalog.test.ts`:**
    - Every part with a `contact` pin has `switches`, and every id in them is one of its contact pins.
    - The button has `[{a:"p1",b:"p3",when:"pressed"}]`, using its real pin ids.
    - The relay has COM↔NO `on` and COM↔NC `off`.
    - ESP32 GPIO34–39 have `noInternalPull: true`, and no other pin in the catalog does.
    - Every A4988 and TB6612 input has `minHigh.ofLevel.value === 0.7`, and the L298N's IN1–4, ENA and ENB have `minHigh.value === 2.3`.
    - Every `minHigh` has a source.
  - **`switches.test.ts`:**
    - The button's `farContacts` for p1 returns p3 and p4.
    - The relay's for COM returns NO and NC, and its for NO returns COM.
    - `resolveMinHigh` gives 3.5 for `ofLevel` 0.7 at 5, and null for an unknown level.
  - **`pinSetupModel` tests still pass unchanged.** The export output must be byte-identical; the golden files don't change.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement the data:**
  - Put the full ESP32 note-2 quote in a comment.
  - Cite RNT's "below about 2 V" beside the relay description.
  - Reword the A4988 RST/SLP to-finish hint in English and Chinese to "a board pin you set HIGH in code" (spec §F).
  - Move the logic of `pinSetupModel.farContacts` into `switches.ts`.
- [ ] **Step 4:** Regenerate the snapshot with `npx vitest run src/parts/catalog.snapshot.test.ts -u`. Check the diff: only `switches`, `noInternalPull` and `minHigh` lines may be added.
- [ ] **Step 5:** Run `npm test && npm run build`, then commit with the message `parts: switch topology, ESP32 no-pull pins and minimum logic-high figures`.

### Task 2: Rule 12 `switch-short`

**Files:**
- Create: `src/checks/rules/switchShort.ts`, `src/checks/switchShort.test.ts`, `src/i18n/checks/switchShort.ts`, `src/i18n/checks/switchShort.test.ts`
- Modify: `src/checks/types.ts` (`RuleId`, `RULE_ORDER`, and the count comment), `src/checks/index.ts` (`RULES`), `src/checks/rules/powerWrongPlace.ts` (export `netProblem(ctx, net): string | null`, the branch name or null), `src/i18n/checks/fixtures.ts`, `src/i18n/checks/rules6to9.test.ts` (`ALL_RULES`), `src/checks/newParts.test.ts:92`, `GLOSSARY.md`

**Interfaces:**
- Consumes: `switchPairs` and `farContacts` from Task 1.
- Produces: `RuleId` gains `"switch-short"`, and `netProblem` is exported from `powerWrongPlace.ts`. Make `powerWrongPlace`'s own branch chain use `netProblem`, so there's one copy.

- [ ] **Step 1: Failing tests in `switchShort.test.ts`:**
  - **Fires:**
    - Button 5V/GND gives exactly `["switch-short"]`, and its copy contains "Pressing".
    - Relay COM 5V / NO GND gives `["switch-short"]` with "switches on".
    - Relay COM 5V / NC GND gives `["switch-short"]` with "off".
    - Button 5V/3V3 gives `["switch-short"]`.
  - **Defers:** D2 + GND on legs 1/2 with 5V on leg 3 gives `["switch-short"]`, and the fix says "INPUT_PULLUP". D2 + 5V on legs 1/2 with GND on leg 3 gives only `power-wrong-place`.
  - **Quiet:**
    - an unpowered Uno
    - packs in series
    - two buttons in series
    - COM 5V with NO on a motor
    - only COM wired
  - **Next to another short:** a separate 5V→GND wire gives power-wrong-place, and no rule 12.
  - **Counts:**
    - Two buttons in parallel give two warnings.
    - A relay qualifying on both NO and NC gives one warning.
  - **`newParts.test.ts:92`** expects `["switch-short"]`.
- [ ] **Step 2: Failing i18n tests.** Follow the `switchSameSide.test.ts` pattern: module completeness plus the fixtures from spec "Fixtures" that belong to rule 12, in English and Chinese.
- [ ] **Step 3: Implement** spec §A, adding glossary entries for 公共端, 常开, 常闭 and 按下.
- [ ] **Step 4:** Run `npm test && npm run build`, including `v1Designs.test.ts`, which must not change. Commit with the message `checks: rule 12 warns when a switch would short a supply`.

### Task 3: Floating ESP32 input (rule 8)

**Files:**
- Modify: `src/checks/rules/pinCapability.ts`, `src/i18n/checks/pinCapability.ts`, `src/i18n/checks/fixtures.ts`
- Test: `src/checks/pinCapability.test.ts` (or the rule's existing test file)

**Interfaces:**
- Consumes: `noInternalPull` and `farContacts` from Task 1. Rule 12's firing condition is exported from `switchShort.ts` as `shortsSupply(ctx, partId): boolean` (add the export in this task if Task 2 didn't).

- [ ] **Step 1: Failing tests:**
  - **Ground on the far side:** GPIO34 + button with GND gives exactly `["pin-capability"]`. The text mentions "pull-up" and "INPUT_PULLUP" and names a free pin such as IO32.
  - **A supply on the far side:** GPIO35 + button with 3V3 gives `["pin-capability"]` with "INPUT_PULLDOWN" and "GND".
  - **Quiet:**
    - GPIO32 + button
    - GPIO34 + button + TCRT5000 DO
    - GPIO34 with the far side unwired
    - GPIO34 when rule 12 fires for that button (only `["switch-short"]`)
  - **Chinese:** fixtures in both languages.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §B. Cite the datasheet in the field comment: the other GPIOs have pull-ups and pull-downs, from the same table.
- [ ] **Step 4:** Run `npm test && npm run build`, then commit with the message `checks: floating ESP32 input-only pin on a button`.

### Task 4: Logic high too low (rule 2)

**Files:**
- Modify: `src/checks/rules/voltageMismatch.ts`, `src/i18n/checks/voltageMismatch.ts`, `src/i18n/checks/fixtures.ts`
- Test: `src/checks/voltageMismatch.test.ts` (or the rule's existing test file)

**Interfaces:**
- Consumes: `resolveMinHigh` from Task 1, and `analyzePower` levels (`ctx.power`).

- [ ] **Step 1: Failing tests:**
  - **Fires:**
    - ESP32 IO → A4988 STEP with VDD on ESP32 5V gives exactly `["voltage-mismatch"]`. The text has "3.5 V", and the fix names ESP32 DevKitC's 3V3.
    - ESP32 → TB6612 AIN1 with VCC on 5V gives `["voltage-mismatch"]`.
    - RDK X3 Module at io 1.8 → L298N IN1 gives `["voltage-mismatch"]` with the level-shifter fix.
  - **Quiet:**
    - VDD on 3V3
    - Uno → A4988
    - two drivers on one net (only outputs-fighting, if any)
    - A4988 VDD unwired
  - **Id:** the new warning's id differs from the over-voltage id for the same pins.
  - **Fixtures:** in English and Chinese.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §C.
- [ ] **Step 4:** Run `npm test && npm run build`. `v1Designs.test.ts` must not change. Commit with the message `checks: warn when a logic high is too low for the input`.

### Task 5: One warning for an under-fed load

**Files:**
- Modify: `src/checks/rules/shared.ts` (`underFed`), `src/checks/rules/powerWrongPlace.ts` (tooLow uses it; `designSupply` sums all victims' draw), `src/checks/rules/tooMuchCurrent.ts` (`supplyOf` drops under-fed loads)
- Test: the existing tests for those rules

**Interfaces:**
- Produces: `export function underFed(ctx: RuleContext, net: Net, np: NetPin): boolean` in `shared.ts`.

- [ ] **Step 1: Failing tests:**
  - **The conflict:** ESP32 USB + relay VCC on 3V3 gives exactly `["power-wrong-place"]`, and the fix names ESP32 DevKitC's 5V.
  - **A rated overload still warns:** 3V3 + relay + an over-budget 3.3 V load still gives `too-much-current`.
  - **Two loads:** relay + SG90 on 3V3 gives a tooLow fix that doesn't name a rail whose budget is below 915 mA.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §D.
- [ ] **Step 4:** Run `npm test && npm run build`. `v1Designs.test.ts` must not change. Commit with the message `checks: an under-fed load gets one warning, not two`.

### Task 6: Show flow next to a switch, docs

**Files:**
- Modify: `src/checks/flow.ts`, `src/checks/flow.test.ts`
- Modify: `docs/rulings-2026-11-02.md` (R77–R82, and amend R15, R68, R72, R73), `CLAUDE.md` ("eleven" becomes "twelve", plus the `switch-short` and new-fields sentence), `CHANGELOG.md`, `README.md` (if it lists rules), `docs/superpowers/specs/backlog/2026-11-08-open-notes.md` (replace "Rule candidates" with the two parked items from the spec)

**Interfaces:**
- Consumes: `switchPairs` from Task 1.

- [ ] **Step 1: Failing tests in `flow.test.ts`:**
  - **5V → HC-SR04 VCC plus 5V → leg 1, D2 → leg 3:** the VCC wire is `forward`, and both leg wires are absent from the map.
  - **5V → leg 1, GND → leg 3:** no 5V-net wire in the map.
  - **Relay COM on 5V with NO on a motor:** the 5V net is still.
  - **Relay VCC on 5V with COM on a separate battery + and NO on a motor:** the VCC wire moves, and COM and NO are absent.
  - **No switches:** a design without switches gives a map identical to today's.
  - **Existing tests** in `switchSameSide.test.ts` and `newParts.test.ts` still pass.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §E. Then write the docs listed above.
- [ ] **Step 4:** Run `npm test && npm run build && npx playwright test`. All must pass. Commit with the message `flow: switches only still their own wires; docs`.
