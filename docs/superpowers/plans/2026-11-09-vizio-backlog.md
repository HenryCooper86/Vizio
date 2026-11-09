# Vizio Backlog Round Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clear the 2026-11-08 backlog:
- the floating-button to-finish note
- per-board pull wording
- the level-shifter quiet case
- the shared-link top bar
- dark-mode polish
- deferred code-health items

**Architecture:**
- **Data:** one new pin field (`noInternalPullDown`).
- **Rules:** one new todo branch in rule 8, plus a board-language-aware pull phrase shared by rule 8 and rule 12.
- **Too-low branch:** an exemption inside voltage-mismatch's too-low branch only.
- **CSS and palette:** small changes.
- **Menus:** a shared `useMenuKeys` hook.

**Tech Stack:** React 19, TypeScript, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-09-vizio-backlog-design.md`. Read the "Settled after the builder check" section; it overrides the earlier sections where they differ.

## Global Constraints

- **Pin data:** every pull fact is sourced from a document in the part's `sources`, with the quote in a comment. Wrong pin data is the worst bug.
- **One mistake, one warning:**
  - The new note never appears beside rule 12 or rule 8's floating problem for the same pin.
  - The v1 fixtures' warnings don't change.
- **Wording that stays:** English warning text for the Uno, Nano, ESP32 and ESP32-S3 stays byte-identical, except for the new note.
- **New text:** every new text is in English and Chinese, through a message module. Each field is ≤ 160 characters, Chinese follows `GLOSSARY.md`, and `strayEnglish` passes.
- **Theme and exports:** the light theme and exports are byte-identical.
- **Pins snapshot:** `catalog.pins.json` changes only by the new field (Task 1).
- **Commits:**
  - The message format is `area: what changed`.
  - There's no Co-Authored-By line and no mention of AI.
  - Stage only your own files and commit with `git commit -- <paths>`.
- **Each task ends** with `npm test && npm run build` passing. Tasks 4 and 5 also run `npx playwright test`.

## Review Focus

1. **A Pico 2 button to 3V3 with nothing else on the net:** the note appears and never suggests `Pin.PULL_DOWN`. *(Tasks 1 and 2.)*
2. **An Uno button to 5V where the other leg is also on GND:** rule 12 only, with no note. *(Task 1.)*
3. **Uno D2 → shifter HV1, with LV1 → A4988 STEP (VDD on 5V):** today's too-low warning stays (the far side has a driver). *(Task 3.)*
4. **An RDK X3 Module at 1.8 V io:** a pull-up fix names the 1.8 V level, never 3V3. *(Task 2.)*
5. **A read-only shared link at 760 px in Chinese:** one row, with the note's full text available. *(Task 4.)*

---

### Task 1: The no-pull-down data and the to-finish note

**Files:**
- Modify:
  - `src/parts/types.ts`
  - `src/parts/defs/{arduino-uno,arduino-nano,pi-pico-2}.ts`
  - `src/parts/__snapshots__/catalog.pins.json`
  - `src/parts/catalog.test.ts`
  - `src/checks/rules/pinCapability.ts`
  - `src/i18n/checks/pinCapability.ts`
  - `src/i18n/checks/fixtures.ts`
- Test: `src/checks/signal.test.ts` (or the rule's test file)

**Interfaces:**
- Produces: `PinDef.noInternalPullDown?: boolean`. Rule 8 emits a todo warning `pin-capability` for the floating-to-supply case.

- [ ] **Step 1: Failing tests:**
  - **The data:**
    - Uno D0–D13 and A0–A5 have `noInternalPullDown`, and so do the Nano's io pins except A6/A7.
    - Pico 2 GP io pins have it.
    - No other part's pins have it.
    - Every flagged pin's part has a source quoted for it.
  - **Fires:** Uno D2 → button leg 1 with 5V → leg 3 gives exactly one todo `pin-capability` whose fix names D2 and GND. The same happens for a Pico GP15 button to 3V3.
  - **Quiet:**
    - the far side on GND
    - the far side unwired
    - the far side on a supply and GND (rule 12 only)
    - an output on the net
  - **The new fixture:** in both languages.
  - **v1 fixtures:** unchanged.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §1 and settled items 1, 4 and 8. Reuse `floatingInput`'s guards (extract a helper if needed) rather than duplicating them. Regenerate the snapshot: only the new field changes.
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass. Commit with the message `checks: to-finish note for a button on a pin with no pull-down`.

### Task 2: Per-board pull wording

**Files:**
- Create: `src/checks/pullPhrase.ts` (or put it inside `src/i18n/checks/shared` if that's the house pattern)
- Modify:
  - `src/checks/rules/{switchShort,pinCapability}.ts`
  - `src/i18n/checks/{switchShort,pinCapability}.ts`
- Test: the message-function tests, plus `runChecks` tests

**Interfaces:**
- Consumes: `boardLanguage(partType)` from `src/export/pinSetupModel.ts`.
- Produces: a pull-advice builder that, given the board, the pin and the far side (ground or supply), returns which fix shape to use:
  - an Arduino mode
  - a MicroPython `Pin.PULL_UP`
  - gpiozero wording
  - a resistor to the pin's level rail (for a pull-up) or to GND

  It never offers a pull-down on micropython or hobot.

- [ ] **Step 1: Failing tests:**
  - **Rule 12 on each board family:**
    - **Uno:** byte-identical to today's text.
    - **Pico 2:** `Pin.PULL_UP`.
    - **Pi 5:** the gpiozero wording.
    - **RDK X5:** a 10 kΩ pull-up resistor to the pin's level rail, with no "INPUT_PULLUP".
    - **RDK X3 Module at 1.8 V io:** names 1.8 V, never 3V3.
  - **Rule 8 floating message functions:** each language variant, unit-tested.
  - **The Task 1 note on a Pico:** never contains PULL_DOWN.
  - **Chinese:** for each.
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §2 and settled items 1, 5 and 6.
- [ ] **Step 4:** Run `npm test && npm run build`. Both must pass. Commit with the message `checks: pull-up advice worded for each board`.

### Task 3: The level-shifter quiet case

**Files:**
- Modify: `src/checks/rules/voltageMismatch.ts`, `src/i18n/checks/voltageMismatch.ts`
- Test: `src/checks/voltageMismatch.test.ts`

- [ ] **Step 1: Failing tests:**
  - **The R89 case:** ESP32 IO → LV1 and LV1 → A4988 STEP (VDD on 5V) with HV1 unwired gives exactly one `voltage-mismatch`. Its fix is the `powerPinFix` (VDD to 3V3), because that one fits.
  - **The move-to-HV1 fix:** in a design where no power pin fits (a test board), the fix says to move STEP from LV1 to HV1 with HV on the input's supply.
  - **Far side has a driver:** Uno D2 → HV1 with LV1 → STEP still gives today's warning.
  - **Over-voltage unchanged:** an ESP32 pin on a lone HV1 gives today's over-voltage warning, and no output, string or id of that branch changes.
  - **No pin wired to itself:** no fix string contains "LV1 → LV1" or "HV1 → HV1".
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §3 and settled items 2 and 3.
- [ ] **Step 4:** Run `npm test && npm run build`. `v1Designs.test.ts` must not change. Commit with the message `checks: a level shifter channel with nothing on its far side isn't a driver`.

### Task 4: Shared-link top bar and dark-mode polish

**Files:**
- Modify:
  - `src/styles.css`
  - `src/ui/TopBar.tsx` (the read-only note's `title` and accessible name)
  - `src/ui/palette.ts` (`reservedText`, board band, freeze)
  - `src/ui/PartBox.tsx`
  - `src/ui/palette.test.ts`
- Modify: `e2e/smoke.spec.ts`, `e2e/zh.spec.ts`

- [ ] **Step 1: Failing tests:**
  - **Read-only bar:** the note keeps its full text in `title` and its accessible name, and the bar is one row in English and Chinese at 760, 960, 1120 and 1300 px. Add one run with the web font held back.
  - **Palette:**
    - `DARK.reservedText` is ≥ 4.5:1 on the dark panel, and `LIGHT.reservedText` equals today's muted value.
    - A reserved label renders with `reservedText`.
    - The DARK board band is `#3D5266`, its text is ≥ 4.5:1 on it, and the Boards kind colour is ≥ 3:1 against it. If that fails, keep today's band and record why.
    - `Object.isFrozen(LIGHT.wire)` and `Object.isFrozen(LIGHT.kind)`.
    - Exports are byte-identical (the existing test).
- [ ] **Step 2:** Run the tests. They must FAIL.
- [ ] **Step 3: Implement** spec §4, §5 and settled item 7.
- [ ] **Step 4:** Run `npm test && npm run build && npx playwright test`. All must pass. Commit with the message `ui: shared-link top bar stays one row; dark-mode polish`.

### Task 5: Code health and docs

**Files:**
- Create: `src/ui/useMenuKeys.ts`
- Modify:
  - `src/ui/{ExportMenu,MoreMenu,ThemeMenu}.tsx`
  - `src/ui/TutorialCard.tsx`
  - `src/tutorial/steps.ts` (`firstWire` required, plus fixtures)
  - `src/checks/signal.test.ts`
- Modify:
  - `docs/rulings-2026-11-02.md` (R93 for the note and its data; R94 for the pull wording; amend R89 and R92; add the owner's relay decision beside R79)
  - `CHANGELOG.md`
  - `CLAUDE.md` (if a new field or file needs a sentence)
  - `docs/superpowers/specs/backlog/2026-11-08-open-notes.md`
- Test: `src/ui/themeMenu.test.tsx`, the menu tests, `src/ui/tutorialCard.test.tsx`

- [ ] **Step 1: Failing tests:**
  - **ThemeMenu keyboard:** ArrowDown/ArrowUp/Home/End move focus.
  - **Closing:** a click outside closes it.
  - **Phone focus:** on a phone, focus returns to More after a pick.
  - **Tutorial card:** it doesn't frame before it's docked, and `seenMoves` resets when no tutorial runs.
  - **The TCRT5000 quiet test** asserts by rule id.
- [ ] **Step 2:** Run the tests. They must FAIL where behaviour changes. A pure refactor keeps the existing menu tests green.
- [ ] **Step 3: Implement** spec §6 and §7. The backlog note keeps only item 4 (Pico VSYS) and item 2 marked as decided.
- [ ] **Step 4:** Run `npm test && npm run build && npx playwright test`. All must pass. Commit with the message `ui: shared menu keys, tutorial card tidy-ups; docs`.
