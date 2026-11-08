# Vizio: six new parts

Date: 2026-11-08. Base: main after the cleanup round.

## Why

Beginner robots keep reaching for a few parts the catalog lacks: a small screen, a stepper, Bluetooth, a relay and a button. Each one comes with a classic wiring mistake that Vizio can catch:
- the HC-05's RXD is 3.3 V and not 5 V tolerant
- the stepper driver needs 8 V or more on VMOT
- a button has both wires on legs that are always joined

## Decisions the owner made (2026-11-08)

1. **The parts:**
   - SSD1306 0.96" I²C OLED (4-pin)
   - A4988 stepper driver carrier
   - NEMA 17 stepper motor
   - HC-05 Bluetooth module (6-pin breakout)
   - 5 V single-channel relay module
   - 6×6 mm push button
2. **Release** as every round: push and deploy after the final review passes.

## Research

`/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/parts-research.md` has the proposed pins, every figure with its source URL, the uncertainties, prices and JD queries. The builder reads it, re-opens each source it cites, and keeps only figures it can see printed there. Anything else is `estimate: true` with a comment, as the catalog already does.

## The data model: a new `contact` pin kind

The relay's COM/NO/NC terminals and the button's legs are passive switch contacts. None of today's eleven pin kinds fits them, since each existing kind has power or signal meaning that the rules act on.

- **`contact`:** "a switch contact: no voltage or direction of its own; what it joins depends on the switch." *(Claude's call.)*
- **Checks** ignore contact pins:
  - A contact is never a source, a load, a driver or a signal end.
  - `wireFlow` leaves any net with a contact still. The switch may be open, so a direction there could be wrong.
- **Nets:** a contact pin sits on its net like any other pin. Nets never join across an open switch: Vizio doesn't model pressed or released, so the two sides stay separate nets.
- **The pin table and wire colouring** treat a contact wire as signal, unless the other end is power or ground. Then the existing type rules apply.
- **UI and i18n:**
  - Wherever pin kinds are named or styled (the pin card, legends, i18n of kinds), the new kind gets its English and Chinese name: "switch contact" / 开关触点.
  - The type check and coverage tests enforce this.

## Rule 11: `switch-same-side` (problem)

A part whose contact pins are tied in groups, like the button (1–2 always joined, 3–4 always joined), does nothing if every wired contact sits in one tie group.

- **Fires when:** two or more of the part's contact pins are wired, and all of them are in the same tie group.
- **Copy** (problem, why, fix): "Both wires on Push button go to legs that are always joined (1 and 2), so pressing it changes nothing. Move one wire to a leg on the other side (3 or 4)." The real labels are used, with Chinese in the checks' i18n module.
- **One mistake, one warning:** it fires once per part.
- **Order:** it registers in `RULES` and `RULE_ORDER` among the problems.
- **The relay** has no ties between COM, NO and NC, so the rule never fires on it.
- **Ruling R72** logs the new kind and the rule.

## The parts

Pin ids, labels as printed, kinds and figures come from the research file. Where it flags a choice, these are the calls:

1. **SSD1306 OLED** (`ssd1306-oled-i2c`, Helpers).
   - **Pins:** GND, VCC, SCL, SDA, in the common order printed on the module.
   - **VCC:** 3.3–5 V. The 5.5 V maximum is an estimate.
   - **SDA/SCL:**
     - `pullUp` (onboard) and `needs` I²C caps, like the GY-521.
     - Logic follows the module's onboard 3.3 V regulator, as on the GY-521.
     - Tolerance: follow the GY-521's ruling R22 reasoning (open-drain with pull-ups to the module's rail), stated in a comment.
   - **Draw:** about 20 mA, an estimate.
   - **Description:** mentions the 0x3C address and that some boards are 3.3 V only.
2. **A4988 stepper driver** (`a4988`, Drivers). It has the 16 pins in Pololu's order.
   - **VMOT:** 8–35 V. Its own draw is IBB 4 mA. As ruling R6 says, motor current isn't passed through drivers.
   - **VDD:** 3–5.5 V.
   - **Inputs** follow VDD, 5.5 V absolute max:
     - STEP and DIR are required.
     - EN and MS1–MS3 are optional; they're pulled down on the board.
     - RST and SLP are required, each with a to-finish fix: "Wire RST to SLP's net, or both to a logic-high pin."
   - **Coil outputs** 1A/1B/2A/2B are `motor-out`, drawing from VMOT.
   - **The two GNDs are tied.**
   - **Description:** the ≥47 µF capacitor across VMOT, setting the current limit before connecting the motor, about 1 A per phase without a heatsink, never plugging or unplugging the motor while powered, and that 1A/1B is one coil and 2A/2B the other.
   - Coil labels are as on the Pololu silkscreen. The builder confirms them from Pololu's page or pinout image. If they can't be confirmed, use the labels and note it.
3. **NEMA 17 stepper** (`nema17-stepper`, Motors). It uses Pololu item 2267's figures (2.8 V, 1.68 A per coil, 1.65 Ω).
   - **Pins:** four `motor-in` pins labelled A+, A−, B+, B−. No wire colours are claimed, because sellers differ.
   - **drawMa:** 1680 per the existing motor convention. The power budget counts a motor once.
   - **Description:** says which pins are one coil, and that the colours vary by seller, so check with a meter.
4. **HC-05** (`hc05-bluetooth`, Helpers). Pins in the common order: STATE, RXD, TXD, GND, VCC, EN.
   - **VCC:** 3.6–6 V.
   - **RXD:** an input at 3.3 V logic, `tolerant5V: false`. A 5 V Uno TX into it gets the existing voltage warning.
   - **TXD:** an output at 3.3 V.
   - **STATE** is an output and **EN** is an input, both optional.
   - There's no `needs` on RXD/TXD, because SoftwareSerial on any pin is common.
   - **Draw:** 45 mA pairing (drawMa), a few mA connected (typicalMa from the source, or an estimate).
5. **5 V relay module** (`relay-module-5v-1ch`, Helpers).
   - **Pins:**
     - **IN:** an input that follows VCC, 5 V tolerant, required, no `needs`.
     - **VCC:** 4.5–5.5 V (an estimate), draw 90 mA (an estimate: coil 71.4 mA from the Songle sheet plus LED and optocoupler).
     - **GND.**
     - **COM, NO, NC:** `contact`, optional.
   - **No setting.**
   - **Description:**
     - most modules are active LOW
     - the relay's form C rating is 7 A at 30 VDC
     - Vizio is for low-voltage wiring, so don't wire mains
     - on a 3.3 V board, an active-LOW module powered from 5 V may not switch off reliably
6. **Push button** (`push-button-6mm`, Helpers).
   - **Pins:** four `contact` pins labelled 1, 2, 3, 4, with ties [1, 2] and [3, 4]. The 1–2 pair is on the left, 3–4 on the right.
   - **No figures.**
   - **Description:** each side is joined inside, and pressing joins the sides. Wire one side to a board pin and the other to GND, and use `INPUT_PULLUP` in code (or a 10 kΩ resistor).

**Every part** has the following:
- a USD price estimate, a JD query, and `estimatedCny`, following R62–R64
- a `PARTS_ZH` entry
- facts and pinned-figure tests in `catalog.test.ts`
- an updated pins snapshot
- a README parts-list line, checked by the existing sync test

## Anti-goals

- A figure that isn't printed in a cited source but isn't marked `estimate`.
- Any change to existing parts' figures or warnings, or a new warning on any existing design, fixture or example. The new rule only sees parts with contact pins.
- Modelling pressed and released states, I²C address collisions, coil pairing, minimum logic-high, or the relay load side's current. They're noted as candidates, not built.

## Tests

- **Contact kind:**
  - nets keep contacts as plain members
  - no rule treats a contact as a source, a load or a signal
  - `wireFlow` leaves contact nets still
- **Rule 11:**
  - the button with 1 and 2 wired fires
  - 1 and 3 wired is quiet
  - one wire is quiet
  - the relay is never flagged
  - the Chinese copy passes strayEnglish
- **Classic mistakes per part** (fixture designs):
  - Uno D1 → HC-05 RXD warns about the voltage
  - A4988 VMOT on a 4×AA pack (6 V) warns "may be too low"
  - NEMA 17 coil on an Uno pin warns `motor-on-pin`
  - OLED SDA on a non-I²C pin warns about capability
  - the relay on an Uno 5V stays inside the budget
- **The clean designs end with no warnings:**
  - Uno + OLED on A4/A5
  - Uno + A4988 on a 6×AA pack + NEMA 17 (RST and SLP wired, with a shared ground)
  - Uno + HC-05 through the level shifter
  - Uno + relay
  - Uno + button
- **Smoke:** add one new part from the library in the desktop project.

## Left to the builder

- Pin side layout, matching each board's physical rows.
- The exact description wording, in the voice of the existing descriptions, and its Chinese per GLOSSARY.md.

## Settled after the builder check *(Claude's calls)*

1. **A same-side button really joins its nets.** Legs 1 and 2 are joined inside the part, so `buildNets` puts "D2 on leg 1, GND on leg 2" on one net. That's electrically true: the pin always reads LOW.
   - Rule 11 is the one warning for it.
   - If another rule also fires on a net that runs through a button's tie group, rule 11 pre-empts it there, following the existing pre-emption pattern (one mistake, one warning). Today that could be a board pin straight to ground, or a supply shorted to ground through the button.
   - **Tests:** "D2 on 1, GND on 2" gives only `switch-same-side`, and "5V on 1, GND on 2" gives only `switch-same-side`. If an existing rule's short-to-ground warning is the more useful one there, rule 11 stays quiet instead. The builder probes and says which, and the final test pins it.
2. **The stepper's figures.** `drawMa` and `typicalMa` are both 1680 (an estimate). A stepper draws its coil current whenever it's energised, holding included. The supply-side current under a chopper driver is lower, so this errs high.
   - The clean A4988 fixture uses the 6×AA pack at its default cells. If it doesn't end clean, the builder reports which rule fires and why, instead of changing figures to make it pass.
3. **Fixture settings.** Fixtures use each part's default settings. The "VMOT too low" case uses the 4×AA pack (6 V alkaline by default).
4. **The `contact` kind's other touch points:**
   - SelectionCard's `pin.kind` switch, with words in both languages
   - `unfinished.ts`'s `GROUPS`: contacts are never `required`, and a catalog test enforces it
   - every exhaustive `PinKind` mapping the type check finds

   Wire colouring stays in `wireType` (pinTable.ts). A contact wire is signal unless the other end is power or ground.
5. **The button has no required pins.** Placed but unwired, it raises nothing, like other parts with optional pins only. Its labels are 1–4 with no `tieNames`, and it has no power pins, so the Power tab skips it.
6. **The A4988's two GND pins** follow the L298N/TB6612 pattern for ties and `tieNames`.
7. **Categories.** The OLED, HC-05, relay and button go in Helpers. No new category.
8. **The A4988's EN** is optional.
