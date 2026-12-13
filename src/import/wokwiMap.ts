// Which Wokwi part is which Vizio part, and which Wokwi pin name is which
// Vizio pin id (R184). Wrong pin data is the worst bug this app can have, so
// every row here was written from the pin list on Wokwi's documentation page
// named beside it (read 2026-12-13), never from memory. A Wokwi pin with no
// row is left out of the import and listed in its report; a Vizio pin that no
// Wokwi pin names is simply never wired by an import.
//
// Only a part that is the same real thing with the same pins is mapped. What
// is not mapped, and why, is in `UNMAPPED` and in the importer's report.

export type PartNote = "servo-sg90" | "button-12mm" | "single-pixel";

/** Why an importer leaves a part out when it knows the Wokwi type (or one of a family). */
export type LeftOutReason =
  | "no-counterpart" // Vizio has no such part
  | "breadboard" // Vizio has no breadboard; what is wired through it is lost
  | "resistor" // a resistor that is not in series with an LED
  | "esp32" // Wokwi publishes no pin list for its ESP32 boards
  | "other-pico" // a Pico that is not Vizio's Pico 2
  | "lcd-parallel" // the 16-pin LCD 1602, Vizio has the I²C one
  | "stepper-size" // a NEMA frame other than 17
  | "matrix-chain" // a chain of several MAX7219 matrices
  | "strip-length"; // an LED strip longer than Vizio's

export type Setting = { id: string; value: number };

/** What a part's attributes say: bring it in (with settings and a note), or leave it out. */
export type Accept = { ok: true; settings?: Setting[]; note?: PartNote } | { ok: false; reason: LeftOutReason };

export type WokwiPart = {
  /** Wokwi's part type, as in a diagram's `type`. */
  type: string;
  /** The catalog part id. */
  part: string;
  /** The Wokwi documentation page the pin names were read from. */
  page: string;
  /** Wokwi pin name -> Vizio pin id (for the default settings, or the ones `accept` sets). */
  pins: Readonly<Record<string, string>>;
  /** Reads the part's `attrs`; absent: every attribute set is fine. */
  accept?(attrs: Readonly<Record<string, unknown>>): Accept;
};

const DOCS = "https://docs.wokwi.com/parts/";

/** An attribute as text (Wokwi writes numbers as strings, but a hand-edited file may not). */
export function attrText(attrs: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const v = Object.hasOwn(attrs, key) ? attrs[key] : undefined;
  return typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : undefined;
}

function range(from: number, to: number, name: (n: number) => string, id: (n: number) => string): Record<string, string> {
  const out: Record<string, string> = {};
  for (let n = from; n <= to; n++) out[name(n)] = id(n);
  return out;
}

// The Arduino pages: "Pins 0 to 13 are digital GPIO pins", A0-A5 (A0-A15 on
// the Mega), GND.1..., "VIN / 5V", and "Pins 3.3V / IOREF / AREF / RESET are
// not available in the simulation" (they are named there, so a diagram may
// still wire them; a real board has them).
const digital = (to: number) => range(0, to, (n) => String(n), (n) => `d${n}`);
const analog = (to: number) => range(0, to, (n) => `A${n}`, (n) => `a${n}`);
// Which ground is which is not on the pages: it is from the pin table in
// Wokwi's own source for each board (wokwi-elements, src/arduino-uno-element.ts,
// arduino-mega-element.ts and arduino-nano-element.ts, read 2026-12-13), set
// against where Vizio's pins are on the board (src/parts/shapeData/boards.ts).
// On the Uno and the Mega, GND.1 is on the digital header beside AREF (Vizio's
// gnd3) and GND.2 and GND.3 are on the power header beside 5V (gnd1, gnd2).
// The second SDA/SCL pair beside AREF (A4.2/A5.2 on the Uno, SDA/SCL on the
// Mega) has no pin of its own in Vizio, so a wire on it is left out and listed.
const UNO_PINS = {
  ...digital(13),
  ...analog(5),
  "GND.1": "gnd3",
  "GND.2": "gnd1",
  "GND.3": "gnd2",
  "5V": "5v",
  VIN: "vin",
  "3.3V": "3v3",
  IOREF: "ioref",
  AREF: "aref",
  RESET: "reset",
} as const;

// The Nano page has no pin list of its own ("two extra analog pins: A6 and
// A7", and the Uno page for the rest), so its names are from the pin table in
// Wokwi's source (arduino-nano-element.ts): GND.2 and RESET.2 are on the
// digital side between D2 and D0 (Vizio's gnd1 and reset1), and GND.1 and
// RESET on the analog side between 5V and VIN (gnd2, reset2). The programming
// header's pins (12.2, 5V.2, 13.2, 11.2, RESET.3, GND.3) are not mapped.
const NANO_PINS = {
  ...digital(13),
  ...analog(7),
  "GND.1": "gnd2",
  "GND.2": "gnd1",
  RESET: "reset2",
  "RESET.2": "reset1",
  AREF: "aref",
  "5V": "5v",
  VIN: "vin",
  "3.3V": "3v3",
} as const;

// The Mega page: pins 0-53, A0-A15, GND.1-GND.5, "VIN / 5V, plus 5V.1 and 5V.2".
const MEGA_PINS = {
  ...digital(53),
  ...analog(15),
  "GND.1": "gnd3",
  "GND.2": "gnd1",
  "GND.3": "gnd2",
  "GND.4": "gnd4",
  "GND.5": "gnd5",
  "5V": "5v",
  "5V.1": "5v-x1",
  "5V.2": "5v-x2",
  VIN: "vin",
  "3.3V": "3v3",
  IOREF: "ioref",
  AREF: "aref",
  RESET: "reset",
} as const;

// The Pico 2 page: GP0-GP22, GP26-GP28, GND.1-GND.8 ("the physical pin numbers
// of the ground pins are 3, 8, 13, 18, 23, 28, 33, and 38"), VSYS, VBUS, 3V3.
// The Vizio ids are the physical pin numbers (pin1 is GP0). TP4/TP5 (hidden
// pins) and 3V3_EN/RUN/ADC_VREF (not simulated) are not mapped.
const PICO_GP: ReadonlyArray<[string, number]> = [
  ...Array.from({ length: 23 }, (_, n): [string, number] => [`GP${n}`, n]),
  ["GP26", 26],
  ["GP27", 27],
  ["GP28", 28],
];
const PICO_PHYSICAL: Record<number, number> = {
  0: 1, 1: 2, 2: 4, 3: 5, 4: 6, 5: 7, 6: 9, 7: 10, 8: 11, 9: 12, 10: 14, 11: 15, 12: 16, 13: 17, 14: 19, 15: 20,
  16: 21, 17: 22, 18: 24, 19: 25, 20: 26, 21: 27, 22: 29, 26: 31, 27: 32, 28: 34,
};
export const PICO_GROUND_PINS = [3, 8, 13, 18, 23, 28, 33, 38] as const;
const PICO2_PINS: Record<string, string> = {
  ...Object.fromEntries(PICO_GP.map(([name, gp]) => [name, `pin${PICO_PHYSICAL[gp]}`])),
  ...Object.fromEntries(PICO_GROUND_PINS.map((n, i) => [`GND.${i + 1}`, `pin${n}`])),
  "3V3": "pin36",
  VSYS: "pin39",
  VBUS: "pin40",
};

export const WOKWI_PARTS: readonly WokwiPart[] = [
  // Boards
  { type: "wokwi-arduino-uno", part: "arduino-uno-r3", page: `${DOCS}wokwi-arduino-uno`, pins: UNO_PINS },
  { type: "wokwi-arduino-nano", part: "arduino-nano", page: `${DOCS}wokwi-arduino-nano`, pins: NANO_PINS },
  { type: "wokwi-arduino-mega", part: "arduino-mega-2560-r3", page: `${DOCS}wokwi-arduino-mega`, pins: MEGA_PINS },
  { type: "board-pi-pico-2", part: "pi-pico-2", page: `${DOCS}board-pi-pico-2`, pins: PICO2_PINS },

  // Sensors
  {
    type: "wokwi-hc-sr04",
    part: "hc-sr04",
    page: `${DOCS}wokwi-hc-sr04`,
    pins: { VCC: "vcc", TRIG: "trig", ECHO: "echo", GND: "gnd" },
  },
  {
    type: "wokwi-dht22",
    part: "dht22",
    page: `${DOCS}wokwi-dht22`,
    pins: { VCC: "vcc", SDA: "data", GND: "gnd" }, // NC: no pin
  },
  {
    type: "wokwi-mpu6050",
    part: "mpu6050-gy521",
    page: `${DOCS}wokwi-mpu6050`,
    pins: { VCC: "vcc", GND: "gnd", SCL: "scl", SDA: "sda", XDA: "xda", XCL: "xcl", AD0: "ad0", INT: "int" },
  },
  {
    type: "wokwi-pir-motion-sensor",
    part: "pir-hc-sr501",
    page: `${DOCS}wokwi-pir-motion-sensor`,
    pins: { VCC: "vcc", OUT: "out", GND: "gnd" },
  },
  // Not wokwi-photoresistor-sensor: it is a four-pin comparator module (VCC, GND, DO, AO),
  // and Vizio's KY-018 is a bare divider with three pins. Not the same part.

  // Inputs
  {
    type: "wokwi-ky-040",
    part: "rotary-encoder-ky040",
    page: `${DOCS}wokwi-ky-040`,
    pins: { CLK: "clk", DT: "dt", SW: "sw", VCC: "vcc", GND: "gnd" },
  },
  {
    type: "wokwi-potentiometer",
    part: "potentiometer-10k",
    page: `${DOCS}wokwi-potentiometer`,
    pins: { VCC: "vcc", SIG: "wiper", GND: "gnd" },
  },
  {
    type: "wokwi-analog-joystick",
    part: "joystick-ky023",
    page: `${DOCS}wokwi-analog-joystick`,
    pins: { VCC: "vcc", VERT: "vry", HORZ: "vrx", SEL: "sw", GND: "gnd" },
  },
  {
    // "1.l and 1.r are internally connected", likewise 2.l and 2.r; Vizio's p1/p2 and p3/p4 are tied the same way.
    type: "wokwi-pushbutton-6mm",
    part: "push-button-6mm",
    page: `${DOCS}wokwi-pushbutton-6mm`, // "same as wokwi-pushbutton": pins read on that page
    pins: { "1.l": "p1", "1.r": "p2", "2.l": "p3", "2.r": "p4" },
  },
  {
    type: "wokwi-pushbutton",
    part: "push-button-6mm",
    page: `${DOCS}wokwi-pushbutton`,
    pins: { "1.l": "p1", "1.r": "p2", "2.l": "p3", "2.r": "p4" },
    accept: () => ({ ok: true, note: "button-12mm" }),
  },

  // Outputs
  {
    type: "wokwi-led",
    part: "led-5mm",
    page: `${DOCS}wokwi-led`,
    pins: { A: "anode", C: "cathode" },
  },
  {
    // The page names no model: "A standard Micro Servo Motor", pins PWM, V+, GND.
    type: "wokwi-servo",
    part: "sg90",
    page: `${DOCS}wokwi-servo`,
    pins: { PWM: "signal", "V+": "vplus", GND: "gnd" },
    accept: () => ({ ok: true, note: "servo-sg90" }),
  },
  {
    type: "wokwi-relay-module",
    part: "relay-module-5v-1ch",
    page: `${DOCS}wokwi-relay-module`,
    pins: { VCC: "vcc", GND: "gnd", IN: "in", NC: "nc", COM: "com", NO: "no" },
  },
  {
    // Only the I²C wiring of the display: the page's "pins": "i2c" table is GND, VCC, SDA, SCL.
    type: "wokwi-lcd1602",
    part: "lcd-1602-i2c",
    page: `${DOCS}wokwi-lcd1602`,
    pins: { GND: "gnd", VCC: "vcc", SDA: "sda", SCL: "scl" },
    accept: (attrs) => (attrText(attrs, "pins") === "i2c" ? { ok: true } : { ok: false, reason: "lcd-parallel" }),
  },
  {
    type: "board-ssd1306",
    part: "ssd1306-oled-i2c",
    page: `${DOCS}board-ssd1306`,
    pins: { GND: "gnd", VCC: "vcc", SCL: "scl", SDA: "sda" },
  },
  {
    // "chain": how many 8x8 units are chained; Vizio's is one. DOUT: no pin.
    type: "wokwi-max7219-matrix",
    part: "max7219-matrix",
    page: `${DOCS}wokwi-max7219-matrix`,
    pins: { VCC: "vcc", GND: "gnd", DIN: "din", CS: "cs", CLK: "clk" },
    accept: (attrs) => {
      const chain = attrText(attrs, "chain");
      return chain === undefined || chain === "" || chain === "1" ? { ok: true } : { ok: false, reason: "matrix-chain" };
    },
  },
  {
    // "pixels": the number of LEDs, default 8. VDD.2 and VSS.2 (the far end's) are not mapped.
    type: "wokwi-led-strip",
    part: "ws2812b-strip",
    page: `${DOCS}wokwi-led-strip`,
    pins: { VDD: "5v", DIN: "din", VSS: "gnd", DOUT: "dout" },
    accept: (attrs) => {
      const raw = attrText(attrs, "pixels");
      const n = raw === undefined || raw === "" ? 8 : Number(raw);
      return Number.isInteger(n) && n >= 1 && n <= 60 ? { ok: true, settings: [{ id: "leds", value: n }] } : { ok: false, reason: "strip-length" };
    },
  },
  {
    type: "wokwi-neopixel",
    part: "ws2812b-strip",
    page: `${DOCS}wokwi-neopixel`,
    pins: { VDD: "5v", DIN: "din", VSS: "gnd", DOUT: "dout" },
    accept: () => ({ ok: true, settings: [{ id: "leds", value: 1 }], note: "single-pixel" }),
  },

  // Motors and drivers
  {
    type: "wokwi-a4988",
    part: "a4988",
    page: `${DOCS}wokwi-a4988`,
    // The page has one GND; Vizio's two are tied, and the logic side's is the one beside VDD.
    pins: {
      ENABLE: "en", MS1: "ms1", MS2: "ms2", MS3: "ms3", RESET: "rst", SLEEP: "slp", STEP: "step", DIR: "dir",
      GND: "gnd2", VDD: "vdd", VMOT: "vmot", "1B": "out1b", "1A": "out1a", "2A": "out2a", "2B": "out2b",
    },
  },
  {
    // The page: "size": the NEMA frame, default 23. Only a 17 is Vizio's NEMA 17.
    type: "wokwi-stepper-motor",
    part: "nema17-stepper",
    page: `${DOCS}wokwi-stepper-motor`,
    pins: { "A+": "a1", "A-": "a2", "B+": "b1", "B-": "b2" },
    accept: (attrs) => (attrText(attrs, "size") === "17" ? { ok: true } : { ok: false, reason: "stepper-size" }),
  },
];

const BY_TYPE = new Map(WOKWI_PARTS.map((p) => [p.type, p]));
export const wokwiPart = (type: string): WokwiPart | undefined => BY_TYPE.get(type);

/** Part types the importer knows it cannot map, with the reason it gives (the rest are "no-counterpart"). */
export function unmappedReason(type: string): LeftOutReason {
  if (type === "wokwi-resistor") return "resistor";
  if (/breadboard/.test(type)) return "breadboard";
  // Wokwi's documentation has no page with a pin list for any of its ESP32 boards.
  if (/esp32|esp-mosaico|xiao-esp/i.test(type)) return "esp32";
  // Only the Pico 2 is mapped. The RP2040 Pico and the Pico 2 W are boards Vizio does not have, and
  // Wokwi's Pico W, which Vizio does have, has no documentation page to take its pin names from.
  if (/pi-pico/.test(type)) return "other-pico";
  return "no-counterpart";
}
