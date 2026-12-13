import { boardPages } from "../rdkBoardPages";
import { printedTrace, type PartShape } from "../shapes";
import { X5_DXF, X5_LEGENDS, X5_PASSIVES } from "./rdkPassives";
import { UNO_CAD, DEVKITC_DXF, S3_DXF } from "../bodyData";

// Board shapes for the 3D bench (R169), read 2026-11-19. Conventions used below:
// - Frames are bodyData.ts's wherever it has the board (USB on the left edge); the Pi 5 and RDK X5 are not in bodyData.ts and use their makers' own frame (USB and Ethernet on the right edge).
// - box / chip / screen: x, y is the lower-left corner of the w x d footprint as seen from above (a chip's rot turns it about its centre; rot 0 is read as pin 1 at the lower left).
// - cylinder and led: x, y is the centre; header: x, y is the centre of its first pin, `pins` is the count along `along`, a second row lies +pitch in the other direction.
// - z is up from the PCB's bottom face; a part on the top side starts at z = the PCB's thickness. Connector boxes start at the board top, as their hidden legs go through it.
// - `estimate: true` on a feature means at least one number on it is not in a document; its comment says which.
const ATMEGA328P =
  "https://ww1.microchip.com/downloads/aemDocuments/documents/MCU08/ProductDocuments/DataSheets/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf";
const NANO_DATASHEET = "https://docs.arduino.cc/resources/datasheets/A000005-datasheet.pdf";
const NANO_CAD = "https://docs.arduino.cc/static/e3c4fe1f9bee7ec63df398422b3257f4/A000005-cad-files.zip";
const PICO2 = "https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf";
const PICO2_STEP =
  "https://pip-assets.raspberrypi.com/categories/1264-raspberry-pi-pico-2-with-headers/documents/RP-009062-CA-2-Pico%202%20H%20-%203D%20STEP.zip";
const WROOM = "https://documentation.espressif.com/esp32-wroom-32_datasheet_en.pdf";
const WROOM1 = "https://documentation.espressif.com/esp32-s3-wroom-1_wroom-1u_datasheet_en.pdf";
const PI5_DRAWING =
  "https://pip-assets.raspberrypi.com/categories/892-raspberry-pi-5/documents/RP-008347-DS-1-raspberry-pi-5-mechanical-drawing.pdf";
const PI5_STEP =
  "https://pip-assets.raspberrypi.com/categories/892-raspberry-pi-5/documents/RP-010083-CA-1-rpi-5%203D%20STEP%20-%20No%20Graphics%20small%20file.zip";
// The four boards of R176. Their documents are in each part's `sources`.
const MEGA_CAD = "https://docs.arduino.cc/static/00ab83283ad8f7aae17832d0fe1b1d51/A000067-cad-files.zip";
const PI4_DRAWING = "https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-mechanical-drawing.pdf";
// The same drawing as a DXF, with every part's outline, the pin centres and the silkscreen (R177).
const PI4_DXF = "https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-mechanical-drawing.dxf";
const PICOW = "https://datasheets.raspberrypi.com/picow/pico-w-datasheet.pdf";
const PICOW_STEP = "https://datasheets.raspberrypi.com/picow/PicoW-step.zip";
const C3_DXF = "https://dl.espressif.com/dl/schematics/DIMENSION_ESP32-C3-DEVKITM-1_V1_20200915AA.dxf";
const C3_MINI1 = "https://www.espressif.com/sites/default/files/documentation/esp32-c3-mini-1_datasheet_en.pdf";
const RDK_STEP = "https://archive.d-robotics.cc/downloads/hardware/rdk_x5/RDK_X5_LPDDR4_4266MHz_V1P0_pcb.stp";
const X5_PHOTO = boardPages["rdk-x5"];

// Where each pin is (R182). The 40-pin header of the Raspberry Pi boards as
// headers.ts numbers it: pin 1 and the odd pins along one row, the even pins
// along the other, pin 2 beside pin 1 ("GPIO and the 40-pin header",
// Raspberry Pi's documentation).
const GPIO_DOCS = "https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#gpio";
const GPIO_40 = [...Array.from({ length: 20 }, (_, i) => `pin${2 * i + 1}`), ...Array.from({ length: 20 }, (_, i) => `pin${2 * i + 2}`)];
// The Pico boards' 40 edge holes in `plated` order (the y 1.61 row from x 1.37,
// then the y 19.39 row from x 1.37): the datasheets' pinout numbers pin 1 (GP0)
// beside the USB socket, 1 .. 20 down one long edge and 21 .. 40 back up the
// other, so pin 40 (VBUS) faces pin 1 across the USB end. In this frame pin 1 is
// at the lower left (see the Pico W's frame note below).
const PICO_PINS = [...Array.from({ length: 20 }, (_, i) => `pin${i + 1}`), ...Array.from({ length: 20 }, (_, i) => `pin${40 - i}`)];

// WROOM's printed antenna in the exposed end of the module. Its centreline is
// approximated from the module dimensions figure; the outline sets its scale.
function wroomAntenna(source: string, x: number, y: number) {
  const path: [number, number][] = [[0.8, 1.5], [5.2, 1.5], [5.2, 3.5], [2.9, 3.5], [2.9, 5.9], [5.2, 5.9], [5.2, 8.1], [2.9, 8.1], [2.9, 10.4], [5.2, 10.4], [5.2, 14.9], [0.7, 14.9]];
  return printedTrace(source, 2.4, 0.46, path.map(([dx, dy]) => [x + dx, y + dy]));
}

export const BOARD_SHAPES: Record<string, PartShape> = {
  // Arduino Uno R3. Frame: the board file's own (origin at the outline's lower-left corner, USB-B and DC jack on the left edge, y up), the frame bodyData.ts uses.
  // Read 2026-11-19 from UNO-TH_Rev3e.brd (Eagle XML, mm): <element> x/y/rot with <package> outlines on tPlace/tDocu and pads, rotations turned CCW as Eagle does.
  // Only top-side elements are drawn; 0603 passives, resistor arrays, test points and fiducials are left out (too small to read at bench scale).
  // Tallest point is the USB-B / barrel jack, whose heights no Arduino document gives (estimate, as bodyData.ts).
  // Chip packages' heights come from the ATmega328P datasheet's package drawings (28P3 p. 644, 32M1-A p. 641-642).
  "arduino-uno-r3": {
    size: { w: 68.58, d: 53.34, h: 12.6, source: UNO_CAD, estimate: true },
    features: [
      // Outline and holes: <plain> Dimension layer wires and the four <hole>s of UNO-TH_Rev3e.brd, as in bodyData.ts (identical numbers). Thickness: no document gives it; 1.6 mm is the usual two-layer board (same estimate as bodyData.ts).
      { kind: "pcb", x: 0, y: 0, w: 68.58, d: 53.34, t: 1.6, finish: "pcb-teal", outline: [[0, 1], [0.293, 0.293], [1, 0], [65.04, 0], [65.747, 0.293], [66.04, 1], [66.04, 2.54], [68.58, 5.08], [68.58, 37.846], [66.04, 40.386], [66.04, 51.816], [64.516, 53.34], [1, 53.34], [0.293, 53.047], [0, 52.34]], holes: [[13.97, 2.54, 3.2], [15.24, 50.8, 3.2], [66.04, 7.62, 3.2], [66.04, 35.56, 3.2]], source: UNO_CAD, estimate: true },
      // X2 PN61729 (USB-B_TH), R270 at (3.81, 38.1): tPlace outline x -6.34..9.41, y 32.2..44.0 (overhangs 6.34 mm). Height: no document, 11 mm a typical USB-B socket (as bodyData.ts).
      { kind: "box", x: -6.34, y: 32.2, z: 1.6, w: 15.75, d: 11.8, h: 11, socket: "single", finish: "metal", label: "USB-B", source: UNO_CAD, estimate: true },
      // X1 POWERSUPPLY_DC-21MM, R90 at (5.334, 8.382): tPlace outline x -1.8..11.68, y 3.3..12.29. Height: no document, 11 mm typical barrel jack (as bodyData.ts).
      { kind: "box", x: -1.8, y: 3.3, z: 1.6, w: 13.48, d: 8.99, h: 11, socket: "barrel", finish: "black", label: "DC jack", source: UNO_CAD, estimate: true },
      // ZU4 DIL28-3 socket for the ATmega328P: the footprint is 28 pads (14 per row, 2.54 pitch, rows 7.62 apart, centred (46.355, 16.383)). The socket body size is not in the file: 36 x 9 x 3 is a typical 28-pin 0.3" DIP socket.
      { kind: "box", x: 28.355, y: 11.883, z: 1.6, w: 36, d: 9, h: 3, finish: "black", source: UNO_CAD, estimate: true },
      // ZU4 ATMEGA328P-PU, DIP-28 in that socket. Body from the ATmega328P datasheet, package 28P3 (p. 644, Microchip drawing C04-070B): D 1.365 in = 34.67 mm, E1 .285 in = 7.24 mm, molded thickness A2 .135 in = 3.43 mm (all nominal). Pin 1 is at the +x, +y end (pad 1 at local (-16.51,-3.81) under R180); rot 180 on the assumption that rot 0 puts pin 1 at the lower left. z = socket top (the socket height is an estimate).
      { kind: "chip", x: 29.02, y: 12.763, z: 4.6, w: 34.67, d: 7.24, h: 3.43, package: "dip", pins: 28, rot: 180, label: "ATmega328P", source: ATMEGA328P, estimate: true },
      // U3 ATMEGA16U2-MU, MLF32 (tPlace 5 x 5) at (19.939, 34.671), R90. Height from the ATmega328P datasheet package 32M1-A (5 x 5 x 1.0 body, p. 641), the same package name.
      { kind: "chip", x: 17.439, y: 32.171, z: 1.6, w: 5, d: 5, h: 1, package: "qfn", pins: 32, rot: 90, label: "ATmega16U2", source: ATMEGA328P },
      // Y1 QS 16MHz at (18.923, 26.162), R180: tPlace outline 6.86 x 4.57, pads 5.08 apart. Height: no document, 3.5 mm typical for a low-profile crystal can (estimate).
      { kind: "box", x: 15.49, y: 23.88, z: 1.6, w: 6.86, d: 4.57, h: 3.5, finish: "metal", source: UNO_CAD, estimate: true },
      // Y2 RESONATOR CSTCE16M0V53-R0 at (41.275, 24.892), tDocu 2.8 x 1.6. Height: no document in hand (estimate).
      { kind: "box", x: 39.88, y: 24.09, z: 1.6, w: 2.79, d: 1.6, h: 1, finish: "beige", source: UNO_CAD, estimate: true },
      // U1 SOT223 NCP1117ST50T3G at (7.747, 17.399), R90: tPlace body outline x 5.97..9.53, y 14.12..20.68 (3.56 x 6.56). Height: SOT-223 about 1.6-1.8 mm, not read from a drawing (estimate).
      { kind: "chip", x: 5.97, y: 14.12, z: 1.6, w: 3.56, d: 6.56, h: 1.7, package: "sot", pins: 4, label: "NCP1117", source: UNO_CAD, estimate: true },
      // U2 SOT23-DBV LP2985-33DBVR at (21.971, 15.24), R270: tPlace 2.84 x 1.62 (x 21.16..22.78, y 13.82..16.66). Height: SOT-23-5 ~1.1 mm typical (estimate).
      { kind: "chip", x: 21.16, y: 13.82, z: 1.6, w: 1.62, d: 2.84, h: 1.1, package: "sot", pins: 5, source: UNO_CAD, estimate: true },
      // U5 MSOP08 LMV358IDGKR at (19.05, 20.32), R90: tPlace outline 3.25 square (x 17.43..20.68, y 18.69..21.94); body 3.0 mm, 1.1 mm high typical (estimate).
      { kind: "chip", x: 17.555, y: 18.815, z: 1.6, w: 3, d: 3, h: 1.1, package: "soic", pins: 8, source: UNO_CAD, estimate: true },
      // T1 SOT-23 FDN340P at (8.128, 26.543), R270: tDocu 1.88 x 2.32 inside pads; SOT-23 body 2.9 x 1.3 x 1.1 typical (estimate), turned like the footprint (long side along y).
      { kind: "chip", x: 7.478, y: 25.093, z: 1.6, w: 1.3, d: 2.9, h: 1.1, package: "sot", pins: 3, source: UNO_CAD, estimate: true },
      // F1 L1812 MF-MSMF050-2 at (4.064, 26.543), R90: tDocu 4.79 x 3.3 (x 2.42..5.71, y 24.16..28.94). Height: no document (estimate, 1812 resettable fuse).
      { kind: "box", x: 2.42, y: 24.16, z: 1.6, w: 3.29, d: 4.78, h: 1.8, finish: "yellow", source: UNO_CAD, estimate: true },
      // D1 SMB M7 at (21.59, 2.794), R180: tDocu outline 5.58 x 3.81 (x 18.8..24.38, y 0.89..4.7). Height: SMB ~2.3 mm typical (estimate).
      { kind: "box", x: 18.8, y: 0.89, z: 1.6, w: 5.58, d: 3.81, h: 2.3, finish: "black", source: UNO_CAD, estimate: true },
      // PC1 PANASONIC_D 47u at (25.527, 9.144), R90: tPlace footprint 6.5 mm wide (a 6.3 mm SMD can plus margin). Height: not in the file; 7 mm is a plausible 6.3 mm can (estimate).
      { kind: "cylinder", x: 25.527, y: 9.144, z: 1.6, diameter: 6.3, h: 7, axis: "z", cap: "vent", finish: "grey", source: UNO_CAD, estimate: true },
      // PC2 PANASONIC_D 47u at (18.415, 9.144), R90: tPlace footprint 6.5 mm wide (a 6.3 mm SMD can plus margin). Height: not in the file; 7 mm is a plausible 6.3 mm can (estimate).
      { kind: "cylinder", x: 18.415, y: 9.144, z: 1.6, diameter: 6.3, h: 7, axis: "z", cap: "vent", finish: "grey", source: UNO_CAD, estimate: true },
      // D2 MINIMELF CD1206-S01575 at (59.436, 27.94), R270: tDocu 3.7 x 1.72, lying along y. Diameter is the outline width; cylinder lies on the board (estimate of the glass body).
      { kind: "cylinder", x: 59.436, y: 27.94, z: 2.46, diameter: 1.72, h: 3.7, axis: "y", finish: "orange", source: UNO_CAD, estimate: true },
      // D3 MINIMELF CD1206-S01575 at (13.081, 46.228), R90: as D2.
      { kind: "cylinder", x: 13.081, y: 46.228, z: 2.46, diameter: 1.72, h: 3.7, axis: "y", finish: "orange", source: UNO_CAD, estimate: true },
      // IOL 1X08 "8x1F-H8.5" at (54.61, 50.8): eight pads 45.72..63.5 at y 50.8, 2.54 pitch; female, 8.5 mm tall (the package name). First pin listed is the lowest x.
      // Pins (R182): UNO-TH_Rev3e.brd's nets on IOL's pads, lowest x first: IO7 .. IO0 (pads 8 .. 1), the silkscreen's "7" .. "0".
      { kind: "header", x: 45.72, y: 50.8, z: 1.6, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "female", source: UNO_CAD, pinIds: ["d7", "d6", "d5", "d4", "d3", "d2", "d1", "d0"] },
      // IOH 1X10 "10x1F-H8.5" at (30.226, 50.8): ten pads 18.8..41.66 at y 50.8.
      // Pins (R182): the .brd's nets, lowest x first: AD5/SCL, AD4/SDA (the copies of A5/A4, which the def doesn't list again), AREF, GND, SCK (D13), MISO (D12), MOSI (D11), SS (D10), IO9, IO8; the silkscreen's "13" .. "8".
      { kind: "header", x: 18.8, y: 50.8, z: 1.6, pins: 10, rows: 1, pitch: 2.54, along: "x", style: "female", source: UNO_CAD, pinIds: [null, null, "aref", "gnd3", "d13", "d12", "d11", "d10", "d9", "d8"] },
      // AD 1X06 "6x1F-H8.5" at (57.15, 2.54): six pads 50.8..63.5 at y 2.54.
      // Pins (R182): the .brd's nets AD0 .. AD5, lowest x first.
      { kind: "header", x: 50.8, y: 2.54, z: 1.6, pins: 6, rows: 1, pitch: 2.54, along: "x", style: "female", source: UNO_CAD, pinIds: ["a0", "a1", "a2", "a3", "a4", "a5"] },
      // POWER 1X08 "8x1F-H8.5" at (36.83, 2.54): eight pads 27.94..45.72 at y 2.54.
      // Pins (R182): the .brd's nets, pad 1 at the lowest x: no net (NC), +5V (IOREF), RESET, +3V3, +5V, GND, GND, VIN.
      { kind: "header", x: 27.94, y: 2.54, z: 1.6, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "female", source: UNO_CAD, pinIds: [null, "ioref", "reset", "3v3", "5v", "gnd1", "gnd2", "vin"] },
      // ICSP 2X03 male, R270 at (64.897, 27.94): pads x 63.63 and 66.17, y 25.4, 27.94, 30.48 (3 along y, 2 rows). Pin height: not in the file.
      { kind: "header", x: 63.63, y: 25.4, z: 1.6, pins: 3, rows: 2, pitch: 2.54, along: "y", style: "male-up", source: UNO_CAD, estimate: true },
      // ICSP1 2X03 male (the 16U2's), R180 at (18.288, 46.228): pads x 15.75, 18.29, 20.83, y 44.96 and 47.5 (3 along x, 2 rows).
      { kind: "header", x: 15.75, y: 44.96, z: 1.6, pins: 3, rows: 2, pitch: 2.54, along: "x", style: "male-up", source: UNO_CAD, estimate: true },
      // RESET TS42 TS42031-160R-TR-7260 at (6.35, 49.403): bodyData.ts takes a 6 mm body here; tPlace outline is 5.95 x 4.4 and pads 8.4 x 4.5 apart. Height: no document (estimate).
      { kind: "box", x: 3.35, y: 46.403, z: 1.6, w: 6, d: 6, h: 3.8, finish: "black", label: "RESET", source: UNO_CAD, estimate: true },
      // L CHIP-LED0805 at (27.94, 42.164), as bodyData.ts (same position and pin). 0805 body is 2.0 x 1.25 x ~0.8 mm (the package name; height an estimate).
      { kind: "led", x: 27.94, y: 42.164, z: 1.6, size: 2, colour: "yellow", pin: "d13", source: UNO_CAD, estimate: true },
      // ON CHIP-LED0805 at (58.42, 36.576), as bodyData.ts (same position and pin). 0805 body is 2.0 x 1.25 x ~0.8 mm (the package name; height an estimate).
      { kind: "led", x: 58.42, y: 36.576, z: 1.6, size: 2, colour: "green", pin: "power", source: UNO_CAD, estimate: true },
      // TX CHIP-LED0805 at (27.94, 36.576), as bodyData.ts (same position and pin). 0805 body is 2.0 x 1.25 x ~0.8 mm (the package name; height an estimate).
      { kind: "led", x: 27.94, y: 36.576, z: 1.6, size: 2, colour: "yellow", pin: "", source: UNO_CAD, estimate: true },
      // RX CHIP-LED0805 at (27.94, 34.29), as bodyData.ts (same position and pin). 0805 body is 2.0 x 1.25 x ~0.8 mm (the package name; height an estimate).
      { kind: "led", x: 27.94, y: 34.29, z: 1.6, size: 2, colour: "yellow", pin: "", source: UNO_CAD, estimate: true },
    ],
    extraSources: [],
  },

  // Arduino Nano (A000005). Frame: the board file's own (NanoV3.3.brd, mm, USB on the left edge, y up, outline 43.18 x 17.78), which is bodyData.ts's frame (its datasheet outline is 43.2 x 18, so the datasheet's frame sits at most 0.02 mm / 0.11 mm off the file's).
  // Read 2026-11-19 from NanoV3.3.brd (Eagle XML) in Arduino's A000005 CAD zip. Mirrored (MR) elements are on the BOTTOM side in Eagle and are not drawn: FT232RL (IC1), the LM1117 (IC2), the fuse, the SS1P3L diode, the tantalum caps, resistor networks and 0603 passives.
  // Top side drawn: ATmega328P (VQFN32, turned 225 deg), 16 MHz resonator, mini-B, reset switch, ICSP, both 15-pin headers, four LEDs.
  // Tallest point: the ICSP pins, 8.5 mm above the PCB (datasheet side view: 18.6 mm over all, 1.6 mm PCB, pins equal both sides; the equality is read off the drawing, so estimate).
  "arduino-nano": {
    size: { w: 43.2, d: 18, h: 10.1, source: NANO_DATASHEET, estimate: true },
    features: [
      // Outline and holes: datasheet section 6 "Mechanical Information" (43.2 x 18, 4 x ø1.8, 40.64 x 15.24 between centres, PCB 1.6), identical to bodyData.ts. NanoV3.3.brd gives 43.18 x 17.78 and holes ø1.651 at (1.27,1.27), (1.27,16.51), (41.91,1.27), (41.91,16.51): see the report.
      { kind: "pcb", x: 0, y: 0, w: 43.2, d: 18, t: 1.6, finish: "pcb-blue", holes: [[1.28, 1.38, 1.8], [1.28, 16.62, 1.8], [41.92, 1.38, 1.8], [41.92, 16.62, 1.8]], source: NANO_DATASHEET },
      // IC3 VQFN32 328P-MUR at (15.494, 8.839), R225: tPlace 5.0 mm square, turned 45 deg (the datasheet drawing shows it on the diagonal). Height from the ATmega328P datasheet package 32M1-A (5 x 5 x 1.0 body, p. 641). The brd names it ATmega328P-MU(R); bodyData/task text said TQFP-32, the files say VQFN.
      { kind: "chip", x: 12.994, y: 6.339, z: 1.6, w: 5, d: 5, h: 1, package: "qfn", pins: 32, rot: 225, label: "ATmega328P", source: ATMEGA328P },
      // Y1 RESONATOR 16MHz at (20.853, 13.206), R315: tDocu 2.8 x 1.6. Height: no document (estimate).
      { kind: "chip", x: 19.453, y: 12.406, z: 1.6, w: 2.8, d: 1.6, h: 0.9, package: "sot", pins: 3, rot: 315, label: "16 MHz", source: NANO_CAD, estimate: true },
      // J3 USB-MINI-B_2 at (7.061, 7.29), R90: tDocu outline x -1.83..8.59 (overhangs 1.83) over y 3.23..14.53; the shell is narrower than that outline (it includes mounting legs): 7.7 mm wide and 4.0 mm high are typical mini-B figures (estimate), centred on y 8.89 as the pads are.
      { kind: "box", x: -1.83, y: 5.04, z: 1.6, w: 10.41, d: 7.7, h: 4, socket: "single", finish: "metal", label: "mini-B", source: NANO_CAD, estimate: true },
      // SW1 SMD_157SW RESET at (24.511, 10.922), R270: tDocu 2.54 x 3.99 (x 23.24..25.78, y 6.93..10.92). bodyData.ts has (24.2, 8.5) scaled off the datasheet; the file gives pad centre (24.51, 8.92). Height: no document (estimate).
      { kind: "box", x: 23.24, y: 6.93, z: 1.6, w: 2.54, d: 3.99, h: 1.6, finish: "grey", label: "RESET", source: NANO_CAD, estimate: true },
      // J1 HEAD15-NOSS (XXXX_STRIPNANO), R180 at (39.37, 16.51): 15 pads 3.81..39.37 at y 16.51, 2.54 pitch. Male pins through the board (datasheet side view: 8.5 mm below). Pin 1 end is not given here; first listed pin is the lowest x.
      // Pins (R182): NanoV3.3.brd's nets on J1, lowest x first (pad 15 .. pad 1): D12/MISO, D11/MOSI, D10 .. D2, COM (GND), RESET, D0/RX, D1/TX; the silkscreen's "D12" .. "TX1" agree.
      { kind: "header", x: 3.81, y: 16.51, z: 1.6, pins: 15, rows: 1, pitch: 2.54, along: "x", style: "male-down", source: NANO_CAD, pinIds: ["d12", "d11", "d10", "d9", "d8", "d7", "d6", "d5", "d4", "d3", "d2", "gnd1", "reset1", "d0", "d1"] },
      // J2 HEAD15-NOSS, R180 at (39.37, 1.27): 15 pads 3.81..39.37 at y 1.27.
      // Pins (R182): the .brd's nets on J2, lowest x first: D13/SCK, 3V3, AREF, A0 .. A7, +5V, RESET, COM (GND), VIN; the silkscreen's "D13" .. "VIN" agree.
      { kind: "header", x: 3.81, y: 1.27, z: 1.6, pins: 15, rows: 1, pitch: 2.54, along: "x", style: "male-down", source: NANO_CAD, pinIds: ["d13", "3v3", "aref", "a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "5v", "reset2", "gnd2", "vin"] },
      // J4 2X03 ICSP male, R90 at (40.538, 8.89): pads x 39.27 and 41.81, y 6.35, 8.89, 11.43 (3 along y, 2 rows). The datasheet drawing shows it as a 3 x 2 header 5 x 7.62 apart; pins stand up.
      { kind: "header", x: 39.27, y: 6.35, z: 1.6, pins: 3, rows: 2, pitch: 2.54, along: "y", style: "male-up", source: NANO_CAD },
      // L CHIPLED_0805 (Yellow) at (28.956, 4.318), R90/R270: bodyData.ts says no document places the LEDs; the board file does. Body 0805 (2.0 x 1.25 mm per the package name; height an estimate). L follows D13 and PWR is lit while powered (as the Uno's); RX/TX are the USB chip's, not a pin.
      { kind: "led", x: 28.956, y: 4.318, z: 1.6, size: 2, colour: "yellow", pin: "d13", source: NANO_CAD, estimate: true },
      // PWR CHIPLED_0805 (Green) at (28.956, 7.366), R90/R270: bodyData.ts says no document places the LEDs; the board file does. Body 0805 (2.0 x 1.25 mm per the package name; height an estimate). L follows D13 and PWR is lit while powered (as the Uno's); RX/TX are the USB chip's, not a pin.
      { kind: "led", x: 28.956, y: 7.366, z: 1.6, size: 2, colour: "green", pin: "power", source: NANO_CAD, estimate: true },
      // RX CHIPLED_0805 (Red) at (28.956, 10.414), R90/R270: bodyData.ts says no document places the LEDs; the board file does. Body 0805 (2.0 x 1.25 mm per the package name; height an estimate). L follows D13 and PWR is lit while powered (as the Uno's); RX/TX are the USB chip's, not a pin.
      { kind: "led", x: 28.956, y: 10.414, z: 1.6, size: 2, colour: "red", pin: "", source: NANO_CAD, estimate: true },
      // TX CHIPLED_0805 (Green) at (28.956, 13.462), R90/R270: bodyData.ts says no document places the LEDs; the board file does. Body 0805 (2.0 x 1.25 mm per the package name; height an estimate). L follows D13 and PWR is lit while powered (as the Uno's); RX/TX are the USB chip's, not a pin.
      { kind: "led", x: 28.956, y: 13.462, z: 1.6, size: 2, colour: "green", pin: "", source: NANO_CAD, estimate: true },
    ],
    extraSources: [NANO_CAD],
  },

  // Raspberry Pi Pico 2. Frame: bodyData.ts's (USB on the left edge): x = 25.5 - Y, y = X + 10.5 of Raspberry Pi's own 3D model (STEP, board centred at the origin, USB at +Y), which puts the micro-USB at y = 10.5 and BOOTSEL at (12, 7) exactly as bodyData.ts has them.
  // Read 2026-11-19 from rpi_pico2h.step (the Pico 2 H; the bare Pico 2 has the same board, minus the 2x20 header), parsed for each component's own solids and assembly placement (OpenCASCADE/FreeCAD export). Heights are the model's, taken from the soldermask top (z = 3.58 in the file) as 1.0 here (datasheet PCB 1 mm).
  // The 2x20 header of the H variant, the SD-free passives and the 0402/0603 resistors and capacitors are left out. The pin header is not drawn: the plain Pico 2 ships bare, with castellated edge holes.
  "pi-pico-2": {
    size: { w: 51, d: 21, h: 3.73, source: PICO2_STEP },
    features: [
      // Outline and holes: datasheet section 3 Figure 3 as in bodyData.ts (51 x 21, PCB 1 mm, 4 x 2.1 mm holes; the far pair at 49 is scaled there). The STEP PCB solid is 21 x 51 (X -10.5..10.5, Y -25.5..25.5), agreeing.
      // Figure 3 gives 1 mm drills on a 2.54 mm pitch, rows 17.78 mm apart.
      // The annular land diameter is a visual estimate from that figure.
      { kind: "pcb", x: 0, y: 0, w: 51, d: 21, t: 1, estimate: true,
        plated: [1.61, 19.39].flatMap(y => Array.from({ length: 20 }, (_, i): [number, number, number, number] => [1.37 + i * 2.54, y, 1, 1.65])), platedIds: PICO_PINS, finish: "pcb-green", holes: [[2, 4.8, 2.1], [2, 16.2, 2.1], [49, 4.8, 2.1], [49, 16.2, 2.1]], source: PICO2 },
      // rpi_rp2350a/Package: 7 x 7 QFN-60 body, z 3.63..4.47 in the file (0.84 thick).
      { kind: "chip", x: 22.5, y: 7, z: 1.05, w: 7, d: 7, h: 0.84, package: "qfn", pins: 60, label: "RP2350", source: PICO2_STEP },
      // winbond_w25q32rvxhjq/Package: 2 x 3 mm flash (WSON-8), 0.33 thick. Leg count from the part name, not the model.
      { kind: "chip", x: 17.6, y: 5.3, z: 1.06, w: 3, d: 2, h: 0.33, package: "qfn", pins: 8, label: "QSPI flash", source: PICO2_STEP, estimate: true },
      // generic_xtalcc320x250x80-4: 3.2 x 2.5 crystal, body 0.6 plus lid to 0.8.
      { kind: "box", x: 31.75, y: 6, z: 1.05, w: 2.5, d: 3.2, h: 0.8, finish: "metal", source: PICO2_STEP },
      // bourns_srn2512-2r2mh/Body: 2.5 x 2.0 buck inductor, 1.2 high.
      { kind: "box", x: 9.65, y: 15.5, z: 1.04, w: 2.5, d: 2, h: 1.2, finish: "black", source: PICO2_STEP },
      // richtek_rt6150b-33gqw/Package: 2.5 x 2.5 buck-boost regulator, 0.72 thick. Leg count (10) is the WQFN-10 of that part, not read from the model.
      { kind: "chip", x: 9.65, y: 12.15, z: 1.07, w: 2.5, d: 2.5, h: 0.72, package: "qfn", pins: 10, source: PICO2_STEP, estimate: true },
      // toneparts_tp-1221u-k9k5325/Plastic_Body: BOOTSEL switch 4.2 x 3.4, 1.9 high (plunger on the next feature).
      { kind: "box", x: 9.9, y: 5.3, z: 1.04, w: 4.2, d: 3.4, h: 1.9, finish: "black", label: "BOOTSEL", source: PICO2_STEP },
      // .../Plastic_Plunger: 2.24 x 0.76 plunger, z up to 3.54 (1.0 above the body top).
      { kind: "box", x: 11.62, y: 5.88, z: 2.54, w: 0.76, d: 2.24, h: 1, finish: "white", source: PICO2_STEP },
      // avago_qsme-c194: green LED, 1.6 x 0.8 body 0.3 plus 0.3 lens, centre at (4.8, 4.8). bodyData.ts has (4.8, 4.6) read off a small mark: the model puts it 0.2 mm higher (y).
      { kind: "led", x: 4.8, y: 4.8, z: 1.04, size: 1.6, colour: "green", pin: "gp25", source: PICO2_STEP },
      // edac_690-005-298-486/Chassis: micro-USB shell X -4.0..4.0, Y 20.72..26.8, z 2.82..6.31 (starts below the board top where the legs pass through the PCB). Overhang 1.3 and centre y 10.5 agree with bodyData.ts.
      { kind: "box", x: -1.3, y: 6.5, z: 0.24, w: 6.08, d: 8, h: 3.49, socket: "single", finish: "metal", label: "micro-USB", source: PICO2_STEP },
      // mtconn_wtb10-03-01-2/5PIN-185220: debug (SWD) connector, 5.0 x 5.2, 2.95 high, at the far end.
      { kind: "box", x: 44.99, y: 8, z: 1.04, w: 5.21, d: 5, h: 2.95, finish: "white", source: PICO2_STEP },
    ],
    extraSources: [PICO2_STEP],
  },

  // ESP32-DevKitC V4. Frame: bodyData.ts's: x = Y, y = 27.94 - X of Espressif's dimension DXF (esp32_devkitc_v4_dimensions.dxf; its PCB corners are at (500,400) and (527.94,448.26), USB on the bottom edge), so USB is on the left edge and pin 1 (3V3) at the high-x end.
  // Read 2026-11-19: layer SILKSCREENTOP_P outlines (module 505..523 x 428.8..454.3, USB 509.89..517.99 x 399.05..405.72, buttons, SOT-223 and QFN footprints) and the drawing's own dimensions (1.30 / 1.29 pin offsets, 2.54 pitch, 6.04 antenna overhang, 18.00 module).
  // Heights: module 3.10 mm (ESP32-WROOM-32 datasheet, section 9); everything else no document gives (estimate). PCB thickness is no document's (1.6 estimate, as bodyData.ts).
  "esp32-devkitc": {
    size: { w: 48.26, d: 27.94, h: 4.7, source: DEVKITC_DXF, estimate: true },
    features: [
      // PCB outline 48.26 x 27.94 and the 8-segment outline at (500,400)-(527.94,448.26) in the DXF; no mounting holes on this board. Thickness: estimate 1.6.
      { kind: "pcb", x: 0, y: 0, w: 48.26, d: 27.94, t: 1.6, finish: "pcb-black", source: DEVKITC_DXF, estimate: true },
      // ESP32-WROOM-32 shield can: DXF outline 505.0..523.0 x 428.8..454.3, split by the 18.0 mm line at Y = 448.3 (the PCB ends at 448.26): can 428.8..448.3 (19.5 long), 18.0 wide, 3.10 high (datasheet).
      { kind: "chip", x: 28.8, y: 4.94, z: 1.6, w: 19.5, d: 18, h: 3.1, package: "module", pins: 38, label: "ESP32-WROOM-32", source: WROOM },
      // The same module past the can: the PCB antenna, Y 448.3..454.3 (6.0 long, the dimension drawing labels 6.04 beyond the PCB), 0.8 thick (the datasheet side view shows 0.80 beside 3.10: read as the antenna board).
      { kind: "box", x: 48.3, y: 4.94, z: 1.6, w: 6, d: 18, h: 0.8, finish: "beige", source: WROOM },
      ...wroomAntenna(WROOM, 48.3, 4.94),
      // J? micro-USB footprint outline X 509.89..517.99, Y 399.05..405.72 (8.1 wide, overhang 0.95; same as bodyData.ts). Height: no document (2.8 typical micro-B, estimate).
      { kind: "box", x: -0.95, y: 9.95, z: 1.6, w: 6.67, d: 8.1, h: 2.8, socket: "single", finish: "metal", label: "micro-USB", source: DEVKITC_DXF, estimate: true },
      // EN button: footprint outline X 504.5..507.5, Y 401.86..405.86 (3.0 x 4.0), the bodyData.ts position. Height: no document (estimate).
      { kind: "box", x: 1.86, y: 20.44, z: 1.6, w: 4, d: 3, h: 1.8, finish: "grey", label: "EN", source: DEVKITC_DXF, estimate: true },
      // BOOT button: footprint outline X 520.5..523.5, same Y.
      { kind: "box", x: 1.86, y: 4.44, z: 1.6, w: 4, d: 3, h: 1.8, finish: "grey", label: "BOOT", source: DEVKITC_DXF, estimate: true },
      // AMS1117 SOT-223 footprint outline X 509.72..518.47, Y 415.83..422.53 (pads + tab); the body (6.5 x 3.5, 1.6 high) is the standard SOT-223 size, not read from the file, centred in the outline, long side along the drawing's Y, tab side at high X (estimate).
      { kind: "chip", x: 15.93, y: 12.095, z: 1.6, w: 6.5, d: 3.5, h: 1.6, package: "sot", pins: 4, source: DEVKITC_DXF, estimate: true },
      // USB-UART bridge (QFN-28) footprint outline X 511.42..516.58, Y 409.67..414.82 (5.15 square); body 5.0 mm square and 0.9 high are the usual QFN-28 (estimate).
      { kind: "chip", x: 9.745, y: 11.44, z: 1.6, w: 5, d: 5, h: 0.9, package: "qfn", pins: 28, source: DEVKITC_DXF, estimate: true },
      // Left header (the drawing's X = 1.30 column: 3V3 at the top ... 5V at the bottom): 19 pins, the lowest 1.29 mm from the bottom edge, 2.54 pitch (drawing dimensions 1.30, 1.29, 2.54). Pin 1 (3V3) is the high-x end. Male pins pointing down.
      // Pins (R182): J2 in the user guide's header table (pin 1 3V3 .. pin 19 5V), so from the 5V end at the lowest x.
      { kind: "header", x: 1.29, y: 26.64, z: 1.6, pins: 19, rows: 1, pitch: 2.54, along: "x", style: "male-down", source: DEVKITC_DXF, pinIds: ["5v", "gpio11", "gpio10", "gpio9", "gpio13", "gnd1", "gpio12", "gpio14", "gpio27", "gpio26", "gpio25", "gpio33", "gpio32", "gpio35", "gpio34", "gpio39", "gpio36", "en", "3v3"] },
      // Right header (X = 26.64: GND ... CLK): 19 pins, same Y. Pins (R182): J3 in the user guide's table (pin 1 GND .. pin 19 CLK), so from CLK at the lowest x.
      { kind: "header", x: 1.29, y: 1.3, z: 1.6, pins: 19, rows: 1, pitch: 2.54, along: "x", style: "male-down", source: DEVKITC_DXF, pinIds: ["gpio6", "gpio7", "gpio8", "gpio15", "gpio2", "gpio0", "gpio4", "gpio16", "gpio17", "gpio5", "gpio18", "gpio19", "gnd3", "gpio21", "gpio3", "gpio1", "gpio22", "gpio23", "gnd2"] },
    ],
    extraSources: [],
  },

  // ESP32-S3-DevKitC-1 v1.1. Frame: bodyData.ts's: x = Y, y = 25.4 - X of Espressif's DXF (DXF_ESP32-S3-DevKitC-1_V1.1_20220429.dxf; USB sockets on the bottom edge), so USB is on the left edge and pin 1 (3V3, the J1 header's top) at the high-x end.
  // Read 2026-11-19: layers BOARD_OUTLINE (25.4 x 62.87), PLACEMENT_OUTLINE_TOP clusters, PADLAYER_TOP (header pad rows at X = 1.27 and 24.13, Y 7.96..61.3 every 2.54), TOP (the module's 18.0 x 6.31 antenna rectangle past the PCB end at Y 62.84..69.15).
  // Module height 3.1 mm (ESP32-S3-WROOM-1 datasheet 10.1: 25.5 x 18 x 3.1, 0.8 at the antenna end); other heights no document gives (estimate). PCB thickness 1.6 estimate, as bodyData.ts.
  // Note: the module's antenna end overhangs the PCB by 6.3 mm in this file; bodyData.ts has no `beyond` entry for it.
  "esp32-s3-devkitc-1": {
    size: { w: 62.865, d: 25.4, h: 4.7, source: S3_DXF, estimate: true },
    features: [
      // PCB outline 62.865 x 25.4 (BOARD_OUTLINE, 16 segments). Thickness: estimate.
      { kind: "pcb", x: 0, y: 0, w: 62.865, d: 25.4, t: 1.6, finish: "pcb-black", source: S3_DXF, estimate: true },
      // ESP32-S3-WROOM-1 can: 18 wide (X 3.75..21.75), module 25.5 long ending at Y 69.14 (so starting at 43.64); the 18.0 line at Y = 62.84 splits can (43.64..62.84, 19.2) from antenna. 3.1 high (datasheet).
      { kind: "chip", x: 43.64, y: 3.65, z: 1.6, w: 19.2, d: 18, h: 3.1, package: "module", pins: 41, label: "ESP32-S3-WROOM-1", source: WROOM1 },
      // The PCB antenna end: Y 62.84..69.14 (6.3, overhanging the 62.865 PCB end), 0.8 thick (datasheet side view).
      { kind: "box", x: 62.84, y: 3.65, z: 1.6, w: 6.3, d: 18, h: 0.8, finish: "beige", source: WROOM1 },
      ...wroomAntenna(WROOM1, 62.84, 3.65),
      // J2 (UART) micro-USB footprint outline X 1.95..10.05, Y -0.87..5.8 (8.1 wide, overhang 0.87; bodyData.ts). Height: no document (estimate).
      { kind: "box", x: -0.87, y: 15.35, z: 1.6, w: 6.67, d: 8.1, h: 2.8, socket: "single", finish: "metal", label: "UART", source: S3_DXF, estimate: true },
      // J4 (USB) micro-USB footprint outline X 15.35..23.45, same Y.
      { kind: "box", x: -0.87, y: 1.95, z: 1.6, w: 6.67, d: 8.1, h: 2.8, socket: "single", finish: "metal", label: "USB", source: S3_DXF, estimate: true },
      // SW1 BOOT: outline X 6.03..9.03, Y 12.86..15.06 (3.0 x 2.2; bodyData.ts (13.96, 17.87)). Height: no document (estimate).
      { kind: "box", x: 12.86, y: 16.37, z: 1.6, w: 2.2, d: 3, h: 1.8, finish: "grey", label: "BOOT", source: S3_DXF, estimate: true },
      // SW2 RESET: outline X 16.41..19.41, same Y.
      { kind: "box", x: 12.86, y: 5.99, z: 1.6, w: 2.2, d: 3, h: 1.8, finish: "grey", label: "RST", source: S3_DXF, estimate: true },
      // U2 SOT-223 footprint outline X 9.14..17.89, Y 33.02..39.72 (pads + tab); body 6.5 x 3.5 x 1.6 standard SOT-223, centred in the outline, long side along the drawing's Y (estimate).
      { kind: "chip", x: 33.12, y: 10.135, z: 1.6, w: 6.5, d: 3.5, h: 1.6, package: "sot", pins: 4, source: S3_DXF, estimate: true },
      // U3 (CP2102N, QFN-28) around (13.59, 20.15): the TOP-layer 3.75 square at X 11.71..15.46, Y 18.27..22.02 is its pad; the 5 mm body and 0.9 height are the usual QFN-28 (estimate).
      { kind: "chip", x: 17.645, y: 9.315, z: 1.6, w: 5, d: 5, h: 0.9, package: "qfn", pins: 28, source: S3_DXF, estimate: true },
      // D6 RGB LED (RGB@IO38) outline X 6.09..8.9, Y 26.68..31.48, centre (7.5, 29.08) = bodyData.ts (29.08, 17.91). Body size not in the file (2.8 taken from the outline width; estimate).
      { kind: "led", x: 29.08, y: 17.91, z: 1.6, size: 2.8, colour: "rgb", pin: "", source: S3_DXF, estimate: true },
      // J1 (left, X = 1.27: 3V3 at the top ... G at the bottom): 22 pads at Y 7.96..61.3 every 2.54. Pin 1 is the high-x end. Male pins down.
      // Pins (R182): J1 in the user guide's Header Block (pin 1 3V3 .. pin 22 G), so from pin 22 at the lowest x.
      { kind: "header", x: 7.96, y: 24.13, z: 1.6, pins: 22, rows: 1, pitch: 2.54, along: "x", style: "male-down", source: S3_DXF, pinIds: ["gnd1", "5v", "gpio14", "gpio13", "gpio12", "gpio11", "gpio10", "gpio9", "gpio46", "gpio3", "gpio8", "gpio18", "gpio17", "gpio16", "gpio15", "gpio7", "gpio6", "gpio5", "gpio4", "rst", "3v3_2", "3v3_1"] },
      // J3 (right, X = 24.13: G, TX, RX ... G): 22 pads, same Y. Pins (R182): J3 in the Header Block (pin 1 G, TX, RX .. pin 22 G), from pin 22 at the lowest x.
      { kind: "header", x: 7.96, y: 1.27, z: 1.6, pins: 22, rows: 1, pitch: 2.54, along: "x", style: "male-down", source: S3_DXF, pinIds: ["gnd4", "gnd3", "gpio19", "gpio20", "gpio21", "gpio47", "gpio48", "gpio45", "gpio0", "gpio35", "gpio36", "gpio37", "gpio38", "gpio39", "gpio40", "gpio41", "gpio42", "gpio2", "gpio1", "gpio44", "gpio43", "gnd2"] },
    ],
    extraSources: [],
  },

  // Raspberry Pi 5. Frame: Raspberry Pi's own (mechanical drawing RP-008347 and the STEP model share it): origin at the board's lower-left, x along the 85 mm side, y up the 56 mm side, USB and Ethernet on the RIGHT edge, the 2x20 GPIO header on the top (high-y) edge, micro-HDMI and USB-C power on the bottom edge. No bodyData.ts entry exists for this board.
  // Read 2026-11-19: the mechanical drawing's dimensions (85 x 56, holes 3.5 from the edges and 58 x 49 apart, ø2.7, ports at 11.2 / 25.8 / 39.2) and the STEP model rpi-5b_no_graphics.step, whose parts are unnamed (OBJ numbers): each solid's world bounding box was computed from its assembly placement. Connector identities below are from their size and position against the drawing, not from any label.
  // PCB 1.276 mm thick (circle centres in the STEP at z = 0 and 1.276). Heights are z above the PCB's bottom face as in the STEP. Left out: microSD socket (underside), PCB-level passives, the two 4.2 mm tall unlabelled blocks near the HDMI sockets (OBJ1747, OBJ3411).
  // The three chips below are drawn unlabelled: the STEP model names no part, so which is which is read only off size and place (R169).
  "raspberry-pi-5": {
    // Over all: the 85 × 56 board, the USB and Ethernet sockets' 3 mm past its right edge and the
    // USB-C and micro-HDMI sockets' 1.6 mm past its bottom one (the STEP's solids; R169).
    size: { w: 88.05, d: 57.63, h: 17.53, source: PI5_STEP },
    features: [
      // PCB: 85 x 56 with R3 corners (STEP circle centres at (3,3), (82,3), ...), mounting holes ø2.7 at (3.5, 3.5), (3.5, 52.5), (61.5, 3.5), (61.5, 52.5) (drawing: 3.5 / 58 / 49, ø2.7; STEP circles r 1.35).
      { kind: "pcb", x: 0, y: 0, w: 85, d: 56, t: 1.28, finish: "pcb-green", outline: [[0, 3], [0.879, 0.879], [3, 0], [82, 0], [84.121, 0.879], [85, 3], [85, 53], [84.121, 55.121], [82, 56], [3, 56], [0.879, 55.121], [0, 53]], holes: [[3.5, 3.5, 2.7], [3.5, 52.5, 2.7], [61.5, 3.5, 2.7], [61.5, 52.5, 2.7]], source: PI5_STEP },
      // GPIO header: STEP solid x 7.1..57.9, y 49.96..55.04 (50.8 x 5.08), plastic 1.34..3.88, pins to 9.88. Pin 1 at its lower-left (inner row, SD end) per the Raspberry Pi GPIO documentation; odd pins on the inner row (y 51.23), even on the outer (53.77). Drawing: 3.5 to the first ... 58 across.
      // Pins (R182): pin 1 at the low-x end of the inner row and the odd pins along it, the even pins on the outer row (the comment above), numbered as headers.ts numbers the def's pins.
      { kind: "header", x: 8.37, y: 51.23, z: 1.28, pins: 20, rows: 2, pitch: 2.54, along: "x", style: "male-up", source: PI5_STEP, pinIds: GPIO_40 },
      // Ethernet (RJ45): STEP OBJ4357 x 66.45..88.05, y 2.28..18.22, z up to 14.64 (overhangs the 85 mm edge by 3.05, the drawing's "3").
      { kind: "box", x: 66.45, y: 2.28, z: 1.28, w: 21.6, d: 15.94, h: 13.36, socket: "ethernet", finish: "metal", label: "Ethernet", source: PI5_STEP },
      // USB stack, lower (nearer the Ethernet): OBJ3725 x 70.47..88.0, y 21.75..36.25, z up to 17.53. Which stack is USB 3 is not read from the files.
      { kind: "box", x: 70.47, y: 21.75, z: 1.28, w: 17.53, d: 14.5, h: 16.25, socket: "stacked", finish: "metal", source: PI5_STEP },
      // USB stack, upper: OBJ3733 x 70.33..87.78, y 39.75..54.25, z up to 17.36.
      { kind: "box", x: 70.33, y: 39.75, z: 1.28, w: 17.45, d: 14.5, h: 16.08, socket: "stacked", finish: "metal", source: PI5_STEP },
      // USB-C power: OBJ5143 x 6.73..15.67 (centre 11.2 = the drawing's 11.2), y -1.2..6.12, z up to 4.6.
      { kind: "box", x: 6.73, y: -1.2, z: 1.28, w: 8.94, d: 7.32, h: 3.32, socket: "single", finish: "metal", label: "USB-C", source: PI5_STEP },
      // Micro-HDMI 0: OBJ5085 x 22.2..29.4 (centre 25.8, drawing 25.8), y -1.63..6.87, z up to 4.68.
      { kind: "box", x: 22.2, y: -1.63, z: 1.28, w: 7.2, d: 8.5, h: 3.4, socket: "single", finish: "metal", label: "HDMI 0", source: PI5_STEP },
      // Micro-HDMI 1: OBJ5053 x 35.6..42.8 (centre 39.2, drawing 39.2).
      { kind: "box", x: 35.6, y: -1.63, z: 1.28, w: 7.2, d: 8.5, h: 3.4, socket: "single", finish: "metal", label: "HDMI 1", source: PI5_STEP },
      // Camera/display FPC connector A: OBJ3639 x 47.1..50.1, y 0.15..16.85, z up to 5.29 (the tall pair beside the HDMIs in the drawing).
      { kind: "box", x: 47.1, y: 0.15, z: 1.28, w: 3, d: 16.7, h: 4.01, finish: "white", label: "CSI/DSI", source: PI5_STEP },
      // Camera/display FPC connector B: OBJ3531 x 53.3..56.3.
      { kind: "box", x: 53.3, y: 0.15, z: 1.28, w: 3, d: 16.7, h: 4.01, finish: "white", label: "CSI/DSI", source: PI5_STEP },
      // PCIe FPC connector: OBJ5009 x 1.1..4.11, y 23.15..36.84 on the left edge, z up to 5.29.
      { kind: "box", x: 1.1, y: 23.15, z: 1.28, w: 3.01, d: 13.69, h: 4.01, finish: "white", label: "PCIe", source: PI5_STEP },
      // Left-edge component (power button / UART connector area; the drawing shows it, no label): OBJ4925 x 0.4..2.95, y 16.15..20.65, z up to 4.64.
      { kind: "box", x: 0.4, y: 16.15, z: 1.28, w: 2.55, d: 4.5, h: 3.36, finish: "black", source: PI5_STEP },
      // Fan connector: OBJ1911 x 65.3..68.2, y 49..55, z up to 5.64 (top-right in the drawing).
      { kind: "box", x: 65.3, y: 49, z: 1.28, w: 2.9, d: 6, h: 4.36, finish: "white", label: "fan", source: PI5_STEP },
      // RTC battery connector (the connector below the fan one in the drawing): OBJ1285 x 65.35..69.65, y 40.35..47.65, z up to 3.24.
      { kind: "box", x: 65.35, y: 40.35, z: 1.28, w: 4.3, d: 7.3, h: 1.96, finish: "white", label: "RTC", source: PI5_STEP },
      // PoE header: OBJ3831 x 58.96..64.04, y 6.96..12.04 (5.08 square, the drawing's 2x2 header), plastic to 3.88, pins to 9.88. First pin at the lower-left, 2.54 pitch.
      { kind: "header", x: 60.23, y: 8.23, z: 1.28, pins: 2, rows: 2, pitch: 2.54, along: "x", style: "male-up", source: PI5_STEP },
      // BCM2712 (identified by size and position: the one 17 x 17 lidded package in the middle): OBJ1937/1933/1935 x 24.65..41.65, y 14.25..31.25, z 1.59..3.65.
      { kind: "chip", x: 24.65, y: 14.25, z: 1.59, w: 17, d: 17, h: 2.06, package: "module", pins: 0, source: PI5_STEP },
      // LPDDR4X RAM (identified by size: 14.5 x 10.0, z 1.62..2.34): OBJ11 x 25.9..40.4, y 34.2..44.2.
      { kind: "chip", x: 25.9, y: 34.2, z: 1.62, w: 14.5, d: 10, h: 0.72, package: "module", pins: 0, source: PI5_STEP },
      // RP1 (identified by size and its place beside the GPIO header, not by a label): OBJ3957 x 6.9..17.7, y 36.2..49.2, z 1.34..3.04.
      { kind: "chip", x: 6.9, y: 36.2, z: 1.34, w: 10.8, d: 13, h: 1.7, package: "module", pins: 0, source: PI5_STEP },
      // Shielded block (unlabelled): OBJ4365 x 52.5..64.5, y 29.1..41.1, z 1.55..2.54.
      { kind: "box", x: 52.5, y: 29.1, z: 1.55, w: 12, d: 12, h: 0.99, finish: "metal", source: PI5_STEP },
      // Square package turned 45 deg (the diamond in the drawing, centre (64, 23.5), bounding 8.5): OBJ3653 z 1.36..2.19; side 6.0 = 8.48 / sqrt 2.
      { kind: "chip", x: 61, y: 20.5, z: 1.36, w: 6, d: 6, h: 0.83, package: "module", pins: 0, rot: 45, source: PI5_STEP },
    ],
    extraSources: [PI5_DRAWING, PI5_STEP, GPIO_DOCS],
  },

  // Arduino Mega 2560 Rev3 (R176). Frame: the board file's own, as the Uno's (USB-B and DC jack on the left edge, y up); the file's outline corner sits at (-0.03, -0.01), which is left as it is.
  // Read 2026-11-22 from MEGA2560_Rev3e.brd (Eagle XML, mm) in Arduino's A000067 CAD zip: the Dimension-layer outline, the six <hole>s, and each <element>'s place with its package's tPlace/tDocu outline and pads.
  // Only top-side elements are drawn; 0603 passives, resistor arrays, the 2x2 jumper (JP5) and fiducials are left out. No Arduino document gives a part's height, so every height but the ATmega2560's and the sockets' is an estimate, the same ones as the Uno's.
  // Its size is the board's; the USB-B socket and the DC jack reach past the left edge by what its body (bodyData.ts, R177) documents.
  "arduino-mega-2560-r3": {
    size: { w: 101.6, d: 53.34, h: 12.6, source: MEGA_CAD, estimate: true },
    features: [
      // Outline: 101.6 x 53.34 with 1 mm corners, the notch at the right (2.54 mm chamfers) and the cut corner at the top right. Holes: six, drill 3.2. Thickness: no document (1.6 estimate, as the Uno's).
      { kind: "pcb", x: 0, y: 0, w: 101.6, d: 53.34, t: 1.6, finish: "pcb-teal", outline: [[0, 1], [0.293, 0.293], [1, 0], [98.03, 0], [98.74, 0.293], [99.03, 1], [99.03, 2.54], [101.57, 5.08], [101.57, 37.85], [99.03, 40.39], [99.03, 51.82], [97.51, 53.34], [1, 53.34], [0.293, 53.05], [0, 52.34]], holes: [[13.97, 2.54, 3.2], [15.24, 50.8, 3.2], [90.17, 50.8, 3.2], [96.52, 2.54, 3.2], [66.04, 7.62, 3.2], [66.04, 35.56, 3.2]], source: MEGA_CAD, estimate: true },
      // X2 PN61729 (USB-B), R270 at (3.81, 38.1): tPlace outline x -6.34..9.41, y 32.2..44.0. Height: no document, 11 mm a typical USB-B socket.
      { kind: "box", x: -6.34, y: 32.2, z: 1.6, w: 15.75, d: 11.8, h: 11, socket: "single", finish: "metal", label: "USB-B", source: MEGA_CAD, estimate: true },
      // X1 POWERSUPPLY_DC-21MM, R90 at (5.334, 8.382): tPlace outline x -1.8..11.68, y 3.3..12.29. Height: no document, 11 mm a typical barrel jack.
      { kind: "box", x: -1.8, y: 3.3, z: 1.6, w: 13.48, d: 8.99, h: 11, socket: "barrel", finish: "black", label: "DC jack", source: MEGA_CAD, estimate: true },
      // IC3 ATMEGA2560-15AU, TQFP100 at (50.8, 28.35): tPlace body outline x 43.8..57.8, y 21.35..35.35 (14 x 14). Its datasheet's package 100A is the "Thin (1.0mm)" TQFP.
      { kind: "chip", x: 43.8, y: 21.35, z: 1.6, w: 14, d: 14, h: 1, package: "qfp", pins: 100, label: "ATmega2560", source: MEGA_CAD },
      // IC4 ATMEGA16U2-MU, MLF32 at (19.939, 34.798), R90: outline x 17.44..22.44, y 32.3..37.3 (5 x 5). Height: 1.0 mm is the usual MLF32 (estimate).
      { kind: "chip", x: 17.44, y: 32.3, z: 1.6, w: 5, d: 5, h: 1, package: "qfn", pins: 32, rot: 90, label: "ATmega16U2", source: MEGA_CAD, estimate: true },
      // Y2 QS 16MHz at (18.415, 26.035), R180: tPlace outline x 14.99..21.84, y 23.75..28.32. Height: no document (estimate).
      { kind: "box", x: 14.99, y: 23.75, z: 1.6, w: 6.85, d: 4.57, h: 3.5, finish: "metal", source: MEGA_CAD, estimate: true },
      // Y1 RESONATOR CSTCE16M0V53-R0 at (38.354, 14.605), R270: outline x 37.55..39.15, y 13.01..16.21. Height: no document (estimate).
      { kind: "box", x: 37.55, y: 13.01, z: 1.6, w: 1.6, d: 3.2, h: 1, finish: "beige", source: MEGA_CAD, estimate: true },
      // IC1 LD1117S50CTR, SOT223 at (8.636, 17.78), R90: body outline x 6.86..10.41, y 14.5..21.06. Height: not read from a drawing (estimate).
      { kind: "chip", x: 6.86, y: 14.5, z: 1.6, w: 3.55, d: 6.56, h: 1.7, package: "sot", pins: 4, label: "LD1117", source: MEGA_CAD, estimate: true },
      // IC6 LP2985-33DBVR, SOT23-5 at (27.94, 25.17), R180: outline x 26.52..29.36, y 24.36..25.98. Height: estimate.
      { kind: "chip", x: 26.52, y: 24.36, z: 1.6, w: 2.84, d: 1.62, h: 1.1, package: "sot", pins: 5, source: MEGA_CAD, estimate: true },
      // IC7 LMV358IDGKR, MSOP08 at (18.415, 21.336), R90: outline 3.25 square; body 3.0 mm, 1.1 mm high typical (estimate).
      { kind: "chip", x: 16.915, y: 19.836, z: 1.6, w: 3, d: 3, h: 1.1, package: "soic", pins: 8, source: MEGA_CAD, estimate: true },
      // F1 L1812 MF-MSMF050-2 at (4.445, 26.67), R90: tDocu x 2.84..6.05, y 25.2..28.14. Height: no document (estimate).
      { kind: "box", x: 2.84, y: 25.2, z: 1.6, w: 3.21, d: 2.94, h: 1.8, finish: "yellow", source: MEGA_CAD, estimate: true },
      // D1 SMB M7 at (21.59, 2.794), R180: outline x 19.33..23.85, y 0.89..4.7. Height: SMB about 2.3 mm (estimate).
      { kind: "box", x: 19.33, y: 0.89, z: 1.6, w: 4.52, d: 3.81, h: 2.3, finish: "black", source: MEGA_CAD, estimate: true },
      // PC1 and PC2 PANASONIC_D 47uF at (18.415, 9.144) and (25.527, 9.144): footprint 6.5 mm wide (a 6.3 mm can). Height: not in the file (estimate).
      { kind: "cylinder", x: 18.415, y: 9.144, z: 1.6, diameter: 6.3, h: 7, axis: "z", cap: "vent", finish: "grey", source: MEGA_CAD, estimate: true },
      { kind: "cylinder", x: 25.527, y: 9.144, z: 1.6, diameter: 6.3, h: 7, axis: "z", cap: "vent", finish: "grey", source: MEGA_CAD, estimate: true },
      // Top edge, y 50.8: JP6 1X10 (SCL, SDA, AREF, GND, D13..D8) pads 18.8..41.66; PWML 1X08 (D7..D0) 45.72..63.5; COMMUNICATION 1X08 (D14..D21) 68.58..86.36. Female, 8.5 mm tall (the package name FH254-1xxDF08500V).
      // Pins (R182), from MEGA2560_Rev3e.brd's nets on each pad, lowest x first, read through the ATmega2560's port names as Arduino numbers them:
      // JP6 SCL, SDA (copies of D21/D20, not listed again), AREF, GND, PB7 (D13), PB6, PB5, PB4, PH6, PH5 (D8); PWML PH4 (D7), PH3, PE3, PG5, PE5, PE4, PE1, PE0 (D0);
      // COMMUNICATION TXD3 (D14), RXD3, TXD2, RXD2, TXD1, RXD1, SDA (D20), SCL (D21).
      { kind: "header", x: 18.8, y: 50.8, z: 1.6, pins: 10, rows: 1, pitch: 2.54, along: "x", style: "female", source: MEGA_CAD, pinIds: [null, null, "aref", "gnd3", "d13", "d12", "d11", "d10", "d9", "d8"] },
      { kind: "header", x: 45.72, y: 50.8, z: 1.6, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "female", source: MEGA_CAD, pinIds: ["d7", "d6", "d5", "d4", "d3", "d2", "d1", "d0"] },
      { kind: "header", x: 68.58, y: 50.8, z: 1.6, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "female", source: MEGA_CAD, pinIds: ["d14", "d15", "d16", "d17", "d18", "d19", "d20", "d21"] },
      // Bottom edge, y 2.54: POWER 1X08 pads 27.94..45.72; ADCL 1X08 (A0..A7) 50.8..68.58; ADCH 1X08 (A8..A15) 73.66..91.44.
      // Pins (R182), the .brd's nets: POWER pad 1 (lowest x) no net (NC), +5V (IOREF), RESET, +3V3, +5V, GND, GND, VIN; ADCL ADC0 .. ADC7; ADCH ADC8 .. ADC15.
      { kind: "header", x: 27.94, y: 2.54, z: 1.6, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "female", source: MEGA_CAD, pinIds: [null, "ioref", "reset", "3v3", "5v", "gnd1", "gnd2", "vin"] },
      { kind: "header", x: 50.8, y: 2.54, z: 1.6, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "female", source: MEGA_CAD, pinIds: ["a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7"] },
      { kind: "header", x: 73.66, y: 2.54, z: 1.6, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "female", source: MEGA_CAD, pinIds: ["a8", "a9", "a10", "a11", "a12", "a13", "a14", "a15"] },
      // XIO 2X18 "18x2F-H8.5" (5V, D22..D53, GND), R270 at (95.25, 29.21): pads x 93.98 and 96.52, y 7.62..50.8.
      // Pins (R182), the .brd's nets from y 7.62 up: the x 93.98 column GND, PB1 (D52), PB3 (D50), PL1 .. PL7 (D48 .. D42), PG1 (D40), PD7 (D38), PC1 .. PC7 (D36 .. D30),
      // PA6 .. PA0 (D28 .. D22), +5V; the x 96.52 column GND, PB0 (D53), PB2 (D51), PL0 .. PL6 (D49 .. D43), PG0 (D41), PG2 (D39), PC0 .. PC6 (D37 .. D31), PA7 .. PA1 (D29 .. D23), +5V.
      { kind: "header", x: 93.98, y: 7.62, z: 1.6, pins: 18, rows: 2, pitch: 2.54, along: "y", style: "female", source: MEGA_CAD, pinIds: [
        "gnd4", "d52", "d50", "d48", "d46", "d44", "d42", "d40", "d38", "d36", "d34", "d32", "d30", "d28", "d26", "d24", "d22", "5v-x1",
        "gnd5", "d53", "d51", "d49", "d47", "d45", "d43", "d41", "d39", "d37", "d35", "d33", "d31", "d29", "d27", "d25", "d23", "5v-x2",
      ] },
      // ICSP 2X03 male, R270 at (64.897, 27.94): pads x 63.63 and 66.17, y 25.4..30.48. Pin height: not in the file.
      { kind: "header", x: 63.63, y: 25.4, z: 1.6, pins: 3, rows: 2, pitch: 2.54, along: "y", style: "male-up", source: MEGA_CAD, estimate: true },
      // ICSP1 2X03 male (the 16U2's), R180 at (18.288, 46.228): pads x 15.75..20.83, y 44.96 and 47.5.
      { kind: "header", x: 15.75, y: 44.96, z: 1.6, pins: 3, rows: 2, pitch: 2.54, along: "x", style: "male-up", source: MEGA_CAD, estimate: true },
      // RESET TS42 at (6.223, 48.769): outline x 3.12..9.22, y 45.77..51.77. Height: no document (estimate).
      { kind: "box", x: 3.12, y: 45.77, z: 1.6, w: 6.1, d: 6, h: 3.8, finish: "black", label: "RESET", source: MEGA_CAD, estimate: true },
      // L, ON, TX and RX: CHIPLED_0805 at (27.94, 42.164), (76.2, 36.83), (27.94, 36.576) and (27.94, 34.29). L is on PB7, the Mega's D13 (the .brd's net). An 0805 is 2.0 x 1.25 mm; its height is an estimate.
      { kind: "led", x: 27.94, y: 42.164, z: 1.6, size: 2, colour: "yellow", pin: "d13", source: MEGA_CAD, estimate: true },
      { kind: "led", x: 76.2, y: 36.83, z: 1.6, size: 2, colour: "green", pin: "power", source: MEGA_CAD, estimate: true },
      { kind: "led", x: 27.94, y: 36.576, z: 1.6, size: 2, colour: "yellow", pin: "", source: MEGA_CAD, estimate: true },
      { kind: "led", x: 27.94, y: 34.29, z: 1.6, size: 2, colour: "yellow", pin: "", source: MEGA_CAD, estimate: true },
    ],
    extraSources: [],
  },

  // Raspberry Pi 4 Model B (R176; redrawn from the DXF in R177). Frame: the mechanical drawing's own (origin at the board's lower-left, x along the 85 mm side, USB and Ethernet on the RIGHT edge, the 2x20 GPIO header on the top edge, USB-C power, micro-HDMI and the A/V jack on the bottom edge), the Pi 5's frame.
  // Read 2026-11-23 from Raspberry Pi's DXF of the drawing (raspberry-pi-4-mechanical-drawing.dxf, mm): BOARD_OUTLINE (85 x 56, 3 mm corners), the four holes (r 1.35, so 2.7 across), each part's outline on PARTS_TOP, the header's pin centres on PINS_TOP and the silkscreen's own names (HDMI0, HDMI1, CAMERA, DISPLAY, A/V, USB2, USB3, ETHERNET, PoE, ACT, PWR).
  // The DXF is flat: a height is the PDF drawing's printed "Z=" figure (Ethernet 13.5, USB 16.0, USB-C 3.2, micro-HDMI 3.0, the two ribbon connectors 5.5, the A/V jack 6.0, the largest package 2.4), read as above the board's top; where it prints none the height is an estimate, and so is the board's thickness (no document in hand).
  // Underside parts (the microSD socket: its card reaches 2.27 mm past the left edge, which the board's body in bodyData.ts gives the case) are not drawn. The DXF names no chip, so none is labelled. J2 (RUN, GLOBAL_EN) is bare holes on the board and is left out.
  "raspberry-pi-4": {
    // The board; its sockets reach past three edges by what its body documents.
    size: { w: 85, d: 56, h: 17.4, source: PI4_DXF, estimate: true },
    features: [
      { kind: "pcb", x: 0, y: 0, w: 85, d: 56, t: 1.4, finish: "pcb-green", outline: [[0, 3], [0.879, 0.879], [3, 0], [82, 0], [84.121, 0.879], [85, 3], [85, 53], [84.121, 55.121], [82, 56], [3, 56], [0.879, 55.121], [0, 53]], holes: [[3.5, 3.5, 2.7], [3.5, 52.5, 2.7], [61.5, 3.5, 2.7], [61.5, 52.5, 2.7]], source: PI4_DXF, estimate: true },
      // J8, the GPIO header: 40 pin centres, x 8.37..56.63 in rows at y 51.23 and 53.77 (outline x 7.1..57.9, y 50..55).
      // Pins (R182): the same header as the Pi 5's, in the same place on the same frame: pin 1 at the low-x end of the inner row (y 51.23), odd pins along it, even pins on the outer row, per Raspberry Pi's GPIO documentation (GPIO_DOCS).
      { kind: "header", x: 8.37, y: 51.23, z: 1.4, pins: 20, rows: 2, pitch: 2.54, along: "x", style: "male-up", source: PI4_DXF, pinIds: GPIO_40 },
      // J10 "ETHERNET": outline x 66.65..88.0, y 37.995..53.505. "Z=13.5".
      { kind: "box", x: 66.65, y: 37.995, z: 1.4, w: 21.35, d: 15.51, h: 13.5, socket: "ethernet", finish: "metal", label: "Ethernet", source: PI4_DXF },
      // J12 "USB3": outline x 70.5..88.0, y 20.43..33.57. "Z=16.0".
      { kind: "box", x: 70.5, y: 20.43, z: 1.4, w: 17.5, d: 13.14, h: 16, socket: "usb3-stack", finish: "metal", source: PI4_DXF },
      // J11 "USB2": outline x 70.3..88.0, y 2.43..15.57. "Z=16.0".
      { kind: "box", x: 70.3, y: 2.43, z: 1.4, w: 17.7, d: 13.14, h: 16, socket: "usb2-stack", finish: "metal", source: PI4_DXF },
      // J1 "POWER IN" (USB-C): outline x 6.875..15.525, y -1.25..6.15. "Z=3.2".
      { kind: "box", x: 6.875, y: -1.25, z: 1.4, w: 8.65, d: 7.4, h: 3.2, socket: "single", finish: "metal", label: "USB-C", source: PI4_DXF },
      // J6 "HDMI0" and J13 "HDMI1" (micro-HDMI): bodies x 22.9..29.1 and 36.4..42.6, y -1.43..6.52 (the mouth's flange is 7.2 wide). "Z=3.0".
      { kind: "box", x: 22.9, y: -1.43, z: 1.4, w: 6.2, d: 7.95, h: 3, socket: "single", finish: "metal", label: "HDMI 0", source: PI4_DXF },
      { kind: "box", x: 36.4, y: -1.43, z: 1.4, w: 6.2, d: 7.95, h: 3, socket: "single", finish: "metal", label: "HDMI 1", source: PI4_DXF },
      // J3 "CAMERA" (the 15-pin ribbon connector): outline x 45.05..49.0, y 0.3..22.7. "Z=5.5".
      { kind: "box", x: 45.05, y: 0.3, z: 1.4, w: 3.95, d: 22.4, h: 5.5, finish: "white", label: "CAMERA", source: PI4_DXF },
      // J7 "A/V" (the 3.5 mm jack): body x 50.5..57.5, y 0..12.5, and its barrel x 51..57 out to y -2.5. "Z=6.0".
      { kind: "box", x: 50.5, y: 0, z: 1.4, w: 7, d: 12.5, h: 6, finish: "black", source: PI4_DXF },
      { kind: "cylinder", x: 54, y: -1.25, z: 4.4, diameter: 6, h: 2.5, axis: "y", finish: "black", source: PI4_DXF },
      // J4 "DISPLAY": outline x 1.5..5.45, y 16.8..39.2. "Z=5.5".
      { kind: "box", x: 1.5, y: 16.8, z: 1.4, w: 3.95, d: 22.4, h: 5.5, finish: "white", label: "DISPLAY", source: PI4_DXF },
      // J14 "PoE": 2 x 2 pins, outline x 59..64, y 43.86..48.86 (centre 61.5, 46.36).
      { kind: "header", x: 60.23, y: 45.09, z: 1.4, pins: 2, rows: 2, pitch: 2.54, along: "x", style: "male-up", source: PI4_DXF },
      // The largest package: outline x 21.75..36.75, y 25..40 (15 x 15). "Z=2.4".
      { kind: "chip", x: 21.75, y: 25, z: 1.4, w: 15, d: 15, h: 2.4, package: "module", pins: 0, source: PI4_DXF },
      // The package beside it: outline x 39.05..50.55, y 25..40. No height is printed (1 mm estimate).
      { kind: "chip", x: 39.05, y: 25, z: 1.4, w: 11.5, d: 15, h: 1, package: "module", pins: 0, source: PI4_DXF, estimate: true },
      // The shielded block under the header: outline x 6.6..17.4, y 36.1..49.1. No height is printed (2 mm estimate).
      { kind: "box", x: 6.6, y: 36.1, z: 1.4, w: 10.8, d: 13, h: 2, finish: "metal", source: PI4_DXF, estimate: true },
      // Three more packages: outlines x 55.5..63.5, y 20..28; x 55.5..61.5, y 35..41; x 7.4..12.4, y 9.7..14.7. No heights are printed (1 mm estimates).
      { kind: "chip", x: 55.5, y: 20, z: 1.4, w: 8, d: 8, h: 1, package: "module", pins: 0, source: PI4_DXF, estimate: true },
      { kind: "chip", x: 55.5, y: 35, z: 1.4, w: 6, d: 6, h: 1, package: "module", pins: 0, source: PI4_DXF, estimate: true },
      { kind: "chip", x: 7.4, y: 9.7, z: 1.4, w: 5, d: 5, h: 1, package: "module", pins: 0, source: PI4_DXF, estimate: true },
      // The two status LEDs at the left edge: outlines x 0.75..1.45, y 10.7..12.3 and y 7.1..8.7, the silkscreen's "ACT" beside the upper and "PWR" beside the lower.
      // PWR is lit while the board is powered; ACT is the firmware's (no header pin drives it). Colours and height: a look and an estimate.
      { kind: "led", x: 1.1, y: 11.5, z: 1.4, size: 1.6, colour: "green", pin: "", source: PI4_DXF, estimate: true },
      { kind: "led", x: 1.1, y: 7.9, z: 1.4, size: 1.6, colour: "red", pin: "power", source: PI4_DXF, estimate: true },
    ],
    extraSources: [PI4_DRAWING, GPIO_DOCS],
  },

  // Raspberry Pi Pico W (R176). Frame: the Pico 2's (USB on the left edge, pin 1 beside it at the lower left): x = 51 - Y, y = X of Raspberry Pi's STEP model PicoW.stp, whose board is X 0..21, Y 0..51 with its top face at z = 0.
  // Read 2026-11-22: the datasheet's section 2.1 and Figure 3 (51 x 21 x 1 mm, pins on a 2.54 mm grid with 1 mm holes, 1.61 from the long edges and 48.26 end to end, four 2.1 mm holes 2 mm from the short edges and 11.4 apart) and the STEP model's named parts, each one's bounding box taken from its vertices.
  // The antenna is printed on the board at the far end (the datasheet's 14 x 9 mm keep-out is for the board under it) and is not drawn. The LED is driven by the wireless chip ("WL_GPIO0 OP connected to user LED", the datasheet): `wl-gpio0` is the simulator's name for that pin, which only `Pin("LED")` reaches (R177).
  "pi-pico-w": {
    // The board; the micro-USB socket reaches 1.35 mm past its end, which its body (bodyData.ts, R177) documents.
    size: { w: 51, d: 21, h: 3.69, source: PICOW_STEP },
    features: [
      // Hole centres: 2 mm in from each short edge and 11.4 apart across the 21 mm width (so 4.8 and 16.2, taking the pair as centred). The land diameter is a visual estimate.
      { kind: "pcb", x: 0, y: 0, w: 51, d: 21, t: 1, estimate: true,
        plated: [1.61, 19.39].flatMap(y => Array.from({ length: 20 }, (_, i): [number, number, number, number] => [1.37 + i * 2.54, y, 1, 1.65])), platedIds: PICO_PINS, finish: "pcb-green", holes: [[2, 4.8, 2.1], [2, 16.2, 2.1], [49, 4.8, 2.1], [49, 16.2, 2.1]], source: PICOW },
      // RPI_RP2040: X 7.0..14.0, Y 23.55..30.55, z 0.05..0.95 (the 7 x 7 QFN-56).
      { kind: "chip", x: 20.45, y: 7, z: 1.05, w: 7, d: 7, h: 0.9, package: "qfn", pins: 56, label: "RP2040", source: PICOW_STEP },
      // RF_SHIELD_PICOW (the can over the wireless chip): X 4.5..16.5, Y 8.2..18.2, 1.7 high.
      { kind: "box", x: 32.8, y: 4.5, z: 1, w: 10, d: 12, h: 1.7, finish: "metal", source: PICOW_STEP },
      // XTAL320X250X100: X 4.2..7.4, Y 19.34..21.84, 0.9 high.
      { kind: "box", x: 29.16, y: 4.2, z: 1, w: 2.5, d: 3.2, h: 0.9, finish: "metal", source: PICOW_STEP },
      // RT-WDFN-14AL (the buck-boost regulator): X 10.77..14.77, Y 38.59..41.59, 0.8 high. Leg count from the package name.
      { kind: "chip", x: 9.41, y: 10.77, z: 1, w: 3, d: 4, h: 0.8, package: "qfn", pins: 14, source: PICOW_STEP },
      // TONEPARTS_TP-1221U-K9K5325 (BOOTSEL): X 5.4..8.6, Y 36.87..41.12, 2.5 high with its plunger.
      { kind: "box", x: 9.88, y: 5.4, z: 1, w: 4.25, d: 3.2, h: 2.5, finish: "black", label: "BOOTSEL", source: PICOW_STEP },
      // SOD123FL (the diode beside the USB socket): X 15.68..17.33, Y 42.6..46.2, 0.98 high.
      { kind: "box", x: 4.8, y: 15.68, z: 1, w: 3.6, d: 1.65, h: 0.98, finish: "black", source: PICOW_STEP },
      // AVAGO_QSM (the green LED): X 3.97..5.62, Y 45.83..46.56, so its centre is (4.8, 4.8) here.
      { kind: "led", x: 4.8, y: 4.8, z: 1, size: 1.6, colour: "green", pin: "wl-gpio0", source: PICOW_STEP },
      // FCI_10103594-0001LF (micro-USB): X 6.51..14.49, Y 46.29..52.35, z -0.8..2.69 (its legs go through the board).
      { kind: "box", x: -1.35, y: 6.51, z: 0.2, w: 6.06, d: 7.98, h: 3.49, socket: "single", finish: "metal", label: "micro-USB", source: PICOW_STEP },
    ],
    extraSources: [],
  },

  // ESP32-C3-DevKitM-1 (R176). Frame: the other ESP32 boards' (USB on the left edge): x = Y, y = 25.4 - X of Espressif's dimension DXF, whose board is X 0..25.4, Y 0..38.91 with the micro-USB socket on the Y = 0 edge and the module's antenna past the far one.
  // Read 2026-11-22 from DIMENSION_ESP32-C3-DEVKITM-1_V1_20200915AA.dxf: its printed dimensions (38.91, 25.40, 22.86 between the header rows, 2.54 pitch), BOARD_OUTLINE, the header pads (X 1.27 and 24.13, Y 1.27..36.83) and the part outlines on 2DLINES_1 / PLACEMENT_OUTLINE_TOP, named by the drawing's own labels (U4, J2, SW1 "Boot", SW2 "RST", "RGB@IO8", U3).
  // The drawing has no mounting holes and gives no height: the module's 2.4 mm is its datasheet's (13.2 x 16.6 x 2.4), every other height and the board's thickness are estimates. The pin headers are on the underside (PLACEMENT_OUTLINE_BOTTOM).
  "esp32-c3-devkitm-1": {
    // The board; the socket reaches 0.65 mm past one end and the antenna 5.35 mm past the other, which its body (bodyData.ts, R177) documents.
    size: { w: 38.91, d: 25.4, h: 4.4, source: C3_DXF, estimate: true },
    features: [
      { kind: "pcb", x: 0, y: 0, w: 38.91, d: 25.4, t: 1.6, finish: "pcb-black", source: C3_DXF, estimate: true },
      // U4 ESP32-C3-MINI-1: outline X 6.1..19.3 (13.2), Y 27.66..44.26 (16.6), with the drawing's line at Y 38.86 between the can (11.2 long) and the antenna end (5.4). 2.4 high (module datasheet).
      { kind: "chip", x: 27.66, y: 6.1, z: 1.6, w: 11.2, d: 13.2, h: 2.4, package: "module", pins: 0, label: "ESP32-C3-MINI-1", source: C3_MINI1 },
      // The module's antenna end, "MINI-ANT-TYPED" in the drawing: Y 38.86..44.26. Its board's thickness is the datasheet's 0.8.
      { kind: "box", x: 38.86, y: 6.1, z: 1.6, w: 5.4, d: 13.2, h: 0.8, finish: "beige", source: C3_MINI1 },
      // J2 micro-USB: outline X 8.95..16.45, Y -0.65..4.95. Height: no document (estimate).
      { kind: "box", x: -0.65, y: 8.95, z: 1.6, w: 5.6, d: 7.5, h: 2.8, socket: "single", finish: "metal", label: "micro-USB", source: C3_DXF, estimate: true },
      // SW1 "Boot": outline X 3.48..6.72, Y 1.07..5.28. Height: estimate.
      { kind: "box", x: 1.07, y: 18.68, z: 1.6, w: 4.21, d: 3.24, h: 1.8, finish: "black", label: "Boot", source: C3_DXF, estimate: true },
      // SW2 "RST": outline X 18.68..21.93, Y 1.07..5.28. Height: estimate.
      { kind: "box", x: 1.07, y: 3.47, z: 1.6, w: 4.21, d: 3.25, h: 1.8, finish: "black", label: "RST", source: C3_DXF, estimate: true },
      // U3 (the 3.3 V regulator): outline X 7.44..13.85, Y 17.15..23.85, its tab to X 16.19. Height: estimate.
      { kind: "chip", x: 17.15, y: 11.55, z: 1.6, w: 6.7, d: 6.41, h: 1.7, package: "sot", pins: 4, source: C3_DXF, estimate: true },
      // "RGB@IO8": the 3.5 mm square at X 17.68..21.18, Y 20.32..23.82, on GPIO8. An addressable LED: its data line is not a level, so no pin lights it here.
      { kind: "led", x: 22.07, y: 5.97, z: 1.6, size: 3.5, colour: "rgb", pin: "", source: C3_DXF, estimate: true },
      // J1 (X 1.27) and J3 (X 24.13): 15 pads each, Y 1.27..36.83, pointing down.
      // Pins (R182): the user guide's Header Block numbers both from the antenna end (J1 pin 1 GND .. pin 15 GND; J3 pin 1 GND, TX, RX .. pin 15 GND), so from pin 15 at the lowest x.
      { kind: "header", x: 1.27, y: 24.13, z: 1.6, pins: 15, rows: 1, pitch: 2.54, along: "x", style: "male-down", source: C3_DXF, pinIds: ["gnd5", "5v_2", "5v_1", "gnd4", "gpio10", "gpio1", "gpio0", "gnd3", "rst", "gnd2", "gpio3", "gpio2", "3v3_2", "3v3_1", "gnd1"] },
      { kind: "header", x: 1.27, y: 1.27, z: 1.6, pins: 15, rows: 1, pitch: 2.54, along: "x", style: "male-down", source: C3_DXF, pinIds: ["gnd10", "gpio19", "gpio18", "gnd9", "gpio4", "gpio5", "gpio6", "gpio7", "gnd8", "gpio8", "gpio9", "gnd7", "gpio20", "gpio21", "gnd6"] },
    ],
    extraSources: [],
  },

  // D-Robotics RDK X5. Frame: the DXF's and STEP's own (origin at the board's lower-left, x along the 85 mm side, USB-A stacks and Ethernet on the RIGHT edge, the 40-pin header on the top edge, USB-C/micro-USB on the bottom edge, HDMI and the audio jack on the LEFT edge). No bodyData.ts entry exists for this board.
  // Read 2026-11-19: RDK_X5_LPDDR4_4266MHz_V1P0_top_dxf.dxf (BOARD_GEOMETRY_OUTLINE: 85 x 56, R3 corners; PIN_TOP circles) and RDK_X5_LPDDR4_4266MHz_V1P0_pcb.stp (CATIA, named parts; board top at z = 0, 1.5 thick; hole circles r 1.25 and pin-hole centres) parsed for each part's placement and bounding box. Board size 85 x 56 x 20 mm is in the manual (RDX X5.pdf).
  // Heights are above the board top; the model is z = 0 at the top surface. Bottom-side parts (z < 0: microSD socket, FPC_H sockets, audio codec, HDMI bridge, regulators) are not drawn. Surface-mount passives are placed separately from the top DXF.
  "rdk-x5": {
    // Over all: the 85 × 56 board and its sockets past three edges (2.27 left, 3.22 right, 1.22 bottom: the STEP's solids; R169).
    legends: { source: X5_DXF, texts: X5_LEGENDS },
    surfaceMount: { source: X5_DXF, estimate: true, parts: X5_PASSIVES },
    size: { w: 90.49, d: 57.22, h: 17.68, source: RDK_STEP },
    features: [
      // PCB: DXF BOARD_GEOMETRY_OUTLINE 85 x 56 with R3 corners (bulge -0.414 arcs); STEP BOARD_OUTLINE z -1.5..0.01; mounting holes: STEP circles r 1.25 (ø2.5) at (3.51, 3.5), (3.51, 52.49), (61.51, 3.5), (61.51, 52.49) (the DXF pads are ø4.7).
      { kind: "pcb", x: 0, y: 0, w: 85, d: 56, t: 1.5, finish: "pcb-black", outline: [[0, 3], [0.879, 0.879], [3, 0], [82, 0], [84.121, 0.879], [85, 3], [85, 53], [84.121, 55.121], [82, 56], [3, 56], [0.879, 55.121], [0, 53]], plated: [[3.51, 3.5, 2.5, 4.7], [3.51, 52.49, 2.5, 4.7], [61.51, 3.5, 2.5, 4.7], [61.51, 52.49, 2.5, 4.7]], source: RDK_STEP },
      // 40-pin header (STEP part with the Chinese name for "pin header"-20): x 7.1..57.9, y 49.94..55.02, pins to 10.6; pin holes at x 8.37 + 2.54 k, rows y 51.21 and 53.75. Pin 1 taken as the inner row, left end (the RPi 40-pin convention the board follows; row order is an assumption).
      { kind: "header", x: 8.37, y: 51.21, z: 1.5, pins: 20, rows: 2, pitch: 2.54, along: "x", style: "male-up", housing: "red", source: RDK_STEP, estimate: true },
      // USB-A stack (484090003) lower: x 70.44..87.94, y 21.96..36.46, top at 16.18 (overhangs 2.94).
      { kind: "box", x: 70.44, y: 21.96, z: 1.5, w: 17.5, d: 14.5, h: 16.18, socket: "usb3-stack", finish: "metal", label: "USB", source: RDK_STEP },
      // USB-A stack (484090003) upper: x 70.44..87.94, y 39.92..54.42.
      { kind: "box", x: 70.44, y: 39.92, z: 1.5, w: 17.5, d: 14.5, h: 16.18, socket: "usb3-stack", finish: "metal", label: "USB", source: RDK_STEP },
      // RJ45: x 66.62..88.22, y 2.24..18.14, top at 13.5.
      { kind: "box", x: 66.62, y: 2.24, z: 1.5, w: 21.6, d: 15.9, h: 13.5, socket: "rj45-led", finish: "metal", label: "Ethernet", source: RDK_STEP },
      // HDMI (part "HDMI-"): x -2.27..9.88, y 34.0..49.0, top at 6.09 (left edge).
      { kind: "box", x: -2.27, y: 34, z: 1.5, w: 12.15, d: 15, h: 6.09, socket: "single", finish: "metal", label: "HDMI", source: RDK_STEP },
      // 3.5 mm audio jack (PJ-327A0-SMT): x -2.12..11.88, y 24.54..30.84, top at 4.75.
      { kind: "box", x: -2.12, y: 24.54, z: 1.5, w: 14, d: 6.3, h: 4.75, finish: "black", label: "audio", source: RDK_STEP },
      // USB-C (1054500101) #1: x 6.71..15.65, y -1.19..6.71, top at 3.16.
      { kind: "box", x: 6.71, y: -1.19, z: 1.5, w: 8.94, d: 7.9, h: 3.16, socket: "single", finish: "metal", label: "USB-C", source: RDK_STEP },
      // USB-C (1054500101) #2: x 21.31..30.25.
      { kind: "box", x: 21.31, y: -1.19, z: 1.5, w: 8.94, d: 7.9, h: 3.16, socket: "single", finish: "metal", label: "USB-C", source: RDK_STEP },
      // Micro-USB (1050170001-v0.4): x 34.71..42.21, y -1.22..3.78, top at 2.7.
      { kind: "box", x: 34.71, y: -1.22, z: 1.5, w: 7.5, d: 5, h: 2.7, socket: "single", finish: "metal", label: "micro-USB", source: RDK_STEP },
      // PoE 4-pin header: x 58.99..63.99, y 6.93..12.01, pins to 8.54; pin holes (60.22, 8.2), (62.76, 8.2), (60.22, 10.74), (62.76, 10.74).
      { kind: "header", x: 60.22, y: 8.2, z: 1.5, pins: 2, rows: 2, pitch: 2.54, along: "x", style: "male-up", source: RDK_STEP },
      // 2-pin header (fan): pin holes (66.17, 49.15) and (68.71, 49.15); part x 64.94..69.94, y 47.88..50.42, pins to 8.54.
      { kind: "header", x: 66.17, y: 49.15, z: 1.5, pins: 2, rows: 1, pitch: 2.54, along: "x", style: "male-up", source: RDK_STEP },
      // JST3 connector: x 64.69..70.04, y 52.29..54.99, top at 4.4.
      { kind: "box", x: 64.69, y: 52.29, z: 1.5, w: 5.35, d: 2.7, h: 4.4, finish: "white", source: RDK_STEP },
      // JST 1x2 pitch-1 connector: x 16.34..20.69, y 3.53..7.23, top at 3.7.
      { kind: "box", x: 16.34, y: 3.53, z: 1.5, w: 4.35, d: 3.7, h: 3.7, finish: "white", source: RDK_STEP },
      // CSI/DSI FPC-22 vertical sockets: x 47.02..50.52 and 53.37..56.87, y 0.06..16.71, top at 4.5.
      { kind: "box", x: 47.02, y: 0.06, z: 1.5, w: 3.5, d: 16.65, h: 4.5, finish: "white", label: "CSI/DSI", source: RDK_STEP },
      // (second FPC-22 socket)
      { kind: "box", x: 53.37, y: 0.06, z: 1.5, w: 3.5, d: 16.65, h: 4.5, finish: "white", label: "CSI/DSI", source: RDK_STEP },
      // SoC (BGA565-16X16_THERMAL2): x 33.27..49.27, y 18.54..34.54, top at 1.21. Drawn as a flat block (no BGA package kind).
      { kind: "box", x: 33.27, y: 18.54, z: 1.5, w: 16, d: 16, h: 1.21, finish: "black", source: RDK_STEP },
      // Exposed die, cream socket insulators, black FPC latches and the power magnetics
      // are visible in the product photo. Their small dimensions are scaled estimates.
      { kind: "box", x: 37.6, y: 22.6, z: 2.71, w: 7.3, d: 7.6, h: 0.16, finish: "grey", source: X5_PHOTO, estimate: true },
      ...[47.02, 53.37].map((x) => ({ kind: "box" as const, x, y: 0.25, z: 6, w: 1.9, d: 16.2, h: 0.28, finish: "black" as const, source: X5_PHOTO, estimate: true })),
      ...[[24.8, 39.5], [24.8, 44.3], [29.1, 42.1], [29.1, 46.3]].map(([x, y]) => ({ kind: "box" as const, x, y, z: 1.5, w: 3.2, d: 3.2, h: 1.1, finish: "grey" as const, source: X5_PHOTO, estimate: true })),
      { kind: "text", x: 41, y: 36.4, z: 1.5, w: 13, text: "RDK X5", finish: "white", source: X5_PHOTO, estimate: true },
      // LPDDR4 (BGA200_0P65X0P8_10P1X14P6): x 34.33..48.83, y 38.36..48.36, top at 1.1.
      { kind: "box", x: 34.33, y: 38.36, z: 1.5, w: 14.5, d: 10, h: 1.1, finish: "black", label: "LPDDR4", source: RDK_STEP },
      // Wi-Fi/Bluetooth module (FCS960K): x 13.68..25.69, y 17.11..29.11, top at 2.2.
      { kind: "chip", x: 13.68, y: 17.11, z: 1.5, w: 12, d: 12, h: 2.2, package: "module", pins: 0, label: "Wi-Fi/BT", source: RDK_STEP },
      // USB 3 hub (GL3510, QFN64): x 58.61..66.61, y 36.13..44.13, top at 0.8.
      { kind: "chip", x: 58.61, y: 36.13, z: 1.5, w: 8, d: 8, h: 0.8, package: "qfn", pins: 64, source: RDK_STEP },
      // QFN40 (unlabelled in the model): x 57.59..62.59, y 20.96..25.96, top at 0.91.
      { kind: "chip", x: 57.59, y: 20.96, z: 1.5, w: 5, d: 5, h: 0.91, package: "qfn", pins: 40, source: RDK_STEP },
      // QFN48 6x6 (unlabelled): x 15.42..22.33, y 39.54..46.46, top at 0.8.
      { kind: "chip", x: 15.42, y: 39.54, z: 1.5, w: 6.91, d: 6.92, h: 0.8, package: "qfn", pins: 48, source: RDK_STEP },
      // SOP-8 (flash, unlabelled): x 36.34..42.64, y 6.96..12.26, top at 1.78.
      { kind: "chip", x: 36.34, y: 6.96, z: 1.5, w: 6.3, d: 5.3, h: 1.78, package: "soic", pins: 8, source: RDK_STEP },
      // Antenna (YXU00A0AA): x 0.48..6.85, y 9.39..17.39, top at 1.5; IPEX socket x 8.03..12.03, y 16.36..19.71, top at 2.5.
      { kind: "box", x: 0.48, y: 9.39, z: 1.5, w: 6.37, d: 8, h: 1.5, finish: "black", label: "ANT", source: RDK_STEP },
      // (IPEX socket)
      { kind: "box", x: 8.03, y: 16.36, z: 1.5, w: 4, d: 3.35, h: 2.5, finish: "metal", source: RDK_STEP },
      // Push button (name "light-touch switch" in Chinese): x 2.1..6.9, y 18.92..21.82, top at 2.0.
      { kind: "box", x: 2.1, y: 18.92, z: 1.5, w: 4.8, d: 2.9, h: 2, finish: "grey", source: RDK_STEP },
    ],
    extraSources: [RDK_STEP, X5_DXF, X5_PHOTO],
  },
};
