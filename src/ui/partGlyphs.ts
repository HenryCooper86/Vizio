// Vizio's own part glyphs: each board and a few parts drawn as what they look
// like from above, so ten boards are told apart by their outline rather than
// by a borrowed symbol. Same rules as the Lucide shapes beside them
// (partIcons.ts): a 24×24 grid, a 2 px round stroke, no fill, and few enough
// strokes to read at 14 px. A dot is a zero-length line ("h.01").

import type { IconNode } from "./partIcons";

const p = (d: string) => ["path", { d }] as const;
const rect = (x: number, y: number, width: number, height: number, rx = 0) =>
  ["rect", { x: String(x), y: String(y), width: String(width), height: String(height), ...(rx ? { rx: String(rx) } : {}) }] as const;
const circle = (cx: number, cy: number, r: number) => ["circle", { cx: String(cx), cy: String(cy), r: String(r) }] as const;

export const GLYPH_NODES: Readonly<Record<string, IconNode>> = {
  // Arduino Uno: the wide board with its USB socket and barrel jack on the left edge and two header rows.
  "board-uno": [rect(6, 4, 16, 16, 2), p("M6 7H2v4h4"), p("M6 14H3v3h3"), p("M11 8h.01M14.5 8h.01M18 8h.01"), p("M11 16h.01M14.5 16h.01M18 16h.01")],
  // Arduino Nano: a short DIP-style board, legs both sides, mini-USB on one end.
  "board-nano": [rect(3, 8, 18, 8, 1.5), p("M3 10.5h3v3H3"), p("M9 8V5M13 8V5M17 8V5"), p("M9 16v3M13 16v3M17 16v3")],
  // ESP32 DevKitC: a tall board, the radio module's meander antenna at the top, one USB at the bottom.
  "board-esp32": [rect(6, 2, 12, 20, 1.5), p("M8.5 8V5H12v3h3.5V5"), rect(9, 11.5, 6, 4.5, 0.5), p("M10.5 22v-3h3v3")],
  // ESP32-S3 DevKitC-1: the same board with its two USB sockets.
  "board-esp32-s3": [rect(6, 2, 12, 20, 1.5), p("M8.5 8V5H12v3h3.5V5"), rect(9, 11.5, 6, 4.5, 0.5), p("M8.5 22v-2.5h2.5V22M13 22v-2.5h2.5V22")],
  // Raspberry Pi Pico 2: a slim board, USB at the top, the chip in the middle, castellated edges.
  "board-pico": [rect(7, 2, 10, 20, 1.5), p("M10 2v3h4V2"), rect(10, 9.5, 4, 4, 0.5), p("M7 17h1.5M15.5 17H17M7 20h.01")],
  // Raspberry Pi 5: the 40-pin header along the top, the chip, and the USB and Ethernet block on the right.
  "board-pi5": [rect(2, 5, 20, 14, 2), p("M5 8.5h9"), rect(6, 12, 4, 4, 0.5), p("M22 9h-4v3h4M22 14.5h-4v2.5h4")],
  // RDK X5: the same footprint under a finned heatsink.
  "board-rdk-x5": [rect(2, 5, 20, 14, 2), p("M5 8.5h9"), p("M6 12v4.5M9 12v4.5M12 12v4.5"), p("M22 10h-4v5h4")],
  // RDK X3: the header and a vision chip (the dot is its lens-like core).
  "board-rdk-x3": [rect(2, 5, 20, 14, 2), p("M5 8.5h9"), rect(6, 11.5, 6, 5, 0.5), p("M9 14h.01"), p("M22 10h-4v5h4")],
  // RDK X3 Module: a compute module, chip on top and the board-to-board fingers below.
  "board-rdk-x3-module": [rect(4, 4, 16, 13, 1.5), rect(9, 7.5, 6, 5, 0.5), p("M7 17v3M10.5 17v3M13.5 17v3M17 17v3")],
  // RDK S100: the big board with its fan.
  "board-rdk-s100": [rect(2, 4, 20, 16, 2), circle(9.5, 12, 4), p("M9.5 12h.01"), p("M17 8.5h.01M17 12h.01M17 15.5h.01")],
  // HC-SR04: the two ultrasonic cans.
  "part-sonar": [rect(2, 6, 20, 12, 2), circle(7.5, 12, 3), circle(16.5, 12, 3)],
  // A 6 mm push button: the square body, its round cap and four legs.
  "part-button": [rect(6, 6, 12, 12, 1.5), circle(12, 12, 2.5), p("M3 9h3M3 15h3M18 9h3M18 15h3")],
  // SSD1306 OLED: a small board that is nearly all screen, four header pins on top.
  "part-oled": [rect(3, 6, 18, 14, 2), rect(6, 10, 12, 7, 0.5), p("M8 6V3.5M10.7 6V3.5M13.3 6V3.5M16 6V3.5")],
  // Relay module: the relay's block on its board, screw terminals at one end.
  "part-relay": [rect(2, 5, 20, 14, 2), rect(5, 8, 8, 8, 0.5), p("M17.5 9.5h.01M17.5 14.5h.01")],
  // MPU-6050: the three axes it measures.
  "part-imu": [p("M12 13V3"), p("m9 6 3-3 3 3"), p("m12 13 8.5 5"), p("m12 13-8.5 5"), p("M16.5 18.5 20.5 18l-1.5-3.8"), p("M7.5 18.5 3.5 18 5 14.2")],
  // A4988 stepper driver: the step pulses it turns into motion.
  "part-stepper-driver": [p("M3 16h4V8h4v8h4V8h4v8h2")],
};
