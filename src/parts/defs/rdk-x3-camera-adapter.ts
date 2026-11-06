import { portLine } from "../ports";
import type { PartDef, PortDef } from "../types";
import { SEARCH_SHOP, searchUrl } from "../shops";

// D-Robotics' own documents. The resource centre
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK X3 readers to the
// rdk_x_doc site, which is built from these source files; its download page
// links the adapter's sheet in the "RDK X3 Series" column ("Camera adapter
// board circuit schematics and connection instructions", though the sheet
// itself has only the description, the drawing and the warnings).
const DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const DOWNLOADS = `${DOCS}/01_Quick_start/download.md`;
// The X3 accessory list: "Camera Adapter Board | For use with Waveshare
// cameras, 15pin to 24pin adapter", linking Waveshare's X3 Pi CSI Adapter.
const X3_ACCESSORIES = `${DOCS}/07_Advanced_development/01_hardware_development/rdk_x3/accessory.md`;
// The accessories page: "RDK X3 Camera Adapter", "24PIN to 15PIN". Its
// product photo shows the boxed adapter alone, with no ribbon.
const ACCESSORIES = "https://en.d-robotics.cc/accessories";
const PHOTO = "https://en.d-robotics.cc/_next/static/media/103.2767f207.png";
// The adapter's sheet (V1.1.0, 2025-07), in English and Chinese.
const SHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Adapter.pdf";
const SHEET_CN =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x3/RDK%20X3%20Camera%20Adapter.pdf";
// The RDK X3's I/O schematic, for the 24-pin socket the tail plugs into.
const X3_SCHEMATIC =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x3/RDK_X3_2.0_IO_Schematics.pdf";
// Raspberry Pi's camera pinouts: the standard 15-pin connector's pin 15 is the
// "3.3 V Supply" and pins 1, 4, 7 and 10 are ground.
const PI_PINOUTS =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/pinouts.adoc";
// D-Robotics publishes no price. Waveshare, whose board the X3 accessory list
// links, sells it as "CSI Adapter for RDK X3 Development Board, 24PIN To
// 15PIN CSI Adapter Board" (SKU 23363) at $3.99, with "FFC cable … NOT
// included". Its drawing has the same 12.42, 32.87 and 23.88 mm as
// D-Robotics' sheet. Switch Science sells D-Robotics' own board (DROBOTICS-
// RDK-X3-CAM-ADAPTER) for ¥770 incl. tax, "1 x" the adapter in the box.
const PRICE = "https://www.waveshare.com/x3-pi-csi-adapter.htm";
const SWITCH_SCIENCE =
  "https://www.switch-science.com/collections/d-robotics/products/9839";

// The sheet: "RDK X3 Camera Adapter is designed for compatibility with the
// D-Robotics RDK X3 platform" ("转接板专为 D-Robotics RDK X3 平台设计",
// Chinese sheet), and it "converts the native CSI interface of the RDK X3
// into a 15-pin, 2-lane CSI interface, enabling seamless integration with
// popular Raspberry Pi-compatible camera modules such as the OV5647, IMX219,
// and IMX477" ("15-PIN、2 通道的标准 CSI 接口", a standard CSI interface, in
// the Chinese sheet). Its drawing labels the two ends "24PIN" and "15PIN";
// the photos show the 24PIN end as a flexible tail with gold contacts (pins 1
// to 24) that pushes straight into the RDK X3's 24-pin socket, and the 15PIN
// end as an FPC socket (pins 1 to 15) for the camera's own ribbon. "This
// product is intended for use exclusively with the RDK X[3]" ("此产品只能与
// RDK X3 配合使用", "can only be used with the RDK X3", Chinese sheet).
// "Platform" could be read as the whole RDK X3 series, but the warning names
// the board, and it is the stricter of the two, so the 24PIN tail works with
// the RDK X3 only. The RDK X3 Module doesn't need the adapter for these
// cameras: its CAM0 and CAM2 are 15-pin sockets already (rdk-x3-module.ts).
//
// The tail is a cable that is part of the adapter: it is modelled as a 24-pin
// port joined to the X3 by the 24-pin camera ribbon, which counts as in the
// adapter's box (ports.ts).
const PORTS: PortDef[] = [
  {
    id: "csi24",
    label: "24PIN",
    type: "csi-24",
    required: true,
    worksWith: ["rdk-x3"],
  },
  { id: "csi15", label: "15PIN", type: "csi-15", required: true },
];

// No pinout or schematic of the adapter is published. The 24PIN tail meets
// the RDK X3 socket's pins, whose only supply is VDD_3V3 (pins 21 and 23) with
// ground on 3, 6, 9, 11 and 20 (X3_SCHEMATIC). The 15PIN side is the standard
// Raspberry Pi connector, whose camera takes its 3.3 V on pin 15 (PI_PINOUTS).
// The 3.3 V the camera needs can only come from the X3's 3.3 V, so the 3V3
// lines are tied through, as are the grounds. The 3V3 lines are plain
// pass-throughs: power-in with no draw, so the adapter adds nothing to the
// X3's camera budget and is never asked for power of its own.
const [p24, p15] = PORTS;

export const rdkX3CameraAdapter: PartDef = {
  id: "rdk-x3-camera-adapter",
  name: "RDK X3 Camera Adapter",
  category: "Helpers",
  description:
    "D-Robotics RDK X3 Camera Adapter (sheet V1.1.0; Waveshare sells the same board as the X3 Pi CSI Adapter): its 24-pin flexible tail plugs into the RDK X3's camera socket, and its 15-pin socket takes a Raspberry Pi–style camera's ribbon (2 lanes). No ribbon comes with it.",
  keywords: [
    "d-robotics",
    "rdk",
    "horizon",
    "rdk x3",
    "x3",
    "camera",
    "adapter",
    "15-pin",
    "24-pin",
    "csi",
    "mipi",
  ],
  priceUsd: 4, // Waveshare, $3.99 (see PRICE)
  // Estimate: no Chinese listing could be read (JD search hits a risk-check page, Taobao/Tmall block automated reading, the maker pages show no ¥ price), so
  // this is priceUsd x 7.1 CNY/USD (a round assumed rate, not looked up), rounded; see ruling R62. The source is the JD search for the part.
  priceCny: {
    value: 28,
    source: searchUrl("RDK X3 摄像头转接板"),
    checked: "2026-11-06",
    estimate: true,
  },
  buy: { url: searchUrl("RDK X3 摄像头转接板"), shop: SEARCH_SHOP },
  sources: [
    DOWNLOADS,
    X3_ACCESSORIES,
    ACCESSORIES,
    PHOTO,
    SHEET,
    SHEET_CN,
    X3_SCHEMATIC,
    PI_PINOUTS,
    PRICE,
    SWITCH_SCIENCE,
  ],
  ties: [
    ["csi24-3v3", "csi15-3v3"],
    ["csi24-gnd", "csi15-gnd"],
  ],
  pins: [
    portLine(p24.id, "3v3", `${p24.label} 3V3`, "power-in"),
    portLine(p24.id, "gnd", `${p24.label} GND`, "ground"),
    portLine(p15.id, "3v3", `${p15.label} 3V3`, "power-in"),
    portLine(p15.id, "gnd", `${p15.label} GND`, "ground"),
  ],
  ports: PORTS,
};
