import { printedTrace, type PartShape } from "../shapes";

// Module shapes for the 3D bench (R169). Frame as in ../shapes.ts: mm from the
// footprint's lower-left corner, z up from the PCB's bottom face.
// Conventions used below (check against the renderer):
//  - box / chip / fins / screen: x,y is the lower-left CORNER of the footprint
//    as it lies on the board (w along x, d along y, no rotation applied; a chip's
//    legs are on its two long sides).
//  - cylinder / led: x,y is the CENTRE.  header: x,y is the first pin's centre.
//  - Every `pcb` carries estimate:true ONLY because its thickness (1.6 mm, the
//    usual board) is in none of the documents; its outline and holes are as noted.
//  - Header `style` (male-up / male-down) and heights (plastic 2.5 + pin to
//    about 8.5 above the board top) are estimates unless a comment says otherwise;
//    the headers' places and pitch are as noted.
//  - "scaled" = measured off a dimensioned photo/drawing in the cited document
//    at its printed scale (error about 0.5 mm), so flagged estimate:true.

const T = 1.6; // estimated PCB thickness

// ---- documents (same URLs as the parts' own `sources` where they have them)
const HCSR04_DS = "https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf";
const TCT40 = "https://docs.sparkfun.com/SparkFun_Ultrasonic_Distance_Sensor-Qwiic/assets/component_documentation/TCT40-16-T-R.pdf";
const BRACKET = "https://protosupplies.com/product/hcsr04-ultrasonic-range-finder-module-bracket/";
const L298 = "https://www.st.com/resource/en/datasheet/l298.pdf";
const L298_MODULE = "https://www.handsontec.com/dataspecs/L298N%20Motor%20Driver.pdf";
const ARDUCAM_DRAWING = "https://www.arducam.com/wp-content/uploads/2019/03/arducam-2mp-drawingjpg.jpg";
const L78M = "https://www.st.com/resource/en/datasheet/l78m.pdf";
const TB_DS = "https://cdn.sparkfun.com/datasheets/Robotics/TB6612FNG.pdf";
const TB_BRD = "https://cdn.sparkfun.com/assets/4/0/c/e/4/SparkFun_Motor_Driver-TB6612FNG_v11c.zip";
const A4988_DS = "https://www.allegromicro.com/-/media/files/datasheets/a4988-datasheet.pdf";
const DRV8825_DIM = "https://www.pololu.com/file/0J1075/drv8825-stepper-motor-driver-carrier-high-current-dimension-diagram.pdf";
const DRV8825_DS = "https://www.ti.com/lit/ds/symlink/drv8825.pdf";
const POLOLU_DIM = "https://a.pololu-files.com/picture/0J10061.1200.jpg?28dcebcb0b7b778f9af83cdb52c0ef8a";
const PCA_NXP = "https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf";
const PCA_BRD = "https://github.com/adafruit/Adafruit-16-Channel-PWM-Servo-Driver-PCB";
const MPU_DS = "https://cdn.sparkfun.com/datasheets/Components/General%20IC/PS-MPU-6000A.pdf";
const GY521_SHOP = "https://fluxworkshop.com/collections/abd-sensors/products/bdaa100044-gy-521-mpu-6050";
const BOSCH = "https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf";
const BME_BRD = "https://github.com/adafruit/Adafruit-BME280-Breakout-PCB";
const AZ_GY302 = "https://cdn.shopify.com/s/files/1/1509/1638/files/GY-302_Licht_Sensor_Modul_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf";
const BH1750_DS = "https://wemos-docs.readthedocs.io/en/latest/_static/files/bh1750fvi-tr.pdf";
const ADA_RTC_SHOP = "https://www.adafruit.com/product/3013";
const DS3231_DS = "https://cdn-shop.adafruit.com/product-files/3013/DS3231.pdf";
const OLED_DRAW = "https://www.lcdwiki.com/res/MC096GX/MC096GX-size-EN.jpg";
const SH1106_DS = "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-OLED13-637_Datasheet.pdf";
const WS091_PAGE = "https://www.waveshare.com/0.91inch-oled-module.htm";
const WS049_PAGE = "https://www.waveshare.com/0.49inch-OLED-Module.htm";
const HC05_DIM = "https://components101.com/sites/default/files/inline-images/HC-05-Dimensions.png";
const HC05_PROTO = "https://protosupplies.com/product/hc-05-zs-040-bluetooth-module/";
const HC05_MOD = "https://asset.conrad.com/media10/add/160267/c1/-/en/002268248DS00/tehnicni-podatki-2268248-tru-components-tc-9072992-bluetooth-prenosni-modul-1-kos.pdf";
const TCRT_MANUAL = "https://shillehtek.com/blogs/shillehtek-product-manuals/tcrt5000-ir-reflective-line-follower-sensor-for-arduino-robot-manual";
const TCRT_VISHAY = "https://www.vishay.com/docs/83760/tcrt5000.pdf";
const LLS_BRD = "https://github.com/sparkfun/Logic_Level_Converter";
const WAVESHARE_WIKI = "https://www.waveshare.com/wiki/Bus_Servo_Adapter_(A)";
const WAVESHARE_SCH = "https://files.waveshare.com/wiki/Bus-Servo-Adapter-(A)/Bus%20Servo%20Adapter%20(A)-Sch.pdf";
const DTS61 = "https://raw.github.com/watterott/StarterKit-Arduino/master/datasheets/DTS61.pdf";
// Omron's SS subminiature basic switch catalog: the case drawing's 19.8, 10.2 and 6.4 mm.
// Handson Technology's guides: the I2C 1602 module ("Board Size: 80x36 mm") and the MAX7219 8x8 module
// ("Module size: 5 x 3.2 x 1.5cm (L x W x H)").
// The new displays (R199): each document is one of the part's own sources.
const SEEED_4DIGIT = "https://wiki.seeedstudio.com/Grove-4-Digit_Display/";
const AZ_8DIGIT =
  "https://cdn.shopify.com/s/files/1/1509/1638/files/8-Bit_7-Segment_LED_Display_Datenblatt_AZ-Delivery_Vertriebs_GmbH.pdf";
const ADA_1911 = "https://www.adafruit.com/products/1911";
const WAVESHARE_213 = "https://www.waveshare.com/wiki/2.13inch_e-Paper_HAT_Manual";
const LCD1602_GUIDE = "https://www.handsontec.com/dataspecs/module/I2C_1602_LCD.pdf";
const MAX7219_GUIDE = "https://www.handsontec.com/dataspecs/display/MAX7219-8x8.pdf";
// Xiamen Ocular's GDM1602K: "Module dimension 80.0x36.0", "Viewing area 64.5x16.4".
const GDM1602K = "https://www.sparkfun.com/datasheets/LCD/GDM1602K.pdf";
const OMRON_SS = "https://omronfs.omron.com/en_US/ecb/products/pdf/en-ss.pdf";
// DisplayModule's HDMI micro OLED kit (R201): the adapter's sheet ("Outline | 37.5*16 mm") and the display's
// datasheet ("Panel Dimension 21.443 × 15.623 × 1.5 mm", "Active Area 15.8 × 8.99 mm").
const DM_KIT_SHEET = "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-ADTTR-028-1_1.pdf";
const DM_PANEL_SHEET = "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-OLEDC070-661_Datasheet.pdf";

export const MODULE_SHAPES: Record<string, PartShape> = {
  // ------------------------------------------------------------------ HC-SR04
  "hc-sr04": {
    // "Dimension 45*20*15mm" (HC-SR04 datasheet, Electric Parameter table).
    size: { source: HCSR04_DS, w: 45, d: 20, h: 15 },
    extraSources: [TCT40, BRACKET],
    features: [
      // Outline 45 x 20: datasheet table. Thickness 1.6: estimate. Colour: look.
      { kind: "pcb", source: HCSR04_DS, estimate: true, x: 0, y: 0, w: 45, d: 20, t: T, finish: "pcb-blue" },
      // Transducer can: 16 mm diameter, 12 mm tall (TCT40-16T/R drawing, page 1, the
      // part these modules use). Centre spacing 26 mm: only the bracket maker's
      // "sensor hole offset 26 mm" (not a module drawing) so estimate; the can's
      // z (3.0) is chosen so its top meets the datasheet's 15 mm overall height.
      { kind: "cylinder", source: TCT40, estimate: true, x: 9.5, y: 10, z: 3.0, diameter: 16, h: 12, axis: "z", cap: "grille", finish: "metal" },
      { kind: "cylinder", source: TCT40, estimate: true, x: 35.5, y: 10, z: 3.0, diameter: 16, h: 12, axis: "z", cap: "grille", finish: "metal" },
      // Crystal can lying between the transducers: HC-49S-like 11.05 x 4.65 x 3.5. No
      // document gives this module's crystal or its place.
      { kind: "box", source: HCSR04_DS, estimate: true, x: 20.2, y: 6, z: T, w: 4.65, d: 11.05, h: 3.5, finish: "metal", label: "crystal" },
      // 4-pin 2.54 mm header, order VCC, Trig, Echo, GND = the def's pins (datasheet
      // pin list and the "Vcc Trig Echo GND" figure). Place on the board: estimate.
      // Pins (R182): the figure is the module's face, cans toward the viewer and pins down, Vcc at the left: this
      // frame's view from above with the header on the low-y edge, so Vcc is the first (lowest-x) pin.
      { kind: "header", source: HCSR04_DS, estimate: true, x: 18.7, y: 1.5, z: T, pins: 4, rows: 1, pitch: 2.54, along: "x", style: "male-up", pinIds: ["vcc", "trig", "echo", "gnd"] },
    ],
  },

  // -------------------------------------------------------------------- L298N
  "l298n": {
    // Board 43 x 43 mm: handsontec "Board Dimension" figure (page 3, both arrows 43 mm).
    // Height 27 mm: the same sheet's "Size: 3.4cm x 4.3cm x 2.7cm" (its 3.4 cm
    // contradicts its own 43 x 43 figure, so only the 2.7 cm is taken).
    size: { source: L298_MODULE, w: 43, d: 43, h: 27 },
    extraSources: [],
    features: [
      // Outline 43 x 43: figure, page 3. Holes: scaled off that photo (4 corners,
      // about 3.2 mm); thickness estimated.
      { kind: "pcb", source: L298_MODULE, estimate: true, x: 0, y: 0, w: 43, d: 43, t: T, finish: "pcb-red",
        holes: [[2.9, 3.3, 3.2], [40.0, 3.3, 3.2], [2.9, 40.4, 3.2], [40.0, 40.4, 3.2]] },
      // Screw terminals (blue): footprints scaled from the page 3 photo (output A top,
      // +5V/GND/+12V left, output B bottom); 5.08 mm pitch; height 10 is an estimate.
      { kind: "box", source: L298_MODULE, estimate: true, x: 8.0, y: 35.3, z: T, w: 10.8, d: 7.5, h: 10, terminals: 2, finish: "blue", label: "OUT1/OUT2" },
      { kind: "box", source: L298_MODULE, estimate: true, x: 0.2, y: 21.9, z: T, w: 7.4, d: 15.4, h: 10, terminals: 3, finish: "blue", label: "+12V GND +5V" },
      { kind: "box", source: L298_MODULE, estimate: true, x: 8.0, y: 0.5, z: T, w: 10.8, d: 7.7, h: 10, terminals: 2, finish: "blue", label: "OUT3/OUT4" },
      // L298N Multiwatt15 vertical: body thickness A = 5 mm, length H1/H2 = 19.6-20.2
      // (ST L298 datasheet, Table 6, Multiwatt15L V; 19.9 taken); leads 1.27 mm pitch,
      // 17.78 mm across (G1). Place scaled from the module photo; its height above
      // the board (3.8 + 20) is inferred from "L" 22.2 mm: estimate.
      { kind: "box", source: L298, estimate: true, x: 27.7, y: 11.65, z: 3.8, w: 5, d: 19.9, h: 20, finish: "black", label: "L298N" },
      // Heatsink fins: 7 plates, 24.5 mm long along y and 9.8 deep along x, scaled
      // off the photo; height set so its top meets the 27 mm overall figure.
      { kind: "fins", source: L298_MODULE, estimate: true, x: 33.2, y: 9.9, z: 3.8, w: 9.8, d: 24.5, h: 23.2, fins: 7, finish: "black" },
      // 78M05 regulator (TO-252): place scaled from the photo; body size assumed
      // from the regulator's package (L78M datasheet is the part's own source, its
      // DPAK drawing was not read).
      { kind: "box", source: L78M, estimate: true, x: 14.5, y: 11.1, z: T, w: 6.8, d: 10.2, h: 2.3, finish: "black", label: "78M05" },
      // Two electrolytic capacitors "220 35V" (printed on them in the photo); diameter 8 and height 12 are estimates, places scaled.
      { kind: "cylinder", source: L298_MODULE, estimate: true, x: 17.1, y: 29.2, z: T, diameter: 8, h: 12, axis: "z", cap: "vent", finish: "black" },
      { kind: "cylinder", source: L298_MODULE, estimate: true, x: 9.5, y: 14.4, z: T, diameter: 8, h: 12, axis: "z", cap: "vent", finish: "black" },
      // Eight output diodes (4 above, 4 below the chip), SMA 4.3 x 2.6 body assumed.
      ...[20.6, 24.7, 29.0, 33.1].flatMap((x) => [
        { kind: "box" as const, source: L298_MODULE, estimate: true, x, y: 36.55, z: T, w: 2.6, d: 4.3, h: 2.3, finish: "black" as const },
        { kind: "box" as const, source: L298_MODULE, estimate: true, x, y: 2.45, z: T, w: 2.6, d: 4.3, h: 2.3, finish: "black" as const },
      ]),
      // 6-pin control header ENA, IN1..IN4, ENB (the photo's "A Enable / Logic Input /
      // B Enable" group): 2.54 pitch, 12.7 span read off the photo (5 pitches = 112 px = 12.8 mm).
      // Pins (R182): the photo's order runs ENA, IN1 .. IN4, ENB from output A's end, where the ENA jumper sits (y 18.8 below), so from ENB at the first pin.
      { kind: "header", source: L298_MODULE, estimate: true, x: 1.9, y: 7.3, z: T, pins: 6, rows: 1, pitch: 2.54, along: "y", style: "male-up", pinIds: ["enb", "in4", "in3", "in2", "in1", "ena"] },
      // Jumper caps: ENA, ENB (on the header's ends) and the 5V-EN jumper beside the capacitor.
      { kind: "box", source: L298_MODULE, estimate: true, x: 0.6, y: 18.8, z: T, w: 5.2, d: 2.6, h: 6, finish: "black", label: "ENA jumper" },
      { kind: "box", source: L298_MODULE, estimate: true, x: 0.6, y: 6.0, z: T, w: 5.2, d: 2.6, h: 6, finish: "black", label: "ENB jumper" },
      { kind: "box", source: L298_MODULE, estimate: true, x: 9.8, y: 28.8, z: T, w: 2.6, d: 5.2, h: 6, finish: "black", label: "5V-EN jumper" },
      // Power LED (the photo shows one beside the 5V jumper): place scaled.
      { kind: "led", source: L298_MODULE, estimate: true, x: 11.1, y: 24.2, z: T, size: 2, colour: "red", pin: "power" },
    ],
  },

  // ----------------------------------------------------------------- TB6612FNG
  "tb6612fng": {
    // SparkFun ROB-14451 board file: outline 20.32 x 20.32 mm (0.8 x 0.8 in, also on the product page).
    // Height: board + 1.2 chip + header (estimated).
    size: { source: TB_BRD, estimate: true, w: 20.32, d: 20.32, h: 10.1 },
    extraSources: [TB_BRD, "https://www.sparkfun.com/products/14451"],
    features: [
      // Outline: Eagle .brd (SparkFun_Motor_Driver-TB6612FNG_v11c, <plain> layer 20). Thickness estimated.
      { kind: "pcb", source: TB_BRD, estimate: true, x: 0, y: 0, w: 20.32, d: 20.32, t: T, finish: "pcb-red" },
      // SSOP24-P-300-0.65A: body 7.8 x 5.6 mm, height 1.2 (1.6 max), 24 leads at 0.65 pitch
      // (Toshiba datasheet page 8). Centre (10.16, 8.89), long axis along y: .brd U1, rotated 270.
      { kind: "chip", source: TB_DS, x: 7.36, y: 4.99, z: T, w: 5.6, d: 7.8, h: 1.2, package: "soic", pins: 24, label: "TB6612FNG" },
      // Two 8-pin rows, 2.54 pitch, first pin y = 1.27, rows at x = 2.54 and 17.78 (.brd JP1, JP2). Fitting
      // (SparkFun ships it with plain holes) and style are not documented: estimate.
      // Pins (R182): the .brd's nets from y 1.27 up: JP1 GND, B01, B02, A02, A01, GND, VCC, VM; JP2 GND, PWMB, BIN2, BIN1, STBY, AIN1, AIN2, PWMA (the silkscreen agrees).
      { kind: "header", source: TB_BRD, estimate: true, x: 2.54, y: 1.27, z: T, pins: 8, rows: 1, pitch: 2.54, along: "y", style: "male-up", pinIds: ["gnd2", "bo1", "bo2", "ao2", "ao1", "gnd1", "vcc", "vm"] },
      { kind: "header", source: TB_BRD, estimate: true, x: 17.78, y: 1.27, z: T, pins: 8, rows: 1, pitch: 2.54, along: "y", style: "male-up", pinIds: ["gnd3", "pwmb", "bin2", "bin1", "stby", "ain1", "ain2", "pwma"] },
    ],
  },

  // --------------------------------------------------------------------- A4988
  "a4988": {
    // Pololu A4988 carrier: "0.6 in x 0.8 in" (product-page dimension picture) = 15.24 x 20.32 mm.
    size: { source: POLOLU_DIM, estimate: true, w: 15.24, d: 20.32, h: 10.1 },
    extraSources: [POLOLU_DIM],
    features: [
      { kind: "pcb", source: POLOLU_DIM, estimate: true, x: 0, y: 0, w: 15.24, d: 20.32, t: T, finish: "pcb-green" },
      // Two 8-pin rows. Read off the dimension picture (bottom view, 0.1 in grid): 0.1 in
      // pitch, rows 0.55 in apart (1.27 in from each edge), first pin 1.27 mm from the end.
      // The chip rows read left to right in the picture's mirror; the layout is symmetrical.
      // "male-down" is the user's brief; the picture shows plain holes.
      { kind: "header", source: POLOLU_DIM, estimate: true, x: 1.27, y: 1.27, z: 0, pins: 8, rows: 1, pitch: 2.54, along: "y", style: "male-down" },
      { kind: "header", source: POLOLU_DIM, estimate: true, x: 13.97, y: 1.27, z: 0, pins: 8, rows: 1, pitch: 2.54, along: "y", style: "male-down" },
      // A4988 QFN-28 "ET": 5.00 x 5.00 mm, 0.90 +/-0.10 thick (Allegro datasheet, package ET).
      // Its place and the trimmer's are NOT in any document (the only dimensioned picture is the
      // bottom view): estimate.
      { kind: "chip", source: A4988_DS, estimate: true, x: 5.1, y: 6.8, z: T, w: 5, d: 5, h: 0.9, package: "qfn", pins: 28, label: "A4988" },
      // Current-limit trimmer, about 4 x 4 x 2: size and place estimated (the VREF test via is under it, 9.1 mm from the left, 7.1 from the bottom of the bottom-view picture).
      { kind: "box", source: POLOLU_DIM, estimate: true, x: 7.1, y: 12.2, z: T, w: 4, d: 4, h: 2.2, finish: "blue", label: "VREF pot" },
    ],
  },

  // ------------------------------------------------------------------- PCA9685
  "pca9685": {
    // Adafruit PCA9685 rev C board file: outline 62.23 x 25.4 mm (2.45 x 1.0 in). Height: tallest part is
    // the 8 mm electrolytic (z 1.6 + 12, height estimated).
    size: { source: PCA_BRD, estimate: true, w: 62.23, d: 25.4, h: 13.6 },
    extraSources: [PCA_BRD],
    features: [
      // Outline and the four 2.5 mm holes: "Adafruit PCA9685 rev C.brd" (origin moved to the outline's lower-left;
      // 2.5 mm also on the Adafruit pinouts page). Thickness estimated.
      { kind: "pcb", source: PCA_BRD, estimate: true, x: 0, y: 0, w: 62.23, d: 25.4, t: T, finish: "pcb-blue",
        holes: [[3.175, 3.175, 2.5], [3.175, 22.225, 2.5], [59.055, 3.175, 2.5], [59.055, 22.225, 2.5]] },
      // TSSOP28 (SOT361-1): body D 9.6-9.8 x E 4.3-4.5, A max 1.1 (NXP datasheet, Fig 36); place .brd U1, long axis along y.
      { kind: "chip", source: PCA_NXP, x: 28.915, y: 8.1, z: T, w: 4.4, d: 9.7, h: 1.1, package: "soic", pins: 28, label: "PCA9685" },
      // Sixteen 3-pin servo headers as four 4x3 blocks, rows along y (GND, V+, signal), 2.54 pitch:
      // .brd JP2, JP1, JP6, JP5. Style/height estimated.
      // Pins (R182): in the .brd each block's row nearest the edge is GND, then 5.0V (V+), then the signals, which run through the
      // resistor arrays to PWM0 .. PWM3 (JP2), 4 .. 7 (JP1), 8 .. 11 (JP6), 12 .. 15 (JP5) from the lowest x; the silkscreen's "0" .. "15" agree.
      // The GND and V+ rows are the def's gnd and vplus again (mapped on the side header), so they are left unmapped here.
      { kind: "header", source: PCA_BRD, estimate: true, x: 6.985, y: 1.397, z: T, pins: 4, rows: 3, pitch: 2.54, along: "x", style: "male-up", pinIds: [null, null, null, null, null, null, null, null, "pwm0", "pwm1", "pwm2", "pwm3"] },
      { kind: "header", source: PCA_BRD, estimate: true, x: 19.685, y: 1.397, z: T, pins: 4, rows: 3, pitch: 2.54, along: "x", style: "male-up", pinIds: [null, null, null, null, null, null, null, null, "pwm4", "pwm5", "pwm6", "pwm7"] },
      { kind: "header", source: PCA_BRD, estimate: true, x: 34.925, y: 1.397, z: T, pins: 4, rows: 3, pitch: 2.54, along: "x", style: "male-up", pinIds: [null, null, null, null, null, null, null, null, "pwm8", "pwm9", "pwm10", "pwm11"] },
      { kind: "header", source: PCA_BRD, estimate: true, x: 47.625, y: 1.397, z: T, pins: 4, rows: 3, pitch: 2.54, along: "x", style: "male-up", pinIds: [null, null, null, null, null, null, null, null, "pwm12", "pwm13", "pwm14", "pwm15"] },
      // Two 6-pin side headers along the short edges (.brd JP3, JP4): x 1.905 and 60.325, first pin y 6.477.
      // Pins (R182): JP3's nets from y 6.477 up: 5.0V (V+), VCC, SDA, SCL, OE, GND (silkscreen "V+" .. "GND"). JP4 is the same six again, for the next board in a chain, and is left unmapped.
      { kind: "header", source: PCA_BRD, estimate: true, x: 1.905, y: 6.477, z: T, pins: 6, rows: 1, pitch: 2.54, along: "y", style: "male-up", pinIds: ["vplus", "vcc", "sda", "scl", "oe", "gnd"] },
      { kind: "header", source: PCA_BRD, estimate: true, x: 60.325, y: 6.477, z: T, pins: 6, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
      // Power terminal block, the .brd's TERMBLOCK 1x2 3.5 mm: footprint about 7 x 7 from its package; height estimated.
      { kind: "box", source: PCA_BRD, estimate: true, x: 27.615, y: 18.09, z: T, w: 7, d: 7, h: 8.5, terminals: 2, finish: "green", label: "V+ GND" },
      // Bulk capacitor (package E3,5-8: 8 mm diameter, 3.5 pitch) at .brd C2; height estimated.
      { kind: "cylinder", source: PCA_BRD, estimate: true, x: 11.81, y: 21.2, z: T, diameter: 8, h: 12, axis: "z", cap: "vent", finish: "black" },
      // Reverse-protection FET AOD417, TO-252 at .brd Q1: body 6.6 x 6.1 x 2.3 assumed.
      { kind: "box", source: PCA_BRD, estimate: true, x: 17.2, y: 18.6, z: T, w: 6.6, d: 6.1, h: 2.3, finish: "black", label: "AOD417" },
      // Green power LED at .brd LED1 (0805).
      { kind: "led", source: PCA_BRD, estimate: true, x: 37.34, y: 22.99, z: T, size: 2, colour: "green", pin: "power" },
    ],
  },

  // ------------------------------------------------------------ MPU-6050 GY-521
  "mpu6050-gy521": {
    // No dimensioned drawing found: shops give "about 21 x 16 mm" (Flux Workshop); 20.5 x 15.5 elsewhere.
    size: { source: GY521_SHOP, estimate: true, w: 21, d: 16, h: 10.1 },
    extraSources: [GY521_SHOP],
    features: [
      { kind: "pcb", source: GY521_SHOP, estimate: true, x: 0, y: 0, w: 21, d: 16, t: T, finish: "pcb-blue",
        holes: [[2.0, 14.0, 3.2], [19.0, 14.0, 3.2]] },
      // MPU-6050 QFN-24, 4 x 4 x 0.9 mm (InvenSense datasheet "Package": "4x4x0.9mm (QFN)"); place estimated.
      { kind: "chip", source: MPU_DS, estimate: true, x: 9.0, y: 7.0, z: T, w: 4, d: 4, h: 0.9, package: "qfn", pins: 24, label: "MPU-6050" },
      // 3.3 V regulator (SOT-23-5, 2.9 x 1.6 x 1.1 assumed), place estimated.
      { kind: "chip", source: GY521_SHOP, estimate: true, x: 3.5, y: 7.5, z: T, w: 2.9, d: 1.6, h: 1.1, package: "sot", pins: 5, label: "3.3V" },
      // 8-pin 2.54 mm header (shops: "2.54 mm pin spacing"), along the long edge; order VCC GND SCL SDA XDA XCL AD0 INT.
      { kind: "header", source: GY521_SHOP, estimate: true, x: 1.6, y: 1.27, z: T, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "male-up" },
    ],
  },

  // -------------------------------------------------------------------- BME280
  bme280: {
    // Adafruit BME280 breakout board file: 17.78 x 19.05 mm (0.7 x 0.75 in).
    size: { source: BME_BRD, estimate: true, w: 17.78, d: 19.05, h: 10.1 },
    extraSources: [BME_BRD],
    features: [
      // Outline and two 2.0 mm plated holes: "Adafruit BME280.brd" (<plain> layer 20, MOUNTINGHOLE_2.0). Thickness estimated.
      { kind: "pcb", source: BME_BRD, estimate: true, x: 0, y: 0, w: 17.78, d: 19.05, t: T, finish: "pcb-purple",
        holes: [[2.54, 16.51, 2.0], [15.24, 16.51, 2.0]] },
      // BME280: 2.5 x 2.5 x 0.93 mm metal-lid LGA (Bosch datasheet page 1), at .brd U1.
      { kind: "chip", source: BOSCH, x: 7.64, y: 11.196, z: T, w: 2.5, d: 2.5, h: 0.93, package: "module", pins: 8, label: "BME280" },
      // Regulator MIC5225-3.3 SOT-23-5 (U2) and two BSS138 level shifters (Q3, Q4): places from the .brd, body 2.9 x 1.6 x 1.1 assumed.
      { kind: "chip", source: BME_BRD, estimate: true, x: 0.96, y: 8.2, z: T, w: 1.6, d: 2.9, h: 1.1, package: "sot", pins: 5, label: "3.3V" },
      { kind: "chip", source: BME_BRD, estimate: true, x: 6.8, y: 5.7, z: T, w: 2.9, d: 1.3, h: 1.1, package: "sot", pins: 3 },
      { kind: "chip", source: BME_BRD, estimate: true, x: 12.8, y: 6.1, z: T, w: 2.9, d: 1.3, h: 1.1, package: "sot", pins: 3 },
      // 7-pin 2.54 header along the bottom edge (.brd JP2): VIN, 3Vo, GND, SCK, SDO, SDI, CS; first pin (1.27, 2.54). Style estimated.
      // Pins (R182): JP2's nets from the lowest x: 5.0V (VIN), 3.3V (3Vo), GND, SCK, SDO, SDI, CS, as the silkscreen prints them.
      { kind: "header", source: BME_BRD, estimate: true, x: 1.27, y: 2.54, z: T, pins: 7, rows: 1, pitch: 2.54, along: "x", style: "male-down", pinIds: ["vin", "3vo", "gnd", "sck", "sdo", "sdi", "cs"] },
    ],
  },

  // -------------------------------------------------------------------- BH1750 (GY-302)
  bh1750: {
    // AZ-Delivery's data sheet: "Dimensions 19mm x 14mm x 2mm". No drawing places anything on the board, so every place below is estimated.
    size: { source: AZ_GY302, estimate: true, w: 19, d: 14, h: 2 + 8.5 },
    extraSources: [AZ_GY302, BH1750_DS],
    features: [
      // Outline: 19 x 14 mm (the data sheet). Thickness estimated, no mounting holes claimed.
      { kind: "pcb", source: AZ_GY302, estimate: true, x: 0, y: 0, w: 19, d: 14, t: T, finish: "pcb-purple" },
      // BH1750FVI: WSOF6I, 3.0 x 1.6 mm, 0.75 mm high at most (ROHM package outline); where it sits on the board is estimated.
      { kind: "chip", source: BH1750_DS, estimate: true, x: 9.5, y: 6.2, z: T, w: 3.0, d: 1.6, h: 0.75, package: "sot", pins: 6, label: "BH1750" },
      // 5-pin 2.54 header (VCC, GND, SCL, SDA, ADDR) along the short left edge; its place, pitch and style are estimated.
      { kind: "header", source: AZ_GY302, estimate: true, x: 1.27, y: 1.92, z: T, pins: 5, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },

  // -------------------------------------------------------------------- DS3231 (Adafruit RTC)
  ds3231: {
    // Adafruit's product page: "Dimensions: 23mm x 17.6mm x 7.2mm". No drawing places anything on the board, so every place below is estimated.
    // The page does not say whether its 7.2 mm counts a header's pins, so the height is the tallest thing drawn (the pins' tops, 10.1 mm) and an estimate.
    size: { source: ADA_RTC_SHOP, estimate: true, w: 23, d: 17.6, h: 10.1 },
    extraSources: [ADA_RTC_SHOP, DS3231_DS],
    features: [
      // Outline: 23 x 17.6 mm (the product page). Thickness estimated, no mounting holes claimed.
      { kind: "pcb", source: ADA_RTC_SHOP, estimate: true, x: 0, y: 0, w: 23, d: 17.6, t: T, finish: "pcb-blue" },
      // The coin cell the board needs ("use any CR1220", product page): 12.5 mm across is the CR1220's size, which no fetched document gives, and its top is placed at the 7.2 mm height the page gives; the holder is not drawn.
      { kind: "cylinder", source: ADA_RTC_SHOP, estimate: true, x: 6.3, y: 10.5, z: T, diameter: 12.5, h: 7.2 - T, axis: "z", finish: "metal" },
      // DS3231SN: "16 SO" (data sheet ordering information), a wide-body package; its body size is on a drawing the data sheet only names (W16#H2), so this is the usual 10.3 x 7.5 x 2.65 mm and its place is estimated.
      { kind: "chip", source: DS3231_DS, estimate: true, x: 12.5, y: 6, z: T, w: 10.3, d: 7.5, h: 2.65, package: "soic", pins: 16, label: "DS3231" },
      // 8-pin 2.54 header (Vin, GND, SCL, SDA, BAT, 32K, SQW, RST) along the long bottom edge; the guide gives the pins but no layout, so its place, pitch and style are estimated.
      { kind: "header", source: ADA_RTC_SHOP, estimate: true, x: 2.6, y: 1.27, z: T, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "male-up" },
    ],
  },

  // ------------------------------------------------------------ SSD1306 0.96 OLED
  "ssd1306-oled-i2c": {
    // lcdwiki's MC096GX size drawing: PCB 27.30 x 27.80, panel 26.70 x 19.27, active area 21.74 x 10.86; side view 1.2 + 1.5 mm.
    size: { source: OLED_DRAW, estimate: true, w: 27.3, d: 27.8, h: 2.7 + 8.5 },
    extraSources: [OLED_DRAW],
    features: [
      // Outline and four holes (inside 2 mm, outside 3.5 mm): drawing; hole centres 2.0 from the edges as read (the top pair's offsets
      // are labelled 1.50 / 2.10, not clear which edge): estimate. Thickness read as 1.2 from the side view: estimate.
      { kind: "pcb", source: OLED_DRAW, estimate: true, x: 0, y: 0, w: 27.3, d: 27.8, t: 1.2, finish: "pcb-blue",
        holes: [[2.0, 2.0, 2], [25.3, 2.0, 2], [2.0, 25.7, 2], [25.3, 25.7, 2]] },
      // Glass panel 26.70 x 19.27, 4.27 mm below the top edge of the PCB, centred in x (drawing); thickness 1.5 (side view, which of
      // 1.2 / 1.5 is the glass is read from the figure, and 1.2 + 1.5 = 2.7 matches a 2.65 mm module depth in a shop listing).
      { kind: "box", source: OLED_DRAW, estimate: true, x: 0.3, y: 4.26, z: 1.2, w: 26.7, d: 19.27, h: 1.5, finish: "black", label: "OLED" },
      // Active area 21.74 x 10.86, 2.10 below the panel's top edge, centred (drawing).
      { kind: "screen", source: OLED_DRAW, x: 2.78, y: 10.57, z: 2.7, w: 21.74, d: 10.86 },
      // 4-pin header at 9.84, 12.38, 14.92, 17.46 from the left (drawing: 9.84 to the first pin, 2.54 pitch); the drawing's
      // order VCC GND SCL SDA differs from the def's GND VCC SCL SDA (the def says wire by the printed labels). Pin row 3.0 mm
      // below the top edge: scaled.
      // Pins (R182): SCL and SDA are the third and fourth pins from the left in both orders; which of the first two is VCC differs
      // between makers, so those two are left unmapped.
      { kind: "header", source: OLED_DRAW, estimate: true, x: 9.84, y: 24.8, z: 1.2, pins: 4, rows: 1, pitch: 2.54, along: "x", style: "male-up", pinIds: [null, null, "scl", "sda"] },
    ],
  },

  // ------------------------------------------------------------ SH1106 1.3 OLED (R197)
  "sh1106-oled-i2c": {
    // DisplayModule's DM-OLED13-637 module drawing (data sheet 4.2): 35.4 x 33.5 x 2.7 mm, active area 29.42 x 14.7, four holes, the four header pins at the top edge.
    size: { source: SH1106_DS, estimate: true, w: 35.4, d: 33.5, h: 2.7 + 8.5 },
    extraSources: [SH1106_DS],
    features: [
      // Outline: drawing. Hole centres 2.5 from the top edge and 2.99 from the sides (two dimensions read from the drawing) and, below, a mirror of them; diameter 3 read from "r 3": estimate. Thickness 1.2 from the side view (2.70 over all): estimate.
      { kind: "pcb", source: SH1106_DS, estimate: true, x: 0, y: 0, w: 35.4, d: 33.5, t: 1.2, finish: "pcb-blue",
        holes: [[2.99, 2.5, 3], [32.41, 2.5, 3], [2.99, 31.0, 3], [32.41, 31.0, 3]] },
      // The glass: the panel drawing's 34.5 x 23 (panel size), flush with the bottom edge ("23.00" on the module drawing), centred across; 1.5 thick read as 2.70 - 1.20: estimate.
      { kind: "box", source: SH1106_DS, estimate: true, x: 0.45, y: 10.5, z: 1.2, w: 34.5, d: 23, h: 1.5, finish: "black", label: "OLED" },
      // Active area 29.42 x 14.7 (drawing), centred in the glass: its place is an estimate (the drawing gives 2.99 from the left edge and 13.89 for the pin group, not the rows).
      { kind: "screen", source: SH1106_DS, x: 2.99, y: 14.65, z: 2.7, w: 29.42, d: 14.7 },
      // Four header pins at the top edge, 13.89 from the left (drawing); 2.54 pitch, 2.5 from the top edge and the style are estimates. The pin order (GND, VCC_IN, SCL, SDA) is the data sheet's, but which end is pin 1 is not clear from the drawing, so no pins are mapped.
      { kind: "header", source: SH1106_DS, estimate: true, x: 13.89, y: 2.5, z: 1.2, pins: 4, rows: 1, pitch: 2.54, along: "x", style: "male-up" },
    ],
  },

  // ------------------------------------------------------------ SSD1306 0.91 OLED, 128x32 (R197)
  "ssd1306-oled-128x32-i2c": {
    // Waveshare's page: module 36 x 12.5 mm, display area 22.38 x 5.58 mm, a PH2.0 4-pin connector; no drawing is on the page, so every place is an estimate.
    size: { source: WS091_PAGE, w: 36, d: 12.5, h: 1.2 + 8.5 },
    extraSources: [WS091_PAGE],
    features: [
      { kind: "pcb", source: WS091_PAGE, x: 0, y: 0, w: 36, d: 12.5, t: 1.2, finish: "pcb-blue" },
      // The glass is not given on the page; the module's remaining length is taken for it (estimate), 1.45 thick as Adafruit's 0.91 inch panel: estimate.
      { kind: "box", source: WS091_PAGE, estimate: true, x: 7, y: 0.5, z: 1.2, w: 29, d: 11.5, h: 1.45, finish: "black", label: "OLED" },
      // Display area 22.38 x 5.58 (page); its place in the glass is an estimate.
      { kind: "screen", source: WS091_PAGE, x: 10.4, y: 3.46, z: 2.65, w: 22.38, d: 5.58 },
      // The PH2.0 connector (2.0 mm pitch, four pins) at the short end: its place and height are estimates; the wiki's order is VCC, GND, SDA, SCL, but which end is pin 1 is not drawn.
      { kind: "header", source: WS091_PAGE, estimate: true, x: 2.0, y: 3.25, z: 1.2, pins: 4, rows: 1, pitch: 2.0, along: "y", style: "male-up" },
    ],
  },

  // ------------------------------------------------------------ Waveshare 0.49 OLED, 64x32 (R197)
  "waveshare-oled-049-i2c": {
    // Waveshare's page: module 15.50 x 13.00 mm, display size 14.4 x 11.5 mm, pixel size 0.155 mm; an outline drawing is a picture on the page and could not be read, so places are estimates.
    size: { source: WS049_PAGE, w: 15.5, d: 13, h: 1.2 + 8.5 },
    extraSources: [WS049_PAGE],
    features: [
      { kind: "pcb", source: WS049_PAGE, x: 0, y: 0, w: 15.5, d: 13, t: 1.2, finish: "pcb-blue" },
      // Display (glass) 14.4 x 11.5: page; centred across, at the top: estimate. 1.45 thick: estimate.
      { kind: "box", source: WS049_PAGE, estimate: true, x: 0.55, y: 0, z: 1.2, w: 14.4, d: 11.5, h: 1.45, finish: "black", label: "OLED" },
      // Active area: 64 x 32 pixels of 0.155 mm = 9.92 x 4.96 mm (page); its place in the glass is an estimate.
      { kind: "screen", source: WS049_PAGE, estimate: true, x: 2.79, y: 3.3, z: 2.65, w: 9.92, d: 4.96 },
      // The GH1.25 connector (schematic, four pins) along the bottom edge: place and height are estimates.
      { kind: "header", source: WS049_PAGE, estimate: true, x: 5.4, y: 11.9, z: 1.2, pins: 4, rows: 1, pitch: 1.25, along: "x", style: "male-up" },
    ],
  },

  // ---------------------------------------------------------------------- HC-05
  "hc05-bluetooth": {
    // Carrier 37.5 x 16 mm (Components101 "HC-05 Dimensions" 37.50 mm; Protosupplies "37 mm x 16 mm"). Module 27 x 13 x 2 (TRU Components).
    size: { source: HC05_DIM, estimate: true, w: 42.5, d: 16, h: 4.1 },
    extraSources: [HC05_DIM, HC05_PROTO, HC05_MOD],
    features: [
      { kind: "pcb", source: HC05_DIM, estimate: true, x: 0, y: 0, w: 37.5, d: 16, t: T, finish: "pcb-blue" },
      // The HC-05 module (27 x 13 x 2 mm, TRU Components datasheet) on the carrier's left end; its offset on the carrier is read from the
      // Components101 picture: estimate.
      { kind: "box", source: HC05_MOD, estimate: true, x: 1, y: 1.5, z: T, w: 27, d: 13, h: 0.9, finish: "pcb-green" },
      // Top view in the dimension drawing: antenna at the free end, two ICs and a crystal can.
      { kind: "box", source: HC05_DIM, estimate: true, x: 11.5, y: 6.1, z: T + 0.9, w: 8.1, d: 8, h: 1, finish: "black" },
      { kind: "box", source: HC05_DIM, estimate: true, x: 21, y: 6.1, z: T + 0.9, w: 6.4, d: 7.8, h: 1, finish: "black" },
      { kind: "box", source: HC05_DIM, estimate: true, x: 12, y: 2.9, z: T + 0.9, w: 2.8, d: 2, h: 0.8, finish: "metal" },
      ...printedTrace(HC05_DIM, T + 0.9, 0.52, [[1.5, 1.9], [1.5, 3.2], [4, 3.2], [4, 4.8], [1.5, 4.8], [1.5, 6.5], [4, 6.5], [4, 8.2], [1.5, 8.2], [1.5, 9.9], [4, 9.9], [4, 11.6], [1.5, 11.6], [1.5, 13.9]]),
      // 6-pin header STATE RXD TXD GND VCC EN at the right end, along y, pitch 2.51 (picture) = 2.54; pin length 6.7 (picture); first
      // pin place: estimate.
      { kind: "header", source: HC05_DIM, estimate: true, x: 35.2, y: 1.65, z: T, pins: 6, rows: 1, pitch: 2.54, along: "y", style: "male-right" },
      // Carrier's button (the key / reset button next to the header in the picture): size and place estimated.
      { kind: "box", source: HC05_DIM, estimate: true, x: 30.0, y: 11.5, z: T, w: 3.5, d: 3.5, h: 1.8, finish: "black", label: "button" },
    ],
  },

  // -------------------------------------------------------------------- TCRT5000
  tcrt5000: {
    // ShillehTek manual: "Board size: ~32 x 14 mm". Sensor 10.2 x 5.8 x 7 (Vishay datasheet, features list).
    size: { source: TCRT_MANUAL, estimate: true, w: 32, d: 14, h: 1.6 + 7 },
    extraSources: [TCRT_VISHAY],
    features: [
      // Hole size and spacing are not in the manual, so no holes are drawn.
      { kind: "pcb", source: TCRT_MANUAL, estimate: true, x: 0, y: 0, w: 32, d: 14, t: T, finish: "pcb-blue" },
      // TCRT5000: "Dimensions (L x W x H in mm): 10.2 x 5.8 x 7" (Vishay datasheet p1); long side across the board, place estimated.
      // Emitter and receiver share the 7 mm package height; the split between base and domes is approximate.
      { kind: "box", source: TCRT_VISHAY, estimate: true, x: 1.0, y: 1.9, z: T, w: 5.8, d: 10.2, h: 4.8, finish: "black" },
      { kind: "dome", source: TCRT_VISHAY, estimate: true, x: 3.9, y: 4.65, z: T + 4.8, diameter: 4.5, h: 2.2, finish: "blue" },
      { kind: "dome", source: TCRT_VISHAY, estimate: true, x: 3.9, y: 9.35, z: T + 4.8, diameter: 4.5, h: 2.2, finish: "black" },
      // LM393 comparator, SOIC-8 4.9 x 3.9 x 1.75 assumed (not read from a datasheet), place estimated.
      { kind: "chip", source: TCRT_MANUAL, estimate: true, x: 11.0, y: 5.0, z: T, w: 4.9, d: 3.9, h: 1.75, package: "soic", pins: 8, label: "LM393" },
      // Sensitivity trimmer, about 9.5 x 4.8 x 10 assumed, place estimated.
      { kind: "box", source: TCRT_MANUAL, estimate: true, x: 17.0, y: 7.5, z: T, w: 4.8, d: 6.0, h: 5, finish: "blue", label: "pot" },
      // Power LED and DO LED (the manual lists both): places estimated.
      { kind: "led", source: TCRT_MANUAL, estimate: true, x: 25.0, y: 11.5, z: T, size: 2, colour: "red", pin: "power" },
      { kind: "led", source: TCRT_MANUAL, estimate: true, x: 25.0, y: 2.5, z: T, size: 2, colour: "green", pin: "do" },
      // 4-pin header VCC GND DO AO (manual) at the right end: place estimated.
      { kind: "header", source: TCRT_MANUAL, estimate: true, x: 30.0, y: 3.19, z: T, pins: 4, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },

  // ------------------------------------------------------------ level shifter
  "level-shifter-bss138": {
    // SparkFun BOB-12009 board file: 15.24 x 12.7 mm (0.6 x 0.5 in).
    size: { source: LLS_BRD, estimate: true, w: 15.24, d: 12.7, h: 10.1 },
    extraSources: [LLS_BRD],
    features: [
      { kind: "pcb", source: LLS_BRD, estimate: true, x: 0, y: 0, w: 15.24, d: 12.7, t: T, finish: "pcb-red" },
      // Two BSS138 SOT-23 at (2.54, 6.35) and (12.7, 6.35) (Logic_Level_Converter.brd Q1, Q2); the board
      // has four channels, two per transistor pair is not drawn; body 2.9 x 1.3 x 1.1 assumed.
      { kind: "chip", source: LLS_BRD, estimate: true, x: 1.09, y: 5.7, z: T, w: 2.9, d: 1.3, h: 1.1, package: "sot", pins: 3 },
      { kind: "chip", source: LLS_BRD, estimate: true, x: 11.25, y: 5.7, z: T, w: 2.9, d: 1.3, h: 1.1, package: "sot", pins: 3 },
      // Two 6-pin rows (JP1 at y 1.27, JP2 at y 11.43), pins at x = 1.27 ... 13.97, 2.54 pitch. Style estimated.
      // Pins (R182): the .brd's nets from the lowest x: JP1 TX_LV, RX_LV, LV, GND, RX2_LV, TX2_LV; JP2 TX_HV, RX_HV, HV, GND, RX2_HV, TX2_HV,
      // so each low-side channel faces its high side. The def numbers the channels LV1, LV2, LV, GND, LV3, LV4 in that order, as SparkFun's
      // hookup guide labels them.
      { kind: "header", source: LLS_BRD, estimate: true, x: 1.27, y: 1.27, z: T, pins: 6, rows: 1, pitch: 2.54, along: "x", style: "male-up", pinIds: ["lv1", "lv2", "lv", "gnd2", "lv3", "lv4"] },
      { kind: "header", source: LLS_BRD, estimate: true, x: 1.27, y: 11.43, z: T, pins: 6, rows: 1, pitch: 2.54, along: "x", style: "male-up", pinIds: ["hv1", "hv2", "hv", "gnd1", "hv3", "hv4"] },
    ],
  },

  // --------------------------------------------------------------- bus servo adapter
  "bus-servo-adapter": {
    // Waveshare wiki: "42 mm x 33 mm", mounting hole 2.5 mm, DC jack 5.5 x 2.1. No dimensioned drawing.
    size: { source: WAVESHARE_WIKI, estimate: true, w: 42, d: 33, h: 1.6 + 11 },
    extraSources: [WAVESHARE_WIKI, WAVESHARE_SCH],
    features: [
      // Outline (wiki, 42 x 33) and hole diameter 2.5 (wiki); the four hole positions are not given: estimate.
      { kind: "pcb", source: WAVESHARE_WIKI, estimate: true, x: 0, y: 0, w: 42, d: 33, t: T, finish: "pcb-black",
        holes: [[2.5, 2.5, 2.5], [39.5, 2.5, 2.5], [2.5, 30.5, 2.5], [39.5, 30.5, 2.5]] },
      // 5.5 x 2.1 mm barrel jack: size/place estimated.
      { kind: "box", source: WAVESHARE_WIKI, estimate: true, x: 0, y: 4, z: T, w: 14, d: 9, h: 11, socket: "barrel", finish: "black", label: "DC jack" },
      // KF350-2P green screw terminal, 3.5 mm pitch (schematic H1): size/place estimated.
      { kind: "box", source: WAVESHARE_SCH, estimate: true, x: 0, y: 15, z: T, w: 8, d: 7.5, h: 8.5, terminals: 2, finish: "green", label: "DC+ DC-" },
      // Two 5264-3P servo sockets (schematic H3, H5), 2.5 mm pitch: size/place estimated.
      { kind: "box", source: WAVESHARE_SCH, estimate: true, x: 17, y: 25.5, z: T, w: 8, d: 5.8, h: 7, finish: "white", label: "servo 1" },
      { kind: "box", source: WAVESHARE_SCH, estimate: true, x: 28, y: 25.5, z: T, w: 8, d: 5.8, h: 7, finish: "white", label: "servo 2" },
      // 3-pin TX/RX/GND header H2 (schematic) and the A/B jumper H4 with its cap: place estimated.
      { kind: "header", source: WAVESHARE_SCH, estimate: true, x: 22.0, y: 2.5, z: T, pins: 3, rows: 1, pitch: 2.54, along: "x", style: "male-up" },
      { kind: "header", source: WAVESHARE_SCH, estimate: true, x: 30.0, y: 8.0, z: T, pins: 3, rows: 1, pitch: 2.54, along: "x", style: "male-up" },
    ],
  },

  // ------------------------------------------------------------------ push button
  "push-button-6mm": {
    // Diptronics DTS-61 (6x6, H = 4.3): body 6.2 square, 3.5 body height, plunger dia 3.5 up to H = 4.3 above the PCB,
    // legs 7.9 across, 3.5 +/-0.5 below the body, 0.7 thick (datasheet page 1). z = 0 is the leg tips, so the body starts at 3.5.
    size: { source: DTS61, w: 7.9, d: 6.2, h: 3.5 + 4.3 },
    extraSources: [DTS61],
    features: [
      { kind: "box", source: DTS61, x: 0.85, y: 0, z: 3.5, w: 6.2, d: 6.2, h: 3.5, finish: "black", label: "switch body" },
      // Plunger: 3.5 mm diameter, top at H = 4.3 above the PCB (body 3.5 + 0.8).
      { kind: "cylinder", source: DTS61, x: 3.95, y: 3.1, z: 7.0, diameter: 3.5, h: 0.8, axis: "z", finish: "grey" },
      // Four legs on the "P.C.B. LAYOUT": 6.5 +/-0.1 across x, 4.5 +/-0.1 across y, holes 1.0; leg 0.7 thick (width 1.0 estimated).
      { kind: "box", source: DTS61, estimate: true, x: 0.2, y: 0.5, z: 0, w: 1.0, d: 0.7, h: 3.5, finish: "metal" },
      { kind: "box", source: DTS61, estimate: true, x: 0.2, y: 5.0, z: 0, w: 1.0, d: 0.7, h: 3.5, finish: "metal" },
      { kind: "box", source: DTS61, estimate: true, x: 6.7, y: 0.5, z: 0, w: 1.0, d: 0.7, h: 3.5, finish: "metal" },
      { kind: "box", source: DTS61, estimate: true, x: 6.7, y: 5.0, z: 0, w: 1.0, d: 0.7, h: 3.5, finish: "metal" },
    ],
  },
  "limit-switch": {
    // Omron's dimension drawings for the SS series: the case is 19.8 long, 10.2 high and 6.4 thick.
    // It stands on its three solder terminals here (z = 0 is their tips). Their length, the lever
    // and the roller are drawn from the look of the drawing, not from its figures.
    size: { source: OMRON_SS, estimate: true, w: 19.8, d: 6.4, h: 4 + 10.2 + 6.2 },
    extraSources: [OMRON_SS],
    features: [
      { kind: "box", source: OMRON_SS, x: 0, y: 0, z: 4, w: 19.8, d: 6.4, h: 10.2, finish: "black", label: "switch body" },
      // COM, NO and NC: flat solder tabs under the case.
      { kind: "box", source: OMRON_SS, estimate: true, x: 1.6, y: 2.95, z: 0, w: 3.2, d: 0.5, h: 4, finish: "metal" },
      { kind: "box", source: OMRON_SS, estimate: true, x: 8.3, y: 2.95, z: 0, w: 3.2, d: 0.5, h: 4, finish: "metal" },
      { kind: "box", source: OMRON_SS, estimate: true, x: 15, y: 2.95, z: 0, w: 3.2, d: 0.5, h: 4, finish: "metal" },
      // The hinge lever over the case and the roller at its free end.
      { kind: "box", source: OMRON_SS, estimate: true, x: 2, y: 1.2, z: 15.2, w: 16, d: 4, h: 0.4, finish: "metal" },
      { kind: "cylinder", source: OMRON_SS, estimate: true, x: 17, y: 1.2, z: 15.6, diameter: 4.8, h: 4, axis: "y", finish: "grey" },
    ],
  },
  "lcd-1602-i2c": {
    // "Board Size: 80x36 mm" (Handsontec) and "Module dimension 80.0x36.0" (GDM1602K). No height is given for the module
    // with its backpack: the heights here are a look.
    size: { source: LCD1602_GUIDE, estimate: true, w: 80, d: 36, h: 1.6 + 8.5 },
    extraSources: [GDM1602K],
    features: [
      // Outline: both documents. Thickness, colour and the four corner holes (2.5 mm in): estimates.
      { kind: "pcb", source: LCD1602_GUIDE, estimate: true, x: 0, y: 0, w: 80, d: 36, t: 1.6, finish: "pcb-green",
        holes: [[2.5, 2.5, 3], [77.5, 2.5, 3], [2.5, 33.5, 3], [77.5, 33.5, 3]] },
      // The metal frame that holds the glass: no document gives it. Drawn 71 x 24, centred.
      { kind: "box", source: GDM1602K, estimate: true, x: 4.5, y: 6, z: 1.6, w: 71, d: 24, h: 7, finish: "black", label: "LCD" },
      // "Viewing area 64.5x16.4" (GDM1602K); centred in the frame (its place is not dimensioned in the text).
      { kind: "screen", source: GDM1602K, estimate: true, x: 7.75, y: 9.8, z: 8.6, w: 64.5, d: 16.4 },
      // The backpack's four pins (GND, VCC, SDA, SCL). On the module they leave sideways from the backpack behind the
      // board; drawn standing at the board's end so the model shows where the four wires go.
      { kind: "header", source: LCD1602_GUIDE, estimate: true, x: 1.6, y: 14.2, z: 1.6, pins: 4, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },
  "micro-oled-hdmi-kit": {
    // The adapter board (37.5 x 16 mm, its sheet) with the display beside it on its ribbon. Neither sheet draws how
    // the two lie, nor any height but the panel's 1.5 mm, so the layout and the connectors' sizes are estimates.
    size: { source: DM_KIT_SHEET, estimate: true, w: 37.5 + 4 + 21.443, d: 16, h: 1.0 + 3.5 },
    extraSources: [DM_KIT_SHEET, DM_PANEL_SHEET],
    features: [
      // Outline 37.5 x 16 (the sheet). Thickness and colour: estimates.
      { kind: "pcb", source: DM_KIT_SHEET, estimate: true, x: 0, y: 0, w: 37.5, d: 16, t: 1.0, finish: "pcb-black" },
      // The micro-HDMI input and the USB-C power socket on the board's far end: their sizes are the common
      // receptacles' and their places are a look (no drawing of the board).
      { kind: "box", source: DM_KIT_SHEET, estimate: true, x: 0, y: 1, z: 1.0, w: 6.5, d: 7.5, h: 3.5, finish: "metal", label: "micro-HDMI", socket: "single" },
      { kind: "box", source: DM_KIT_SHEET, estimate: true, x: 0, y: 9.5, z: 1.0, w: 7.3, d: 5.5, h: 3.2, finish: "metal", label: "USB-C", socket: "single" },
      // The LVDS bridge chip in the middle of the board: a look.
      { kind: "chip", source: DM_KIT_SHEET, estimate: true, x: 14, y: 4, z: 1.0, w: 8, d: 8, h: 1.0, package: "qfn", pins: 48 },
      // The ribbon from the board to the panel: a look.
      { kind: "box", source: DM_PANEL_SHEET, estimate: true, x: 33, y: 4, z: 1.0, w: 8.5, d: 8, h: 0.2, finish: "copper" },
      // The panel, 21.443 x 15.623 x 1.5 mm (its datasheet), laid beside the board: its place is a look.
      { kind: "box", source: DM_PANEL_SHEET, estimate: true, x: 41.5, y: 0.2, z: 0, w: 21.443, d: 15.623, h: 1.5, finish: "black", label: "ECX335" },
      // Its 15.8 x 8.99 mm active area (datasheet), centred on the panel (its place there is not given in the text).
      { kind: "screen", source: DM_PANEL_SHEET, estimate: true, x: 41.5 + (21.443 - 15.8) / 2, y: 0.2 + (15.623 - 8.99) / 2, z: 1.5, w: 15.8, d: 8.99 },
    ],
  },
  "max7219-matrix": {
    // "Module size: 5 x 3.2 x 1.5cm (L x W x H)" (Handsontec).
    size: { source: MAX7219_GUIDE, w: 50, d: 32, h: 15 },
    extraSources: [MAX7219_GUIDE],
    features: [
      // Outline: the guide. Thickness and colour: estimates.
      { kind: "pcb", source: MAX7219_GUIDE, estimate: true, x: 0, y: 0, w: 50, d: 32, t: 1.6, finish: "pcb-blue" },
      // The 8x8 matrix, "Display Size: 1.3\"" across (the guide), taken as a 32 mm square block that fills the board's
      // width; its height is what is left of the guide's 15 mm above the sockets it plugs into. Estimates.
      { kind: "box", source: MAX7219_GUIDE, estimate: true, x: 9, y: 0, z: 6.6, w: 32, d: 32, h: 8.4, finish: "black" },
      // Its face, where the bench lights the 64 LEDs the console holds (R177): the block's top, so an estimate too.
      { kind: "screen", source: MAX7219_GUIDE, estimate: true, x: 9, y: 0, z: 15, w: 32, d: 32 },
      // The sockets under the matrix (two rows): estimate.
      { kind: "box", source: MAX7219_GUIDE, estimate: true, x: 10, y: 2, z: 1.6, w: 30, d: 2.5, h: 5, finish: "black" },
      { kind: "box", source: MAX7219_GUIDE, estimate: true, x: 10, y: 27.5, z: 1.6, w: 30, d: 2.5, h: 5, finish: "black" },
      // The input header (VCC, GND, DIN, CS, CLK) at one end and the output header at the other: places estimated.
      { kind: "header", source: MAX7219_GUIDE, estimate: true, x: 2.5, y: 10.9, z: 1.6, pins: 5, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
      { kind: "header", source: MAX7219_GUIDE, estimate: true, x: 47.5, y: 10.9, z: 1.6, pins: 5, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },
  "tm1637-display": {
    // "Dimensions: 42x24x14 mm" (Seeed): the board and its height with the digits on it.
    size: { source: SEEED_4DIGIT, w: 42, d: 24, h: 14 },
    features: [
      // Outline: Seeed's dimensions. Thickness and colour: estimates.
      { kind: "pcb", source: SEEED_4DIGIT, estimate: true, x: 0, y: 0, w: 42, d: 24, t: 1.6, finish: "pcb-black" },
      // The four digits' block: no document gives its size or place; drawn to fill the board, up to the 14 mm height.
      { kind: "box", source: SEEED_4DIGIT, estimate: true, x: 2, y: 2, z: 1.6, w: 38, d: 20, h: 12.4, finish: "black" },
      { kind: "screen", source: SEEED_4DIGIT, estimate: true, x: 4, y: 4, z: 14, w: 34, d: 16 },
      // The four-pin Grove socket (GND, VCC, DIO, CLK) on the board's back: place and look estimated.
      { kind: "header", source: SEEED_4DIGIT, estimate: true, x: 18, y: 1.1, z: 1.6, pins: 4, rows: 1, pitch: 2.54, along: "x", style: "male-down" },
    ],
  },
  "max7219-digits": {
    // "Dimensions 84mm x 16mm" (AZ-Delivery); no height is given.
    size: { source: AZ_8DIGIT, estimate: true, w: 84, d: 16, h: 9.6 },
    features: [
      // Outline: AZ-Delivery. Thickness and colour: estimates.
      { kind: "pcb", source: AZ_8DIGIT, estimate: true, x: 0, y: 0, w: 84, d: 16, t: 1.6, finish: "pcb-blue" },
      // The eight digits as one block: no document gives its size or place; height a look.
      { kind: "box", source: AZ_8DIGIT, estimate: true, x: 12, y: 1.5, z: 1.6, w: 70, d: 13, h: 8, finish: "black" },
      { kind: "screen", source: AZ_8DIGIT, estimate: true, x: 13, y: 2.5, z: 9.6, w: 68, d: 11 },
      // The input header (VCC, GND, DIN, CS, CLK) at the left end: place estimated.
      { kind: "header", source: AZ_8DIGIT, estimate: true, x: 2.5, y: 3.4, z: 1.6, pins: 5, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },
  "ht16k33-alphanumeric": {
    // "Backpack: 28mm x 51mm x 4mm" and "Alphanumeric display: 21mm x 25mm x 7mm" (Adafruit's product page).
    size: { source: ADA_1911, w: 51, d: 28, h: 4 + 7 },
    features: [
      // Outline: the page (its 4 mm is the board with its parts; the board's own thickness is 1.6, an estimate).
      { kind: "pcb", source: ADA_1911, estimate: true, x: 0, y: 0, w: 51, d: 28, t: 1.6, finish: "pcb-black" },
      // The two dual-digit displays, each 25 x 21 x 7; their places across the board are estimates.
      { kind: "box", source: ADA_1911, estimate: true, x: 0.5, y: 3.5, z: 1.6, w: 25, d: 21, h: 7, finish: "black" },
      { kind: "box", source: ADA_1911, estimate: true, x: 25.5, y: 3.5, z: 1.6, w: 25, d: 21, h: 7, finish: "black" },
      { kind: "screen", source: ADA_1911, estimate: true, x: 1.5, y: 5, z: 8.6, w: 23, d: 18 },
      { kind: "screen", source: ADA_1911, estimate: true, x: 26.5, y: 5, z: 8.6, w: 23, d: 18 },
      // The HT16K33 on the back is not drawn. The header (VCC, GND, SCL, SDA): place estimated; the page names no order along it.
      { kind: "header", source: ADA_1911, estimate: true, x: 18, y: 1.2, z: 1.6, pins: 4, rows: 1, pitch: 2.54, along: "x", style: "male-up" },
    ],
  },
  "epaper-2in13-v4": {
    // "Driver board dimensions: 65mm x 30.2mm" and "Outline dimensions (screen only): 59.2mm x 29.2mm x 1.05mm" and
    // "Display dimensions: 48.55mm x 23.71mm" (Waveshare).
    size: { source: WAVESHARE_213, estimate: true, w: 65, d: 30.2, h: 10.1 },
    features: [
      { kind: "pcb", source: WAVESHARE_213, estimate: true, x: 0, y: 0, w: 65, d: 30.2, t: 1.6, finish: "pcb-green" },
      // The panel: the document's outline; its place on the board (flush to one end) is an estimate.
      { kind: "box", source: WAVESHARE_213, estimate: true, x: 5.8, y: 0.5, z: 1.6, w: 59.2, d: 29.2, h: 1.05, finish: "white" },
      // The picture area: the document's size; its place in the panel is an estimate.
      { kind: "screen", source: WAVESHARE_213, estimate: true, x: 10.5, y: 3.25, z: 2.65, w: 48.55, d: 23.71 },
      // The 8-pin interface (VCC, GND, DIN, CLK, CS, DC, RST, BUSY): place and look estimated.
      { kind: "header", source: WAVESHARE_213, estimate: true, x: 2.5, y: 4.5, z: 1.6, pins: 8, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },
  "arducam-mini-2mp-plus": {
    // Arducam's mechanical drawing (the image its hardware page links): the board is 34.1 mm tall and 24.4 wide (12.2 mm
    // either side of the lens centre line; the page's "34 x 24 mm"), two 3 mm holes (R 1.50) 10.0 mm either side of the
    // centre line and 2.13 mm from the top edge, the lens holder 15 x 15 mm (7.5 mm either side of the centre line) centred
    // 8.1 mm from the top edge (scaled off the drawing), and the 8 pins at 2.54 pitch centred on the line, 2.79 mm from the
    // bottom edge, pin 1 at the left.
    size: { source: ARDUCAM_DRAWING, w: 24.4, d: 34.1, h: 14 },
    features: [
      { kind: "pcb", source: ARDUCAM_DRAWING, estimate: true, x: 0, y: 0, w: 24.4, d: 34.1, t: T, finish: "pcb-black", holes: [[2.2, 31.97, 3], [22.2, 31.97, 3]] },
      // The lens holder's square: the drawing's 15 mm; its place scaled off the drawing, its height (and the lens in it) an estimate.
      { kind: "box", source: ARDUCAM_DRAWING, estimate: true, x: 4.7, y: 18.5, z: T, w: 15, d: 15, h: 5, finish: "black", label: "lens holder" },
      { kind: "cylinder", source: ARDUCAM_DRAWING, estimate: true, x: 12.2, y: 26, z: T + 5, diameter: 10, h: 7.4, axis: "z", finish: "graphite", cap: "glass" },
      // The 8-pin header, pin 1 (CS) at the left, as the drawing numbers it, then MOSI, MISO, SCLK, GND, VCC, SDA, SCL (the page's table). Its height is an estimate.
      { kind: "header", source: ARDUCAM_DRAWING, x: 3.31, y: 2.79, z: T, pins: 8, rows: 1, pitch: 2.54, along: "x", style: "male-up", pinIds: ["cs", "mosi", "miso", "sck", "gnd", "vcc", "sda", "scl"] },
    ],
  },
  drv8825: {
    // Pololu's dimension diagram for the DRV8825 carrier: board 15.2 (600 mil) x 20.3 (800 mil),
    // 1.57 (62 mil) thick; 16 holes of 1.02 on a 2.54 grid, two rows of 8 that are 12.70 apart,
    // the first hole 1.27 from the end.
    size: { source: DRV8825_DIM, w: 15.24, d: 20.32, h: 10.1 },
    extraSources: [DRV8825_DIM],
    features: [
      { kind: "pcb", source: DRV8825_DIM, x: 0, y: 0, w: 15.24, d: 20.32, t: 1.57, finish: "pcb-purple" },
      // Soldered pointing down, as the board is plugged into a socket or breadboard: the diagram shows plain holes.
      { kind: "header", source: DRV8825_DIM, estimate: true, x: 1.27, y: 1.27, z: 0, pins: 8, rows: 1, pitch: 2.54, along: "y", style: "male-down" },
      { kind: "header", source: DRV8825_DIM, estimate: true, x: 13.97, y: 1.27, z: 0, pins: 8, rows: 1, pitch: 2.54, along: "y", style: "male-down" },
      // DRV8825 "HTSSOP (28) 9.70 mm × 6.40 mm" (TI datasheet); its place on the board is only drawn, not dimensioned.
      { kind: "chip", source: DRV8825_DS, estimate: true, x: 4.4, y: 4.6, z: 1.57, w: 6.4, d: 9.7, h: 1.2, package: "soic", pins: 28, label: "DRV8825" },
      // Current-limit trimmer near one end (the diagram's top view): size and place estimated.
      { kind: "box", source: DRV8825_DIM, estimate: true, x: 2.6, y: 15.4, z: 1.57, w: 3.2, d: 3.2, h: 1.8, finish: "metal", label: "VREF pot" },
    ],
  },
};
