# Vizio: backlog round

Date: 2026-11-09. Base: main at 9ac7b2d (deployed).

## Why

The 2026-11-08 rounds left a backlog note (`docs/superpowers/specs/backlog/2026-11-08-open-notes.md`) plus a list of deferred review findings. The owner asked to clear them.

## Decisions the owner made (2026-11-09)

1. **A button on an Uno or Nano pin, wired to 5V on its other side, with no resistor:** this gets a **to-finish note**, not a problem warning.
2. **A relay module driven by a 3.3 V board:** no warning. The part description keeps its wording, because no sourced threshold exists (R79).
3. **Scope:** clear the backlog. That covers both answers above, plus everything below.
4. **Release:** push and deploy after the final review. The owner said so for this round on 2026-11-09: "go ahead and deploy when it's done".

## The changes

### 1. A button wired to a supply on a pin with no internal pull-down (to-finish note)

**Data.** A new io-pin field, `noInternalPullDown?: boolean`, means the pin has an internal pull-up but no pull-down.
- **Where it's set:** on the Uno and Nano digital and analog io pins.
- **Source:** the ATmega328P datasheet already in the Uno's sources. The builder quotes the line that says each port pin has an optional internal pull-up and names no pull-down, and records the section.
- **Where it isn't set:**
  - The ESP32, ESP32-S3, Pico 2 and Pi 5 have both pulls. The builder confirms each against the datasheet or doc already in that part's sources and cites it in a comment. Where it isn't confirmed, nothing is set; this field never guesses.
  - The RDK boards' pulls are undocumented (R74), so they get nothing.
  - `noInternalPull` (ESP32 GPIO34–39) already covers "no pulls at all".

**Rule.** This is a new branch of rule 8 `pin-capability`, with severity **todo**.
- **When it fires:** the net holds an io pin with `noInternalPullDown` and a contact pin. Nothing else sets the net's level (the same guards as `floatingInput`). The switch's far side is a live supply.
- **Ground on the far side:** that's quiet. INPUT_PULLUP works there.
- **It also stays quiet when:**
  - rule 12 fires for that switch
  - the far side is unwired
- **One note per io pin.** Reuse `floatingInput`'s structure and helpers rather than writing a second copy.
- **Copy (English, as the base):**
  - What: "D2 floats while the button is up."
  - Why: "The Uno's pins have a pull-up but no pull-down, so with the button to 5V, D2 reads random values until it's pressed."
  - Fix: "Wire the button to GND instead of 5V and set D2 to INPUT_PULLUP, or add a 10 kΩ resistor from D2 to GND."
  - Chinese per the glossary; every field is ≤ 160 characters.
- **Existing tests:** this note will appear on existing fixtures and examples that wire a button to 5V. Update each one whose expectation changes. The v1 fixtures have no buttons, so they shouldn't change; verify with `v1Designs.test.ts`.

### 2. Pull-up wording follows the board

Rule 12's `pullupFix` and rule 8's floating fixes name `INPUT_PULLUP` (Arduino) for every board. Instead, word the mode by board, using `boardLanguage` from `src/export/pinSetupModel.ts`:
- **arduino:** `INPUT_PULLUP` (today's text).
- **micropython (Pico 2):** `Pin.PULL_UP`.
- **gpiozero (Pi 5):** "turn on its pull-up (gpiozero's `Button` does this by default)". The builder may tighten this wording, but it must stay accurate for gpiozero.
- **hobot (RDK) and boards with no pull-up documented:** never name an internal pull-up. Offer "add a 10 kΩ resistor from <pin> to 3V3" instead, matching the pin-setup export's note.
- **`INPUT_PULLDOWN`** (rule 8, supply side) is worded the same way: `Pin.PULL_DOWN` on micropython; on hobot, the resistor to GND.

Every existing English string for the Uno, Nano, ESP32 and ESP32-S3 stays byte-identical. Tests cover one design per language.

### 3. The level-shifter quiet case (R89)

**Today:** an ESP32 pin wired into a level shifter's LV1, with LV1 also wired to an A4988 input whose VDD is on 5V, gets no too-low warning. The ESP32 pin and the shifter channel count as two drivers on one net.

**The fix:** a `shifted` channel doesn't count as a driver on a net when its opposite side (HV1 for LV1, and the other way round) has no driver of its own. With nothing on the far side, the channel only passes a level through and isn't a source. The too-low warning then fires.

The fix text must make sense here. The A4988 belongs on HV1 with HV on its VDD supply, so the fix says to move the A4988 input to HV1 rather than offering the generic shifter copy that reads "LV1 → LV1". `outputs-fighting` and every other rule that counts drivers must not change; this exemption lives only in voltage-mismatch's driver count. Update R89 in the rulings and remove the item from the backlog note.

### 4. The shared-link top bar

A read-only shared link's top bar wraps below about 1325 px (English) and 1245 px (Chinese). **The fix:** from 760 px it stays one row, like the editable bar.
- **The read-only note** shrinks with an ellipsis and keeps its full text in a `title` and in its accessible name.
- **The actions stay at full size:** "Make a copy" and the other buttons are never cut off.
- **Tests:** an e2e in English and Chinese at 760, 960, 1120 and 1300 px, plus one width with the web font held back (see the topbar-fix test).

### 5. Dark-mode polish (from the dark-mode final review)

1. **Reserved pin labels:** a new palette field `reservedText`. DARK is `#7E8B97` (≥ 4.5:1 on the dark panel). LIGHT keeps today's value exactly, so exports stay byte-identical. The reserved-pin dot keeps `muted`.
2. **The dark board band:** `#3D5266`, if the palette tests still pass: the band text is ≥ 4.5:1 and the Boards kind colour is ≥ 3:1 against it. If they don't, keep today's value and say so in the report.
3. **`LIGHT` and `DARK` are frozen** (deep, at least `wire` and `kind`).

### 6. Code health (deferred minors)

1. **A shared hook, `useMenuKeys(rootRef, selector, close)`,** replaces the three copied keyboard handlers in ExportMenu, MoreMenu and ThemeMenu. Add ThemeMenu unit tests for:
   - the arrow keys, Home and End
   - closing on a click outside
   - focus returning to More after a pick on a phone
2. **Tutorial card:**
   - Skip framing until the card is docked (no first measure of an unfolded, uncapped card).
   - Reset `seenMoves` when no tutorial runs.
   - Clear the deferred `setTimeout`.
   - Make `TourState.firstWire` required.
3. **The floating input's quiet test** (`signal.test.ts`, TCRT5000) asserts by rule id, not by an English substring.

### 7. Docs

- **Rulings:**
  - R93 for the to-finish note and its data, citing the sources.
  - R94 for the per-board pull wording.
  - Amend R89.
  - Record the owner's relay decision beside R79.
- **CHANGELOG:** add entries under Unreleased.
- **Backlog note:**
  - Remove items 1, 3 and 5 and the shared-link section.
  - Item 2 becomes "decided 2026-11-09: no warning".
  - Item 4 (the Pico VSYS borderline case, which rests on an estimate) stays.

## Anti-goals

- Any figure or pull fact without a source.
- Two warnings for one mistake. In particular, the new note never appears beside rule 12 or rule 8's floating problem for the same pin.
- Changing English warning text for the Uno, Nano or ESP32 boards, apart from the new note.
- Changing the light theme, or making exports differ.

## Left to the builder

- The exact gpiozero wording, within accuracy.
- How the read-only note's accessible name carries the full text.

## Settled after the builder check (Claude's calls)

1. **Pico 2 pull-downs.** RP2350 erratum E9 makes the internal pull-down unreliable, and R74 and `pinSetupModel.ts` already avoid it. So:
   - Pico 2 GP io pins get `noInternalPullDown`, citing E9 and the source R74 already uses.
   - The new note covers a Pico button wired to 3V3.
   - Vizio never offers `Pin.PULL_DOWN`. On micropython the supply-side fix is "add a 10 kΩ resistor from <pin> to GND". §2's `Pin.PULL_DOWN` line is withdrawn.
2. **What counts as the far side's own driver (§3).** It's any `output`, `io` or `shifted` pin on the opposite channel's net other than the channel itself, whether or not that net holds an `input`. The exemption applies only to the too-low branch. The over-voltage branch and `driversOf` as `tooHigh` uses it don't change. R89's "two drivers is rule 6's case" premise is wrong (`outputsFighting` counts only `output` pins); correct it in the amendment.
3. **Which fix wins in the R89 case.** `powerPinFix` stays first: moving VDD to 3V3 is the simpler, valid fix. "Move <input> from LV1 to HV1, with HV on <input's supply>" replaces only the shifter fallback, and only when the opposite pin is unwired. Otherwise the existing shifter copy is used, but it must never print a pin to itself (no "LV1 → LV1").
4. **Nano A6/A7.** These `analogOnly` pins get no new field. Add the ATmega328P datasheet (the URL the Uno already cites) to the Nano's sources; it's the same chip.
5. **The resistor's rail.** It goes to the pin's own logic level: name a live board rail whose volts equal the pin's level. If there's none, say "<level> V". On RDK hobot boards, the wording says "add a 10 kΩ pull-up resistor from <pin> to <rail>".
6. **Reach of the per-board wording.** Rule 12 and the new note are tested through `runChecks` on one design per language. Rule 8's floating branch can only fire on the ESP32 today, so its other-language wording is covered by unit tests on the message functions only.
7. **Read-only top bar.** "Make a copy" lives in `ShareBanner`, its own row, which is out of scope. Only the `.save-readonly` note changes: it joins nowrap from 760 px and shrinks with an ellipsis, with its full text in `title` and its accessible name. Amend R92.
8. **§1's prediction about existing tests is wrong.** No existing expectation changes. Add a new fixture in `src/i18n/checks/fixtures.ts`.
