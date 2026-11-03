// Ports are sockets a cable plugs into (camera ribbons, USB-C). Ports never
// connect to pins; a cable joins two ports of matching types.

import {
  resolvePins,
  type PartDef,
  type PinDef,
  type SettingValues,
} from "./types";

export type PortType =
  | "usb-c"
  | "csi-15"
  | "csi-22"
  | "csi-24"
  | "poe-header"
  | "feetech-bus"
  | "dc-6025"
  | "s100-camera-b2b"
  | "csi-22-s100"
  | "gmsl-mini-fakra"
  | "csi-15-mirrored"
  | "fakra-c";

// In Raspberry Pi's documentation: "No USB-C port on a Raspberry Pi can be
// used to connect a monitor" (getting-started page), and the "15-pin" and
// "22-pin Camera Serial Interface (CSI) connector" (PINOUTS). D-Robotics'
// RDK X3 has a "MIPI CSI camera interface" on a 24-pin FPC connector
// (AFC01-S24FCA-00), and sells a camera adapter that "converts the native CSI
// interface of the RDK X3 into a 15-pin, 2-lane CSI interface" (see rdk-x3.ts).
// The RDK X5 has "a 4-pin header for AC power output" next to its Ethernet
// port, for a PoE board (PoE page; see rdk-x5.ts). Feetech's bus servos have a
// "5264-3P" connector (GND, Vcc, signal; ST-3215-C018 specification), "a
// 5264/2.54 3P connector" (Waveshare's ST3215 FAQ), and "two interfaces on
// each servo, which can be used in series" (see sts3215.ts). The RDK S100's DC
// jack takes "an adapter with an inner diameter of 2.5mm and an outer diameter
// of 6mm" (S100 hardware introduction; see rdk-s100.ts), a 6.0 × 2.5 mm barrel
// plug. The S100's camera expansion connector (J25) is "a 100-pin expansion
// interface", and the camera board's J2000 "100-Pin Connector" mates with it
// (see rdk-s100-camera-board.ts). The camera board's two 22-pin MIPI sockets
// have 3.3 V on pin 1, the Raspberry Pi 5's pinout mirrored, and D-Robotics
// asks makers to "Note the position and pin definition of pin 1 … and
// purchase or customize compatible flex cables", naming no cable; so they are
// their own type, and a Pi 5 or RDK X5 ribbon doesn't fit them (ruling R5).
// Its GMSL connector is "a mini Fakra 4-in-1 z code connector", one camera's
// coax per position. Yahboom's RDK MIPI camera has a 15-pin socket whose
// "Line sequence" starts "1 | 3.3 ~ 5V", "2 | SDA", "3 | SCL" and ends
// "15 | GND": the Raspberry Pi 15-pin layout mirrored, so it is its own type
// (see yahboom-imx219-camera.ts). The RealSense D457 "has a C-Coding (blue)"
// FAKRA connector (D457 datasheet, 3.7.8), a full-size FAKRA, not the camera
// board's mini-FAKRA (see realsense-d457.ts).
export const PORT_TYPE_LABEL: Record<PortType, string> = {
  "usb-c": "USB-C port",
  "csi-15": "15-pin CSI camera connector",
  "csi-22": "22-pin CSI camera connector",
  "csi-24": "24-pin CSI camera connector",
  "poe-header": "PoE header",
  "feetech-bus": "3-pin bus servo connector",
  "dc-6025": "6.0 × 2.5 mm DC barrel jack",
  "s100-camera-b2b": "100-pin camera expansion connector",
  "csi-22-s100": "mirrored 22-pin CSI camera connector (3.3 V on pin 1)",
  "gmsl-mini-fakra": "GMSL mini-Fakra connector",
  "csi-15-mirrored": "mirrored 15-pin CSI camera connector (power on pin 1)",
  "fakra-c": "FAKRA connector (C-code, blue)",
};

export type CableType = {
  id: string;
  name: string;
  ends: [PortType, PortType];
  priceUsd: number;
  inBoxWith: string[]; // part ids that ship with this cable
  sources: string[];
};

// Raspberry Pi's documentation: "All Raspberry Pi cameras use the standard,
// 15-pin connector … use the Standard-Standard camera cable provided with
// your camera", and Raspberry Pi 5 "use[s] the mini, 22-pin connector. For
// these boards, use the … Standard-Mini camera cable" (install page).
const CAMERA_DOCS =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/install.adoc";
const PINOUTS =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/pinouts.adoc";
// The Standard–Mini cable: "Shielded cable to connect a CSI camera to the
// 22-way FPC connector on Raspberry Pi 5" (product page). Its price is in the
// Raspberry Pi 5 launch post: "available in 200mm, 300mm, and 500mm lengths,
// priced at $1, $2, and $3 respectively"; the 200 mm one is listed.
const CABLE_PAGE = "https://www.raspberrypi.com/products/camera-cable/";
const PI5_LAUNCH =
  "https://www.raspberrypi.com/news/introducing-raspberry-pi-5/";
// "Ribbon cable length: 200mm", "Cable connector: 15 × 1mm FPC" (Camera
// Module 3 product page and product brief).
const CAMERA_PAGE = "https://www.raspberrypi.com/products/camera-module-3/";
// D-Robotics' camera documents and the box contents a D-Robotics distributor
// lists (see the camera part files).
const RDK_X5_HW_INTRO =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/hardware_introduction/rdk_x5.md";
const RDK_X5_CAMERA_BOX = "https://www.switch-science.com/products/10502";
const RDK_STEREO_BOX = "https://www.switch-science.com/products/10503";
const RDK_STEREO_DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20Stereo%20Camera%20Module.pdf";
const RDK_X3_RS400W_DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Module%20RS400w.pdf";
const RDK_X3_RS800W_DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Module%20RS800w.pdf";
const RDK_X3_CAMERA_ADAPTER =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Adapter.pdf";
// The RDK X5 Power Adapter's sheet ("Cable | Approx. 1.2m, 18AWG, USB Type-C
// connector", fixed to the adapter in its drawing), and the RDK X5 PoE
// Module's sheet (its photos show the 2×2 socket that pushes onto the X5's
// PoE header) with the X5 schematic's header, J23 "HEADER_2X2P".
const RDK_X5_POWER_ADAPTER =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDX%20X5%20Power%20Adapter.pdf";
const RDK_X5_POE_MODULE =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20X5%20PoE%20Module.pdf";
const RDK_X5_SCHEMATIC =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x5/RDK_X5_IO_CONN_PUBLIC_V1.1.pdf";
// Feetech's specification for the STS3215 12 V servo: "Connector and Cable |
// Type 5264-3P | Length 15CM". Waveshare's package photo for the same servo
// (sold as the ST3215) shows it boxed with one 3-wire cable with a 3-pin plug
// at each end.
const STS3215_SPEC =
  "https://www.feetechrc.com/Data/feetechrc/upload/file/20260622/6391772519923113075854851.pdf";
const ST3215_PAGE = "https://www.waveshare.com/st3215-servo.htm?sku=22414";
const ST3215_PACK =
  "https://www.waveshare.com/img/devkit/accessories/ST3215-Servo/ST3215-Servo-details-pack.jpg";
const SERVO_CABLE =
  "https://www.waveshare.com/product/modules/sr-cable-5264-3pin.htm";
// The RDK S100 hardware introduction ("DC Jack (J1)") and Waveshare's RDK S100
// kit listing, whose box holds "Power supply (CN plug) × 1" (see
// dc-power-supply-12v.ts).
const RDK_S100_HW_INTRO =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/01_hardware_introduction/01_rdk_s100/01_rdk_s100.md";
const RDK_S100_KIT = "https://www.waveshare.com/rdk-s100.htm?sku=31641";
// The RDK S100 Camera Expansion Board's hardware page ("J2000 | 100-Pin
// Connector", "The connection port between the Camera Expansion Board and the
// RDK S100") and datasheet ("Contents List: RDK S100 Camera Expansion Board,
// Accessory kit").
const RDK_S100_CAMERA_BOARD =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/01_hardware_introduction/01_rdk_s100/02_rdk_s100_camera_expansion_board/01_rdk_s100_camera_expansion_board.md";
const RDK_S100_CAMERA_BOARD_SHEET =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_s100/rdk_s100_camera_expansion_board/d_robotics_rdk_s100_camera_expansion_board_en_v1_1.pdf";
// Yahboom's RDK MIPI camera: its store page ("Customized for the RDK X5 board,
// support RDK S100(P)/S600", "22-pin FPC flexible cable"), its shipping list
// photo (the camera with its ribbon fitted, and an acrylic bracket), and its
// photos of the camera on the RDK X5 and on the S100 camera board.
const YAHBOOM_CAMERA = "https://www.yahboom.store/products/rdk-x5-camera";
const YAHBOOM_SHIPPING_LIST =
  "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDKX5MIPIHDCamera_10.jpg";
const YAHBOOM_ON_X5 =
  "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDKX5MIPIHDCamera_12.jpg";
const YAHBOOM_ON_S100 =
  "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDK_MIPI_HD_camera_5.jpg";

export const CABLE_TYPES: CableType[] = [
  {
    id: "pi-camera-ribbon",
    name: "Standard camera cable",
    ends: ["csi-15", "csi-15"],
    // It only ships in the box with the camera; Raspberry Pi's camera cable
    // page offers only Standard–Mini cables, so it has no price of its own.
    priceUsd: 0,
    inBoxWith: ["pi-camera-module-3"],
    sources: [CAMERA_DOCS, CAMERA_PAGE],
  },
  {
    id: "pi-5-camera-cable",
    name: "Standard–Mini camera cable",
    ends: ["csi-22", "csi-15"],
    priceUsd: 1,
    // The Pi 5 launch post (2023) said Camera Module 3 "will all ship with
    // both a standard-to-standard and a 200mm mini-to-standard cable". The
    // documentation today says only that "Our cameras come with the
    // Standard-Standard cable already attached" and sends Pi 5 owners to this
    // cable's product page, and the camera's product page and brief describe
    // only the 15 × 1mm ribbon. So it is listed as sold separately for the
    // Pi camera: at $1, listing a cable the maker may already have is the
    // safer mistake. The RDK X5 Camera RS800W ships with its 15-pin to 22-pin
    // ribbon ("Camera module (with an FFC about 190 mm long)", Switch
    // Science's box contents; the X5's "22-pin same-direction flexible
    // cable").
    inBoxWith: ["rdk-x5-camera-rs800w"],
    sources: [
      CAMERA_DOCS,
      PINOUTS,
      CABLE_PAGE,
      PI5_LAUNCH,
      RDK_X5_CAMERA_BOX,
      RDK_X5_HW_INTRO,
    ],
  },
  {
    id: "rdk-camera-ribbon-22",
    name: "22-pin camera ribbon",
    ends: ["csi-22", "csi-22"],
    // Two ship with the RDK Stereo Camera Module ("2 x 22ピン CSI FFC",
    // Switch Science's box contents), one per socket. It only ships in the
    // box; no listing sells it alone, so it has no price of its own.
    priceUsd: 0,
    inBoxWith: ["rdk-stereo-camera"],
    sources: [RDK_STEREO_BOX, RDK_STEREO_DATASHEET],
  },
  {
    id: "rdk-camera-ribbon-24",
    name: "24-pin camera ribbon",
    ends: ["csi-24", "csi-24"],
    // Ships with the RDK X3 cameras ("24-pin flat cable direct connection",
    // datasheets; the RS800W's drawing shows the 150 mm ribbon, and
    // D-Robotics' product photos show each camera with it). It only ships in
    // the box; no listing sells it alone, so it has no price of its own. The
    // RDK X3 Camera Adapter needs no ribbon: its 24-pin end is a flexible
    // tail that pushes straight into the X3's socket (its sheet's photos), so
    // that link counts as in the adapter's box.
    priceUsd: 0,
    inBoxWith: [
      "rdk-x3-camera-rs400w",
      "rdk-x3-camera-rs800w",
      "rdk-x3-camera-adapter",
    ],
    sources: [
      RDK_X3_RS400W_DATASHEET,
      RDK_X3_RS800W_DATASHEET,
      RDK_X3_CAMERA_ADAPTER,
    ],
  },
  {
    id: "usb-c-lead",
    name: "Attached USB-C lead",
    ends: ["usb-c", "usb-c"],
    // The RDK X5 Power Adapter's cable is fixed to it. It isn't sold on its
    // own, so it has no price of its own. It is the only USB-C cable in the
    // catalog; joining two boards' power sockets with it is a plug-fit
    // warning (ruling R19).
    priceUsd: 0,
    inBoxWith: ["rdk-x5-power-adapter"],
    sources: [RDK_X5_POWER_ADAPTER],
  },
  {
    id: "rdk-x5-poe-mount",
    name: "PoE header mount",
    ends: ["poe-header", "poe-header"],
    // No cable at all: the PoE module's socket sits straight on the X5's
    // header when the module is screwed on (its sheet's installation photo).
    // It comes with the module, so it has no price of its own.
    priceUsd: 0,
    inBoxWith: ["rdk-x5-poe-module"],
    sources: [RDK_X5_POE_MODULE, RDK_X5_SCHEMATIC],
  },
  {
    id: "bus-servo-cable",
    name: "3-pin bus servo cable",
    ends: ["feetech-bus", "feetech-bus"],
    // One comes in the box with every servo (Waveshare's package photo), so
    // each link of a chain, adapter to servo or servo to servo, has its own.
    // Waveshare also sells it: "5264-3PIN Servo Cable (6PCS) … Compatible
    // with ST / SC / CF series servos", $1.99 for six 300 mm cables (SKU
    // 34171), about $0.33 each.
    priceUsd: 0.33,
    inBoxWith: ["sts3215"],
    sources: [STS3215_SPEC, ST3215_PAGE, ST3215_PACK, SERVO_CABLE],
  },
  {
    id: "dc-power-supply-12v-lead",
    name: "Attached DC lead",
    ends: ["dc-6025", "dc-6025"],
    // A wall adapter's lead is part of it, ending in the barrel plug. It
    // isn't sold on its own, so it has no price of its own. Like the
    // USB-C lead, joining two boards' DC jacks with it is a plug-fit warning
    // (ruling R19).
    priceUsd: 0,
    inBoxWith: ["dc-power-supply-12v"],
    sources: [RDK_S100_HW_INTRO, RDK_S100_KIT],
  },
  {
    id: "rdk-s100-camera-board-mount",
    name: "Camera board mount",
    ends: ["s100-camera-b2b", "s100-camera-b2b"],
    // No cable at all: the camera board's J2000 pushes straight onto the
    // S100's J25 ("ensure that the development board and the daughter board
    // remain parallel", assembly instructions) and is screwed down with the
    // support pillars from its accessory kit. It comes with the board, so it
    // has no price of its own.
    priceUsd: 0,
    inBoxWith: ["rdk-s100-camera-board"],
    sources: [
      RDK_S100_CAMERA_BOARD,
      RDK_S100_CAMERA_BOARD_SHEET,
      RDK_S100_HW_INTRO,
    ],
  },
  // Ruling R9. Yahboom's camera ships with one ribbon, 22-pin at the board
  // end and 15-pin at the camera (its shipping list photo), and Yahboom shows
  // that one ribbon on both boards it names: the S100 camera board's MIPI
  // sockets and the RDK X5's. So it is two cable types, one per board socket
  // type, both in the camera's box. It only ships in the box; no listing sells
  // it alone, so it has no price of its own.
  {
    id: "yahboom-camera-ribbon-s100",
    name: "Yahboom 22-pin camera ribbon",
    ends: ["csi-22-s100", "csi-15-mirrored"],
    priceUsd: 0,
    inBoxWith: ["yahboom-imx219-camera"],
    sources: [YAHBOOM_CAMERA, YAHBOOM_SHIPPING_LIST, YAHBOOM_ON_S100],
  },
  {
    id: "yahboom-camera-ribbon-x5",
    name: "Yahboom 22-pin camera ribbon",
    ends: ["csi-22", "csi-15-mirrored"],
    priceUsd: 0,
    inBoxWith: ["yahboom-imx219-camera"],
    sources: [YAHBOOM_CAMERA, YAHBOOM_SHIPPING_LIST, YAHBOOM_ON_X5],
  },
  // Ruling R10: no cable joins the D457's FAKRA C to anything. Its box holds
  // "a GMSL cable" (Intel's FAKRA/GMSL Q&A), "a length of 1000 mm"
  // (librealsense#10984), but no document gives its far end; and the camera
  // board's mini-FAKRA 4-in-1 needs a cable D-Robotics recommends only in its
  // login-gated list. See realsense-d457.ts.
];

// Test-only: cable types that stand in for CABLE_TYPES. Production never sets
// it, so cableTypeFor is the real list alone.
let testCableTypes: CableType[] | null = null;
export function setTestCableTypes(types: CableType[] | null): void {
  testCableTypes = types;
}

/** A cable type by id (for price overrides). */
export function cableTypeById(id: string): CableType | undefined {
  return (testCableTypes ?? CABLE_TYPES).find((c) => c.id === id);
}

/** The cable that joins two port types, whichever way round they are given. */
export function cableTypeFor(a: PortType, b: PortType): CableType | undefined {
  return (testCableTypes ?? CABLE_TYPES).find(
    (c) =>
      (c.ends[0] === a && c.ends[1] === b) ||
      (c.ends[0] === b && c.ends[1] === a),
  );
}

/**
 * Given one port's line pins: the port is a power input. One of its lines
 * powers its part (a board's USB-C power socket) and none gives power out.
 * Only lines that power the whole part count, so a camera's 3.3 V line or an
 * adapter's pass-through line isn't one. A cable between two power inputs
 * carries no power (ruling R19).
 */
export function isPowerInput(lines: PinDef[]): boolean {
  return (
    !lines.some((p) => p.kind === "power-out") &&
    lines.some(
      (p) => p.powersPart && (p.kind === "power-in" || p.kind === "power-rail"),
    )
  );
}

/** The line pins of one port of a part. */
export function portPins(
  def: PartDef,
  settings: SettingValues,
  portId: string,
): PinDef[] {
  return resolvePins(def, settings).filter((p) => p.port?.id === portId);
}

/**
 * One line of a port (its power or ground), as a pin with id
 * "<port id>-<line>". It sits on the bottom edge in group "port"; `extra`
 * adds its figures.
 */
export function portLine(
  portId: string,
  line: string,
  label: string,
  kind: PinDef["kind"],
  extra: Partial<PinDef> = {},
): PinDef {
  return {
    id: `${portId}-${line}`,
    label,
    kind,
    group: "port",
    side: "bottom",
    port: { id: portId, line },
    ...extra,
  };
}
