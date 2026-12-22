// The electrical gaps found in the December 2026 audit (ruling R216), each held by the design that showed it.
import { planWithParts } from "../connect/withParts";
import { runChecks } from "./index";
import { builder } from "./testing";

type B = ReturnType<typeof builder>;
const problems = (b: B, rule: string) => runChecks(b.design).filter((w) => w.rule === rule && w.severity === "problem");

describe("a driver's output joined to what it must never meet", () => {
  const rig = () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3"), pack = b.add("lipo-2s"), drv = b.add("tb6612fng");
    b.wire([pack, "plus"], [drv, "vm"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    return { b, uno, pack, drv };
  };
  it("ground, the battery's +, or its channel's other output is one problem", () => {
    const g = rig();
    g.b.wire([g.drv, "ao1"], [g.uno, "gnd2"]);
    expect(problems(g.b, "motor-on-pin")).toHaveLength(1);
    const p = rig();
    p.b.wire([p.drv, "ao1"], [p.pack, "plus"]);
    expect(problems(p.b, "motor-on-pin")).toHaveLength(1);
    const s = rig();
    s.b.wire([s.drv, "ao1"], [s.drv, "ao2"]);
    expect(problems(s.b, "motor-on-pin")).toHaveLength(1);
  });
  it("two channels in parallel, and a motor across one, are not", () => {
    const { b, drv } = rig();
    const motor = b.add("tt-gear-motor");
    b.wire([drv, "ao1"], [drv, "bo1"]);
    b.wire([drv, "ao2"], [drv, "bo2"]);
    b.wire([motor, "m1"], [drv, "ao1"]);
    b.wire([motor, "m2"], [drv, "ao2"]);
    expect(problems(b, "motor-on-pin")).toEqual([]);
  });
});

describe("SPI's shared MISO", () => {
  const bus = (select: string) => {
    const b = builder();
    const uno = b.add("arduino-uno-r3"), cam = b.add("arducam-mini-2mp-plus"), radio = b.add("nrf24l01");
    for (const p of [cam, radio]) b.wire([p, "miso"], [uno, "d12"]);
    b.wire([cam, "cs"], [uno, "d10"]);
    b.wire([radio, "csn"], [uno, select]);
    return problems(b, "outputs-fighting");
  };
  it("is no fight while each part has its own chip select", () => expect(bus("d9")).toEqual([]));
  it("is one when a single chip select picks both", () => expect(bus("d10")).toHaveLength(1));
});

it("Connect it for me never joins a cell's − to the board past a TP4056's protection", () => {
  const b = builder();
  const cell = b.add("lipo-1s"), charger = b.add("tp4056-module"), boost = b.add("pololu-s9v11f5"), esp = b.add("esp32-devkitc", { usb: false }), gauge = b.add("max17048-fuel-gauge");
  b.wire([cell, "plus"], [charger, "b_plus"]);
  b.wire([cell, "minus"], [charger, "b_minus"]);
  b.wire([charger, "out_plus"], [boost, "vin"]);
  b.wire([charger, "out_minus"], [boost, "gnd"]);
  b.wire([boost, "vout"], [esp, "5v"]);
  b.wire([boost, "gnd"], [esp, "gnd1"]);
  const plan = planWithParts(b.design, gauge);
  expect(JSON.stringify(plan)).toContain('"wires"');
  const wires = "wires" in plan ? plan.wires : [];
  expect(wires.length).toBeGreaterThan(0);
  expect(wires.filter((w) => [w.from, w.to].some((e) => e.part === cell && e.pin === "minus"))).toEqual([]);
});
