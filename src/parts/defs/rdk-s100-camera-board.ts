import { portLine } from "../ports";
import type { Figure, PartDef, PinDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// D-Robotics' own documents. The board's hardware page in rdk_s_doc, the
// source of the site the resource centre sends RDK S100 readers to.
const HW_PAGE =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/01_hardware_introduction/01_rdk_s100/02_rdk_s100_camera_expansion_board/01_rdk_s100_camera_expansion_board.md";
// The board's pin list ("MIPI Camera 1 Interface Definition (J2200)" and
// "(J2201)"), V1P0 in English. The hardware page links the Chinese V1P0.
const PINLIST_EN =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_s100/rdk_s100_camera_expansion_board/drobotics_rdk_s100_camera_expansion_board_pinlist_v1p0-eng.xlsx";
// The board's datasheet (V1.1, 2025-10): model ES1XC1Y, "External Power
// Supply 12V DC (only required when current exceeds 700mA; maximum 2.4A)",
// and in the box the board and its "Accessory kit".
const SHEET =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_s100/rdk_s100_camera_expansion_board/d_robotics_rdk_s100_camera_expansion_board_en_v1_1.pdf";
// The RDK S100's hardware introduction, for its J25 connector's budgets.
const S100_HW_INTRO =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/01_hardware_introduction/01_rdk_s100/01_rdk_s100.md";
// D-Robotics publishes no price. Waveshare, "the official distributor of
// D-Robotics RDK series", sells the "D-Robotics RDK S100 Camera Expansion
// Board" (SKU 31642) at $49.99, with "RDK S100 Camera Expansion Board x1" in
// the package.
const PRICE = "https://www.waveshare.com/rdk-s100-camera-expansion-board.htm";

// "This product is only compatible with the RDK S100 series motherboard"
// (hardware page). J2000, the "100-Pin Connector", is "The connection port
// between the Camera Expansion Board and the RDK S100, providing functional
// interfaces (MIPI CSI and GPIO) and power (12V and 3.3V)". It mates with the
// S100's J25; the mount comes with the board (ports.ts).
//
// J2200 and J2201 are the "MIPI Camera Interface 1" and "2" (AFC01-S22FCA-00,
// 22-pin). The pin list gives pin 1 "VDD_PERI_3V3 | MIPI Camera 3.3V Power
// Supply | AO" and GND on pins 4, 7, 10, 13, 16, 19 and 22. That is the
// Raspberry Pi 5's 22-pin socket numbered from the other end (pin n here is
// the Pi 5's pin 23 − n), not a different socket: D-Robotics lists "IMX219
// Camera (Raspberry Pi 5 compatible)" for J2200/J2201, and the same
// "HBV…Raspberry" ribbon appears on the RDK X5 and in these sockets
// (Yahboom's photos). So they are `csi-22` (ruling R11, overturning R5).
//
// J2100 is the GMSL camera interface, "a mini Fakra 4-in-1 z code connector"
// behind a MAX96712 deserializer that "supports connecting 4 GMSL2 cameras,
// and can provide 12V power to the GMSL cameras via coaxial cables". Each of
// its four positions takes one camera's coax, so it is four ports (ruling R6).
//
// J2001 is the "DC Power Input" (ZX-DC-WC2.56.3): "Adapter plug
// specification: 2.5mm inner diameter, 6mm outer diameter", the S100's
// 6.0 × 2.5 mm plug, so the 12 V Power Supply fits it (ruling R3).
// The GMSL sockets each take one camera: "550mA@12V per GMSL camera channel"
// (hardware page, below).
const GMSL = { kind: "GMSL", takes: "camera" };
const PORTS: PortDef[] = [
  {
    id: "j25",
    label: "S100 connector (J2000)",
    type: "s100-camera-b2b",
    required: true,
    worksWith: ["rdk-s100"],
  },
  { id: "cam0", label: "MIPI 1", type: "csi-22" },
  { id: "cam1", label: "MIPI 2", type: "csi-22" },
  { id: "gmsl1", label: "GMSL 1", type: "gmsl-mini-fakra", socketNoun: GMSL },
  { id: "gmsl2", label: "GMSL 2", type: "gmsl-mini-fakra", socketNoun: GMSL },
  { id: "gmsl3", label: "GMSL 3", type: "gmsl-mini-fakra", socketNoun: GMSL },
  { id: "gmsl4", label: "GMSL 4", type: "gmsl-mini-fakra", socketNoun: GMSL },
  { id: "jack", label: "DC jack", type: "dc-6025" },
];
const [J2000, CAM0, CAM1, GMSL1, GMSL2, GMSL3, GMSL4, JACK] = PORTS;

// The MIPI sockets' 3.3 V is the S100's VDD_PERI_3V3 (pin list), and "The
// maximum supply current of VDD_PERI_3V3 on both MIPI camera interfaces is
// 500mA" (hardware page): one budget for both sockets, below J25's 1700 mA.
// The sockets keep the board's own budget, so they aren't tied to J25's
// 3.3 V line; they are tied to each other.
const CAM_VOLTS: Figure = { value: 3.3, source: PINLIST_EN };
const CAM_BUDGET: Figure = { value: 500, source: HW_PAGE };

// The GMSL cameras' 12 V. "When the 12V power current demand of the GMSL
// cameras is within 700mA, an external 12V adapter is not required; the 12V
// power is then provided by the RDK S100. If the current demand exceeds
// 700mA, an external 12V adapter must be connected" (hardware page, GMSL
// Camera Interface). So the four sockets share 700 mA from J25, which is the
// board's own threshold and more cautious than the S100's "maximum supply
// current for the 12V power supply is 800mA" on J25 (S100 hardware
// introduction). With a supply in the jack, "the GMSL cameras must be powered
// via this DC power jack" (DC Power Input): the J25 feed stops
// (`untilPlugged`, ruling R4) and the jack's + is tied to the sockets, so the
// supply alone feeds them.
//
// Each socket also has its own limit: "a maximum current of 550mA@12V per
// GMSL camera channel" (hardware page), checked against the camera on that
// socket (`lineMaxMa`). Warnings call the shared feed "GMSL 12 V feed"
// (`tieNames`), not one socket's line.
//
// Not modelled: the external supply's "maximum 2.4A" (spec table), which four
// channels at 550 mA (2,200 mA) never reach; a supply in the jack is checked
// against its own budget.
const GMSL_VOLTS: Figure = { value: 12, source: HW_PAGE };
const GMSL_BUDGET: Figure = { value: 700, source: HW_PAGE };
const GMSL_PER_SOCKET: Figure = { value: 550, source: HW_PAGE };

// "The adapter rated voltage requirement is 12V" (DC Power Input).
const JACK_VOLTS: Figure = { value: 12, source: HW_PAGE };

const J2000_3V3 = `${J2000.id}-3v3`;
const J2000_12V = `${J2000.id}-12v`;
const JACK_PLUS = `${JACK.id}-vplus`;

function pins(): PinDef[] {
  const cam = (port: PortDef) => [
    portLine(port.id, "3v3", `${port.label} 3V3`, "power-out", {
      volts: CAM_VOLTS,
      maxCurrentMa: CAM_BUDGET,
      // From the S100's 3.3 V on J2000; nothing else feeds the MIPI sockets.
      drawsFrom: { pins: [J2000_3V3], converter: "linear" as const },
    }),
    portLine(port.id, "gnd", `${port.label} GND`, "ground"),
  ];
  const gmsl = (port: PortDef) => [
    portLine(port.id, "12v", `${port.label} 12V`, "power-out", {
      volts: GMSL_VOLTS,
      maxCurrentMa: GMSL_BUDGET,
      lineMaxMa: GMSL_PER_SOCKET,
      // From J2000's 12 V, or from the DC jack when a supply is plugged in
      // (see `untilPlugged`); whichever is on the net feeds it.
      drawsFrom: {
        pins: [J2000_12V, JACK_PLUS],
        converter: "linear" as const,
      },
      untilPlugged: JACK.id,
    }),
    portLine(port.id, "gnd", `${port.label} GND`, "ground"),
  ];
  return [
    // J2000's power. The board is on when the S100 gives it 3.3 V: its power
    // LED is "Solid Green | Camera Expansion Board is connected to RDK S100,
    // and RDK S100 is outputting 3.3V power". The 12 V only passes through to
    // the GMSL sockets, whose own budget stands for it, so it draws nothing
    // here. No document gives the board's own draw.
    portLine(J2000.id, "3v3", "J2000 3V3", "power-in", { powersPart: true }),
    portLine(J2000.id, "12v", "J2000 12V", "power-in"),
    portLine(J2000.id, "gnd", "J2000 GND", "ground"),
    ...cam(CAM0),
    ...cam(CAM1),
    ...gmsl(GMSL1),
    ...gmsl(GMSL2),
    ...gmsl(GMSL3),
    ...gmsl(GMSL4),
    // The jack feeds the GMSL cameras only, not the board.
    portLine(JACK.id, "vplus", `${JACK.label} +`, "power-in", {
      minInVolts: JACK_VOLTS,
      maxInVolts: JACK_VOLTS,
    }),
    portLine(JACK.id, "gnd", `${JACK.label} −`, "ground"),
  ];
}

export const rdkS100CameraBoard: PartDef = {
  id: "rdk-s100-camera-board",
  name: "RDK S100 Camera Expansion Board",
  category: "Helpers",
  description:
    "D-Robotics RDK S100 Camera Expansion Board (V1.1, model ES1XC1Y) for the RDK S100 only: it mounts on the S100's camera expansion connector (J25) and gives two 22-pin MIPI camera sockets (the Raspberry Pi 5's camera socket, so Pi 5 camera ribbons fit) and a 4-in-1 mini-Fakra GMSL connector for four GMSL2 cameras (MAX96712). The S100 gives the GMSL cameras up to 700 mA at 12 V; above that, plug a 12 V supply into its DC jack. Set its SW2201 level switch to each MIPI camera's 1.8 V or 3.3 V logic.",
  keywords: [
    "d-robotics",
    "rdk",
    "horizon",
    "rdk s100",
    "s100",
    "camera",
    "camera board",
    "expansion board",
    "gmsl",
    "gmsl2",
    "mipi",
    "csi",
    "max96712",
    "fakra",
  ],
  priceUsd: 50, // Waveshare, $49.99 (see PRICE)
  priceCny: estimatedCny(50, "RDK S100 摄像头扩展板"),
  buy: searchBuy("RDK S100 摄像头扩展板"),
  // Simulated frame (the console's camera model). The board has no sensor of its own; it carries whichever camera is on its sockets. Its frame is a default
  // 1920 x 1080 at 30 fps, not a printed figure. Estimates.
  camera: {
    width: { value: 1920, source: SHEET, estimate: true },
    height: { value: 1080, source: SHEET, estimate: true },
    fps: { value: 30, source: SHEET, estimate: true },
    depth: false,
  },
  sources: [HW_PAGE, PINLIST_EN, SHEET, S100_HW_INTRO, PRICE],
  // Warnings name a tie by its name in `tieNames`, else by its first pin.
  ties: [
    [
      "j25-gnd",
      "cam0-gnd",
      "cam1-gnd",
      "gmsl1-gnd",
      "gmsl2-gnd",
      "gmsl3-gnd",
      "gmsl4-gnd",
      "jack-gnd",
    ],
    ["cam0-3v3", "cam1-3v3"],
    ["gmsl1-12v", "gmsl2-12v", "gmsl3-12v", "gmsl4-12v", "jack-vplus"],
  ],
  tieNames: {
    "gmsl1-12v": "GMSL 12 V feed",
    "cam0-3v3": "MIPI 3.3 V feed",
  },
  pins: pins(),
  ports: PORTS,
};
