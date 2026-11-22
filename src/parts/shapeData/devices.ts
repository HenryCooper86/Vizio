import type { Feature, PartShape } from "../shapes";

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
const MG90S_TOWERPRO = "https://www.towerpro.com.tw/product/mg90s-3/";
const MG90S_PROTO = "https://protosupplies.com/product/servo-motor-micro-mg90s/";
const ENERGIZER_522 = "https://data.energizer.com/pdfs/522.pdf";
const ADAFRUIT_PSU = "https://www.adafruit.com/product/352";
const LD19_SHEET = "https://botland.com.pl/img/art/inne/21991_Karta%20katalogowa.pdf";
const CM3_BRIEF = "https://datasheets.raspberrypi.com/camera/camera-module-3-product-brief.pdf";
const RDK_CAM_SHEET = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDK%20X5%20Camera%20Module.pdf";
const RDK_PSU_SHEET = "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDX%20X5%20Power%20Adapter.pdf";

const S100_ADAPTER = "https://www.waveshare.com/rdk-s100.htm?sku=31641";
const MG996R = "https://towerpro.com.tw/product/mg996r/";
const N20 = "https://www.adafruit.com/product/4638";
const LED_TUTORIAL = "https://learn.sparkfun.com/tutorials/light-emitting-diodes-leds/all";
const WS2812B = "https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf";
const RGB_STRIP = "https://www.adafruit.com/product/2541";

const stripPitch = 1000 / 60;
const stripPixels = 8;
const stripWidth = stripPitch * stripPixels;
const stripCells: Feature[] = Array.from({ length: stripPixels }, (_, i): Feature[] => {
  const x = i * stripPitch;
  return [
    { kind: "led", x: x + stripPitch / 2, y: 5, z: 0.45, size: 5, colour: "rgb", pin: "din", source: WS2812B, estimate: true }, // 5050 package, positioned at each cell center
    { kind: "box", x: x + 12.2, y: 4.4, z: 0.45, w: 1.6, d: 1.2, h: 0.65, finish: "beige", source: RGB_STRIP, estimate: true }, // bypass capacitor sized from photos
    ...[1, 4, 7].map((y): Feature => ({ kind: "box", x: x + 0.5, y, z: 0.45, w: 2.2, d: 2, h: 0.07, finish: "copper", source: RGB_STRIP, estimate: true })), // exposed cut pads seen on the flex strip
    { kind: "text", x: x + 9, y: 1.2, z: 0.45, w: 5, text: "→", finish: "black", source: RGB_STRIP, estimate: true }, // data direction marking
  ];
}).flat();

// AA holders: 4 cells side by side, cell axis along y (Adafruit 830 / 248 box sizes, E91 cell 14.5 x 50.5).
const cellRow = (n: number, x0: number, pitch: number, y0: number) =>
  Array.from({ length: n }, (_, i) => ({
    kind: "cylinder" as const, x: x0 + i * pitch, y: y0, z: 4.5, diameter: 14.5, h: 50.5, axis: "y" as const,
    finish: "metal" as const, source: E91, estimate: true, // cell 14.5 x 50.5 is E91 p.1 "Industry Standard Dimensions"; its place in the holder and pitch are not in any document
  })).flatMap((cell, i): Feature[] => {
    const rightPositive = i % 2 === 0;
    const positiveEnd = rightPositive ? y0 + 50.5 : y0 - 0.6;
    const negativeEnd = rightPositive ? y0 - 0.2 : y0 + 50.5;
    return [
      { ...cell, finish: "black" },
      { ...cell, y: rightPositive ? y0 + 38 : y0, h: 12.5, diameter: 14.52, z: 4.49, finish: "copper" }, // representative two-tone wrap at the positive end
      { ...cell, y: rightPositive ? y0 + 37.4 : y0 + 12.5, h: 0.6, diameter: 14.52, z: 4.49, finish: "metal" },
      { ...cell, y: negativeEnd, h: 0.2, diameter: 13.8, z: 4.85, finish: "metal" }, // flat negative cap
      { ...cell, y: positiveEnd, h: 0.6, diameter: 5.3, z: 9.1, finish: "metal" }, // raised positive button
    ];
  });

export const DEVICE_SHAPES: Record<string, PartShape> = {
  // RDK S100-style desktop adapter. Only the 6 mm barrel diameter is documented for this connector.
  "dc-power-supply-12v": {
    size: { w: 169, d: 54, h: 32, source: S100_ADAPTER, estimate: true }, // approximate 70 W-class brick and shortened DC lead
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: 125, d: 54, h: 30, finish: "black", source: S100_ADAPTER, estimate: true },
      { kind: "box", x: 1, y: 1, z: 30, w: 123, d: 52, h: 1.92, finish: "black", source: S100_ADAPTER, estimate: true },
      { kind: "box", x: 20, y: 9, z: 31.92, w: 61, d: 36, h: 0.08, finish: "grey", label: "12 V DC", source: S100_ADAPTER, estimate: true },
      { kind: "cylinder", x: 124, y: 27, z: 12, diameter: 8, h: 7, axis: "x", finish: "grey", source: S100_ADAPTER, estimate: true }, // strain relief
      { kind: "cylinder", x: 131, y: 27, z: 14, diameter: 4, h: 20, axis: "x", finish: "black", source: S100_ADAPTER, estimate: true },
      { kind: "cylinder", x: 151, y: 27, z: 11.5, diameter: 9, h: 9, axis: "x", finish: "black", source: S100_ADAPTER, estimate: true },
      { kind: "cylinder", x: 160, y: 27, z: 13, diameter: 6, h: 9, axis: "x", finish: "metal", source: S100_ADAPTER, estimate: true }, // plug length estimated
      { kind: "cylinder", x: 168.7, y: 27, z: 14.75, diameter: 2.5, h: 0.35, axis: "x", finish: "black", source: S100_ADAPTER, estimate: true }, // dark plug bore at the tip
    ],
  },

  // Representative 5 mm indicator LED with an axial resistor in series with one leg.
  "led-5mm": {
    size: { w: 6, d: 6, h: 23, source: LED_TUTORIAL, estimate: true }, // envelope includes shortened leads and typical axial resistor
    features: [
      { kind: "led", x: 3, y: 3, z: 17, size: 5, colour: "red", pin: "anode", round: true, source: LED_TUTORIAL, estimate: true },
      { kind: "cylinder", x: 3, y: 3, z: 16.4, diameter: 5.8, h: 0.6, axis: "z", finish: "red", source: LED_TUTORIAL, estimate: true }, // molded flange
      { kind: "box", x: 1.48, y: 2.75, z: 0, w: 0.5, d: 0.5, h: 16.4, finish: "metal", source: LED_TUTORIAL, estimate: true }, // shortened anode lead
      { kind: "box", x: 4.02, y: 2.75, z: 2.5, w: 0.5, d: 0.5, h: 13.9, finish: "metal", source: LED_TUTORIAL, estimate: true }, // shortened cathode lead
      { kind: "cylinder", x: 1.73, y: 3, z: 4, diameter: 2.2, h: 6, axis: "z", finish: "beige", source: LED_TUTORIAL, estimate: true },
      ...([["orange", 4.9], ["orange", 5.8], ["copper", 6.7], ["gold", 8.5]] as const).map(([finish, z]): Feature =>
        ({ kind: "cylinder", x: 1.73, y: 3, z, diameter: 2.23, h: 0.38, axis: "z", finish, source: LED_TUTORIAL, estimate: true })), // 330 Ω ±5% banding, copper finish stands in for the brown multiplier
    ],
  },

  // TowerPro's published 40.7 × 19.7 × 42.9 mm excludes the estimated mounting tab span.
  mg996r: {
    size: { w: 54, d: 19.7, h: 44.4, source: MG996R, estimate: true }, // envelope includes the approximate tabs and horn
    extraSources: [MG996R],
    features: [
      { kind: "box", x: 6.65, y: 0, z: 0, w: 40.7, d: 19.7, h: 8, finish: "black", source: MG996R, estimate: true }, // base
      { kind: "box", x: 6.65, y: 0, z: 8, w: 40.7, d: 19.7, h: 0.55, finish: "grey", source: MG996R, estimate: true }, // case seam
      { kind: "box", x: 6.65, y: 0, z: 8.55, w: 40.7, d: 19.7, h: 25.45, finish: "black", source: MG996R, estimate: true }, // motor case
      { kind: "box", x: 0, y: 0, z: 26, w: 54, d: 19.7, h: 2.6, finish: "black", source: MG996R, estimate: true }, // mount ears seen in the product photo
      { kind: "box", x: 6.65, y: 0, z: 34, w: 40.7, d: 19.7, h: 3, finish: "grey", source: MG996R, estimate: true }, // gearcase section
      { kind: "cylinder", x: 16.5, y: 9.85, z: 37, diameter: 16, h: 2.7, axis: "z", finish: "black", source: MG996R, estimate: true },
      { kind: "cylinder", x: 16.5, y: 9.85, z: 39.7, diameter: 5.9, h: 3.2, axis: "z", finish: "metal", source: MG996R, estimate: true },
      { kind: "box", x: 11.5, y: 7, z: 42.9, w: 27, d: 5.7, h: 1.5, finish: "white", servoHorn: true, source: MG996R, estimate: true },
      { kind: "text", x: 35, y: 9.85, z: 37, w: 18, text: "MG996R", finish: "white", source: MG996R, estimate: true },
      ...[4.5, 15.2].flatMap((y): Feature[] => [3.8, 50.2].map((x) => (
        { kind: "cylinder", x, y, z: 28.6, diameter: 3.3, h: 0.12, axis: "z", finish: "grey", source: MG996R, estimate: true }))), // visual mounting eyelets
    ],
  },

  // Adafruit 4638: 30.5 × 18.5 mm excluding shaft. Shaft faces +x, magnetic encoder sits on the rear.
  "n20-encoder-motor": {
    size: { w: 40.5, d: 18.5, h: 12, source: N20, estimate: true }, // 10 mm shaft and housing height estimated from photos
    features: [
      { kind: "box", x: 5, y: 4.25, z: 0, w: 16, d: 10, h: 12, finish: "metal", source: N20, estimate: true }, // flat-sided silver motor can
      { kind: "box", x: 21, y: 3.25, z: 0.5, w: 9.5, d: 12, h: 11, finish: "gold", source: N20, estimate: true }, // brass gearbox
      { kind: "box", x: 28.5, y: 3.2, z: 0.45, w: 0.55, d: 12.1, h: 11.1, finish: "metal", source: N20, estimate: true }, // gearbox plate seam
      { kind: "cylinder", x: 30.5, y: 9.25, z: 3, diameter: 6, h: 0.8, axis: "x", finish: "gold", source: N20, estimate: true }, // bushing
      { kind: "cylinder", x: 30.5, y: 9.25, z: 4.5, diameter: 3, h: 10, axis: "x", finish: "metal", source: N20, estimate: true }, // output shaft
      { kind: "box", x: 3.4, y: 3.5, z: 0.5, w: 1, d: 15, h: 11, finish: "pcb-green", source: N20, estimate: true }, // edge-on encoder PCB
      { kind: "cylinder", x: 4.4, y: 9.25, z: 3, diameter: 6, h: 0.6, axis: "x", finish: "black", source: N20, estimate: true }, // magnetic disk
      { kind: "box", x: 0, y: 8, z: 1.5, w: 3.4, d: 10, h: 4.5, finish: "white", source: N20, estimate: true }, // six-way harness socket
      ...[5.3, 11.8].map((y): Feature =>
        ({ kind: "box", x: 2.2, y, z: 7.5, w: 1.2, d: 2.2, h: 1.8, finish: "black", source: N20, estimate: true })), // Hall packages stand out on the rear PCB
    ],
  },

  // Representative eight-pixel cut of a 60-pixel/m bare white flex strip.
  "ws2812b-strip": {
    size: { w: stripWidth, d: 10, h: 2, source: RGB_STRIP, estimate: true }, // width and pitch documented; cut length and modeled thickness approximate
    extraSources: [RGB_STRIP],
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: stripWidth, d: 10, h: 0.45, finish: "white", source: RGB_STRIP, estimate: true }, // no weatherproof sleeve
      ...stripCells,
      ...[1, 4, 7].map((y): Feature => ({ kind: "box", x: stripWidth - 2.6, y, z: 0.45, w: 2.2, d: 2, h: 0.07, finish: "copper", source: RGB_STRIP, estimate: true })), // output solder pads
    ],
  },

  // Yellow TT gearmotor. Frame: x along the 70 mm length (can left, gearbox right), y along the shaft axis, z up.
  // Source: Adafruit's dimension drawing 3777_diagram.jpg (top view 70.00/37.00/4.80/9.25/14.00/22.44/20.38, side view 36.60/18.60/19.00/8.70/9.30/2.80).
  // Gearbox through-holes (3.0 mm, 11.30/11.25 apart) are shown as shallow face details.
  "tt-gear-motor": {
    size: { w: 70, d: 36.6, h: 22.44, source: TT_DRAWING }, // drawing: 70.00 long, 36.60 across shaft ends, 22.44 high
    extraSources: [TT_DRAWING],
    features: [
      // gearbox 37.00 long (ends 4.80 before the 70.00 end), 18.60 thick, 22.44 high; drawing top + side views
      { kind: "box", x: 28.2, y: 9.3, z: 0, w: 37, d: 18.6, h: 22.44, finish: "yellow", source: TT_DRAWING },
      // mounting ear: 4.80 long past the gearbox and 2.80 thick (side view); its height/z are not dimensioned
      { kind: "box", x: 65.2, y: 17.2, z: 8.72, w: 4.8, d: 2.8, h: 5, finish: "yellow", source: TT_DRAWING, estimate: true }, // length 4.80 and thickness 2.80 read; height 5 and z read from the drawing's scale only
      // motor can: 19.00 thick (side view), 20.38 high (top view); its 28.2 length, including the rear cap, is 70 - 37 - 4.8 and its z centring is read from the drawing
      { kind: "box", x: 3.5, y: 9.1, z: 0.84, w: 24.7, d: 19, h: 20.38, finish: "metal", source: TT_DRAWING, estimate: true },
      // double D-shaft through the gearbox: diameter 5.40, 14.00 from the ear end (x = 56.0, 9.25 from the gearbox end + 4.80), sticks out 8.70 on one side and 9.30 on the other (36.60 overall). Height of axis: centre of the 22.44 profile (read)
      { kind: "cylinder", x: 56, y: 0, z: 8.52, diameter: 5.4, h: 36.6, axis: "y", finish: "white", source: TT_DRAWING },
      { kind: "box", x: 0, y: 9.1, z: 0.84, w: 3.5, d: 19, h: 20.38, finish: "white", source: ADAFRUIT_TT, estimate: true }, // molded rear cap and terminal lugs sized from photos
      ...[13.3, 23.3].map((y): Feature => ({ kind: "box", x: 0, y, z: 20.95, w: 2.5, d: 2, h: 1.1, finish: "copper", source: ADAFRUIT_TT, estimate: true })),
      ...[33.3, 44.55].map((x): Feature =>
        ({ kind: "box", x: x - 1.1, y: 9.15, z: 15.5, w: 2.2, d: 0.2, h: 2.2, finish: "grey", source: TT_DRAWING, estimate: true })), // face details locate the dimensioned mounting holes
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
      { kind: "box", x: 6.9, y: 4.2, z: 27.5, w: 22, d: 4, h: 1.5, finish: "white", servoHorn: true, source: KJELL, estimate: true }, // single-arm horn: shape in the drawing, size not printed
      { kind: "text", x: 21.6, y: 6.2, z: 22.7, w: 9, text: "SG90", finish: "white", source: KJELL, estimate: true }, // marking adapted to visible top of the case
      ...[2.3, 29.7].map((x): Feature =>
        ({ kind: "cylinder", x, y: 6.2, z: 18.1, diameter: 2, h: 0.15, axis: "z", finish: "grey", source: KJELL, estimate: true })), // mount eyelets
    ],
  },

  // Feetech STS3215. Frame: x along the 45.23 length, y 24.73 wide, z up, output spline up. Source: Feetech spec p.6/8 section 9 drawing (45.23, 24.73, 36.5 overall, 29, 3.4, 4.1, 12.5, O6, "25T/OD5.9mm" horn type from 6-9) + Waveshare wiki "45.22mm x 35mm x 24.72mm".
  // The drawing shows four corner screw bosses, represented by the visible heads on the top shell.
  // UNRESOLVED: the drawing's side view also prints 35 and 32; Waveshare gives 35 as the middle dimension. The 29 case height here follows 3.4 + 29 + 4.1 = 36.5.
  sts3215: {
    size: { w: 45.23, d: 24.73, h: 36.5, source: STS_SPEC },
    extraSources: [],
    features: [
      { kind: "box", x: 0, y: 0, z: 4.1, w: 45.23, d: 24.73, h: 24.8, finish: "black", source: STS_SPEC, estimate: true }, // 45.23 x 24.73 printed; the lower body uses 24.8 of the total 29 case height, one reading of the drawing (35/32 also printed, Waveshare says 35)
      { kind: "cylinder", x: 10.2, y: 12.365, z: 33.1, diameter: 5.9, h: 3.4, axis: "z", finish: "metal", source: STS_SPEC }, // output spline: OD 5.9 (6-9), 3.4 high (drawing); x 10.2 from the end is scaled off the drawing
      { kind: "cylinder", x: 10.2, y: 12.365, z: 0, diameter: 6, h: 4.1, axis: "z", finish: "metal", source: STS_SPEC }, // bottom boss: O6 and 4.1 printed
      { kind: "box", x: 0, y: 0, z: 28.9, w: 45.23, d: 24.73, h: 0.7, finish: "grey", source: STS_SPEC, estimate: true }, // housing seam
      { kind: "box", x: 0, y: 0, z: 29.6, w: 45.23, d: 24.73, h: 3.5, finish: "black", source: STS_SPEC, estimate: true }, // top shell above the seam
      { kind: "text", x: 30.5, y: 12.365, z: 33.1, w: 23, text: "STS3215", finish: "white", source: STS_WAVESHARE, estimate: true }, // top marking placement chosen for visibility
      ...[3.2, 21.53].flatMap((y): Feature[] => [3.2, 42.03].map((x) => (
        { kind: "cylinder", x, y, z: 33.1, diameter: 2.6, h: 0.18, axis: "z", finish: "metal", source: STS_SPEC, estimate: true }))), // four corner screw heads
      // two 5264 3P sockets 12.5 mm from the shaft (drawing), on the underside next to the boss; width/length scaled off the drawing
      { kind: "box", x: 21.3, y: 3, z: 4.1, w: 5, d: 8.5, h: 1.5, finish: "white", source: STS_SPEC, estimate: true },
      { kind: "box", x: 21.3, y: 13.2, z: 4.1, w: 5, d: 8.5, h: 1.5, finish: "white", source: STS_SPEC, estimate: true },
    ],
  },

  // NEMA 17, Pololu 2267 = Songyang SY42STH38-1684A. Frame: shaft along x (tip at x = 0), 42.3 square body lying flat. Source: datasheet drawing (42.3 max, 38 +-1 body, 24 +-1 shaft, O5 shaft, O22 pilot, 31 +-0.2 holes, 4-M3 depth 4.5, leads 300 +-10 UL1007 AWG26).
  // The four front M3 openings are represented by shallow face details.
  "nema17-stepper": {
    size: { w: 62, d: 42.3, h: 42.3, source: POLOLU }, // 24 shaft past the flange + 38 body; 42.3 square (product page: "42.3 mm square x 38 mm")
    extraSources: [NEMA_SHEET],
    features: [
      { kind: "box", x: 28, y: 0.5, z: 0.5, w: 30, d: 41.3, h: 41.3, finish: "black", source: NEMA_SHEET, estimate: true }, // dark stator between the two end bells
      { kind: "box", x: 24, y: 0, z: 0, w: 4, d: 42.3, h: 42.3, finish: "metal", source: NEMA_SHEET, estimate: true }, // end-bell thickness read from the drawing
      { kind: "box", x: 58, y: 0, z: 0, w: 4, d: 42.3, h: 42.3, finish: "metal", source: NEMA_SHEET, estimate: true },
      ...[5.65, 36.65].flatMap((y): Feature[] => [5.65, 36.65].map((z) => (
        { kind: "box", x: 23.9, y: y - 1.1, z: z - 1.1, w: 0.12, d: 2.2, h: 2.2, finish: "grey", source: NEMA_SHEET, estimate: true }))), // front mounting bores are 31 mm on center; insets mark the openings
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
      { kind: "box", x: 52, y: 61, z: 12, w: 5, d: 5, h: 2, finish: "grey", source: ADAFRUIT_4AA, estimate: true }, // visible slider in the end block
    ],
  },

  // 6xAA holder: Adafruit product 248 (104 x 66 x 19 mm, 5.5/2.1 plug on a 20 cm cord) stands for it; same reading as the 4-pack (6 cells across 104, axis along y).
  "aa-pack-6": {
    size: { w: 104, d: 66, h: 19, source: ADAFRUIT_6AA, estimate: true },
    extraSources: [ADAFRUIT_6AA],
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: 104, d: 66, h: 9, finish: "black", source: ADAFRUIT_6AA, estimate: true }, // 104 x 66 x 19 printed; the tray depth is chosen as for the 4-pack
      ...cellRow(6, 13.25, 15.5, 2.5),
      { kind: "box", x: 1, y: 54, z: 0, w: 102, d: 11, h: 12, finish: "black", source: ADAFRUIT_6AA, estimate: true }, // molded end rail
      { kind: "cylinder", x: 94, y: 59, z: 8.5, diameter: 5.5, h: 9, axis: "x", finish: "metal", source: ADAFRUIT_6AA, estimate: true }, // shortened detachable lead represented by its visible barrel tip
      { kind: "cylinder", x: 85, y: 59, z: 8, diameter: 6.5, h: 9, axis: "x", finish: "black", source: ADAFRUIT_6AA, estimate: true }, // plug grip
    ],
  },

  // 2S LiPo: Hobbyking Rhino 1000 mAh 2S 20C. The page returned 403 to my fetch; 75 x 35 x 14.7 mm (71 g) is from a search result quoting that page, so RE-CHECK. XT60 plug and lead sizes are not in it.
  // Frame: x along the 75 mm length, leads out of the +x end.
  "lipo-2s": {
    size: { w: 105, d: 35, h: 16, source: LIPO_PACK, estimate: true },
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: 75, d: 35, h: 14.7, finish: "blue", source: LIPO_PACK, estimate: true }, // from a search-result quote of the page, not read on the page itself
      { kind: "box", x: 7.5, y: 4, z: 14.7, w: 60, d: 27, h: 0.08, finish: "white", label: "RHINO", source: LIPO_PACK, estimate: true }, // approximate label sticker
      { kind: "text", x: 37.5, y: 23, z: 14.8, w: 45, text: "2S  1000 mAh", finish: "black", source: LIPO_PACK, estimate: true }, // rating line location approximated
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
      { kind: "box", x: 0, y: 0, z: 0, w: 120, d: 55, h: 31.5, finish: "black", source: ADAFRUIT_PSU, estimate: true }, // the page's "12cm x 55cm x 33cm" taken as 120 x 55 x 33 mm; axis order not labelled
      { kind: "box", x: 1, y: 1, z: 31.5, w: 118, d: 53, h: 1.5, finish: "black", source: ADAFRUIT_PSU, estimate: true }, // molded lid seam
      { kind: "box", x: 21, y: 11, z: 33, w: 64, d: 33, h: 0.09, finish: "grey", label: "12 V / 5 A", source: ADAFRUIT_PSU, estimate: true }, // approximate rating sticker
      { kind: "cylinder", x: 119.8, y: 27.5, z: 12.5, diameter: 8, h: 6.2, axis: "x", finish: "grey", source: ADAFRUIT_PSU, estimate: true }, // molded strain relief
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
      { kind: "cylinder", x: 27, y: 27, z: 22.3, diameter: 35.29, h: 3.4, axis: "z", finish: "grey", source: LD19_SHEET, estimate: true }, // lower portion of the 12.60 mm head
      { kind: "cylinder", x: 27, y: 27, z: 25.7, diameter: 34.9, h: 6.1, axis: "z", finish: "black", source: LD19_SHEET, estimate: true }, // dark scan window band
      { kind: "cylinder", x: 27, y: 27, z: 31.8, diameter: 35.29, h: 3.1, axis: "z", finish: "grey", source: LD19_SHEET, estimate: true }, // rotating head: O35.29, 12.60 tall (drawing)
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
      { kind: "cylinder", x: 12.5, y: 14.5, z: 7.425, diameter: 5.75, h: 3.875, axis: "z", finish: "black", cap: "glass", source: CM3_BRIEF, estimate: true }, // O5.75 printed; height one reading of the side view (3.875 / 2.75 steps)
      { kind: "box", x: 10.9, y: 5.2, z: 4.32, w: 3.2, d: 3.9, h: 0.12, finish: "gold", source: CM3_BRIEF, estimate: true }, // flex tail visible beneath the lens block
      { kind: "text", x: 12.5, y: 21.7, z: 4.32, w: 14, text: "Camera Module 3", finish: "white", source: CM3_BRIEF, estimate: true }, // top marking placement chosen for visibility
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
      { kind: "cylinder", x: 12.4, y: 15.6, z: 3.65, diameter: 5, h: 3.6, axis: "z", finish: "black", cap: "glass", source: RDK_CAM_SHEET, estimate: true }, // lens barrel: diameter not printed
      { kind: "box", x: 10.3, y: 5, z: 1, w: 4.2, d: 6.4, h: 0.12, finish: "gold", source: RDK_CAM_SHEET, estimate: true }, // sensor flex tail
      { kind: "box", x: 3, y: 0.4, z: 3, w: 19, d: 1.4, h: 0.3, finish: "grey", source: RDK_CAM_SHEET, estimate: true }, // visible connector latch
      { kind: "box", x: 1.57, y: 0, z: 1.0, w: 21.86, d: 5, h: 2, finish: "white", source: RDK_CAM_SHEET, estimate: true }, // 21.86 printed; depth and height not
    ],
  },

  // RDK X5 power adapter, sheet p.1: case 71.3 x 43.3 (top) x 37.0 (side), USB-C plug "7 +-0.3", cable 1200 +-20 (only a 25 mm stub drawn), 18AWG. CN/US/EU/UK pin sets are not dimensioned and not drawn.
  // Frame: case from x = 32 (the cable stub and plug fill x 0..32), y 43.3, z 37.0.
  "rdk-x5-power-adapter": {
    size: { w: 103.3, d: 43.3, h: 37, source: RDK_PSU_SHEET, estimate: true }, // case 71.3 x 43.3 x 37.0 printed; width adds the drawn cable stub and plug
    features: [
      { kind: "box", x: 32, y: 0, z: 0, w: 71.3, d: 43.3, h: 35.8, finish: "black", source: RDK_PSU_SHEET, estimate: true },
      { kind: "box", x: 33, y: 1, z: 35.8, w: 69.3, d: 41.3, h: 1.2, finish: "black", source: RDK_PSU_SHEET, estimate: true }, // lid inset
      { kind: "box", x: 51, y: 6, z: 37, w: 34, d: 31, h: 0.09, finish: "grey", label: "RDK X5", source: RDK_PSU_SHEET, estimate: true }, // rating label footprint approximated
      { kind: "cylinder", x: 26, y: 21.65, z: 14.3, diameter: 8.4, h: 7, axis: "x", finish: "grey", source: RDK_PSU_SHEET, estimate: true }, // molded strain relief
      { kind: "cylinder", x: 7, y: 21.65, z: 15.65, diameter: 5.7, h: 25, axis: "x", finish: "black", source: RDK_PSU_SHEET, estimate: true }, // cable stub; 18AWG sheet figure, drawn diameter assumed
      { kind: "box", x: 0, y: 17.45, z: 17.0, w: 7, d: 8.4, h: 3, finish: "metal", source: RDK_PSU_SHEET, estimate: true }, // USB-C plug: 7 +-0.3 printed (read as its length); 8.4 x 3 are the usual USB-C plug size, not on the sheet
    ],
  },
  mg90s: {
    // Tower Pro: "Dimension: 22.8×12.2×28.5mm" (the case, to the top of its gear housing).
    // ProtoSupplies: "Motor Height (w/ shaft) 32mm", "Motor Width (w/ ears) 32mm".
    size: { w: 32, d: 12.2, h: 32, source: MG90S_PROTO, estimate: true }, // w and h printed; the horn above the shaft is left inside them
    features: [
      { kind: "box", x: 4.6, y: 0, z: 0, w: 22.8, d: 12.2, h: 22.5, finish: "graphite", source: MG90S_TOWERPRO, estimate: true }, // 22.8 x 12.2 printed; the split of the 28.5 height between case and gear housing is not
      { kind: "box", x: 0, y: 0, z: 15.6, w: 32, d: 12.2, h: 2.5, finish: "graphite", source: MG90S_PROTO, estimate: true }, // 32 across the ears printed; their height on the case and thickness are not (placed as on the SG90)
      { kind: "cylinder", x: 10.4, y: 6.1, z: 22.5, diameter: 11.6, h: 6, axis: "z", finish: "graphite", source: MG90S_TOWERPRO, estimate: true }, // gear housing: top at the printed 28.5; diameter and place not printed
      { kind: "cylinder", x: 10.4, y: 6.1, z: 28.5, diameter: 4.8, h: 2, axis: "z", finish: "gold", source: MG90S_TOWERPRO, estimate: true }, // output shaft: "servo gear set and shaft to aluminum 6061-T6"; size not printed
      { kind: "box", x: 6.9, y: 4.1, z: 30.5, w: 22, d: 4, h: 1.5, finish: "white", servoHorn: true, source: MG90S_TOWERPRO, estimate: true }, // one of the "servo arms" included; size not printed
      { kind: "text", x: 21.6, y: 6.1, z: 22.5, w: 9, text: "MG90S", finish: "white", source: MG90S_TOWERPRO, estimate: true },
      ...[2.3, 29.7].map((x): Feature =>
        ({ kind: "cylinder", x, y: 6.1, z: 18.1, diameter: 2, h: 0.15, axis: "z", finish: "grey", source: MG90S_PROTO, estimate: true })), // mount eyelets: place not printed
    ],
  },
  "lipo-3s": {
    // No 3S pack's page could be read (see the part's own file): the 2S pack's footprint with one more cell's thickness. A look, not a figure.
    size: { w: 105, d: 35, h: 23, source: LIPO_PACK, estimate: true },
    features: [
      { kind: "box", x: 0, y: 0, z: 0, w: 75, d: 35, h: 22, finish: "blue", source: LIPO_PACK, estimate: true }, // three cells of the 2S pack's 7.35 mm each
      { kind: "box", x: 7.5, y: 4, z: 22, w: 60, d: 27, h: 0.08, finish: "white", source: LIPO_PACK, estimate: true }, // label sticker
      { kind: "text", x: 37.5, y: 23, z: 22.1, w: 45, text: "3S  1000 mAh", finish: "black", source: LIPO_PACK, estimate: true },
      { kind: "cylinder", x: 75, y: 14, z: 9, diameter: 2.5, h: 15, axis: "x", finish: "red", source: LIPO_PACK, estimate: true }, // leads: not in any document
      { kind: "cylinder", x: 75, y: 21, z: 9, diameter: 2.5, h: 15, axis: "x", finish: "black", source: LIPO_PACK, estimate: true },
      { kind: "box", x: 90, y: 13.5, z: 3.5, w: 15.6, d: 8, h: 16, finish: "yellow", source: LIPO_PACK, estimate: true }, // XT60 shell, as on the 2S pack
    ],
  },
  "battery-9v": {
    // Energizer 522, "Industry Standard Dimensions, mm": 26.50 / 24.50 wide, 17.50 / 15.50 thick,
    // 48.50 / 46.50 high over the terminals, body "46.40 Maximum". Drawn lying on its wide face,
    // terminals toward −x (the end the bench and the preview look at), at the maximum of each range.
    size: { w: 48.5, d: 26.5, h: 17.5, source: ENERGIZER_522 },
    features: [
      { kind: "box", x: 2.1, y: 0, z: 0, w: 46.4, d: 26.5, h: 17.5, finish: "black", source: ENERGIZER_522 },
      { kind: "box", x: 33.5, y: 0, z: 17.5, w: 15, d: 26.5, h: 0.08, finish: "metal", source: ENERGIZER_522, estimate: true }, // the label's band: a look
      { kind: "text", x: 19, y: 13.25, z: 17.6, w: 20, text: "9 V", finish: "white", source: ENERGIZER_522, estimate: true },
      // "Terminal: Miniature Snap": two studs 2.1 mm proud (48.50 − 46.40). The drawing's 12.95 / 12.45 between
      // them is read as their centre spacing; their diameters are not printed.
      { kind: "cylinder", x: 0, y: 6.9, z: 5.9, diameter: 5.7, h: 2.1, axis: "x", finish: "metal", source: ENERGIZER_522, estimate: true },
      { kind: "cylinder", x: 0, y: 19.6, z: 4.75, diameter: 8, h: 2.1, axis: "x", finish: "metal", source: ENERGIZER_522, estimate: true },
    ],
  },
};
