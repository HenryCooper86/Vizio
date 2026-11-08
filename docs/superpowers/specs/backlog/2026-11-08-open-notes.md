# Open notes after the cleanup round

The Chinese wording suggestions from the cleanup review were applied on 2026-11-08 without a native speaker. The README sentence ("The Chinese was written without native review, so corrections are welcome.") still stands.

## Open after the new-warnings round

The new-warnings round (2026-11-08, spec `docs/superpowers/specs/2026-11-08-vizio-new-warnings-design.md`, rulings R77–R91) built all five rule candidates from the new-parts review: switch-short (rule 12, for the button and relay shorts), the floating ESP32 GPIO34–39 input, one warning for a relay on the ESP32's 3V3, and Show flow beside a switch, plus a too-low logic high for A4988, TB6612 and L298N inputs. These are still not detected, and each is the owner's call.

1. **A button to 5V on an Uno pin with no resistor floats.** The
   ATmega328P has internal pull-ups only, so D2 on one side of a button and
   5V on the other reads random values while the button is up. A warning
   would need a per-board "internal pull-down" fact, and it would fire on a
   common beginner layout that the pin setup export already notes ("add a
   10 kΩ pull-down resistor to GND").
2. **A relay driven at 3.3 V.** No sourced threshold exists. The only source
   for the relay module's input (Random Nerd Tutorials) gives the turn-on
   level, "below about 2 V", by which a 3.3 V high releases the relay, so any
   minimum-high figure would be invented (R79). The doubt stays as wording in
   the part's description.
3. **An ESP32 pin into a level shifter's LV1, with LV1 also wired to an
   A4988 input** (VDD on 5V), gets no too-low warning. The ESP32 pin and the
   shifter channel are two drivers on one net, and a net with two drivers
   stays quiet (R89).
4. **A Pico 2 into an A4988 with VDD on the Pico's VSYS** stays quiet:
   0.7 × 4.7 V (VSYS, an estimate) = 3.29 V, at or below the Pico's 3.3 V
   high. On USB, VSYS is about 4.7 V per the Pico datasheet, so 3.29 V is
   borderline, and the comparison rests on an estimated figure (R90).
5. **"INPUT_PULLUP" is offered on every board.** Rule 12's pull-up fix
   names INPUT_PULLUP, the Arduino mode, for a Pi 5, Pico 2 or RDK board pin
   too. On RDK boards the internal pulls are undocumented (R74), so the pin
   setup export says the pin has no documented internal pull-up while the
   warning tells the maker to use one: the two disagree there. A fix would
   word the mode per board language and, on RDK boards, offer the 10 kΩ
   resistor instead.

## Shared-link top bar

On a read-only shared link the top bar wraps to two rows below about 1325 px in English and 1245 px in Chinese (before the dark-mode round: about 1290 and 1210). The one-row rule and its e2e cover the editable bar only. Found in the dark-mode round's final review, 2026-11-08.
