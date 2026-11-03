import type { Figure, PartDef, PinDef, PortDef } from "../types";

// D-Robotics' own documents. The resource centre
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK X3 readers to the
// rdk_x_doc site, which is built from these source files; its download page
// links the camera's datasheet in the "RDK X3 Series" column, and the
// accessories page names it "RDK X3 Camera RS400W", "4M / Rolling Shutter".
const DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const HW_INTRO = `${DOCS}/01_Quick_start/hardware_introduction/rdk_x3.md`;
const DOWNLOADS = `${DOCS}/01_Quick_start/download.md`;
const ACCESSORIES = "https://en.d-robotics.cc/accessories";
const DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Module%20RS400w.pdf";
// The accessories page's product photo shows the camera with its ribbon in
// front of its "RDK X3 Camera Module" box.
const PHOTO = "https://en.d-robotics.cc/_next/static/media/101.42e01983.png";
// Kubii, a D-Robotics distributor (en.d-robotics.cc/distributor), sells it as
// "RDK X3 Camera Module RS400W" at a regular €14.95 incl. VAT (€11.96 on
// offer). Without France's 20% VAT that is €12.46, about $14 at the ECB
// reference rate of 1.1216 USD per euro (2 November 2026).
const PRICE =
  "https://www.kubii.com/en/cameras-sensors/4873-rdk-x3-camera-module-rs400w-3272496324299.html";
const FX =
  "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html";
// Raspberry Pi's power documentation, for the estimate below.
const PI_POWER_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/power-supplies.adoc";

// Estimate. No D-Robotics document gives the camera's current; Raspberry Pi's
// "Camera Module | 250 mA" typical draw is assumed for this module too.
const DRAW: Figure = { value: 250, source: PI_POWER_DOC, estimate: true };

// "Connection | 24-pin flat cable direct connection" and the drawing's
// "0.5间距24p" (0.5 mm pitch, 24 pins) connector, pins #1 to #24 (datasheet).
// It is "specially optimized for the RDK X3 platform" (datasheet), listed for
// the "RDK X3 Series" (download page), and the RDK X3 Module's "CAM 1
// (Interface 11), using a 24-pin FFC connector, supports … GC4663", with the
// same H:104 V:70 D:113 lens (hardware introduction). The datasheet asks for
// "5V ±5%", but the RDK X3's 24-pin socket carries only VDD_3V3 (pins 21 and
// 23 in its schematic), so the line is the socket's 3.3 V.
const PORT: PortDef = {
  id: "cam",
  label: "Camera connector",
  type: "csi-24",
  required: true,
  worksWith: ["rdk-x3", "rdk-x3-module"],
};

const line = (
  name: string,
  kind: PinDef["kind"],
  extra: Partial<PinDef> = {},
): PinDef => ({
  id: `${PORT.id}-${name}`,
  label: name.toUpperCase(),
  kind,
  group: "port",
  side: "bottom",
  port: { id: PORT.id, line: name },
  ...extra,
});

export const rdkX3CameraRs400w: PartDef = {
  id: "rdk-x3-camera-rs400w",
  name: "RDK X3 Camera RS400W",
  category: "Sensors",
  description:
    "D-Robotics RDK X3 Camera RS400W: a 4-megapixel GC4663 rolling-shutter camera (2560×1440 at 60 FPS) with a 113° diagonal lens, for the RDK X3 and the RDK X3 Module's 24-pin CAM1. It comes with a 24-pin ribbon.",
  keywords: [
    "d-robotics",
    "rdk",
    "horizon",
    "rdk x3",
    "x3",
    "camera",
    "rs400w",
    "gc4663",
    "csi",
    "mipi",
  ],
  priceUsd: 14, // Kubii, €14.95 incl. VAT (see PRICE)
  sources: [
    HW_INTRO,
    DOWNLOADS,
    ACCESSORIES,
    DATASHEET,
    PHOTO,
    PRICE,
    FX,
    PI_POWER_DOC,
  ],
  pins: [line("3v3", "power-in", { drawMa: DRAW, required: true }), line("gnd", "ground")],
  ports: [PORT],
};
