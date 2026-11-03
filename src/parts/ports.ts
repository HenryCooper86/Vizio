// Ports are sockets a cable plugs into (camera ribbons, USB-C). Ports never
// connect to pins; a cable joins two ports of matching types.

import {
  resolvePins,
  type PartDef,
  type PinDef,
  type SettingValues,
} from "./types";

export type PortType = "usb-c" | "csi-15" | "csi-22" | "csi-24";

// In Raspberry Pi's documentation: "No USB-C port on a Raspberry Pi can be
// used to connect a monitor" (getting-started page), and the "15-pin" and
// "22-pin Camera Serial Interface (CSI) connector" (PINOUTS). D-Robotics'
// RDK X3 has a "MIPI CSI camera interface" on a 24-pin FPC connector
// (AFC01-S24FCA-00), and sells a camera adapter that "converts the native CSI
// interface of the RDK X3 into a 15-pin, 2-lane CSI interface" (see rdk-x3.ts).
export const PORT_TYPE_LABEL: Record<PortType, string> = {
  "usb-c": "USB-C port",
  "csi-15": "15-pin CSI camera connector",
  "csi-22": "22-pin CSI camera connector",
  "csi-24": "24-pin CSI camera connector",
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

export const CABLE_TYPES: CableType[] = [
  {
    id: "pi-camera-ribbon",
    name: "15-pin camera ribbon",
    ends: ["csi-15", "csi-15"],
    // It ships with the camera; Raspberry Pi's camera cable page offers only
    // Standard–Mini cables. The price shown is the 200 mm Standard–Mini
    // cable's, the nearest official price, for designs where neither end came
    // with one.
    priceUsd: 1,
    inBoxWith: ["pi-camera-module-3"],
    sources: [CAMERA_DOCS, CAMERA_PAGE, PI5_LAUNCH],
  },
  {
    id: "pi-5-camera-cable",
    name: "Camera cable for Pi 5 (22-pin to 15-pin)",
    ends: ["csi-22", "csi-15"],
    priceUsd: 1,
    // The Pi 5 launch post (2023) said Camera Module 3 "will all ship with
    // both a standard-to-standard and a 200mm mini-to-standard cable". The
    // documentation today says only that "Our cameras come with the
    // Standard-Standard cable already attached" and sends Pi 5 owners to this
    // cable's product page, and the camera's product page and brief describe
    // only the 15 × 1mm ribbon. So it is listed as sold separately: at $1,
    // listing a cable the maker may already have is the safer mistake.
    inBoxWith: [],
    sources: [CAMERA_DOCS, PINOUTS, CABLE_PAGE, PI5_LAUNCH],
  },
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

/** The line pins of one port of a part. */
export function portPins(
  def: PartDef,
  settings: SettingValues,
  portId: string,
): PinDef[] {
  return resolvePins(def, settings).filter((p) => p.port?.id === portId);
}
