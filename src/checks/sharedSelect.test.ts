// SPI parts picked by one chip select wire (R221): the warning, its fix, and
// what stays quiet.

import { describe, expect, it } from "vitest";
import { runChecks } from ".";
import { builder } from "./testing";
import { applyPlan } from "./sameAddress.testing";
import { deleteWire, addWire } from "../design/commands";
import { CATALOG, getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import { planConnection } from "../connect/plan";
import type { Design } from "../design/types";

type B = ReturnType<typeof builder>;
const found = (d: Design) => runChecks(d).filter((w) => w.rule === "outputs-fighting");
const UNO = { sck: "d13", mosi: "d11", miso: "d12" };

/** A part's clock, data and selects on an Uno's hardware SPI pins. */
function on(b: B, uno: string, type: string, selects: Record<string, string>, bus: Partial<typeof UNO> = {}) {
  const id = b.add(type);
  const { clock, data } = getPart(type)!.spi!;
  b.wire([id, clock], [uno, bus.sck ?? UNO.sck]);
  b.wire([id, data], [uno, bus.mosi ?? UNO.mosi]);
  for (const [pin, to] of Object.entries(selects)) b.wire([id, pin], [uno, to]);
  return id;
}
const rig = () => {
  const b = builder();
  return { b, uno: b.add("arduino-uno-r3") };
};

describe("one chip select, two SPI parts", () => {
  it("is one problem that names both pins and a free pin that clears it", () => {
    const { b, uno } = rig();
    const first = on(b, uno, "gc9a01-tft-round", { cs: "d10" });
    const second = on(b, uno, "gc9a01-tft-round", { cs: "d10" });
    const [w, ...rest] = found(b.design);
    expect(rest).toEqual([]);
    expect(w.severity).toBe("problem");
    expect(w.parts).toEqual([first, second]);
    expect(w.wires).toHaveLength(2);
    expect(w.what).toContain("D10");
    const pin = /to (D\d+) on/.exec(w.fix)![1].toLowerCase();
    const wire = b.design.wires.find((x) => [x.a, x.b].some((e) => e.part === second && e.pin === "cs"))!;
    const fixed = addWire(deleteWire(b.design, wire.id), { part: second, pin: "cs" }, { part: uno, pin });
    expect(found(fixed.design)).toEqual([]);
  });

  it("three parts keep one on the pin and name two others", () => {
    const { b, uno } = rig();
    for (let i = 0; i < 3; i++) on(b, uno, "max7219-matrix", { cs: "d10" });
    const [w, ...rest] = found(b.design);
    expect(rest).toEqual([]);
    expect(w.fix).toMatch(/D\d+ and D\d+ on/);
  });

  it("a screen and its own card socket count as two", () => {
    const { b, uno } = rig();
    on(b, uno, "st7735r-tft-128x160", { cs: "d10", ccs: "d10" });
    expect(found(b.design)).toHaveLength(1);
  });

  it("a shared answer line adds no second warning, and its misleading fix is gone", () => {
    const { b, uno } = rig();
    const cam = on(b, uno, "arducam-mini-2mp-plus", { cs: "d10" });
    const radio = on(b, uno, "nrf24l01", { csn: "d10" });
    for (const id of [cam, radio]) b.wire([id, "miso"], [uno, "d12"]);
    const ws = found(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0].what).toContain("chip select");
  });

  it("two held at GND both need a pin", () => {
    const { b, uno } = rig();
    on(b, uno, "gc9a01-tft-round", { cs: "gnd1" });
    on(b, uno, "gc9a01-tft-round", { cs: "gnd2" });
    const [w] = found(b.design);
    expect(w.what).toContain("always selected");
    expect(w.fix).toMatch(/D\d+ and D\d+ on/);
  });

  it("is seen through a level shifter, and the fix says to go through one", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const shifter = b.add("level-shifter-bss138");
    b.wire([shifter, "lv1"], [esp, "gpio18"]);
    b.wire([shifter, "lv2"], [esp, "gpio23"]);
    b.wire([shifter, "lv3"], [esp, "gpio5"]);
    for (let i = 0; i < 2; i++) {
      const m = b.add("max7219-matrix");
      b.wire([m, "clk"], [shifter, "hv1"]);
      b.wire([m, "din"], [shifter, "hv2"]);
      b.wire([m, "cs"], [shifter, "hv3"]);
    }
    const [w, ...rest] = found(b.design);
    expect(rest).toEqual([]);
    expect(w.what).toContain("IO5");
    expect(w.fix).toContain("through a free channel of");
  });
});

describe("one part held selected at GND (R222)", () => {
  it("is a problem on a shared bus, for that part alone, and one pin clears it", () => {
    const { b, uno } = rig();
    const held = on(b, uno, "gc9a01-tft-round", { cs: "gnd1" });
    on(b, uno, "gc9a01-tft-round", { cs: "d10" });
    on(b, uno, "sharp-memory-lcd-144x168", { cs: "d9" });
    const [w, ...rest] = found(b.design);
    expect(rest).toEqual([]);
    expect(w.parts).toEqual([held]);
    expect(w.wires).toHaveLength(1);
    expect(w.what).toMatch(/always selected, on an SPI bus shared with .+ and .+\./);
    const pin = /to (D\d+) on/.exec(w.fix)![1].toLowerCase();
    expect(found(addWire(deleteWire(b.design, w.wires[0]), { part: held, pin: "cs" }, { part: uno, pin }).design)).toEqual([]);
  });

  it("names the others too when they share its answer line", () => {
    const { b, uno } = rig();
    const cam = on(b, uno, "arducam-mini-2mp-plus", { cs: "gnd1" });
    const radio = on(b, uno, "nrf24l01", { csn: "d10" });
    for (const id of [cam, radio]) b.wire([id, "miso"], [uno, "d12"]);
    const [w, ...rest] = found(b.design);
    expect(rest).toEqual([]);
    expect(w.parts).toEqual([cam, radio]);
  });

  it("a screen's card socket held on while the screen has its own pin", () => {
    const { b, uno } = rig();
    on(b, uno, "st7735r-tft-128x160", { cs: "d10", ccs: "gnd1" });
    expect(found(b.design)).toHaveLength(1);
  });

  it("is fine with the bus to itself, and beside a part on another bus", () => {
    const { b, uno } = rig();
    on(b, uno, "st7735r-tft-128x160", { cs: "gnd1" });
    expect(found(b.design)).toEqual([]);
    on(b, uno, "max7219-matrix", { cs: "d10" }, { sck: "d5", mosi: "d6" });
    expect(found(b.design)).toEqual([]);
  });

  it("never says it of a part picked high: ground only keeps it off", () => {
    const { b, uno } = rig();
    for (const gnd of ["gnd1", "gnd2"]) on(b, uno, "sharp-memory-lcd-144x168", { cs: gnd });
    on(b, uno, "gc9a01-tft-round", { cs: "d10" });
    expect(found(b.design)).toEqual([]);
  });

  it("Connect it for me doesn't finish a second part onto that bus without saying so", () => {
    const { b, uno } = rig();
    on(b, uno, "gc9a01-tft-round", { cs: "gnd1" });
    const second = b.add("gc9a01-tft-round");
    expect(found(applyPlan(b.design, second, uno))).toEqual([]);
    expect(JSON.stringify(planConnection(b.design, second, { board: uno }))).toContain("always selected");
  });
});

describe("stays quiet", () => {
  it("with a select each, on another bus, or with a line still missing", () => {
    const own = rig();
    on(own.b, own.uno, "gc9a01-tft-round", { cs: "d10" });
    on(own.b, own.uno, "gc9a01-tft-round", { cs: "d9" });
    expect(found(own.b.design)).toEqual([]);

    for (const bus of [{ sck: "d5" }, { mosi: "d6" }]) {
      const { b, uno } = rig();
      on(b, uno, "max7219-matrix", { cs: "d10" });
      on(b, uno, "max7219-matrix", { cs: "d10" }, bus);
      expect(found(b.design)).toEqual([]);
    }

    const { b, uno } = rig();
    on(b, uno, "gc9a01-tft-round", { cs: "d10" });
    b.wire([b.add("gc9a01-tft-round"), "cs"], [uno, "d10"]);
    expect(found(b.design)).toEqual([]);
  });

  it("when one is picked high and the other low: never both at once", () => {
    const { b, uno } = rig();
    on(b, uno, "gc9a01-tft-round", { cs: "d10" });
    on(b, uno, "sharp-memory-lcd-144x168", { cs: "d10" });
    expect(found(b.design)).toEqual([]);
  });

  it("where rule 3 or rule 8 has the wire", () => {
    for (const to of ["5v", "d13"]) {
      const { b, uno } = rig();
      on(b, uno, "gc9a01-tft-round", { cs: to });
      on(b, uno, "gc9a01-tft-round", { cs: to });
      expect(found(b.design)).toEqual([]);
      expect(runChecks(b.design).some((w) => w.severity === "problem")).toBe(true);
    }
  });
});

it("Connect it for me gives a second screen a select of its own", () => {
  const { b, uno } = rig();
  on(b, uno, "gc9a01-tft-round", { cs: "d10" });
  const second = b.add("gc9a01-tft-round");
  const after = applyPlan(b.design, second, uno);
  expect(after.wires.some((w) => [w.a, w.b].some((e) => e.part === second && e.pin === "cs"))).toBe(true);
  expect(found(after)).toEqual([]);
});

it("every part with a chip select on an SPI bus says how it is picked", () => {
  for (const def of CATALOG) {
    if (def.category === "Boards" || def.i2c && !def.spi) continue;
    const pins = resolvePins(def, defaultSettings(def));
    const bus = pins.some((p) => p.needs?.includes("spi-sck"));
    const selects = pins.filter((p) => p.kind === "input" && /(^|[ _A-Z])CSN?$/.test(p.label)).map((p) => p.id);
    if (!bus && !selects.length && !def.spi) continue;
    expect(def.spi, def.id).toBeDefined();
    expect(Object.keys(def.spi!.selects).sort(), def.id).toEqual(selects.sort());
    for (const id of [def.spi!.clock, def.spi!.data]) expect(pins.find((p) => p.id === id)?.kind, `${def.id} ${id}`).toBe("input");
  }
});
