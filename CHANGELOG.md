# Changelog

All notable changes to Vizio. Dates are when the change reached `main`.

## Unreleased

### Changed

- Chinese wording fixes from the review: 复位 for reset, 条 as the measure word for 导线, 删除 for removing a wire, and the other suggested changes. Applied without a native-speaker review.
- Closing the assistant while it answers now stops the answer and keeps the part already written, with a note.
- On short phones the tutorial card folds to one row, and the diagram moves the step's pins into view above it.
- Chinese pin notes read naturally (`（N 脚）`, `DC 插座 ±`, `舵机 N …`, `总线 N …`, `信号`), sockets on parts say 接口, and a number setting shows its unit once. English and all pin data are unchanged.
- The phone smoke test now runs the hands-on tutorial by touch, from Start to Finish, in English and in Chinese.

### Added

- Pin setup code names the I²C bus where it is confirmed: a working `I2C(0, …)` line on the Pico 2's GP4/GP5, bus 1 on the Pi 5's GPIO2/GPIO3, and the controller on RDK boards. It says so when SDA and SCL are on different buses or one is missing.
- Assistant, in the top bar (under More on a phone): ask questions about your design, its warnings and its pin table, using your own key with the provider you choose. It is off until opened, nothing is sent before you press Send, the key stays in memory unless you opt in to remembering it, and its code is loaded only when you first open it.
- Pin setup code, in the Export menu: for a board in your design, the wired pins as constants and modes in the language of that board (Arduino C++ for the Uno, Nano and ESP32s, MicroPython for the Pico 2, gpiozero for the Pi 5, Hobot.GPIO for the RDK boards), to copy or download. Check each pin against your board.
- Six new parts: a 6x6 mm push button, an SSD1306 OLED display (I²C), an HC-05 Bluetooth module, a 5 V one-channel relay module, an A4988 stepper driver and a NEMA 17 stepper motor, each with Chinese text.
- A problem warning, switch-same-side, when both wires on a push button go to legs that are joined inside it, so pressing changes nothing. It replaces only the problem warnings the button itself causes; other problems on the same wires still show.
- Four more hands-on tutorials (Drive a motor, Power a board from a battery, Move a servo, Read an I²C sensor), chosen from a Tutorials list that Help now opens (More → Tutorial on phones), with a done mark on each finished one. Smoke tests in the desktop, phone and Chinese projects cover them.
- A JD / Taobao switch beside the USD / ¥ switch in the parts list: Buy links, the CSV and the summary search the chosen shop, remembered per browser. JD stays the default.
- Show flow: a top-bar button (in More on phones) animates which way power and one-way signals run along the wires, with a still arrowhead under reduced motion. It is off by default, remembered, and never appears in exports.
- A to-finish note when a battery lasts under 30 minutes at typical draw, and a matching warning mark beside its runtime on the Power tab.
- A Simplified Chinese interface: a 中文 / EN switch in the top bar covers the whole app (warnings, part descriptions, tables, exports and the tutorial). The app starts in Chinese when the browser's language is Chinese, and English is unchanged. A zh project in the smoke test covers it.
- A phone view: touch pan and pinch, tap one pin then another to wire, a one-row top bar with a More menu, a pin list, and a bottom sheet for the selection. The tutorial says "tap" when you use a finger. A phone project in the smoke test covers it.
- A browser smoke test (Playwright, Chromium) that runs the tutorial, the exports and the share link against the built site, in CI and with `npm run smoke`.
- A hands-on tutorial that walks you through wiring a Uno and an HC-SR04, step by step with a highlight on each target. Start it from the offer on first launch or the Tutorial button.
- A Power view in the bottom panel: per supply, each load's typical and peak current, what the supply can give, and how long a battery lasts.
- Typical draws and rail feeds for every board and part.
- A battery capacity setting.
- A Power section in the HTML summary.
- ¥ RMB prices for every part and cable, every price above ¥0 is the USD price times 6.7459 (the PBOC USD/CNY central parity fixing of 2026-09-22, via a secondary report), so all are estimates, marked *.
- A USD / ¥ switch in the parts list, with your own price overrides kept per currency.
- Buy links on each part (for now all JD searches; no official shop links yet), in the parts list, the CSV and the HTML summary.
- The CSV parts list and HTML summary follow the chosen currency; the ¥ CSV adds an Estimate column.

## 1.0.0 — 2026-11-06

The first release of the maker app, rebuilt from scratch on 2026-11-02 (the old mobility app is at the tag `v0-mobility`).

### Added

- A parts library of 38 real boards, motors, drivers, sensors, cameras, power parts and helpers, every pin figure sourced from its datasheet or official pinout.
- A wiring diagram with pin-to-pin wires and port-to-port cables (camera, USB, power and bus sockets).
- Nine live checks with plain-language problem, why and fix: motor on a board pin, voltage mismatch, power into the wrong place, too much current from the board, missing common ground, two outputs fighting, unfinished parts, wrong pin capability and plugs that don't fit.
- A pin table, a parts list with prices and a total, and exports: CSV, JSON backup, diagram SVG and PNG, and an HTML summary.
- Autosave in the browser with several designs, undo and redo, and a read-only share link that carries the whole design in the URL fragment.
- The obstacle-avoiding car example.
- An MIT licence, CI, and contributing and security guides.
