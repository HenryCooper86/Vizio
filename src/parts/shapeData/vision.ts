import type { Feature, Finish, PartShape } from "../shapes";

const S100 = "https://archive.d-robotics.cc/downloads/hardware/rdk_s100/rdk_s100/d_robotics_rdk_s100_board_en_v1_2.pdf";
const S100_CAMERA = "https://archive.d-robotics.cc/downloads/hardware/rdk_s100/rdk_s100_camera_expansion_board/d_robotics_rdk_s100_camera_expansion_board_en_v1_1.pdf";
const STEREO = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20Stereo%20Camera%20Module.pdf";
const X3 = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3.pdf";
const X3_ADAPTER = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Adapter.pdf";
const RS400W = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Module%20RS400w.pdf";
const RS800W = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Module%20RS800w.pdf";
const X3_MD = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3_module/RDK%20X3%20MD.pdf";
const CARRIER_SIZE = "https://www.waveshare.com/rdk-x3-md-carrier-board.htm";
const POE = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20X5%20PoE%20Module.pdf";
const D457 = "https://realsenseai.com/wp-content/uploads/2025/08/RealSense-D457-Datasheet-Aug_2025.pdf";
const IMX219 = "https://cdn.shopify.com/s/files/1/0066/9686/1780/files/RDKX5MIPIHDCamera_7.jpg";

type Socket = NonNullable<Extract<Feature, { kind: "box" }>["socket"]>;
type Holes = NonNullable<Extract<Feature, { kind: "pcb" }>["holes"]>;
type Outline = NonNullable<Extract<Feature, { kind: "pcb" }>["outline"]>;

// Manufacturer top views establish the component layout. Unless explicitly dimensioned,
// PCB thickness, housing/pad dimensions, and component positions and heights are estimates
// scaled from the drawings and photos. The nominal envelope is in mm.
function pcb(source: string, w: number, d: number, t: number, finish: Finish, holes?: Holes, outline?: Outline): Feature {
  return { kind: "pcb", x: 0, y: 0, w, d, t, finish, holes, outline, source, estimate: true };
}

function box(source: string, x: number, y: number, z: number, w: number, d: number, h: number, finish: Finish, label?: string, socket?: Socket): Feature {
  return { kind: "box", x, y, z, w, d, h, finish, label, socket, source, estimate: true };
}

function can(source: string, x: number, y: number, z: number, diameter: number, h: number, finish: Finish, axis: "x" | "y" | "z" = "z"): Feature {
  return { kind: "cylinder", x, y, z, diameter, h, finish, axis, source, estimate: true };
}

function glass(source: string, x: number, y: number, z: number, diameter: number, h: number, axis: "y" | "z" = "z"): Feature {
  return { kind: "cylinder", x, y, z, diameter, h, finish: "black", cap: "glass", axis, source, estimate: true };
}

function header(source: string, x: number, y: number, z: number, pins: number, rows: number, along: "x" | "y" = "x"): Feature {
  return { kind: "header", x, y, z, pins, rows, pitch: 2.54, along, style: "male-up", source, estimate: true };
}

function chip(source: string, x: number, y: number, z: number, w: number, d: number, label: string): Feature {
  return box(source, x, y, z, w, d, 1.15, "black", label);
}

function silk(source: string, x: number, y: number, z: number, w: number, text: string): Feature {
  return { kind: "text", x, y, z, w, text, finish: "white", source, estimate: true };
}

function led(source: string, x: number, y: number, z: number, colour: "red" | "green" | "blue", pin?: "power"): Feature {
  return { kind: "led", x, y, z, size: 1.3, colour, pin, source, estimate: true };
}

function fins(source: string, x: number, y: number, z: number, w: number, d: number, h: number, count: number): Feature {
  return { kind: "fins", x, y, z, w, d, h, fins: count, finish: "black", source, estimate: true };
}

// The two-tone FPC socket is a cream housing with its dark edge latch.
function fpc(source: string, x: number, y: number, z: number, w: number, d: number, label: string): Feature[] {
  const alongX = w > d;
  return [
    box(source, x, y, z, w, d, 1.9, "white", label),
    box(source, x, y, z + 1.9, alongX ? w : w * 0.27, alongX ? d * 0.24 : d, 0.45, "black"),
  ];
}

function lens(source: string, x: number, y: number, z: number, base: number, barrel: number, top: number, height: number): Feature[] {
  const holder = height * 0.42;
  const neck = height * 0.26;
  const rim = height * 0.32 - 0.18;
  return [
    box(source, x - base / 2, y - base / 2, z, base, base, holder, "black"),
    can(source, x, y, z + holder, barrel, neck, "grey"),
    can(source, x, y, z + holder + neck, top, rim, "black"),
    glass(source, x, y, z + height - 0.18, top * 0.74, 0.18),
  ];
}

// Seven swept blades inside the PoE HAT's open fan aperture. Blade contour
// and thickness are illustrative, scaled from the top-down photo.
function poeRotor(): Feature[] {
  return Array.from({ length: 7 }, (_, index) => {
    const angle = (index * 2 * Math.PI) / 7;
    const outline: Outline = [[6.4, -1.3], [8.8, -2.1], [12.3, -3], [12.1, 0.7], [9.1, 2.4], [6.8, 2]].map(([x, y]) => [
      39 + x * Math.cos(angle) - y * Math.sin(angle),
      30 + x * Math.sin(angle) + y * Math.cos(angle),
    ]);
    return { kind: "plate", source: POE, estimate: true, outline, z: 0, h: 1, finish: "grey" };
  });
}

export const VISION_SHAPES: Record<string, PartShape> = {
  // S100 datasheet pp. 3–4: the 120 × 120 mainboard, with the cooler seen on
  // the cover. The 52.4 mm figure includes the kit's external acrylic.
  "rdk-s100": {
    size: { w: 120, d: 120, h: 35, source: S100, estimate: true },
    features: [
      pcb(S100, 120, 120, 1.8, "pcb-black", [[3.8, 3.8, 3.4], [116.2, 3.8, 3.4], [3.8, 116.2, 3.4], [116.2, 116.2, 3.4], [61.8, 116.2, 3.4], [89.7, 116.2, 3.4], [89.7, 38.5, 3.4], [21.7, 33, 3.4], [21.7, 107.5, 3.3], [3.8, 71, 3.4]]),
      box(S100, 27.5, 43, 2.9, 65, 65, 1.6, "pcb-green"),
      box(S100, 25, 41, 4.5, 70, 69, 2.8, "black"),
      fins(S100, 25, 41, 7.3, 18, 69, 25, 24),
      fins(S100, 77, 41, 7.3, 18, 69, 25, 24),
      fins(S100, 43, 41, 7.3, 34, 17, 25, 6),
      fins(S100, 43, 92, 7.3, 34, 18, 25, 6),
      box(S100, 43, 58, 21, 34, 34, 6, "black"),
      can(S100, 60, 75, 27, 31, 1.5, "grey"),
      can(S100, 60, 75, 28.5, 26, 1.3, "black"),
      can(S100, 60, 75, 29.8, 15, 3.1, "grey"),
      ...[[45, 60], [75, 60], [45, 90], [75, 90]].map(([x, y]) => can(S100, x, y, 27, 3.4, 1.2, "metal")),
      box(S100, 8.5, 0, 1.8, 10.5, 12, 10, "metal", "DC", "barrel"),
      box(S100, 21.5, 0, 1.8, 4.4, 12, 9, "metal", "USB-C", "single"),
      box(S100, 31, 0, 1.8, 6.5, 21, 15, "metal", "HDMI", "single"),
      box(S100, 42.2, 0, 1.8, 14.2, 17, 15.5, "metal", "USB 3", "stacked"),
      box(S100, 61.7, 0, 1.8, 14.2, 17, 15.5, "metal", "USB 3", "stacked"),
      box(S100, 77.8, 0, 1.8, 15.9, 21, 13.8, "metal", "GbE", "ethernet"),
      box(S100, 96.4, 0, 1.8, 15.9, 21, 13.8, "metal", "GbE", "ethernet"),
      header(S100, 8, 115, 1.8, 20, 2),
      header(S100, 66.5, 115, 1.8, 8, 2),
      box(S100, 113.2, 79.5, 1.8, 5.1, 27.5, 2.7, "black", "MCU expansion"),
      box(S100, 95.5, 38, 1.8, 22, 6.4, 4.3, "black", "M.2 Key E"),
      ...[[28, 28], [45, 28], [63, 28], [97, 77], [97, 94], [17, 47], [17, 57], [17, 67], [17, 78], [17, 88]].map(([x, y]) => chip(S100, x, y, 1.8, 7, 7.8, "")),
      ...[19, 31, 41, 49].map((y) => box(S100, 0.5, y, 1.8, 4.1, 5.2, 2.8, "black")),
      box(S100, 1, 96, 1.8, 4.5, 10, 3.1, "white", "FAN"),
      led(S100, 4, 91, 1.8, "green", "power"),
      silk(S100, 29, 19, 1.8, 24, "RDK S100"),
    ],
  },

  // S100 expansion drawing: 82 × 66 PCB, with approximately 10 mm of
  // connector overhang below the edge. The overall depth includes that plug.
  "rdk-s100-camera-board": {
    size: { w: 82, d: 76, h: 13, source: S100_CAMERA, estimate: true },
    features: [
      pcb(S100_CAMERA, 82, 66, 1.6, "pcb-black", [[3.5, 3.5, 3.5], [78, 3.5, 3.5], [3.5, 36.7, 3], [78, 36.7, 3], [40.25, 18.8, 3]]),
      box(S100_CAMERA, 17, 60, 1.6, 27, 4.9, 3.6, "black", "100-PIN"),
      box(S100_CAMERA, 18, 61, 5.2, 25, 0.5, 0.2, "gold"),
      box(S100_CAMERA, 18, 63.6, 5.2, 25, 0.5, 0.2, "gold"),
      box(S100_CAMERA, 10, 0, 1.6, 9, 14, 10.2, "black", "12 V", "barrel"),
      box(S100_CAMERA, 23, 0, 1.6, 11.5, 13, 9, "metal"),
      box(S100_CAMERA, 22.4, -10, 1.6, 12.5, 12.8, 10.5, "blue", "Mini FAKRA"),
      ...[[25.5, 3.9], [31.5, 3.9], [25.5, 8.4], [31.5, 8.4]].flatMap(([x, z]) => [
        can(S100_CAMERA, x, -10.4, z - 1.4, 2.8, 0.6, "black", "y"),
        can(S100_CAMERA, x, -10.55, z - 0.42, 0.84, 0.6, "gold", "y"),
      ]),
      ...fpc(S100_CAMERA, 38, 0.5, 1.6, 15.5, 6, "CSI 1"),
      ...fpc(S100_CAMERA, 57, 0.5, 1.6, 15.5, 6, "CSI 2"),
      ...[72, 77].flatMap((x) => [
        box(S100_CAMERA, x, 10, 1.6, 3.3, 6, 2.8, "black"),
        box(S100_CAMERA, x + 0.9, 11.3, 4.4, 1.8, 1.9, 0.4, "white"),
      ]),
      led(S100_CAMERA, 4, 13.5, 1.6, "green", "power"),
      silk(S100_CAMERA, 16, 24, 1.6, 42, "CAMERA EXPANSION BOARD"),
      ...[[4, 15], [4, 20], [7, 51], [8, 57], [15, 32], [31, 26], [49, 27], [73, 17]].map(([x, y]) => box(S100_CAMERA, x, y, 1.6, 2.5, 1.5, 0.75, "beige")),
    ],
  },

  // The stereo dimensional drawing gives the 107 × 35 outline, 70 mm
  // baseline and Ø14.6 barrels. Lens glass diameter and base heights are illustrative.
  "rdk-stereo-camera": {
    size: { w: 107, d: 35, h: 17.7, source: STEREO, estimate: true },
    features: [
      pcb(STEREO, 107, 35, 1.12, "pcb-black", [[3.5, 2.9, 2.2], [20.5, 2.9, 2.2], [36.5, 2.9, 2.2], [70.5, 2.9, 2.2], [86.5, 2.9, 2.2], [103.5, 2.9, 2.2], [3.5, 32.1, 2.2], [20.5, 32.1, 2.2], [36.5, 32.1, 2.2], [70.5, 32.1, 2.2], [86.5, 32.1, 2.2], [103.5, 32.1, 2.2], [8, 7.5, 2.1], [99, 7.5, 2.1], [8, 27.5, 2.1], [99, 27.5, 2.1]]),
      ...lens(STEREO, 18.5, 17.5, 1.12, 14.2, 11, 14.6, 16.51),
      ...lens(STEREO, 88.5, 17.5, 1.12, 14.2, 11, 14.6, 16.51),
      ...fpc(STEREO, 35, 0, 1.12, 16.7, 4.7, "LEFT CSI"),
      ...fpc(STEREO, 53.4, 0, 1.12, 16.7, 4.7, "RIGHT CSI"),
      silk(STEREO, 37, 20, 1.12, 34, "RDK STEREO CAMERA"),
    ],
  },

  // X3 v2 in the datasheet drawing's frame, with I/O on its east and south edges.
  "rdk-x3": {
    size: { w: 85, d: 56, h: 20, source: X3 },
    features: [
      pcb(X3, 85, 56, 1.6, "pcb-black", [[3.5, 3.5, 2.7], [61.5, 3.5, 2.7], [3.5, 52.5, 2.7], [61.5, 52.5, 2.7]], [[0, 3], [3, 0], [82, 0], [85, 3], [85, 53], [82, 56], [3, 56], [0, 53]]),
      header(X3, 8.8, 51.2, 1.6, 20, 2),
      box(X3, 0, 34.1, 1.6, 10.5, 15, 6.2, "metal", "HDMI", "single"),
      box(X3, 7.1, 0, 1.6, 9, 6.5, 3.2, "metal", "USB-C", "single"),
      ...fpc(X3, 28.2, 0.1, 1.6, 18.9, 5.1, "MIPI CSI"),
      box(X3, 49.4, 0, 1.6, 7.8, 5.3, 2.8, "metal", "DEBUG", "single"),
      box(X3, 66.7, 38.1, 1.6, 18.8, 16.3, 13.9, "metal", "GbE", "ethernet"),
      box(X3, 71.4, 20.9, 1.6, 14.2, 13.5, 15.8, "metal", "USB 3", "stacked"),
      box(X3, 71.4, 2.7, 1.6, 14.2, 14.5, 13.8, "metal", "USB 2", "stacked"),
      box(X3, 32.5, 15.5, 1.6, 15, 15, 2.3, "metal", "Sunrise 3"),
      chip(X3, 56, 15.7, 1.6, 11, 14, "LPDDR4"),
      chip(X3, 13.8, 34.5, 1.6, 10.5, 9.2, ""),
      chip(X3, 51, 36.5, 1.6, 8, 8, ""),
      box(X3, 12.5, 11, 1.6, 11.5, 10, 1.7, "metal", "Wi-Fi"),
      header(X3, 51, 8.5, 1.6, 4, 1),
      led(X3, 69, 18.4, 1.6, "green", "power"),
      silk(X3, 35, 9, 1.6, 17, "RDK X3"),
      ...[[20, 24], [26, 20], [47, 12], [48, 46], [62, 32], [62, 35], [62, 38], [27, 37], [33, 36]].map(([x, y]) => box(X3, x, y, 1.6, 2.7, 1.7, 0.75, "beige")),
    ],
  },

  // RDK X3 Camera Adapter p. 1. The 24-to-15-pin adapter has a tapered
  // flex tail; contact positions and the stiffener thickness are estimated.
  "rdk-x3-camera-adapter": {
    size: { w: 23.88, d: 32.87, h: 3.5, source: X3_ADAPTER, estimate: true },
    features: [
      pcb(X3_ADAPTER, 23.88, 32.87, 0.9, "pcb-black", [], [[0, 0], [23.88, 0], [23.88, 18.4], [18.15, 24], [18.15, 32.87], [5.73, 32.87], [5.73, 24], [0, 18.4]]),
      ...fpc(X3_ADAPTER, 0.9, 1, 0.9, 22.1, 6.8, "15-PIN CSI"),
      ...Array.from({ length: 24 }, (_, i) => box(X3_ADAPTER, 6.08 + i * 0.5, 29.8, 0.9, 0.29, 3.07, 0.08, "gold")),
      ...[[3.5, 10], [4, 13], [7, 11.5], [8, 15], [13, 10.5], [17, 13], [20, 10], [20, 15]].map(([x, y]) => box(X3_ADAPTER, x, y, 0.9, 1.25, 0.8, 0.45, "beige")),
      silk(X3_ADAPTER, 2, 18, 0.9, 19.4, "X3 CAMERA ADAPTER"),
    ],
  },

  // RS400W drawing p. 2: the tall Ø17 lens with threaded neck over a 25 × 23.862 PCB.
  "rdk-x3-camera-rs400w": {
    size: { w: 25, d: 23.862, h: 21.81, source: RS400W },
    features: [
      pcb(RS400W, 25, 23.862, 1.12, "pcb-black", [[2, 21.862, 2], [23, 21.862, 2], [2, 9.362, 2], [23, 9.362, 2]], [[0, 1.6], [1.6, 0], [23.4, 0], [25, 1.6], [25, 23.862], [0, 23.862]]),
      box(RS400W, 4.85, 4.281, 1.12, 15.3, 15.3, 6.3, "black"),
      can(RS400W, 12.5, 11.931, 7.42, 10, 7, "black"),
      ...[8.1, 9.2, 10.3, 11.4, 12.5, 13.6].map((z) => can(RS400W, 12.5, 11.931, z, 10.7, 0.34, "grey")),
      can(RS400W, 12.5, 11.931, 14.42, 17, 7.21, "black"),
      glass(RS400W, 12.5, 11.931, 21.63, 13.4, 0.18),
      box(RS400W, 5.4, 10, -1.1, 14.2, 3.2, 1.1, "white", "CSI-24"),
      silk(RS400W, 7.5, 1.4, 1.12, 10, "RS400W"),
    ],
  },

  // RS800W p. 2: 25 × 24 footprint, six holes, 6.25 mm overall height.
  "rdk-x3-camera-rs800w": {
    size: { w: 25, d: 24, h: 6.25, source: RS800W },
    features: [
      pcb(RS800W, 25, 24, 1.4, "pcb-black", [[2, 22, 2], [23, 22, 2], [2, 9, 2], [23, 9, 2], [3.5, 15.5, 2], [21.5, 15.5, 2]]),
      ...lens(RS800W, 12.5, 15.5, 1.4, 6.5, 5.5, 6.1, 4.85),
      ...fpc(RS800W, 4.3, 1.7, 1.4, 16.5, 5.2, "CSI-24"),
      ...[[7.8, 11], [9.2, 20], [14.8, 20], [16.5, 11], [17.3, 18]].map(([x, y]) => box(RS800W, x, y, 1.4, 0.95, 0.6, 0.35, "beige")),
      silk(RS800W, 8.3, 8.2, 1.4, 8.4, "RS800W"),
    ],
  },

  // X3 MD on its official carrier, matching the catalog entry. Carrier
  // outline per the distributor, and module outline and layout per the maker.
  "rdk-x3-module": {
    size: { w: 99, d: 80, h: 19, source: CARRIER_SIZE, estimate: true },
    extraSources: [X3_MD, CARRIER_SIZE],
    features: [
      pcb(CARRIER_SIZE, 99, 80, 1.65, "pcb-black", [[4, 17.4, 3], [4, 76, 3], [89.3, 17.4, 3], [95.1, 17.4, 3], [89.3, 76, 3], [95.1, 76, 3]]),
      box(X3_MD, 1, 0, 1.65, 9.8, 14, 11, "black", "12 V", "barrel"),
      box(X3_MD, 15.5, 0, 1.65, 14.5, 11.8, 6.4, "metal", "HDMI", "single"),
      box(X3_MD, 34.5, 0, 1.65, 14.4, 16.4, 15.5, "metal", "USB 3", "stacked"),
      box(X3_MD, 51, 0, 1.65, 14.4, 16.4, 15.5, "metal", "USB 3", "stacked"),
      box(X3_MD, 68, 0, 1.65, 16.4, 20, 13.8, "metal", "GbE", "ethernet"),
      box(X3_MD, 87.2, 0, 1.65, 8.3, 4.8, 3.5, "metal", "USB DEVICE", "single"),
      box(X3_MD, 7.5, 75.5, 1.65, 8.3, 4.8, 3.5, "metal", "DEBUG", "single"),
      header(X3_MD, 93.5, 22, 1.65, 20, 2, "y"),
      header(X3_MD, 22.5, 75.2, 1.65, 8, 2),
      ...fpc(X3_MD, 1.1, 26, 1.65, 5, 20, "CAM0"),
      ...fpc(X3_MD, 1.1, 50.2, 1.65, 5, 20, "CAM2"),
      ...fpc(X3_MD, 45.3, 74.4, 1.65, 17, 5.2, "CAM1"),
      ...fpc(X3_MD, 65.5, 74.4, 1.65, 19.5, 5.2, "DISP"),
      box(X3_MD, 22, 30.8, 4.3, 55, 40, 1.45, "pcb-black"),
      ...[[25.5, 34.3], [73.5, 34.3], [25.5, 67.3], [73.5, 67.3]].map(([x, y]) => can(X3_MD, x, y, 5.75, 3.7, 0.45, "gold")),
      box(X3_MD, 42, 47, 5.75, 14, 14, 2.1, "metal", "Sunrise 3"),
      chip(X3_MD, 29.7, 47.8, 5.75, 10, 12, "LPDDR4"),
      chip(X3_MD, 56.5, 33.8, 5.75, 9.4, 8, "eMMC"),
      box(X3_MD, 61.6, 47.8, 5.75, 11.4, 11.8, 1.7, "metal", "Wi-Fi"),
      ...[[28, 38], [32, 39], [36, 40], [39, 40], [45, 35], [47.5, 40], [49, 42], [55, 43], [66, 42], [70, 43], [63, 64], [66, 64]].map(([x, y]) => box(X3_MD, x, y, 5.75, 1.65, 1.1, 0.6, "beige")),
      led(X3_MD, 96.4, 10.2, 1.65, "green", "power"),
      led(X3_MD, 96.4, 12.6, 1.65, "blue"),
      silk(X3_MD, 8, 22, 1.65, 20, "RDK X3 MD"),
    ],
  },

  // PoE drawing and installation photograph: stepped HAT outline, open
  // fan aperture, tall stacking header and the transformer on the underside.
  "rdk-x5-poe-module": {
    size: { w: 70, d: 56.5, h: 13, source: POE, estimate: true },
    features: [
      pcb(POE, 70, 56.5, 1.6, "pcb-black", [[8.5, 3.5, 2.8], [66.5, 3.5, 2.8], [8.5, 53, 2.8], [66.5, 53, 2.8], [39, 30, 26], [27, 18, 2.2], [51, 18, 2.2], [27, 42, 2.2], [51, 42, 2.2]], [[0, 1], [1, 0], [69, 0], [70, 1], [70, 15.2], [65, 16.5], [65, 35], [70, 36.5], [70, 55.5], [69, 56.5], [24.5, 56.5], [23, 55], [23, 39], [21.5, 37.5], [14.5, 37.5], [13, 39], [13, 55.5], [12, 56.5], [5, 56.5], [4, 55.5], [4, 38], [0, 37.5]]),
      box(POE, 25.5, 16.5, -6.5, 27, 27, 4.5, "black"),
      ...poeRotor(),
      can(POE, 39, 30, -2, 16.9, 3.95, "black"),
      can(POE, 39, 30, 1.95, 3, 0.3, "grey"),
      box(POE, 4, 17, -7.4, 13, 15, 7.4, "black"),
      header(POE, 13.5, 2.5, 1.6, 20, 2),
      header(POE, 7.1, 46, 1.6, 2, 2),
      ...[[27, 18], [51, 18], [27, 42], [51, 42]].map(([x, y]) => can(POE, x, y, 1.6, 3.8, 1.1, "metal")),
      ...[[14, 21], [14, 26], [14, 31], [28, 48], [33, 49], [55, 49], [57, 42]].map(([x, y]) => box(POE, x, y, 1.6, 4, 2.8, 1.25, "beige")),
      chip(POE, 4.5, 22.3, 1.6, 5, 4.9, ""),
      silk(POE, 15.8, 10.1, 1.6, 32, "RDK PoE Module"),
    ],
  },

  // Table 3-20 and drawing p. 67: nominal camera shell envelope, 95 mm
  // stereo baseline, and offsets for projector/RGB. Front faces +y.
  "realsense-d457": {
    size: { w: 124, d: 36, h: 29, source: D457 },
    features: [
      box(D457, 14.5, 0, 0, 95, 34.5, 29, "grey"),
      can(D457, 14.5, 0, 0, 29, 34.5, "grey", "y"),
      can(D457, 109.5, 0, 0, 29, 34.5, "grey", "y"),
      box(D457, 14.5, 34.3, 2, 95, 1.2, 25, "black"),
      can(D457, 14.5, 34.3, 2, 25, 1.2, "black", "y"),
      can(D457, 109.5, 34.3, 2, 25, 1.2, "black", "y"),
      ...[[14.5, 12], [50.15, 11], [71, 14], [109.5, 12]].flatMap(([x, dia]) => [
        can(D457, x, 35.38, (29 - dia) / 2, dia, 0.35, "grey", "y"),
        glass(D457, x, 35.7, (29 - (dia - 2.3)) / 2, dia - 2.3, 0.3, "y"),
      ]),
      box(D457, 102, -1.4, 9.3, 13, 6, 10.4, "blue", "FAKRA"),
      can(D457, 108.5, -1.45, 11.8, 5.4, 0.6, "black", "y"),
      can(D457, 108.5, -1.5, 13.6, 1.8, 0.6, "gold", "y"),
      ...[18.7, 105.3].map((x) => can(D457, x, 29, 27, 2, 0.7, "metal")),
      silk(D457, 39, 13, 29, 46, "RealSense D457"),
    ],
  },

  // Yahboom 77° product-size image gives 24 × 25 mm. The bare module is
  // shown without the removable acrylic fixture. Heights are photo estimates.
  "yahboom-imx219-camera": {
    size: { w: 24, d: 25, h: 6.2, source: IMX219, estimate: true },
    features: [
      pcb(IMX219, 24, 25, 1.4, "pcb-black", [[1.6, 23.2, 2], [22.4, 23.2, 2], [1.6, 8.5, 2], [22.4, 8.5, 2], [3.1, 16, 2], [20.9, 16, 2]]),
      box(IMX219, 6.4, 9, 1.4, 10.8, 12.8, 0.65, "black"),
      ...lens(IMX219, 11.9, 15.7, 2.05, 6.5, 5.8, 6.25, 4.15),
      ...fpc(IMX219, 0.9, 0.5, 1.4, 22.1, 5.7, "CSI-15"),
      ...[[2, 18.1], [3.8, 20], [7, 21.2], [10.5, 21.2], [14.4, 21.4], [18.8, 20], [18.5, 9.3], [4.6, 10.3], [9.3, 9.2]].map(([x, y]) => box(IMX219, x, y, 1.4, 1.3, 0.75, 0.58, "beige")),
      silk(IMX219, 7.2, 23.2, 1.4, 9.5, "IMX219"),
    ],
  },
};
