// The boards' bodies (R165), read 2026-11-18 from the documents named on each
// feature. See bodies.ts for the frame. Where a maker's drawing is turned to
// put the USB on the left, the turn is said once per board.

import type { BoardBody } from "./bodies";

// Arduino's CAD files for the Uno R3: the Eagle board UNO-TH_Rev3e.brd, whose
// coordinates are millimetres with the origin at the outline's lower-left
// corner and the USB-B and DC jack on the left edge (the frame here as it is).
export const UNO_CAD = "https://docs.arduino.cc/static/6bb7a3ca51ebee82a252f60c0b418787/A000066-cad-files.zip";
const UNO_DATASHEET = "https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf";
// The Nano's datasheet, "Mechanical Information" (p. 11): its top view has
// the USB on the right; turned half a circle here (x = 43.2 − x, y = 18 − y).
const NANO_DATASHEET = "https://docs.arduino.cc/resources/datasheets/A000005-datasheet.pdf";
// The Pico 2 datasheet, section 3, Figure 3 (p. 7): USB on the top edge;
// turned a quarter here (x = 51 − v, y = u, u and v from its lower left).
const PICO2 = "https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf";
// Raspberry Pi's 3D model of the Pico 2 (the H, with headers: the plain board's isn't linked), read
// per component for the bench (R169): it places the LED and BOOTSEL exactly.
export const PICO2_STEP =
  "https://pip-assets.raspberrypi.com/categories/1264-raspberry-pi-pico-2-with-headers/documents/RP-009062-CA-2-Pico%202%20H%20-%203D%20STEP.zip";
// Arduino's CAD files for the Nano (NanoV3.3.brd, Eagle): its LEDs and RESET switch placed (R169).
export const NANO_CAD = "https://docs.arduino.cc/static/e3c4fe1f9bee7ec63df398422b3257f4/A000005-cad-files.zip";
// Espressif's dimension drawing of the ESP32-DevKitC V4 (DXF, mm, origin at
// the PCB's lower left, USB on the bottom edge); turned a quarter here
// (x = y, y = 27.94 − x).
export const DEVKITC_DXF = "https://dl.espressif.com/dl/schematics/esp32_devkitc_v4_dimensions.dxf";
// Espressif's dimension drawing of the ESP32-S3-DevKitC-1 v1.1 (DXF, mm, the
// two USB sockets on the bottom edge); turned a quarter here (x = y, y = 25.4 − x).
export const S3_DXF = "https://dl.espressif.com/dl/schematics/esp_idf/DXF_ESP32-S3-DevKitC-1_V1.1_20220429.dxf";

/** The room soldered 2.54 mm male headers take under a board: the Nano's drawing (18.6 mm over all, 1.6 mm PCB, pins the same length both sides). */
const HEADERS_BELOW = 8.5;

// A 90° corner of radius 1 drawn as its two ends and its middle.
const ROUND = 1 - Math.SQRT1_2;

export const BODY_DATA: Record<string, BoardBody> = {
  "arduino-uno-r3": {
    // The Dimension layer's outline; the datasheet's 66.04 × 50.80 are distances to hole centres, not the board.
    outline: {
      length: 68.58,
      width: 53.34,
      points: [
        [0, 1], [ROUND, ROUND], [1, 0],
        [65.04, 0], [66.04 - ROUND, ROUND], [66.04, 1],
        [66.04, 2.54], [68.58, 5.08], [68.58, 37.846], [66.04, 40.386], [66.04, 51.816], [64.516, 53.34],
        [1, 53.34], [ROUND, 53.34 - ROUND], [0, 52.34],
      ],
      source: UNO_CAD,
    },
    // No Arduino document gives the thickness; 1.6 mm is the usual two-layer board.
    thickness: { mm: 1.6, source: UNO_DATASHEET, estimate: true },
    // "4 x Ø3.20mm" (datasheet p. 11); the centres from the board file, the datasheet agreeing on the three it dimensions.
    holes: [
      { x: 13.97, y: 2.54, d: 3.2, source: UNO_CAD },
      { x: 15.24, y: 50.8, d: 3.2, source: UNO_CAD },
      { x: 66.04, y: 7.62, d: 3.2, source: UNO_CAD },
      { x: 66.04, y: 35.56, d: 3.2, source: UNO_CAD },
    ],
    // Centres, widths and overhangs from the footprints' outlines; no Arduino document gives a height: 11 mm is a typical USB-B socket's and barrel jack's.
    connectors: [
      { id: "usb", kind: "usb-b", edge: "left", at: 38.1, width: 11.8, height: 11, overhang: 6.34, source: UNO_CAD, estimate: true, placeSourced: true },
      { id: "dc", kind: "dc-jack", edge: "left", at: 7.8, width: 9, height: 11, overhang: 1.8, source: UNO_CAD, estimate: true, placeSourced: true },
    ],
    buttons: [{ id: "reset", label: "RESET", x: 6.35, y: 49.403, size: 6, source: UNO_CAD }],
    // L follows D13 (SCK) through a buffer; ON is lit while powered; TX and RX are the USB chip's, not a pin the code drives.
    leds: [
      { id: "l", label: "L", x: 27.94, y: 42.164, colour: "yellow", pin: "d13", source: UNO_CAD },
      { id: "on", label: "ON", x: 58.42, y: 36.576, colour: "green", pin: "power", source: UNO_CAD },
      { id: "tx", label: "TX", x: 27.94, y: 36.576, colour: "yellow", pin: "", source: UNO_CAD },
      { id: "rx", label: "RX", x: 27.94, y: 34.29, colour: "yellow", pin: "", source: UNO_CAD },
    ],
    beyond: [],
    // The USB-B socket and the barrel jack, as above.
    above: { mm: 11, source: UNO_CAD, estimate: true },
    // Trimmed through-hole leads; no document gives their length.
    below: { mm: 2.5, source: UNO_CAD, estimate: true },
    pcb: "#1f7a8c",
  },
  "arduino-nano": {
    outline: { length: 43.2, width: 18, source: NANO_DATASHEET },
    thickness: { mm: 1.6, source: NANO_DATASHEET },
    // "Ø1.8", 40.64 and 15.24 between centres; drawn symmetric, so 1.28 and 1.38 from the edges.
    holes: [
      { x: 1.28, y: 1.38, d: 1.8, source: NANO_DATASHEET },
      { x: 1.28, y: 16.62, d: 1.8, source: NANO_DATASHEET },
      { x: 41.92, y: 1.38, d: 1.8, source: NANO_DATASHEET },
      { x: 41.92, y: 16.62, d: 1.8, source: NANO_DATASHEET },
    ],
    // The drawing's mini-B socket (its text says Micro-B; the drawing and the board are mini-B), centred on the width; size and overhang scaled off the drawing.
    connectors: [{ id: "usb", kind: "usb-mini", edge: "left", at: 9, width: 7.5, height: 3.8, overhang: 1.9, source: NANO_DATASHEET, estimate: true }],
    // NanoV3.3.brd: SW1's pad centre and its 2.54 × 3.99 outline (R169; the datasheet's scale had given 24.2, 8.5).
    buttons: [{ id: "reset", label: "RESET", x: 24.51, y: 8.92, size: 4, source: NANO_CAD }],
    // NanoV3.3.brd places the four 0805 LEDs (R169): L follows D13 (the schematic), PWR is lit while powered, RX and TX are the USB chip's.
    leds: [
      { id: "l", label: "L", x: 28.956, y: 4.318, colour: "yellow", pin: "d13", source: NANO_CAD },
      { id: "pwr", label: "PWR", x: 28.956, y: 7.366, colour: "green", pin: "power", source: NANO_CAD },
      { id: "rx", label: "RX", x: 28.956, y: 10.414, colour: "red", pin: "", source: NANO_CAD },
      { id: "tx", label: "TX", x: 28.956, y: 13.462, colour: "green", pin: "", source: NANO_CAD },
    ],
    beyond: [],
    // The ICSP pins, which reach as far above as the header pins reach below.
    above: { mm: 8.5, source: NANO_DATASHEET, estimate: true },
    // (18.6 − 1.6) / 2, the header pins as drawn.
    below: { mm: HEADERS_BELOW, source: NANO_DATASHEET, estimate: true },
    pcb: "#1d4f91",
  },
  "pi-pico-2": {
    outline: { length: 51, width: 21, source: PICO2 },
    thickness: { mm: 1, source: PICO2 },
    // "4 x 2.1 mm" holes 11.4 apart and 4.8 from the long edges, 2 from the USB end; the far pair's 2 is scaled off the drawing.
    holes: [
      { x: 2, y: 4.8, d: 2.1, source: PICO2 },
      { x: 2, y: 16.2, d: 2.1, source: PICO2 },
      { x: 49, y: 4.8, d: 2.1, source: PICO2, estimate: true, placeSourced: false },
      { x: 49, y: 16.2, d: 2.1, source: PICO2, estimate: true, placeSourced: false },
    ],
    // Micro-USB "overhanging the top edge", centred; its size and overhang scaled, its height a typical micro-B socket's.
    connectors: [{ id: "usb", kind: "usb-micro", edge: "left", at: 10.5, width: 7.5, height: 2.7, overhang: 1.3, source: PICO2, estimate: true, placeSourced: true }],
    // Raspberry Pi's 3D model (R169): the switch's 4.2 × 3.4 body centred at (12, 7), as the datasheet's drawing scaled.
    buttons: [{ id: "bootsel", label: "BOOTSEL", x: 12, y: 7, size: 4.2, source: PICO2_STEP }],
    // GP25 lights it ("GPIO25 … LED"); Raspberry Pi's 3D model places it (R169).
    leds: [{ id: "led", label: "LED", x: 4.8, y: 4.8, colour: "green", pin: "gp25", source: PICO2_STEP }],
    beyond: [],
    above: { mm: 2.7, source: PICO2, estimate: true },
    // It ships bare; most are given headers to take jumper wires, so the case leaves the Nano's room for them.
    below: { mm: HEADERS_BELOW, source: PICO2, estimate: true },
    pcb: "#2e7d32",
  },
  "esp32-devkitc": {
    outline: { length: 48.26, width: 27.94, source: DEVKITC_DXF },
    thickness: { mm: 1.6, source: DEVKITC_DXF, estimate: true },
    holes: [],
    // Centred between its shell's tabs; width and overhang read off the drawn outline, height a typical micro-B socket's.
    connectors: [{ id: "usb", kind: "usb-micro", edge: "left", at: 13.97, width: 8, height: 2.8, overhang: 0.95, source: DEVKITC_DXF, estimate: true, placeSourced: true }],
    // The centres of each switch's two pads; the switches' size isn't given.
    buttons: [
      { id: "en", label: "EN", x: 3.86, y: 21.94, size: 4, source: DEVKITC_DXF, estimate: true, placeSourced: true },
      { id: "boot", label: "BOOT", x: 3.86, y: 5.94, size: 4, source: DEVKITC_DXF, estimate: true, placeSourced: true },
    ],
    // Its one LED (D1, red, power) is not placed in any document.
    leds: [],
    // The WROOM-32's antenna: "6.04" past the PCB's far end, over the module's 18.00 width, centred.
    beyond: [{ edge: "right", mm: 6.04, from: 4.97, to: 22.97, source: DEVKITC_DXF }],
    above: { mm: 3.2, source: DEVKITC_DXF, estimate: true },
    below: { mm: HEADERS_BELOW, source: DEVKITC_DXF, estimate: true },
    pcb: "#1b1b1f",
  },
  "esp32-s3-devkitc-1": {
    // The DXF's outline; its drawing prints 62.74, measured to the antenna's edge.
    outline: { length: 62.865, width: 25.4, source: S3_DXF },
    thickness: { mm: 1.6, source: S3_DXF, estimate: true },
    holes: [],
    // J2 (UART) and J4 (USB): centres and widths from the footprints, overhang from the drawn outline, height a typical micro-B socket's.
    connectors: [
      { id: "uart", kind: "usb-micro", edge: "left", at: 19.4, width: 8.2, height: 2.8, overhang: 0.87, source: S3_DXF, estimate: true, placeSourced: true },
      { id: "usb", kind: "usb-micro", edge: "left", at: 6, width: 8.2, height: 2.8, overhang: 0.87, source: S3_DXF, estimate: true, placeSourced: true },
    ],
    buttons: [
      { id: "boot", label: "BOOT", x: 13.96, y: 17.87, size: 3, source: S3_DXF },
      { id: "rst", label: "RST", x: 13.96, y: 7.49, size: 3, source: S3_DXF },
    ],
    // The RGB LED takes a data stream on GPIO38, not a level, so no pin lights it here; the power LED's place is scaled off the drawing.
    leds: [
      { id: "rgb", label: "RGB", x: 29.08, y: 17.91, colour: "rgb", pin: "", source: S3_DXF },
      { id: "power", label: "ON", x: 34.8, y: 6.1, colour: "red", pin: "power", source: S3_DXF, estimate: true },
    ],
    // The WROOM-1's antenna end: the DXF's TOP layer draws it 6.3 mm past the PCB's far end (to 69.14), 18 wide (R169).
    beyond: [{ edge: "right", mm: 6.28, from: 3.65, to: 21.65, source: S3_DXF }],
    above: { mm: 3.2, source: S3_DXF, estimate: true },
    below: { mm: HEADERS_BELOW, source: S3_DXF, estimate: true },
    pcb: "#1b1b1f",
  },
};
