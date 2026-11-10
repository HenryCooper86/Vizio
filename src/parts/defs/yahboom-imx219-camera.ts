import { portLine } from "../ports";
import { CAMERA_DRAW, CAMERA_TYPICAL, PI_POWER_DOC } from "../sources";
import type { PartDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Ruling R9. The RDK S100 Camera Expansion Board's camera table lists
// "IMX219 Camera (Raspberry Pi 5 compatible) | J2200 / J2201 | lpwm | Yahboom
// 1.8V / Waveshare 3.3V" and marks neither as the default. Yahboom's is the
// one whose maker documents the S100.
const BOARD_PAGE =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/01_Quick_start/01_hardware_introduction/01_rdk_s100/02_rdk_s100_camera_expansion_board/01_rdk_s100_camera_expansion_board.md";
// Yahboom's store page, "RDK MIPI HD Camera Module With 77° /120° /160° FOV":
// "Customized for the RDK X5 board, support RDK S100(P)/S600, with optimized
// MIPI pin layout for easy plug-and-play connectivity", "Equipped with the
// IMX219 image sensor", "uses a 22-pin FPC flexible cable". The 77° camera is
// $17.99 (120° $19.99, 160° $21.99).
const STORE = "https://www.yahboom.store/products/rdk-x5-camera";
// The store page's photos: "Camera Interface Description" (the socket's line
// sequence), "MIPI HD Camera 77°" (its specification), the shipping list, and
// the camera on the RDK X5 and on the S100 camera board.
const PINOUT =
  "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDKX5MIPIHDCamera_6.jpg";
const SPEC_77 =
  "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDKX5MIPIHDCamera_7.jpg";
const SHIPPING_LIST =
  "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDKX5MIPIHDCamera_10.jpg";
const ON_X5 =
  "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDKX5MIPIHDCamera_12.jpg";
const ON_S100 =
  "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDK_MIPI_HD_camera_5.jpg";

// The camera's own socket has 15 lines: "1 | 3.3 ~ 5V", "2 | SDA",
// "3 | SCL", "4 | LED", "5 | LDO-PW", GND on 6, 9, 12 and 15, and the two
// lanes and clock between (Camera Interface Description). That is the
// Raspberry Pi 15-pin socket numbered from the other end (pin n here is the
// Pi's pin 16 − n), not a different socket, so it is `csi-15` (ruling R11).
// Its 22-pin to 15-pin ribbon comes with it and fits the camera board's MIPI
// sockets and the RDK X5's (the Standard–Mini camera cable, ports.ts).
//
// worksWith names the boards Yahboom lists that are in the catalog. Only a
// board at the other end of the ribbon is checked against it (ruling R16), so
// on the camera board the plug fit alone decides. The S100 itself has no
// camera socket: listing it makes a camera cabled straight to the S100's J25
// get "Put the RDK S100 Camera Expansion Board between them".
//
// The module's 1.8 V I/O is set on the camera board's SW2201, which Vizio
// leaves out (ruling R7). Its supply is the board's 3.3 V on pin 1.
const PORT: PortDef = {
  id: "cam",
  label: "Camera connector",
  type: "csi-15",
  required: true,
  worksWith: ["rdk-x5", "rdk-s100"],
};

export const yahboomImx219Camera: PartDef = {
  id: "yahboom-imx219-camera",
  name: "Yahboom IMX219 Camera",
  category: "Sensors",
  description:
    "Yahboom RDK MIPI HD Camera Module, 77° version: an 8-megapixel Sony IMX219 camera made for the D-Robotics RDK X5 and RDK S100. On the S100 it plugs into the RDK S100 Camera Expansion Board's MIPI sockets (set the board's SW2201 to 1.8 V). It comes with its 22-pin ribbon; 120° and 160° versions are also sold.",
  keywords: [
    "yahboom",
    "imx219",
    "camera",
    "mipi",
    "csi",
    "rdk",
    "rdk x5",
    "x5",
    "rdk s100",
    "s100",
  ],
  priceUsd: 18, // Yahboom, $17.99 for the 77° camera (see STORE)
  priceCny: estimatedCny(18, "亚博智能 IMX219 摄像头 77度"),
  buy: searchBuy("亚博智能 IMX219 摄像头 77度"),
  // Simulated frame (the console's camera model). An 8-megapixel Sony IMX219 (the description) is 3280 x 2464 at its full size. The 30 fps is a default, not
  // a printed figure. Estimates.
  camera: {
    width: { value: 3280, source: BOARD_PAGE, estimate: true },
    height: { value: 2464, source: BOARD_PAGE, estimate: true },
    fps: { value: 30, source: BOARD_PAGE, estimate: true },
    depth: false,
  },
  sources: [
    BOARD_PAGE,
    STORE,
    PINOUT,
    SPEC_77,
    SHIPPING_LIST,
    ON_X5,
    ON_S100,
    PI_POWER_DOC,
  ],
  pins: [
    portLine(PORT.id, "3v3", "3V3", "power-in", {
      // Estimate. Yahboom gives no current. Raspberry Pi's power documentation
      // gives "Camera Module | 250 mA" as the typical draw of its camera
      // modules, whose v2 uses the same Sony IMX219 sensor; the same is assumed
      // here, as for the RDK X5 Camera RS800W.
      drawMa: CAMERA_DRAW,
      typicalMa: CAMERA_TYPICAL,
      required: true,
    }),
    portLine(PORT.id, "gnd", "GND", "ground"),
  ],
  ports: [PORT],
};
