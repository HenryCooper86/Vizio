# The live 3D Bench (ruling R215)

Owner, 2026-12-17, after the live Picture view (R214): "bring the live parts to the 3D bench too". No questions were asked; the owner's choices for R214 are carried over (controls always live: the control answers the pointer, the rest of the part still drags it on the desk, R173). The readings below are this project's and the owner may change any of them.

## What changes

The bench already lights board LEDs, LED parts, the MAX7219's 64 LEDs and a colour screen's backlight (R165, R177, R198; `src/bench/lit.ts`). Now it shows on its 3D parts what the Picture view shows (R214), from the same console visuals and the same drawing code:

- **Screens**: each shape `screen` feature becomes an emissive plane carrying a canvas texture of what the panel shows, drawn by the same pure code the Picture view uses (`src/picture/liveLook.ts`; factor a canvas painter out of it if the Picture view's SVG drawing can't be reused, so both read the same pixels): OLED and LCD 1602 text in pixels, segment digits, e-paper, the SPI colour screens' RGB565 picture, the HDMI kit's bars and lines. The texture is redrawn only when the visual changes (the screen's `version`, the e-paper's refreshes, the text). Dark glass when nothing runs. Realistic look: emissive with a little bloom-free glow (no post-processing pass), the panel's glass reflecting the room environment; CAD look: flat, unlit texture.
- **Lights**: as today, plus WS2812 strips and the NeoPixel ring's pixels in their colours, and the relay's LED, by the same rules as R214 (a board LED only by the pin the shape names).
- **Motion**: a servo's horn turns to its angle, a motor's shaft or wheel turns while it runs (still under reduced motion), a potentiometer's shaft and an encoder's knob turn to the scene's value, a joystick's stick tilts as its axes say.
- **Controls** (always live, the console's own `setScene`/reset through the `ConsoleControls` channel and `useHands` of R214, not a second copy): a raycast hit on a control's mesh acts and never starts the part drag or the orbit: push button and limit switch held while held (the cap or lever moves down), joystick dragged in its plane and sprung back, potentiometer and encoder turned by a drag around the shaft or the wheel (the wheel zooms when not over a knob, and turns a knob only while the console runs), a board's RESET/RST/EN restarting the program, BOOT-type buttons pressing on screen only. Hover shows a pointer cursor and the control's title (the Picture view's text).
- **Keyboard**: with a part picked, Space or Enter presses its control and Page Up / Page Down turn its knob, as in the Picture view, without clashing with the bench's keys (arrows, +/−, Shift+arrow, R, F, Escape).
- The console runs while the 3D tab shows (`live = consoleOpen || sim3dActive || …`), so the bench needs no Run button; the R214 rules on queued presses, releases and another board's reset apply unchanged.

## Rules
- No live state in the printable case, its STL, or anything exported.
- Performance: textures redrawn only on change; no per-frame allocation; no re-layout or rebuild of meshes on a visual tick.
- Reduced motion: no continuous turning; the state still shows.
- `data-` attributes on the bench root for tests (WebGL or not): what screens show (`data-screens`), what is pressed (`data-pressed`), so tests need no WebGL.
- Text en+zh; CSS tokens only.
- Ruling R215, CLAUDE.md's bench paragraph and the guide's 3D section record it.

## Tests
Pure (control meshes found for every part with one, under the bench's quarter turns and moved places; texture painter output per visual kind), component (with the stage faked as the bench tests do: a press sets `pressed` and releases; a knob drag; RESET; a control press doesn't move the part), and one e2e in chromium (an example with a screen and a button: the 3D tab's Bench shows the screen's text through `data-screens`, a press reaches the console).
