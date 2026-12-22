// Test designs for the starter program: one board each with many parts on
// it, signal wires only (a missing supply is a to-finish note, which the
// program doesn't mind), so every kind of job is written in every language.
// Used by the tests here and by lab/test/starterProgram.test.ts.

import { builder } from "../checks/testing";
import { addPart, addWire } from "../design/commands";
import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";

export type Bench = { design: Design; board: string };
type Hook = [type: string, wires: Record<string, string>, settings?: Record<string, boolean | number | string>];

/** A board with parts hooked to its pins: part pin -> board pin, "~gpio5" for one through a level shifter's next channel. */
export function bench(boardType: string, hooks: Hook[], extra?: (b: ReturnType<typeof builder>, ids: string[], board: string) => void): Bench {
  const b = builder();
  const board = b.add(boardType);
  let shifter: string | null = null;
  let channel = 0;
  const ids = hooks.map(([type, wires, settings]) => {
    const id = b.add(type, settings);
    for (const [pin, to] of Object.entries(wires)) {
      if (!to.startsWith("~")) b.wire([id, pin], [board, to]);
      else {
        if (!shifter || channel === 4) {
          shifter = b.add("level-shifter-bss138");
          channel = 0;
        }
        channel += 1;
        b.wire([id, pin], [shifter, `hv${channel}`]);
        b.wire([shifter, `lv${channel}`], [board, to.slice(1)]);
      }
    }
    return id;
  });
  // The A4988's usual wiring: RST joined to SLP, which its carrier pulls up.
  hooks.forEach(([type], i) => type === "a4988" && b.wire([ids[i], "rst"], [ids[i], "slp"]));
  extra?.(b, ids, board);
  return { design: { ...b.design, name: `${boardType} bench` }, board };
}

const I2C = ["mpu6050-gy521", "bh1750", "vl53l0x", "ssd1306-oled-i2c", "lcd-1602-i2c", "pca9685"];
const i2c = (sda: string, scl: string, types = I2C): Hook[] => [...types.map((t): Hook => [t, { sda, scl }]), ["bme280", { sdi: sda, sck: scl }]];
const clock = (sda: string, scl: string): Hook => ["ds3231", { sda, scl }];

export const BENCHES: Record<string, () => Bench> = {
  // Two of each I²C part whose address can move, each at its own (R218).
  megaPairs: () => {
    const bus = { sda: "d20", scl: "d21" };
    const fed = { vcc: "5v-x1", gnd: "gnd1" };
    return bench("arduino-mega-2560-r3", [
      ["pca9685", { ...bus, ...fed }],
      ["pca9685", { ...bus, ...fed }, { address: "0x41" }],
      ["lcd-1602-i2c", bus],
      ["lcd-1602-i2c", bus, { address: "0x3F" }],
      ["ht16k33-alphanumeric", bus],
      ["ht16k33-alphanumeric", bus, { address: "0x71" }],
      ["mpu6050-gy521", { ...bus, ad0: "gnd1" }],
      ["mpu6050-gy521", { ...bus, ad0: "3v3" }],
      ["bh1750", { ...bus, addr: "gnd1" }],
      ["bh1750", { ...bus, ...fed, addr: "5v-x1" }],
      ["bme280", { sdi: "d20", sck: "d21" }],
      ["bme280", { sdi: "d20", sck: "d21", sdo: "gnd1" }],
      ["ssd1306-oled-i2c", bus],
      ["ssd1306-oled-i2c", bus, { address: "0x3D" }],
    ]);
  },
  unoSensors: () =>
    bench("arduino-uno-r3", [
      ["hc-sr04", { trig: "d2", echo: "d3" }],
      ["push-button-6mm", { p1: "d4", p3: "gnd1" }],
      ["limit-switch", { no: "d5", com: "gnd1" }],
      ["tcrt5000", { do: "d6", ao: "a0" }],
      ["ir-obstacle-ky032", { s: "d7" }],
      ["pir-hc-sr501", { out: "d8" }],
      ["dht22", { data: "d9" }],
      ["photoresistor-ky018", { s: "a1" }],
      ["joystick-ky023", { vrx: "a2", vry: "a3", sw: "d10" }],
      ["rotary-encoder-ky040", { clk: "d11", dt: "d12", sw: "d13" }],
    ]),
  unoMotors: () =>
    bench(
      "arduino-uno-r3",
      [
        ["l298n", { in1: "d2", in2: "d4", in3: "d7", in4: "d8" }],
        ["tt-gear-motor", {}],
        ["sg90", { signal: "d9" }],
        ["relay-module-5v-1ch", { in: "d10" }],
        ["led-5mm", { anode: "d11", cathode: "gnd1" }],
        ["buzzer-ky006", { s: "d12" }],
        ["ws2812b-strip", { din: "d13" }],
      ],
      (b, [driver, motor]) => {
        b.wire([driver, "out1"], [motor, "m1"]);
        b.wire([driver, "out2"], [motor, "m2"]);
      },
    ),
  unoBus: () => bench("arduino-uno-r3", i2c("a4", "a5")),
  nano: () =>
    bench("arduino-nano", [
      ["potentiometer-10k", { wiper: "a7" }],
      ["soil-moisture-capacitive", { aout: "a0" }],
      ["gps-neo6m", { txd: "d4" }],
      ["hc05-bluetooth", { txd: "d5", rxd: "~d6" }],
      ["max7219-matrix", { din: "d11", cs: "d10", clk: "d13" }],
      clock("a4", "a5"),
    ]),
  mega: () =>
    bench(
      "arduino-mega-2560-r3",
      [
        ["tb6612fng", { vcc: "5v", pwma: "d5", ain1: "d22", ain2: "d23", stby: "d24" }],
        ["n20-encoder-motor", { enc_a: "d2", enc_b: "d3", enc_gnd: "gnd1" }],
        ["drv8825", { step: "d25", dir: "d26", en: "d27", rst: "d28", slp: "d29", m0: "d30" }],
        ["nema17-stepper", {}],
        ["drv8833", { ain1: "d6", ain2: "d7", slp: "d31" }],
        ["hc05-bluetooth", { txd: "d19", rxd: "~d18" }],
        ["gps-neo6m", { txd: "d17" }],
        ["bus-servo-adapter", { tx: "d14", rx: "d15" }],
        ["sts3215", {}, { id: 3 }],
        clock("d20", "d21"),
        ["pca9685", { sda: "d20", scl: "d21" }],
        ["mg996r", {}],
      ],
      (b, ids) => {
        const [tb, n20, drv, nema] = ids;
        b.wire([tb, "ao1"], [n20, "m1"]);
        b.wire([tb, "ao2"], [n20, "m2"]);
        for (const [a, m] of [["outa1", "a1"], ["outa2", "a2"], ["outb1", "b1"], ["outb2", "b2"]]) b.wire([drv, a], [nema, m]);
        b.cable([ids[7], "servo1"], [ids[8], "bus1"]);
        b.wire([ids[10], "pwm4"], [ids[11], "signal"]);
      },
    ),
  esp32: () =>
    bench("esp32-devkitc", [
      ["hc-sr04", { trig: "gpio17", echo: "~gpio16" }],
      ["push-button-6mm", { p1: "gpio4", p3: "gnd1" }],
      ["potentiometer-10k", { wiper: "gpio34" }],
      ["dht22", { data: "gpio27" }],
      ["sg90", { signal: "gpio18" }],
      ["buzzer-ky006", { s: "gpio19" }],
      ["ws2812b-strip", { din: "~gpio23" }],
      ["gps-neo6m", { txd: "gpio26" }],
      ["rotary-encoder-ky040", { clk: "gpio32", dt: "gpio33" }],
      ...i2c("gpio21", "gpio22", ["mpu6050-gy521", "bh1750", "vl53l0x", "ssd1306-oled-i2c"]),
    ]),
  esp32Moves: () =>
    bench(
      "esp32-devkitc",
      [
        ["tb6612fng", { pwma: "gpio25", ain1: "gpio26", ain2: "gpio27", stby: "gpio33" }],
        ["n20-encoder-motor", { enc_a: "gpio34", enc_b: "gpio35", enc_gnd: "gnd1" }],
        ["a4988", { step: "gpio18", dir: "gpio19", en: "gpio23" }],
        ["hc05-bluetooth", { txd: "gpio16", rxd: "gpio17" }],
        ["bus-servo-adapter", { tx: "gpio4", rx: "gpio13" }],
        ["sts3215", {}, { id: 1 }],
        ["max7219-matrix", { din: "~gpio32", cs: "~gpio14", clk: "~gpio15" }],
        clock("gpio21", "gpio22"),
      ],
      (b, ids) => {
        b.wire([ids[0], "ao1"], [ids[1], "m1"]);
        b.wire([ids[0], "ao2"], [ids[1], "m2"]);
        b.cable([ids[4], "servo1"], [ids[5], "bus1"]);
      },
    ),
  pico: () =>
    bench("pi-pico-2", [
      ["hc-sr04", { trig: "pin21", echo: "~pin22" }], // GP16, GP17
      ["push-button-6mm", { p1: "pin14", p3: "pin3" }], // GP10
      ["limit-switch", { no: "pin15", com: "pin3" }], // GP11
      ["joystick-ky023", { vrx: "pin31", vry: "pin32", sw: "pin16" }], // GP26, GP27, GP12
      ["photoresistor-ky018", { s: "pin34" }], // GP28
      ["dht22", { data: "pin17" }], // GP13
      ["rotary-encoder-ky040", { clk: "pin4", dt: "pin5", sw: "pin9" }], // GP2, GP3, GP6
      ["hc05-bluetooth", { txd: "pin2", rxd: "pin1" }], // GP1, GP0
      ["sg90", { signal: "pin10" }], // GP7
      ["buzzer-ky006", { s: "pin11" }], // GP8
      ["ws2812b-strip", { din: "~pin12" }], // GP9
      ["relay-module-5v-1ch", { in: "pin19" }], // GP14
      ["led-5mm", { anode: "pin20", cathode: "pin18" }], // GP15
      ...i2c("pin6", "pin7", ["mpu6050-gy521", "bh1750", "ssd1306-oled-i2c", "pca9685"]), // GP4, GP5
    ]),
  picoMoves: () =>
    bench(
      "pi-pico-w",
      [
        ["tb6612fng", { pwma: "pin4", ain1: "pin5", ain2: "pin9", stby: "pin10" }],
        ["n20-encoder-motor", { enc_a: "pin11", enc_b: "pin12", enc_gnd: "pin3" }],
        ["a4988", { step: "pin14", dir: "pin15", en: "pin16" }],
        ["drv8833", { ain1: "pin19", ain2: "pin20", slp: "pin21" }],
        ["max7219-matrix", { din: "~pin24", cs: "~pin22", clk: "~pin25" }],
        ["bus-servo-adapter", { tx: "pin1", rx: "pin2" }], // GP0, GP1: UART0
        ["sts3215", {}, { id: 2 }],
        clock("pin6", "pin7"),
      ],
      (b, ids) => {
        b.wire([ids[0], "ao1"], [ids[1], "m1"]);
        b.wire([ids[0], "ao2"], [ids[1], "m2"]);
        b.cable([ids[5], "servo1"], [ids[6], "bus1"]);
      },
    ),
  picoLcd: () =>
    bench("pi-pico-2", [
      ["gps-neo6m", { txd: "pin2" }], // GP1: UART0
      ["lcd-1602-i2c", { sda: "~pin6", scl: "~pin7" }],
      ["vl53l0x", { sda: "pin6", scl: "pin7" }],
    ]),
  pi: () =>
    bench(
      "raspberry-pi-5",
      [
        ["hc-sr04", { trig: "pin16", echo: "~pin18" }],
        ["push-button-6mm", { p1: "pin11", p3: "pin9" }],
        ["pir-hc-sr501", { out: "pin13" }],
        ["dht22", { data: "pin15" }],
        ["rotary-encoder-ky040", { clk: "pin29", dt: "pin31", sw: "pin37" }],
        ["sg90", { signal: "pin12" }],
        ["buzzer-ky006", { s: "pin33" }],
        ["ws2812b-strip", { din: "~pin19" }],
        ["hc05-bluetooth", { txd: "pin10", rxd: "pin8" }],
        ["tb6612fng", { pwma: "pin35", ain1: "pin36", ain2: "pin38", stby: "pin40" }],
        ["n20-encoder-motor", { enc_a: "pin21", enc_b: "pin23", enc_gnd: "pin25" }],
        ["photoresistor-ky018", { s: "pin7" }],
        ...i2c("pin3", "pin5", ["mpu6050-gy521", "bh1750", "vl53l0x", "ssd1306-oled-i2c", "pca9685"]),
      ],
      (b, ids) => {
        b.wire([ids[9], "ao1"], [ids[10], "m1"]);
        b.wire([ids[9], "ao2"], [ids[10], "m2"]);
      },
    ),
  piMoves: () =>
    bench("raspberry-pi-4", [
      ["a4988", { step: "pin11", dir: "pin13", en: "pin15" }],
      ["drv8833", { ain1: "pin16", ain2: "pin18", slp: "pin32" }],
      ["max7219-matrix", { din: "~pin19", cs: "~pin24", clk: "~pin23" }],
      ["relay-module-5v-1ch", { in: "pin22" }],
      ["led-5mm", { anode: "pin29", cathode: "pin30" }],
      ["gps-neo6m", { txd: "pin10" }],
      ["tcrt5000", { do: "pin31" }],
      clock("pin3", "pin5"),
      ["lcd-1602-i2c", { sda: "~pin3", scl: "~pin5" }],
    ]),
  rdk: () =>
    bench(
      "rdk-x5",
      [
        ["hc-sr04", { trig: "pin16", echo: "~pin18" }],
        ["push-button-6mm", { p1: "pin11", p3: "pin9" }],
        ["rotary-encoder-ky040", { clk: "pin29", dt: "pin31", sw: "pin37" }],
        ["sg90", { signal: "pin32" }],
        ["buzzer-ky006", { s: "pin36" }],
        ["hc05-bluetooth", { txd: "pin10", rxd: "pin8" }],
        ["tb6612fng", { pwma: "pin33", ain1: "pin13", ain2: "pin15", stby: "pin22" }],
        ["n20-encoder-motor", { enc_a: "pin38", enc_b: "pin40", enc_gnd: "pin39" }],
        ["a4988", { step: "pin24", dir: "pin26" }],
        ["relay-module-5v-1ch", { in: "pin35" }],
        ...i2c("pin3", "pin5", ["mpu6050-gy521", "bh1750", "ssd1306-oled-i2c", "pca9685"]),
      ],
      (b, ids) => {
        b.wire([ids[6], "ao1"], [ids[7], "m1"]);
        b.wire([ids[6], "ao2"], [ids[7], "m2"]);
      },
    ),
  rdkX3: () =>
    bench("rdk-x3", [
      ["led-5mm", { anode: "pin11", cathode: "pin9" }],
      ["max7219-matrix", { din: "~pin16", cs: "~pin18", clk: "~pin22" }],
      ["ws2812b-strip", { din: "~pin19" }],
      ["dht22", { data: "pin13" }],
      ["sg90", { signal: "pin32" }],
      ["vl53l0x", { sda: "pin3", scl: "pin5" }],
      ["bus-servo-adapter", { tx: "pin8", rx: "pin10" }],
      clock("pin3", "pin5"),
      ["lcd-1602-i2c", { sda: "~pin3", scl: "~pin5" }],
    ]),
};

const RAILS: Record<string, { v3: string; v5: string; gnd: string }> = {
  arduino: { v3: "3v3", v5: "5v", gnd: "gnd1" },
  esp32: { v3: "3v3", v5: "5v", gnd: "gnd1" },
  pi: { v3: "pin36", v5: "pin40", gnd: "pin38" },
  raspberry: { v3: "pin1", v5: "pin2", gnd: "pin6" },
  rdk: { v3: "pin1", v5: "pin2", gnd: "pin6" },
};

/**
 * The bench with every supply and ground wired, so its parts are live in the
 * simulator: 12 V from a LiPo where a part needs it, 5 V where it takes that,
 * else 3.3 V. More than a board could power, and not all of it sound wiring: only
 * for running code against, with no checks.
 */
export function powered(b: Bench): Bench {
  let d = b.design;
  const type = d.parts.find((p) => p.id === b.board)!.type;
  const r = RAILS[type.startsWith("pi-") ? "pi" : type.split("-")[0].replace(/\d*$/, (x) => (type.startsWith("esp32") ? x : ""))];
  const lipo = addPart(d, "lipo-3s", { x: 0, y: 0 });
  d = addWire(lipo.design, { part: lipo.partId!, pin: "minus" }, { part: b.board, pin: r.gnd }).design;
  for (const part of b.design.parts) {
    if (part.id === b.board) continue;
    const def = getPart(part.type)!;
    for (const pin of resolvePins(def, { ...defaultSettings(def), ...part.settings })) {
      if (d.wires.some((w) => [w.a, w.b].some((e) => e.part === part.id && e.pin === pin.id))) continue;
      const to =
        pin.kind === "ground"
          ? { part: b.board, pin: r.gnd }
          : pin.kind !== "power-in" || pin.port
            ? null
            : (pin.minInVolts?.value ?? 0) > 5 || pin.id === "dc-plus"
              ? { part: lipo.partId!, pin: "plus" }
              : { part: b.board, pin: pin.id === "lv" || (pin.maxInVolts?.value ?? 5) < 5 ? r.v3 : r.v5 };
      if (to) d = addWire(d, { part: part.id, pin: pin.id }, to).design;
    }
  }
  return { design: d, board: b.board };
}
