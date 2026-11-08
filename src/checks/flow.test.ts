import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Design } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { RULE_FIXTURES } from "../i18n/checks/fixtures";
import { wireFlow } from "./flow";
import { CATALOG, setTestParts } from "../parts/catalog";
import { switchPairs } from "./switches";
import type { PartDef, PinDef } from "../parts/types";
import {
  builder,
  installTestPorts,
  removeTestPorts,
  TEST_LOAD,
  TEST_SUPPLY,
} from "./testing";

describe("wireFlow: power", () => {
  it("a 2S LiPo's + to an L298N's VS flows from the LiPo", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const drv = b.add("l298n");
    const w = b.wire([lipo, "plus"], [drv, "vs"]);
    expect(wireFlow(b.design).get(w)).toBe("forward");
  });

  it("an LM2596 chain flows into IN+ and out of OUT+", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const reg = b.add("lm2596");
    const sensor = b.add("hc-sr04");
    const inW = b.wire([lipo, "plus"], [reg, "in_plus"]);
    const outW = b.wire([reg, "out_plus"], [sensor, "vcc"]);
    const flow = wireFlow(b.design);
    expect(flow.get(inW)).toBe("forward");
    expect(flow.get(outW)).toBe("forward");
  });

  it("a wire drawn from the load end flows backward", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const drv = b.add("l298n");
    const w = b.wire([drv, "vs"], [lipo, "plus"]);
    expect(wireFlow(b.design).get(w)).toBe("backward");
  });

  it("flows away from the source along a chain of loads", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const drv = b.add("l298n");
    const reg = b.add("lm2596");
    const w1 = b.wire([lipo, "plus"], [drv, "vs"]);
    const w2 = b.wire([reg, "in_plus"], [drv, "vs"]);
    const flow = wireFlow(b.design);
    expect(flow.get(w1)).toBe("forward");
    expect(flow.get(w2)).toBe("backward");
  });

  it("a Pi 5 on USB flows out of its 5V pin, though its tied 5V pins are all live", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5", { usb: true });
    const sensor = b.add("hc-sr04");
    const w = b.wire([pi, "pin2"], [sensor, "vcc"]);
    expect(wireFlow(b.design).get(w)).toBe("forward");
  });

  it("starts from every tied pin of the source part", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5", { usb: true });
    const s1 = b.add("hc-sr04");
    const s2 = b.add("hc-sr04");
    const w1 = b.wire([s1, "vcc"], [pi, "pin2"]);
    const w2 = b.wire([pi, "pin4"], [s2, "vcc"]);
    const flow = wireFlow(b.design);
    expect(flow.get(w1)).toBe("backward");
    expect(flow.get(w2)).toBe("forward");
  });

  it("counts tied pins of a load as one point", () => {
    // The LM2596 feeds the sensor directly and through the Pi's tied 5V pins
    // (the Pi is off USB, so its 5V pins are loads). Pin 4 and the sensor are
    // both one wire from OUT+, so the wire between them stays still.
    const b = builder();
    const lipo = b.add("lipo-2s");
    const reg = b.add("lm2596");
    const pi = b.add("raspberry-pi-5", { usb: false });
    const sensor = b.add("hc-sr04");
    b.wire([lipo, "plus"], [reg, "in_plus"]);
    const toPi = b.wire([reg, "out_plus"], [pi, "pin2"]);
    const toSensor = b.wire([reg, "out_plus"], [sensor, "vcc"]);
    const across = b.wire([pi, "pin4"], [sensor, "vcc"]);
    const flow = wireFlow(b.design);
    expect(flow.get(toPi)).toBe("forward");
    expect(flow.get(toSensor)).toBe("forward");
    expect(flow.has(across)).toBe(false);
  });

  it("two batteries on one net stay still", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const pack = b.add("aa-pack-6");
    const drv = b.add("l298n");
    const w1 = b.wire([lipo, "plus"], [drv, "vs"]);
    const w2 = b.wire([pack, "plus"], [drv, "vs"]);
    const flow = wireFlow(b.design);
    expect(flow.has(w1)).toBe(false);
    expect(flow.has(w2)).toBe(false);
  });

  // R67: VSYS (4.7 V) can't feed VBUS (5 V) back through the board's diode.
  it("a Pico 2 fed on VSYS leaves its VBUS wire still", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const reg = b.add("lm2596"); // default 5.0 V out
    const pico = b.add("pi-pico-2", { usb: false });
    const sensor = b.add("hc-sr04");
    b.wire([lipo, "plus"], [reg, "in_plus"]);
    const feed = b.wire([reg, "out_plus"], [pico, "pin39"]);
    const vbus = b.wire([pico, "pin40"], [sensor, "vcc"]);
    const flow = wireFlow(b.design);
    expect(flow.get(feed)).toBe("forward");
    expect(flow.has(vbus)).toBe(false);
  });

  it("a Pico 2 fed on VBUS flows out of VSYS", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const reg = b.add("lm2596"); // default 5.0 V out
    const pico = b.add("pi-pico-2", { usb: false });
    const sensor = b.add("hc-sr04");
    b.wire([lipo, "plus"], [reg, "in_plus"]);
    b.wire([reg, "out_plus"], [pico, "pin40"]);
    const vsys = b.wire([pico, "pin39"], [sensor, "vcc"]);
    expect(wireFlow(b.design).get(vsys)).toBe("forward");
  });

  it("an output wired to a live supply stays still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const sensor = b.add("hc-sr04");
    const w = b.wire([sensor, "echo"], [uno, "5v"]);
    expect(wireFlow(b.design).has(w)).toBe(false);
  });

  it("a net with no live source and only power-in pins stays still", () => {
    const b = builder();
    const drv = b.add("l298n");
    const reg = b.add("lm2596");
    const w = b.wire([drv, "vs"], [reg, "in_plus"]);
    expect(wireFlow(b.design).has(w)).toBe(false);
  });
});

describe("wireFlow: signals", () => {
  it("Uno D9 to a servo's signal flows from D9", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const servo = b.add("sg90");
    const w = b.wire([uno, "d9"], [servo, "signal"]);
    expect(wireFlow(b.design).get(w)).toBe("forward");
  });

  it("an HC-SR04's Echo to Uno D10 flows from Echo", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sensor = b.add("hc-sr04");
    const w = b.wire([uno, "d10"], [sensor, "echo"]);
    expect(wireFlow(b.design).get(w)).toBe("backward");
  });

  it("an I²C pair between two boards stays still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pi = b.add("raspberry-pi-5");
    const sda = b.wire([uno, "a4"], [pi, "pin3"]);
    const scl = b.wire([uno, "a5"], [pi, "pin5"]);
    const flow = wireFlow(b.design);
    expect(flow.has(sda)).toBe(false);
    expect(flow.has(scl)).toBe(false);
  });

  it("two boards' pins driving one input stay still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pi = b.add("raspberry-pi-5");
    const servo = b.add("sg90");
    const w1 = b.wire([uno, "d9"], [servo, "signal"]);
    const w2 = b.wire([pi, "pin12"], [servo, "signal"]);
    const flow = wireFlow(b.design);
    expect(flow.has(w1)).toBe(false);
    expect(flow.has(w2)).toBe(false);
  });

  it("two outputs on one net stay still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const s1 = b.add("hc-sr04");
    const s2 = b.add("hc-sr04");
    const w1 = b.wire([s1, "echo"], [uno, "d10"]);
    const w2 = b.wire([s2, "echo"], [uno, "d10"]);
    const flow = wireFlow(b.design);
    expect(flow.has(w1)).toBe(false);
    expect(flow.has(w2)).toBe(false);
  });

  it("a loop's wire whose ends are equally far from the driver stays still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sensor = b.add("hc-sr04");
    const servo = b.add("sg90");
    const w1 = b.wire([sensor, "echo"], [uno, "d10"]);
    const w2 = b.wire([uno, "d10"], [servo, "signal"]);
    const w3 = b.wire([servo, "signal"], [sensor, "echo"]);
    const flow = wireFlow(b.design);
    expect(flow.get(w1)).toBe("forward");
    expect(flow.has(w2)).toBe(false);
    expect(flow.get(w3)).toBe("backward");
  });

  it("Uno A4/A5 to an MPU-6050's SDA/SCL stay still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const imu = b.add("mpu6050-gy521");
    const sda = b.wire([uno, "a4"], [imu, "sda"]);
    const scl = b.wire([uno, "a5"], [imu, "scl"]);
    const flow = wireFlow(b.design);
    expect(flow.has(sda)).toBe(false);
    expect(flow.has(scl)).toBe(false);
  });

  it("ESP32 GPIO21/22 to an MPU-6050's SDA/SCL stay still", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const imu = b.add("mpu6050-gy521");
    const sda = b.wire([esp, "gpio21"], [imu, "sda"]);
    const scl = b.wire([esp, "gpio22"], [imu, "scl"]);
    const flow = wireFlow(b.design);
    expect(flow.has(sda)).toBe(false);
    expect(flow.has(scl)).toBe(false);
  });

  it("a board pin to an MPU-6050's aux XDA/XCL stays still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const imu = b.add("mpu6050-gy521");
    const xda = b.wire([uno, "d2"], [imu, "xda"]);
    const xcl = b.wire([uno, "d3"], [imu, "xcl"]);
    const flow = wireFlow(b.design);
    expect(flow.has(xda)).toBe(false);
    expect(flow.has(xcl)).toBe(false);
  });

  it("the rule fixture with an IMU's SDA on a non-I²C pin has no entry", () => {
    const fx = RULE_FIXTURES.find(
      (f) => f.name === "an IMU's SDA on a pin that isn't I²C",
    )!;
    expect(wireFlow(fx.build()).size).toBe(0);
  });

  it("a level shifter's channel wires stay still on both sides", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const shifter = b.add("level-shifter-bss138");
    const servo = b.add("sg90");
    const hv = b.wire([uno, "d9"], [shifter, "hv1"]);
    const lv = b.wire([shifter, "lv1"], [servo, "signal"]);
    const flow = wireFlow(b.design);
    expect(flow.has(hv)).toBe(false);
    expect(flow.has(lv)).toBe(false);
  });

  it("a signal wired to an unpowered power pin stays still", () => {
    const b = builder();
    const sensor = b.add("hc-sr04");
    const drv = b.add("l298n");
    const w = b.wire([sensor, "echo"], [drv, "vs"]);
    expect(wireFlow(b.design).has(w)).toBe(false);
  });

  it("a net with a reserved pin stays still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sensor = b.add("hc-sr04");
    const w = b.wire([sensor, "echo"], [uno, "reset"]);
    expect(wireFlow(b.design).has(w)).toBe(false);
  });
});

describe("wireFlow: ground and motors", () => {
  it("ground wires stay still", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const drv = b.add("l298n");
    const uno = b.add("arduino-uno-r3");
    const w1 = b.wire([lipo, "minus"], [drv, "gnd"]);
    const w2 = b.wire([drv, "gnd"], [uno, "gnd1"]);
    const flow = wireFlow(b.design);
    expect(flow.has(w1)).toBe(false);
    expect(flow.has(w2)).toBe(false);
  });

  it("a battery's + shorted to ground stays still", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const drv = b.add("l298n");
    const w = b.wire([lipo, "plus"], [drv, "gnd"]);
    expect(wireFlow(b.design).has(w)).toBe(false);
  });

  it("motor wires stay still", () => {
    const b = builder();
    const drv = b.add("l298n");
    const motor = b.add("tt-gear-motor");
    const w1 = b.wire([drv, "out1"], [motor, "m1"]);
    const w2 = b.wire([drv, "out2"], [motor, "m2"]);
    const flow = wireFlow(b.design);
    expect(flow.has(w1)).toBe(false);
    expect(flow.has(w2)).toBe(false);
  });
});

describe("wireFlow: switches", () => {
  // A wire moves only if it runs the same way with the switch open and with
  // it closed; the switch's own wires never move.
  it("a supply wire beside a button leg moves; the leg wires stay still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sensor = b.add("hc-sr04");
    const btn = b.add("push-button-6mm");
    const vcc = b.wire([uno, "5v"], [sensor, "vcc"]);
    const leg1 = b.wire([uno, "5v"], [btn, "p1"]);
    const leg3 = b.wire([uno, "d2"], [btn, "p3"]);
    const flow = wireFlow(b.design);
    expect(flow.get(vcc)).toBe("forward");
    expect(flow.has(leg1)).toBe(false);
    expect(flow.has(leg3)).toBe(false);
  });

  it("a button between 5V and GND keeps the 5V net still", () => {
    // Pressed, the button puts GND on the 5V net.
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sensor = b.add("hc-sr04");
    const btn = b.add("push-button-6mm");
    const vcc = b.wire([uno, "5v"], [sensor, "vcc"]);
    const leg1 = b.wire([uno, "5v"], [btn, "p1"]);
    const leg3 = b.wire([uno, "gnd1"], [btn, "p3"]);
    const flow = wireFlow(b.design);
    expect(flow.has(vcc)).toBe(false);
    expect(flow.has(leg1)).toBe(false);
    expect(flow.has(leg3)).toBe(false);
  });

  it("a button between two supplies keeps both nets still", () => {
    // Pressed, the Uno's 5V and the pack's + meet on one net: two source
    // parts, no one way.
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sensor = b.add("hc-sr04");
    const pack = b.add("aa-pack-4");
    const drv = b.add("l298n");
    const btn = b.add("push-button-6mm");
    const v5 = b.wire([uno, "5v"], [sensor, "vcc"]);
    const vs = b.wire([pack, "plus"], [drv, "vs"]);
    b.wire([uno, "5v"], [btn, "p1"]);
    b.wire([pack, "plus"], [btn, "p3"]);
    const flow = wireFlow(b.design);
    expect(flow.has(v5)).toBe(false);
    expect(flow.has(vs)).toBe(false);
  });

  it("relay COM on 5V with NO on a motor keeps the 5V net still", () => {
    // On, the relay puts the motor on the 5V net, and a motor keeps a net
    // still (R68).
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const relay = b.add("relay-module-5v-1ch");
    const motor = b.add("tt-gear-motor");
    b.wire([relay, "in"], [uno, "d7"]);
    const vcc = b.wire([uno, "5v"], [relay, "vcc"]);
    b.wire([relay, "gnd"], [uno, "gnd1"]);
    const com = b.wire([uno, "5v"], [relay, "com"]);
    const no = b.wire([relay, "no"], [motor, "m1"]);
    const flow = wireFlow(b.design);
    expect(flow.has(vcc)).toBe(false);
    expect(flow.has(com)).toBe(false);
    expect(flow.has(no)).toBe(false);
  });

  it("relay VCC on 5V moves while COM on a battery and NO on a motor stay still", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const relay = b.add("relay-module-5v-1ch");
    const motor = b.add("tt-gear-motor");
    const pack = b.add("aa-pack-4");
    const sig = b.wire([uno, "d7"], [relay, "in"]);
    const vcc = b.wire([uno, "5v"], [relay, "vcc"]);
    b.wire([relay, "gnd"], [uno, "gnd1"]);
    const com = b.wire([pack, "plus"], [relay, "com"]);
    const no = b.wire([relay, "no"], [motor, "m1"]);
    b.wire([motor, "m2"], [pack, "minus"]);
    const flow = wireFlow(b.design);
    expect(flow.get(sig)).toBe("forward");
    expect(flow.get(vcc)).toBe("forward");
    expect(flow.has(com)).toBe(false);
    expect(flow.has(no)).toBe(false);
  });

  it("a switch whose far side is unwired changes nothing", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sensor = b.add("hc-sr04");
    const btn = b.add("push-button-6mm");
    const vcc = b.wire([uno, "5v"], [sensor, "vcc"]);
    b.wire([uno, "5v"], [btn, "p2"]);
    expect(wireFlow(b.design).get(vcc)).toBe("forward");
  });

  it("a design with no switches gives the same map with an unwired button added", () => {
    // Every switch-free fixture keeps its map when a button joins it unwired:
    // the closed run changes only nets a switch touches.
    const withSwitches = new Set(
      CATALOG.filter((p) => switchPairs(p).length).map((p) => p.id),
    );
    let checked = 0;
    for (const fx of RULE_FIXTURES) {
      if (fx.testParts) continue;
      const d = fx.build();
      if (d.parts.some((p) => withSwitches.has(p.type))) continue;
      const button = {
        id: "flow-test-button",
        type: "push-button-6mm",
        name: "Button",
        x: 0,
        y: 0,
        settings: {},
      };
      const more: Design = { ...d, parts: [...d.parts, button] };
      expect(wireFlow(more), fx.name).toEqual(wireFlow(d));
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });
});

describe("wireFlow: cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  it("a net that runs through a cable stays still", () => {
    // The supply ties its header OUT (5 V here) to its USB-C VBUS, so the
    // wire from OUT and the cable from the port are on one net with one
    // source part.
    const pins = TEST_SUPPLY.pins as PinDef[];
    const vbus = pins.find((p) => p.id === "usb-vbus")!;
    const tied: PartDef = {
      ...TEST_SUPPLY,
      id: "test-tied-supply",
      pins: pins.map((p) =>
        p.id === "out" ? { ...p, volts: vbus.volts } : p,
      ),
      ties: [["out", "usb-vbus"]],
    };
    setTestParts([tied, TEST_LOAD]);
    try {
      const b = builder();
      const supply = b.add("test-tied-supply");
      const load = b.add("test-load");
      const sensor = b.add("hc-sr04");
      const w = b.wire([supply, "out"], [sensor, "vcc"]);
      expect(wireFlow(b.design).get(w)).toBe("forward"); // until the cable
      b.cable([supply, "usb"], [load, "usb"]);
      expect(wireFlow(b.design).has(w)).toBe(false);
    } finally {
      installTestPorts();
    }
  });

  it("only wire ids are keys, never cable ids", () => {
    const b = builder();
    const supply = b.add("test-supply");
    const load = b.add("test-load");
    const c = b.cable([supply, "usb"], [load, "usb"]);
    expect(wireFlow(b.design).has(c)).toBe(false);
  });
});

describe("wireFlow: the example car", () => {
  const wireId = (d: Design, a: string, b: string): string => {
    const name = (ref: { part: string; pin: string }) =>
      `${d.parts.find((p) => p.id === ref.part)!.type}.${ref.pin}`;
    const w = d.wires.find((x) => name(x.a) === a && name(x.b) === b);
    if (!w) throw new Error(`no wire ${a} → ${b}`);
    return w.id;
  };

  it("moves exactly the expected wires, each the expected way", () => {
    const d = obstacleCar();
    const expected = new Map<string, string>([
      [wireId(d, "aa-pack-6.plus", "l298n.vs"), "forward"],
      [wireId(d, "aa-pack-6.plus", "arduino-uno-r3.vin"), "forward"],
      [wireId(d, "arduino-uno-r3.d4", "l298n.in1"), "forward"],
      [wireId(d, "arduino-uno-r3.d5", "l298n.in2"), "forward"],
      [wireId(d, "arduino-uno-r3.d6", "l298n.in3"), "forward"],
      [wireId(d, "arduino-uno-r3.d7", "l298n.in4"), "forward"],
      [wireId(d, "hc-sr04.vcc", "arduino-uno-r3.5v"), "backward"],
      [wireId(d, "hc-sr04.trig", "arduino-uno-r3.d11"), "backward"],
      [wireId(d, "hc-sr04.echo", "arduino-uno-r3.d12"), "forward"],
    ]);
    expect(wireFlow(d)).toEqual(expected);
  });

  it("is cached per design object", () => {
    const d = obstacleCar();
    expect(wireFlow(d)).toBe(wireFlow(d));
  });
});
