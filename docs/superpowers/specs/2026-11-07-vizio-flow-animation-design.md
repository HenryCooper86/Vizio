# Vizio: flow animation

Date: 2026-11-07. Base: main at 8219e00.

## Why

A beginner looking at a finished diagram can't easily tell which way power goes or which pin drives which. Schematica animates its wires with moving dashes, and that idea helps here. But in a wiring tool, direction is a fact, so an arrow pointing the wrong way is as wrong as a wrong pin. The animation shows only directions that Vizio already knows from the design.

## Decisions the owner made (2026-11-07)

1. **When it plays.** A **"Show flow" toggle, off by default**, remembered per browser.
2. **What moves.** **Power, and one-way signals.** Power runs from each supply to its loads. Ground returns stay still. Signals run from the driving pin to the pins it drives. Two-way lines and anything unknown stay still.
3. **On screen only.** PNG/SVG exports and the printable summary don't change.
4. **Release.** Pre-approved as before: after the final review passes, push, then deploy.

## Which wires move, and which way

A pure function, `wireFlow(design): Map<wireId, "forward" | "backward">`. Wires not in the map stay still. "Forward" means from the wire's `a` end to its `b` end, the way the wire's route is drawn.

For each net (`buildNets`, with power from `analyzePower`):

- **Power net.** The net has a live source in `PowerState.netVolts` and **exactly one** source pin. Flow runs away from that pin. A net with two or more sources (two batteries, or USB plus a pack) stays still.
- **Signal net.** The net has no live source and exactly one **driver**:
  - an `output` pin, if the net has exactly one; otherwise
  - if the net has no `output` pin, at least one `input` pin, and exactly one `io` pin, that `io` pin. This is a board GPIO driving a part's input, such as Uno D9 to a servo signal.

  Flow runs away from the driver.
- **Everything else stays still:**
  - ground nets (any `ground` pin)
  - nets with `shifted` pins, since level-shifter channels are two-way
  - `motor-out`/`motor-in` wires, since an H-bridge reverses them
  - nets whose only signal pins are `io` (I²C, UART on both sides, and so on)
  - `reserved` pins
  - nets with two or more drivers
- **Ordering each wire.** Order the net's pins by their distance from the driver, walking the net's wires plus each part's tie groups (pins joined inside a part). A wire flows from its nearer end to its farther end. A wire whose two ends are the same distance away (a loop) stays still.
- **Cables (port-level) stay still** in this round. *(Claude's call: a cable carries power, ground and signals together, so one direction would be wrong for some of its lines.)*


### Settled after the builder check *(Claude's calls)*

1. **Sources counted per part.** A part's live pins on one net (tied pins such as the Pi 5's two 5V pins and its USB VBUS) count as **one** source. Distance from that source starts at 0 from every one of those pins. Two different parts' sources (two batteries, or USB plus a pack) still mean the net stays still. Signal drivers are counted per part the same way.
2. **Nets that run through a cable stay still** (a cable id in the net's `wireIds`). The cable's lines can't be followed wire by wire.
3. **`WireView` gets opt-in props** for the flow overlay and the reduced-motion arrowhead. They're off by default, so `src/export/diagramSvg.ts` and every export stay unchanged. The overlay has `pointer-events: none`.
4. **`wireFlow` builds nets and power itself,** cached per design object (WeakMap), following `livePins` in `src/tables/pinTable.ts`. Diagram doesn't compute it while a part is being dragged.
5. **The phone More item** is a `menuitemcheckbox` with `aria-checked`.
6. **Ground rule.** Any net with a `ground` pin stays still, even where the wire-type colouring might call a ground-kind wire on a live net "power". Staying still is the safe side.
7. **I²C stays still.** A net with any sign of an I²C line stays still: a pin with `pullUp`, a pin that needs `i2c-sda` or `i2c-scl`, or a pin labelled SDA, SCL, XDA or XCL. I²C is two-way, but parts type SDA/SCL as `input`, which would otherwise make the board pin look like the driver (rulings R68).

## How it looks

- **The toggle.** A **Show flow** button sits in the top bar's zoom group on desktop, with Chinese label 显示流向. Its accessible name says what it does, and `aria-pressed` gives its state. On phones (≤759 px) it's an item in the More menu. The choice is stored under `vizio-maker-v1:flow` (try/catch).
- **The motion.** A moving wire gets an overlay path with a short dash pattern, animated with CSS `stroke-dashoffset`. It moves forward or backward to match the flow. It's drawn over the wire's normal stroke, in the wire type's own colour at reduced opacity, so the wire-type styling (solid power, long-dash ground, short-dash signal) stays readable. Hit areas and selection don't change.
- **Reduced motion.** With `prefers-reduced-motion: reduce`, nothing moves. The toggle still works and shows a small static arrowhead at the middle of each flowing wire, so the direction can still be seen.
- **Speed.** Constant and calm, roughly one dash cycle per second. There's no per-current speed.
- **Dragging.** While a part is being dragged (simple routing), the overlay may be hidden for speed.

## Anti-goals

- **A wrong direction.** An arrow that disagrees with the design's data. When in doubt, the wire stays still.
- **Noise or cost by default.** It's off unless the maker turns it on, and it stays smooth on phones.
- **Changes to existing behaviour.** Selection, hit areas, wire styling, exports and every existing test are unchanged.

## Tests

- **`wireFlow` unit tests:**
  - a battery to an L298N VS; an LM2596 chain, with flow through the regulator's output net from OUT+
  - Uno D9 to a servo signal; HC-SR04 Echo to D10, driven by the output
  - an I²C pair stays still; ground stays still; two batteries on one net stay still
  - motor wires stay still; a level shifter's sides stay still
  - a reversed wire (`a` at the load) gives "backward"
  - a loop gives no entry
  - the example car's expected moving wires
- **UI:**
  - the toggle is off by default, turns on, and is remembered
  - flowing wires get the overlay with the right direction attribute; still wires get none
  - in reduced motion there's no animation class, but the arrowheads are shown
  - the phone More item works
- **Chinese:** the toggle's label and accessible name.
- **Smoke:** with the toggle on, the example car shows moving wires and no console errors, and the desktop and phone projects pass.

## Left to the builder

- The dash pattern, the opacity and the arrowhead shape.
- Where `wireFlow` lives (next to the nets code is natural) and how Diagram memoizes it (on design).
