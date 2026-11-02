import { describe, expect, it } from "vitest";
import { addPart, addWire, renamePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { runChecks } from "./index";
import type { Warning } from "./types";

// Small builder over the design commands so each test reads as a wiring list.
function builder() {
  let d: Design = newDesign();
  const at = { x: 0, y: 0 };
  return {
    add(
      type: string,
      settings: Record<string, boolean | number | string> = {},
    ) {
      const r = addPart(d, type, at);
      d = r.design;
      for (const [k, v] of Object.entries(settings)) {
        const next = setSetting(d, r.partId, k, v);
        if (
          next === d &&
          d.parts.find((p) => p.id === r.partId)!.settings[k] !== v
        ) {
          throw new Error(`setting ${k}=${String(v)} rejected`);
        }
        d = next;
      }
      return r.partId;
    },
    wire(a: [string, string], b: [string, string]) {
      const r = addWire(
        d,
        { part: a[0], pin: a[1] },
        { part: b[0], pin: b[1] },
      );
      if (!r.wireId)
        throw new Error(`wire ${a.join(":")} → ${b.join(":")} rejected`);
      d = r.design;
      return r.wireId;
    },
    rename(partId: string, name: string) {
      d = renamePart(d, partId, name);
    },
    get design() {
      return d;
    },
  };
}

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
    // Rule order: motor-on-pin (1) before pin-capability (8).
    expect(first.map((w) => w.rule)).toEqual([
      "motor-on-pin",
      "pin-capability",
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

  it("is quiet for Echo into an Uno pin", () => {
    const { b, uno, hc } = hcOnUno();
    b.wire([hc, "echo"], [uno, "d12"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([]);
  });

  it("fires for a 5 V supply pin on an ESP32 pin", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    b.wire([uno, "5v"], [esp, "gpio18"]);
    const [v] = ofRule(b.design, "voltage-mismatch");
    expect(v.what).toContain("5V");
    expect(v.what).toContain("IO18");
    expect(v.fix).toContain("level shifter");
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
        "pin-capability",
      ]),
    );
    for (const w of all) {
      for (const text of [w.what, w.why, w.fix]) {
        expect(text.length).toBeLessThanOrEqual(160);
        expect(text).toMatch(/^[A-Z0-9].*\.$/);
      }
      expect(w.wires.length).toBeGreaterThan(0);
      expect(w.parts.length).toBeGreaterThan(0);
    }
  });
});
