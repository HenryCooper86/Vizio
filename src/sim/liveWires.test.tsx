import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import { wireFlow } from "../checks/flow";
import { obstacleCar } from "../examples/obstacleCar";
import { DARK, LIGHT, STUDIO } from "../ui/palette";
import { WireView, pwmDash } from "../ui/WireView";
import { liveWires } from "./liveWires";
import { simModel } from "./model";
import type { SimVisual } from "./types";

function blinkLed() {
  const b = builder();
  const uno = b.add("arduino-uno-r3", { usb: true });
  const led = b.add("led-5mm");
  const sig = b.wire([led, "anode"], [uno, "d9"]);
  const gnd = b.wire([led, "cathode"], [uno, "gnd1"]);
  return { design: b.design, uno, sig, gnd };
}

describe("liveWires (R166)", () => {
  it("is empty while nothing runs, or while no board is simulated", () => {
    const { design } = blinkLed();
    expect(liveWires(design, null).size).toBe(0);
    expect(liveWires(design, new Map()).size).toBe(0);
  });

  it("shows the running board's pin state on every wire of its net, and ground round the ground wire", () => {
    const { design, uno, sig, gnd } = blinkLed();
    const at = (pins: Record<string, unknown>) => liveWires(design, new Map<string, SimVisual>([[uno, { kind: "board", pins } as SimVisual]]));
    expect(at({ d9: { kind: "out", level: 1 } }).get(sig)).toEqual({ state: "high" });
    expect(at({ d9: { kind: "out", level: 0 } }).get(sig)).toEqual({ state: "low" });
    expect(at({ d9: { kind: "in", level: null } }).get(sig)).toEqual({ state: "float" });
    expect(at({ d9: { kind: "pwm", duty: 1, hz: 490 } }).get(sig)).toEqual({ state: "high" });
    expect(at({}).get(gnd)).toEqual({ state: "ground" });
    // The LED's anode is driven by the board: the wave marches away from it, as Show flow has it.
    const pwm = at({ d9: { kind: "pwm", duty: 0.3, hz: 490 } }).get(sig)!;
    expect(pwm).toMatchObject({ state: "pwm", amount: 0.3 });
    expect(pwm.flow).toBe(wireFlow(design).get(sig));
  });

  it("marks a live supply, gives an analog level its share of the logic level, and a bus its line", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const pot = b.add("potentiometer-10k");
    const vcc = b.wire([pot, "vcc"], [uno, "5v"]);
    b.wire([pot, "gnd"], [uno, "gnd1"]);
    const wiper = b.wire([pot, "wiper"], [uno, "a0"]);
    const oled = b.add("ssd1306-oled-i2c");
    const sda = b.wire([oled, "sda"], [uno, "a4"]);
    const live = liveWires(b.design, new Map<string, SimVisual>([[uno, { kind: "board", pins: { a0: { kind: "analog", volts: 2.5 }, a4: { kind: "bus", bus: "i2c-sda" } } }]]));
    expect(live.get(vcc)).toEqual({ state: "power" });
    expect(live.get(wiper)).toEqual({ state: "analog", amount: 0.5 });
    expect(live.get(sda)).toEqual({ state: "bus" });
  });

  it("gives a motor's wires what its H-bridge's OUT terminal puts out", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const drv = b.add("l298n");
    const motor = b.add("tt-gear-motor");
    const plus = b.wire([drv, "out1"], [motor, "m1"]);
    const minus = b.wire([drv, "out2"], [motor, "m2"]);
    const live = liveWires(b.design, new Map<string, SimVisual>([
      [uno, { kind: "board", pins: {} }],
      [drv, { kind: "driver", channels: [0.4, 0], outputs: { out1: 0.4, out2: 0, out3: 0, out4: 0 } }],
    ]));
    // Each terminal's level, and (R195) the current through both: out of OUT1, back into OUT2.
    expect(live.get(plus)).toEqual({ state: "pwm", amount: 0.4, drive: 0.4, flow: "forward" });
    expect(live.get(minus)).toEqual({ state: "low", drive: 0.4, flow: "backward" });
  });

  it("follows the simulated board itself: the first-visit car's wires once the model has run", () => {
    const car = obstacleCar();
    const uno = car.parts.find((p) => p.type === "arduino-uno-r3")!.id;
    const board = simModel(car, runChecks(car), uno);
    const live = liveWires(car, board.visuals());
    expect([...live.values()].some((l) => l.state === "power")).toBe(true);
    expect([...live.values()].some((l) => l.state === "ground")).toBe(true);
  });
});

describe("a live wire's drawing (R166)", () => {
  const points = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  const draw = (live: Parameters<typeof WireView>[0]["live"], palette = STUDIO) => renderToStaticMarkup(<svg><WireView id="w" points={points} type="signal" live={live} palette={palette} /></svg>);

  it("names its state, and draws high in the live colour, a wave as dashes of its duty that march, a bus as still dots", () => {
    expect(draw({ state: "high" })).toContain('data-live="high"');
    expect(draw({ state: "high" })).toContain(`stroke="${STUDIO.live.high}"`);
    const wave = draw({ state: "pwm", amount: 0.25, flow: "forward" });
    expect(wave).toContain(`stroke-dasharray="${pwmDash(0.25)}"`);
    expect(wave).toContain("wire-live-march wire-live-forward");
    expect(draw({ state: "pwm", amount: 0.25 })).not.toContain("wire-live-march");
    // A bus line's dots stand still: nothing says when it carries traffic (R195).
    expect(draw({ state: "bus" })).toContain('stroke-dasharray="0.5 5.5"');
    expect(draw({ state: "bus" })).not.toMatch(/wire-live-(pulse|march)/);
    expect(draw({ state: "high" }, DARK)).toContain(`stroke="${DARK.live.high}"`);
  });

  it("draws nothing live without a state, as every export does", () => {
    const plain = renderToStaticMarkup(<svg><WireView id="w" points={points} type="signal" palette={LIGHT} /></svg>);
    expect(plain).not.toContain("data-live");
    expect(plain).not.toContain(LIGHT.live.high);
  });

  it("keeps a wave's dashes and gaps visible at any duty", () => {
    for (const duty of [0, 0.01, 0.5, 0.99, 1]) {
      const [on, off] = pwmDash(duty).split(" ").map(Number);
      expect(on + off).toBe(12);
      expect(Math.min(on, off)).toBeGreaterThanOrEqual(1.5);
    }
  });
});

// Truth first (R195): a wire is drawn carrying something only while it does.
describe("live wires tell the truth (R195)", () => {
  const car = () => {
    const d = obstacleCar();
    const id = (type: string) => d.parts.find((p) => p.type === type)!.id;
    const uno = id("arduino-uno-r3");
    const drv = id("l298n");
    const wire = (part: string, pin: string) => d.wires.find((w) => (w.a.part === part && w.a.pin === pin) || (w.b.part === part && w.b.pin === pin))!;
    const board = simModel(d, runChecks(d), uno);
    // The Uno's pin wired to one of the driver's.
    const unoPin = (pin: string) => {
      const w = wire(drv, pin);
      return w.a.part === uno ? w.a.pin : w.b.pin;
    };
    return { d, uno, drv, wire, board, unoPin };
  };

  it("the car at rest: the motors' wires carry nothing and nothing marches", () => {
    const { d, drv, wire, board } = car();
    const live = liveWires(d, board.visuals());
    for (const pin of ["out1", "out2", "out3", "out4"]) {
      const l = live.get(wire(drv, pin).id)!;
      expect(l.idle, pin).toBe(true);
      expect(l.drive, pin).toBeUndefined();
      expect(l.flow, pin).toBeUndefined();
    }
    expect([...live.values()].some((l) => l.flow)).toBe(false);
    // Drawn quiet: no supply red under it, and the key says "Off".
    const html = renderToStaticMarkup(<svg><WireView id="w" points={[{ x: 0, y: 0 }, { x: 50, y: 0 }]} type="power" live={live.get(wire(drv, "out1").id)} palette={STUDIO} /></svg>);
    expect(html).toContain('data-live="off"');
    expect(html).toContain('stroke-opacity="0"');
    expect(html).not.toContain("wire-live-march");
  });

  it("the car driving forward: IN1 high sends the left motor's current out of OUT1 and back into OUT2, marching", () => {
    const { d, drv, wire, board, unoPin } = car();
    board.write(unoPin("in1"), { kind: "level", level: 1 });
    const live = liveWires(d, board.visuals());
    const out1 = wire(drv, "out1");
    const out2 = wire(drv, "out2");
    // The car's motor wires run from the driver (a) to the motor (b).
    expect(out1.a.part).toBe(drv);
    expect(out2.a.part).toBe(drv);
    expect(live.get(out1.id)).toMatchObject({ state: "high", drive: 1, flow: "forward" });
    expect(live.get(out2.id)).toMatchObject({ state: "low", drive: 1, flow: "backward" });
    // The other motor still rests.
    expect(live.get(wire(drv, "out3").id)?.idle).toBe(true);
    // IN1 itself is a level, which stands still.
    expect(live.get(wire(drv, "in1").id)).toEqual({ state: "high" });
    // Reversed: IN2 high and IN1 low turn the current round.
    board.write(unoPin("in1"), { kind: "level", level: 0 });
    board.write(unoPin("in2"), { kind: "level", level: 1 });
    const back = liveWires(d, board.visuals());
    expect(back.get(out1.id)).toMatchObject({ drive: 1, flow: "backward" });
    expect(back.get(out2.id)).toMatchObject({ drive: 1, flow: "forward" });
  });

  it("a braked motor (both terminals high) carries nothing", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const drv = b.add("l298n");
    const motor = b.add("tt-gear-motor");
    const plus = b.wire([drv, "out1"], [motor, "m1"]);
    const minus = b.wire([drv, "out2"], [motor, "m2"]);
    const live = liveWires(b.design, new Map<string, SimVisual>([
      [uno, { kind: "board", pins: {} }],
      [drv, { kind: "driver", channels: [0, 0], outputs: { out1: 1, out2: 1, out3: 0, out4: 0 } }],
    ]));
    expect(live.get(plus)).toEqual({ state: "high", idle: true });
    expect(live.get(minus)).toEqual({ state: "high", idle: true });
  });

  it("a motor current's way is left out when it is in doubt: two bridge terminals on one net", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const drv = b.add("l298n");
    const motor = b.add("tt-gear-motor");
    const plus = b.wire([drv, "out1"], [motor, "m1"]);
    b.wire([drv, "out3"], [motor, "m1"]);
    b.wire([drv, "out2"], [motor, "m2"]);
    const live = liveWires(b.design, new Map<string, SimVisual>([
      [uno, { kind: "board", pins: {} }],
      [drv, { kind: "driver", channels: [1, 0], outputs: { out1: 1, out2: 0, out3: 0, out4: 0 } }],
    ]));
    expect(live.get(plus)?.drive).toBe(1);
    expect(live.get(plus)?.flow).toBeUndefined();
  });

  it("a relay passes its supply on only while the console has it on", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const relay = b.add("relay-module-5v-1ch");
    const pack = b.add("battery-9v");
    const motor = b.add("tt-gear-motor");
    b.wire([pack, "plus"], [relay, "com"]);
    const load = b.wire([relay, "no"], [motor, "m1"]);
    b.wire([motor, "m2"], [pack, "minus"]);
    const at = (on: boolean) => liveWires(b.design, new Map<string, SimVisual>([[uno, { kind: "board", pins: {} }], [relay, { kind: "relay", on }]]));
    expect(at(false).get(load)).toBeUndefined();
    expect(at(true).get(load)).toEqual({ state: "power" });
  });
});
