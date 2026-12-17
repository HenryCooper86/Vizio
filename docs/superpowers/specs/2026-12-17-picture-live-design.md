# The live Picture view (ruling R214)

Owner, 2026-12-17: "let's make all the buttons and switches clickable and screen in the picture mode also should be working, make it as realistic as possible". Of one round of questions the owner chose: pressing a control while the console is stopped **starts it** (the picture gets its own Run/Stop; no tab switch); controls are **always live** (the control itself answers the pointer, the rest of the part still selects and drags; no mode switch); **Picture view only** this round (the 3D Bench keeps what it has).

## What the maker sees

While the console runs (the Console tab, the 3D tab, or the picture's own Run), the Picture view and its breadboard view draw the console's `SimVisual`s **on the parts themselves**, in the parts' real places, as realistically as the shape data allows. When nothing runs the picture is exactly as today. Exports (`pictureSvg`, `picturePng`, breadboard PNG/SVG) never carry live state; nor does the overview page's car (`src/welcome/RobotCar.tsx`, which draws through `PictureLayers`) unless it passes visuals itself.

### Screens (on the shape's `screen` feature: its rectangle, and `pixels` where given)
- `oled`: lit pixels on black, the panel's own pixel grid (128x64, 128x32, 64x32 … from `src/sim/oledScreens.ts`/the shape), the console's text drawn with a pixel font as the device would (reuse the 8x8 font in the screen maths or the SSD1306 text layout the sim already has — never a browser font for pixels). Colour: white unless the part's data names another.
- `lcd` (LCD 1602 through the `oled` visual or its own): a backlit panel with 16x2 character cells of 5x8 dots, unlit dots faint, the HD44780 font if the code base has one, else the 8x8 font scaled into the cell, said in a comment.
- `matrix`: the MAX7219's 64 LEDs lit red with glow (`matrixDots` from `src/bench/lit.ts`).
- `digits`: 7 or 14 segments lit at `level` brightness, unlit faint (SimLayer's `SEGMENT_LINES` moved to a shared module, not copied).
- `epaper`: black on paper white, no glow; a refresh shows the panel's own flash (one invert) only when the picture changes, never under reduced motion.
- `screen` (the SPI colour screens): the RGB565 picture through `src/sim/screenPicture.ts`, drawn into a canvas and shown as an `<image>` only when `version` moves; round panels (GC9A01) clipped round.
- `hdmi`: colour bars and the lines of text, as SimLayer draws them.
- A screen with no visual while running (not simulated, or the code hasn't drawn) stays dark glass.

### Lights and motion
- A board's LEDs from the `board` visual (`boardLedLevel`), an LED part from its `led` visual, a WS2812 strip or ring from `pixels`, a relay module's LED with its contact; each with a soft glow (an SVG radial gradient or blur filter), its brightness the level/duty.
- A servo's horn turns to its angle (shapes with `servoHorn`); a motor's shaft or wheel turns while it runs (`motor`, `stepper`; a still mark at the new angle under reduced motion); a pot's shaft and an encoder's knob show their pointer at the scene's value; a joystick's cap sits where its axes say; a buzzer shows nothing but its sound waves badge is not needed.
- Anything else stays as drawn.

### Controls (always live)
Each control is a hit area over the part's drawn control, carrying `data-control="<kind>"` and `data-part`, handled in `Diagram.tsx` before selection/drag (one canvas, two surfaces, R186): a press on a control never selects, moves or starts a wire. Grabbing elsewhere on the part works as before.
- **Push button** (`push-button-6mm`): held down while the pointer is held (pointer capture; released on up, cancel or lost capture), drawn pressed (cap lower, shadow smaller). It sets the scene knob `pressed` true then false through the console's own `setScene`, so every console mode (scripted, real MicroPython, Vizio Lab) gets it.
- **Limit switch**: its lever, the same.
- **Joystick**: drag the cap: `stickX`/`stickY` follow the pointer within the well, spring back to centre on release; a click without moving presses (`pressed`).
- **Potentiometer**: drag around the shaft (angle) or the wheel to turn `turn` 0–100 %; stays where left.
- **Rotary encoder**: drag around or wheel: `position` moves a detent per 15°; a click without turning presses.
- **A board's RESET/RST button**: restarts the console's program (the console's own Restart). BOOT/BOOTSEL and other on-board buttons press visibly and do nothing else; their title says so (en+zh).
- Any other scene knob (distance, light, temperature …) stays in the console's scene strip; it is the world, not a control.
- Keyboard: with a part selected that has a control, Space or Enter presses (held while held) and PageUp/PageDown turn a knob or encoder (check `Diagram.tsx`'s keys for clashes and say what was chosen). The console's scene strip remains the full alternative. Touch: a tap or drag on a control acts; it is not a pin pick (`touchPick`).
- The pointer shows it: `cursor: pointer` (or `grab` for knobs) and a title naming the control and what it does.

### Run / Stop
The picture's toolbar (beside Parts/Breadboard) gets **Run**/**Stop** while a board is placed. Run makes the console live without opening the bottom panel's Console tab (it loads `ConsolePanel` hidden if needed: `consoleLoaded`, and App's `live` becomes `consoleOpen || sim3dActive || pictureRunning`). Pressing any control while stopped starts it and applies that press once the board is up. Leaving the Picture view stops the picture's run (the Console and 3D tabs keep theirs). A read-only design runs only on Run or a press, like the console's own Run. A part that isn't simulated answers a press with nothing but its title saying why (the console's `NotSimulated` reason, worded by the console's text).

## Rules
- Screen only; `PictureSvg` without `screen` (exports) is unchanged byte for byte: tests hold every example's picture and breadboard export to today's output.
- No wrong pin data: lights follow the pins the shape data names (`led.pin`), nothing guessed; a board LED with no pin stays dark.
- Colours: the picture's drawing colours are its fixed finishes (`finishes.ts`), the same in either theme; CSS uses tokens only. Glow and screens are drawn, not CSS colours.
- Motion: every animation under `prefers-reduced-motion` and the page's motion rules (`src/ui/motion.ts`, `motion.test.tsx`); state changes still show.
- Performance: visuals change many times a second; the route and layout are not recomputed for them; each part's live layer is memoised by its visual; a screen image is redrawn only when its picture changes.
- Text in both languages through `src/i18n/picture.ts` (or a new module), Chinese terms per `GLOSSARY.md`.
- The guide's Picture section says it (both languages); CLAUDE.md's Picture paragraph and ruling R214 record it.

## Tests
- Pure: visual → live layer per kind (screen geometry from the shape, matrix dots, segment lines, LED levels, horn angle); control hit areas for every part with one; RESET found on every board whose shape labels one.
- Component: in the Picture view with a scripted console, pressing a push button sets `pressed` true then false; a pot drag sets `turn`; joystick spring-back; a press while stopped starts the console and lands; RESET restarts; a control press never selects or moves the part; keyboard Space/PageUp; nothing live in exports.
- e2e (chromium, `e2e/features.spec.ts`): an example with a screen and a button in the Picture view: Run, the screen lights, pressing the button changes what the console reports.
