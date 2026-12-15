import type { PartShape } from "../shapes";

// Shapes of the five SPI colour screens (R198), from the makers' Eagle board
// files (Adafruit; the pad and outline numbers were read from them and moved
// into the frame of ../shapes.ts: x along the board, y across, from its
// lower-left corner, z up from the PCB's bottom face) and, for Waveshare's
// round module, its wiki. Conventions as in modules.ts:
//  - Every `pcb` carries estimate:true because its thickness (1.6 mm, the
//    usual board) is in none of the documents.
//  - A header's style and height (2.54 plastic + pin, about 8.5 mm above the
//    board top) are estimates; its place and pitch are the board file's.
//  - Arcs in a board outline (corner radii, mounting ears) are cut as straight
//    chords, which is why those outlines are marked estimate.
//  - The microSD sockets on the Adafruit boards are not drawn.

const T = 1.6; // estimated PCB thickness

// ---- documents
const ST7735_SHOP = "https://www.adafruit.com/product/358";
const ST7735_BRD = "https://github.com/adafruit/Adafruit_1.8_Inch_TFT_Breakout_PCB";
const ST7789_SHOP = "https://www.adafruit.com/product/3787";
const ST7789_BRD = "https://github.com/adafruit/Adafruit-1.54-inch-240x240-TFT-PCB";
const ILI_SHOP = "https://www.adafruit.com/product/1770";
const ILI_BRD = "https://github.com/adafruit/2.8-TFT-Breakout-PCB";
const ILI_MODULE = "https://www.adafruit.com/datasheets/MI0283QT-11%20V1.1.PDF";
const SSD_SHOP = "https://www.adafruit.com/product/1431";
const SSD_BRD = "https://github.com/adafruit/Adafruit-1.5inch-Color-OLED-PCB";
const S1331_SHOP = "https://www.adafruit.com/product/684";
const S1331_BRD = "https://github.com/adafruit/Adafruit-96x64-RGB-OLED-Breakout-PCB";
const S1331_PANEL = "https://cdn-shop.adafruit.com/datasheets/UG-9664HDDAG01.pdf";
const SHARP_SHOP = "https://www.adafruit.com/product/3502";
const SHARP_BRD = "https://github.com/adafruit/Adafruit-Sharp-Memory-Display-PCBs";
const SHARP_PANEL = "https://cdn-learn.adafruit.com/assets/assets/000/068/725/original/LS013B7DH05.pdf?1546719395";
const WS_WIKI = "https://www.waveshare.com/wiki/1.28inch_LCD_Module";

/** A polygon moved by (dx, dy). */
const shifted = (points: [number, number][], dx: number, dy: number): [number, number][] => points.map(([x, y]) => [x + dx, y + dy]);

// Rev G's outline (rev G .brd, layer 20) with the origin at the header's corner moved to the part's: shift 5.08 mm.
const ST7789_OUTLINE = shifted(
  [[0, 0], [33.655, 0], [33.655, -2.54], [36.195, -5.08], [38.735, -2.54], [38.735, 34.29], [36.195, 36.83], [33.655, 34.29], [33.655, 31.75], [0, 31.75], [0, 34.29], [-2.54, 36.83], [-5.08, 34.29], [-5.08, -2.54], [-2.54, -5.08], [0, -2.54]],
  5.08, 5.08,
);

// The 2.8" board's outline (board file, layer 20): wide at both ends where the headers are, 50.8 mm across between. Shift by half its size.
const ILI_OUTLINE = shifted(
  [[-31.242, -38.1], [-28.702, -40.64], [28.702, -40.64], [31.242, -38.1], [28.702, -35.56], [25.4, -35.56], [25.4, 35.56], [28.702, 35.56], [31.242, 38.1], [28.702, 40.64], [-28.702, 40.64], [-31.242, 38.1], [-28.702, 35.56], [-25.4, 35.56], [-25.4, -35.56], [-28.702, -35.56]],
  31.242, 40.64,
);

// A circle of 36 points, for the round module's board.
const circle = (cx: number, cy: number, r: number): [number, number][] =>
  Array.from({ length: 36 }, (_, i): [number, number] => [cx + r * Math.cos((i * Math.PI) / 18), cy + r * Math.sin((i * Math.PI) / 18)]);

export const SCREEN_SHAPES: Record<string, PartShape> = {
  // ------------------------------------------------------------ ST7735R 1.8" (Adafruit 358)
  "st7735r-tft-128x160": {
    // Board file: outline 55.88 x 34.29 mm (corners r2.54), four 2.2 mm holes at (+-25.4, +-14.605) from the centre.
    size: { source: ST7735_BRD, estimate: true, w: 55.88, d: 34.29, h: T + 8.5 },
    extraSources: [ST7735_BRD, ST7735_SHOP],
    features: [
      { kind: "pcb", source: ST7735_BRD, estimate: true, x: 0, y: 0, w: 55.88, d: 34.29, t: T, finish: "pcb-black",
        holes: [[2.54, 2.54, 2.2], [53.34, 2.54, 2.2], [2.54, 31.75, 2.2], [53.34, 31.75, 2.2]] },
      // The glass module's outline in the board file (package JD-T1800, 34 x 46 mm), centred on the board (placed mirrored and turned, so its 46 mm lies along x).
      // Its height is not given: the product page's 6.5 mm overall thickness less the board's estimated 1.6 mm, taking the glass for the tallest part.
      { kind: "box", source: ST7735_BRD, estimate: true, x: 4.94, y: 0.145, z: T, w: 46, d: 34, h: 6.5 - T, finish: "black" },
      // The visible area is not in the board file: 1.8" diagonal (the product's name) at 160 x 128 square pixels, 35.7 x 28.6 mm, centred on the glass. Estimate.
      { kind: "screen", source: ST7735_SHOP, estimate: true, x: 10.09, y: 2.845, z: 6.5, w: 35.7, d: 28.6, pixels: { w: 160, h: 128 } },
      // 10-pin header along the short left edge at x = 2.54 (board file: pads from y = +11.43, pin 1 Lite, down to -11.43, pin 10 GND, as the file's
      // 1X10 header numbers them). The header runs along +y here, so it starts at pin 10.
      { kind: "header", source: ST7735_BRD, estimate: true, x: 2.54, y: 5.715, z: T, pins: 10, rows: 1, pitch: 2.54, along: "y", style: "male-up",
        pinIds: ["gnd", "vcc", "rst", "dc", "ccs", "cs", "mosi", "sck", "miso", "lite"] },
    ],
  },

  // ------------------------------------------------------------ ST7789 1.54" (Adafruit 3787, rev G)
  "st7789-tft-240x240": {
    // Rev G board file: 43.815 x 41.91 mm (the product page: "43.7mm x 41.8mm"), four 2.5 mm plated holes at the corners' arcs' centres.
    size: { source: ST7789_BRD, estimate: true, w: 43.815, d: 41.91, h: T + 8.5 },
    extraSources: [ST7789_BRD, ST7789_SHOP],
    features: [
      { kind: "pcb", source: ST7789_BRD, estimate: true, x: 0, y: 0, w: 43.815, d: 41.91, t: T, finish: "pcb-black", outline: ST7789_OUTLINE,
        holes: [[2.54, 2.54, 2.5], [41.275, 2.54, 2.5], [2.54, 39.37, 2.5], [41.275, 39.37, 2.5]] },
      // The glass's outline in the board file (34.7 x 31.5 mm, placed mirrored and turned). Height: the product page's 5.5 mm overall thickness less the board's estimated 1.6 mm.
      { kind: "box", source: ST7789_BRD, estimate: true, x: 3.7, y: 5.195, z: T, w: 34.7, d: 31.52, h: 5.5 - T, finish: "black" },
      // The inner outline in the board file, 27.2 x 27.2 mm, is taken for the visible area (1.54" diagonal is 27.7 mm square-sided): estimate.
      { kind: "screen", source: ST7789_BRD, estimate: true, x: 9.697, y: 7.355, z: 5.5, w: 27.2, d: 27.2, pixels: { w: 240, h: 240 } },
      // 12-pin header JP2 along the right edge at x = 41.91 (board file: pad 1 at y = 29.591 down to pad 12 at 1.651, pitch 2.54), so it starts at pin 12.
      { kind: "header", source: ST7789_BRD, estimate: true, x: 41.91, y: 6.731, z: T, pins: 12, rows: 1, pitch: 2.54, along: "y", style: "male-up",
        pinIds: ["te", "lite", "ccs", "dc", "rst", "cs", "mosi", "miso", "sck", "gnd", "3v3", "vin"] },
    ],
  },

  // ------------------------------------------------------------ GC9A01 1.28" round (Waveshare)
  "gc9a01-tft-round": {
    // The wiki: "Dimension: 40.4 x 37.5 (mm)", "Phi 37.5" for the round board and "Display size: Phi 32.4mm". No drawing places anything, so the tab, the glass and the connector are estimates.
    size: { source: WS_WIKI, estimate: true, w: 40.4, d: 37.5, h: T + 8.5 },
    extraSources: [WS_WIKI],
    features: [
      // The round board: 37.5 mm across (wiki), centred at (18.75, 18.75); the 40.4 mm length is the connector tab, drawn as a box (its width is estimated).
      { kind: "pcb", source: WS_WIKI, estimate: true, x: 0, y: 0, w: 37.5, d: 37.5, t: T, finish: "pcb-black", outline: circle(18.75, 18.75, 18.75) },
      { kind: "box", source: WS_WIKI, estimate: true, x: 30, y: 13.75, z: 0, w: 10.4, d: 10, h: T, finish: "pcb-black" },
      // The glass: its size is not given; this is a disc a little wider than the 32.4 mm display, and its height is estimated.
      { kind: "cylinder", source: WS_WIKI, estimate: true, x: 18.75, y: 18.75, z: T, diameter: 34, h: 2.4, axis: "z", finish: "black" },
      // "Display size: Phi 32.4mm" (wiki), centred on the board; 240 x 240 pixels show inside the circle.
      { kind: "screen", source: WS_WIKI, x: 2.55, y: 2.55, z: T + 2.4, w: 32.4, d: 32.4, pixels: { w: 240, h: 240, round: true } },
      // The 8-pin PH2.0 socket (wiki) on the tab, its opening toward the cable: a housing, not a pin header. Its place and size are a look, and which end
      // is pin 1 is not in the documents read, so no pins are placed.
      { kind: "box", source: WS_WIKI, estimate: true, x: 35.4, y: 10.75, z: T, w: 4.5, d: 16, h: 6, finish: "white" },
    ],
  },

  // ------------------------------------------------------------ ILI9341 2.8" with touch (Adafruit 1770)
  "ili9341-tft-touch": {
    // Board file: 62.484 x 81.28 mm (outline wide at both ends, 50.8 mm between), four 3.0 mm holes at (+-28.575, +-38.1) from the centre.
    size: { source: ILI_BRD, estimate: true, w: 62.484, d: 81.28, h: T + 8.5 },
    extraSources: [ILI_BRD, ILI_SHOP, ILI_MODULE],
    features: [
      { kind: "pcb", source: ILI_BRD, estimate: true, x: 0, y: 0, w: 62.484, d: 81.28, t: T, finish: "pcb-black", outline: ILI_OUTLINE,
        holes: [[2.667, 2.54, 3], [59.817, 2.54, 3], [2.667, 78.74, 3], [59.817, 78.74, 3]] },
      // The module: 50.2 x 69.3 mm, 4.0 mm thick (module data sheet); the board file's outline of it is 50.2 x 69.4 mm.
      { kind: "box", source: ILI_MODULE, x: 6.142, y: 5.78, z: T, w: 50.2, d: 69.4, h: 4.0, finish: "black" },
      // Active area: 43.2 x 57.6 mm (module data sheet; the board file's dashed outline is the same), 240 x 320 pixels.
      { kind: "screen", source: ILI_MODULE, x: 9.642, y: 14.8, z: T + 4.0, w: 43.2, d: 57.6, pixels: { w: 240, h: 320 } },
      // 20-pin header JP2, the SPI side, along the bottom edge at y = 2.54 (board file: pad 1 at x = 55.372, down to pad 20 at 7.112), so it starts at pin 20.
      { kind: "header", source: ILI_BRD, estimate: true, x: 7.112, y: 2.54, z: T, pins: 20, rows: 1, pitch: 2.54, along: "x", style: "male-up",
        pinIds: ["cd", "ccs", "im0", "im1", "im2", "im3", "xm", "ym", "xp", "yp", "lite", "rst", "dc", "cs", "mosi", "miso", "sck", "3v3", "vin", "gnd"] },
    ],
  },

  // ------------------------------------------------------------ SSD1351 1.5" OLED (Adafruit 1431)
  "ssd1351-oled-128x128": {
    // Board file: 43.18 x 41.91 mm (corners r2.54), four 2.5 mm plated holes at (2.54, 2.54), (40.64, 2.54), (40.64, 39.37), (2.54, 39.37). The product page: "43.17mm x 42mm x 5.42mm".
    size: { source: SSD_BRD, estimate: true, w: 43.18, d: 41.91, h: T + 8.5 },
    extraSources: [SSD_BRD, SSD_SHOP],
    features: [
      { kind: "pcb", source: SSD_BRD, estimate: true, x: 0, y: 0, w: 43.18, d: 41.91, t: T, finish: "pcb-black",
        holes: [[2.54, 2.54, 2.5], [40.64, 2.54, 2.5], [40.64, 39.37, 2.5], [2.54, 39.37, 2.5]] },
      // The board file draws no panel. The glass is estimated: 29 mm square, the product page's 5.42 mm overall thickness less the board's estimated 1.6 mm.
      { kind: "box", source: SSD_SHOP, estimate: true, x: 7.09, y: 7, z: T, w: 29, d: 29, h: 5.42 - T, finish: "black" },
      // Visible area estimated: 1.5" diagonal (the product's name) at 128 x 128 square pixels, 26.9 mm square, centred on the glass.
      { kind: "screen", source: SSD_SHOP, estimate: true, x: 8.14, y: 8.05, z: 5.42, w: 26.9, d: 26.9, pixels: { w: 128, h: 128 } },
      // 11-pin header JP1 along the top edge at y = 40.386 (board file: pad 1 at x = 34.29, down to pad 11 at 8.89). Which pin is which here is disputed between the learn guide and the board file, so no pins are placed.
      { kind: "header", source: SSD_BRD, estimate: true, x: 8.89, y: 40.386, z: T, pins: 11, rows: 1, pitch: 2.54, along: "x", style: "male-up" },
    ],
  },

  // ------------------------------------------------------------ SSD1331 0.96" OLED (Adafruit 684, v2.0 board)
  "ssd1331-oled-96x64": {
    // v2.0 board file: outline 35.56 x 29.21 mm, four 2.5 mm plated holes at (2.54, 2.54), (33.02, 2.54), (2.54, 26.67), (33.02, 26.67).
    size: { source: S1331_BRD, estimate: true, w: 35.56, d: 29.21, h: T + 8.5 },
    extraSources: [S1331_BRD, S1331_SHOP, S1331_PANEL],
    features: [
      { kind: "pcb", source: S1331_BRD, estimate: true, x: 0, y: 0, w: 35.56, d: 29.21, t: T, finish: "pcb-black",
        holes: [[2.54, 2.54, 2.5], [33.02, 2.54, 2.5], [2.54, 26.67, 2.5], [33.02, 26.67, 2.5]] },
      // The panel is the UG-9664HDDAG01: 25.70 x 22.20 mm, 1.70 mm at most with its materials (its datasheet). Where it sits on the board is not in a document: centred on the header, above it.
      { kind: "box", source: S1331_PANEL, estimate: true, x: 4.93, y: 1.5, z: T, w: 25.7, d: 22.2, h: 1.7, finish: "black" },
      // Active area 20.14 x 13.42 mm (datasheet), its place in the panel an estimate.
      { kind: "screen", source: S1331_PANEL, estimate: true, x: 7.71, y: 5.5, z: T + 1.7, w: 20.14, d: 13.42, pixels: { w: 96, h: 64 } },
      // Header JP2 (board file): ten pads from x = 6.3 to 29.16 along y = 26.749, pin 1 CD at the left and pin 10 GND at the right (the silk's CD ... GND).
      { kind: "header", source: S1331_BRD, x: 6.3, y: 26.749, z: T, pins: 10, rows: 1, pitch: 2.54, along: "x", style: "male-up",
        pinIds: ["cd", "miso", "mosi", "sck", "dc", "rst", "cs", "ccs", "vcc", "gnd"] },
    ],
  },

  // ------------------------------------------------------------ Sharp Memory LCD 1.3" (Adafruit 3502)
  "sharp-memory-lcd-144x168": {
    // Board file: outline 40 x 39 mm (the product page: "40mm x 39mm x 4.6mm"), four 3 mm plated holes at (3, 3), (37, 3), (3, 36), (37, 36) with the outline moved to the origin.
    size: { source: SHARP_BRD, estimate: true, w: 40, d: 39, h: T + 8.5 },
    extraSources: [SHARP_BRD, SHARP_SHOP, SHARP_PANEL],
    features: [
      { kind: "pcb", source: SHARP_BRD, estimate: true, x: 0, y: 0, w: 40, d: 39, t: T, finish: "pcb-black",
        holes: [[3, 3, 3], [37, 3, 3], [3, 36, 3], [37, 36, 3]] },
      // The module is the LS013B7DH05: 24.68 x 30.00 mm (its datasheet), lying 30 mm along the board; its height and place on the board are estimates (the page gives 4.6 mm for the whole).
      { kind: "box", source: SHARP_PANEL, estimate: true, x: 4.97, y: 9.2, z: T, w: 30, d: 24.68, h: 4.6 - T, finish: "metal" },
      // Viewing area 20.88 x 24.36 mm (datasheet); the product page's "24.5mm x 21mm" has the 168 lines along the board.
      { kind: "screen", source: SHARP_PANEL, estimate: true, x: 7.79, y: 10.86, z: 4.6, w: 24.36, d: 20.88, pixels: { w: 168, h: 144 } },
      // Header JP1 (board file): nine pads from x = 9.84 along y = 2.54, pin 1 Vin at the left (the silk's VIN ... EXTIN).
      { kind: "header", source: SHARP_BRD, x: 9.84, y: 2.54, z: T, pins: 9, rows: 1, pitch: 2.54, along: "x", style: "male-up",
        pinIds: ["vin", "3v3", "gnd", "sck", "mosi", "cs", "emd", "disp", "ein"] },
    ],
  },
};
