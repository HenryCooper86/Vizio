// The Arduino Mega 2560, the Raspberry Pi 4, the Pico W and the
// ESP32-C3-DevKitM-1, from the catalog through the checks, the pin setup
// export and the console's sketch (rulings R176).

import { describe, expect, it } from "vitest";
import { pinSetup } from "../export/pinSetup";
import { boardLanguage } from "../export/pinSetupModel";
import { getPart } from "../parts/catalog";
import { serialPortOf } from "../parts/serialPorts";
import { defaultSettings, resolvePins, type PinDef } from "../parts/types";
import { serialMonitor } from "../sim/arduinoShell";
import { consoleSketch, hardwareSerial, megaSerial } from "../sim/arduinoSketch";
import { labFamilyOf } from "../sim/lab/protocol";
import { simModel } from "../sim/model";
import { runChecks } from "./index";
import { readyParts } from "./ready";
import { builder } from "./testing";

const MEGA = "arduino-mega-2560-r3";
const PI4 = "raspberry-pi-4";
const PICO_W = "pi-pico-w";
const C3 = "esp32-c3-devkitm-1";

const pinsOf = (id: string, settings: Record<string, boolean | string> = {}): PinDef[] => {
  const def = getPart(id)!;
  return resolvePins(def, { ...defaultSettings(def), ...settings });
};
const labels = (id: string, cap: string) =>
  pinsOf(id)
    .filter((p) => p.caps?.includes(cap as never))
    .map((p) => p.label);
const problems = (d: Parameters<typeof runChecks>[0]) =>
  runChecks(d)
    .filter((w) => w.severity !== "todo")
    .map((w) => w.rule);

describe("the Mega 2560's pins", () => {
  it("has 54 digital pins, 16 analog inputs, and PWM on D2–D13 and D44–D46", () => {
    const pins = pinsOf(MEGA);
    expect(pins.filter((p) => /^d\d+$/.test(p.id))).toHaveLength(54);
    expect(labels(MEGA, "analog")).toEqual(Array.from({ length: 16 }, (_, i) => `A${i}`));
    expect(labels(MEGA, "pwm").sort()).toEqual([...Array.from({ length: 12 }, (_, i) => `D${i + 2}`), "D44", "D45", "D46"].sort());
  });

  it("has I²C on D20 and D21 only, and four serial ports", () => {
    expect(labels(MEGA, "i2c-sda")).toEqual(["D20"]);
    expect(labels(MEGA, "i2c-scl")).toEqual(["D21"]);
    expect(labels(MEGA, "uart-rx").sort()).toEqual(["D0", "D15", "D17", "D19"]);
    expect(labels(MEGA, "uart-tx").sort()).toEqual(["D1", "D14", "D16", "D18"]);
    // Unlike the Uno, A4 and A5 are plain analog pins here.
    expect(pinsOf(MEGA).find((p) => p.id === "a4")!.caps).toEqual(["out", "analog"]);
  });

  it("ties its three 5V pins and its five grounds, so one board's draw is counted once", () => {
    expect(getPart(MEGA)!.ties).toEqual([
      ["gnd1", "gnd2", "gnd3", "gnd4", "gnd5"],
      ["5v", "5v-x1", "5v-x2"],
    ]);
    // A servo on each of the three 5V pins is one rail's load: the same single warning as on one pin.
    const rig = (pins: string[]) => {
      const b = builder();
      const mega = b.add(MEGA);
      pins.forEach((pin, i) => {
        const servo = b.add("sg90");
        b.wire([servo, "vplus"], [mega, pin]);
        b.wire([servo, "gnd"], [mega, "gnd1"]);
        b.wire([servo, "signal"], [mega, `d${i + 2}`]);
      });
      return runChecks(b.design).map((w) => w.rule);
    };
    expect(rig(["5v", "5v-x1", "5v-x2"])).toEqual(rig(["5v", "5v", "5v"]));
    expect(rig(["5v", "5v-x1", "5v-x2"])).toEqual(["too-much-current"]);
  });

  it("draws AREF and the power header down the left side, where their labels fit", () => {
    const left = pinsOf(MEGA)
      .filter((p) => p.side === "left")
      .map((p) => p.label);
    expect(left).toEqual(["AREF", "GND", "IOREF", "RESET", "3.3V", "5V", "GND", "GND", "VIN"]);
  });
});

describe("the Pi 4, the Pico W and the C3's pins", () => {
  it("the Pi 4's header is the Pi 5's: the same ids, labels and bus pins", () => {
    const header = (id: string) =>
      pinsOf(id)
        .filter((p) => !p.port)
        .map((p) => `${p.id} ${p.label} ${p.kind} ${(p.caps ?? []).join("+")}`);
    expect(header(PI4)).toEqual(header("raspberry-pi-5"));
  });

  it("the Pi 4 has one camera socket, a USB-C power port and two micro-HDMI outputs", () => {
    expect(getPart(PI4)!.ports!.map((p) => `${p.id} ${p.type}${p.video ? ` ${p.video}` : ""}`)).toEqual(["usb usb-c", "cam csi-15", "hdmi0 micro-hdmi out", "hdmi1 micro-hdmi out"]);
  });

  it("the Pi 4's extra serial ports are UART3, 4 and 5 on the pins the Pi 5 calls UART2, 3 and 4", () => {
    const at = (pin: string) => {
      const s = serialPortOf(PI4, pin)!;
      return `${s.port}${s.line} ${s.device} ${s.overlay}`;
    };
    expect(at("pin8")).toBe("0tx /dev/ttyAMA0 disable-bt");
    expect(at("pin10")).toBe("0rx /dev/ttyAMA0 disable-bt");
    expect(at("pin7")).toBe("3tx /dev/ttyAMA3 uart3");
    expect(at("pin29")).toBe("3rx /dev/ttyAMA3 uart3");
    expect(at("pin24")).toBe("4tx /dev/ttyAMA4 uart4");
    expect(at("pin21")).toBe("4rx /dev/ttyAMA4 uart4");
    expect(at("pin32")).toBe("5tx /dev/ttyAMA5 uart5");
    expect(at("pin33")).toBe("5rx /dev/ttyAMA5 uart5");
    expect(serialPortOf(PI4, "pin11")).toBeNull();
  });

  it("the Pico W has the Pico 2's edge pins, without the Pico 2's weak pull-down note", () => {
    const edge = (id: string) => pinsOf(id).map((p) => `${p.id} ${p.label} ${p.kind} ${(p.caps ?? []).join("+")}`);
    expect(edge(PICO_W)).toEqual(edge("pi-pico-2"));
    expect(pinsOf(PICO_W).some((p) => p.noInternalPullDown)).toBe(false);
    expect(pinsOf("pi-pico-2").some((p) => p.noInternalPullDown)).toBe(true);
  });

  it("the C3 has fifteen GPIOs on two 15-pin headers, analog on GPIO0–4 and I²C on GPIO8 and GPIO9", () => {
    const pins = pinsOf(C3);
    expect(pins).toHaveLength(30);
    expect(pins.filter((p) => p.kind === "io").map((p) => p.id).sort()).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 18, 19, 20, 21].map((n) => `gpio${n}`).sort(),
    );
    expect(labels(C3, "analog").sort()).toEqual(["GPIO0", "GPIO1", "GPIO2", "GPIO3", "GPIO4"]);
    expect(labels(C3, "i2c-sda")).toEqual(["GPIO8"]);
    expect(labels(C3, "i2c-scl")).toEqual(["GPIO9"]);
    expect(labels(C3, "uart-tx")).toEqual(["TX (GPIO21)"]);
    expect(labels(C3, "uart-rx")).toEqual(["RX (GPIO20)"]);
    // R177: the price is a listing's, and the listing is a source.
    expect(getPart(C3)!.priceUsd).toBe(9.95);
    expect(getPart(C3)!.sources).toContain("https://www.adafruit.com/product/5337");
  });
});

/** A board with a GPS (5 V) and an OLED on its I²C pins. */
function rig(board: string, w: { v5: string; v3: string; gnd: [string, string]; rx: string; tx: string; sda: string; scl: string }) {
  const b = builder();
  const m = b.add(board);
  const gps = b.add("gps-neo6m");
  const oled = b.add("ssd1306-oled-i2c");
  b.wire([gps, "vcc"], [m, w.v5]);
  b.wire([gps, "gnd"], [m, w.gnd[0]]);
  b.wire([gps, "txd"], [m, w.rx]);
  b.wire([gps, "rxd"], [m, w.tx]);
  b.wire([oled, "vcc"], [m, w.v3]);
  b.wire([oled, "gnd"], [m, w.gnd[1]]);
  b.wire([oled, "sda"], [m, w.sda]);
  b.wire([oled, "scl"], [m, w.scl]);
  return { b, m, gps, oled };
}
const megaRig = (rx = "d19", tx = "d18") => rig(MEGA, { v5: "5v", v3: "5v-x1", gnd: ["gnd1", "gnd4"], rx, tx, sda: "d20", scl: "d21" });
const c3Rig = () => rig(C3, { v5: "5v_1", v3: "3v3_1", gnd: ["gnd1", "gnd2"], rx: "gpio4", tx: "gpio5", sda: "gpio8", scl: "gpio9" });
const pi4Rig = (tx = "pin8", rx = "pin10") => rig(PI4, { v5: "pin2", v3: "pin1", gnd: ["pin6", "pin9"], rx, tx, sda: "pin3", scl: "pin5" });

describe("a GPS and an OLED on each board", () => {
  it.each([
    ["the Mega", megaRig],
    ["the C3", c3Rig],
    ["the Pi 4", pi4Rig],
  ] as const)("%s: no warnings and every part ready", (_, make) => {
    const { b } = make();
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect(readyParts(b.design, warnings).size).toBe(3);
  });

  it("the Pico W with an OLED on GP4 and GP5 is clean and ready", () => {
    const b = builder();
    const pico = b.add(PICO_W);
    const oled = b.add("ssd1306-oled-i2c");
    b.wire([oled, "vcc"], [pico, "pin36"]);
    b.wire([oled, "gnd"], [pico, "pin38"]);
    b.wire([oled, "sda"], [pico, "pin6"]);
    b.wire([oled, "scl"], [pico, "pin7"]);
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect(readyParts(b.design, warnings).size).toBe(2);
    const code = pinSetup(b.design, pico, "en")!.code;
    expect(code).toContain("# Board: Raspberry Pi Pico W");
    expect(code).toContain("i2c = I2C(0, sda=Pin(SSD1306_OLED_I2C_SDA), scl=Pin(SSD1306_OLED_I2C_SCL))");
  });

  it("a 5 V sensor's output on a Pi 4 or a C3 pin is a voltage mismatch, and fine on the Mega", () => {
    const on = (board: string, v5: string, gnd: string, pin: string) => {
      const b = builder();
      const m = b.add(board);
      const ir = b.add("ir-obstacle-ky032");
      b.wire([ir, "vcc"], [m, v5]);
      b.wire([ir, "gnd"], [m, gnd]);
      b.wire([ir, "s"], [m, pin]);
      return problems(b.design);
    };
    expect(on(PI4, "pin2", "pin6", "pin11")).toEqual(["voltage-mismatch"]);
    expect(on(C3, "5v_1", "gnd1", "gpio4")).toEqual(["voltage-mismatch"]);
    expect(on(PICO_W, "pin40", "pin38", "pin4")).toEqual(["voltage-mismatch"]);
    expect(on(MEGA, "5v", "gnd1", "d22")).toEqual([]);
  });

  it("the Pi Camera Module 3 plugs into the Pi 4's CAMERA socket", () => {
    const b = builder();
    const pi = b.add(PI4);
    const cam = b.add("pi-camera-module-3");
    b.cable([cam, "cam"], [pi, "cam"]);
    expect(problems(b.design)).toEqual([]);
  });
});

describe("pin setup code for the new boards", () => {
  it("the Mega: Arduino pin numbers, its I²C pins and its four serial ports", () => {
    const { b, m } = megaRig();
    const out = pinSetup(b.design, m, "en")!;
    expect(out.language).toBe("arduino");
    expect(out.code).toContain("const int GPS_NEO6M_TXD = 19;");
    expect(out.code).toContain("// I2C: Wire.begin() uses D20 (SDA) and D21 (SCL)");
    expect(out.code).toContain("Serial1 is D19 (RX) and D18 (TX), Serial2 is D17 (RX) and D16 (TX), Serial3 is D15 (RX) and D14 (TX)");
    // An analog pin is written by name.
    const a = builder();
    const mega = a.add(MEGA);
    const ldr = a.add("photoresistor-ky018");
    a.wire([ldr, "vcc"], [mega, "5v"]);
    a.wire([ldr, "gnd"], [mega, "gnd1"]);
    a.wire([ldr, "s"], [mega, "a15"]);
    expect(pinSetup(a.design, mega, "en")!.code).toContain("= A15;");
  });

  it("the C3: its one spare serial port", () => {
    const { b, m } = c3Rig();
    const code = pinSetup(b.design, m, "en")!.code;
    expect(code).toContain("const int SSD1306_OLED_I2C_SDA = 8;");
    expect(code).toContain("// I2C: Wire.begin(SSD1306_OLED_I2C_SDA, SSD1306_OLED_I2C_SCL);");
    expect(code).toContain("start Serial1 on the pins you wired");
    expect(code).toContain("this chip has no Serial2");
    expect(pinSetup(b.design, m, "zh")!.code).toContain("Serial1");
  });

  it("the Pi 4: GPIO numbers, and the overlay that puts each serial port on its pins", () => {
    const first = pi4Rig();
    const code = pinSetup(first.b.design, first.m, "en")!.code;
    expect(code).toContain("GPS_NEO6M_TXD = 15");
    expect(code).toContain("are on the port /dev/ttyAMA0");
    expect(code).toContain("dtoverlay=disable-bt to /boot/firmware/config.txt");
    expect(code).toContain("I2C bus 1");
    const third = pi4Rig("pin7", "pin29");
    const code3 = pinSetup(third.b.design, third.m, "en")!.code;
    expect(code3).toContain("are on the port /dev/ttyAMA3");
    expect(code3).toContain("dtoverlay=uart3 to /boot/firmware/config.txt");
    expect(code3).not.toContain("-pi5");
  });

  it("the Pi 4: a bus servo adapter with TX and RX on two ports is rule 8's problem, as on the Pi 5", () => {
    const b = builder();
    const pi = b.add(PI4);
    const bus = b.add("bus-servo-adapter");
    b.wire([pi, "pin7"], [bus, "tx"]);
    b.wire([pi, "pin21"], [bus, "rx"]);
    b.wire([pi, "pin6"], [bus, "gnd"]);
    const split = runChecks(b.design).filter((w) => w.rule === "pin-capability");
    expect(split).toHaveLength(1);
    expect(split[0].what).toContain("UART3");
    expect(split[0].what).toContain("UART4");
    expect(pinSetup(b.design, pi, "en")!.code).toContain("has serial pins on UART3 and UART4: its TX and RX must be on the same port.");
  });
});

describe("the console on the new boards", () => {
  it("each has a language, and (R177) the Vizio Lab family whose image runs it", () => {
    expect(boardLanguage(MEGA)).toBe("arduino");
    expect(boardLanguage(C3)).toBe("arduino");
    expect(boardLanguage(PICO_W)).toBe("micropython");
    expect(boardLanguage(PI4)).toBe("gpiozero");
    expect([MEGA, C3, PICO_W, PI4].map(labFamilyOf)).toEqual(["avr", "esp32", "pico", "linux"]);
  });

  it("the Mega's sketch uses a hardware serial port when the pins are one port's pair", () => {
    expect(megaSerial(MEGA, "d19")).toBe("Serial1");
    expect(megaSerial(MEGA, "d17", "d16")).toBe("Serial2");
    expect(megaSerial(MEGA, "d15", "d14")).toBe("Serial3");
    // RX and TX on two ports, or on plain pins: no hardware port.
    expect(megaSerial(MEGA, "d19", "d16")).toBeNull();
    expect(megaSerial(MEGA, "d10", "d11")).toBeNull();
    expect(megaSerial("arduino-uno-r3", "d19")).toBeNull();
    expect(hardwareSerial(MEGA, "d19", "d18")).toBe(true);
    expect(hardwareSerial(C3, "gpio4")).toBe(true);
    expect(hardwareSerial("arduino-uno-r3", "d2")).toBe(false);

    const hard = megaRig();
    const code = consoleSketch(hard.b.design, hard.m, "en")!.code;
    expect(code).toContain("HardwareSerial& gpsSerial = Serial1;");
    expect(code).not.toContain("SoftwareSerial");
    const soft = megaRig("d10", "d11");
    const softCode = consoleSketch(soft.b.design, soft.m, "en")!.code;
    expect(softCode).toContain("#include <SoftwareSerial.h>");
    expect(softCode).toContain("SoftwareSerial gpsSerial(GPS_NEO6M_TXD, 255);");
  });

  it("the C3's sketch puts a serial part on UART1, the only spare one", () => {
    const { b, m } = c3Rig();
    const code = consoleSketch(b.design, m, "en")!.code;
    expect(code).toContain("HardwareSerial gpsSerial(1);");
    expect(code).toContain("gpsSerial.begin(9600, SERIAL_8N1, GPS_NEO6M_TXD, -1);");
    expect(code).not.toContain("(2);");
  });

  it("the Serial Monitor reads the GPS and writes the OLED on the Mega and the C3", () => {
    for (const make of [megaRig, c3Rig]) {
      const { b, m, oled } = make();
      const board = simModel(b.design, runChecks(b.design), m);
      const shell = serialMonitor(board, b.design, "en")!;
      expect(shell.run("read gps").join("\n")).toContain("gps: $GP");
      shell.run("oled hello");
      const v = board.visuals().get(oled);
      expect(v?.kind === "oled" && v.lines.join(" ")).toContain("hello");
    }
  });
});
