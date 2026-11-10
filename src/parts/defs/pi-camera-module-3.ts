import { portLine } from "../ports";
import type { Figure, PartDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Raspberry Pi's own documentation (the pages on raspberrypi.com are built
// from these source files) and product pages.
const PRODUCT = "https://www.raspberrypi.com/products/camera-module-3/";
const BRIEF =
  "https://datasheets.raspberrypi.com/camera/camera-module-3-product-brief.pdf";
const CM3_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/camera-module-3.adoc";
const INSTALL =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/install.adoc";
const PINOUT =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/pinouts.adoc";
const POWER_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/power-supplies.adoc";

// Estimate. The power doc's table of "typical current draw" for official
// accessories gives "Camera Module | 250 mA". It is printed, but it is a
// typical figure for the camera modules in general, not a worst case for this
// one, so it is marked as an estimate (as the Pi 5's typical board draw is).
// The product page and brief give no current.
const DRAW: Figure = { value: 250, source: POWER_DOC, estimate: true };
// Estimate. The same table's "typical current draw" is already what that
// figure is, and no document for this camera prints an operating current, so
// typical is the same 250 mA (rulings R52).
const TYPICAL: Figure = { value: 250, source: POWER_DOC, estimate: true };

// "All Raspberry Pi cameras use the standard, 15-pin connector" (install
// page), whose pin 15 is the "3.3 V Supply" from the board and pins 1, 4, 7
// and 10 are ground (pinout page). The ribbon is "15 × 1mm FPC" (product
// page, brief).
const PORT: PortDef = {
  id: "cam",
  label: "Camera connector",
  type: "csi-15",
  required: true,
};

export const piCameraModule3: PartDef = {
  id: "pi-camera-module-3",
  name: "Raspberry Pi Camera Module 3",
  category: "Sensors",
  // "Standard, normal field of view (FoV)" is one of the four variants; the
  // standard variants have the infrared filter (Camera Module 3 page).
  description:
    "Raspberry Pi Camera Module 3 with the standard field of view and an infrared filter: a 12-megapixel Sony IMX708 camera with autofocus. It connects by ribbon cable to a board's camera connector; a Raspberry Pi 5 needs the 22-pin to 15-pin camera cable.",
  keywords: [
    "raspberry",
    "pi",
    "rpi",
    "raspberry pi",
    "camera",
    "camera module 3",
    "imx708",
    "autofocus",
    "csi",
    "mipi",
  ],
  // "Available from $25" (product page): the standard field of view variants.
  priceUsd: 25,
  priceCny: estimatedCny(25, "树莓派 摄像头 Camera Module 3"),
  buy: searchBuy("树莓派 摄像头 Camera Module 3"),
  // Simulated frame (the console's camera model). The IMX708 sensor is 4608 x 2592 (12 megapixels, the description), but the usual video mode is 2304 x 1296 at
  // up to 56 fps; the figures are the maker's published video mode, written from memory of the product
  // brief and not re-read, so they are estimates.
  camera: {
    width: { value: 2304, source: BRIEF, estimate: true },
    height: { value: 1296, source: BRIEF, estimate: true },
    fps: { value: 30, source: BRIEF, estimate: true },
    depth: false,
  },
  sources: [PRODUCT, BRIEF, CM3_DOC, INSTALL, PINOUT, POWER_DOC],
  pins: [
    portLine(PORT.id, "3v3", "3V3", "power-in", {
      drawMa: DRAW,
      typicalMa: TYPICAL,
      required: true,
    }),
    portLine(PORT.id, "gnd", "GND", "ground"),
  ],
  ports: [PORT],
};
