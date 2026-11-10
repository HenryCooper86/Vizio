import { portLine } from "../ports";
import type { Figure, PartDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Ruling R10. RealSense's D457 datasheet (337029-011, revision 006, August
// 2025): Table 3-16 "Vision Processor D4 Board Power Requirements" and 3.7.8
// "FAKRA connector /GMSL".
const DATASHEET =
  "https://realsenseai.com/wp-content/uploads/2025/08/RealSense-D457-Datasheet-Aug_2025.pdf";
// Intel's FAKRA/GMSL Q&A (archived): "What is in the box? … It has a
// peripheral, a GMSL cable, tripod and a get started guide."
const BOX =
  "https://web.archive.org/web/20230925201411/https://www.intelrealsense.com/fakra-gmsl-q-n-a/";
// RealSense staff on the D457 announcement: "The Fakra cable in the D457 box
// has a length of 1000 mm +/- 10".
const CABLE_LENGTH = "https://github.com/realsenseai/librealsense/issues/10984";
// The RealSense store: "$599.00".
const PRICE =
  "https://store.realsenseai.com/buy-realsense-depth-camera-d457.html";
// The RDK S100 Camera Expansion Board's camera table: "Intel RealSense D457 |
// J2100", its GMSL connector, "a mini Fakra 4-in-1 z code connector. Please
// use cables and cameras recommended by D-Robotics".
const BOARD_PAGE =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/01_hardware_introduction/01_rdk_s100/02_rdk_s100_camera_expansion_board/01_rdk_s100_camera_expansion_board.md";

// "VCC | Supply Voltage | FAKRA | 10.8 | 12 | 13.2 | V" and "ICC | Supply
// Current | FAKRA | 300 | mA" (Table 3-16). The 300 mA is the nominal
// figure; the table has no maximum for it. Table 7-3 gives "All Components | 3720 mW" at its maximum
// operating mode, about 310 mA at 12 V: the same figure within rounding.
// Either is under the camera board's "maximum current of 550mA@12V per GMSL
// camera channel".
const DRAW: Figure = { value: 300, source: DATASHEET };
// The same "ICC | Supply Current | FAKRA | 300 | mA" is the only operating
// figure the datasheet prints for this input (rulings R49).
const TYPICAL: Figure = { value: 300, source: DATASHEET };
const MIN_IN: Figure = { value: 10.8, source: DATASHEET };
const MAX_IN: Figure = { value: 13.2, source: DATASHEET };

// "D457 has a C-Coding (blue) connector" (3.7.8): a full-size FAKRA, which
// doesn't mate with the camera board's mini-FAKRA. Its box's GMSL cable is a
// 1 m FAKRA cable whose far end no document gives, so it is not a cable type
// (ruling R10). Seeed's Mini-Fakra 4-in-1 Cable joins this port to the board
// (ports.ts).
//
// No worksWith: RealSense lists it for any host "with GMSL de-serializer and
// FAKRA connector support", and worksWith names boards only (ruling R16).
//
// Its USB-C "is only used for debug and production line" (Table 3-16) and
// plugs into nothing in the catalog, so it is left out.
const PORT: PortDef = {
  id: "gmsl",
  label: "GMSL (FAKRA)",
  type: "fakra-c",
  required: true,
};

export const realsenseD457: PartDef = {
  id: "realsense-d457",
  name: "Intel RealSense Depth Camera D457",
  category: "Sensors",
  description:
    "Intel RealSense Depth Camera D457: an IP65 active-stereo depth camera with an RGB camera, which sends its streams and takes its 12 V power over one GMSL2 coax with a blue FAKRA (C-code) connector. It comes with a 1 m GMSL cable. D-Robotics lists it for the RDK S100 Camera Expansion Board's GMSL connector, which is a mini-FAKRA: the Seeed Mini-Fakra 4-in-1 Cable (third-party, bought separately) joins up to four D457s to it. D-Robotics asks for cables it recommends, and that cable isn't on its list.",
  keywords: [
    "intel",
    "realsense",
    "d457",
    "depth",
    "depth camera",
    "camera",
    "gmsl",
    "gmsl2",
    "fakra",
  ],
  priceUsd: 599, // RealSense store, $599.00 (see PRICE)
  priceCny: estimatedCny(599, "Intel RealSense D457 GMSL"),
  buy: searchBuy("Intel RealSense D457 GMSL"),
  // Simulated frame (the console's camera model). The RGB stream is 1280 x 800 at 30 fps (the OV9782 colour sensor) and the depth stream 1280 x 720; one
  // size is kept for the whole camera. Written from memory of the datasheet and not re-read: estimates.
  camera: {
    width: { value: 1280, source: DATASHEET, estimate: true },
    height: { value: 800, source: DATASHEET, estimate: true },
    fps: { value: 30, source: DATASHEET, estimate: true },
    depth: true,
  },
  sources: [DATASHEET, BOX, CABLE_LENGTH, PRICE, BOARD_PAGE],
  pins: [
    portLine(PORT.id, "12v", "GMSL 12V", "power-in", {
      drawMa: DRAW,
      typicalMa: TYPICAL,
      minInVolts: MIN_IN,
      maxInVolts: MAX_IN,
      required: true,
    }),
    portLine(PORT.id, "gnd", "GMSL GND", "ground"),
  ],
  ports: [PORT],
};
