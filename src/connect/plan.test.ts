import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { blocks } from "../checks/ready";
import { warningId } from "../checks/rules/shared";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design, PinRef } from "../design/types";
import { CATALOG, getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { DRIVER_CHANNELS, MOTOR_WINDINGS } from "./channels";
import { canConnect, planConnection, type ConnectPlan } from "./plan";

/** A design with the given part types placed in order; returns their ids by type (the last of a type wins). */
function design(...types: string[]): { d: Design; id: Record<string, string>; ids: string[] } {
  let d = newDesign("test");
  const id: Record<string, string> = {};
  const ids: string[] = [];
  types.forEach((type, i) => {
    const r = addPart(d, type, { x: i * 320, y: 0 });
    d = r.design;
    id[type] = r.partId!;
    ids.push(r.partId!);
  });
  return { d, id, ids };
}

const pinsOf = (d: Design, partId: string) => {
  const p = d.parts.find((x) => x.id === partId)!;
  return resolvePins(getPart(p.type)!, p.settings);
};
const pin = (d: Design, ref: PinRef) => pinsOf(d, ref.part).find((p) => p.id === ref.pin)!;
/** "vcc>5v" for each planned wire: the part's pin id and the far pin's id. */
const wired = (plan: ConnectPlan) => plan.wires.map((w) => `${w.from.pin}>${w.to.pin}`);
const ok = (r: ReturnType<typeof planConnection>): ConnectPlan => {
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r;
};

describe("the channel tables", () => {
  it("name real driver outputs, each once", () => {
    for (const [type, table] of Object.entries(DRIVER_CHANNELS)) {
      const def = getPart(type);
      expect(def, type).toBeDefined();
      const pins = resolvePins(def!, {});
      const outs = pins.filter((p) => p.kind === "motor-out").map((p) => p.id).sort();
      expect(table.channels.flat().slice().sort(), type).toEqual(outs);
    }
  });
  it("name real motor terminals, each once", () => {
    for (const [type, table] of Object.entries(MOTOR_WINDINGS)) {
      const def = getPart(type);
      expect(def, type).toBeDefined();
      const terminals = resolvePins(def!, {}).filter((p) => p.kind === "motor-in").map((p) => p.id).sort();
      expect(table.windings.flat().slice().sort(), type).toEqual(terminals);
    }
  });
  it("cover every catalog part with driver outputs or motor terminals", () => {
    for (const def of CATALOG) {
      const pins = resolvePins(def, {});
      if (pins.some((p) => p.kind === "motor-out")) expect(Object.keys(DRIVER_CHANNELS), def.id).toContain(def.id);
      if (pins.some((p) => p.kind === "motor-in")) expect(Object.keys(MOTOR_WINDINGS), def.id).toContain(def.id);
    }
  });
});

describe("planConnection, every part on every board", () => {
  const boards = CATALOG.filter((p) => p.category === "Boards");
  const parts = CATALOG.filter((p) => p.category !== "Boards" && p.category !== "Power");
  // A battery and one driver of each kind, so supplies and motors have somewhere to go.
  const extras = ["aa-pack-4", "lipo-3s", "l298n", "a4988"];

  for (const board of boards) {
    it(`never plans what a check would warn about (${board.id})`, () => {
      for (const part of parts) {
        for (const withExtras of [false, true]) {
          const { d, id } = design(board.id, ...(withExtras ? extras : []), part.id);
          const partId = id[part.id];
          const before = new Set(runChecks(d).map((w) => w.id));
          const result = planConnection(d, partId);
          const name = `${part.id} on ${board.id}${withExtras ? " with extras" : ""}`;
          if (!result.ok) {
            expect(["cables", "between", "done"], name).toContain(result.reason);
            continue;
          }
          // The design that went in is untouched.
          expect(d.wires, name).toHaveLength(0);
          // Every planned wire is in the plan's design, and is the part's own unless it joins grounds.
          expect(result.design.wires.map((w) => w.id), name).toEqual(result.wires.map((w) => w.id));
          for (const w of result.wires) {
            if (w.bridge) {
              expect(pin(result.design, w.from).kind, name).toBe("ground");
              expect(pin(result.design, w.to).kind, name).toBe("ground");
            } else expect(w.from.part, name).toBe(partId);
          }
          // The checks say nothing they did not say before, apart from the part's own to-finish note.
          const after = runChecks(result.design);
          const fresh = after.filter((w) => !before.has(w.id) && w.id !== warningId("unfinished", [partId]) && w.rule !== "short-runtime");
          expect(fresh.map((w) => `${w.rule}: ${w.what}`), name).toEqual([]);
          // "Complete" means what it says.
          const said = after.filter((w) => blocks(w) && w.parts.includes(partId));
          expect(result.complete, name).toBe(result.left.length === 0 && said.length === 0);
          // A pin is wired or left, never both, and nothing is left without a reason.
          for (const l of result.left) {
            expect(result.wires.some((w) => !w.bridge && w.from.pin === l.pin), name).toBe(false);
            if (l.why === "check") expect(l.turnedDown, name).not.toBeNull();
          }
        }
      }
    });
  }
});

describe("planConnection, the choices it makes", () => {
  it("wires an HC-SR04 to an Uno completely", () => {
    const { d, id } = design("arduino-uno-r3", "hc-sr04");
    const plan = ok(planConnection(d, id["hc-sr04"]));
    expect(plan.complete).toBe(true);
    expect(wired(plan)).toEqual(["gnd>gnd3", "vcc>5v", "trig>d2", "echo>d4"]);
    expect(plan.board).toBe(id["arduino-uno-r3"]);
  });

  it("leaves the HC-SR04's 5 V Echo off a 3.3 V board, with the voltage check's words", () => {
    const { d, id } = design("esp32-devkitc", "hc-sr04");
    const plan = ok(planConnection(d, id["hc-sr04"]));
    expect(plan.complete).toBe(false);
    expect(plan.wires.map((w) => w.from.pin)).toEqual(["gnd", "vcc", "trig"]);
    expect(plan.left).toHaveLength(1);
    expect(plan.left[0]).toMatchObject({ pin: "echo", why: "check" });
    expect(plan.left[0].turnedDown?.rule).toBe("voltage-mismatch");
  });

  it("powers a part at the board's own logic level when it can", () => {
    const { d, id } = design("esp32-devkitc", "mpu6050-gy521");
    const plan = ok(planConnection(d, id["mpu6050-gy521"]));
    expect(plan.complete).toBe(true);
    expect(wired(plan)).toContain("vcc>3v3");
    expect(wired(plan)).toEqual(expect.arrayContaining(["scl>gpio22", "sda>gpio21"]));
  });

  it("does not run a servo from a board pin that cannot give its current, and says which check", () => {
    const { d, id } = design("arduino-uno-r3", "sg90");
    const plan = ok(planConnection(d, id.sg90));
    expect(wired(plan)).toEqual(["gnd>gnd3", "signal>d3"]);
    expect(plan.left).toEqual([expect.objectContaining({ pin: "vplus", why: "check" })]);
    expect(plan.left[0].turnedDown?.rule).toBe("too-much-current");
  });

  it("takes a battery that is there, and joins its ground to the board's", () => {
    const { d, id } = design("arduino-uno-r3", "aa-pack-4", "sg90");
    const plan = ok(planConnection(d, id.sg90));
    expect(plan.complete).toBe(true);
    const power = plan.wires.find((w) => w.from.pin === "vplus")!;
    expect(power.to).toEqual({ part: id["aa-pack-4"], pin: "plus" });
    const bridge = plan.wires.filter((w) => w.bridge);
    expect(bridge).toHaveLength(1);
    expect(bridge[0].from).toEqual({ part: id["aa-pack-4"], pin: "minus" });
    expect(bridge[0].to.part).toBe(id["arduino-uno-r3"]);
  });

  it("adds no second ground wire when the battery's ground is already the board's", () => {
    const { d, id } = design("arduino-uno-r3", "aa-pack-4", "sg90");
    const joined = addWire(d, { part: id["aa-pack-4"], pin: "minus" }, { part: id["arduino-uno-r3"], pin: "gnd2" }).design;
    const plan = ok(planConnection(joined, id.sg90));
    expect(plan.complete).toBe(true);
    expect(plan.wires.some((w) => w.bridge)).toBe(false);
  });

  it("never feeds a driver's motor supply from a board rail", () => {
    const { d, id } = design("arduino-uno-r3", "tb6612fng");
    const plan = ok(planConnection(d, id.tb6612fng));
    expect(plan.left).toEqual([{ pin: "vm", why: "load-supply", turnedDown: null }]);
    expect(wired(plan)).toContain("vcc>5v");
    const withBattery = design("arduino-uno-r3", "aa-pack-4", "tb6612fng");
    const second = ok(planConnection(withBattery.d, withBattery.id.tb6612fng));
    expect(second.complete).toBe(true);
    expect(second.wires.find((w) => w.from.pin === "vm")!.to.part).toBe(withBattery.id["aa-pack-4"]);
  });

  it("puts a motor on one channel of a driver, and a stepper's two windings on a stepper driver's two", () => {
    const dc = design("arduino-uno-r3", "l298n", "a4988", "tt-gear-motor");
    expect(wired(ok(planConnection(dc.d, dc.id["tt-gear-motor"])))).toEqual(["m1>out1", "m2>out2"]);
    const stepper = design("arduino-uno-r3", "l298n", "a4988", "nema17-stepper");
    const plan = ok(planConnection(stepper.d, stepper.id["nema17-stepper"]));
    expect(wired(plan)).toEqual(["a1>out1a", "a2>out1b", "b1>out2a", "b2>out2b"]);
    expect(plan.wires.every((w) => w.to.part === stepper.id.a4988)).toBe(true);
  });

  it("gives a second motor the driver's other channel, and leaves a third", () => {
    let { d, ids } = design("l298n", "tt-gear-motor", "tt-gear-motor", "tt-gear-motor");
    const first = ok(planConnection(d, ids[1]));
    d = first.design;
    const second = ok(planConnection(d, ids[2]));
    expect(wired(second)).toEqual(["m1>out3", "m2>out4"]);
    d = second.design;
    const third = ok(planConnection(d, ids[3]));
    expect(third.wires).toEqual([]);
    expect(third.left.map((l) => l.why)).toEqual(["no-driver", "no-driver"]);
  });

  it("leaves a motor alone when there is no driver", () => {
    const { d, id } = design("arduino-uno-r3", "tt-gear-motor");
    const plan = ok(planConnection(d, id["tt-gear-motor"]));
    expect(plan.wires).toEqual([]);
    expect(plan.left.map((l) => [l.pin, l.why])).toEqual([["m1", "no-driver"], ["m2", "no-driver"]]);
  });

  it("shares the I²C pins with a part already on them", () => {
    const { d, id } = design("arduino-uno-r3", "ssd1306-oled-i2c", "mpu6050-gy521");
    const first = ok(planConnection(d, id["ssd1306-oled-i2c"]));
    const second = ok(planConnection(first.design, id["mpu6050-gy521"]));
    expect(second.complete).toBe(true);
    expect(wired(second)).toEqual(expect.arrayContaining(["scl>a5", "sda>a4"]));
  });

  it("keeps I²C data and clock on one bus where a board has several", () => {
    const { d, id } = design("rdk-x5", "mpu6050-gy521");
    const plan = ok(planConnection(d, id["mpu6050-gy521"]));
    expect(wired(plan)).toEqual(expect.arrayContaining(["scl>pin5", "sda>pin3"]));
  });

  it("wires a push button to a pin that can hold its level, both wires or neither", () => {
    const { d, id } = design("esp32-devkitc", "push-button-6mm");
    const plan = ok(planConnection(d, id["push-button-6mm"]));
    expect(plan.complete).toBe(true);
    expect(plan.wires).toHaveLength(2);
    const io = plan.wires[0].to.pin;
    expect(["gpio34", "gpio35", "gpio36", "gpio39"]).not.toContain(io);
    expect(pin(plan.design, plan.wires[1].to).kind).toBe("ground");
  });

  it("names the pins a part works without", () => {
    const { d, id } = design("arduino-uno-r3", "mpu6050-gy521");
    const plan = ok(planConnection(d, id["mpu6050-gy521"]));
    expect(plan.optional).toEqual(["xda", "xcl", "ad0", "int"]);
  });

  it("wires the signals a part is of little use without, though no check asks for them (R185)", () => {
    const { d, id } = design("arduino-uno-r3", "joystick-ky023");
    const plan = ok(planConnection(d, id["joystick-ky023"]));
    expect(plan.optional).toEqual([]);
    expect(plan.wires).toHaveLength(5);
    expect(plan.complete).toBe(true);
    // On a board with no analog input the sticks are left, and the plan isn't complete.
    const pi = design("raspberry-pi-5", "joystick-ky023");
    const there = ok(planConnection(pi.d, pi.id["joystick-ky023"]));
    expect(there.complete).toBe(false);
    expect(there.left.map((l) => l.pin)).toEqual(["vrx", "vry"]);
  });

  it("gives each part its own board pins", () => {
    let { d, id } = design("arduino-uno-r3", "hc-sr04", "pir-hc-sr501", "dht22");
    const used = new Set<string>();
    for (const type of ["hc-sr04", "pir-hc-sr501", "dht22"]) {
      const plan = ok(planConnection(d, id[type]));
      expect(plan.complete, type).toBe(true);
      for (const w of plan.wires) {
        if (pin(plan.design, w.to).kind !== "io") continue;
        expect(used.has(w.to.pin), `${type} ${w.to.pin}`).toBe(false);
        used.add(w.to.pin);
      }
      d = plan.design;
    }
    expect(runChecks(d)).toEqual([]);
  });

  it("finishes a part that is partly wired without moving what is there", () => {
    const { d, id } = design("arduino-uno-r3", "hc-sr04");
    const begun = addWire(d, { part: id["hc-sr04"], pin: "trig" }, { part: id["arduino-uno-r3"], pin: "d9" }).design;
    const plan = ok(planConnection(begun, id["hc-sr04"]));
    expect(plan.complete).toBe(true);
    expect(plan.wires.map((w) => w.from.pin)).toEqual(["gnd", "vcc", "echo"]);
    expect(plan.design.wires[0]).toEqual(begun.wires[0]);
  });
});

describe("planConnection, what it refuses", () => {
  it("says why for a board, a supply, a cabled part, a level shifter and a finished part", () => {
    const { d, id } = design("arduino-uno-r3", "aa-pack-4", "pi-camera-module-3", "level-shifter-bss138", "hc-sr04");
    expect(planConnection(d, id["arduino-uno-r3"])).toEqual({ ok: false, reason: "board" });
    expect(planConnection(d, id["aa-pack-4"])).toEqual({ ok: false, reason: "supply" });
    expect(planConnection(d, id["pi-camera-module-3"])).toEqual({ ok: false, reason: "cables" });
    expect(planConnection(d, id["level-shifter-bss138"])).toEqual({ ok: false, reason: "between" });
    expect(planConnection(d, "nope")).toEqual({ ok: false, reason: "no-part" });
    const done = ok(planConnection(d, id["hc-sr04"])).design;
    expect(planConnection(done, id["hc-sr04"])).toEqual({ ok: false, reason: "done" });
  });

  it("asks for a board when signal pins need one", () => {
    const { d, id } = design("hc-sr04");
    expect(planConnection(d, id["hc-sr04"])).toEqual({ ok: false, reason: "no-board" });
  });

  it("asks which board when there are two, and takes the answer", () => {
    const { d, ids } = design("arduino-uno-r3", "esp32-devkitc", "pir-hc-sr501");
    const asked = planConnection(d, ids[2]);
    expect(asked).toEqual({ ok: false, reason: "which-board", boards: [ids[0], ids[1]] });
    const plan = ok(planConnection(d, ids[2], { board: ids[1] }));
    expect(plan.board).toBe(ids[1]);
    expect(plan.wires.every((w) => w.to.part === ids[1])).toBe(true);
    // Once it is wired to one of them, that is the board.
    const onUno = addWire(d, { part: ids[2], pin: "out" }, { part: ids[0], pin: "d2" }).design;
    expect(ok(planConnection(onUno, ids[2])).board).toBe(ids[0]);
  });
});

describe("canConnect", () => {
  it("is true only where a plan could add something", () => {
    const { d, id } = design("arduino-uno-r3", "hc-sr04", "push-button-6mm", "pi-camera-module-3", "level-shifter-bss138", "aa-pack-4");
    expect(canConnect(d, id["hc-sr04"])).toBe(true);
    expect(canConnect(d, id["push-button-6mm"])).toBe(true);
    expect(canConnect(d, id["arduino-uno-r3"])).toBe(false);
    expect(canConnect(d, id["pi-camera-module-3"])).toBe(false);
    expect(canConnect(d, id["level-shifter-bss138"])).toBe(false);
    expect(canConnect(d, id["aa-pack-4"])).toBe(false);
    const done = ok(planConnection(d, id["hc-sr04"])).design;
    expect(canConnect(done, id["hc-sr04"])).toBe(false);
  });
});

describe("the words of a plan", () => {
  it("come in the language asked for, with the same wires", () => {
    const { d, id } = design("esp32-devkitc", "hc-sr04");
    const en = ok(planConnection(d, id["hc-sr04"]));
    const zh = ok(planConnection(d, id["hc-sr04"], { lang: "zh" }));
    expect(wired(zh)).toEqual(wired(en));
    expect(zh.left[0].turnedDown?.what).not.toBe(en.left[0].turnedDown?.what);
    expect(zh.left[0].turnedDown?.id).toBe(en.left[0].turnedDown?.id);
  });
});
