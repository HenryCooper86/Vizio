import { portLine } from "../ports";
import {
  CAMERA_DRAW,
  CAMERA_TYPICAL,
  ECB_FX,
  PI_POWER_DOC,
  RDK_ACCESSORIES,
  RDK_X_DOWNLOADS,
} from "../sources";
import type { PartDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// D-Robotics' own documents. The resource centre
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK X3 readers to the
// rdk_x_doc site, which is built from these source files; its download page
// links the camera's datasheet in the "RDK X3 Series" column, and the
// accessories page names it "RDK X3 Camera RS800W", "8M / Rolling Shutter".
// The datasheet's dimension page also draws the ribbon: 150 mm long, 12.5 mm
// wide, blue stiffener at each end.
const DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Module%20RS800w.pdf";
// The accessories page's product photo shows the camera with that ribbon.
const PHOTO = "https://en.d-robotics.cc/_next/static/media/102.54b3cb55.png";
// Kubii, a D-Robotics distributor (en.d-robotics.cc/distributor), sells it as
// "RDK X3 Camera Module RS800W" at €18.95 incl. VAT. Without France's 20% VAT
// that is €15.79, about $18 at the ECB reference rate of 1.1216 USD per euro
// (2 November 2026).
const PRICE =
  "https://www.kubii.com/en/cameras-sensors/4874-rdk-x3-camera-module-rs800w-3272496324305.html";

// "The module connects directly via a 24-pin MIPI CSI interface" and
// "Connection | 24-pin flat cable direct connection" (datasheet). The
// datasheet says "RDK X3 platform"; `rdk-x3-module` in worksWith rests only on
// the download page listing it in the "RDK X3 Series" column, which covers
// the RDK X3 Module (whose CAM1 is a 24-pin FFC socket). The X3 hardware
// introduction doesn't name IMX219 among CAM1's sensors (it lists F37,
// GC4663 and IMX415), so that support is not confirmed. The datasheet asks
// for "5V ±5%", but the RDK X3's 24-pin socket carries only VDD_3V3 (pins 21
// and 23 in its schematic), so the line is the socket's 3.3 V.
const PORT: PortDef = {
  id: "cam",
  label: "Camera connector",
  type: "csi-24",
  required: true,
  worksWith: ["rdk-x3", "rdk-x3-module"],
};

export const rdkX3CameraRs800w: PartDef = {
  id: "rdk-x3-camera-rs800w",
  name: "RDK X3 Camera RS800W",
  category: "Sensors",
  description:
    "D-Robotics RDK X3 Camera RS800W: an 8-megapixel Sony IMX219 rolling-shutter camera with a 77° diagonal fixed-focus lens, for the RDK X3 and the RDK X3 Module's 24-pin CAM1. It comes with a 150 mm 24-pin ribbon.",
  keywords: [
    "d-robotics",
    "rdk",
    "horizon",
    "rdk x3",
    "x3",
    "camera",
    "rs800w",
    "imx219",
    "csi",
    "mipi",
  ],
  priceUsd: 18, // Kubii, €18.95 incl. VAT (see PRICE)
  priceCny: estimatedCny(18, "RDK X3 摄像头 RS800W"),
  buy: searchBuy("RDK X3 摄像头 RS800W"),
  // Simulated frame (the console's camera model). An 8-megapixel Sony IMX219 (the description) is 3280 x 2464 at its full size. The 30 fps is a default, not
  // a printed figure. Estimates.
  camera: {
    width: { value: 3280, source: DATASHEET, estimate: true },
    height: { value: 2464, source: DATASHEET, estimate: true },
    fps: { value: 30, source: DATASHEET, estimate: true },
    depth: false,
  },
  sources: [
    RDK_X_DOWNLOADS,
    RDK_ACCESSORIES,
    DATASHEET,
    PHOTO,
    PRICE,
    ECB_FX,
    PI_POWER_DOC,
  ],
  pins: [
    portLine(PORT.id, "3v3", "3V3", "power-in", {
      // Estimate. No D-Robotics document gives the camera's current. Raspberry
      // Pi's power documentation gives "Camera Module | 250 mA" as the typical
      // draw of its camera modules, whose v2 uses the same Sony IMX219 sensor;
      // the same is assumed here.
      drawMa: CAMERA_DRAW,
      typicalMa: CAMERA_TYPICAL,
      required: true,
    }),
    portLine(PORT.id, "gnd", "GND", "ground"),
  ],
  ports: [PORT],
};
