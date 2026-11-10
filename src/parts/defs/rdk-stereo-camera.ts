import { portLine } from "../ports";
import {
  CAMERA_DRAW,
  CAMERA_TYPICAL,
  PI_POWER_DOC,
  RDK_ACCESSORIES,
  RDK_X_DOCS,
  RDK_X_DOWNLOADS,
} from "../sources";
import type { PartDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// D-Robotics' own documents. The resource centre
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK X5 readers to the
// rdk_x_doc site, which is built from these source files; its accessory list
// gives "RDK Stereo Camera Module | SmartSens SC230AI, 1/2.8-inch CMOS,
// rolling shutter, 2MP", and the download page links the datasheet.
const ACCESSORY_LIST = `${RDK_X_DOCS}/01_Quick_start/accessory.md`;
const HW_INTRO = `${RDK_X_DOCS}/01_Quick_start/hardware_introduction/rdk_x5.md`;
const DATASHEET =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20Stereo%20Camera%20Module.pdf";
// Switch Science, a D-Robotics distributor, lists the box contents: "1 x
// ステレオカメラモジュール" and "2 x 22ピン CSI FFC" (two 22-pin CSI ribbons).
const BOX = "https://www.switch-science.com/products/10503";
// Waveshare, a D-Robotics distributor, lists it (SKU 29052, Part No. "RDK
// Stereo Camera Module") at $39.99, marked discontinued in favour of the
// GS130W.
const PRICE =
  "https://www.waveshare.com/product/ai/boards-kits/d-robotics/rdk-stereo-camera-module.htm";

// "Interface | Dual 22-pin MIPI CSI": the datasheet drawing shows two
// "0.5mm-22pin" sockets, J1 and J2, one per sensor, and the RDK X5 "provides
// two MIPI CSI interfaces … for connecting up to two MIPI cameras, including
// stereo cameras" (hardware introduction). "This product is intended for use
// exclusively with the RDK X5" (datasheet).
const PORTS: PortDef[] = ["J1", "J2"].map((label) => ({
  id: label.toLowerCase(),
  label,
  type: "csi-22",
  required: true,
  worksWith: ["rdk-x5"],
}));

export const rdkStereoCamera: PartDef = {
  id: "rdk-stereo-camera",
  name: "RDK Stereo Camera Module",
  category: "Sensors",
  description:
    "D-Robotics RDK Stereo Camera Module (the SC230AI model, not the GS130W): two synchronised 2-megapixel SmartSens SC230AI rolling-shutter cameras with 178° diagonal lenses, made for the RDK X5 only. It takes both X5 camera sockets and comes with two 22-pin ribbons.",
  keywords: [
    "d-robotics",
    "rdk",
    "horizon",
    "rdk x5",
    "x5",
    "camera",
    "stereo",
    "depth",
    "binocular",
    "sc230ai",
    "csi",
    "mipi",
  ],
  priceUsd: 40, // Waveshare, $39.99 (see PRICE)
  priceCny: estimatedCny(40, "RDK 双目摄像头模组 立体相机"),
  buy: searchBuy("RDK 双目摄像头模组 立体相机"),
  // Simulated frame (the console's camera model). The SC230AI is a 2-megapixel sensor (the description): 1920 x 1080. The 30 fps is a default, not a printed
  // figure; the frame is one eye of the pair, with depth from the pair. Estimates.
  camera: {
    width: { value: 1920, source: DATASHEET, estimate: true },
    height: { value: 1080, source: DATASHEET, estimate: true },
    fps: { value: 30, source: DATASHEET, estimate: true },
    depth: true,
  },
  sources: [
    ACCESSORY_LIST,
    HW_INTRO,
    RDK_X_DOWNLOADS,
    RDK_ACCESSORIES,
    DATASHEET,
    BOX,
    PRICE,
    PI_POWER_DOC,
  ],
  pins: PORTS.flatMap((p) => [
    portLine(p.id, "3v3", `${p.label} 3V3`, "power-in", {
      // Estimate. No D-Robotics document gives the module's current, or says
      // how it is fed from its two sockets. Raspberry Pi's "Camera Module | 250
      // mA" typical draw is assumed for each of the two sensors, one per
      // socket.
      drawMa: CAMERA_DRAW,
      typicalMa: CAMERA_TYPICAL,
      required: true,
    }),
    portLine(p.id, "gnd", `${p.label} GND`, "ground"),
  ]),
  ports: PORTS,
};
