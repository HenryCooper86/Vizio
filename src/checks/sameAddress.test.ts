// Two I²C parts at one address (R218): the warning, each way out of it, what
// stays quiet, and the same addresses in the simulator, the sketch, the
// starter program and the Python helpers.

import { describe, expect, it } from "vitest";
import { applyPlan } from "./sameAddress.testing";
import { runChecks } from ".";
import { builder } from "./testing";
import { CATALOG, getPart } from "../parts/catalog";
import { hexAddress, i2cAddress, settingAddresses } from "../parts/i2c";
import { defaultSettings, resolvePins } from "../parts/types";
import { starterProgram } from "../program/starterProgram";
import { consoleSketch } from "../sim/arduinoSketch";
import { createShell } from "../sim/console";
import { simModel } from "../sim/model";
import { BH1750_ADDRESS, BH1750_ADDRESS_HIGH } from "../sim/devices/bh1750Math";
import { CLIMATE_ADDRESSES } from "../sim/devices/bme280Math";
import { BNO085_ADDRESS, BNO085_ADDRESS_HIGH } from "../sim/devices/bno085Math";
import { DS3231_ADDRESS } from "../sim/devices/ds3231Math";
import { PCA9685_ADDRESS } from "../sim/devices/pca9685Math";
import { VL53L0X_ADDRESS } from "../sim/devices/vl53l0xMath";
import { OLED_SCREENS } from "../sim/oledScreens";
import type { Design } from "../design/types";

type B = ReturnType<typeof builder>;
const BUS = { uno: ["arduino-uno-r3", "5v", "gnd3", "a4", "a5"], pico: ["pi-pico-2", "pin36", "pin3", "pin6", "pin7"], pi: ["raspberry-pi-5", "pin1", "pin6", "pin3", "pin5"], x5: ["rdk-x5", "pin1", "pin6", "pin3", "pin5"] } as const;
const line = (type: string, cap: "i2c-sda" | "i2c-scl") => resolvePins(getPart(type)!, defaultSettings(getPart(type)!)).find((p) => p.needs?.includes(cap))!.id;
/** A part on a board's bus, fed and grounded. */
function on(b: B, host: keyof typeof BUS, board: string, type: string, settings = {}) {
  const [, plus, gnd, sda, scl] = BUS[host];
  const id = b.add(type, settings);
  const pins = resolvePins(getPart(type)!, { ...defaultSettings(getPart(type)!), ...settings });
  const feed = pins.find((p) => p.kind === "power-in" && !p.cellOnly);
  if (feed) b.wire([id, feed.id], [board, plus]);
  b.wire([id, pins.find((p) => p.kind === "ground")!.id], [board, gnd]);
  b.wire([id, line(type, "i2c-sda")], [board, sda]);
  b.wire([id, line(type, "i2c-scl")], [board, scl]);
  return id;
}
function pair(host: keyof typeof BUS, type: string, second = {}, other = type) {
  const b = builder();
  const board = b.add(BUS[host][0]);
  const one = on(b, host, board, type);
  const two = on(b, host, board, other, second);
  return { b, board, one, two };
}
const clash = (d: Design) => runChecks(d).filter((w) => w.id.startsWith("outputs-fighting") && w.what.includes("address"));

describe("the catalog's I²C facts", () => {
  it("every part with an SDA line says its address, from one of its own sources, and nothing else does", () => {
    for (const def of CATALOG) {
      const onBus = def.category !== "Boards" && resolvePins(def, defaultSettings(def)).some((p) => p.needs?.includes("i2c-sda"));
      expect(!!def.i2c, def.id).toBe(onBus);
      if (!def.i2c) continue;
      expect(def.sources, def.id).toContain(def.i2c.source);
      expect(def.i2c.address, def.id).toBeGreaterThanOrEqual(0x08);
      expect(def.i2c.address, def.id).toBeLessThanOrEqual(0x77);
      const offered = settingAddresses(def);
      expect(offered.length > 0, def.id).toBe(!!def.i2c.chosen);
      expect(new Set(offered).size).toBe(offered.length);
      if (offered.length) expect(offered[0], def.id).toBe(def.i2c.address);
      // The address changes nothing about the pins.
      const usual = resolvePins(def, defaultSettings(def));
      for (const a of offered) expect(resolvePins(def, { ...defaultSettings(def), address: hexAddress(a) }), def.id).toEqual(usual);
    }
  });

  it("are the simulator's own", () => {
    const at = (type: string, level: "low" | "high" | null = null) => i2cAddress(getPart(type)!, undefined, () => level);
    expect([at("bh1750"), at("bh1750", "high")]).toEqual([BH1750_ADDRESS, BH1750_ADDRESS_HIGH]);
    expect([at("bme280"), at("bme280", "low")]).toEqual([...CLIMATE_ADDRESSES]);
    expect([at("bno085"), at("bno085", "high")]).toEqual([BNO085_ADDRESS, BNO085_ADDRESS_HIGH]);
    expect([at("ds3231"), at("pca9685"), at("vl53l0x")]).toEqual([DS3231_ADDRESS, PCA9685_ADDRESS, VL53L0X_ADDRESS]);
    for (const [type, screen] of Object.entries(OLED_SCREENS)) expect(at(type), type).toBe(screen.address);
  });
});

describe("two parts at one address", () => {
  it("is one problem that names both, their address and their bus wires", () => {
    const { b, one, two } = pair("uno", "mpu6050-gy521");
    const found = runChecks(b.design);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ rule: "outputs-fighting", severity: "problem", parts: [one, two] });
    expect(found[0].what).toContain("0x68");
    expect(found[0].wires).toHaveLength(4);
  });

  it("catches two different parts at one address", () => {
    const { b } = pair("uno", "ds3231", {}, "mpu6050-gy521");
    expect(clash(b.design)[0].fix).toContain("0x69");
  });

  it("says how to free one, whatever the part", () => {
    const says: Record<string, RegExp> = {
      "mpu6050-gy521": /AD0.*0x69/, bme280: /SD[OI].*0x76/, bno085: /DI.*0x4B/, bh1750: /ADDR.*0x5C/,
      pca9685: /Solder.*0x41/, "ssd1306-oled-i2c": /answers at 0x3D/, vl53l0x: /SHDN|XSHUT/, ds3231: /Keep one/,
    };
    for (const [type, words] of Object.entries(says)) {
      const [w, ...rest] = clash(pair("uno", type).b.design);
      expect(rest, type).toEqual([]);
      expect(w.fix, type).toMatch(words);
      expect(Math.max(w.what.length, w.why.length, w.fix.length), type).toBeLessThanOrEqual(160);
    }
  });

  it("offers the RDK X5's other bus for a part whose address can't move", () => {
    expect(clash(pair("x5", "ds3231").b.design)[0].fix).toMatch(/another I²C bus.*27.*28/);
  });

  it("is gone once the fix is made: the address pin, or the address on the card", () => {
    const { b, board, two } = pair("uno", "mpu6050-gy521");
    b.wire([two, "ad0"], [board, "3v3"]);
    expect(runChecks(b.design)).toEqual([]);
    for (const [type, address] of [["pca9685", "0x41"], ["ssd1306-oled-i2c", "0x3D"], ["ht16k33-alphanumeric", "0x71"], ["lcd-1602-i2c", "0x26"]]) {
      expect(clash(pair("uno", type, { address }).b.design), type).toEqual([]);
    }
  });

  it("says to take the wire off when both address pins are held", () => {
    const { b, board, one, two } = pair("uno", "mpu6050-gy521");
    for (const id of [one, two]) b.wire([id, "ad0"], [board, "3v3"]);
    expect(clash(b.design)[0].fix).toMatch(/Take the wire off.*0x68/);
  });

  it("stays quiet on two buses, and when the code picks the address or wakes the parts one at a time", () => {
    const { b, board, two } = pair("uno", "mpu6050-gy521");
    b.wire([two, "ad0"], [board, "d4"]);
    expect(clash(b.design)).toEqual([]);
    const v = pair("uno", "vl53l0x");
    v.b.wire([v.one, "shdn"], [v.board, "d4"]);
    expect(clash(v.b.design)).toEqual([]); // one can be held off while the other moves
    const x = builder();
    const x5 = x.add("rdk-x5");
    on(x, "x5", x5, "ds3231");
    const far = x.add("ds3231");
    x.wire([far, "vin"], [x5, "pin17"]);
    x.wire([far, "gnd"], [x5, "pin9"]);
    x.wire([far, "sda"], [x5, "pin27"]);
    x.wire([far, "scl"], [x5, "pin28"]);
    expect(clash(x.design)).toEqual([]);
  });

  it("sees through a level shifter's channels", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    on(b, "pi", pi, "ds3231");
    const sh = b.add(CATALOG.find((p) => resolvePins(p, defaultSettings(p)).some((q) => q.kind === "shifted"))!.id);
    const far = b.add("ds3231");
    b.wire([sh, "lv1"], [pi, "pin3"]);
    b.wire([sh, "lv2"], [pi, "pin5"]);
    b.wire([sh, "hv1"], [far, "sda"]);
    b.wire([sh, "hv2"], [far, "scl"]);
    expect(clash(b.design)).toHaveLength(1);
  });
});

describe("Connect it for me and a second part at the same address", () => {
  it("moves the second one, and never wires half a bus", () => {
    for (const host of ["uno", "pico", "pi", "x5"] as const) {
      for (const def of CATALOG.filter((p) => p.i2c)) {
        const b = builder();
        const board = b.add(BUS[host][0]);
        on(b, host, board, def.id);
        const two = b.add(def.id);
        const before = new Set(runChecks(b.design).map((w) => w.id));
        const after = applyPlan(b.design, two, board);
        const lines = after.wires.filter((w) => [w.a, w.b].some((e) => e.part === two && [line(def.id, "i2c-sda"), line(def.id, "i2c-scl")].includes(e.pin))).length;
        expect([0, 2], `${def.id} on ${host}`).toContain(lines);
        expect(runChecks(after).filter((w) => w.severity === "problem" && !before.has(w.id)).map((w) => w.what), `${def.id} on ${host}`).toEqual([]);
        if (def.i2c!.pin || def.i2c!.heldOffBy) expect(lines, `${def.id} on ${host}`).toBe(2);
      }
    }
  });
});

describe("two parts at two addresses run", () => {
  const second: [string, Record<string, string>, string?][] = [
    ["mpu6050-gy521", {}, "ad0"], ["bh1750", {}, "addr"], ["bno085", {}, "di"], ["bme280", {}, "sdo"],
    ["pca9685", { address: "0x41" }], ["ssd1306-oled-i2c", { address: "0x3D" }], ["sh1106-oled-i2c", { address: "0x3D" }], ["lcd-1602-i2c", { address: "0x3F" }], ["ht16k33-alphanumeric", { address: "0x71" }],
  ];
  /** The two parts, the second moved, its address and the usual one. */
  const moved = (host: keyof typeof BUS, [type, settings, pin]: (typeof second)[number]) => {
    const p = pair(host, type, settings);
    const f = getPart(type)!.i2c!;
    const [, plus, gnd] = BUS[host];
    if (pin) p.b.wire([p.two, pin], [p.board, f.pin!.when === "low" ? gnd : type === "mpu6050-gy521" && host === "uno" ? "3v3" : plus]); // AD0 takes no 5 V
    return { ...p, d: { ...p.b.design, name: "Two" }, usual: f.address, other: pin ? f.pin!.address : Number(settings.address) };
  };
  const has = (code: string, a: number) => new RegExp(`\\b0x0*${a.toString(16)}\\b`, "i").test(code);

  it("in the simulator, each at its own address", () => {
    for (const s of second) {
      const { d, board, one, two, usual, other } = moved("uno", s);
      const m = simModel(d, runChecks(d), board);
      expect(m.i2cScan().sort((a, b) => a - b), s[0]).toEqual([usual, other].sort((a, b) => a - b));
      expect([usual, other].map((a) => m.devices.find((x) => x.device === m.i2cDevice(a))?.part.id), s[0]).toEqual([one, two]);
    }
  });

  it("in the Serial Monitor's sketch and in the starter programs", () => {
    for (const s of second.filter(([type]) => type !== "pca9685")) {
      const uno = moved("uno", s);
      const sketch = consoleSketch(uno.d, uno.board, "en")!.code;
      expect(has(sketch, uno.other), `${s[0]} sketch`).toBe(true); // a library may know the usual one by itself
      for (const host of ["uno", "pico", "pi"] as const) {
        const p = moved(host, s);
        if (runChecks(p.d).some((w) => w.severity === "problem")) {
          // Not the address: a 5 V display on a 3.3 V board, or two displays past the Pi's 3.3 V pin's current.
          expect(clash(p.d)).toEqual([]);
          expect(host, s[0]).not.toBe("uno");
          continue;
        }
        const made = starterProgram(p.d, p.board, "en")!;
        expect([has(made.code, p.usual), has(made.code, p.other)], `${s[0]} on ${host}`).toEqual([true, true]);
      }
    }
  });

  it("two servo drivers each turn their own servo, in the console and in a program", () => {
    for (const host of ["uno", "pico"] as const) {
      const { b, board, one, two } = pair(host, "pca9685", { address: "0x41" });
      const pack = b.add("aa-pack-4", { cells: "nimh" });
      b.wire([pack, "minus"], [one, "gnd"]);
      const servos = [one, two].map((driver) => {
        const s = b.add("sg90");
        b.wire([driver, "pwm3"], [s, "signal"]);
        b.wire([pack, "plus"], [s, "vplus"]);
        b.wire([pack, "minus"], [s, "gnd"]);
        return s;
      });
      const d = { ...b.design, name: "Two drivers" };
      expect(runChecks(d).filter((w) => w.severity === "problem")).toEqual([]);
      const program = starterProgram(d, board, "en")!.code;
      expect([has(program, 0x40), has(program, 0x41)], host).toEqual([true, true]);
      // Every function the program calls for a driver is in it.
      for (const f of new Set(program.match(/\bpca\w*(?=\()/g) ?? [])) expect(program, f).toContain(`void ${f}(`);
      const m = simModel(d, runChecks(d), board);
      const shell = createShell(m, d, "en")!;
      expect(shell.code!, host).toContain(host === "uno" ? "pca41Servo(3, " : "def servo_driver(channel, angle, address=0x40):");
      const angle = (id: string) => {
        const v = m.devices.find((x) => x.part.id === id)!.device!.visual(m.now());
        return v.kind === "servo" ? Math.round(v.angle) : NaN;
      };
      for (const line of host === "uno" ? ["servo1 30", "servo2 150"] : ["servo_driver(3, 30)", "servo_driver(3, 150, 0x41)"]) shell.run(line);
      expect(servos.map(angle), `${host}: ${shell.run("help").join(" | ")}`).toEqual([30, 150]);
    }
  });

  it("in the shell: a command reaches its own part", () => {
    const { d, board, one, two } = moved("uno", second[0]);
    const m = simModel(d, runChecks(d), board);
    const shell = createShell(m, d, "en")!;
    for (const [part, degrees] of [[one, -60], [two, 60]] as const) m.devices.find((x) => x.part.id === part)!.device!.setScene("pitch", degrees);
    expect(shell.run("read imu1")).not.toEqual(shell.run("read imu2"));
  });

  it("a program picks two addresses when board pins hold both address pins", () => {
    const { b, board, one, two } = pair("pico", "mpu6050-gy521");
    b.wire([one, "ad0"], [board, "pin14"]);
    b.wire([two, "ad0"], [board, "pin15"]);
    const code = starterProgram({ ...b.design, name: "Held" }, board, "en")!.code;
    expect([has(code, 0x68), has(code, 0x69)]).toEqual([true, true]);
  });
});

it("an address reads as makers print it", () => {
  expect([hexAddress(0x68), hexAddress(8)]).toEqual(["0x68", "0x08"]);
});
