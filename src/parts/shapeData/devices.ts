import type { PartShape } from "../shapes";

// Shapes of the device parts for the 3D bench (R169). Frame (see shapes.ts):
// mm, x/y footprint from the lower-left corner, z up from the lowest point.
// Cylinders: axis "z" is centred on (x, y) from z up; axis "x" runs x..x+h
// centred on y, from z (its bottom) up by `diameter`; axis "y" is centred on x,
// runs y..y+h, from z (its bottom) up by `diameter`.
// `estimate: true` = a number not printed in a maker's document (reason in the comment).

// ---- Source URLs (those not already in a part's `sources`) ----
const TT_DRAWING = "https://cdn-shop.adafruit.com/product-files/3777/3777_diagram.jpg";
const NEMA_SHEET = "https://www.pololu.com/file/0J714/SY42STH38-1684A.pdf";
const ADAFRUIT_4AA = "https://www.adafruit.com/product/830";
const ADAFRUIT_6AA = "https://www.adafruit.com/product/248";

// ---- Sources already in the part defs (copied so each feature can cite them) ----
const ADAFRUIT_TT = "https://www.adafruit.com/product/3777";
const KJELL = "https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf";
const STS_SPEC = "https://www.feetechrc.com/Data/feetechrc/upload/file/20260622/6391772519923113075854851.pdf";
const STS_WAVESHARE = "https://www.waveshare.com/wiki/ST3215_Servo";
const POLOLU = "https://www.pololu.com/product/2267";
const E91 = "https://cdn.connectec.uk/Files/Products/Batteries/energizer_batteries/e91_aa_battery_datasheet.pdf";
const LIPO_PACK = "https://hobbyking.com/en_us/rhino-1000mah-2s-20c-lipo-battery-pack-w-xt60.html";
const ADAFRUIT_PSU = "https://www.adafruit.com/product/352";
const LD19_SHEET = "https://botland.com.pl/img/art/inne/21991_Karta%20katalogowa.pdf";
const CM3_BRIEF = "https://datasheets.raspberrypi.com/camera/camera-module-3-product-brief.pdf";
const RDK_CAM_SHEET = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20X5%20Camera%20Module.pdf";
const RDK_PSU_SHEET = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDX%20X5%20Power%20Adapter.pdf";

// AA holders: 4 cells side by side, cell axis along y (Adafruit 830 / 248 box sizes, E91 cell 14.5 x 50.5).
const cellRow = (n: number, x0: number, pitch: number, y0: number) =>
  Array.from({ length: n }, (_, i) => ({
    kind: "cylinder" as const, x: x0 + i * pitch, y: y0, z: 4.5, diameter: 14.5, h: 50.5, axis: "y" as const,
    finish: "metal" as const, source: E91, estimate: true, // cell 14.5 x 50.5 is E91 p.1 "Industry Standard Dimensions"; its place in the holder and pitch are not in any document
  }));

export const DEVICE_SHAPES: Record<string, PartShape> = {
  // Yellow TT gearmotor. Frame: x along the 70 mm length (can left, gearbox right), y along the shaft axis, z up.
  // Source: Adafruit's dimension drawing 3777_diagram.jpg (top view 70.00/37.00/4.80/9.25/14.00/22.44/20.38, side view 36.60/18.60/19.00/8.70/9.30/2.80).
  // The wheel is NOT part of this def and is not drawn. Gearbox through-holes (3.0 mm, 11.30/11.25 apart) and the ear's 3.0 mm hole are in the drawing but have no feature kind.
  "tt-gear-motor": {
    size: { w: 70, d: 36.6, h: 22.44, source: TT_DRAWING }, // drawing: 70.00 long, 36.60 across shaft ends, 22.44 high
    extraSources: [TT_DRAWING],
    features: [
      // gearbox 37.00 long (ends 4.80 before the 70.00 end), 18.60 thick, 22.44 high; drawing top + side views
      { kind: "box", x: 28.2, y: 9.3, z: 0, w: 37, d: 18.6, h: 22.44, finish: "yellow", source: TT_DRAWING },
      // mounting ear: 4.80 long past the gearbox and 2.80 thick (side view); its height/z are not dimensioned
      { kind: "box", x: 65.2, y: 17.2, z: 8.72, w: 4.8, d: 2.8, h: 5, finish: "yellow", source: TT_DRAWING, estimate: true }, // length 4.80 and thickness 2.80 read; height 5 and z read from the drawing's scale only
      // motor can: 19.00 thick (side view), 20.38 high (top view); its 28.2 length is 70 - 37 - 4.8 and its z centring is read from the drawing
      { kind: "box", x: 0, y: 9.1, z: 0.84, w: 28.2, d: 19, h: 20.38, finish: "metal", source: TT_DRAWING, estimate: true },
      // double D-shaft through the gearbox: diameter 5.40, 14.00 from the ear end (x = 56.0, 9.25 from the gearbox end + 4.80), sticks out 8.70 on one side and 9.30 on the other (36.60 overall). Height of axis: centre of the 22.44 profile (read)
      { kind: "cylinder", x: 56, y: 0, z: 8.52, diameter: 5.4, h: 36.6, axis: "y", finish: "white", source: TT_DRAWING },
    ],
  },

  // TowerPro SG90. Frame: x along the 32.0 tab span, y 12.4 across, z up (output shaft up). Source: Kjell datasheet drawing (22.8 x 12.4 body, 32.0 tab span, 15.6 tab underside, 26.7 top of boss).
  // Not in the document: body top, tab thickness, housing diameter, spline, horn. Shaft x is measured from the drawing, not dimensioned. No lead/connector drawn (250 mm lead; connector 14.2 x 7.7 is in the sheet).
  sg90: {
    size: { w: 32, d: 12.4, h: 30, source: KJELL, estimate: true }, // w and d printed; height includes the estimated spline and horn
    features: [
      { kind: "box", x: 4.6, y: 0, z: 0, w: 22.8, d: 12.4, h: 22.7, finish: "blue", source: KJELL, estimate: true }, // 22.8 x 12.4 printed (Kjell drawing); 22.7 height not printed, from the brief's SG90 figure
      { kind: "box", x: 0, y: 0, z: 15.6, w: 32, d: 12.4, h: 2.5, finish: "blue", source: KJELL, estimate: true }, // 32.0 span and 15.6 underside printed; thickness 2.5 not printed
      { kind: "cylinder", x: 10.4, y: 6.2, z: 22.7, diameter: 11.8, h: 4, axis: "z", finish: "blue", source: KJELL, estimate: true }, // top at 26.7 is printed; housing diameter and x 10.4 (scaled off the drawing) are not
      { kind: "cylinder", x: 10.4, y: 6.2, z: 26.7, diameter: 4.8, h: 3.3, axis: "z", finish: "white", source: KJELL, estimate: true }, // spline: not in the document
      { kind: "box", x: 6.9, y: 4.2, z: 27.5, w: 22, d: 4, h: 1.5, finish: "white", source: KJELL, estimate: true }, // single-arm horn: shape in the drawing, size not printed
    ],
  },

  // Feetech STS3215. Frame: x along the 45.23 length, y 24.73 wide, z up, output spline up. Source: Feetech spec p.6/8 section 9 drawing (45.23, 24.73, 36.5 overall, 29, 3.4, 4.1, 12.5, O6, "25T/OD5.9mm" horn type from 6-9) + Waveshare wiki "45.22mm x 35mm x 24.72mm".
  // NO ear tabs: the drawing shows four corner screw bosses only (not drawn, no feature kind). No horn is in the spec drawing.
  // UNRESOLVED: the drawing's side view also prints 35 and 32; Waveshare gives 35 as the middle dimension. The 29 case height here follows 3.4 + 29 + 4.1 = 36.5.
  sts3215: {
    size: { w: 45.23, d: 24.73, h: 36.5, source: STS_SPEC },
    extraSources: [],
    features: [
      { kind: "box", x: 0, y: 0, z: 4.1, w: 45.23, d: 24.73, h: 29, finish: "black", source: STS_SPEC, estimate: true }, // 45.23 x 24.73 printed; the 29 case height is one reading of the drawing (35/32 also printed, Waveshare says 35)
      { kind: "cylinder", x: 10.2, y: 12.365, z: 33.1, diameter: 5.9, h: 3.4, axis: "z", finish: "metal", source: STS_SPEC }, // output spline: OD 5.9 (6-9), 3.4 high (drawing); x 10.2 from the end is scaled off the drawing
      { kind: "cylinder", x: 10.2, y: 12.365, z: 0, diameter: 6, h: 4.1, axis: "z", finish: "metal", source: STS_SPEC }, // bottom boss: O6 and 4.1 printed
      // two 5264 3P sockets 12.5 mm from the shaft (drawing), on the underside next to the boss; width/length scaled off the drawing
      { kind: "box", x: 21.3, y: 3, z: 4.1, w: 5, d: 8.5, h: 1.5, finish: "white", source: STS_SPEC, estimate: true },
      { kind: "box", x: 21.3, y: 13.2, z: 4.1, w: 5, d: 8.5, h: 1.5, finish: "white", source: STS_SPEC, estimate: true },
    ],
  },

  // NEMA 17, Pololu 2267 = Songyang SY42STH38-1684A. Frame: shaft along x (tip at x = 0), 42.3 square body lying flat. Source: datasheet drawing (42.3 max, 38 +-1 body, 24 +-1 shaft, O5 shaft, O22 pilot, 31 +-0.2 holes, 4-M3 depth 4.5, leads 300 +-10 UL1007 AWG26).
  // Not drawn: the four M3 holes (no feature kind), the D flat (0.5 mm per the product page), the 300 mm lead.
  "nema17-stepper": {
    size: { w: 62, d: 42.3, h: 42.3, source: POLOLU }, // 24 shaft past the flange + 38 body; 42.3 square (product page: "42.3 mm square x 38 mm")
    extraSources: [NEMA_SHEET],
    features: [
      { kind: "box", x: 24, y: 0, z: 0, w: 38, d: 42.3, h: 42.3, finish: "black", source: NEMA_SHEET }, // body 38 +-1 and 42.3 max
      { kind: "cylinder", x: 22, y: 21.15, z: 10.15, diameter: 22, h: 2, axis: "x", finish: "metal", source: NEMA_SHEET, estimate: true }, // O22 pilot printed; its 2 mm height is scaled off the drawing
      { kind: "cylinder", x: 0, y: 21.15, z: 18.65, diameter: 5, h: 24, axis: "x", finish: "metal", source: NEMA_SHEET }, // shaft O5, 24 +-1 from the flange (drawing)
    ],
  },

  // 4xAA holder: no maker's holder is named by the def, so Adafruit's 4xAA holder (product 830, "2.5 x 2.75 x 0.75 +-0.1 in" = 63.5 x 69.9 x 19.05) stands for it, cells per E91.
  // Which box side is which is not labelled; read as 4 cells across 63.5 (4 x 15.5 = 62), 69.9 along the cell axis (50.5 + the switch end). Whole layout = estimate.
  "aa-pack-4": {
    size: { w: 63.5, d: 69.9, h: 19.05, source: ADAFRUIT_4AA, estimate: true }, // sizes printed; def names no specific holder
    extraSources: [ADAFRUIT_4AA],
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: 63.5, d: 69.9, h: 9, finish: "black", source: ADAFRUIT_4AA, estimate: true }, // outer 63.5 x 69.9 printed; tray depth 9 chosen so cells (z 4.5 + 14.5 = 19.0) reach the printed 19.05 height
      ...cellRow(4, 8.5, 15.5, 4),
      { kind: "box", x: 50, y: 58, z: 0, w: 10, d: 11.9, h: 12, finish: "black", source: ADAFRUIT_4AA, estimate: true }, // switch/lead end block: the holder has an on/off switch (product title); place and size not printed
    ],
  },

  // 6xAA holder: Adafruit product 248 (104 x 66 x 19 mm, 5.5/2.1 plug on a 20 cm cord) stands for it; same reading as the 4-pack (6 cells across 104, axis along y).
  "aa-pack-6": {
    size: { w: 104, d: 66, h: 19, source: ADAFRUIT_6AA, estimate: true },
    extraSources: [ADAFRUIT_6AA],
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: 104, d: 66, h: 9, finish: "black", source: ADAFRUIT_6AA, estimate: true }, // 104 x 66 x 19 printed; the tray depth is chosen as for the 4-pack
      ...cellRow(6, 13.25, 15.5, 2.5),
    ],
  },

  // 2S LiPo: Hobbyking Rhino 1000 mAh 2S 20C. The page returned 403 to my fetch; 75 x 35 x 14.7 mm (71 g) is from a search result quoting that page, so RE-CHECK. XT60 plug and lead sizes are not in it.
  // Frame: x along the 75 mm length, leads out of the +x end.
  "lipo-2s": {
    size: { w: 105, d: 35, h: 16, source: LIPO_PACK, estimate: true },
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: 75, d: 35, h: 14.7, finish: "blue", source: LIPO_PACK, estimate: true }, // from a search-result quote of the page, not read on the page itself
      { kind: "cylinder", x: 75, y: 14, z: 6, diameter: 2.5, h: 15, axis: "x", finish: "red", source: LIPO_PACK, estimate: true }, // lead: size and length not in the document
      { kind: "cylinder", x: 75, y: 21, z: 6, diameter: 2.5, h: 15, axis: "x", finish: "black", source: LIPO_PACK, estimate: true },
      { kind: "box", x: 90, y: 13.5, z: 0, w: 15.6, d: 8, h: 16, finish: "yellow", source: LIPO_PACK, estimate: true }, // XT60 shell: standard connector size, not in the pack's page
    ],
  },

  // 12 V 5 A supply, Adafruit 352. The page prints "Body size is 12cm x 55cm x 33cm" (units clearly mistyped; read as 120 x 55 x 33 mm), cable "approx 40-inch" (1016 mm; only a 25 mm stub drawn), plug 5.5 mm / 2.1 mm.
  // Frame: x along the 120 mm length, cable and plug out of the +x end. US blade prongs not drawn (not in the document).
  "power-supply-12v-5a": {
    size: { w: 164, d: 55, h: 33, source: ADAFRUIT_PSU, estimate: true },
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: 120, d: 55, h: 33, finish: "black", source: ADAFRUIT_PSU, estimate: true }, // the page's "12cm x 55cm x 33cm" taken as 120 x 55 x 33 mm; axis order not labelled
      { kind: "cylinder", x: 120, y: 27.5, z: 14.5, diameter: 4, h: 25, axis: "x", finish: "black", source: ADAFRUIT_PSU, estimate: true }, // cable stub; diameter not in the document
      { kind: "cylinder", x: 145, y: 27.5, z: 12.5, diameter: 8, h: 9, axis: "x", finish: "black", source: ADAFRUIT_PSU, estimate: true }, // plug grip: not in the document
      { kind: "cylinder", x: 154, y: 27.5, z: 13.75, diameter: 5.5, h: 10, axis: "x", finish: "metal", source: ADAFRUIT_PSU, estimate: true }, // barrel: 5.5 mm printed (5.5/2.1 plug); its 10 mm length is not
    ],
  },

  // LDROBOT LD19, datasheet V2.5 p.7 (section 4): head O35.29, head 12.60 tall, 34.90 overall, mounting plate 54.00 x 46.29, 3 x O2.5 holes (46.80 apart), 31.92; table: 38.59 x 38.59 x 33.50 (the drawing's 34.90 is used for height).
  // Frame: x along the 54.00 plate width, y along its 46.29 length (lug at y = 0), z up.
  "ld19-lidar": {
    size: { w: 54, d: 46.29, h: 34.9, source: LD19_SHEET },
    features: [
      // mounting plate with its three O2.5 through holes; plate outline between holes and 2.0 thickness read off the drawing; hole y positions follow 31.92 and the lug centre (estimated)
      { kind: "pcb", x: 0, y: 0, w: 54, d: 46.29, t: 2, finish: "pcb-black", source: LD19_SHEET, estimate: true,
        outline: [[0, 20], [19.5, 20], [19.5, 0], [34.5, 0], [34.5, 20], [54, 20], [54, 46.29], [0, 46.29]],
        holes: [[3.6, 35.72, 2.5], [50.4, 35.72, 2.5], [27, 3.8, 2.5]] },
      { kind: "box", x: 7.705, y: 7.7, z: 0, w: 38.59, d: 38.59, h: 22.3, finish: "black", source: LD19_SHEET }, // 38.59 square (table); 22.3 = 34.90 - 12.60 (drawing)
      { kind: "cylinder", x: 27, y: 27, z: 22.3, diameter: 35.29, h: 12.6, axis: "z", finish: "grey", source: LD19_SHEET }, // rotating head: O35.29, 12.60 tall (drawing)
      { kind: "box", x: 6.5, y: 22.5, z: 5, w: 1.2, d: 9, h: 4.5, finish: "white", source: LD19_SHEET, estimate: true }, // ZH1.5T-4P socket on the front face (drawing shows it, size not printed)
    ],
  },

  // Raspberry Pi Camera Module 3, standard lens. Product brief p.4 "Physical specification": 25 x 23.862, O2.2 holes 2.0 in, 14.5 from the bottom, block 10.8 sq, lens O5.75, side 11.3 overall / 6.98 / 3.875 / 2.75 / 1.12; brief text "25 x 24 x 11.5 mm".
  // Frame: x 25, y 23.862 (FPC at y = 0), z up; connector under the board, lens up. Not drawn: the 200 mm ribbon.
  "pi-camera-module-3": {
    size: { w: 25, d: 23.862, h: 11.3, source: CM3_BRIEF }, // brief p.4 side view 11.3 (text says 11.5)
    features: [
      // PCB as a box lifted 3.2 so the back connector sits under it (a `pcb` feature cannot be lifted). Its four O2.2 holes (brief p.4) would be
      // [2, 2], [23, 2], [2, 14.5], [23, 14.5]: 21 x 12.5 apart, as on Camera Module 2. Use `pcb` + holes if it gains a z.
      { kind: "box", x: 0, y: 0, z: 3.2, w: 25, d: 23.862, h: 1.12, finish: "pcb-green", source: CM3_BRIEF }, // 25 x 23.862 and 1.12 (read as board thickness) printed
      { kind: "box", x: 7.1, y: 9.1, z: 4.32, w: 10.8, d: 10.8, h: 3.105, finish: "black", source: CM3_BRIEF, estimate: true }, // 10.8 sq and centre (12.5, 14.5) from the drawing; height = 6.98 - 3.875, one reading of the side view
      { kind: "cylinder", x: 12.5, y: 14.5, z: 7.425, diameter: 5.75, h: 3.875, axis: "z", finish: "black", source: CM3_BRIEF, estimate: true }, // O5.75 printed; height one reading of the side view (3.875 / 2.75 steps)
      { kind: "box", x: 4.5, y: 0.5, z: 0, w: 16, d: 5, h: 3.2, finish: "white", source: CM3_BRIEF, estimate: true }, // 15-way 1 mm FPC connector on the back; 3.2 = 11.3 - 6.98 - 1.12 derived; width/position not read
    ],
  },

  // D-Robotics RDK X5 Camera RS800W (IMX219), datasheet p.2 "Dimension": 25 x 24, O2.3 holes 21 apart and 13.5 apart, lens block 8.5 sq, lens 6.25/3.6/2.5 side figures, FFC 21.86 wide with 15 pins on the lens side.
  // Frame: x 25, y 24 (FFC at y = 0), z up from the PCB's back. Not drawn: the ribbon (about 190 mm, Switch Science).
  "rdk-x5-camera-rs800w": {
    size: { w: 25, d: 24, h: 7.25, source: RDK_CAM_SHEET, estimate: true }, // 25 x 24 printed; height 1.0 PCB (estimate) + 6.25 lens
    features: [
      { kind: "pcb", x: 0, y: 0, w: 25, d: 24, t: 1.0, finish: "pcb-black", source: RDK_CAM_SHEET, estimate: true, // thickness not printed
        holes: [[2, 8.1, 2.3], [23, 8.1, 2.3], [2, 21.6, 2.3], [23, 21.6, 2.3]] }, // 21 and 13.5 printed; row position (8.4 from the FFC edge) scaled off the front view
      { kind: "box", x: 8.25, y: 11.35, z: 1.0, w: 8.5, d: 8.5, h: 2.65, finish: "black", source: RDK_CAM_SHEET, estimate: true }, // 8.5 +-0.2 sq printed, centre (12.4, 15.6) scaled; height = 6.25 - 3.6 (one reading of the side view)
      { kind: "cylinder", x: 12.4, y: 15.6, z: 3.65, diameter: 5, h: 3.6, axis: "z", finish: "black", source: RDK_CAM_SHEET, estimate: true }, // lens barrel: diameter not printed
      { kind: "box", x: 1.57, y: 0, z: 1.0, w: 21.86, d: 5, h: 2, finish: "white", source: RDK_CAM_SHEET, estimate: true }, // 21.86 printed; depth and height not
    ],
  },

  // RDK X5 power adapter, sheet p.1: case 71.3 x 43.3 (top) x 37.0 (side), USB-C plug "7 +-0.3", cable 1200 +-20 (only a 25 mm stub drawn), 18AWG. CN/US/EU/UK pin sets are not dimensioned and not drawn.
  // Frame: case from x = 32 (the cable stub and plug fill x 0..32), y 43.3, z 37.0.
  "rdk-x5-power-adapter": {
    size: { w: 103.3, d: 43.3, h: 37, source: RDK_PSU_SHEET, estimate: true }, // case 71.3 x 43.3 x 37.0 printed; width adds the drawn cable stub and plug
    features: [
      { kind: "box", x: 32, y: 0, z: 0, w: 71.3, d: 43.3, h: 37, finish: "black", source: RDK_PSU_SHEET },
      { kind: "cylinder", x: 7, y: 21.65, z: 15.65, diameter: 5.7, h: 25, axis: "x", finish: "black", source: RDK_PSU_SHEET, estimate: true }, // cable stub; 18AWG sheet figure, drawn diameter assumed
      { kind: "box", x: 0, y: 17.45, z: 17.0, w: 7, d: 8.4, h: 3, finish: "metal", source: RDK_PSU_SHEET, estimate: true }, // USB-C plug: 7 +-0.3 printed (read as its length); 8.4 x 3 are the usual USB-C plug size, not on the sheet
    ],
  },
};
