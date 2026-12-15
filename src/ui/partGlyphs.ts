// Vizio's own part glyphs: the boards, cameras, supplies, adapters and a few
// other parts drawn as what they look like on the bench, so ten boards (or
// nine cameras) are told apart by their outline rather than by a borrowed symbol. Same rules as the Lucide shapes beside them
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
  "board-mega": [rect(4, 5, 18, 14, 2), p("M4 8H1.5v3.5H4"), p("M4 14H2v3h2"), p("M8 8h.01M11 8h.01M14 8h.01M17 8h.01"), p("M8 16h.01M11 16h.01M14 16h.01"), p("M19.5 10.5v5M17.5 10.5v5")],
  "board-pi4": [rect(2, 5, 20, 14, 2), p("M5 8.5h9"), rect(5.5, 11.5, 4.5, 4.5, 0.5), p("M13 12v4"), p("M22 7.5h-3.5v3H22M22 12h-3.5v3H22")],
  "board-pico-w": [rect(7, 2, 10, 20, 1.5), p("M10 2v3h4V2"), rect(10, 7.5, 4, 4, 0.5), rect(9.5, 14, 5, 3.5, 0.5), p("M10 20.5c1.2-1 2.8-1 4 0")],
  "board-esp32-c3": [rect(7, 3, 10, 18, 1.5), p("M9.5 7V5h2v2h2V5"), rect(9.5, 9.5, 5, 4, 0.5), p("M10 21v-2.5h4V21"), p("M9 16.5h.01M15 16.5h.01")],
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
  "part-lcd": [rect(2, 6, 20, 12, 1.5), rect(4.5, 8.5, 15, 7, 0.5), p("M7 11h2M11 11h2M15 11h2M7 13.5h2M11 13.5h2")],
  "part-led-matrix": [rect(3, 3, 18, 18, 2), circle(8, 8, 1.2), circle(12, 8, 1.2), circle(16, 8, 1.2), circle(8, 12, 1.2), circle(12, 12, 1.2), circle(16, 12, 1.2), circle(8, 16, 1.2), circle(12, 16, 1.2), circle(16, 16, 1.2)],
  // The 128x32 OLED (R197): the same board squeezed to a strip, pins on top.
  "part-oled-strip": [rect(2, 9, 20, 9, 1.5), rect(4.5, 11.5, 15, 4, 0.5), p("M8 9V6.5M10.7 9V6.5M13.3 9V6.5M16 9V6.5")],
  // The 1.3 inch SH1106 OLED: a taller screen on a nearly square board, pins below.
  "part-oled-large": [rect(3, 3, 18, 15, 2), rect(5.5, 5.5, 13, 8, 0.5), p("M8 18v3M10.7 18v3M13.3 18v3M16 18v3")],
  // The Waveshare 0.49 inch OLED: a small square board with its connector below.
  "part-oled-tiny": [rect(5, 5, 14, 12, 1.5), rect(7.5, 7.5, 9, 4.5, 0.5), p("M9 17v3.5h6V17")],
  // Segment displays (the TM1637, MAX7219 and HT16K33 modules): a board with a digit 8 drawn in its seven segments.
  "part-digits": [rect(2, 5, 20, 14, 1.5), p("M9 8.5h4M9 12h4M9 15.5h4M8.5 9v2.5M13.5 9v2.5M8.5 12.5V15M13.5 12.5V15")],
  // The 4-digit TM1637 module: two digits and the colon between them (the module's own look).
  "part-digits-4": [rect(2, 7, 20, 10, 1.5), p("M5.5 9.5h3M5.5 12h3M5.5 14.5h3M5 10v2M9 10v2M5 12.5v2M9 12.5v2"), circle(12, 10.7, 0.6), circle(12, 13.3, 0.6), p("M15.5 9.5h3M15 10v2M19 10v2M15.5 12h3M15 12.5v2M19 12.5v2M15.5 14.5h3")],
  // The alphanumeric backpack: one 14-segment letter, its cross in the middle.
  "part-alpha": [rect(2, 4, 20, 16, 1.5), p("M8 7h8M8 17h8M7.5 7.5v4M16.5 7.5v4M7.5 12.5v4M16.5 12.5v4M8 12h8M12 8v8")],
  // An e-paper display: a board with a thin white panel and its ribbon, a line of text on the panel.
  "part-epaper": [rect(2, 4, 20, 16, 1.5), rect(5, 6.5, 14, 11, 0.5), p("M7.5 10h9M7.5 13h6M7.5 15.5h8")],
  "part-oled": [rect(3, 6, 18, 14, 2), rect(6, 10, 12, 7, 0.5), p("M8 6V3.5M10.7 6V3.5M13.3 6V3.5M16 6V3.5")],
  // The colour screens (R198), each from above as its board lies.
  // ST7735R 1.8": a landscape board, its glass to one side and the header's pins down the other.
  "part-tft-st7735": [rect(2, 5, 20, 14, 1.5), rect(4.5, 7.5, 12, 9, 0.5), p("M19.5 8h.01M19.5 10.7h.01M19.5 13.3h.01M19.5 16h.01")],
  // ST7789 1.54": a square glass on a square board, the header along the top.
  "part-tft-st7789": [rect(3, 3, 18, 18, 2), rect(6, 7.5, 12, 11, 0.5), p("M7 5h.01M10 5h.01M13 5h.01M16 5h.01")],
  // GC9A01: the round glass on its round board.
  "part-tft-round": [circle(12, 12, 9.5), circle(12, 12, 6.5), p("M12 2.5v-1")],
  // ILI9341 2.8": a tall glass with a finger's touch on it.
  "part-tft-touch": [rect(4, 2, 16, 20, 1.5), rect(6.5, 4.5, 11, 13, 0.5), circle(14, 13, 1.5), p("M10 20h4")],
  // SSD1351 1.5": a square OLED glass in a dark frame, its header down one side.
  "part-oled-colour": [rect(3, 3, 18, 18, 2), rect(5.5, 5.5, 11, 11, 1), p("M19 7h.01M19 10h.01M19 13h.01M19 16h.01M7 19h7")],
  // The 0.96" colour OLED: a small wide panel with a ribbon of header pins along its foot.
  "part-oled-wide": [rect(2, 4, 20, 13, 1.5), rect(4.5, 6.5, 15, 8, 0.5), p("M6 20h.01M9 20h.01M12 20h.01M15 20h.01M18 20h.01")],
  // The Sharp Memory LCD: a reflective screen, a glint across the glass and a board tab below.
  "part-memory-lcd": [rect(4, 2, 16, 15, 1), p("M7 14 14 5M11 14l4-4"), p("M9 21h6M12 17v4")],
  // Relay module: the relay's block on its board, screw terminals at one end.
  // NRF24L01: a small board with its zig-zag antenna trace at one end and the header dots at the other.
  "part-radio": [rect(4, 3, 16, 18, 2), p("M7 11V6h2.5v3H12V6h2.5v3H17V6"), p("M9 15h.01M12 15h.01M15 15h.01M9 18h.01M12 18h.01M15 18h.01")],
  // Limit switch: the case on three terminals, the hinge lever over it and its roller.
  "part-limit-switch": [rect(3, 10, 16, 8, 1), p("M6 18v3M11 18v3M16 18v3"), p("M5 8 17.5 5"), circle(19, 4.5, 1.8)],
  "part-relay": [rect(2, 5, 20, 14, 2), rect(5, 8, 8, 8, 0.5), p("M17.5 9.5h.01M17.5 14.5h.01")],
  // MPU-6050: the three axes it measures.
  "part-imu": [p("M12 13V3"), p("m9 6 3-3 3 3"), p("m12 13 8.5 5"), p("m12 13-8.5 5"), p("M16.5 18.5 20.5 18l-1.5-3.8"), p("M7.5 18.5 3.5 18 5 14.2")],
  // BNO085: a tilted cube (the orientation it reports) with a turn arrow over it.
  "part-imu-fusion": [p("M12 9 5 12.5v6L12 22l7-3.5v-6z"), p("M5 12.5 12 16l7-3.5M12 16v6"), p("M7 7a6 6 0 0 1 10 0"), p("m17 3 .5 4-4 .5")],
  // PCA9685 servo driver: the chip above its rows of three-pin output ports.
  "part-servo-driver": [rect(2, 4, 20, 16, 2), rect(8.5, 7, 7, 4, 0.5), p("M6 14h.01M10 14h.01M14 14h.01M18 14h.01"), p("M6 17h.01M10 17h.01M14 17h.01M18 17h.01")],
  // WS2812B strip: a length of strip with its square LEDs.
  "part-led-strip": [rect(1.5, 7.5, 21, 9, 1.5), rect(4.5, 10, 3, 4, 0.5), rect(10.5, 10, 3, 4, 0.5), rect(16.5, 10, 3, 4, 0.5)],
  // NeoPixel ring: sixteen LEDs round a circle, shown by the eight on its axes.
  "part-led-ring": [circle(12, 12, 9.5), circle(12, 12, 5.5), p("M12 2.5v1M12 20.5v1M2.5 12h1M20.5 12h1M5.3 5.3l.7.7M18 18l.7.7M18 6l.7-.7M5.3 18.7l.7-.7")],
  // An LED: its dome on its rim, the longer leg and the shorter.
  "part-led": [p("M8 14V8a4 4 0 0 1 8 0v6"), p("M6 14h12"), p("M10 14v7.5M14 14v5")],
  // A buzzer: the round can from above, the sound hole in its middle.
  "part-buzzer": [circle(12, 12, 8.5), circle(12, 12, 2), p("M12 5.5v1.5")],
  // VL53L0X: a small board sending its beam out and back.
  "part-tof": [rect(2, 8, 8, 8, 1.5), p("M10 10h10"), p("m17 7 3 3-3 3"), p("M10 14h7")],
  // HC-SR501 PIR: the faceted dome on its board.
  "part-pir": [rect(2, 15, 20, 5, 1.5), p("M5 15a7 7 0 0 1 14 0"), p("M12 8v7M8.5 10l1.5 5M15.5 10 14 15")],
  // DHT22: the slotted case on its four legs.
  "part-dht": [rect(5, 2, 14, 14, 1.5), p("M8.5 6h7M8.5 9h7M8.5 12h7"), p("M7.5 16v5M10.5 16v5M13.5 16v5M16.5 16v5")],
  // NEO-6M GPS: a satellite's signal coming down onto the antenna patch.
  "part-gps": [rect(4, 12, 16, 9, 1.5), rect(8.5, 14.5, 7, 4, 0.5), p("M12 9V8"), p("M8.5 6.5a5 5 0 0 1 7 0"), p("M6 4a8.5 8.5 0 0 1 12 0")],
  // Joystick: the stick on its base, with the four ways it moves.
  "part-joystick": [circle(12, 12, 4), p("M12 12h.01"), p("M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3")],
  // Potentiometer: the knob with its pointer, three legs below.
  "part-pot": [circle(12, 9.5, 6.5), p("M12 9.5 15.5 6"), p("M8 16v5M12 16v5M16 16v5")],
  // Rotary encoder: the knob that turns without end, either way.
  "part-encoder": [circle(12, 12, 4), p("M4.5 9a8 8 0 0 1 15 0"), p("m19.5 5 0 4-4 0"), p("M19.5 15a8 8 0 0 1-15 0"), p("m4.5 19 0-4 4 0")],
  // DRV8833: a small driver board, its chip between the two motor terminals.
  "part-small-driver": [rect(3, 5, 18, 14, 2), rect(9, 9.5, 6, 5, 0.5), p("M6 9.5v5M18 9.5v5")],
  // N20 gear motor with encoder: the gearbox and shaft at one end, the encoder disc at the other.
  "part-n20": [rect(7, 8, 10, 8, 1), p("M7 10H4v4h3"), p("M4 12H1.5"), p("M17 9.5h2.5v5H17"), p("M21.5 8v8")],
  // BME280: a thermometer, with a drop for the humidity it also reads.
  "part-climate": [p("M10 13.5V5a2 2 0 0 0-4 0v8.5a4 4 0 1 0 4 0Z"), p("M8 16h.01"), p("M17.5 6.5c1.6 2 2.5 3.3 2.5 4.6a2.5 2.5 0 0 1-5 0c0-1.3.9-2.6 2.5-4.6Z")],
  // BH1750 light sensor: the small board with its window, light falling on it.
  "part-lux": [rect(4, 14, 16, 7, 1.5), rect(9, 16, 6, 3, 0.5), p("M12 3v3.5M5.5 5.5 8 8M18.5 5.5 16 8")],
  // DS3231 real-time clock: a clock face with its two hands.
  "part-clock": [circle(12, 12, 9), p("M12 7v5l3.5 2")],
  // A4988 stepper driver: the step pulses it turns into motion.
  "part-stepper-driver": [p("M3 16h4V8h4v8h4V8h4v8h2")],
  // MG90S: the servo from the side, its mounting ears, the output shaft and a one-armed horn.
  "part-servo-metal": [rect(6, 10, 12, 11, 1.5), p("M3 13h3M18 13h3"), circle(10, 6, 2), p("M12 6h7")],
  // DRV8825: the step pulses getting finer (it goes down to 1/32 step).
  "part-stepper-driver-fine": [p("M2 16h3V8h4v8h3v-5h2.5v5H17v-3h1.5v3H22")],
  // IR obstacle sensor: the board, its two beams and the obstacle they meet.
  "part-ir-obstacle": [rect(2, 7, 8, 10, 1.5), p("M10 10h4.5M10 14h4.5"), p("M17 9.5a4 4 0 0 1 0 5"), p("M21 4v16")],
  // Photoresistor: the round cell with its zig-zag track, light falling on it.
  "part-ldr": [circle(12, 14.5, 6.5), p("M8 14.5h1.5l1-2.5 2 5 1-2.5H16"), p("M5.5 4.5 7.5 7M12 2.5v3M18.5 4.5 16.5 7")],
  // Capacitive soil moisture sensor: the pointed blade pushed into the soil line.
  "part-soil": [p("M9 2.5h6V16l-3 5.5L9 16Z"), p("M3 12h3M18 12h3"), p("M12 5.5v3")],
  // LD19 LiDAR: the puck from above, its turret and one beam (the glyph spins when the part is ready).
  "part-lidar": [circle(12, 12, 9), circle(12, 12, 3), p("M12 3v6")],
  // L298N: the board under its tall heatsink.
  "part-hbridge": [rect(3, 11, 18, 9, 2), rect(8, 3, 8, 8, 1), p("M12 3v8"), p("M7 16h.01M17 16h.01")],

  // Cameras: each a lens on its own shape of board, most with the flat cable they plug in by.
  // Raspberry Pi Camera Module 3: the square board with its two top mounting holes.
  "cam-pi": [rect(5, 3, 14, 14, 1.5), circle(12, 10.5, 3), p("M8.5 6h.01M15.5 6h.01"), p("M9 17v4h6v-4")],
  // RDK X5 camera: a wide board, a big lens.
  "cam-rdk-x5": [rect(2, 5, 20, 12, 1.5), circle(12, 11, 3.5), p("M12 11h.01"), p("M9 17v4h6v-4")],
  // RDK X3 camera, 4 MP: a small board and a plain lens.
  "cam-rdk-x3-400": [rect(4, 4, 16, 12, 1.5), circle(12, 10, 3), p("M9.5 16v5h5v-5")],
  // RDK X3 camera, 8 MP: the same board, a lens with an iris.
  "cam-rdk-x3-800": [rect(4, 4, 16, 12, 1.5), circle(12, 10, 4), circle(12, 10, 1.2), p("M9.5 16v5h5v-5")],
  // RDK stereo camera: two lenses on one bar.
  "cam-stereo": [rect(2, 5, 20, 11, 2), circle(7.5, 10.5, 2.5), circle(16.5, 10.5, 2.5), p("M10 16v5h4v-5")],
  // RDK S100 MIPI camera: a camera body with its lens barrel, seen from the side.
  "cam-s100-mipi": [rect(2, 6, 13, 12, 2), p("M15 9h4l3-2v10l-3-2h-4"), p("M6 10h.01")],
  // RDK S100 GMSL camera: a sealed cube on its coax lead.
  "cam-gmsl": [rect(5, 2, 14, 13, 2), circle(12, 8.5, 3), p("M12 15v2a4 4 0 0 0 4 4h5")],
  // Arducam Mini 2MP Plus: a small square camera board, the lens in its holder, the 8-pin header along the foot.
  "cam-arducam": [rect(4, 2, 16, 20, 1.5), rect(7, 4.5, 10, 10, 1), circle(12, 9.5, 2.5), p("M7 19h.01M9 19h.01M11 19h.01M13 19h.01M15 19h.01M17 19h.01")],
  // Yahboom IMX219: a camera board on its bracket.
  "cam-imx219": [rect(4, 3, 16, 12, 1.5), circle(12, 9, 3), p("M8 15l-2.5 6M16 15l2.5 6")],
  // RealSense D457: the long bar with its row of apertures.
  "cam-realsense": [rect(1.5, 7.5, 21, 9, 4.5), p("M6 12h.01M10 12h.01M14 12h.01M18 12h.01")],

  // Power: what you would pick up off the bench.
  // 4×AA holder: four cells side by side.
  "power-aa-4": [rect(2, 5, 20, 14, 2), p("M7 5v14M12 5v14M17 5v14")],
  // 6×AA holder: two rows of three.
  "power-aa-6": [rect(2, 5, 20, 14, 2), p("M8.7 5v14M15.3 5v14"), p("M2 12h20")],
  // 2S LiPo: the flat pack, its label band and two leads.
  "power-lipo": [rect(2, 7, 16, 10, 1.5), p("M6.5 7v10"), p("M18 10h4M18 14h4")],
  // 1S LiPo: the flat cell with one band and a lead.
  "power-lipo-1s": [rect(2, 7, 16, 10, 1.5), p("M6.5 7v10"), p("M18 12h4")],
  // TP4056 charger: the board, its lightning bolt and a USB plug.
  "power-charger": [rect(2, 5, 20, 14, 2), p("m11 8-2.5 4H12l-2.5 4"), rect(15, 9, 5, 6, 0.5)],
  // MT3608 boost converter: the board with its inductor and an arrow up.
  "power-boost": [rect(2, 6, 20, 12, 2), rect(4.5, 9.5, 5, 5, 0.5), p("M16 15V9"), p("m13.5 11.5 2.5-2.5 2.5 2.5")],
  // 3S LiPo: the same pack with a band for each extra cell.
  "power-lipo-3s": [rect(2, 7, 16, 10, 1.5), p("M7 7v10M12.5 7v10"), p("M18 10h4M18 14h4")],
  // 9 V battery: the block standing up, its two snap terminals on top, one round and one wide.
  "power-9v": [rect(5, 8, 14, 14, 2), circle(9, 5, 1.5), rect(13, 3.5, 4, 3, 0.5), p("M5 13h14")],
  // Pololu S9V11F5: the small board, its chip and an arrow each way (it steps up and down).
  "power-buckboost": [rect(2, 6, 20, 12, 2), rect(4.5, 9.5, 4.5, 5, 0.5), p("M14 9.5v5"), p("m12 12 2-2.5 2 2.5"), p("M18.5 14.5v-5"), p("m16.5 12 2 2.5 2-2.5")],
  // Pololu S9V11F3S5: the same board with its power-good lamp.
  "power-buckboost-pg": [rect(2, 6, 20, 12, 2), rect(4.5, 9.5, 4.5, 5, 0.5), p("M13 9.5v5"), p("m11 12 2-2.5 2 2.5"), circle(18, 12, 1.5)],
  // HUSB238 PD breakout: a USB-C socket over a bolt.
  "power-usb-pd": [rect(2, 4, 20, 6, 3), p("M8 7h8"), p("m12.5 12-2.5 4h4l-2.5 4")],
  // MAX17048 fuel gauge: a cell with its level bars.
  "part-fuel-gauge": [rect(2, 7, 18, 10, 1.5), p("M22 10.5v3"), p("M6 10v4M10 10v4M14 10v4")],
  // LM2596 buck converter: the board with its inductor and trimmer.
  "power-buck": [rect(2, 6, 20, 12, 2), circle(8.5, 12, 3), rect(15, 9.5, 3.5, 5, 0.5)],
  // RDK X5 power adapter: the wall plug and its lead with a USB-C end.
  "power-usb-adapter": [rect(3, 4, 10, 11, 2), p("M6 4V1.5M10 4V1.5"), p("M8 15v2a3 3 0 0 0 3 3h5"), rect(16, 18, 5.5, 4, 1)],
  // 12 V supply: the brick and its barrel plug.
  "power-brick": [rect(2, 7, 13, 10, 2), p("M5 10.5h.01"), p("M15 12h3"), rect(18, 10, 4, 4, 1)],
  // 12 V 5 A supply: the brick with the two contacts of its barrel plug, wired as + and −.
  "power-brick-leads": [rect(2, 7, 13, 10, 2), p("M5 10.5h.01"), p("M15 10h6"), p("M15 14h6"), p("M21 9v2"), p("M21 13v2")],
  // RDK X5 PoE module: a small board, its header and transformer.
  "power-poe": [rect(3, 5, 18, 14, 1.5), p("M7 8.5h.01M10.3 8.5h.01M13.7 8.5h.01M17 8.5h.01"), rect(7.5, 12, 9, 4, 0.5)],

  // Adapters.
  // Bus servo adapter: USB at one end, two servo sockets at the other.
  "adapter-bus-servo": [rect(4, 6, 16, 14, 1.5), p("M10 6V2.5h4V6"), rect(7, 12.5, 3.5, 4, 0.5), rect(13.5, 12.5, 3.5, 4, 0.5)],
  // RDK S100 camera board: the row of round GMSL sockets over its board-to-board connector.
  "adapter-s100-camera": [rect(2, 5, 20, 14, 2), circle(7, 10.5, 1.8), circle(12, 10.5, 1.8), circle(17, 10.5, 1.8), p("M7 15.5h10")],

  // The maker's own parts (every one, R151): a module's outline with its
  // header dots, open at the top right where a pencil writes on it.
  "part-own": [p("M13 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"), p("M7 16h.01M10.5 16h.01M14 16h.01"), p("M18.5 2.5a1.4 1.4 0 0 1 2 2L13 12l-3 1 1-3Z")],
};
