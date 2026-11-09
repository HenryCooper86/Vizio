# Vizio: second backlog round

Date: 2026-11-09. Base: main at d2ac5f2 (deployed).

## Why

The backlog note (`docs/superpowers/specs/backlog/2026-11-08-open-notes.md`) has four items left. The owner asked for all four, then a deploy.

Recon of today's behaviour (with file:line references) is in the controller's scratchpad note `recon-backlog2.md`; the facts it established are repeated here where the design rests on them.

## Decisions the owner made (2026-11-09)

1. **A switch that puts a supply above a pin's limit onto the pin** is a **problem** on every board, the Pico 2 included. The RP2350 datasheet says GP0–25 tolerate 5.5 V while IOVDD is powered, but Vizio already treats a direct 5 V wire to a Pico pin as a problem (the pin defs say "taken cautiously"), and the switched case reads the same way.
2. **Release:** push and deploy after the final review ("deploy when done").

## The changes

### 1. Over-voltage through a switch (rule 2, problem)

**Today.** A board io pin wired to one side of a button or relay, with a live supply on the other side, never has its volts compared with the pin's limit: nets never merge through a switch, so rules 2, 3 and 12 cannot see it. A Pico GP pin to VBUS and an Uno D2 to a 7.4 V battery get only the R93 to-finish note ("floats while the button is up"); a Pi 5 GPIO, an ESP32 or an ESP32-S3 pin to its board's 5V pin gets nothing at all. The same mistake wired directly is a rule 3 problem.

**The rule.** A new branch of rule 2 `voltage-mismatch`, severity **problem**. It fires when:
- a board `io` pin sits on a net with a switch contact, and nothing else on that net sets the level (the same guards as `switchRead` in `src/checks/rules/pinCapability.ts`: no output, shifted, pulled-up input, ground, other io pin or live source);
- a far contact the switch can join to it (`farContacts`) sits on a net with a live supply (`ctx.power.netVolts`), and the supply's top volts (`sourceVolts(def).top`, falling back to `nominal`) are above the pin's limit (below);
- rule 12 does not fire for that switch (`shortsSupply`), and the far net has no ground (ground plus supply is rule 12's short).

Any one far net that qualifies is enough (a relay with NO on 5V and NC on GND fires: 5 V reaches the pin in one state). One warning per io pin, naming the highest-volt supply. The estimate flag follows the supply figure (a 4.7 V VSYS gives "may").

**The pin's limit.**
- A pin with `tolerant5V !== true` uses `limitOf` as the over-voltage branch does today (3.6 V firm; a pin below 2.5 V gets its own level + 0.3 V as an estimate).
- A `tolerant5V: true` pin has no limit in the data today, so it gets a new optional io field, **`maxSignalVolts?: Figure`** ("the most a signal pin may be driven to"). It is set on the Uno's and Nano's io pins from the ATmega328P datasheet already in both parts' sources (absolute maximum ratings: "Voltage on any Pin except RESET with respect to Ground … VCC + 0.5 V", so 5.5 V at 5 V VCC); the builder quotes the line and its section in a comment. Rule 2 uses it as the limit where present.
- A `tolerant5V: true` pin without `maxSignalVolts` has no known limit and stays quiet. This field never guesses.
- `catalog.pins.json` changes only by the new field.

**One mistake, one warning.** When this branch fires for a pin, the R93 to-finish note (`noPullDown`) and rule 8's floating-input branch do not fire for the same pin: the problem's fix (move the switch to GND, use the pull-up) also finishes the pin. Share the switch-reading helper rather than copying it: `switchRead` moves to a shared module (`src/checks/rules/shared.ts`, or its own file) and both rules call it.

*Settled after the builder check:* today's `switchRead` keeps only the first supply it finds and reports "ground" as soon as any far net has ground, which cannot serve the relay case above (NO on 5V, NC on GND must fire and name the 5 V supply). The shared helper therefore collects **every** qualifying far net (its kind, live volts and supply pin); rule 8 derives its `side` and `supply` from that list exactly as today, and the new branch takes the highest-volt supply among the far nets with a live supply and no ground. Rule 8's results do not change.

**Copy (English as the base; Chinese per `GLOSSARY.md`; ≤ 160 characters per field).** Follow rule 12's switch sentences (R83, R84: a button is "Pressing <button> …", a relay is "When <relay> switches on, its COM joins NO and …", at rest "… for as long as the relay stays off"), and rule 2's existing why:
- What: "Pressing Push button puts 5 V from Raspberry Pi Pico 2's VBUS (pin 40) onto GP15 (pin 20), which can't take 5 V." ("may not take" and "about 4.7 V" when the supply figure is an estimate, as rule 2's `sends` does.)
- Why: rule 2's `why` ("Too much voltage can permanently damage GP15 (pin 20), or the whole Raspberry Pi Pico 2.").
- Fix: the switch moves to ground and the pin gets its pull-up, through `pullAdvice` (R94): "Wire the button to GND instead of VBUS (pin 40) and set GP15 (pin 20) to Pin.PULL_UP." On an RDK board the resistor wording; for a relay, "Wire the relay's contact to GND instead …".

**Pin setup export.** `farSide` in `src/export/pinSetupModel.ts` gains an answer for a supply above the pin's limit (the same comparison, through the shared helper or the same figures). Such a pin is an input with a new note, `switch-over`, in both languages: "wire the switch's other side to GND instead (then use a pull-up): <supply> is more than this pin can take" (the builder may tighten it). It never suggests a pull-down there. The existing Pico golden files do not change (they use GND buttons); a new test covers the Pico VBUS case.

### 2. The Pico VSYS borderline case (rule 2, "may" warning)

**Today.** VSYS is `4.7 V, estimate` (VBUS minus a Schottky drop the datasheet does not print). 0.7 × 4.7 = 3.29 V ≤ 3.3 V, and the too-low branch fires only when the need is strictly above the driver's level, so a Pico driving an A4988 whose VDD is on VSYS is quiet (R90).

**The data.** VSYS gets a `maxVolts` of 5 V (`estimate: true`, source the Pico 2 datasheet): "VSYS becomes VBUS minus the Schottky diode drop" and VBUS "is nominally 5V", so on USB VSYS never exceeds 5 V. The comment says it is an upper bound. `netVoltsOf` keeps the net's `volts` at 4.7 (it picks by `maxVolts` and reports `volts`), so no other warning starts calling VSYS 5 V. `powerPinFix` already skips VSYS (R88: any estimate).

**The rule.** In the too-low branch, when the level a victim follows is an estimate, the need is also resolved at the net's `maxVolts` (the supply's top), and the larger need is used for the comparison and quoted in the text. The warning is a "may" warning (the estimate flag already propagates through `levelEstimate`). For the Pico on USB: 0.7 × 5 = 3.5 V > 3.3 V, so "Raspberry Pi Pico 2's GP0 (pin 1) sends a 3.3 V high into A4988 stepper driver's STEP and DIR, which may need at least about 3.5 V to read it as high." with the fix "Wire A4988 stepper driver's VDD to Raspberry Pi Pico 2's 3V3(OUT) (pin 36) instead (it takes 3–5.5 V)."

**No other change.** A firm level is compared as today. Every existing rule fixture and the v1 fixtures give the same warnings (the builder confirms; parts with `minHigh` are the A4988, TB6612 and L298N only). `fits` now sees VSYS's top as 5 V: the builder checks that no existing fixture wires VSYS to a pin whose maximum is between 4.7 and 5 V.

### 3. The over-voltage shifter fix (rule 2, copy only)

**Today.** `shifterFix` in `src/checks/rules/voltageMismatch.ts` hard-codes HV1 and LV1 (`shifterOne`, `shifterNamed` in `src/i18n/checks/voltageMismatch.ts`). An ESP32 IO18 on a lone HV1 gets "Put the Logic level shifter (4-channel) between them: HV1 → HV1 and LV1 → IO18, with HV on 5 V and LV on 3.3 V." It also names channel 1 when channel 1 is already wired.

**The fix** mirrors the too-low branch's helpers (`freeChannels`, `shifterUpFix`, `moveFix`, R89):
- When the sending pin is a shifter channel (`shifted`), the fix is to move the victim to the channel's other side: "Move IO18 from HV1 to LV1, with LV on 3.3 V." when that other pin is unwired. Otherwise, per-signal copy with no pin names (as `upPerSignal` does).
- Otherwise the fix names the first free channel(s) from `freeChannels`; with none free, per-signal copy.
- A fix never prints a pin to itself and never names a channel wired on any shifter in the design.

**Wording that stays.** Where channel 1 is free and the sender is not a shifter channel, the English text is byte-identical to today's, so the existing fixtures do not change.

### 4. A shifter channel driving nothing (rule 7, to-finish note)

**Today.** Shifter LV1 wired only to an A4988 STEP, with HV1 unwired, is silent (and the HV1 → STEP, LV1 unwired version too): rule 7 `unfinished` counts a required input as done as soon as any wire touches it, and rule 2's R89 exemption makes the lone channel a non-driver.

**The rule.** A new branch of rule 7 `unfinished`, severity **todo**, one note per shifter channel. It fires when:
- the shifter is powered (its channel levels resolve; an unpowered shifter already gets rule 7's "still needs: LV, HV, GND", and the note does not double up on it);
- one of the channel's pins sits on a net holding an `input` and no driver (no `output`, `io` or other `shifted` pin, and no pulled-up input: an I²C line is left alone);
- the channel's other pin is unwired, or its net holds no driver either.

It stays quiet when either side's net has a driver (then the channel passes a level, and rule 2 judges it).

**Copy** in rule 7's voice (`src/i18n/checks/unfinished.ts`), ≤ 160 characters per field, both languages; the builder may tighten it:
- What: "Nothing drives A4988 stepper driver's STEP: it's on Logic level shifter (4-channel)'s LV1, and HV1 has nothing wired to it."
- Why: "A shifter channel only passes a signal through, so STEP gets no signal until a board pin is wired to the other side."
- Fix: "Wire HV1 to the board pin that sends STEP's signal, with HV on that board's level."

The id is its own (`unfinished:<shifter>:<channel pin>`, or the builder's stable equivalent), separate from the part's "still needs" warning.

### 5. Docs

- **Rulings** (`docs/rulings-2026-11-02.md`): R95 for the switched over-voltage and `maxSignalVolts` (quoting the ATmega328P line); R96 for VSYS's top figure and the estimated-level need; R97 for the shifter fix; R98 for the undriven-channel note. Amend R74 (the export note), R89 (the open items are built), R90 (no longer parked) and R93 (the note gives way to the problem).
- **CHANGELOG:** entries under Unreleased.
- **CLAUDE.md:** a sentence on `maxSignalVolts` and the shared switch reader.
- **Backlog note:** items 2–5 marked built on 2026-11-09, with the ruling numbers; item 1 stays as decided.

## Anti-goals

- Any figure without a source; a limit guessed for a pin whose data has none.
- Two warnings for one mistake: the new problem never appears beside the R93 note or rule 8's floating problem for the same pin; the undriven-channel note never appears beside the shifter's "still needs" warning.
- Changing existing English warning text, apart from the two cases above (a shifter channel as the sender; channel 1 wired) and the estimated-level "may" case.
- A fix that prints a pin to itself or names a wired channel.
- A change to the v1 fixtures' warnings.

## Left to the builder

- Where the shared switch reader lives, and the shape of the undriven-channel id.
- The exact Chinese, within the glossary.
- Tightening the English copy within 160 characters.
