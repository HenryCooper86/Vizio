# Vizio: new warnings (switch shorts, floating inputs, weak logic highs)

Date: 2026-11-08. Base: main after the small-fixes round.

## Why

The new-parts round's final review found mistakes that Vizio stays silent about (backlog note, "Rule candidates from the new parts"). A read-only investigation reproduced each one. It ran `runChecks` on probe designs, and its report is at the session scratchpad `recon-rules.md`; this document summarises it. A missed short is the kind of mistake Vizio exists to catch.

## Decisions the owner made (2026-11-08)

1. **Build all the rule candidates.** These are the button and relay shorts, the ESP32 GPIO34–39 floating input, weak logic highs, the ESP32 3V3 relay conflict, and Show flow near a button.
2. **Release:** merge to main locally once the final review passes. Push and deploy only when the owner says so.

## Today (probe results on c735a2d)

| Design | Today |
|---|---|
| Uno: D2→button leg 1, GND→leg 2, 5V→leg 3 | nothing |
| Uno: 5V→leg 1, GND→leg 3 | nothing |
| Uno + relay: COM→5V, NO→GND | nothing (`newParts.test.ts:92` asserts this) |
| Uno + relay: COM→5V, NC→GND (short at rest) | nothing |
| ESP32 GPIO34→leg 1, GND→leg 3 | nothing |
| ESP32 → A4988 STEP/DIR, A4988 VDD on ESP32 5V (needs 3.5 V high) | nothing |
| RDK X3 Module at 1.8 V io → L298N IN1 (needs 2.3 V) | nothing |
| Relay VCC on ESP32 3V3 (USB) | two warnings, with fixes that disagree |
| Uno 5V → HC-SR04 VCC and → button leg 1 | the HC-SR04's power wire doesn't animate |

## New part data

Every field is sourced or, where it isn't, explicitly argued below. The pins snapshot changes on purpose, and `catalog.test.ts` gets the facts.

1. **`switches` on a part:**
   - **Shape:** `{ a, b, when: "pressed" | "on" | "off" }[]`. It lists which contact pins the part's switch joins, and when. Vizio never models the switch's state.
   - **Push button:** p1↔p3 when pressed. The ties carry it to p2 and p4.
   - **Relay:** COM↔NO when on, and COM↔NC when off (at rest).
   - **Source:** this is topology already stated in each description, and the relay's "form C" wording. It carries no figure.
   - **Catalog test:** every part with contact pins has `switches`, and every id in them is a contact pin.
   - **Shared code:** a helper (`src/checks/switches.ts`) replaces `pinSetupModel.farContacts`'s `label === "COM"` guess, and the export uses it too.
2. **`noInternalPull` on ESP32 DevKitC GPIO34–39.**
   - **Source:** ESP32 datasheet v5.3, Appendix A.1, Table 6-1 note 2: "These pins do not feature an output driver or internal pull-up/pull-down circuitry". The PDF is already in the def's sources. Complete the def's truncated quote.
   - **Export:** `pinSetupModel` uses this field, not `!canDrive`, for its 10 kΩ note. The RDK rule stays as it is.
   - **Left out:**
     - The ESP32-S3 has no input-only pins.
     - The RDK pulls are undocumented, not documented as absent, so they get nothing.
3. **`minHigh` on input pins:** `Figure | { ofLevel: Figure }`, the lowest level that reads as high.
   - **A4988 inputs:** `{ ofLevel: 0.7 }`. Source: the Allegro datasheet's VIN(1), already quoted at `a4988.ts:33`. Their `logic` already follows VDD.
   - **TB6612 inputs:** `{ ofLevel: 0.7 }`, from the TB6612 datasheet's VIH, already quoted at `tb6612fng.ts:30`. This reverses ruling R15, which parked it only because the field was missing.
   - **L298N IN1–4 and ENA/ENB:** 2.3 V, from the L298 datasheet's ViH, already quoted at `l298n.ts:72`.
   - **Relay module IN: no figure, so no warning.** The only source (Random Nerd Tutorials) gives the turn-on threshold, "below about 2 V". By that figure a 3.3 V high releases the relay. Any minimum-high figure would be invented. *(Claude's call. Principle: wrong data is the worst bug.)* The description's "about 2 V" gets its RNT citation in a comment. The 3.3 V doubt stays as wording in the description, as today.

## The changes

### A. New rule 12: `switch-short` (problem)

- **When it fires:** for each switch pair (a, b) on a part, when one side's net has a live supply and no ground, and the other side's net has a ground and no live supply.
  - **Second branch:** both sides live at different nominal voltages. Closing the switch ties two supplies together.
- **When it stays quiet:**
  - Either side is unwired, or both are on one net. A button with both wires on one side is rule 11's.
  - The supply side is unpowered.
  - `power-wrong-place` already fires on either side's net, for example the ground side already has a live supply, or the supply side has 5V on a signal pin as in D2+5V on legs 1/2 with GND on leg 3. That warning comes first. Once the maker fixes it, rule 12 appears if the short is still there. *(Claude's call, after the builder check: one mistake, one warning at a time.)* Use the same per-net branch test power-wrong-place uses, exported from it, not a second copy.
  - Battery packs in series, which follow `short()`'s `inSeries` exemption.
  - Two buttons in series.
- **One warning per part.** It lists the switch's contact wires and its parts: the switch, the supply's part and the ground's part.
- **The `id`** is built from the contact pin keys on both sides.
- **Copy by `when` (English, as the base):**
  - **pressed:** "Pressing <button> joins <Uno's 5V> to GND: a short."
  - **on:** "When <relay> switches on, its COM joins NO and wires 5V straight to GND."
  - **off:** "While <relay> is off, COM is joined to NC, so 5V is shorted to GND as soon as the board has power."
- **Why:** a short pulls the supply down, which can reset the board, heat the wires, or damage the USB port or regulator. Match the house voice of `power-wrong-place.short`.
- **Fix for a button:**
  - **If the ground side also holds a board io pin** (the D2/GND/5V case): "Take GND off <leg>, and wire <other leg> to GND instead of 5V. Then set D2 to INPUT_PULLUP."
  - **Otherwise:** "Wire one side of the button to a board pin, not straight to 5V or GND."
- **Fix for a relay:** "A relay's COM and NO switch a load: put the load (motor, lamp) between NO and GND, not a bare wire."
- **Order:** it goes last in `RULE_ORDER`, after `switch-same-side`. Update the rule count everywhere: `types.ts`, `index.ts`, the CLAUDE.md "eleven", and the `ALL_RULES` test list.
- **Text:** in a new `src/i18n/checks/switchShort.ts`, in English and Chinese. Add glossary entries: 公共端 (COM), 常开 (NO), 常闭 (NC), 按下 (press).
- **Test update:** `newParts.test.ts:92` flips to exactly `["switch-short"]`.

### B. Rule 8 `pin-capability`: a floating ESP32 input

- **When it fires:** a net with an io pin that has `noInternalPull`, at least one contact pin, and nothing else setting the level (no `output`, `shifted` or pull-up input). The switch's far side is wired to ground or a supply. Either way, the pin floats while the switch is open.
- **When it stays quiet:**
  - The far side is unwired.
  - Rule 12 fires for that switch.
- **Copy:** says the pin has no internal pull-up or pull-down, so while the button isn't pressed it reads random values.
- **Fix, depending on where the switch's far side goes** *(Claude's call, after the builder check)*:
  - **Ground:** "Move the wire to a pin with a pull-up (for example IO32, IO33, IO25) and use INPUT_PULLUP, or add a 10 kΩ resistor from IO34 to 3V3."
  - **A supply:** "Move the wire to a pin with a pull-down (for example IO32) and use INPUT_PULLDOWN, or add a 10 kΩ resistor from IO34 to GND."
  - **Pin names:** name free pins with `freePins`.
  - **Source:** the claim that the ESP32's other GPIOs have internal pull-ups and pull-downs comes from the same datasheet table. The builder checks it there and cites it beside the field.
- **One warning per io pin.** The text goes into `pinCapability`'s message module, in English and Chinese.

### C. Rule 2 `voltage-mismatch`: a high that's too low

- **When it fires:** the net has one driver (an `output`, a `shifted` pin, or an io pin driving an input) whose level is below an input's resolved `minHigh`. For `ofLevel`, that's the fraction times the input's own resolved level.
- **When it stays quiet:**
  - The input's level is unresolved.
  - There are two or more drivers on the net.
  - The net has a live supply (the existing R20 skip).
  - The existing over-voltage branch fired on that net. Keep one warning per net.
- **Firmness:** firm when every figure is sourced; it says "may" when any figure is an estimate.
- **The `id`:** `warningId("voltage-mismatch", [driver, ...victims, "low"])`, so it never collides with the over-voltage id.
- **Fix:**
  1. **For `ofLevel` victims:** name a power pin on the driver's board whose voltage × fraction ≤ the driver's level and that fits the follow pin's input range. For example: "Wire A4988's VDD to ESP32 DevKitC's 3V3 instead (it takes 3–5.5 V)."
  2. **Otherwise:** the catalog level shifter, with the board on LV and the input on HV. This needs new copy for that direction.
- **Text:** new English and Chinese entries in `src/i18n/checks/voltageMismatch.ts`.
- **Fixtures to check:** the v1 fixtures must not change. Run `v1Designs.test.ts`.

### D. ESP32 3V3 relay: one warning

- **Problem:** two rules fire for the same mistake. `power-wrong-place.tooLow` says to move the relay to 5V, and `too-much-current` says to give it its own supply. The root mistake is the wrong rail, and moving to 5V clears both.
- **Fix:**
  - A shared predicate, `underFed(ctx, net, pin)`, is tooLow's victim filter. `tooMuchCurrent.supplyOf` uses it to leave under-fed loads out of its count. Other loads on the rail still count.
  - `designSupply` sums the draw of all of tooLow's victims, not just the first. Today, relay + SG90 on 3V3 is told to move to a 5V that can't carry both.
- **Tests:**
  - ESP32 3V3 + relay gives exactly `["power-wrong-place"]`.
  - A correctly rated overload on the same rail still warns.
  - With relay + SG90, tooLow doesn't suggest a rail too small for both.

### E. Show flow next to a switch

- **What it does:** a wire gets a direction only if it's the same with every switch open and with every switch closed.
- **How:**
  - Drop `contact` from `STILL_NET_KINDS`.
  - Never map a wire that ends on a contact pin, so the switch's own wires stay still.
  - Compute the map twice: as designed, then with a synthetic wire per `switches` pair. Keep only the wires on which both runs agree.
  - The second run happens only when the design has a part with switches. It stays cached per design.
- **Tests (`flow.test.ts`):**
  - **5V → HC-SR04 VCC plus 5V → leg 1, D2 → leg 3:** the VCC wire moves, and the leg wires stay still.
  - **5V → leg 1, GND → leg 3:** the 5V net stays still.
  - **Relay COM on 5V, NO on a motor:** the whole 5V net stays still. Closing the switch puts the motor on that net, and a motor keeps a net still (R68). That's an expected consequence of "the same both ways". *(Claude's call, after the builder check.)*
  - **Relay with VCC on the Uno's 5V, COM on a separate battery +, NO on a motor:** the relay's VCC wire moves, and COM and NO stay still.

### F. A4988 to-finish text

- **The problem:** today the RST/SLP to-finish hint says "or both to a logic-high pin". If the maker follows it with the board's 5V, power-wrong-place says to take that wire off.
- **The fix:** reword it as "a board pin you set HIGH in code" (and the Chinese).

## Fixtures (`src/i18n/checks/fixtures.ts`) and tests

- **Fixtures:** one per new branch, each in English and Chinese:
  - button pressed short
  - the D2/GND/5V case (says INPUT_PULLUP)
  - relay on
  - relay at rest
  - button across 5V/3V3
  - ESP32 GPIO34 floating
  - ESP32 → A4988 with VDD on 5V
  - RDK X3 Module 1.8 V → L298N IN1
  - ESP32 → TB6612 with VCC on 5V
- **Quiet cases:**
  - packs in series
  - two buttons in series
  - an unpowered board
  - relay COM→5V, NO→motor
  - GPIO32 + button
  - GPIO34 + button + TCRT5000 DO
  - A4988 VDD on 3V3
  - Uno → A4988
  - two drivers on a net
- **Elsewhere:**
  - `strayEnglish` covers the new Chinese.
  - Each copy field is ≤ 160 characters (`COPY_MAX`).

## Rulings

- **New rulings:** R77 onward, one per change A–F.
- **Amended rulings:**
  - R15 (reversed)
  - R68 (the flow rule)
  - R72 and R73 (their "not modelled" clauses for switch state and minimum high)

## Parked for the owner (into the backlog note, not built)

- **A button to 5V on an Uno pin with no resistor** also floats, because the ATmega328P has pull-ups only. A warning would need a per-board "internal pull-down" fact, and it would fire on a common beginner layout that the pin-setup export already notes. That's the owner's call.
- **A relay driven at 3.3 V:** no sourced threshold exists (see above).

## Anti-goals

- Any warning resting on an invented figure.
- Two warnings for one mistake.
- Changes to existing English copy beyond the A4988 hint.
- Changing which warnings the v1 fixtures raise.
