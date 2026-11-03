import type { Figure, PartDef, PinDef, PortDef } from "../types";

// D-Robotics' own documents. The resource centre
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK X5 readers to the
// rdk_x_doc site, which is built from these source files; the download page
// links the camera's datasheet, and the accessories page names it
// "RDK X5 Camera RS800W", "8M / Rolling Shutter".
const DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const HW_INTRO = `${DOCS}/01_Quick_start/hardware_introduction/rdk_x5.md`;
const DOWNLOADS = `${DOCS}/01_Quick_start/download.md`;
const ACCESSORIES = "https://en.d-robotics.cc/accessories";
const DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20X5%20Camera%20Module.pdf";
// Switch Science, a D-Robotics distributor, lists the box contents: "1 x
// カメラモジュール（長さ約190 mm FFC付き）" (camera module with an FFC about
// 190 mm long) and an acrylic mount.
const BOX = "https://www.switch-science.com/products/10502";
// Kubii, a D-Robotics distributor (en.d-robotics.cc/distributor), sells it as
// "Camera module for RDK X5" (IMX219, 120°, 1.88 mm) at €24.95 incl. VAT.
// Without France's 20% VAT that is €20.79, about $23 at the ECB reference
// rate of 1.1216 USD per euro (2 November 2026).
const PRICE =
  "https://www.kubii.com/en/cameras-sensors/4841-camera-module-for-rdk-x5-3272496324169.html";
const FX =
  "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html";
// Raspberry Pi's power documentation, for the estimate below.
const PI_POWER_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/power-supplies.adoc";

// Estimate. No D-Robotics document gives the camera's current. Raspberry Pi's
// power documentation gives "Camera Module | 250 mA" as the typical draw of
// its camera modules, whose v2 uses the same Sony IMX219 sensor; the same is
// assumed here.
const DRAW: Figure = { value: 250, source: PI_POWER_DOC, estimate: true };

// The datasheet's dimension drawing shows a 15-pin connector on the camera
// (pins 1 to 15) with the ribbon fitted, and the board end is the X5's 22-pin
// socket: "The camera module is connected to the development board via a
// 22-pin same-direction flexible cable" (hardware introduction). The 15-pin
// side is the Raspberry Pi–style layout, 3.3 V on pin 15. "This product is
// intended for use exclusively with the RDK X5" (datasheet).
const PORT: PortDef = {
  id: "cam",
  label: "Camera connector",
  type: "csi-15",
  required: true,
  worksWith: ["rdk-x5"],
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

export const rdkX5CameraRs800w: PartDef = {
  id: "rdk-x5-camera-rs800w",
  name: "RDK X5 Camera RS800W",
  category: "Sensors",
  description:
    "D-Robotics RDK X5 Camera RS800W (RDK X5 Camera Module): an 8-megapixel Sony IMX219 rolling-shutter camera with a 120° fixed-focus lens, made for the RDK X5 only. It comes with a 15-pin to 22-pin ribbon for the X5's camera sockets.",
  keywords: [
    "d-robotics",
    "rdk",
    "horizon",
    "rdk x5",
    "x5",
    "camera",
    "rs800w",
    "imx219",
    "csi",
    "mipi",
  ],
  priceUsd: 23, // Kubii, €24.95 incl. VAT (see PRICE)
  sources: [
    HW_INTRO,
    DOWNLOADS,
    ACCESSORIES,
    DATASHEET,
    BOX,
    PRICE,
    FX,
    PI_POWER_DOC,
  ],
  pins: [line("3v3", "power-in", { drawMa: DRAW, required: true }), line("gnd", "ground")],
  ports: [PORT],
};
