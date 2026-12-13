import type { Feature, PartShape } from "../shapes";

const T = 1.6; // Estimated PCB thickness.
const BUZZER = "https://sensorkit.joy-it.net/en/sensors/ky-006";
const KY018 = "https://sensorkit.joy-it.net/en/sensors/ky-018";
const KY032 = "https://arduinomodules.info/ky-032-infrared-obstacle-avoidance-sensor-module/";
const SOIL_WIKI = "https://wiki.dfrobot.com/Capacitive_Soil_Moisture_Sensor_SKU_SEN0193";
const DHT = "https://cdn-shop.adafruit.com/datasheets/DHT22.pdf";
const DHT_PITCH = "https://www.adafruit.com/product/385";
const DRV = "https://github.com/adafruit/Adafruit-DRV8833-Motor-Driver-Breakout-PCB/blob/master/Adafruit%20DRV8833.brd";
const DRV_CHIP = "https://www.ti.com/lit/ds/symlink/drv8833.pdf";
const GPS = "https://lastminuteengineers.com/neo6m-gps-arduino-tutorial/";
const NEO6 = "https://www.u-blox.com/en/product/neo-6-series?page=1";
const JOYSTICK = "https://www.joy-it.net/en/products/COM-KY023JM";
const BUCK = "https://protosupplies.com/product/lm2596s-adjustable-dc-dc-step-down-module/";
const LM2596 = "https://www.ti.com/lit/ds/symlink/lm2596.pdf";
const RF = "https://lastminuteengineers.com/nrf24l01-arduino-wireless-communication/";
const NRF24 = "https://www.sparkfun.com/datasheets/Components/SMD/nRF24L01Pluss_Preliminary_Product_Specification_v1_0.pdf";
const PIR = "https://joy-it.net/en/products/SEN-HC-SR501";
const POT = "https://cdn.sparkfun.com/assets/4/3/8/6/d/Rotary_Potentiometer_-_10k_Ohm__Linear-COM-09939.pdf";
const RELAY = "https://randomnerdtutorials.com/guide-for-relay-module-with-arduino/";
const SONGLE = "https://components101.com/sites/default/files/component_datasheet/5V%20Relay%20Datasheet.pdf";
const ENCODER = "https://www.joy-it.net/en/products/COM-KY040RE";
const TOF = "https://github.com/adafruit/Adafruit-VL53L0X-ToF-Distance-Sensor-PCB";
const TOF_CHIP = "https://cdn-learn.adafruit.com/assets/assets/000/037/547/original/en.DM00279086.pdf";

export const CONTROL_SHAPES: Record<string, PartShape> = {
  "buzzer-ky006": {
    // Joy-IT gives 18.5 × 15 mm. Package height and placement are estimated from photos.
    size: { source: BUZZER, estimate: true, w: 18.5, d: 15, h: 10.1 },
    extraSources: [BUZZER],
    features: [
      { kind: "pcb", source: BUZZER, estimate: true, x: 0, y: 0, w: 18.5, d: 15, t: T, finish: "pcb-black" },
      { kind: "cylinder", source: BUZZER, estimate: true, x: 7.2, y: 7.5, z: T, diameter: 12, h: 8, axis: "z", finish: "black" },
      // Recessed sound port represented by a dark inset on the top face.
      { kind: "cylinder", source: BUZZER, estimate: true, x: 7.2, y: 7.5, z: 9.6, diameter: 2.3, h: 0.08, axis: "z", finish: "pcb-black" },
      { kind: "header", source: BUZZER, estimate: true, x: 17, y: 4.96, z: T, pins: 3, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },
  dht22: {
    // Aosong's drawing gives 25.1 mm overall, 15.1 mm wide and 7.7 mm thick.
    // The vented face is laid upward. Vent slots, lead lengths and grille relief are simplified.
    size: { source: DHT, w: 15.1, d: 25.1, h: 7.7 },
    extraSources: [DHT, DHT_PITCH],
    features: [
      { kind: "box", source: DHT, estimate: true, x: 0, y: 5.1, z: 0, w: 15.1, d: 20, h: 7.7, finish: "white" },
      ...Array.from({ length: 4 }, (_, row): Feature => ({
        kind: "box", source: DHT, estimate: true, x: 1.6, y: 10 + row * 2.6, z: 7.7, w: 11.9, d: 1.4, h: 0.08, finish: "grey",
      })),
      ...[3.4, 6.1, 8.8, 11.5].map((x): Feature => ({
        kind: "box", source: DHT, estimate: true, x, y: 9.8, z: 7.75, w: 0.55, d: 9.4, h: 0.1, finish: "white",
      })),
      { kind: "cylinder", source: DHT, estimate: true, x: 7.55, y: 22.8, z: 7.7, diameter: 3, h: 0.08, axis: "z", finish: "grey" },
      // All four physical leads are present, including the package's unconnected third lead.
      ...Array.from({ length: 4 }, (_, index): Feature => ({
        kind: "box", source: DHT_PITCH, estimate: true, x: 3.49 + index * 2.54, y: 0, z: 2, w: 0.5, d: 5.1, h: 0.45, finish: "metal",
      })),
    ],
  },
  drv8833: {
    // Adafruit Eagle board, minimum coordinates (-2.286, -1.27) shifted to (0, 0).
    // The board and hole coordinates are from layer 20 and the mounting packages.
    size: { source: DRV, estimate: true, w: 17.78, d: 25.4, h: 10.6 },
    extraSources: [DRV, DRV_CHIP],
    features: [
      { kind: "pcb", source: DRV, estimate: true, x: 0, y: 0, w: 17.78, d: 25.4, t: T, finish: "pcb-blue",
        outline: [[0, 2.54], [0.74, 0.74], [2.54, 0], [15.24, 0], [17.04, 0.74], [17.78, 2.54], [17.78, 22.86], [17.04, 24.66], [15.24, 25.4], [2.54, 25.4], [0.74, 24.66], [0, 22.86]],
        holes: [[15.24, 2.54, 2.5], [15.24, 22.86, 2.5]] },
      // HTSSOP-16 body from TI, placement from U1. Terminal-block and headers have estimated height.
      { kind: "chip", source: DRV_CHIP, x: 6.944, y: 7.914, z: T, w: 4.4, d: 5, h: 1.2, package: "soic", pins: 16, label: "DRV8833" },
      { kind: "box", source: DRV, estimate: true, x: 5.85, y: 18.1, z: T, w: 7, d: 7.3, h: 9, finish: "blue", terminals: 2 },
      // Pins (R182): the .brd's nets from the low-y end: JP5 AIN1, AIN2, !SLEEP, BIN2, BIN1, NFAULT, GND, VMOTOR; then JP2 AOUT1, AOUT2,
      // JP3 BOUT2, BOUT1 and JP4 ASEN, BSEN (the sense pins, which the def doesn't list) on the other edge.
      { kind: "header", source: DRV, estimate: true, x: 2.54, y: 3.81, z: T, pins: 8, rows: 1, pitch: 2.54, along: "y", style: "male-up", pinIds: ["ain1", "ain2", "slp", "bin2", "bin1", "flt", "gnd", "vm"] },
      { kind: "header", source: DRV, estimate: true, x: 15.24, y: 6.35, z: T, pins: 6, rows: 1, pitch: 2.54, along: "y", style: "male-up", pinIds: ["aout1", "aout2", "bout2", "bout1", null, null] },
      { kind: "chip", source: DRV, estimate: true, x: 9.98, y: 15.73, z: T, w: 2.9, d: 1.3, h: 1.1, package: "sot", pins: 3 },
      ...[1.778, 4.191].map((y): Feature => ({
        kind: "box", source: DRV, estimate: true, x: 6.78, y: y - 0.8, z: T, w: 3.2, d: 1.6, h: 0.65, finish: "grey",
      })),
    ],
  },
  "gps-neo6m": {
    // Common blue NEO-6M carrier with a separate ceramic patch and coax lead.
    // Carrier, patch and lead layout are visually estimated; u-blox specifies the receiver package.
    size: { source: GPS, estimate: true, w: 58, d: 28, h: 10.1 },
    extraSources: [NEO6],
    features: [
      { kind: "pcb", source: GPS, estimate: true, x: 0, y: 0, w: 35, d: 28, t: T, finish: "pcb-blue",
        holes: [[2.6, 2.6, 2.6], [32.4, 2.6, 2.6], [2.6, 25.4, 2.6], [32.4, 25.4, 2.6]] },
      { kind: "chip", source: NEO6, estimate: true, x: 8, y: 8, z: T, w: 16, d: 12.2, h: 2.4, package: "module", pins: 24, label: "NEO-6M" },
      { kind: "header", source: GPS, estimate: true, x: 11.7, y: 2.54, z: T, pins: 4, rows: 1, pitch: 2.54, along: "x", style: "male-up" },
      { kind: "cylinder", source: GPS, estimate: true, x: 28, y: 9, z: T, diameter: 6.8, h: 2.4, axis: "z", finish: "metal" },
      { kind: "cylinder", source: GPS, estimate: true, x: 30, y: 18.3, z: T, diameter: 2.8, h: 1.1, axis: "z", finish: "gold" },
      { kind: "cylinder", source: GPS, estimate: true, x: 30, y: 18.3, z: 2.3, diameter: 0.9, h: 10.5, axis: "x", finish: "black" },
      { kind: "box", source: GPS, estimate: true, x: 40, y: 5, z: 0, w: 18, d: 18, h: 4, finish: "beige" },
      { kind: "box", source: GPS, estimate: true, x: 42, y: 7, z: 4, w: 14, d: 14, h: 0.16, finish: "metal" },
      { kind: "led", source: GPS, estimate: true, x: 6.4, y: 23.6, z: T, size: 1.5, colour: "red" },
    ],
  },
  "joystick-ky023": {
    // Joy-IT gives a 34 × 39 × 26 mm envelope. Cap, gimbal, pots, and hole positions are estimated.
    size: { source: JOYSTICK, estimate: true, w: 39, d: 34, h: 26 },
    extraSources: [JOYSTICK],
    features: [
      { kind: "pcb", source: JOYSTICK, estimate: true, x: 0, y: 0, w: 39, d: 34, t: T, finish: "pcb-black",
        holes: [[3, 3, 3], [36, 3, 3], [3, 31, 3], [36, 31, 3]] },
      { kind: "box", source: JOYSTICK, estimate: true, x: 10, y: 8, z: T, w: 18, d: 18, h: 9.4, finish: "metal" },
      { kind: "box", source: JOYSTICK, estimate: true, x: 28, y: 11.5, z: T, w: 3.5, d: 11, h: 7.5, finish: "green" },
      { kind: "box", source: JOYSTICK, estimate: true, x: 13.5, y: 26, z: T, w: 11, d: 3.5, h: 7.5, finish: "green" },
      { kind: "cylinder", source: JOYSTICK, estimate: true, x: 19, y: 17, z: 11, diameter: 7.5, h: 6, axis: "z", finish: "black" },
      { kind: "cylinder", source: JOYSTICK, estimate: true, x: 19, y: 17, z: 16.5, diameter: 24, h: 5, axis: "z", finish: "black" },
      { kind: "dome", source: JOYSTICK, estimate: true, x: 19, y: 17, z: 21.5, diameter: 24, h: 4.5, finish: "black" },
      { kind: "header", source: JOYSTICK, estimate: true, x: 36, y: 11.92, z: T, pins: 5, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },
  lm2596: {
    // ProtoSupplies publishes 43 × 21 × 13 mm. Component locations and bodies
    // other than the regulator package are estimated from the product photos.
    size: { source: BUCK, w: 43, d: 21, h: 13 },
    features: [
      { kind: "pcb", source: BUCK, estimate: true, x: 0, y: 0, w: 43, d: 21, t: T, finish: "pcb-blue",
        holes: [[4.5, 3.4, 2.5], [38.5, 17.6, 2.5]] },
      // TO-263: five leads along the front edge and an exposed thermal tab behind the body.
      { kind: "box", source: LM2596, estimate: true, x: 9, y: 2.3, z: T, w: 10.1, d: 9.2, h: 4.4, finish: "black", label: "LM2596S" },
      { kind: "box", source: LM2596, estimate: true, x: 9.5, y: 10.9, z: T, w: 9.1, d: 2.3, h: 0.55, finish: "metal" },
      ...Array.from({ length: 5 }, (_, i): Feature => ({
        kind: "box", source: LM2596, estimate: true, x: 10.35 + 1.7 * i, y: 0.7, z: T, w: 0.78, d: 1.8, h: 0.48, finish: "metal",
      })),
      { kind: "cylinder", source: BUCK, estimate: true, x: 11, y: 15.5, z: T, diameter: 8.2, h: 11.4, axis: "z", finish: "black", cap: "vent" },
      { kind: "cylinder", source: BUCK, estimate: true, x: 33, y: 6.5, z: T, diameter: 8.2, h: 11.4, axis: "z", finish: "black", cap: "vent" },
      { kind: "cylinder", source: BUCK, estimate: true, x: 23, y: 14.2, z: T, diameter: 11.6, h: 6.9, axis: "z", finish: "grey" },
      { kind: "box", source: BUCK, estimate: true, x: 30, y: 11.7, z: T, w: 9.2, d: 4.8, h: 8.4, finish: "blue" },
      { kind: "cylinder", source: BUCK, estimate: true, x: 36.8, y: 14.1, z: 10, diameter: 2.2, h: 0.8, axis: "z", finish: "gold" },
      { kind: "box", source: BUCK, estimate: true, x: 22, y: 3.4, z: T, w: 5.2, d: 3.3, h: 2, finish: "black" },
      // The module has solder pads rather than factory-fitted screw terminals.
      ...[[2.5, 7.2], [2.5, 16.8], [40.5, 4.2], [40.5, 12.8]].map(([x, y]): Feature => ({
        kind: "cylinder", source: BUCK, estimate: true, x, y, z: T, diameter: 2.8, h: 0.15, axis: "z", finish: "metal",
      })),
    ],
  },
  nrf24l01: {
    // Standard PCB-antenna board, without the PA/LNA or SMA connector. Outline,
    // artwork, and component positions are estimated from the tutorial photo.
    size: { source: RF, estimate: true, w: 29, d: 15.5, h: 10.1 },
    features: [
      { kind: "pcb", source: RF, estimate: true, x: 0, y: 0, w: 29, d: 15.5, t: T, finish: "pcb-green" },
      { kind: "header", source: RF, estimate: true, x: 2, y: 3.94, z: T, pins: 4, rows: 2, pitch: 2.54, along: "y", style: "male-up" },
      { kind: "chip", source: NRF24, estimate: true, x: 9, y: 5.3, z: T, w: 4, d: 4, h: 0.9, package: "qfn", pins: 20, label: "nRF24L01+" },
      { kind: "box", source: RF, estimate: true, x: 9.1, y: 10.25, z: T, w: 5.1, d: 3.1, h: 1, finish: "metal" },
      // Copper segments suggest the meander seen in the photo, without specifying a fabrication layout.
      ...[[16, 3, 12, 0.8], [27.2, 3, 0.8, 2.7], [20.2, 4.9, 7.8, 0.8], [20.2, 4.9, 0.8, 2.8], [20.2, 6.9, 7.8, 0.8], [27.2, 6.9, 0.8, 2.8], [20.2, 8.9, 7.8, 0.8], [20.2, 8.9, 0.8, 2.8], [20.2, 10.9, 7.8, 0.8], [27.2, 10.9, 0.8, 2.8], [17, 12.9, 11, 0.8]].map(([x, y, w, d]): Feature => ({
        kind: "box", source: RF, estimate: true, x, y, z: T, w, d, h: 0.045, finish: "gold",
      })),
    ],
  },
  "pir-hc-sr501": {
    // Joy-IT's 32 × 24 × 23 mm envelope includes the underside connector.
    // The typical diffuser collar and lens geometry are estimated from photos.
    size: { source: PIR, estimate: true, w: 32, d: 24, h: 14.5 },
    extraSources: [PIR],
    features: [
      { kind: "pcb", source: PIR, estimate: true, x: 0, y: 0, w: 32, d: 24, t: T, finish: "pcb-green",
        holes: [[2.3, 12, 2], [29.7, 12, 2]] },
      { kind: "cylinder", source: PIR, estimate: true, x: 16, y: 12, z: T, diameter: 23, h: 2.1, axis: "z", finish: "white" },
      { kind: "dome", source: PIR, estimate: true, x: 16, y: 12, z: 3.7, diameter: 21.8, h: 10.8, finish: "white", faceted: true },
      { kind: "header", source: PIR, estimate: true, x: 5, y: 9.46, z: T, pins: 3, rows: 1, pitch: 2.54, along: "y", style: "male-down" },
      // Two adjustment trimmers accessible from the back of the board.
      { kind: "box", source: PIR, estimate: true, x: 8, y: 2, z: -4.5, w: 6, d: 6, h: 4.5, finish: "orange" },
      { kind: "box", source: PIR, estimate: true, x: 17, y: 2, z: -4.5, w: 6, d: 6, h: 4.5, finish: "orange" },
    ],
  },
  "potentiometer-10k": {
    // SparkFun COM-09939 representative rotary potentiometer. The drawing gives
    // a nominal 12 mm body and 6.35 mm mounting diameter. Terminal relief and
    // the simplified shaft shape are estimated.
    size: { source: POT, estimate: true, w: 12, d: 15, h: 17.5 },
    extraSources: [POT],
    features: [
      { kind: "cylinder", source: POT, estimate: true, x: 6, y: 9, z: 0, diameter: 12, h: 2, axis: "z", finish: "beige" },
      { kind: "cylinder", source: POT, estimate: true, x: 6, y: 9, z: 2, diameter: 12, h: 5.5, axis: "z", finish: "metal" },
      { kind: "cylinder", source: POT, estimate: true, x: 6, y: 9, z: 7.5, diameter: 6.35, h: 4.2, axis: "z", finish: "gold" },
      { kind: "cylinder", source: POT, estimate: true, x: 6, y: 9, z: 11.7, diameter: 5.8, h: 5.8, axis: "z", finish: "grey" },
      ...[3.5, 6, 8.5].map((x): Feature => ({
        kind: "box", source: POT, estimate: true, x: x - 0.4, y: 0, z: 0, w: 0.8, d: 4.2, h: 0.7, finish: "metal",
      })),
    ],
  },
  "relay-module-5v-1ch": {
    // Common optocoupled 1-channel board. Board and terminal dimensions are
    // estimated from the tutorial photograph; the relay size is from Songle.
    size: { source: RELAY, estimate: true, w: 43, d: 26, h: 17.1 },
    features: [
      { kind: "pcb", source: RELAY, estimate: true, x: 0, y: 0, w: 43, d: 26, t: T, finish: "pcb-blue",
        holes: [[2.5, 2.5, 2.5], [40.5, 2.5, 2.5], [2.5, 23.5, 2.5], [40.5, 23.5, 2.5]] },
      { kind: "box", source: SONGLE, estimate: true, x: 13, y: 5.4, z: T, w: 19.2, d: 15.5, h: 15.3, finish: "blue", label: "SRD-05VDC-SL-C" },
      { kind: "box", source: RELAY, estimate: true, x: 34, y: 5.4, z: T, w: 8.5, d: 15.2, h: 9.5, finish: "blue", terminals: 3 },
      { kind: "header", source: RELAY, estimate: true, x: 2.7, y: 10.46, z: T, pins: 3, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
      { kind: "chip", source: RELAY, estimate: true, x: 6.2, y: 10.7, z: T, w: 4.1, d: 4.8, h: 2.6, package: "dip", pins: 4 },
      { kind: "led", source: RELAY, estimate: true, x: 6.5, y: 5.2, z: T, size: 2, colour: "red", pin: "power" },
      { kind: "led", source: RELAY, estimate: true, x: 6.5, y: 20, z: T, size: 2, colour: "green" },
    ],
  },
  "rotary-encoder-ky040": {
    // Joy-IT gives 18 × 31 × 30 mm and an M7 bushing. Shaft, hardware and
    // component placements are estimated from the same variant's photo.
    size: { source: ENCODER, estimate: true, w: 31, d: 18, h: 30 },
    extraSources: [ENCODER],
    features: [
      { kind: "pcb", source: ENCODER, estimate: true, x: 0, y: 0, w: 31, d: 18, t: T, finish: "pcb-black" },
      { kind: "box", source: ENCODER, estimate: true, x: 3, y: 3, z: T, w: 12, d: 12, h: 5, finish: "metal" },
      { kind: "cylinder", source: ENCODER, estimate: true, x: 9, y: 9, z: 6.6, diameter: 11, h: 1.2, axis: "z", finish: "metal" },
      { kind: "cylinder", source: ENCODER, estimate: true, x: 9, y: 9, z: 7.8, diameter: 7, h: 6.2, axis: "z", finish: "metal" },
      { kind: "cylinder", source: ENCODER, estimate: true, x: 9, y: 9, z: 14, diameter: 6, h: 16, axis: "z", finish: "grey" },
      { kind: "box", source: ENCODER, estimate: true, x: 8.5, y: 6.4, z: 30, w: 1, d: 5.2, h: 0.08, finish: "black" },
      { kind: "header", source: ENCODER, estimate: true, x: 28.8, y: 3.92, z: T, pins: 5, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
      ...[5, 8.2, 11.4].map((y): Feature => ({
        kind: "box", source: ENCODER, estimate: true, x: 20, y, z: T, w: 2, d: 1.2, h: 0.65, finish: "grey",
      })),
    ],
  },
  vl53l0x: {
    // Adafruit's original header-only carrier (Adafruit VL53L0X.brd). PCB
    // thickness and installed header height are estimated. U1 size from ST.
    size: { source: TOF, estimate: true, w: 20.32, d: 17.78, h: 10.1 },
    extraSources: [TOF, TOF_CHIP],
    features: [
      { kind: "pcb", source: TOF, estimate: true, x: 0, y: 0, w: 20.32, d: 17.78, t: T, finish: "pcb-blue",
        outline: [[0, 2.54], [0.74, 0.74], [2.54, 0], [17.78, 0], [19.58, 0.74], [20.32, 2.54], [20.32, 15.24], [19.58, 17.04], [17.78, 17.78], [2.54, 17.78], [0.74, 17.04], [0, 15.24]],
        holes: [[2.54, 15.24, 2.5], [17.78, 15.24, 2.5]] },
      { kind: "box", source: TOF_CHIP, x: 8.96, y: 7.96, z: T, w: 2.4, d: 4.4, h: 1, finish: "black" },
      // Two optical windows, their diameters and spacing estimated from the package image.
      ...[9.0, 11.3].map((y): Feature => ({
        kind: "cylinder", source: TOF_CHIP, estimate: true, x: 10.16, y, z: 2.6, diameter: 1.1, h: 0.12, axis: "z", finish: "grey", cap: "glass",
      })),
      // Pins (R182): JP1's nets from the lowest x: VIN, 2.8V, GND, GPIO, XSHUT (SHDN), SCL, SDA, as the silkscreen prints them.
      { kind: "header", source: TOF, estimate: true, x: 2.54, y: 2.54, z: T, pins: 7, rows: 1, pitch: 2.54, along: "x", style: "male-up", pinIds: ["vin", "2v8", "gnd", "gpio", "shdn", "scl", "sda"] },
      { kind: "chip", source: TOF, estimate: true, x: 1.471, y: 8.367, z: T, w: 2.9, d: 1.3, h: 1.1, package: "sot", pins: 5 },
      ...[14.351, 18.161].map((x): Feature => ({
        kind: "chip", source: TOF, estimate: true, x: x - 1.45, y: 7.986, z: T, w: 2.9, d: 1.3, h: 1.1, package: "sot", pins: 3,
      })),
    ],
  },
  "photoresistor-ky018": {
    // Joy-IT: "Dimensions 21 x 15 x 6 mm". The 6 mm is taken as the board with its photoresistor; the
    // header is drawn standing up as on the other KY modules, so the height here is that of its pins.
    size: { source: KY018, estimate: true, w: 21, d: 15, h: 10.1 },
    features: [
      { kind: "pcb", source: KY018, estimate: true, x: 0, y: 0, w: 21, d: 15, t: T, finish: "pcb-black" },
      // The photoresistor: a 5 mm disc on two legs, its face up. Size and place are not printed.
      { kind: "cylinder", source: KY018, estimate: true, x: 6, y: 7.5, z: T, diameter: 5.1, h: 2.4, axis: "z", finish: "beige" },
      { kind: "box", source: KY018, estimate: true, x: 4.2, y: 7.2, z: T + 2.4, w: 3.6, d: 0.6, h: 0.06, finish: "red" },
      // "Fixed known resistance 10 kΩ": a small surface-mount part; place estimated.
      { kind: "box", source: KY018, estimate: true, x: 12, y: 6.7, z: T, w: 2, d: 1.25, h: 0.5, finish: "black" },
      { kind: "header", source: KY018, estimate: true, x: 19.5, y: 4.96, z: T, pins: 3, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },
  "ir-obstacle-ky032": {
    // arduinomodules.info: "Board size 16 mm × 40 mm". Its parts are named there (an NE555, an IR
    // emitter, an "HS0038-type receiver", "Two onboard multi-turn trimmers", the EN jumper and four
    // header pins); none of their sizes or places is printed, so every one is an estimate.
    size: { source: KY032, estimate: true, w: 40, d: 16, h: 11.6 },
    features: [
      { kind: "pcb", source: KY032, estimate: true, x: 0, y: 0, w: 40, d: 16, t: T, finish: "pcb-black" },
      // The emitter (clear) and the receiver (black) look out over the end of the board.
      { kind: "cylinder", source: KY032, estimate: true, x: 0, y: 4.5, z: T, diameter: 5, h: 8.6, axis: "x", finish: "clear" },
      { kind: "box", source: KY032, estimate: true, x: 0.5, y: 9, z: T, w: 5.5, d: 5, h: 6.9, finish: "black" },
      { kind: "dome", source: KY032, estimate: true, x: 2.2, y: 11.5, z: T + 6.9, diameter: 3.4, h: 1.2, finish: "black" },
      { kind: "chip", source: KY032, estimate: true, x: 11.5, y: 6, z: T, w: 4.9, d: 3.9, h: 1.75, package: "soic", pins: 8, label: "NE555" },
      // The two trimmers, range and frequency.
      { kind: "box", source: KY032, estimate: true, x: 19, y: 1.2, z: T, w: 9.5, d: 4.8, h: 10, finish: "blue", label: "pot" },
      { kind: "box", source: KY032, estimate: true, x: 19, y: 10, z: T, w: 9.5, d: 4.8, h: 10, finish: "blue", label: "pot" },
      // The EN jumper, fitted as the module ships.
      { kind: "box", source: KY032, estimate: true, x: 31, y: 11, z: T, w: 2.5, d: 5, h: 6, finish: "green" },
      { kind: "led", source: KY032, estimate: true, x: 16, y: 13.5, z: T, size: 1.6, colour: "red" },
      { kind: "header", source: KY032, estimate: true, x: 38, y: 4.19, z: T, pins: 4, rows: 1, pitch: 2.54, along: "y", style: "male-up" },
    ],
  },
  "soil-moisture-capacitive": {
    // DFRobot's wiki: "Dimensions 3.86 x 0.905 inches (L x W)", which is 98.0 x 23.0 mm, and "Interface
    // PH2.0-3P". The pointed end, the connector's size and the board's thickness are not printed.
    size: { source: SOIL_WIKI, estimate: true, w: 98, d: 23, h: 7.6 },
    features: [
      {
        kind: "pcb", source: SOIL_WIKI, estimate: true, x: 0, y: 0, w: 98, d: 23, t: T, finish: "pcb-black",
        outline: [[0, 0], [84, 0], [98, 11.5], [84, 23], [0, 23]],
      },
      // The PH2.0 socket at the square end, its opening toward the cable.
      { kind: "box", source: SOIL_WIKI, estimate: true, x: 0.5, y: 7.5, z: T, w: 4.5, d: 8, h: 6, finish: "white" },
      // The 555 oscillator and the 3.0 V regulator the schematic shows; places estimated.
      { kind: "chip", source: SOIL_WIKI, estimate: true, x: 9, y: 9.5, z: T, w: 4.9, d: 3.9, h: 1.75, package: "soic", pins: 8, label: "555" },
      { kind: "chip", source: SOIL_WIKI, estimate: true, x: 16.5, y: 10.2, z: T, w: 2.9, d: 1.6, h: 1.1, package: "sot", pins: 3 },
      // The line the electronics must stay above: a look, not a figure.
      { kind: "box", source: SOIL_WIKI, estimate: true, x: 24, y: 1.5, z: T, w: 0.5, d: 20, h: 0.05, finish: "white" },
    ],
  },
};
