# Open notes after the cleanup round

The Chinese wording suggestions from the cleanup review were applied on 2026-11-08 without a native speaker. The README sentence ("The Chinese was written without native review, so corrections are welcome.") still stands.

## Small phones

On 390x667 phones the tutorial's wiring-step cards are tall enough to cover the Uno pins. Found while building the cleanup round's phone e2e, which wires at 844 px height to avoid it. Not fixed; needs its own look.

## Rule candidates from the new parts

Found in the new-parts round's final review. None is detected today (R72).

1. **A button wired across a supply and ground.** It shorts only while
   pressed, so it reads clean: D2 on leg 1, GND on leg 2 and 5V on leg 3
   raises nothing (wires on both sides, so switch-same-side stays quiet),
   though pressing joins 5V to GND.
2. **Relay COM/NO across a supply.** COM on the Uno's 5V and NO on GND
   shorts the supply whenever the relay is on, and raises nothing.
3. **ESP32 GPIO34–39 with a button and no pull-up.** Those pins have no
   internal pull-up, so a button to GND leaves the input floating. Today only
   the push button's description says so.
4. **A relay on the ESP32's 3V3 gets two warnings with conflicting fixes:**
   power-wrong-place says to move it to 5V, too-much-current says to give it
   its own supply. One should give way to the other.
5. **Show flow stops a whole net that only touches a button leg.** A
   `contact` pin holds its net still (`STILL_NET_KINDS`), so a supply net with
   a button on it shows no flow at all. Safe, but broader than it needs to be.
