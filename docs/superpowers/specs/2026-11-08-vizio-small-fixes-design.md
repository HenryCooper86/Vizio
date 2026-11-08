# Vizio: small fixes (Chinese wording, short phones, assistant close, I²C buses)

Date: 2026-11-08. Base: main at c735a2d.

## Why

These are the backlog items left after the 2026-11-08 rounds (`docs/superpowers/specs/backlog/2026-11-08-open-notes.md`). The owner asked to clear them in one go. They are separate from the new warnings and from dark mode, which get their own rounds.

## Decisions the owner made (2026-11-08)

1. **Do all of them.** For the Chinese wording, apply the review's suggestions; a native speaker hasn't checked them. *(Claude's reading of "do all 4".)*
2. **Release:** merge to main locally once the final review passes. Push and deploy only when the owner says so.

## 1. Chinese wording

Apply the backlog note's suggestions. English doesn't change. Update the tests and fixtures that quote these strings.

1. **复位 for "reset (a board)".**
   - Add it to `GLOSSARY.md`.
   - `tables.overPeak` changes from 导致主板重启 to 导致主板复位.
2. **条 is the measure word for 导线 everywhere.**
   - Add it to the glossary.
   - In the checks, 这根导线 becomes 这条导线, and 每根导线 becomes 每条导线.
3. **删除这条导线 for "remove this wire"** in both `pinCapability.removeWire` and `powerWrongPlace.shortFix`.
4. **FAKRA:** use C 型 in the part text too, so the text reads FAKRA（C 型）. Update `ALLOWED_IN_TEXT` in `parts.zh.test.ts` if needed.
5. **`tooMuchCurrent` `handoverFix` / `plugFix`:** end with …的 DC 插座上。
6. **`errors.ts` "open-refused-conflict":** it ends …所以它仍然打开着。再试一次，你在这里的修改就会保存为副本。
7. **`export.summaryTitle`:** `${name}：接线摘要`.
8. **`topBar.saving`:** keep the single "…". Add "UI ellipsis: …" to the glossary as the house rule. *(Claude's call: the note itself calls this minor and common in software UIs.)*
9. **rdk-x3-module price sentence:** …（RDK X3 MD 102032），含载板。
10. **`tables.shared`:** 由多个电源共同供电，无法判断它们各自分担多少。
11. **`powerWrongPlace.highWhat`:** add the singular 它 form for one victim with no limit, so a future change can't show 它们 for one part. Today's output doesn't change.
12. **`battery-board` done text:** quote the tutorial titles with “ ”.

**After applying them:** remove the "Chinese wording the review left alone" section from the backlog note. Leave a line saying the suggestions were applied on 2026-11-08 without a native speaker, and that the README sentence still stands.

## 2. Tutorial cards on short phones

**The fault.** At 390×667, a wiring step's docked card covers the lowest target pins.
- The card is a full-width bottom sheet with no height cap (`TutorialCard.tsx`).
- Its reveal is a one-shot pan, clamped so the highest target pin never leaves the diagram (`TutorialCard.tsx:232-259`). It never zooms, and it never re-runs when the card's height changes.

**The fix:**
1. **A compact card on short screens.**
   - **When:** a docked card with a viewport height under 760 px.
   - **Collapsed:** one row with the step count, the title, a chevron to expand, and Skip. Expanded, the body and hint show as today.
   - **Collapsed by default** on wiring steps, after the first wiring step in a tutorial. That first step opens expanded so the maker reads how wiring works once.
   - **Other steps:** open expanded.
   - **Height cap:** any docked card is capped at 40 % of the viewport and scrolls.
   - **Errors:** an error line always shows, even when the card is collapsed.
   - **Labels** go through `src/i18n/tutorial.ts` in both languages: "Show step", "Hide step" / 「展开步骤」「收起步骤」.
2. **Frame the pins in the free area.**
   - Replace the one-shot pan with a framing move. It fits every target pin's box, padded for a finger (24 px), into the diagram area above the card's top edge, with a 16 px margin. It pans, and zooms out when needed.
   - **Minimum scale:** 0.4, which is `CLEAR_MARGIN / PIN_SPACING`. That's the scale below which neighbouring pins sit closer than `touchPick`'s clear margin, so a tap turns into "zoom in" instead of a pick. `touchPick.ts` has no floor of its own. *(Claude's call, after the builder check.)*
   - **When the pins can't all fit at that scale:** frame the step's first target pin (the one the step tells the maker to start from) plus as many of the rest as fit, in step order. The card stays collapsed. The e2e asserts this only for the pins that are framed.
   - **When it re-runs:**
     - when the card's height changes (expand, collapse, error line)
     - when the viewport height changes
     - not after the maker pans or zooms the diagram by hand during that step
   - **Code:**
     - The maths lives in `tourTargets.ts` as a pure function.
     - `Diagram` exposes `frame(boxes, insetBottom)` beside `panBy` and `fit`.

**Tests:**
- **Unit tests** for the framing function, using the 390×667 numbers.
- **A phone e2e at 390×667** runs the Uno tutorial's wiring steps with real taps (`tapPin`). For every target pin it asserts:
  - the pin is `uncovered`
  - the pin is inside the diagram and at least 16 px above the card
  - the card's height is at most 40 % of the viewport
- **Existing tests:** the 844 px workaround comment goes, and the existing 844 px flow still passes.

## 3. Closing the assistant mid-answer

**Today.** Closing only hides the panel (`App.tsx:605-617`), so the request keeps streaming:
- The maker's key keeps being spent.
- The composer stays blocked when it's reopened.

The hidden panel's live region is already silent, because `hidden` means `display:none`. A test pins this down.

**The fix:**
- **On close:** the panel calls the same `stop()` the Stop button uses. That covers the Close button, Escape and the top-bar toggle.
- **The partial answer:** it stays, marked `stopped`, with a note under it: "Stopped when the panel was closed." / 「关闭面板时已停止。」
  - **No note** for an answer that had already finished, or for a stop with no text yet. That case is dropped, as today.
- **On reopen:** nothing auto-resumes. The composer is enabled.
- **No announcement** while the panel is hidden.

**Tests (`assistantShell.test.tsx`):**
- Close mid-stream: the request is aborted. On reopen, the partial text shows with the note, there's no Stop button, the composer is enabled, and there's no alert.
- The same with Escape.
- No note when the stream had finished.

## 4. I²C bus numbers in pin setup code

Today Pico, Pi 5 and RDK leave the bus as a comment (ruling R74).

**The fix:** a pure helper, `i2cBus(partType, pinNumber)` in `pinSetupModel.ts`. It returns the controller and line for that board pin, or null. Each board's map cites its official source in a comment and has a full table test.

**Scope.** The map covers only the board pins the catalog already marks with I²C caps. *(Claude's call, after the builder check. Rule 8 already warns about an I²C part on any other pin. Giving those pins a bus would print working-looking code beside that warning, and widening the caps would change the pins snapshot.)* Covered:
- Pico 2: GP4/5
- Pi 5: GPIO2/3
- RDK X3 and X3 module: pins 3/5
- RDK X5 and S100: pins 3/5 and 27/28

- **Pico 2 (MicroPython):**
  - **Bus:** GP4 (SDA) and GP5 (SCL) are I2C0. Source: the Pico 2 pinout, already cited in the def, "I2C0 SDA/SCL (default)".
  - **Line written:** `i2c = I2C(0, sda=Pin(SSD1306_OLED_I2C_SDA), scl=Pin(SSD1306_OLED_I2C_SCL))` as a real line, with `I2C` added to the import. *(Claude's call. R74 kept everything bus-related as comments only because the number was unconfirmed. Once it's sourced, a working line is the point of the export.)*
- **Raspberry Pi 5 (gpiozero), GPIO2/3:** the comment names I2C bus 1. It says to enable I2C in raspi-config, that the device is /dev/i2c-1, and that gpiozero has no I2C: use smbus2, `SMBus(1)`. Sources: the Raspberry Pi docs (`i2c_arm`, `i2cdetect -y 1`) and the overlay README (`i2c1-pi5` on GPIO2/3). If the builder can't cite /dev/i2c-1 from an official Raspberry Pi page, the comment names "I2C1 (i2c_arm)" and keeps the lookup.
- **RDK (Hobot.GPIO).** The comment names the controller the D-Robotics docs give for those header pins, and keeps the `ls /dev/i2c*` lookup. That's I2C0 on X3 / X3 module pins 3/5, I2C5 on X5 pins 3/5, and I2C0 on X5 pins 27/28. For S100 it's I2C5 on 3/5 and I2C4 on 27/28.
- **Mixed or missing lines.** No bus line is written when:
  - only one line is wired
  - SDA and SCL are on different controllers (X5 pin 3 with pin 28)
  - a board pin outside the map is used

  Instead, a comment says what's wrong, for example "SDA is on I2C5 and SCL is on I2C0: both lines must be on the same bus." For a pin outside the map, today's lookup comment stays.
- **Updates:**
  - the golden fixtures for pico, pi5 and rdk (add an I²C case to the Pi and RDK fixtures)
  - the Chinese strings
  - R74, amended in a new ruling R76 with the sources

## Anti-goals

- English check text, part figures or the pins snapshot changing.
- A guessed bus number anywhere.
- The assistant sending anything after Close.

## Left to the builder

- The collapsed card's exact layout, within the tests.
- The exact framing maths.
