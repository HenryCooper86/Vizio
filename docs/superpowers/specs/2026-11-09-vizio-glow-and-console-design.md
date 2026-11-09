# Vizio: ready glow and simulated console

Date: 2026-11-09. Base: main at 0c59de8.

## Why

Two things a beginner wants from a finished diagram that Vizio doesn't give yet.

1. **"Is this part done?"** The warnings say what is wrong, but nothing says what is right. Schematica gives a node a halo (a pulsing ring for an adversary, a steady one for a victim). Vizio borrows the idea for the opposite message: a part whose wiring is complete, powered and clean **glows**, in a colour that says what kind of part it is.
2. **"What happens when I write the code?"** A maker who has wired an HC-SR04 to an Uno has no way to see what `pulseIn` would return, or what a servo does when the sketch writes 90. The **console** is a simulated board: a shell that speaks the board's own language (a Serial Monitor on an Arduino, a `>>>` REPL on a Pico 2 or a Pi 5), answering from simulated devices that stand in for the parts wired to it. Outputs move the diagram.

Both rest on the same fact: the nets, power state and warnings Vizio already computes. A part glows when it is ready, and the console simulates exactly the ready parts. Nothing here edits a design.

## Decisions the owner made (2026-11-09)

1. **Scripted console first.** No real code runs in this round. The design keeps a seam for running real MicroPython later (the generated program is a real program; the device models answer at the pin and bus level).
2. **Board-native shells.** A MicroPython REPL on the Pico 2, a Python (gpiozero) REPL on the Pi 5, a Serial Monitor on the Uno, Nano, ESP32 and ESP32-S3 (Vizio's pin setup code for those is Arduino C++). RDK boards get an "not simulated yet" note.
3. **The diagram animates.** A servo horn turns, a motor spins, a relay clicks, an OLED shows text, a LiDAR sweeps, a sonar pings, a button presses.
4. **Release.** Push after the final review passes. Deploy only when the owner says so.

## Part 1: the ready glow

### What "ready" means

`readyParts(design, warnings): Set<partId>` in `src/checks/ready.ts`, pure, from the design, `buildNets`/`analyzePower` and the warnings already computed. A part is ready when all three hold:

1. **Connected.** At least one wire or cable ends on it.
2. **Clean.** No warning names it in `parts`, except a `short-runtime` todo, which does **not** block: a small battery is a planning fact, not a wiring mistake. Every other todo (an unfinished part, a floating pin, an undriven channel) says the wiring isn't right yet.
3. **Live.**
   - A part with any `power-in`, `power-rail` or `powersPart` pin, or with `alwaysPowered`/`poweredBySetting`: it is in `PowerState.poweredParts`.
   - A motor (only `motor-in` pins, no power pins): every wired `motor-in` pin's net holds a `motor-out` pin of a powered part.
   - A contact-only part (the push button): its switch is complete, with something wired on both sides of a pair it joins, and one of its nets holds a pin of a powered part. A button with one leg wired can change nothing, so it is not ready.
   - Anything else without power pins: connected and clean is enough.

A battery is ready when something draws from it cleanly (it is `alwaysPowered`, so only 1 and 2 bite). A board on USB with nothing wired is not ready (rule 1).

### Colours

Per part, with the kind colour as the fallback. `glowColor(type: string): string` in `src/ui/glow.ts`. One hex per part for both themes, saturated enough to read on the light and the dark canvas. Overrides (the builder picks the exact hexes, keeping these hues):

| Parts | Hue |
| --- | --- |
| LD19 LiDAR | teal |
| HC-SR04 | sky blue |
| MPU-6050 | violet |
| TCRT5000 | amber |
| Cameras (Pi Camera, RDK and Yahboom cameras, RealSense) | pink |
| SSD1306 OLED | white-blue |
| HC-05 | Bluetooth blue |
| Servos (SG90, MG996R, STS3215) | orange |
| TT motor, NEMA 17 | warm orange-red |
| Drivers (L298N, TB6612, A4988, bus servo adapter) | kind colour |
| Boards | kind colour |
| Power (batteries, LM2596, supplies) | green |
| Push button, relay, level shifter | kind colour |

### How it looks

Screen only. `PartBox` gets an opt-in `glow?: string` (the colour). Off, nothing changes, so `src/export/diagramSvg.ts` and every export are byte-identical. On, two rounded rects sit behind the body: an outer soft band (wide stroke, low opacity) and an inner band (narrow stroke, mid opacity), both in the glow colour, `pointer-events: none`, grouped under class `part-glow`. The group breathes slowly (opacity, about 3 s, ease-in-out) and brightens briefly when it first appears. With `prefers-reduced-motion: reduce` it is static. The part group carries `data-ready="true"`.

Not colour alone: the part's selection card shows a line "Ready: powered, wired, nothing to fix." (Chinese per GLOSSARY) when the part is ready. There is no toggle: a glow is a positive, quiet cue, like Schematica's always-on halos.

### Tests

- `readyParts`: the example car's ready set; a board on USB with no wires is not ready; a sensor with an `unfinished` todo is not; a part with a problem is not; a battery with only a `short-runtime` todo is; a TT motor on an unpowered L298N is not, on a powered one is; a push button to a powered board is ready, alone is not.
- UI: a ready part has `data-ready` and the glow group; a not-ready part has neither; the SVG export of the car contains no `part-glow`; the card's Ready line in both languages; reduced motion gives no animation class.
- Smoke: the example car shows at least one glowing part with no console errors.

## Part 2: the console

### Where it lives

A **Console** button in the top bar (a terminal icon, left of Assistant; label 控制台 in Chinese), an item in More on a phone. It opens a side panel with the Assistant's geometry (`src/sim/ConsolePanel.tsx`, lazy-loaded like the assistant; opening one closes the other). It works on a read-only shared link: the simulation never edits the design.

### The board

The panel's header has a board select listing the design's boards (parts with `boardLanguage`). Default: the selected part if it is a board, else the first board. With no board, the panel shows "Add a board to open a console." The header also says plainly: **"Simulated. Readings are made up to show what the code does; they are not measurements."**

### The model

`src/sim/model.ts`: `simModel(design, warnings, boardId): SimModel`, pure. For the chosen board, every part that shares a net with one of its io pins, with: the part, the board pins it sits on and their `SetupPin` names (from `pinSetupModel`), whether it is **ready** (Part 1), and otherwise why it is not simulated: a warning's `what`, "no simulation for this part yet", "reached through a cable", "not wired to this board". Only ready parts with a device model are simulated.

Device models live in `src/sim/devices/`, one file per part type, each a pure state machine: `{ state, scene, onWrite(pin, level|pwm|bus), read(pin), tick(ms), visual }`. Noise is a seeded PRNG (seed from the design id), so a tutorial can assert output.

| Part | Behaviour | Scene knob |
| --- | --- | --- |
| HC-SR04 | Trig pulse starts a ranging; Echo pulse = distance × 58 µs; over 400 cm, no echo | distance 2–400 cm, default 42 |
| Push button | legs join while held; the board pin reads per its wiring (to GND with a pull-up: 0 while held; to a supply with a pull-down: 1) | hold |
| TCRT5000 | DO per the module's own sense (read the part's description; record the choice as a ruling), AO a voltage | surface white / black |
| SG90, MG996R | a servo pulse sets the angle; the model reports position | — |
| L298N, TB6612FNG with a TT motor | IN1/IN2 (and EN or PWM) set speed and direction per the driver's truth table | — |
| A4988 with a NEMA 17 | STEP edges count at 1.8° per step, DIR sets the sign, EN gates | — |
| Relay module | IN drives the coil; contacts join per the part's `switches` | — |
| SSD1306 OLED | I²C address 0x3C; text written is shown (4 lines × 16 characters) | — |
| MPU-6050 | I²C 0x68, WHO_AM_I; accelerometer = gravity split by tilt plus noise, gyro near zero, temperature 25 °C | pitch and roll, default 0 |
| LD19 | one-way UART at 230400 baud; frames from a synthetic 3 m × 4 m room with the scanner at its centre: angle, distance in mm, intensity | — |
| HC-05, STS3215 and the bus servo adapter, cameras, level shifter, LM2596 | not simulated yet (the panel says so) | — |

### The shells

`src/sim/shell.ts` defines `Shell`: `banner`, `prompt`, `run(line): string[]`, `tick(ms): string[]` (lines a `watch` emits), and a command history. One implementation per language:

- **Serial Monitor** (Uno, Nano, ESP32, ESP32-S3). The simulated board runs the **Vizio console sketch**: the existing pin setup code plus a `loop()` that reads lines from `Serial` at 115200 and answers a small protocol: `help`, `read`, `read <name>`, `<name> <value>` for outputs (servo 0–180, motor −255..255, relay `on`/`off`, oled text), `watch <name> [ms]`, `stop`. Names are lower snake from the device (`distance`, `button1`, `servo1`, `motor_a`, `oled`). `src/sim/arduinoSketch.ts` generates the sketch (real C++ meant to compile, using `Servo.h`, `Wire.h`, `Adafruit_SSD1306`); `src/sim/arduinoShell.ts` prints exactly what that sketch would print, by asking the device models. "Show code" in the panel shows the sketch.
- **MicroPython REPL** (Pico 2). `src/sim/pyRepl.ts` is a small evaluator over a fixed API: assignment, expression statements, attribute and method calls, keyword arguments, int/float/str/bool/None literals, `print`, `help()`, `dir()`. The generated setup lines are pre-run, plus Vizio helper functions for sensors (`distance_cm()`, `imu_accel()`, `lidar_frame()`), so the names exist. Objects: `Pin` (`value`, `on`, `off`, `toggle`), `PWM` (`freq`, `duty_u16`, `duty_ns`), `I2C` (`scan`, `readfrom_mem`, `writeto`), `time` (`sleep`, `sleep_ms`, `ticks_ms`), `machine.time_pulse_us`. Anything else gets "Vizio's console doesn't run this line. It understands: …" with the list.
- **gpiozero REPL** (Pi 5). The same evaluator over `Button.is_pressed`, `LED`/`DigitalOutputDevice` `on`/`off`/`toggle`, `AngularServo.angle`, `DistanceSensor.distance`, `Motor.forward(speed)`/`backward`/`stop`, `OutputDevice`.
- **RDK boards**: "The console doesn't simulate RDK boards yet."

### Scene controls

A device strip under the header lists each device wired to the board with its state (simulated, or why not) and its scene knob: a distance slider, a Hold button for the push button (press and hold, or Space), white/black for the TCRT5000, pitch and roll sliders for the IMU. Scene changes are immediate, so `watch distance` shows the slider move.

### The diagram animates

The model gives each simulated part a `SimVisual`: `servo { angle }`, `motor { speed }`, `stepper { angle }`, `relay { on }`, `oled { lines }`, `lidar { sweeping }`, `sonar { pinging }`, `button { pressed }`, `imu { pitch, roll }`. `Diagram` gets an opt-in `sim?: Map<partId, SimVisual>` and draws a `data-layer="sim"` overlay above the parts, `pointer-events: none`, `aria-hidden`: a servo horn that rotates to the angle, a wheel that spins at the speed, a rotor mark on a stepper, a relay contact bar that snaps, OLED text over the part body, a LiDAR sweep line, expanding sonar arcs on each ping, a pressed button cap, a tilted IMU mark. Motion is CSS transitions and animations keyed by state; the model ticks on `requestAnimationFrame` only while the panel is open. With reduced motion the final state shows with no transition. Exports never receive `sim`, so they are unchanged.

### Words

All new text goes through `src/i18n/console.ts` in English and Simplified Chinese (GLOSSARY terms; `strayEnglish` passes). Code, identifiers and the shell protocol are ASCII in both languages; code comments follow the language, as the pin setup code does. Part names and pin labels come in as parameters.

### Anti-goals

- **A claim the simulation can't back.** No timing, current or voltage figure comes out of the console that isn't already a catalog figure. The header says it is simulated.
- **Running arbitrary code.** The REPL understands a listed API and says so; nothing is evaluated as JavaScript.
- **Editing the design.** The console and the glow read; they never write.
- **Changing exports, hit areas, selection or existing warnings.**

### Tests

- Device models: each one's truth table (HC-SR04 echo width at 42 cm and no echo past 400 cm; button levels for both wirings; L298N and TB6612 direction tables; A4988 step counting; relay contact joins; OLED text; IMU at rest and at 90° roll; LD19 frames in the room; seeded noise is stable).
- Shells: the Arduino protocol on the example car (`help`, `read`, `servo1 90`, `watch distance`, `stop`); the MicroPython REPL's supported lines and the refusal message; the gpiozero REPL likewise; generated sketch golden files per board in both languages.
- Model: a part with a warning is listed with that warning's `what`; a part on another board is "not wired to this board"; a camera is "reached through a cable".
- UI: the panel opens for the selected board, lists devices, runs a command, Up recalls history; a scene slider changes the next reading; the overlay appears for a servo after `servo1 90` and never in the SVG export; the Chinese app test covers the open panel.
- Smoke: open the console on the example car, type `read`, see a distance line; no console errors.

## Phases (each a plan task group, reviewable alone)

1. **Glow** (Part 1).
2. **Sim core**: `model.ts`, `devices/`, seeded noise, `SimVisual`.
3. **Shells**: Arduino sketch and monitor; the Python evaluator with MicroPython and gpiozero bindings.
4. **Panel**: top bar button, More item, lazy panel, board select, device strip, scene knobs, Show code.
5. **Animation**: the diagram overlay.

## Left to the builder

- Exact glow hexes and stroke widths; the breathing curve.
- The evaluator's tokenizer and its error wording beyond the listed sentence.
- How `tick` is scheduled and throttled on phones.
- Icon choices (lucide).
