# Open notes after the cleanup round

The Chinese wording suggestions from the cleanup review were applied on 2026-11-08 without a native speaker. The README sentence ("The Chinese was written without native review, so corrections are welcome.") still stands.

## Open after the new-warnings round

The new-warnings round (2026-11-08, spec `docs/superpowers/specs/2026-11-08-vizio-new-warnings-design.md`, rulings R77–R91) built all five rule candidates from the new-parts review: switch-short (rule 12, for the button and relay shorts), the floating ESP32 GPIO34–39 input, one warning for a relay on the ESP32's 3V3, and Show flow beside a switch, plus a too-low logic high for A4988, TB6612 and L298N inputs. These are still not detected, and each is the owner's call.

1. **A relay driven at 3.3 V.** Decided 2026-11-09 (owner): no warning. No
   sourced threshold exists (R79); the doubt stays as wording in the part's
   description.
2. **A Pico 2 into an A4988 with VDD on the Pico's VSYS** (was quiet:
   0.7 × 4.7 V = 3.29 V). Built 2026-11-09 (R96): VSYS gets a 5 V top and the
   estimated level is judged at its top, so it is a "may" warning.

## Open after the backlog round

The backlog round (2026-11-09, rulings R93 and R94, amendments to R74, R89 and R92) built the no-pull-down to-finish note, per-board pull wording, the level-shifter too-low case, the shared-link top bar and the dark-mode polish. Found on the way, and not built:

3. **A switch that puts a supply above the pin's level onto it when pressed.**
   Built 2026-11-09 (R95): a rule 2 problem on every board, the Pico 2
   included; the pin setup export gets a `switch-over` note.
4. **The over-voltage fix can print "HV1 → HV1".** Built 2026-11-09 (R97): it
   names a free channel or moves the pin to the channel's other side.
5. **A shifter channel with nothing on either side feeding an input is
   silent.** Built 2026-11-09 (R98): a rule 7 to-finish note.
