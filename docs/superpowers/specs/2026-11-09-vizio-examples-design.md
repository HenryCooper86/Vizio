# Vizio: example projects

Date: 2026-11-09. Base: main at c374f82.

## Why

A maker who opens Vizio sees one example, the obstacle-avoiding car. Schematica offers an Examples menu with several complete boards to open and learn from. Vizio gets the same: ready projects, one per board family, each wired correctly end to end, so a maker can open one, see every part glow, open the console on it, and change it into their own.

## Decisions the owner made (2026-11-09)

- An Examples section "just like in Schematica", with ready projects for Arduino, Raspberry Pi, RDK "and so on".

## Where

Under the maker's own designs in the **Designs** dialog (the top bar's Designs button; the phone has it too), a section **Examples** with a one-line hint ("Ready-made projects. Opening one makes your own copy to change."). Each row: the title, the board it is built around, a one-line blurb, and **Open**. Opening builds the example with fresh ids, saves it as a new design and opens it, exactly like importing a file; the usual "unsaved edits" refusal applies. The first visit still opens the car.

*(Claude's call: the Designs dialog rather than a new top-bar button, because the top bar is held to one row at every width from 760 px and the dialog already owns "what to open".)*

## The examples

Every example has **no warnings at all** (no problem, no to-finish note), **every part ready** (it glows), parts laid out left to right with the car's spacing, and a title and blurb in both languages (`src/i18n/examples.ts`). The registry is `src/examples/index.ts`; the shared test `src/examples/examples.test.ts` holds each one to the bar.

| id | Board | What it shows |
| --- | --- | --- |
| obstacle-car | Arduino Uno R3 | the existing car: L298N, two motors, HC-SR04, 6×AA |
| esp32-radar | ESP32 DevKitC | SG90 sweep, HC-SR04 with its Echo through a BSS138 level shifter, SSD1306 OLED |
| nano-turntable | Arduino Nano | A4988 + NEMA 17 from a 6×AA pack, a push button |
| uno-line-follower | Arduino Uno R3 | TB6612FNG, two TT motors, two TCRT5000 line sensors |
| pico-tilt-display | Raspberry Pi Pico 2 | MPU-6050 and SSD1306 on I²C, a push button |
| pi5-lidar | Raspberry Pi 5 | LD19 LiDAR over UART, Camera Module 3 by cable |
| rdk-x5-vision | RDK X5 | its camera and power adapter by cable, a bus servo adapter with two STS3215 |

## Tests

- Shared: titles and blurbs for every id in both languages; each example named by its title, no warnings, all parts ready, no overlap (60 px), fresh ids, round-trips through `parseDesign`.
- Dialog: the section lists every example; Open saves a copy and opens it; the labels in Chinese.
- Smoke: Designs → Examples → Open Servo radar: the name field shows the title and every part glows.

## Anti-goals

- Changing the first-visit experience or the tutorials.
- Examples with a warning "for teaching": the tutorials do that; an example is a finished project.
