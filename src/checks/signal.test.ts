import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addWire, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import type { Design } from "../design/types";
import { runChecks } from "./index";
import { CATALOG, setTestParts } from "../parts/catalog";
import { portLine } from "../parts/ports";
import { resolvePins } from "../parts/types";
import type { PartDef } from "../parts/types";
import { builder, installTestPorts, removeTestPorts } from "./testing";
import type { Warning } from "./types";

const ofRule = (d: Design, rule: Warning["rule"]) =>
  runChecks(d).filter((w) => w.rule === rule);

describe("runChecks", () => {
  it("no warnings for an empty design", () => {
    expect(runChecks(newDesign())).toEqual([]);
  });

  it("returns the same ids in the same order every run", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const motor = b.add("tt-gear-motor");
    const servo = b.add("sg90");
    b.wire([motor, "m1"], [uno, "d5"]);
    b.wire([servo, "signal"], [uno, "d4"]);
    const first = runChecks(b.design);
    const second = runChecks(b.design);
    expect(first.map((w) => w.id)).toEqual(second.map((w) => w.id));
    expect(new Set(first.map((w) => w.id)).size).toBe(first.length);
    // Rule order: motor-on-pin (1) before pin-capability (8), then the
    // motor's and servo's unfinished todos after every problem.
    expect(first.map((w) => w.rule)).toEqual([
      "motor-on-pin",
      "pin-capability",
      "unfinished",
      "unfinished",
    ]);
  });
});

describe("motor-on-pin", () => {
  it("fires for a motor terminal on a board pin", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const motor = b.add("tt-gear-motor");
    const w = b.wire([motor, "m1"], [uno, "d5"]);
    const found = ofRule(b.design, "motor-on-pin");
    expect(found).toHaveLength(1);
    const [m] = found;
    expect(m.severity).toBe("problem");
    expect(m.what).toContain("TT gear motor");
    expect(m.what).toContain("M+");
    expect(m.what).toContain("Arduino Uno R3");
    expect(m.what).toContain("D5");
    expect(m.fix).toContain("motor driver");
    expect(m.fix).toContain("L298N");
    expect(m.fix).toContain("D5 → IN1");
    expect(m.fix).toContain("OUT1 → M+");
    expect(m.wires).toEqual([w]);
    expect([...m.parts].sort()).toEqual([uno, motor].sort());
    expect(m.id).toBe(
      `motor-on-pin:${[`${motor}:m1`, `${uno}:d5`].sort().join(",")}`,
    );
  });

  it("uses the placed part's name", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const motor = b.add("tt-gear-motor");
    b.rename(motor, "Left wheel");
    b.wire([motor, "m2"], [uno, "d6"]);
    const [m] = ofRule(b.design, "motor-on-pin");
    expect(m.what).toContain("Left wheel");
    expect(m.what).toContain("M−");
    expect(m.fix).toContain("D6 → IN2");
    expect(m.fix).toContain("OUT2 → M−");
  });

  it("is quiet through an L298N", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const motor = b.add("tt-gear-motor");
    const drv = b.add("l298n");
    b.wire([motor, "m1"], [drv, "out1"]);
    b.wire([drv, "in1"], [uno, "d5"]);
    expect(ofRule(b.design, "motor-on-pin")).toEqual([]);
  });
});

// C2/I2: motors on a board's supply pins, and driver outputs on signal pins.
describe("motor-on-pin: supply pins and driver outputs", () => {
  it("fires once for a TT motor across the Uno's 5V and GND", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const motor = b.add("tt-gear-motor");
    const w = b.wire([motor, "m1"], [uno, "5v"]);
    b.wire([motor, "m2"], [uno, "gnd1"]);
    const all = runChecks(b.design).filter((x) => x.severity === "problem");
    expect(all).toHaveLength(1);
    const [m] = all;
    expect(m.rule).toBe("motor-on-pin");
    expect(m.what).toBe(
      "TT gear motor's M+ is wired straight to Arduino Uno R3's 5V.",
    );
    expect(m.why).toBe(
      "A motor can draw up to about 1,500 mA when it stalls — far more than the board can supply — and its electrical noise can reset the board.",
    );
    expect(m.fix).toBe(
      "Drive it through a motor driver (L298N) powered from a battery.",
    );
    expect(m.wires).toEqual([w]);
    expect(m.estimate).toBe(true);
  });

  it("does not add too-much-current for a motor and a servo on 5V", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const motor = b.add("tt-gear-motor");
    const servo = b.add("sg90");
    b.wire([motor, "m1"], [uno, "5v"]);
    b.wire([motor, "m2"], [uno, "gnd1"]);
    b.wire([servo, "vplus"], [uno, "5v"]);
    expect(ofRule(b.design, "too-much-current")).toEqual([]);
    expect(ofRule(b.design, "motor-on-pin")).toHaveLength(1);
  });

  it("fires once for an L298N OUT1 on an Uno pin", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const drv = b.add("l298n");
    const w = b.wire([drv, "out1"], [uno, "d5"]);
    const all = runChecks(b.design).filter((x) => x.severity === "problem");
    expect(all).toHaveLength(1);
    const [m] = all;
    expect(m.rule).toBe("motor-on-pin");
    expect(m.what).toBe(
      "L298N motor driver's OUT1, a motor output, is wired to Arduino Uno R3's D5.",
    );
    expect(m.why).toBe(
      "OUT1 carries motor power from the driver's supply, which may damage D5 or the whole Arduino Uno R3.",
    );
    expect(m.fix).toBe(
      "Wire D5 → IN1 to control the motor, and OUT1 only to a motor terminal.",
    );
    expect(m.wires).toEqual([w]);
  });

  it("is quiet for a TT motor straight on a battery pack", () => {
    const b = builder();
    const pack = b.add("aa-pack-4");
    const motor = b.add("tt-gear-motor");
    b.wire([motor, "m1"], [pack, "plus"]);
    b.wire([motor, "m2"], [pack, "minus"]);
    expect(runChecks(b.design)).toEqual([]);
  });
});

describe("voltage-mismatch", () => {
  function hcOnUno() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const hc = b.add("hc-sr04");
    b.wire([hc, "vcc"], [uno, "5v"]);
    b.wire([hc, "gnd"], [uno, "gnd1"]);
    return { b, uno, esp, hc };
  }

  it("fires for 5 V Echo into an ESP32 pin", () => {
    const { b, esp, hc } = hcOnUno();
    const w = b.wire([hc, "echo"], [esp, "gpio18"]);
    const found = ofRule(b.design, "voltage-mismatch");
    expect(found).toHaveLength(1);
    const [v] = found;
    expect(v.what).toContain("HC-SR04 ultrasonic sensor");
    expect(v.what).toContain("Echo");
    expect(v.what).toContain("ESP32 DevKitC");
    expect(v.what).toContain("IO18");
    expect(v.fix).toContain("level shifter");
    expect(v.fix).toContain("Echo → HV1");
    expect(v.fix).toContain("LV1 → IO18");
    expect(v.wires).toEqual([w]);
    expect(v.estimate).toBe(false);
  });

  it("is quiet through a level shifter", () => {
    const { b, uno, esp, hc } = hcOnUno();
    const ls = b.add("level-shifter-bss138");
    b.wire([ls, "hv"], [uno, "5v"]);
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "gnd1"], [uno, "gnd2"]);
    b.wire([ls, "gnd2"], [esp, "gnd1"]);
    b.wire([hc, "echo"], [ls, "hv1"]);
    b.wire([ls, "lv1"], [esp, "gpio18"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([]);
  });

  // I1: two board pins, direction unknown, so a "may" warning.
  it("fires 'may' for the Uno's D1 wired to the ESP32's RX", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    b.wire([uno, "gnd1"], [esp, "gnd1"]);
    const w = b.wire([uno, "d1"], [esp, "gpio3"]);
    const found = ofRule(b.design, "voltage-mismatch");
    expect(found).toHaveLength(1);
    const [v] = found;
    expect(v.what).toBe(
      "If Arduino Uno R3's D1 sends signals to ESP32 DevKitC's RX (GPIO3), its 5 V level may damage ESP32 DevKitC.",
    );
    expect(v.why).toBe(
      "Either pin may be set as an output in code, and ESP32 DevKitC's pins can't take 5 V.",
    );
    expect(v.fix).toBe(
      "Put the Logic level shifter (4-channel) between them: D1 → HV1 and LV1 → RX (GPIO3), with HV on 5 V and LV on 3.3 V.",
    );
    expect(v.wires).toEqual([w]);
    expect(
      runChecks(b.design).filter((x) => x.severity === "problem"),
    ).toHaveLength(1);
  });

  it("fires 'may' for the Uno's TX wired to the Pi's pin 10", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pi = b.add("raspberry-pi-5");
    b.wire([uno, "d1"], [pi, "pin10"]);
    const [v] = ofRule(b.design, "voltage-mismatch");
    expect(v.what).toBe(
      "If Arduino Uno R3's D1 sends signals to Raspberry Pi 5's GPIO15 (pin 10), its 5 V level may damage Raspberry Pi 5.",
    );
  });

  it("is quiet for Echo into an Uno pin", () => {
    const { b, uno, hc } = hcOnUno();
    b.wire([hc, "echo"], [uno, "d12"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([]);
  });

  // R20: a live supply on a signal pin is one mistake, reported only by
  // power-wrong-place (power.test.ts checks that warning's text).
  it("leaves a 5 V supply pin on an ESP32 pin to power-wrong-place", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    b.wire([uno, "5v"], [esp, "gpio18"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([]);
    expect(ofRule(b.design, "power-wrong-place")).toHaveLength(1);
  });

  it("fires for a 5 V board pin driving a 3.3 V input", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const imu = b.add("mpu6050-gy521");
    b.wire([uno, "d2"], [imu, "xda"]);
    const [v] = ofRule(b.design, "voltage-mismatch");
    expect(v.what).toContain("D2");
    expect(v.what).toContain("XDA");
  });

  it("is quiet when the input runs at 5 V itself", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const drv = b.add("tb6612fng");
    b.wire([drv, "vcc"], [uno, "5v"]);
    b.wire([drv, "ain1"], [uno, "d7"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([]);
  });
});

// R8: a source above the victim's own level + 0.3 V. The RDK X3 Module's
// header can run at 1.8 V, so 3.3 V parts are too much for it then.
describe("voltage-mismatch: the RDK X3 Module's 1.8 V header", () => {
  function tcrt(io: string) {
    const b = builder();
    const md = b.add("rdk-x3-module", { io });
    const ir = b.add("tcrt5000");
    b.wire([ir, "vcc"], [md, "pin1"]);
    b.wire([ir, "gnd"], [md, "pin6"]);
    const w = b.wire([ir, "do"], [md, "pin11"]);
    return { b, w };
  }

  function imu(io: string) {
    const b = builder();
    const md = b.add("rdk-x3-module", { io });
    const mpu = b.add("mpu6050-gy521");
    b.wire([mpu, "vcc"], [md, "pin1"]);
    b.wire([mpu, "gnd"], [md, "pin9"]);
    b.wire([mpu, "sda"], [md, "pin3"]);
    b.wire([mpu, "scl"], [md, "pin5"]);
    return b;
  }

  function esp(io: string) {
    const b = builder();
    const md = b.add("rdk-x3-module", { io });
    const board = b.add("esp32-devkitc");
    b.wire([board, "gnd1"], [md, "pin6"]);
    const w = b.wire([board, "gpio18"], [md, "pin11"]);
    return { b, w };
  }

  it("fires 'may' for a 3.3 V TCRT5000 DO into a 1.8 V header pin", () => {
    const { b, w } = tcrt("1.8");
    const found = ofRule(b.design, "voltage-mismatch");
    expect(found).toHaveLength(1);
    const [v] = found;
    expect(v.what).toBe(
      "TCRT5000 IR line sensor's DO sends 3.3 V into RDK X3 Module's GPIO17 (pin 11), which may not take 3.3 V.",
    );
    expect(v.why).toMatch(/^Too much voltage may permanently damage/);
    expect(v.fix).toBe(
      "Put the Logic level shifter (4-channel) between them: DO → HV1 and LV1 → GPIO17 (pin 11), with HV on 3.3 V and LV on 1.8 V.",
    );
    expect(v.wires).toEqual([w]);
    expect(v.estimate).toBe(true);
  });

  it("fires for a 3.3 V MPU-6050 on a 1.8 V header's I²C pins", () => {
    const found = ofRule(imu("1.8").design, "voltage-mismatch");
    // Warnings come in id order, which follows the generated part ids.
    expect(found.map((v) => v.what).sort()).toEqual([
      "MPU-6050 gyro and accelerometer's SCL sends 3.3 V into RDK X3 Module's I2C0_SCL (pin 5), which may not take 3.3 V.",
      "MPU-6050 gyro and accelerometer's SDA sends 3.3 V into RDK X3 Module's I2C0_SDA (pin 3), which may not take 3.3 V.",
    ]);
    for (const v of found) {
      expect(v.estimate).toBe(true);
      expect(v.fix).toContain("LV on 1.8 V");
    }
  });

  it("fires 'may' for a 3.3 V board's pin on a 1.8 V header pin", () => {
    const { b, w } = esp("1.8");
    const found = ofRule(b.design, "voltage-mismatch");
    expect(found).toHaveLength(1);
    const [v] = found;
    expect(v.what).toBe(
      "If ESP32 DevKitC's IO18 sends signals to RDK X3 Module's GPIO17 (pin 11), its 3.3 V level may damage RDK X3 Module.",
    );
    expect(v.why).toBe(
      "Either pin may be set as an output in code, and RDK X3 Module's pins may not take 3.3 V.",
    );
    expect(v.fix).toBe(
      "Put the Logic level shifter (4-channel) between them: IO18 → HV1 and LV1 → GPIO17 (pin 11), with HV on 3.3 V and LV on 1.8 V.",
    );
    expect(v.wires).toEqual([w]);
    expect(v.estimate).toBe(true);
  });

  it("is quiet for the same three at 3.3 V", () => {
    expect(ofRule(tcrt("3.3").b.design, "voltage-mismatch")).toEqual([]);
    expect(ofRule(imu("3.3").design, "voltage-mismatch")).toEqual([]);
    expect(ofRule(esp("3.3").b.design, "voltage-mismatch")).toEqual([]);
  });
});

// A pin in the 3.3 V class (above 2.5 V) keeps the firm 3.6 V limit, as in
// version 1: these warnings are what they were before R8.
describe("voltage-mismatch: a TB6612 on an LM2596 below 3.3 V", () => {
  function tbOnBuck(outVolts: number) {
    const b = builder();
    const bat = b.add("lipo-2s");
    const buck = b.add("lm2596", { outVolts });
    const drv = b.add("tb6612fng");
    b.wire([bat, "plus"], [buck, "in_plus"]);
    b.wire([bat, "minus"], [buck, "in_minus"]);
    b.wire([drv, "vcc"], [buck, "out_plus"]);
    return { b, drv };
  }

  it("says 'can't' with no estimate for an Uno pin at 3.0 V", () => {
    const { b, drv } = tbOnBuck(3.0);
    const uno = b.add("arduino-uno-r3");
    b.wire([drv, "ain1"], [uno, "d7"]);
    const found = ofRule(b.design, "voltage-mismatch");
    expect(found).toHaveLength(1);
    const [v] = found;
    expect(v.what).toBe(
      "Arduino Uno R3's D7 sends 5 V into TB6612FNG motor driver's AIN1, which can't take 5 V.",
    );
    expect(v.why).toBe(
      "Too much voltage can permanently damage AIN1, or the whole TB6612FNG motor driver.",
    );
    expect(v.estimate).toBe(false);
  });

  it("is quiet for an ESP32 pin at 2.9 V", () => {
    const { b, drv } = tbOnBuck(2.9);
    const esp = b.add("esp32-devkitc");
    b.wire([drv, "ain1"], [esp, "gpio18"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([]);
  });
});

describe("outputs-fighting", () => {
  it("fires for two Echo pins on one net", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc1 = b.add("hc-sr04");
    const hc2 = b.add("hc-sr04");
    b.wire([hc1, "echo"], [uno, "d12"]);
    b.wire([hc2, "echo"], [uno, "d12"]);
    const found = ofRule(b.design, "outputs-fighting");
    expect(found).toHaveLength(1);
    const [f] = found;
    expect(f.what).toContain("HC-SR04 ultrasonic sensor's Echo");
    expect(f.what).toContain("HC-SR04 ultrasonic sensor 2's Echo");
    expect(f.fix).toContain("own board pin");
    expect(f.fix).toContain("D2");
    expect(f.wires).toHaveLength(2);
  });

  it("never suggests the Nano's analog-only A6/A7 for a digital signal", () => {
    const b = builder();
    const nano = b.add("arduino-nano");
    const hc1 = b.add("hc-sr04");
    const hc2 = b.add("hc-sr04");
    b.wire([hc1, "echo"], [nano, "d12"]);
    b.wire([hc2, "echo"], [nano, "d12"]);
    const [f] = ofRule(b.design, "outputs-fighting");
    expect(f.fix).toContain("on Arduino Nano");
    expect(f.fix).not.toMatch(/\bA[67]\b/);
  });

  it("is quiet for one output and a board pin", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([hc, "echo"], [uno, "d12"]);
    expect(ofRule(b.design, "outputs-fighting")).toEqual([]);
  });
});

describe("pin-capability", () => {
  it("fires for a servo on a pin without PWM", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const servo = b.add("sg90");
    b.wire([servo, "signal"], [uno, "d4"]);
    const found = ofRule(b.design, "pin-capability");
    expect(found).toHaveLength(1);
    const [p] = found;
    expect(p.what).toContain("SG90 micro servo");
    expect(p.what).toContain("Signal");
    expect(p.what).toContain("D4");
    expect(p.fix).toContain("D3, D5, D6, D9, D10 or D11");
  });

  it("is quiet for a servo on D9", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const servo = b.add("sg90");
    b.wire([servo, "signal"], [uno, "d9"]);
    expect(ofRule(b.design, "pin-capability")).toEqual([]);
  });

  it("fires for an input on an input-only ESP32 pin", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const hc = b.add("hc-sr04");
    b.wire([hc, "trig"], [esp, "gpio34"]);
    const [p] = ofRule(b.design, "pin-capability");
    expect(p.what).toContain("input-only");
    expect(p.what).toContain("IO34");
    expect(p.what).toContain("Trig");
    expect(p.fix).not.toContain("IO34");
    // Strapping pins (IO12 can stop the board booting) are suggested last.
    expect(p.fix).not.toContain("IO12");
  });

  it("suggests ESP32-S3 strapping pins last, like the ESP32's", () => {
    const b = builder();
    const s3 = b.add("esp32-s3-devkitc-1");
    const servo = b.add("sg90");
    // GPIO35 belongs to the N16R8's octal PSRAM.
    b.wire([servo, "signal"], [s3, "gpio35"]);
    const [p] = ofRule(b.design, "pin-capability");
    expect(p.what).toContain("GPIO35");
    expect(p.fix).toMatch(/GPIO\d/);
    expect(p.fix).not.toMatch(/GPIO(0|3|45|46)\b/);
  });

  it("fires for I²C on a non-I²C pin and names the board's SDA pin", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const imu = b.add("mpu6050-gy521");
    b.wire([imu, "sda"], [uno, "d2"]);
    const [p] = ofRule(b.design, "pin-capability");
    expect(p.what).toContain("MPU-6050 gyro and accelerometer");
    expect(p.what).toContain("SDA");
    expect(p.what).toContain("D2");
    expect(p.fix).toContain("A4");
    expect(p.fix).toContain("A5");
  });

  it("is quiet for I²C on A4/A5", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const imu = b.add("mpu6050-gy521");
    b.wire([imu, "sda"], [uno, "a4"]);
    b.wire([imu, "scl"], [uno, "a5"]);
    expect(ofRule(b.design, "pin-capability")).toEqual([]);
  });
});

// I3: an enable pin wired while its jumper still ties it to 5V.
describe("pin-capability: L298N enable jumpers", () => {
  function carWithEna(enJumpers: boolean) {
    let d = obstacleCar();
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!.id;
    const drv = d.parts.find((p) => p.type === "l298n")!.id;
    d = setSetting(d, drv, "enJumpers", enJumpers);
    const r = addWire(d, { part: uno, pin: "d9" }, { part: drv, pin: "ena" });
    return { d: r.design, w: r.wireId! };
  }

  it("fires for D9 → ENA with the jumpers fitted", () => {
    const { d, w } = carWithEna(true);
    const all = runChecks(d).filter((x) => x.severity === "problem");
    expect(all).toHaveLength(1);
    const [p] = all;
    expect(p.rule).toBe("pin-capability");
    expect(p.what).toBe(
      "L298N motor driver's ENA is wired to Arduino Uno R3's D9, but the ENA jumper is still fitted.",
    );
    expect(p.why).toBe(
      "The jumper ties ENA to 5V, so D9 fights it when it goes LOW.",
    );
    expect(p.fix).toBe(
      "Remove the ENA jumper (turn off “ENA/ENB jumpers fitted” in the part's settings) to control speed from D9, or remove this wire.",
    );
    expect(p.wires).toEqual([w]);
  });

  it("is quiet once the jumpers are removed", () => {
    const { d } = carWithEna(false);
    // ENB is still unwired, which is only a todo.
    expect(runChecks(d).filter((x) => x.severity === "problem")).toEqual([]);
  });
});

// I4: any wire to a pin the board keeps for itself.
describe("pin-capability: reserved pins", () => {
  it("fires for a servo signal on ESP32 GPIO6 (flash)", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const servo = b.add("sg90");
    const w = b.wire([servo, "signal"], [esp, "gpio6"]);
    const all = runChecks(b.design).filter((x) => x.severity === "problem");
    expect(all).toHaveLength(1);
    const [p] = all;
    expect(p.rule).toBe("pin-capability");
    expect(p.what).toBe(
      "CLK (GPIO6) on ESP32 DevKitC is used by the board itself (for example flash memory or reset) — don't connect parts to it.",
    );
    expect(p.why).toBe(
      "Wiring SG90 micro servo's Signal to it may stop ESP32 DevKitC working properly, or damage it.",
    );
    expect(p.fix).toMatch(/^Move the wire to a PWM pin, such as IO\d+/);
    expect(p.wires).toEqual([w]);
  });

  it("gives one warning for a 6×AA pack's + on the Uno's AREF", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [uno, "aref"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    const all = runChecks(b.design).filter((x) => x.severity === "problem");
    expect(all).toHaveLength(1);
    // The supply is the bigger danger, so power-wrong-place reports it.
    expect(all[0].rule).toBe("power-wrong-place");
    expect(all[0].what).toBe(
      "6×AA battery pack's + is a power supply wired to Arduino Uno R3's AREF, a pin the board uses itself.",
    );
    expect(all[0].fix).toBe(
      "Move this wire from AREF to VIN, which takes 7–12 V.",
    );
  });

  it("fires for an Uno RESET wired to GND, suggesting removing the wire", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    b.wire([uno, "reset"], [uno, "gnd1"]);
    const [p] = runChecks(b.design);
    expect(p.rule).toBe("pin-capability");
    expect(p.what).toContain("RESET on Arduino Uno R3");
    expect(p.fix).toBe("Remove this wire.");
  });
});

// R9, R11, R12: the RDK S100's SW6 levers connect either I2C5 (pins 3/5, as
// shipped) or UART2 (pins 8/10), and PCM0 to the Wi-Fi slot (as shipped) or
// to header pins 12/35/38/40. A wire to a pin a lever leaves unconnected is
// reported as not connected, naming the setting that connects it.
describe("pin-capability: the RDK S100's SW6 levers", () => {
  function design(settings: Record<string, string>) {
    const b = builder();
    const s100 = b.add("rdk-s100", settings);
    const mpu = b.add("mpu6050-gy521");
    b.wire([mpu, "vcc"], [s100, "pin1"]);
    b.wire([mpu, "gnd"], [s100, "pin9"]);
    const i2c = [
      b.wire([mpu, "sda"], [s100, "pin3"]),
      b.wire([mpu, "scl"], [s100, "pin5"]),
    ];
    // An ESP32's UART0 crossed over to the header's UART2.
    const esp = b.add("esp32-devkitc");
    b.wire([esp, "gnd1"], [s100, "pin6"]);
    const uart = [
      b.wire([esp, "gpio1"], [s100, "pin10"]),
      b.wire([esp, "gpio3"], [s100, "pin8"]),
    ];
    return {
      found: ofRule(b.design, "pin-capability"),
      i2c,
      uart,
    };
  }

  /** One short sentence per field, as every warning. */
  function oneSentence(w: Warning) {
    for (const text of [w.what, w.why, w.fix]) {
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text).toMatch(/^[A-Z0-9].*\.$/);
    }
  }

  it("as shipped (I2C), I²C on pins 3/5 is fine and UART on pins 8/10 isn't connected", () => {
    const { found, uart } = design({});
    expect(found.map((w) => w.what).sort()).toEqual([
      "UART2_RX (pin 10) on RDK S100 isn't connected while “40PIN switch (SW6)” is set to “I2C5 on pins 3 and 5”.",
      "UART2_TX (pin 8) on RDK S100 isn't connected while “40PIN switch (SW6)” is set to “I2C5 on pins 3 and 5”.",
    ]);
    for (const w of found) {
      expect(w.severity).toBe("problem");
      expect(w.why).toMatch(
        /^Signals on this pin never reach RDK S100, so ESP32 DevKitC's .+ can't talk to it\.$/,
      );
      expect(w.fix).toBe(
        "Set “40PIN switch (SW6)” to “UART2 on pins 8 and 10” in the part's settings and slide the switch to match, or remove this wire.",
      );
      oneSentence(w);
    }
    expect(found.flatMap((w) => w.wires).sort()).toEqual([...uart].sort());
  });

  it("on UART, UART on pins 8/10 is fine and I²C on pins 3/5 isn't connected", () => {
    const { found, i2c } = design({ sw: "uart" });
    expect(found.map((w) => w.what).sort()).toEqual([
      "I2C5_SCL (pin 5) on RDK S100 isn't connected while “40PIN switch (SW6)” is set to “UART2 on pins 8 and 10”.",
      "I2C5_SDA (pin 3) on RDK S100 isn't connected while “40PIN switch (SW6)” is set to “UART2 on pins 8 and 10”.",
    ]);
    expect(found.map((w) => w.why).sort()).toEqual([
      "Signals on this pin never reach RDK S100, so MPU-6050 gyro and accelerometer's SCL can't talk to it.",
      "Signals on this pin never reach RDK S100, so MPU-6050 gyro and accelerometer's SDA can't talk to it.",
    ]);
    for (const w of found) {
      expect(w.fix).toBe(
        "Set “40PIN switch (SW6)” to “I2C5 on pins 3 and 5” in the part's settings and slide the switch to match, or remove this wire.",
      );
      oneSentence(w);
    }
    expect(found.flatMap((w) => w.wires).sort()).toEqual([...i2c].sort());
  });

  it("finds the lever among several settings: a wire on PCM0 pin 12 names the PCM0 lever", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const esp = b.add("esp32-devkitc");
    b.wire([esp, "gnd1"], [s100, "pin6"]);
    const w = b.wire([esp, "gpio18"], [s100, "pin12"]);
    const found = ofRule(b.design, "pin-capability");
    expect(found).toHaveLength(1);
    const [p] = found;
    expect(p.what).toBe(
      "PCM0_BCLK (pin 12) on RDK S100 isn't connected while “PCM0 switch (SW6)” is set to “M.2 E Key (Wi-Fi module)”.",
    );
    expect(p.fix).toBe(
      "Set “PCM0 switch (SW6)” to “40PIN (pins 12, 35, 38, 40)” in the part's settings and slide the switch to match, or remove this wire.",
    );
    expect(p.wires).toEqual([w]);
    oneSentence(p);

    // With the lever on the header, the pin is a plain GPIO.
    const h = builder();
    const s = h.add("rdk-s100", { pcm: "header" });
    const e = h.add("esp32-devkitc");
    h.wire([e, "gnd1"], [s, "pin6"]);
    h.wire([e, "gpio18"], [s, "pin12"]);
    expect(ofRule(h.design, "pin-capability")).toEqual([]);
  });

  it("keeps the old copy for a reserved pin no setting connects", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const servo = b.add("sg90");
    b.wire([servo, "signal"], [esp, "gpio6"]);
    const [p] = ofRule(b.design, "pin-capability");
    expect(p.what).toMatch(/is used by the board itself/);
  });
});

// The LD19 LiDAR on an RDK X5, wired as LDROBOT wires it to a Raspberry Pi:
// Tx → the board's UART RX, PWM → a PWM pin (or ground), P5V → 5V, GND → GND.
describe("LD19 LiDAR on an RDK X5", () => {
  function wired() {
    const b = builder();
    const x5 = b.add("rdk-x5");
    const lidar = b.add("ld19-lidar");
    b.wire([lidar, "tx"], [x5, "pin10"]);
    b.wire([lidar, "p5v"], [x5, "pin2"]);
    b.wire([lidar, "gnd"], [x5, "pin6"]);
    return { b, x5, lidar };
  }

  // B62: the datasheet says PWM "must be grounded" when it isn't driven, so a
  // free PWM is a todo with the datasheet's instruction as its fix.
  const GROUND_PWM =
    "Ground PWM if you don't drive it: the LD19 datasheet says it must be grounded.";

  it("asks for PWM to be grounded when only UART RX, 5V and GND are wired", () => {
    const { b, lidar } = wired();
    expect(
      runChecks(b.design).map((w) => [w.rule, w.severity, w.parts, w.what, w.fix]),
    ).toEqual([
      ["unfinished", "todo", [lidar], "LD19 LiDAR still needs: PWM.", GROUND_PWM],
    ]);
  });

  it("puts the grounding step after the other pins' steps", () => {
    const b = builder();
    b.add("rdk-x5");
    const lidar = b.add("ld19-lidar");
    const [w] = runChecks(b.design).filter((x) => x.parts.includes(lidar));
    expect(w.what).toBe("LD19 LiDAR still needs: P5V, GND, Tx, PWM.");
    expect(w.fix).toBe(
      `Wire P5V to a power source, GND to a GND pin and Tx to a board pin. ${GROUND_PWM}`,
    );
  });

  it("gives no warnings with PWM on a PWM pin or on ground", () => {
    const onPwm = wired();
    onPwm.b.wire([onPwm.lidar, "pwm"], [onPwm.x5, "pin32"]);
    expect(runChecks(onPwm.b.design)).toEqual([]);
    const grounded = wired();
    grounded.b.wire([grounded.lidar, "pwm"], [grounded.x5, "pin9"]);
    expect(runChecks(grounded.b.design)).toEqual([]);
  });

  it("fires pin-capability for PWM on a pin without PWM", () => {
    const { b, x5, lidar } = wired();
    const w = b.wire([lidar, "pwm"], [x5, "pin11"]);
    const found = runChecks(b.design);
    expect(found).toHaveLength(1);
    const [p] = found;
    expect(p.rule).toBe("pin-capability");
    expect(p.what).toBe(
      "LD19 LiDAR's PWM is on RDK X5's GPIO17 (pin 11), which isn't a PWM pin.",
    );
    expect(p.wires).toEqual([w]);
  });

  it("fires pin-capability for Tx on a pin that isn't a serial RX", () => {
    const b = builder();
    const x5 = b.add("rdk-x5");
    const lidar = b.add("ld19-lidar");
    const w = b.wire([lidar, "tx"], [x5, "pin11"]);
    b.wire([lidar, "p5v"], [x5, "pin2"]);
    b.wire([lidar, "gnd"], [x5, "pin6"]);
    b.wire([lidar, "pwm"], [x5, "pin9"]); // grounded (B62)
    expect(runChecks(b.design)).toEqual([
      {
        id: `pin-capability:${[`${lidar}:tx`, `${x5}:pin11`].sort().join(",")}`,
        rule: "pin-capability",
        severity: "problem",
        what: "LD19 LiDAR's Tx is on RDK X5's GPIO17 (pin 11), which isn't a serial RX pin.",
        why: "LD19 LiDAR sends serial data on Tx, and GPIO17 (pin 11) can't receive it.",
        fix: "Move the wire to a serial RX pin: UART_RXD (pin 10).",
        parts: [lidar, x5],
        wires: [w],
        estimate: false,
      },
    ]);
  });

  it("is quiet for Tx on the X5's UART RX (pin 10)", () => {
    const { b } = wired();
    expect(ofRule(b.design, "pin-capability")).toEqual([]);
  });

  it("fires voltage-mismatch for a 5 V board driving PWM", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const lidar = b.add("ld19-lidar");
    b.wire([lidar, "p5v"], [uno, "5v"]);
    b.wire([lidar, "gnd"], [uno, "gnd1"]);
    b.wire([lidar, "tx"], [uno, "d0"]);
    b.wire([lidar, "pwm"], [uno, "d9"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["voltage-mismatch"]);
    expect(found[0].what).toContain("D9");
    expect(found[0].what).toContain("PWM");
  });

  it("fits the X5's 500 mA 5V budget alone (300 mA at start-up), but two don't", () => {
    const { b, x5, lidar } = wired();
    const second = b.add("ld19-lidar");
    b.wire([second, "tx"], [x5, "pin8"]);
    b.wire([second, "p5v"], [x5, "pin4"]);
    b.wire([second, "gnd"], [x5, "pin14"]);
    // Both PWMs grounded (B62), so neither gives a todo.
    b.wire([lidar, "pwm"], [x5, "pin9"]);
    b.wire([second, "pwm"], [x5, "pin20"]);
    const found = runChecks(b.design);
    // The X5's header has one serial RX (pin 10), so the second Tx, on
    // UART_TXD (pin 8), is also on a pin that can't receive it.
    expect(found.map((w) => w.rule)).toEqual([
      "too-much-current",
      "pin-capability",
    ]);
    expect(found[0].what).toContain("600");
    expect(found[1].what).toBe(
      "LD19 LiDAR 2's Tx is on RDK X5's UART_TXD (pin 8), which isn't a serial RX pin.",
    );
  });
});

// The ESP32 and ESP32-S3 route a UART to most GPIOs through the GPIO matrix,
// so serial works off the default pins too. ESP32 GPIO34–39 are input-only:
// they can receive serial but never transmit it (R2).
describe("pin-capability: ESP32 serial through the GPIO matrix", () => {
  function adapterOn(board: string, tx: string, rx: string) {
    const b = builder();
    const esp = b.add(board);
    const adapter = b.add("bus-servo-adapter");
    // The adapter's TX takes the board's serial TX; its RX feeds the board's
    // serial RX.
    b.wire([adapter, "tx"], [esp, tx]);
    b.wire([adapter, "rx"], [esp, rx]);
    return b.design;
  }

  it("a bus servo adapter on ESP32 IO18/IO19 gives no serial warning", () => {
    const d = adapterOn("esp32-devkitc", "gpio18", "gpio19");
    expect(ofRule(d, "pin-capability")).toEqual([]);
  });

  it("on the ESP32-S3 GPIO17/18, same", () => {
    const d = adapterOn("esp32-s3-devkitc-1", "gpio17", "gpio18");
    expect(ofRule(d, "pin-capability")).toEqual([]);
  });

  it("an LD19's Tx on ESP32 GPIO34 is fine (input-only RX), but the adapter's TX on input-only IO35 warns: it can't transmit", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const lidar = b.add("ld19-lidar");
    b.wire([lidar, "tx"], [esp, "gpio34"]);
    expect(ofRule(b.design, "pin-capability")).toEqual([]);

    const d = adapterOn("esp32-devkitc", "gpio35", "gpio36");
    const found = ofRule(d, "pin-capability");
    expect(found.map((w) => w.what)).toEqual([
      "ESP32 DevKitC's IO35 is input-only, so it can't drive Bus Servo Adapter (A)'s TX.",
    ]);
  });

  it("a serial fix on an ESP32 suggests the default UART pins first", () => {
    // TX from the board: GPIO34 can't send.
    const tx = ofRule(
      adapterOn("esp32-devkitc", "gpio34", "gpio19"),
      "pin-capability",
    );
    expect(tx.map((w) => w.fix)).toEqual([
      "Move the wire to a serial TX pin, such as TX (GPIO1), IO4, IO13, IO14, IO16 or IO17.",
    ]);
    // RX on the board: an LD19's Tx on a flash pin. Input-only pins have the
    // fewest extra capabilities, so they come next; strapping pins never.
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const lidar = b.add("ld19-lidar");
    b.wire([lidar, "tx"], [esp, "gpio6"]);
    const found = ofRule(b.design, "pin-capability");
    expect(found.map((w) => w.what)).toEqual([
      "CLK (GPIO6) on ESP32 DevKitC is used by the board itself (for example flash memory or reset) — don't connect parts to it.",
    ]);
    const [rx] = found;
    expect(rx.fix).toBe(
      "Move the wire to a serial RX pin, such as RX (GPIO3), IO4, IO34, IO35, SVN (GPIO39) or SVP (GPIO36).",
    );
  });

  it("a serial fix on an ESP32-S3 suggests the default UART pins first", () => {
    // GPIO35 belongs to the N16R8's octal PSRAM.
    const found = ofRule(
      adapterOn("esp32-s3-devkitc-1", "gpio35", "gpio18"),
      "pin-capability",
    );
    expect(found.map((w) => w.what)).toEqual([
      "GPIO35 on ESP32-S3-DevKitC-1 is used by the board itself (for example flash memory or reset) — don't connect parts to it.",
    ]);
    const [p] = found;
    expect(p.fix).toBe(
      "Move the wire to a serial TX pin, such as TX (GPIO43), GPIO11, GPIO12, GPIO13, GPIO14 or GPIO15.",
    );
  });

  // GPIO1/3 (ESP32) and GPIO43/44 (S3) are UART0, wired to the board's
  // USB-UART bridge, so they carry only their fixed direction: TX on the
  // board's TX warns as before routable serial. The what and why below are
  // the texts from the code at 4b20737; the fix now lists routable pins too.
  function swapTexts(d: Design) {
    return ofRule(d, "pin-capability").map(({ what, why, fix }) => ({
      what,
      why,
      fix,
    }));
  }

  it("an LD19's Tx on the ESP32's TX (GPIO1) warns, as before routable serial", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const lidar = b.add("ld19-lidar");
    b.wire([lidar, "tx"], [esp, "gpio1"]);
    expect(swapTexts(b.design)).toEqual([
      {
        what: "LD19 LiDAR's Tx is on ESP32 DevKitC's TX (GPIO1), which isn't a serial RX pin.",
        why: "LD19 LiDAR sends serial data on Tx, and TX (GPIO1) can't receive it.",
        fix: "Move the wire to a serial RX pin, such as RX (GPIO3), IO4, IO34, IO35, SVN (GPIO39) or SVP (GPIO36).",
      },
    ]);
  });

  it("a bus servo adapter with TX and RX swapped on the ESP32's GPIO3/GPIO1 warns twice", () => {
    expect(swapTexts(adapterOn("esp32-devkitc", "gpio3", "gpio1"))).toEqual([
      {
        what: "Bus Servo Adapter (A)'s RX is on ESP32 DevKitC's TX (GPIO1), which isn't a serial RX pin.",
        why: "Bus Servo Adapter (A) sends serial data on RX, and TX (GPIO1) can't receive it.",
        fix: "Move the wire to a serial RX pin, such as IO4, IO13, IO34, IO35, SVN (GPIO39) or SVP (GPIO36).",
      },
      {
        what: "Bus Servo Adapter (A)'s TX is on ESP32 DevKitC's RX (GPIO3), which has no serial TX.",
        why: "Bus Servo Adapter (A) needs serial TX on TX, and RX (GPIO3) can't provide it.",
        fix: "Move the wire to a serial TX pin, such as IO4, IO13, IO14, IO16, IO17 or IO18.",
      },
    ]);
  });

  it("on the ESP32-S3, an LD19's Tx on TX (GPIO43) and a swap on GPIO44/GPIO43 warn", () => {
    const b = builder();
    const esp = b.add("esp32-s3-devkitc-1");
    const lidar = b.add("ld19-lidar");
    b.wire([lidar, "tx"], [esp, "gpio43"]);
    expect(swapTexts(b.design)).toEqual([
      {
        what: "LD19 LiDAR's Tx is on ESP32-S3-DevKitC-1's TX (GPIO43), which isn't a serial RX pin.",
        why: "LD19 LiDAR sends serial data on Tx, and TX (GPIO43) can't receive it.",
        fix: "Move the wire to a serial RX pin, such as RX (GPIO44), GPIO11, GPIO12, GPIO13, GPIO14 or GPIO15.",
      },
    ]);
    expect(
      swapTexts(adapterOn("esp32-s3-devkitc-1", "gpio44", "gpio43")),
    ).toEqual([
      {
        what: "Bus Servo Adapter (A)'s RX is on ESP32-S3-DevKitC-1's TX (GPIO43), which isn't a serial RX pin.",
        why: "Bus Servo Adapter (A) sends serial data on RX, and TX (GPIO43) can't receive it.",
        fix: "Move the wire to a serial RX pin, such as GPIO11, GPIO12, GPIO13, GPIO14, GPIO15 or GPIO16.",
      },
      {
        what: "Bus Servo Adapter (A)'s TX is on ESP32-S3-DevKitC-1's RX (GPIO44), which has no serial TX.",
        why: "Bus Servo Adapter (A) needs serial TX on TX, and RX (GPIO44) can't provide it.",
        fix: "Move the wire to a serial TX pin, such as GPIO11, GPIO12, GPIO13, GPIO14, GPIO15 or GPIO16.",
      },
    ]);
  });

  it("every v1 ESP32 non-serial warning and fix text is unchanged", () => {
    // The obstacle car on an ESP32, with a second Echo on the first one's pin
    // and Trig on an input-only pin. Texts from the code at 4b20737, before
    // routable serial pins.
    const b = builder();
    const pack = b.add("aa-pack-6");
    const esp = b.add("esp32-devkitc");
    const sensor = b.add("hc-sr04");
    const sensor2 = b.add("hc-sr04");
    const driver = b.add("l298n");
    const left = b.add("tt-gear-motor");
    const right = b.add("tt-gear-motor");
    b.wire([pack, "plus"], [driver, "vs"]);
    b.wire([pack, "minus"], [driver, "gnd"]);
    b.wire([pack, "minus"], [esp, "gnd1"]);
    b.wire([esp, "gpio16"], [driver, "in1"]);
    b.wire([esp, "gpio17"], [driver, "in2"]);
    b.wire([esp, "gpio18"], [driver, "in3"]);
    b.wire([esp, "gpio19"], [driver, "in4"]);
    b.wire([driver, "out1"], [left, "m1"]);
    b.wire([driver, "out2"], [left, "m2"]);
    b.wire([driver, "out3"], [right, "m1"]);
    b.wire([driver, "out4"], [right, "m2"]);
    b.wire([sensor, "vcc"], [esp, "5v"]);
    b.wire([sensor, "gnd"], [esp, "gnd2"]);
    b.wire([sensor, "trig"], [esp, "gpio35"]);
    b.wire([sensor, "echo"], [esp, "gpio23"]);
    b.wire([sensor2, "echo"], [esp, "gpio23"]);
    const texts = runChecks(b.design).map(
      ({ rule, severity, what, why, fix, estimate }) => ({
        rule,
        severity,
        what,
        why,
        fix,
        estimate,
      }),
    );
    expect(texts).toEqual([
      {
        rule: "voltage-mismatch",
        severity: "problem",
        what: "HC-SR04 ultrasonic sensor's Echo sends 5 V into ESP32 DevKitC's IO23, which can't take 5 V.",
        why: "Too much voltage can permanently damage IO23, or the whole ESP32 DevKitC.",
        fix: "Put the Logic level shifter (4-channel) between them: Echo → HV1 and LV1 → IO23, with HV on 5 V and LV on 3.3 V.",
        estimate: false,
      },
      {
        rule: "outputs-fighting",
        severity: "problem",
        what: "HC-SR04 ultrasonic sensor's Echo and HC-SR04 ultrasonic sensor 2's Echo are outputs wired together.",
        why: "When one drives the wire high and another drives it low, the signal can't be read and the parts may be damaged.",
        fix: "Give each output its own board pin: move HC-SR04 ultrasonic sensor 2's Echo to IO34 on ESP32 DevKitC.",
        estimate: false,
      },
      {
        rule: "pin-capability",
        severity: "problem",
        what: "ESP32 DevKitC's IO35 is input-only, so it can't drive HC-SR04 ultrasonic sensor's Trig.",
        why: "IO35 can read signals but never send them, so HC-SR04 ultrasonic sensor won't respond.",
        fix: "Move the wire to a pin that can send signals, such as IO4, IO13, IO14, IO25, IO26 or IO27.",
        estimate: false,
      },
      {
        rule: "unfinished",
        severity: "todo",
        what: "HC-SR04 ultrasonic sensor 2 still needs: VCC, GND, Trig.",
        why: "HC-SR04 ultrasonic sensor 2 won't work until these pins are connected.",
        fix: "Wire VCC to a power source, GND to a GND pin and Trig to a board pin.",
        estimate: false,
      },
    ]);
  });
});

describe("warning copy", () => {
  it("keeps every field to one short sentence", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const motor = b.add("tt-gear-motor");
    const hc1 = b.add("hc-sr04");
    const hc2 = b.add("hc-sr04");
    const servo = b.add("sg90");
    const imu = b.add("mpu6050-gy521");
    b.wire([motor, "m1"], [uno, "d5"]);
    b.wire([hc1, "vcc"], [uno, "5v"]);
    b.wire([hc1, "echo"], [esp, "gpio18"]);
    b.wire([hc2, "echo"], [esp, "gpio18"]);
    b.wire([hc2, "trig"], [esp, "gpio34"]);
    b.wire([servo, "signal"], [uno, "d4"]);
    b.wire([imu, "sda"], [uno, "d2"]);
    const all = runChecks(b.design);
    expect(new Set(all.map((w) => w.rule))).toEqual(
      new Set([
        "motor-on-pin",
        "voltage-mismatch",
        "outputs-fighting",
        "unfinished",
        "pin-capability",
      ]),
    );
    for (const w of all) {
      for (const text of [w.what, w.why, w.fix]) {
        expect(text.length).toBeLessThanOrEqual(160);
        expect(text).toMatch(/^[A-Z0-9].*\.$/);
      }
      // A todo about an unwired part has no wires; a problem always has some.
      if (w.severity === "problem") expect(w.wires.length).toBeGreaterThan(0);
      expect(w.parts.length).toBeGreaterThan(0);
    }
  });
});

// B30: the fix for a power-in wired to a reserved pin offers a header supply
// pin, never a port's line. The fixture lists its USB-C VBUS line first, so a
// lookup that forgot to skip port lines would name it.
describe("pin-capability: a reserved pin's fix skips port lines", () => {
  const SRC = "https://example.com/test-fixture";
  const fig = (value: number) => ({ value, source: SRC });
  const base = { category: "Boards" as const, keywords: [], priceUsd: 0, sources: [SRC] };
  const BOARD: PartDef = {
    ...base,
    id: "test-port-first",
    name: "Port-first board",
    description: "Test fixture: a USB-C port before its header pins.",
    pins: [
      portLine("usb", "vbus", "VBUS", "power-out", { volts: fig(5), maxVolts: fig(5), maxCurrentMa: fig(500) }),
      portLine("usb", "gnd", "GND", "ground"),
      { id: "rsv", label: "RSV", kind: "reserved", group: "header", side: "left" },
      { id: "v5", label: "5V", kind: "power-out", group: "header", side: "left", volts: fig(5), maxVolts: fig(5), maxCurrentMa: fig(500) },
      { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
    ],
    ports: [{ id: "usb", label: "USB-C", type: "usb-c" }],
  };
  const SINK: PartDef = {
    ...base,
    id: "test-5v-sink",
    name: "5 V sink",
    category: "Helpers",
    description: "Test fixture: a 5 V input.",
    pins: [
      { id: "vin", label: "VIN", kind: "power-in", group: "header", side: "left", minInVolts: fig(4.5), maxInVolts: fig(5.5), powersPart: true },
      { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
    ],
  };
  beforeAll(() => setTestParts([BOARD, SINK]));
  afterAll(installTestPorts);

  it("names the header 5V pin, not VBUS", () => {
    const b = builder();
    const board = b.add(BOARD.id);
    const sink = b.add(SINK.id);
    b.wire([sink, "vin"], [board, "rsv"]);
    const w = runChecks(b.design).find((x) => x.rule === "pin-capability");
    expect(w?.fix).toBe("Move the wire to 5V.");
  });
});

// A30: one warning per input-only pin, listing every input on it.
describe("pin-capability: several inputs on one input-only pin (A30)", () => {
  it("two parts' inputs on ESP32 GPIO34: one warning naming both", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const drv = b.add("l298n");
    const hc = b.add("hc-sr04");
    b.wire([drv, "in1"], [esp, "gpio34"]);
    b.wire([hc, "trig"], [esp, "gpio34"]);
    const found = ofRule(b.design, "pin-capability");
    expect(found).toHaveLength(1);
    const [w] = found;
    expect(w.what).toBe(
      "ESP32 DevKitC's IO34 is input-only, so it can't drive L298N motor driver's IN1 and HC-SR04 ultrasonic sensor's Trig.",
    );
    expect(w.why).toBe(
      "IO34 can read signals but never send them, so L298N motor driver and HC-SR04 ultrasonic sensor won't respond.",
    );
    expect(w.fix).toMatch(/^Move the wires to pins that can send signals/);
    expect(w.parts.sort()).toEqual([esp, drv, hc].sort());
    expect(w.wires).toHaveLength(2);
  });

  it("inputs that need different things: the fix names each of them (T5)", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const servo = b.add("sg90");
    const adapter = b.add("bus-servo-adapter");
    b.wire([servo, "signal"], [esp, "gpio34"]);
    b.wire([adapter, "tx"], [esp, "gpio34"]);
    const [w] = ofRule(b.design, "pin-capability");
    expect(w.fix).toMatch(
      /^Move the wires to pins that can do PWM and serial TX(, such as|:) /,
    );
  });

  it("the row's probe: L298N IN1 and IN2 on GPIO34 give one warning", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const drv = b.add("l298n");
    b.wire([drv, "in1"], [esp, "gpio34"]);
    b.wire([drv, "in2"], [esp, "gpio34"]);
    expect(
      ofRule(b.design, "pin-capability").map((w) => w.what),
    ).toEqual([
      "ESP32 DevKitC's IO34 is input-only, so it can't drive L298N motor driver's IN1 and L298N motor driver's IN2.",
    ]);
  });
});

// B70: the Nano's A6 and A7 reach only the ADC, so a digital signal on them
// is a problem.
describe("pin-capability: the Nano's analog-only A6/A7 (B70)", () => {
  function nano() {
    const b = builder();
    const board = b.add("arduino-nano");
    return { b, board };
  }

  it("A6 wired to a digital output: one problem", () => {
    const { b, board } = nano();
    const hc = b.add("hc-sr04");
    b.wire([hc, "vcc"], [board, "5v"]);
    b.wire([hc, "gnd"], [board, "gnd1"]);
    b.wire([hc, "trig"], [board, "d2"]);
    const w = b.wire([hc, "echo"], [board, "a6"]);
    const found = runChecks(b.design).filter((x) => x.severity === "problem");
    expect(found).toEqual([
      expect.objectContaining({
        rule: "pin-capability",
        what: "A6 is an analog input only, so it can't read or drive a digital signal.",
        why: "Arduino Nano can only measure a voltage on A6, so HC-SR04 ultrasonic sensor's Echo won't work there.",
        fix: "Move the wire to a digital pin, such as A0, D4, D7, D8, D12 or D13.",
        parts: [board, hc],
        wires: [w],
        estimate: false,
      }),
    ]);
  });

  it("A7 driving an input: the same problem, not 'input-only'", () => {
    const { b, board } = nano();
    const drv = b.add("l298n");
    b.wire([drv, "in1"], [board, "a7"]);
    expect(ofRule(b.design, "pin-capability").map((w) => w.what)).toEqual([
      "A7 is an analog input only, so it can't read or drive a digital signal.",
    ]);
  });

  it("I²C lines on A6/A7 are told the Nano's I²C pins", () => {
    const { b, board } = nano();
    const imu = b.add("mpu6050-gy521");
    b.wire([imu, "vcc"], [board, "5v"]);
    b.wire([imu, "gnd"], [board, "gnd1"]);
    b.wire([imu, "sda"], [board, "a6"]);
    b.wire([imu, "scl"], [board, "a7"]);
    const fix = "Wire SDA → A4 and SCL → A5, the I²C pins on Arduino Nano.";
    expect(
      ofRule(b.design, "pin-capability")
        .map((w) => [w.what, w.fix])
        .sort(),
    ).toEqual([
      ["A6 is an analog input only, so it can't read or drive a digital signal.", fix],
      ["A7 is an analog input only, so it can't read or drive a digital signal.", fix],
    ]);
  });

  it("an analog output on A6 is fine", () => {
    const { b, board } = nano();
    const ir = b.add("tcrt5000");
    b.wire([ir, "ao"], [board, "a6"]);
    expect(ofRule(b.design, "pin-capability")).toEqual([]);
  });

  it("the ESP32's input-only GPIO34 still reads a digital output", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const hc = b.add("hc-sr04");
    b.wire([hc, "echo"], [esp, "gpio34"]);
    expect(ofRule(b.design, "pin-capability")).toEqual([]);
  });
});

// B49: pin-capability tries one choice setting at a time to find the one that
// connects a reserved pin. That is enough while no catalog pin needs two
// settings changed at once (the S100's two SW6 levers switch disjoint pins:
// 3/5/8/10 and 12/35/38/40).
describe("pin-capability: one setting at a time is enough (B49)", () => {
  it("the S100 with a wire on each lever's unconnected pins: each names its own lever", () => {
    const b = builder();
    const s100 = b.add("rdk-s100", { sw: "uart", pcm: "wifi" });
    const esp = b.add("esp32-devkitc");
    b.wire([esp, "gnd1"], [s100, "pin6"]);
    b.wire([esp, "gpio21"], [s100, "pin3"]);
    b.wire([esp, "gpio18"], [s100, "pin12"]);
    expect(
      ofRule(b.design, "pin-capability")
        .map((w) => w.fix)
        .sort(),
    ).toEqual([
      "Set “40PIN switch (SW6)” to “I2C5 on pins 3 and 5” in the part's settings and slide the switch to match, or remove this wire.",
      "Set “PCM0 switch (SW6)” to “40PIN (pins 12, 35, 38, 40)” in the part's settings and slide the switch to match, or remove this wire.",
    ]);
  });

  it("no catalog pin needs two choice settings changed at once to connect", () => {
    for (const def of CATALOG) {
      const choices = (def.settings ?? []).filter((s) => s.type === "choice");
      if (!choices.length) continue;
      // Every combination of the choice settings, the rest at defaults.
      let combos: Record<string, string>[] = [{}];
      for (const s of choices)
        combos = combos.flatMap((c) =>
          s.options.map((o) => ({ ...c, [s.id]: o.value })),
        );
      // A pin missing from a combination isn't connected there either.
      const connects = (values: Record<string, string>, pin: string) => {
        const found = resolvePins(def, values).find((p) => p.id === pin);
        return found !== undefined && found.kind !== "reserved";
      };
      for (const c of combos) {
        for (const pin of resolvePins(def, c)) {
          if (pin.kind !== "reserved") continue;
          if (!combos.some((o) => connects(o, pin.id))) continue;
          const oneAway = choices.some((s) =>
            s.options.some((o) => connects({ ...c, [s.id]: o.value }, pin.id)),
          );
          expect(oneAway, `${def.id} ${pin.id} at ${JSON.stringify(c)}`).toBe(
            true,
          );
        }
      }
    }
  });
});

describe("pin-capability: a floating ESP32 input", () => {
  /** An ESP32 and a button: [esp pin, button pin] wires. */
  function espButton(...wires: [string, string][]) {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const btn = b.add("push-button-6mm");
    for (const [e, p] of wires) b.wire([esp, e], [btn, p]);
    return { b, esp, btn };
  }
  const rules = (d: Design) => runChecks(d).map((w) => w.rule);

  it("GPIO34 and a button to GND: pull-up fix naming a free pin", () => {
    const { b } = espButton(["gpio34", "p1"], ["gnd1", "p3"]);
    expect(rules(b.design)).toEqual(["pin-capability"]);
    const [w] = runChecks(b.design);
    expect(w.severity).toBe("problem");
    expect(w.why).toContain("no internal pull-up or pull-down");
    expect(w.fix).toContain("pull-up");
    expect(w.fix).toContain("INPUT_PULLUP");
    expect(w.fix).toContain("such as IO4,");
    expect(w.fix).toContain("10 kΩ resistor from IO34 to 3V3");
    expect(w.fix).not.toMatch(/IO(34|35|36|39)[,)]/);
  });

  it("names the button once, in both languages", () => {
    const { b } = espButton(["gpio34", "p1"], ["gnd1", "p3"]);
    const [w] = runChecks(b.design);
    expect(w.what).toBe(
      "ESP32 DevKitC's IO34 reads Push button (6x6 mm) with nothing to hold its level.",
    );
    expect(w.why).toBe(
      "IO34 has no internal pull-up or pull-down, so while the button isn't pressed it reads random values.",
    );
    const [zh] = runChecks(b.design, "zh");
    expect(zh.what).toBe("ESP32 DevKitC 的 IO34 读取 Push button (6x6 mm) 时，没有任何东西固定它的电平。");
    expect(zh.why).toBe("IO34 没有内部上拉或下拉，所以按钮没按下时读到的是随机值。");
    const keys = w.id.slice(w.id.indexOf(":") + 1).split(",");
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("names two buttons once each", () => {
    const { b, esp, btn } = espButton(["gpio34", "p1"], ["gnd1", "p3"]);
    const btn2 = b.add("push-button-6mm");
    b.wire([esp, "gpio34"], [btn2, "p2"]);
    b.wire([esp, "gnd2"], [btn2, "p4"]);
    const [w] = runChecks(b.design);
    const names = [btn, btn2].map((id) => b.design.parts.find((p) => p.id === id)!.name);
    expect(w.what).toBe(
      `ESP32 DevKitC's IO34 reads ${names[0]} and ${names[1]} with nothing to hold its level.`,
    );
    const [zh] = runChecks(b.design, "zh");
    expect(zh.what).toBe(
      `ESP32 DevKitC 的 IO34 读取 ${names[0]} 和 ${names[1]} 时，没有任何东西固定它的电平。`,
    );
  });

  it("a relay contact on GPIO34 is called a switch, not a button", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const relay = b.add("relay-module-5v-1ch");
    b.wire([esp, "gpio34"], [relay, "com"]);
    b.wire([esp, "gnd1"], [relay, "no"]);
    const [w] = runChecks(b.design).filter((x) => x.what.includes("hold its level"));
    expect(w.why).toBe(
      "IO34 has no internal pull-up or pull-down, so while the switch is open it reads random values.",
    );
    const [zh] = runChecks(b.design, "zh").filter((x) => x.what.includes("固定它的电平"));
    expect(zh.why).toBe("IO34 没有内部上拉或下拉，所以开关断开时读到的是随机值。");
  });

  it("GPIO35 and a button to 3V3: pull-down fix", () => {
    const { b } = espButton(["gpio35", "p1"], ["3v3", "p3"]);
    expect(rules(b.design)).toEqual(["pin-capability"]);
    const [w] = runChecks(b.design);
    expect(w.fix).toContain("INPUT_PULLDOWN");
    expect(w.fix).toContain("GND");
  });

  it("is quiet on a pin with internal pulls (GPIO32)", () => {
    const { b } = espButton(["gpio32", "p1"], ["gnd1", "p3"]);
    expect(rules(b.design)).toEqual([]);
  });

  it("is quiet when a sensor output also drives the net", () => {
    const { b, esp } = espButton(["gpio34", "p1"], ["gnd1", "p3"]);
    const ir = b.add("tcrt5000");
    b.wire([ir, "do"], [esp, "gpio34"]);
    expect(runChecks(b.design).filter((w) => w.what.includes("hold its level"))).toEqual([]);
  });

  it("is quiet while the far side is unwired", () => {
    const { b } = espButton(["gpio34", "p1"]);
    expect(rules(b.design)).not.toContain("pin-capability");
  });

  it("gives way to switch-short when the button also shorts a supply", () => {
    const { b } = espButton(["gpio34", "p3"], ["3v3", "p1"], ["gnd1", "p3"]);
    expect(rules(b.design)).toEqual(["switch-short"]);
    // IO34 has no pull-up: the fix moves the wire to a pin that has one.
    const [w] = runChecks(b.design);
    expect(w.fix).toBe(
      "Take GND off leg 3, and wire leg 1 to GND instead of 3V3. Then move the wire from IO34 to IO4 and set IO4 to INPUT_PULLUP.",
    );
    const [zh] = runChecks(b.design, "zh");
    expect(zh.fix).toBe(
      "把 GND 从引脚 3 上取下，并把引脚 1 改接到 GND（地），不要接 3V3。然后把导线从 IO34 改接到 IO4，并在代码里把 IO4 设为 INPUT_PULLUP。",
    );
  });

  it("switch-short with no free pull-up pin: the plain button fix", () => {
    const { b, esp } = espButton(["gpio34", "p3"], ["3v3", "p1"], ["gnd1", "p3"]);
    // Every output-capable pin taken.
    const def = CATALOG.find((d) => d.id === "esp32-devkitc")!;
    const servo = b.add("sg90");
    for (const pin of resolvePins(def, {}))
      if (pin.kind === "io" && pin.caps?.includes("out"))
        b.wire([esp, pin.id], [servo, "signal"]);
    const [w] = runChecks(b.design).filter((x) => x.rule === "switch-short");
    expect(w.fix).toBe(
      "Wire one side of the button to a board pin, not straight to 3V3 or GND.",
    );
  });
});

describe("pin-capability: a button to a supply on a pin with no pull-down", () => {
  /** A board and a button: [board pin, button pin] wires. */
  function boardButton(board: string, ...wires: [string, string][]) {
    const b = builder();
    const id = b.add(board);
    const btn = b.add("push-button-6mm");
    for (const [e, p] of wires) b.wire([id, e], [btn, p]);
    return { b, id, btn };
  }
  const notes = (d: Design, lang: "en" | "zh" = "en") =>
    runChecks(d, lang).filter((w) => w.rule === "pin-capability");

  it("Uno D2 to leg 1 and 5V to leg 3: one to-finish note", () => {
    const { b } = boardButton("arduino-uno-r3", ["d2", "p1"], ["5v", "p3"]);
    const all = runChecks(b.design);
    expect(all.map((w) => [w.rule, w.severity])).toEqual([
      ["pin-capability", "todo"],
    ]);
    const [w] = all;
    expect(w.what).toBe("Arduino Uno R3's D2 floats while the button is up.");
    expect(w.why).toBe(
      "Arduino Uno R3's pins have a pull-up but no pull-down, so with the button to 5V, D2 reads random values until it's pressed.",
    );
    expect(w.fix).toBe(
      "Wire the button to GND instead of 5V and set D2 to INPUT_PULLUP, or add a 10 kΩ resistor from D2 to GND.",
    );
    expect(w.wires).toHaveLength(2);
    const [zh] = runChecks(b.design, "zh");
    expect(zh.what).toBe("Arduino Uno R3 的 D2 在按钮没按下时是悬空的。");
    expect(zh.why).toBe(
      "Arduino Uno R3 的引脚有上拉但没有下拉，所以按钮接到 5V 时，D2 在按下之前读到的是随机值。",
    );
    expect(zh.fix).toBe(
      "把按钮改接到 GND（地），不要接 5V，并在代码里把 D2 设为 INPUT_PULLUP；或者在 D2 和 GND 之间加一个 10 kΩ 电阻。",
    );
  });

  it("the Nano's A0 the same way", () => {
    const { b } = boardButton("arduino-nano", ["a0", "p1"], ["5v", "p3"]);
    const all = runChecks(b.design);
    expect(all.map((w) => [w.rule, w.severity])).toEqual([
      ["pin-capability", "todo"],
    ]);
    expect(all[0].fix).toContain("from A0 to GND");
  });

  it("Pico 2 GP15 to 3V3: one note that never offers an internal pull-down", () => {
    const { b } = boardButton("pi-pico-2", ["pin20", "p1"], ["pin36", "p3"]);
    const all = runChecks(b.design);
    expect(all.map((w) => [w.rule, w.severity])).toEqual([
      ["pin-capability", "todo"],
    ]);
    const [w] = all;
    expect(w.what).toBe(
      "Raspberry Pi Pico 2's GP15 (pin 20) floats while the button is up.",
    );
    // The RP2350 has a pull-down, but erratum E9 says it can't hold the pin
    // low on A2 chips: only "8.2 kΩ or less" does, so the usual 10 kΩ isn't
    // offered.
    expect(w.why).toBe(
      "Raspberry Pi Pico 2's pins have a pull-up, but on some chips the pull-down can't hold them low, so GP15 (pin 20) reads random values while the button is up.",
    );
    expect(w.fix).toBe(
      "Wire the button to GND instead of 3V3(OUT) (pin 36) and set GP15 (pin 20) to Pin.PULL_UP, or add a resistor of 8.2 kΩ or less from GP15 (pin 20) to GND.",
    );
    const [zh] = runChecks(b.design, "zh");
    expect(zh.why).toBe(
      "Raspberry Pi Pico 2 的引脚有上拉，但部分芯片的下拉无法把引脚拉低，所以 GP15（20 脚）在按钮没按下时读到的是随机值。",
    );
    expect(zh.fix).toBe(
      "把按钮改接到 GND（地），不要接 3V3(OUT)（36 脚），并在代码里把 GP15（20 脚）设为 Pin.PULL_UP；或者在 GP15（20 脚）和 GND 之间加一个不大于 8.2 kΩ 的电阻。",
    );
    for (const lang of ["en", "zh"] as const)
      for (const x of runChecks(b.design, lang)) {
        expect(x.fix).not.toMatch(/PULL_?DOWN|INPUT_PULLUP|10 kΩ/);
        expect(x.why).not.toMatch(/no pull-down|没有下拉/);
      }
  });

  it("Pico 2 GP15 to VBUS: no pull-down resistor, which would leave 5 V on the pin when pressed", () => {
    const { b } = boardButton("pi-pico-2", ["pin20", "p1"], ["pin40", "p3"]);
    const [w] = notes(b.design);
    expect(w.fix).toBe(
      "Wire the button to GND instead of VBUS (pin 40) and set GP15 (pin 20) to Pin.PULL_UP.",
    );
    expect(notes(b.design, "zh")[0].fix).toBe(
      "把按钮改接到 GND（地），不要接 VBUS（40 脚），并在代码里把 GP15（20 脚）设为 Pin.PULL_UP。",
    );
  });

  it("a relay contact is called a switch", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const relay = b.add("relay-module-5v-1ch");
    b.wire([uno, "d2"], [relay, "com"]);
    b.wire([uno, "5v"], [relay, "no"]);
    const [w] = notes(b.design);
    expect(w.severity).toBe("todo");
    expect(w.what).toBe("Arduino Uno R3's D2 floats while the switch is open.");
    expect(w.why).toBe(
      "Arduino Uno R3's pins have a pull-up but no pull-down, so with the switch to 5V, D2 reads random values until it's closed.",
    );
    expect(w.fix).toBe(
      "Wire the switch to GND instead of 5V and set D2 to INPUT_PULLUP, or add a 10 kΩ resistor from D2 to GND.",
    );
  });

  it("two buttons to 5V on one pin: one note", () => {
    const { b, id } = boardButton("arduino-uno-r3", ["d2", "p1"], ["5v", "p3"]);
    const btn2 = b.add("push-button-6mm");
    b.wire([id, "d2"], [btn2, "p1"]);
    b.wire([id, "5v"], [btn2, "p3"]);
    expect(notes(b.design)).toHaveLength(1);
  });

  it("is quiet with the far side on GND", () => {
    const { b } = boardButton("arduino-uno-r3", ["d2", "p1"], ["gnd1", "p3"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("is quiet while the far side is unwired", () => {
    const { b } = boardButton("arduino-uno-r3", ["d2", "p1"]);
    expect(notes(b.design)).toEqual([]);
  });

  it("gives way to switch-short when the button also shorts 5V to GND", () => {
    const { b } = boardButton(
      "arduino-uno-r3",
      ["d2", "p3"],
      ["5v", "p1"],
      ["gnd1", "p3"],
    );
    expect(runChecks(b.design).map((w) => w.rule)).toEqual(["switch-short"]);
  });

  it("is quiet when a sensor output also drives the pin", () => {
    const { b, id } = boardButton("arduino-uno-r3", ["d2", "p1"], ["5v", "p3"]);
    const ir = b.add("tcrt5000");
    b.wire([ir, "do"], [id, "d2"]);
    expect(notes(b.design)).toEqual([]);
  });

  it("is quiet on a pin with both pulls (ESP32 GPIO32) and on the Nano's A6", () => {
    for (const [board, pin, supply] of [
      ["esp32-devkitc", "gpio32", "3v3"],
      ["arduino-nano", "a6", "5v"],
    ] as const) {
      const { b } = boardButton(board, [pin, "p1"], [supply, "p3"]);
      expect(notes(b.design), `${board} ${pin}`).toEqual([]);
    }
  });

  it("every field stays within 160 characters on every flagged pin and rail", () => {
    let checked = 0;
    for (const board of ["arduino-uno-r3", "arduino-nano", "pi-pico-2"]) {
      const def = CATALOG.find((d) => d.id === board)!;
      const pins = resolvePins(def, {});
      const rails = pins.filter(
        (p) => !p.port && (p.kind === "power-rail" || p.kind === "power-out"),
      );
      for (const io of pins.filter((p) => p.noInternalPullDown))
        for (const rail of rails)
          for (const sw of ["push-button-6mm", "relay-module-5v-1ch"])
            for (const lang of ["en", "zh"] as const) {
              const b = builder();
              const id = b.add(board);
              const s = b.add(sw);
              const [x, y] = sw === "push-button-6mm" ? ["p1", "p3"] : ["com", "no"];
              b.wire([id, io.id], [s, x]);
              b.wire([id, rail.id], [s, y]);
              for (const w of runChecks(b.design, lang).filter(
                (v) => v.rule === "pin-capability",
              )) {
                checked++;
                for (const t of [w.what, w.why, w.fix])
                  expect(t.length, `${board} ${io.id} ${rail.id} ${lang}: ${t}`).toBeLessThanOrEqual(160);
              }
            }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
