# Open notes after the cleanup round

The Chinese wording suggestions from the cleanup review were applied on 2026-11-08 without a native speaker. The README sentence ("The Chinese was written without native review, so corrections are welcome.") still stands.

## Open after the new-warnings round

The new-warnings round (2026-11-08, spec `docs/superpowers/specs/2026-11-08-vizio-new-warnings-design.md`, rulings R77–R91) built all five rule candidates from the new-parts review: switch-short (rule 12, for the button and relay shorts), the floating ESP32 GPIO34–39 input, one warning for a relay on the ESP32's 3V3, and Show flow beside a switch, plus a too-low logic high for A4988, TB6612 and L298N inputs. These are still not detected, and each is the owner's call.

1. **A relay driven at 3.3 V.** Decided 2026-11-09 (owner): no warning. No
   sourced threshold exists (R79); the doubt stays as wording in the part's
   description.
2. **A Pico 2 into an A4988 with VDD on the Pico's VSYS** stays quiet:
   0.7 × 4.7 V (VSYS, an estimate) = 3.29 V, at or below the Pico's 3.3 V
   high. On USB, VSYS is about 4.7 V per the Pico datasheet, so 3.29 V is
   borderline, and the comparison rests on an estimated figure (R90).

## Open after the backlog round

The backlog round (2026-11-09, rulings R93 and R94, amendments to R74, R89 and R92) built the no-pull-down to-finish note, per-board pull wording, the level-shifter too-low case, the shared-link top bar and the dark-mode polish. Found on the way, and not built:

3. **A switch that puts a supply above the pin's level onto it when pressed**
   (a Pico GP pin to VBUS, a Pi 5 GPIO to 5V) raises nothing. It is an
   over-voltage through a switch. The pin setup export still suggests a
   pull-down for a Pico switch to VBUS.
   The new to-finish note's "why" for that case says the pin reads random
   values but does not warn that pressing puts the higher supply on the pin;
   its fix (button to GND) does resolve it.
4. **The over-voltage fix can print "HV1 → HV1"** for an ESP32 pin on a lone
   HV1 ("Put the Logic level shifter (4-channel) between them: HV1 → HV1 and
   LV1 → IO18, …"). The round froze that branch.
5. **A shifter channel with nothing on either side feeding an input is
   silent.** The unfinished rule could flag it.
