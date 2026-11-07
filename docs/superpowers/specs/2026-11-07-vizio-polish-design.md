# Vizio: polish after the phone and Chinese rounds

Date: 2026-11-07. Base: main at d141fca (phone view and Chinese interface deployed).

## Why

The phone and Chinese rounds shipped with a handful of parked follow-ups. The owner chose to finish those before any new feature (2026-11-07). None of them is new behaviour. Each one makes something already shipped read or work properly.

## Scope

1. **Chinese for Vizio's own notes inside pin labels.** Pin labels stay as printed (spec decision of the Chinese round). But 276 pin labels also carry annotations that Vizio added, and those are English words a Chinese maker reads in part boxes, cards, the pin table, warnings, the tutorial and exports:
   - `(pin N)`, e.g. "GP0 (pin 1)"
   - `(pin N, off)`
   - `(MCU N)`
   - "DC jack +/−" and "DC plug +/−"
   - "Servo N G/V"
   - "Signal" on servos whose wires carry no printed label

   In Chinese these are shown as:
   - `（N 脚）`
   - `（N 脚，关）`
   - `（MCU N 脚）`
   - "DC 插座 +/−" and "DC 插头 +/−"
   - "舵机 N G/V"
   - "信号"

   **Display only.** Pin ids, pin data and the pins snapshot don't change. The printed part of a label (GP0, I2C5_SCL, GPIO17, 3V3, Trig, Echo, D9) is never altered. Labels on the parts' silkscreen, such as Trig and Echo on the HC-SR04, stay as they are.

2. **One word for a socket on a part.** The glossary rule added at the end of the Chinese round says: a connector or socket on a part is 接口, and the plug on a cable end is 连接器. Apply it to the remaining part-socket uses of 连接器:
   - the shared camera-connector word
   - the S100's J25 port label
   - the camera expansion board's GMSL socket in its description
   - any others a search turns up

   Plugs on cable ends keep 连接器.

3. **English "Capacity (mAh) (mAh)".** The settings card adds a number setting's unit after a label that already ends with that unit in brackets. Show the unit once. This is an English bug fix, so English output changes only here. Chinese already shows it once.

4. **Split the touch code out of `Diagram.tsx`.** The phone round's final review noted it had grown by about 350 lines. Its pure and DOM-only helpers (`pinchView`, `tapTargetOf`, `endCentres`, `hintFor`, and the pick and cover logic) move to `src/ui/touchTargets.ts` next to it. This is a pure refactor: no behaviour change, and the existing touch tests pass unchanged.

5. **The tutorial by touch, in a real browser.** Add a phone smoke scenario that runs the hands-on tutorial end to end with taps, through to the finish card. It checks that the Chinese and English "Tap …" copy appears for the wiring steps, and that the docked card never covers a pin the step asks for.


## Settled after the builder check *(Claude's calls)*

1. **Pattern-matched display, not data.** `pinLabelText(lang, label)` lives in `src/i18n/partText.ts`. In English it returns the label unchanged. In Chinese it rewrites only the known Vizio annotations:
   - the end-anchored suffixes `(pin N)`, `(pin N, off)` and `(MCU N)`
   - the prefixes "DC jack", "DC plug", "Servo N" and "Bus N"
   - the whole label "Signal"

   "Bus N Vcc/GND" (STS3215) becomes "总线 N Vcc/GND". This matches its Chinese port label, 总线 N.

   Everything else is printed and stays, including labels with parentheses of their own ("3V3(OUT) (pin 36)" becomes "3V3(OUT)（36 脚）"), the ESP32's "(GPIO36)", "Vcc", and port-name prefixes that already match the Chinese port pills (J25, MIPI, GMSL, CAM/DISP, USB-C).
2. **Display only.** Anything that sorts or compares labels keeps the raw string (`rules/shared.ts` `localeCompare`, the `/^LV\d+$/` test in voltageMismatch, the label comparisons in motorOnPin). Part-box layout stays sized from the raw label, so box widths and wire routes are identical in both languages. The Chinese text is used only when rendering.
3. **`strayEnglish` protects each label's Chinese display form** (`pinLabelText("zh", …)`) instead of the raw label. A missed annotation then fails the whole-app Chinese tests. Existing Chinese test expectations that contain annotated labels are updated to the new form, with the label function as their source.
4. **The 接口 / 连接器 rule.**
   - 接口 is a receptacle on a board or part body. That includes board-to-board sockets (J2000), the S100's J25, the CSI sockets on boards, and the GMSL sockets on the camera expansion board.
   - 连接器 is the plug at the end of a cable or ribbon, or on a module's attached lead. That covers the camera modules' "摄像头连接器" (their ribbon is attached), the LD19's connector on its cable, and the RealSense FAKRA on its cable.
   - The glossary test lists the allowed 连接器 uses.
5. **The settings card fix** goes in the number-setting label message: skip the unit when the label already ends with `(unit)`. Part data and its pinned catalog test are unchanged.
6. **The touch helpers move to `src/ui/touchTargets.ts`** (`pinchView`, `tapTargetOf`, `endCentres`, `COVERS`, `hintFor`). `src/ui/touchPick.ts` stays as it is. `hintFor` takes `lang` and uses `pinLabelText`.
7. **The tutorial uses no annotated pins** (Uno and HC-SR04), so item 1 doesn't change it. Item 5's phone tutorial smoke runs in both languages inside `e2e/phone.spec.ts`, using a `test.use({ locale: "zh-CN" })` block. The zoom detection in `tapPin` is made language-neutral: the view transform changed and the hint strip shows a note.

## Anti-goals

- **A changed pin.** A Chinese annotation that changes which pin a label names: a different number, a lost "off", or a printed name altered. Wrong pin data is the worst bug this app can have.
- **English changes beyond item 3.**
- **Behaviour changes in item 4.**

## Tests

- **Pin labels.** A test over every catalog part and every setting variant. For each label:
  - The Chinese display keeps every printed token and every number.
  - It keeps "off" as 关.
  - It has no stray English.
  - Its English display equals the label.

  `strayEnglish` stops protecting the annotated pin labels, so a missed annotation fails the existing whole-app Chinese tests.
- **Glossary.** No Chinese part text uses 连接器 for a socket on a part. Use a list of the allowed cable-end uses.
- **Settings card.** The settings card shows "Capacity (mAh)" once in English.
- **Refactor.** The existing touch and diagram tests pass untouched. The new module's pure functions get unit tests where they're pure.
- **Smoke.** The phone smoke tutorial scenario passes three runs in a row, in English and Chinese.

## Left to the builder

- Where the label display function lives (next to `partText` is natural).
- How it's threaded through. Every place that shows a pin label to a maker must use it. The final reviewer checks for misses.
