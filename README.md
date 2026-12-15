# Vizio

[![CI](https://github.com/HenryCooper86/Vizio/actions/workflows/ci.yml/badge.svg)](https://github.com/HenryCooper86/Vizio/actions/workflows/ci.yml)

Vizio is a wiring planner for hobby robot makers. You pick real boards and parts, connect their real pins and cables, and get plain-language warnings when something would go wrong, like a motor wired straight to a board pin. You finish with a pin table, a parts list, diagram and summary exports, and a share link. It runs entirely in the browser (React, TypeScript and Vite) and has no server.

**[Open Vizio](https://vizio.bionicloud.net/)**

![The editor: an obstacle-avoiding car wired to an Arduino Uno, with its pin table below](docs/images/editor.png)

![The same design in the Picture view: the real boards from above, with jumper wires to their pins](docs/images/picture.png)

## What it does that others don't

- **It checks the wiring as you draw it.** Twelve checks read each wire against the figures in the makers' own documents and say in plain words what would go wrong, why, and what to do. Every figure links to the document it came from.
- **Connect it for me.** Select a part and Vizio proposes its wires: pins the twelve checks accept, shown before anything changes. When the wiring needs another part (a level shifter, a battery, a motor driver), it offers to add and wire that too. A pin it can't place comes with the reason. There is no model behind it and nothing is sent anywhere: it tries each wire against the checks.
- **Wiring guides.** [vizio.bionicloud.net/wiring/](https://vizio.bionicloud.net/wiring/) has a page for each part on each board (574 of them, in English and Chinese), worked out by that same code at build time: a diagram, any other part you need and why, the wires pin by pin, and, for most, a short starter program that tries the part. A page says "all twelve checks pass" only when they do. Each page says whether anyone has built it on a real board, and asks those who do how it went.
- **Picture view.** The Picture button shows the design as the real boards and modules from above, and you can build there: drag the parts, turn them, and draw wires from pin to pin, with the same checks, undo and Connect it for me as the diagram. Wires run round the parts in their own lanes to the actual pins, wherever a maker's board file or datasheet says which pin is where. Every other pin is on a named list beside the part, never at a guessed place. Export has it as a PNG and an SVG. Its Breadboard drawing puts the parts on a breadboard: those whose pin order the makers' documents give in the holes, each wire a jumper, and a strip that would join two nets marked.
- **Find the fault.** Twelve small robots, each wired with one fault that one of the checks finds. The warnings stay hidden while you look for it. A teacher can make one from any broken design (Export → Share as a challenge…) and send the link.
- **Open a Wokwi project.** Designs → Open a Wokwi project reads a `diagram.json` in the browser and gives the checks its wiring to read, with a report of everything it left out and why.
- **Pictures that lead back.** An exported diagram ends with the design's name, Vizio's address and a QR code that opens the design read-only (a switch in the Export menu turns it off).
- **KiCad schematic.** Export → KiCad schematic (.kicad_sch) opens in KiCad 8 or later: a symbol per part, pins named as printed, joined exactly as Vizio's nets join them. The pin numbers are Vizio's pin names, not footprint pads.
- **A simulated board, and a real one.** The Console runs the design on a simulated board (a scripted shell for every board, real MicroPython on the Pico 2, and Vizio Lab's containers for the real toolchains), a 3D tab moves a robot as the servos move, and a serial monitor talks to the board on your desk. On a Raspberry Pi Pico 2 or Pico W, the monitor can also put the starter program on the board as main.py. When the console starts it runs the design's starter program by itself, so the wheels turn and the arms move, and the diagram's live wires, the 3D bench's jumper wires and the 3D robot follow it.

Export → Pin setup code… has two kinds of code. **Starter program** is a short, whole program that tries each wired part once or prints its readings, and names any part it leaves out and why. **Pin setup** writes the pins you have wired on one board as code you can copy or download: pin constants and pin modes for Arduino (C++) on the Uno, Nano, Mega and ESP32s, MicroPython on the Pico 2 and Pico W, gpiozero on the Pi 5 and Pi 4 and Hobot.GPIO on the RDK boards, with a comment on each pin saying what it connects to. It is a starting point, not a finished program: check each pin against your board before you power it.

Turn on Show flow (in the More menu on a phone) to see power and one-way signals move along the wires in the direction they run; it is off by default and never appears in exports.

Beside the zoom controls (in the More menu in a narrow window) are three ways to show a design to other people. Present shows the diagram alone, read-only and full screen where the browser allows it, and steps through the parts one at a time with the arrow keys or a clicker; its bar has a pointer for an audience to follow and a button that copies a presentation link, a share link that opens straight in this view. Record makes a video of the tab with the browser's own screen recorder, with your microphone if you choose; the video is made in the browser and is only saved or shared when you say so. Full screen fills the screen with Vizio. The parts library can be hidden with the button at the right of its title, and the Parts button brings it back.

Vizio works on a phone too: tap one pin, then the pin it connects to, to make a wire, and pinch to zoom.

The earlier, much larger mobility app is preserved at the git tag `v0-mobility`.

## Run it

You need Node 22.12 or newer.

```
npm install
npm run dev       # dev server on 127.0.0.1:5173
npm test          # run the tests once
npm run build     # type-check and build into dist/
npm run preview   # serve the built site locally
npx playwright install chromium   # once, for the browser smoke test
npm run smoke     # build, then run the smoke tests in Chromium (desktop and phone)
npm run verify    # everything CI runs, in its order (verify:quick: tests and type check only)
```

## The parts it knows

- **Boards:** Arduino Uno R3, Arduino Nano, Arduino Mega 2560 Rev3, ESP32 DevKitC, ESP32-S3-DevKitC-1, ESP32-C3-DevKitM-1, Raspberry Pi 5, Raspberry Pi 4 Model B, Raspberry Pi Pico 2, Raspberry Pi Pico W, RDK X5, RDK X3, RDK X3 Module, RDK S100
- **Motors:** TT gear motor, SG90 micro servo, MG90S micro servo, MG996R servo, STS3215 bus servo, NEMA 17 stepper motor, N20 gear motor with encoder
- **Drivers:** L298N motor driver, TB6612FNG motor driver, DRV8833 motor driver, A4988 stepper driver, DRV8825 stepper driver, PCA9685 16-channel servo driver, Bus Servo Adapter (A)
- **Sensors:** HC-SR04 ultrasonic sensor, TCRT5000 IR line sensor, MPU-6050 gyro and accelerometer, BNO085 orientation sensor, BME280 weather sensor, BH1750 light sensor (GY-302), MAX17048 LiPo fuel gauge, VL53L0X distance sensor, HC-SR501 PIR motion sensor, DHT22 temperature and humidity sensor, NEO-6M GPS module, IR obstacle sensor, Photoresistor module, Capacitive soil moisture sensor, LD19 LiDAR, Raspberry Pi Camera Module 3, RDK X5 Camera RS800W, RDK X3 Camera RS400W, RDK X3 Camera RS800W, RDK Stereo Camera Module, Yahboom IMX219 Camera, Arducam Mini 2MP Plus (OV2640), Intel RealSense Depth Camera D457
- **Displays:** SSD1306 OLED display (0.96 inch), SSD1306 OLED display (0.91 inch 128x32), SH1106 OLED display (1.3 inch), Waveshare 0.49 inch OLED (SSD1315 64x32), LCD 1602 display (I²C), MAX7219 LED matrix (8x8), NeoPixel ring (16 LEDs), TM1637 4-digit display, MAX7219 8-digit 7-segment module, HT16K33 quad alphanumeric display (0.54"), Waveshare 2.13in e-Paper (V4), Micro OLED HDMI Kit (0.71-inch), ST7735R colour TFT 1.8" (128x160), ST7789 colour TFT 1.54" (240x240), GC9A01 round colour TFT 1.28" (240x240), ILI9341 colour TFT 2.8" with touch (240x320), SSD1351 colour OLED 1.5" (128x128), SSD1331 colour OLED 0.96" (96x64), Sharp Memory LCD 1.3" (144x168)
- **Power:** 4×AA battery pack, 6×AA battery pack, 9 V battery, 1S LiPo battery 3.7 V, 2S LiPo battery, 3S LiPo battery, LM2596 buck converter, TP4056 charger with protection, MT3608 boost converter, Pololu S9V11F5 5 V step-up/step-down regulator, Pololu S9V11F3S5 3.3 V/5 V step-up/step-down regulator, HUSB238 USB-C PD dummy breakout, 12 V Power Supply, 12 V 5 A Power Supply, RDK X5 Power Adapter, RDK X5 PoE Module
- **Helpers:** Logic level shifter (4-channel), RDK X3 Camera Adapter, RDK S100 Camera Expansion Board, Push button (6x6 mm), Limit switch (micro switch), DS3231 precision RTC, HC-05 Bluetooth module, NRF24L01 radio module, 5 V relay module (1 channel), WS2812B LED strip, LED with resistor, Passive buzzer module, Joystick module, Potentiometer (10 kΩ), Rotary encoder module

Each part is one file in `src/parts/defs/`. Pins are wired one by one; connectors such as camera, HDMI, USB and power sockets are ports joined by a cable. To add a part, see [CONTRIBUTING.md](CONTRIBUTING.md).

## What the checks do and don't do

Warnings appear live and explain the problem, why it matters and how to fix it. They never block you from wiring or saving. The checks are:

- **Motor on a board pin:** a DC motor wired directly to a board GPIO or supply pin.
- **Voltage mismatch:** a 5 V output into a 3.3 V pin (or 3.3 V into a 1.8 V pin), such as the HC-SR04 Echo into an ESP32 or Pi, or a high too low for the input, such as an ESP32 into an A4988 with VDD on 5V.
- **Power into the wrong place:** a source above the rated voltage of a pin or input.
- **Too much current from the board:** servos or motors powered from a board's 5V or 3.3V pin beyond its rating.
- **Missing common ground:** parts that exchange signals but share no ground.
- **Two outputs fighting:** two output pins wired together on a signal net.
- **Unfinished:** a part is missing power, ground, a needed signal or a cable.
- **Wrong pin capability:** for example a servo signal on a pin without PWM, or a button on an ESP32 GPIO34–39 pin, which has no pull-up or pull-down.
- **Plug doesn't fit:** a cable between sockets that take different plugs, between two power inputs, or to an accessory its maker lists for other boards only.
- **Button on one side:** both wires on push button legs that are joined inside it, so pressing changes nothing.
- **Switch short:** a button or relay that would join a supply to ground or to another supply when pressed, switched on or at rest.
- **Short battery runtime:** a to-finish note when a battery lasts under 30 minutes at typical draw, the same figure the Power tab marks with a warning sign.

A short hands-on tutorial (offered on first launch, and any time from the Tutorial button in the top bar) walks you through wiring an Arduino Uno to an HC-SR04, pointing at each part and pin as you go. Help lists five tutorials: First wiring, Drive a motor, Power a board from a battery, Move a servo and Read an I²C sensor.

These catch common mistakes. They are not a guarantee that a design is safe, so check the datasheets before you power anything.

## Power budget

The Power tab shows, for each battery or power supply, what every part on it draws (typical and peak), what the supply can give and, for a battery, about how long it lasts. Set the battery's capacity in its settings. Runtime assumes everything runs all the time, so it errs short. Boards powered from USB or their own adapter show what they draw but no "can give", since that supply is outside the design. Figures marked * are estimates. A battery's runtime gets a mark when the checks give it a short-runtime note; the checks above are the only source of warnings.

## Prices and buying

The parts list shows prices in US dollars or in Chinese yuan (¥); the USD / ¥ switch sits above the table and also sets the CSV and summary exports. Prices are approximate. Every ¥ price above ¥0 is currently the USD price times 6.7459 (the PBOC USD/CNY central parity fixing of 2026-09-22, taken from a secondary report), so each one is an estimate, marked with *. Type your own price in either currency to override it. Each part has a Buy link, which for now is a search for the part on JD or on Taobao (JD by default; the JD / Taobao switch beside the USD / ¥ switch picks the shop, is remembered in this browser, and also sets the links in the CSV and summary); there are no official shop links yet. JD or Taobao may ask you to sign in before it shows the search results. Vizio sells nothing and adds no tracking; the links are plain links and nothing is sent when you don't click them.

## Language

Vizio speaks English and Simplified Chinese. Use the 中文 / EN switch in the top bar; the choice is remembered on this device, and with nothing remembered the app follows the browser's language. Part names and pin labels stay as printed on the parts in both languages. Names you type, such as a design's or a part's, are never translated.

The Chinese was written without native review, so corrections are welcome.

## Theme

Vizio has a light and a dark look. The theme button in the top bar (More on a phone) chooses Light, Dark or Match system; the choice is remembered on this device, and with nothing remembered the app follows the system. Exports and the printable summary always stay light.

## Sharing and privacy

Designs are saved in your browser and never leave it. A share link carries the whole design in the URL fragment (the part after `#`), which browsers don't send to any server, so nothing is uploaded. Anyone with the link sees a read-only view and can make their own copy. Clearing site data deletes your saved designs, so export a JSON backup for anything you care about.

## The assistant

The top bar has an optional Assistant that answers questions about your design, its warnings and its pin table. It is off until you open it and bring your own key: Vizio has no server and no key of its own. Nothing is sent to a provider until you press Send (opening the panel only loads its code from Vizio's own site); then your question and a text summary of the open design go, with your key, only to the provider you choose (Claude, DeepSeek, Qwen, Kimi, Zhipu GLM international, OpenAI, OpenRouter, Ollama on your own computer, or a custom address). The key stays in memory unless you tick "Remember on this device", and Forget key removes it. It is never put in a design, backup, share link or export. It can also propose changes (add a part, wire pins, fix a warning): you see what would change and the checks before and after, and nothing reaches your design until you press Apply changes, which is one undo step. Its answers can be wrong, so check pins against the datasheet.

## The console and Vizio Lab

The Console (a tab in the bottom panel beside Pin table, Parts list and Power; the top-bar Console button, or More on a phone, opens it) simulates the design's board and every part wired to it: a Serial Monitor for the Arduino and ESP32 boards, a Python REPL for the Pico 2, the Pico W and the Linux boards, and real MicroPython for the Pico 2 and the Pico W. Every board can go further with **Vizio Lab**, a companion that runs in a Docker container on your own computer (OrbStack or Docker Desktop provides the `docker` command), one image per board family: the Raspberry Pi 5, the Raspberry Pi 4 and the RDK boards get a real bash shell as the board's user with Python libraries (gpiozero, RPi.GPIO, Hobot.GPIO, smbus2, pyserial, picamera2, pyrealsense2) that see the diagram's parts through Vizio's device models; the Arduino Uno, Nano and Mega 2560 get `arduino-cli` and the real compiled sketch running on an AVR emulator (an ATmega328P, or the Mega's ATmega2560 with its four serial ports); the three ESP32 boards get `arduino-cli` with a native core whose pin, ADC, PWM, I²C and serial calls reach the same models (no Wi-Fi or Bluetooth); the Pico 2 and the Pico W get real MicroPython with its `machine` module (no Wi-Fi or Bluetooth on the Pico W). Start the family's image with `docker compose -f lab/compose.yaml [--profile avr|esp32|pico] up --build`, or the `docker run` line the panel shows (see [lab/README.md](lab/README.md)); the panel finds it on 127.0.0.1 and only accepts connections from Vizio's own pages. Readings, frames and voltages are simulated, never measurements.

## More

- [CONTRIBUTING.md](CONTRIBUTING.md): checks to run and how to add a part.
- [SECURITY.md](SECURITY.md): how to report a vulnerability.
- [CHANGELOG.md](CHANGELOG.md): what changed in each release.
- [docs/rulings-2026-11-02.md](docs/rulings-2026-11-02.md): why the checks and part figures are the way they are.
- [ops/README.md](ops/README.md): server setup, release steps and rollback.

## Licence

Vizio is released under the [MIT licence](LICENSE). The icons come from [Lucide](https://lucide.dev) under the ISC licence; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
