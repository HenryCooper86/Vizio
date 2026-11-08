import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { runChecks } from "../checks";
import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PinDef } from "../parts/types";
import { outputsOf, powerBudget, runtimeText } from "./powerBudget";
import type { SupplyBlock } from "./powerBudget";
import { canGiveLine, typicalOverLine } from "./powerCopy";

/** A catalog pin as a part has it at its default settings (plus `settings`). */
function pin(
  type: string,
  id: string,
  settings: Record<string, boolean | number | string> = {},
): PinDef {
  const def = getPart(type)!;
  const p = resolvePins(def, { ...defaultSettings(def), ...settings }).find(
    (x) => x.id === id,
  );
  if (!p) throw new Error(`${type} has no pin ${id}`);
  return p;
}

const typical = (type: string, id: string) =>
  (pin(type, id).typicalMa ?? pin(type, id).drawMa)!.value;
const stall = (type: string, id: string) =>
  (pin(type, id).drawMa ?? pin(type, id).typicalMa)!.value;

/** Every number in a result is finite. */
function allFinite(x: unknown): boolean {
  if (typeof x === "number") return Number.isFinite(x);
  if (Array.isArray(x)) return x.every(allFinite);
  if (x && typeof x === "object") return Object.values(x).every(allFinite);
  return true;
}

function only(blocks: SupplyBlock[]): SupplyBlock {
  expect(blocks).toHaveLength(1);
  return blocks[0];
}

function rounded(minutes: number) {
  return minutes < 60
    ? Math.round(minutes / 5) * 5
    : Math.round(minutes / 10) * 10;
}

describe("powerBudget", () => {
  it("a battery feeding one load", () => {
    const b = builder();
    const bat = b.add("aa-pack-4");
    const hc = b.add("hc-sr04");
    b.wire([bat, "plus"], [hc, "vcc"]);
    b.wire([bat, "minus"], [hc, "gnd"]);
    const block = only(powerBudget(b.design));
    expect(block.supplies).toEqual([bat]);
    expect(block.shared).toBe(false);
    expect(block.loads).toHaveLength(1);
    expect(block.loads[0].part).toBe(hc);
    expect(block.loads[0].typicalMa).toBe(typical("hc-sr04", "vcc"));
    expect(block.loads[0].peakMa).toBe(stall("hc-sr04", "vcc"));
    expect(block.typicalMa).toBe(typical("hc-sr04", "vcc"));
    expect(block.canGiveMa).toBe(pin("aa-pack-4", "plus").maxCurrentMa!.value);
    const cap = Number(defaultSettings(getPart("aa-pack-4")!).capacityMah);
    const frac = pin("aa-pack-4", "plus").usableFraction!.value;
    expect(block.capacityMah).toBe(cap);
    expect(block.usablePct).toBe(Math.round(frac * 100));
    expect(block.runtimeMin).toBe(
      rounded(((cap * frac) / typical("hc-sr04", "vcc")) * 60),
    );
  });

  it("a load via a board's 5V rail", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([bat, "plus"], [uno, "vin"]);
    b.wire([uno, "5v"], [hc, "vcc"]);
    const block = only(powerBudget(b.design));
    const [own, sonar] = block.loads;
    expect(block.loads).toHaveLength(2);
    expect(own.part).toBe(uno);
    expect(own.label).toBe("Arduino Uno R3 VIN");
    expect(own.typicalMa).toBe(typical("arduino-uno-r3", "vin"));
    expect(sonar.label).toBe("HC-SR04 ultrasonic sensor via Arduino Uno R3 5V");
    expect(sonar.typicalMa).toBe(typical("hc-sr04", "vcc"));
    expect(block.typicalMa).toBeCloseTo(
      typical("arduino-uno-r3", "vin") + typical("hc-sr04", "vcc"),
      6,
    );
  });

  it("a load on the Uno's 3.3V is followed through its 5V", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const uno = b.add("arduino-uno-r3");
    const mpu = b.add("mpu6050-gy521");
    b.wire([bat, "plus"], [uno, "vin"]);
    b.wire([uno, "3v3"], [mpu, "vcc"]);
    const block = only(powerBudget(b.design));
    const l = block.loads.find((x) => x.part === mpu)!;
    expect(l.label).toContain("via Arduino Uno R3 3.3V");
    expect(l.typicalMa).toBe(typical("mpu6050-gy521", "vcc"));
  });

  it("motors through an L298N", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const drv = b.add("l298n");
    const left = b.add("tt-gear-motor");
    const right = b.add("tt-gear-motor");
    b.wire([bat, "plus"], [drv, "vs"]);
    b.wire([drv, "out1"], [left, "m1"]);
    b.wire([drv, "out2"], [left, "m2"]);
    b.wire([drv, "out3"], [right, "m1"]);
    b.wire([drv, "out4"], [right, "m2"]);
    const block = only(powerBudget(b.design));
    const motors = block.loads.filter((l) => [left, right].includes(l.part));
    expect(motors).toHaveLength(2);
    expect(motors[0].label).toBe("TT gear motor via L298N motor driver OUT1");
    expect(motors[1].label).toBe("TT gear motor 2 via L298N motor driver OUT3");
    for (const m of motors) {
      expect(m.typicalMa).toBe(typical("tt-gear-motor", "m1"));
      expect(m.peakMa).toBe(stall("tt-gear-motor", "m1"));
    }
    expect(block.peakMa).toBeCloseTo(
      stall("l298n", "vs") + 2 * stall("tt-gear-motor", "m1"),
      6,
    );
  });

  it("motors through a TB6612FNG", () => {
    const b = builder();
    const bat = b.add("aa-pack-4");
    const drv = b.add("tb6612fng");
    const a = b.add("tt-gear-motor");
    const c = b.add("tt-gear-motor");
    b.wire([bat, "plus"], [drv, "vm"]);
    b.wire([drv, "ao1"], [a, "m1"]);
    b.wire([drv, "ao2"], [a, "m2"]);
    b.wire([drv, "bo1"], [c, "m1"]);
    b.wire([drv, "bo2"], [c, "m2"]);
    const block = only(powerBudget(b.design));
    const motors = block.loads.filter((l) => [a, c].includes(l.part));
    expect(motors).toHaveLength(2);
    expect(motors[0].label).toBe(
      "TT gear motor via TB6612FNG motor driver A01",
    );
    expect(motors[1].label).toBe("TT gear motor 2 via TB6612FNG motor driver B01");
    expect(block.loads.some((l) => l.part === drv)).toBe(true);
  });

  it("a motor on both outputs of one channel counts once", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const drv = b.add("l298n");
    const m = b.add("tt-gear-motor");
    b.wire([bat, "plus"], [drv, "vs"]);
    b.wire([drv, "out1"], [m, "m1"]);
    b.wire([drv, "out2"], [m, "m2"]);
    const block = only(powerBudget(b.design));
    expect(block.loads.filter((l) => l.part === m)).toHaveLength(1);
    expect(block.peakMa).toBeCloseTo(
      stall("l298n", "vs") + stall("tt-gear-motor", "m1"),
      6,
    );
  });

  it("a motor drawing from drivers on two supplies counts once", () => {
    const b = builder();
    const p1 = b.add("aa-pack-6");
    const p2 = b.add("aa-pack-6");
    const d1 = b.add("l298n");
    const d2 = b.add("l298n");
    const m = b.add("tt-gear-motor");
    b.wire([p1, "plus"], [d1, "vs"]);
    b.wire([p2, "plus"], [d2, "vs"]);
    b.wire([d1, "out1"], [m, "m1"]);
    b.wire([d2, "out3"], [m, "m2"]);
    const all = powerBudget(b.design).flatMap((x) => x.loads);
    expect(all.filter((l) => l.part === m)).toHaveLength(1);
  });

  it("a load behind an LM2596", () => {
    const b = builder();
    const bat = b.add("lipo-2s");
    const lm = b.add("lm2596");
    const hc = b.add("hc-sr04");
    b.wire([bat, "plus"], [lm, "in_plus"]);
    b.wire([lm, "out_plus"], [hc, "vcc"]);
    const block = only(powerBudget(b.design));
    const eff = pin("lm2596", "out_plus").drawsFrom!.efficiency!.value;
    const vin = pin("lipo-2s", "plus").volts!.value;
    const vout = pin("lm2596", "out_plus").volts!.value;
    const sonar = block.loads.find((l) => l.part === hc)!;
    expect(sonar.label).toBe(
      "HC-SR04 ultrasonic sensor via LM2596 buck converter OUT+",
    );
    expect(
      Math.abs(
        sonar.typicalMa - (typical("hc-sr04", "vcc") * vout) / (vin * eff),
      ),
    ).toBeLessThan(0.01);
    expect(
      Math.abs(sonar.peakMa - (stall("hc-sr04", "vcc") * vout) / (vin * eff)),
    ).toBeLessThan(0.01);
    expect(block.loads.some((l) => l.part === lm)).toBe(true);
  });

  it("an LM2596 whose input has no voltage gives no NaN or Infinity", () => {
    const b = builder();
    const bat = b.add("aa-pack-4");
    const hc1 = b.add("hc-sr04");
    const lm = b.add("lm2596");
    const hc2 = b.add("hc-sr04");
    b.wire([bat, "plus"], [hc1, "vcc"]);
    b.wire([lm, "in_plus"], [hc2, "trig"]);
    b.wire([lm, "out_plus"], [hc2, "vcc"]);
    const blocks = powerBudget(b.design);
    expect(blocks).toHaveLength(1);
    expect(allFinite(blocks)).toBe(true);
    // The converter's input net has no voltage: nothing behind it is a load.
    expect(blocks[0].loads.map((l) => l.part)).toEqual([hc1]);
  });

  it("an LM2596 fed from a USB board's 5V converts with a finite figure", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const lm = b.add("lm2596", { outVolts: 3.3 });
    const hc = b.add("hc-sr04");
    b.wire([uno, "5v"], [lm, "in_plus"]);
    b.wire([lm, "out_plus"], [hc, "vcc"]);
    const blocks = powerBudget(b.design);
    expect(allFinite(blocks)).toBe(true);
    expect(only(blocks).loads.some((l) => l.part === hc)).toBe(true);
  });

  it("two supplies on one net", () => {
    const b = builder();
    const one = b.add("aa-pack-4");
    const two = b.add("aa-pack-6");
    const hc = b.add("hc-sr04");
    b.wire([one, "plus"], [hc, "vcc"]);
    b.wire([two, "plus"], [hc, "vcc"]);
    const block = only(powerBudget(b.design));
    expect(block.shared).toBe(true);
    expect(block.supplies).toEqual([one, two]);
    expect(block.title).toBe(
      `${b.design.parts[0].name} and ${b.design.parts[1].name}`,
    );
    expect(block.canGiveMa).toBeUndefined();
    expect(block.runtimeMin).toBeUndefined();
    expect(block.overPeak).toBe(false);
    expect(block.loads).toHaveLength(1);
  });

  it("no supply", () => {
    const b = builder();
    const hc = b.add("hc-sr04");
    const uno = b.add("arduino-uno-r3", { usb: false });
    b.wire([uno, "5v"], [hc, "vcc"]);
    expect(powerBudget(b.design)).toEqual([]);
    expect(powerBudget(builder().design)).toEqual([]);
  });

  it("a supply with nothing wired", () => {
    const b = builder();
    const bat = b.add("lipo-2s");
    const block = only(powerBudget(b.design));
    expect(block.supplies).toEqual([bat]);
    expect(block.loads).toEqual([]);
    expect(block.typicalMa).toBe(0);
    expect(block.peakMa).toBe(0);
    expect(block.runtimeMin).toBeUndefined();
    expect(block.overPeak).toBe(false);
    expect(block.canGiveMa).toBe(pin("lipo-2s", "plus").maxCurrentMa!.value);
  });

  it("an unpowered part is left out", () => {
    const b = builder();
    const bat = b.add("aa-pack-4");
    const hc1 = b.add("hc-sr04");
    const lm = b.add("lm2596");
    const hc2 = b.add("hc-sr04");
    b.wire([bat, "plus"], [hc1, "vcc"]);
    b.wire([lm, "out_plus"], [hc2, "vcc"]);
    const block = only(powerBudget(b.design));
    expect(block.loads.map((l) => l.part)).toEqual([hc1]);
  });

  it("a USB-powered board is its own supply; fed from a battery it is a load", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([uno, "5v"], [hc, "vcc"]);
    const usb = only(powerBudget(b.design));
    expect(usb.supplies).toEqual([uno]);
    expect(usb.title).toBe(
      "USB (from the computer or a charger): Arduino Uno R3",
    );
    expect(usb.loads[0].label).toBe("Arduino Uno R3 itself");
    expect(usb.loads[1].part).toBe(hc);
    expect(usb.runtimeMin).toBeUndefined();
    expect(usb.canGiveMa).toBeUndefined();

    const c = builder();
    const bat = c.add("aa-pack-6");
    const uno2 = c.add("arduino-uno-r3");
    const hc2 = c.add("hc-sr04");
    c.wire([bat, "plus"], [uno2, "vin"]);
    c.wire([uno2, "5v"], [hc2, "vcc"]);
    const fed = only(powerBudget(c.design));
    expect(fed.supplies).toEqual([bat]);
    expect(fed.loads.map((l) => l.part)).toEqual([uno2, hc2]);
  });

  it("peak over what the pack gives sets overPeak", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const drv = b.add("l298n");
    const m1 = b.add("tt-gear-motor");
    const m2 = b.add("tt-gear-motor");
    b.wire([bat, "plus"], [drv, "vs"]);
    b.wire([drv, "out1"], [m1, "m1"]);
    b.wire([drv, "out3"], [m2, "m1"]);
    const block = only(powerBudget(b.design));
    const budget = pin("aa-pack-6", "plus").maxCurrentMa!.value;
    expect(
      stall("l298n", "vs") + 2 * stall("tt-gear-motor", "m1"),
    ).toBeGreaterThan(budget);
    expect(block.canGiveMa).toBe(budget);
    expect(block.overPeak).toBe(true);
    // Typical use is well inside it.
    expect(block.typicalMa).toBeLessThan(budget);

    const c = builder();
    const bat2 = c.add("aa-pack-6");
    const hc = c.add("hc-sr04");
    c.wire([bat2, "plus"], [hc, "vcc"]);
    expect(only(powerBudget(c.design)).overPeak).toBe(false);
  });

  it("any estimate on the path marks the block estimate", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const uno = b.add("arduino-uno-r3");
    b.wire([bat, "plus"], [uno, "vin"]);
    const block = only(powerBudget(b.design));
    expect(pin("arduino-uno-r3", "vin").typicalMa!.estimate).toBe(true);
    expect(block.loads[0].estimate).toBe(true);
    expect(block.estimate).toBe(true);

    // A sourced load on a sourced pack is not an estimate.
    const hcPin = pin("hc-sr04", "vcc");
    const c = builder();
    const bat2 = c.add("aa-pack-4");
    const hc = c.add("hc-sr04");
    c.wire([bat2, "plus"], [hc, "vcc"]);
    const plain = only(powerBudget(c.design));
    expect(plain.loads[0].estimate).toBe(
      Boolean(hcPin.typicalMa?.estimate || hcPin.drawMa?.estimate),
    );
  });

  it("a wiring loop stops the walk and sets loopNote", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const uno = b.add("arduino-uno-r3");
    const lm = b.add("lm2596", { outVolts: 9 });
    b.wire([bat, "plus"], [uno, "vin"]);
    b.wire([uno, "5v"], [lm, "in_plus"]);
    b.wire([lm, "out_plus"], [uno, "vin"]);
    const block = only(powerBudget(b.design));
    expect(block.loopNote).toBe(true);
    expect(allFinite(block)).toBe(true);
    expect(block.loads.filter((l) => l.part === uno)).toHaveLength(1);
    // And a design with no loop has no note.
    const c = builder();
    const bat2 = c.add("aa-pack-4");
    const hc = c.add("hc-sr04");
    c.wire([bat2, "plus"], [hc, "vcc"]);
    expect(only(powerBudget(c.design)).loopNote).toBe(false);
  });

  it("warnings are unchanged", () => {
    const designs: Design[] = [];
    {
      const b = builder();
      const bat = b.add("aa-pack-6");
      const uno = b.add("arduino-uno-r3");
      const hc = b.add("hc-sr04");
      b.wire([bat, "plus"], [uno, "vin"]);
      b.wire([uno, "5v"], [hc, "vcc"]);
      designs.push(b.design);
    }
    {
      const b = builder();
      const bat = b.add("aa-pack-6");
      const drv = b.add("l298n");
      const m = b.add("tt-gear-motor");
      b.wire([bat, "plus"], [drv, "vs"]);
      b.wire([drv, "out1"], [m, "m1"]);
      designs.push(b.design);
    }
    {
      const b = builder();
      const bat = b.add("lipo-2s");
      const lm = b.add("lm2596");
      const uno = b.add("arduino-uno-r3");
      b.wire([bat, "plus"], [lm, "in_plus"]);
      b.wire([lm, "out_plus"], [uno, "vin"]);
      b.wire([uno, "5v"], [lm, "in_plus"]);
      designs.push(b.design);
    }
    for (const d of designs) {
      const before = runChecks(d);
      const snapshot = JSON.stringify(d);
      powerBudget(d);
      expect(runChecks(d)).toEqual(before);
      expect(JSON.stringify(d)).toBe(snapshot);
    }
  });
});

describe("powerBudget: boards fed through a port are not loops", () => {
  const powerIn = (type: string) => {
    const def = getPart(type)!;
    return resolvePins(def, defaultSettings(def)).find(
      (p) => p.kind === "power-in" && p.port,
    )!;
  };
  const feed = (type: string, kind: string) => {
    const def = getPart(type)!;
    return resolvePins(def, defaultSettings(def)).find(
      (p) => p.kind === kind && p.port && p.typicalMa,
    )!;
  };

  it("an RDK X5 on its power adapter with a camera", () => {
    const b = builder();
    const adapter = b.add("rdk-x5-power-adapter");
    const x5 = b.add("rdk-x5");
    const cam = b.add("rdk-x5-camera-rs800w");
    b.cable([adapter, "usb"], [x5, "usb"]);
    b.cable([cam, "cam"], [x5, "cam1"]);
    const block = only(powerBudget(b.design));
    const board = feed("rdk-x5", "power-rail");
    const camPin = powerIn("rdk-x5-camera-rs800w");
    expect(block.loopNote).toBe(false);
    expect(block.loads).toHaveLength(2);
    const own = block.loads.find((l) => l.part === x5)!;
    expect(own.label).toBe(`RDK X5 ${board.label}`);
    expect(own.label).toContain("USB-C");
    expect(own.typicalMa).toBe(board.typicalMa!.value);
    expect(own.peakMa).toBe(board.drawMa!.value);
    const c = block.loads.find((l) => l.part === cam)!;
    expect(c.label).toContain("via RDK X5 CAM1 3V3");
    expect(c.typicalMa).toBe(camPin.typicalMa!.value);
    expect(block.typicalMa).toBeCloseTo(
      board.typicalMa!.value + camPin.typicalMa!.value,
      6,
    );
    expect(block.peakMa).toBeCloseTo(
      board.drawMa!.value + (camPin.drawMa ?? camPin.typicalMa)!.value,
      6,
    );
  });

  it("a Raspberry Pi 5 on USB-C with a camera", () => {
    const b = builder();
    const adapter = b.add("rdk-x5-power-adapter");
    const pi = b.add("raspberry-pi-5");
    const cam = b.add("pi-camera-module-3");
    b.cable([adapter, "usb"], [pi, "usb"]);
    b.cable([cam, "cam"], [pi, "cam0"]);
    const block = only(powerBudget(b.design));
    const board = feed("raspberry-pi-5", "power-rail");
    expect(block.loopNote).toBe(false);
    const own = block.loads.filter((l) => l.part === pi);
    expect(own).toHaveLength(1);
    expect(own[0].label).toContain("USB-C");
    expect(own[0].typicalMa).toBe(board.typicalMa!.value);
    expect(block.loads.filter((l) => l.part === cam)).toHaveLength(1);
  });

  it("an RDK S100 on a supply in its DC jack", () => {
    const b = builder();
    const supply = b.add("dc-power-supply-12v");
    const s100 = b.add("rdk-s100", { supply: false });
    b.cable([supply, "dc"], [s100, "jack"]);
    const block = only(powerBudget(b.design));
    const jack = feed("rdk-s100", "power-in");
    expect(block.loopNote).toBe(false);
    expect(block.loads).toHaveLength(1);
    expect(block.loads[0].label).toBe(`RDK S100 ${jack.label}`);
    expect(block.loads[0].typicalMa).toBe(jack.typicalMa!.value);
  });
});

describe("runtimeText", () => {
  it("says minutes under an hour, else hours and minutes", () => {
    expect(runtimeText(45)).toBe("about 45 min");
    expect(runtimeText(220)).toBe("about 3 h 40 min");
    expect(runtimeText(60)).toBe("about 1 h");
  });
});

describe("powerBudget: supplies outside the design", () => {
  const boards = ["arduino-uno-r3", "arduino-nano", "esp32-s3-devkitc-1", "esp32-devkitc", "pi-pico-2", "raspberry-pi-5", "rdk-x3-module", "rdk-s100", "rdk-x3", "rdk-x5"];
  const settingOf = (type: string) => getPart(type)!.poweredBySetting!;

  it("each bare setting-powered board has no can-give and no overPeak", () => {
    for (const type of boards) {
      expect(getPart(type)!.poweredBySetting, type).toBeTruthy();
      const b = builder();
      b.add(type, { [settingOf(type)]: true });
      const blocks = powerBudget(b.design);
      for (const block of blocks) {
        expect(block.canGiveMa, type).toBeUndefined();
        expect(block.overPeak, type).toBe(false);
      }
    }
  });

  it("a Pi 5 with a camera has no can-give and no overPeak", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const cam = b.add("pi-camera-module-3");
    b.cable([cam, "cam"], [pi, "cam0"]);
    const block = only(powerBudget(b.design));
    expect(block.canGiveMa).toBeUndefined();
    expect(block.overPeak).toBe(false);
  });

  it("a USB-C-fed RDK X3 is not a loop, with the usb setting on or off", () => {
    for (const usb of [true, false]) {
      const b = builder();
      const adapter = b.add("rdk-x5-power-adapter");
      const x3 = b.add("rdk-x3", { usb });
      b.cable([adapter, "usb"], [x3, "usb"]);
      for (const block of powerBudget(b.design)) expect(block.loopNote).toBe(false);
    }
  });

  it("the S100 camera board's 12 V supply holds the D457, and only that block", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const camBoard = b.add("rdk-s100-camera-board");
    const supply = b.add("dc-power-supply-12v");
    const d457 = b.add("realsense-d457");
    b.cable([camBoard, "j25"], [s100, "j25"]);
    b.cable([supply, "dc"], [camBoard, "jack"]);
    b.cable([d457, "gmsl"], [camBoard, "gmsl1"]);
    const blocks = powerBudget(b.design);
    const holding = blocks.filter((x) => x.loads.some((l) => l.part === d457));
    expect(holding).toHaveLength(1);
    expect(holding[0].supplies).toEqual([supply]);
  });

  it("titles: usb keeps its wording, other settings say own supply", () => {
    const u = builder();
    u.add("arduino-uno-r3");
    expect(only(powerBudget(u.design)).title).toBe("USB (from the computer or a charger): Arduino Uno R3");
    const s = builder();
    s.add("rdk-s100");
    expect(only(powerBudget(s.design)).title).toBe("Its own power supply (not in this design): RDK S100");
  });

  it("two USB boards joined on a rail form one shared block", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    b.wire([uno, "5v"], [esp, "5v"]);
    const blocks = powerBudget(b.design);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].shared).toBe(true);
    expect(blocks[0].supplies.sort()).toEqual([uno, esp].sort());
  });

  it("a USB board fed through a battery-fed board's rail is a load, not a root", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const hc = b.add("hc-sr04");
    b.wire([bat, "plus"], [uno, "vin"]);
    b.wire([bat, "minus"], [uno, "gnd1"]);
    b.wire([uno, "5v"], [esp, "5v"]);
    b.wire([uno, "gnd1"], [esp, "gnd1"]);
    b.wire([uno, "5v"], [hc, "vcc"]);
    b.wire([uno, "gnd1"], [hc, "gnd"]);
    const block = only(powerBudget(b.design));
    expect(block.supplies).toEqual([bat]);
    expect(block.title).not.toContain("USB");
    for (const id of [uno, esp, hc])
      expect(block.loads.filter((l) => l.part === id)).toHaveLength(1);
    expect(block.loads).toHaveLength(3);
    const sum = (f: (t: string, id: string) => number) =>
      f("arduino-uno-r3", "vin") + f("esp32-devkitc", "5v") + f("hc-sr04", "vcc");
    expect(block.typicalMa).toBeCloseTo(sum(typical), 6);
    expect(block.peakMa).toBeCloseTo(sum(stall), 6);
  });

  it("a chain of USB boards under a battery-fed board is one block, each board once", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const s3 = b.add("esp32-s3-devkitc-1");
    b.wire([bat, "plus"], [uno, "vin"]);
    b.wire([bat, "minus"], [uno, "gnd1"]);
    b.wire([uno, "5v"], [esp, "5v"]);
    b.wire([esp, "5v"], [s3, "5v"]);
    const block = only(powerBudget(b.design));
    expect(block.supplies).toEqual([bat]);
    for (const id of [uno, esp, s3])
      expect(block.loads.filter((l) => l.part === id)).toHaveLength(1);
    expect(block.loads).toHaveLength(3);
  });
});

describe("powerBudget: estimates and runtime copy", () => {
  it("canGiveEstimate and the total star follow the estimate flags", () => {
    const b = builder();
    const bat = b.add("aa-pack-6");
    const hc = b.add("hc-sr04");
    b.wire([bat, "plus"], [hc, "vcc"]);
    const block = only(powerBudget(b.design));
    expect(block.canGiveEstimate).toBe(Boolean(pin("aa-pack-6", "plus").maxCurrentMa!.estimate));
  });

  it("canGiveLine says about when the figure is an estimate", () => {
    const base = { canGiveMa: 1000 } as SupplyBlock;
    expect(canGiveLine({ ...base, canGiveEstimate: true })).toBe("Can give about 1,000 mA.");
    expect(canGiveLine({ ...base, canGiveEstimate: false })).toBe("Can give 1,000 mA.");
  });

  it("typical-over line", () => {
    const b = { canGiveMa: 100, typicalMa: 200, peakMa: 300, capacityMah: 100 } as SupplyBlock;
    expect(typicalOverLine(b)).toBe("Even at typical draw this needs more than the pack gives.");
    expect(typicalOverLine({ ...b, capacityMah: undefined })).toBe("Even at typical draw this needs more than the supply gives.");
  });

  it("runtimeText boundaries", () => {
    expect(runtimeText(2)).toBe("under 5 min");
    expect(runtimeText(5)).toBe("about 5 min");
    expect(runtimeText(59.6)).toBe("about 1 h");
  });
});

describe("battery capacity help", () => {
  it("tells makers what to enter for NiMH and alkaline cells", () => {
    const help = getPart("aa-pack-6")!.settings!.find((s) => s.id === "capacityMah")!.help;
    expect(help).toBe(
      "Enter one cell's mAh: cells in series add volts, not mAh. For NiMH, use the rating printed on the cell. Alkaline cells give about 1,700 mAh at a robot's current, much less than printed, so keep 1,700 for them.",
    );
  });
});

describe("outputsOf order", () => {
  const idsOf = (type: string) => {
    const def = getPart(type)!;
    const pins = resolvePins(def, defaultSettings(def));
    return {
      got: outputsOf({ pins } as unknown as Parameters<typeof outputsOf>[0]).map((p) => p.id),
      old: pins
        .filter((p) => ["power-out", "power-rail", "motor-out"].includes(p.kind))
        .map((p) => p.id),
    };
  };

  it("keeps the part definition's order for boards without motor outputs", () => {
    for (const type of ["raspberry-pi-5", "pi-pico-2", "rdk-x5", "rdk-s100", "rdk-s100-camera-board"]) {
      const { got, old } = idsOf(type);
      expect(got.length).toBeGreaterThan(0);
      expect(got).toEqual(old);
    }
  });

  it("keeps the Pi 5 output order of the definition", () => {
    expect(idsOf("raspberry-pi-5").got).toEqual([
      "pin1", "pin2", "pin4", "pin17", "usb-vbus", "cam0-3v3", "cam1-3v3",
    ]);
  });

  it("orders only motor outputs by label", () => {
    const { got } = idsOf("tb6612fng");
    const motors = got.filter((id) => /^[ab]o/.test(id));
    expect(motors).toEqual(["ao1", "ao2", "bo1", "bo2"]);
  });
});
