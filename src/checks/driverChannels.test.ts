// Rule 4's driver side (R212): motors sharing a motor driver's channel.

import { describe, expect, it } from "vitest";
import { DRIVER_CHANNELS } from "../connect/channels";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { CATALOG, getPart } from "../parts/catalog";
import { runChecks } from "./index";
import { builder } from "./testing";

type Pair = [string, string];
/** Motors of `type` on a driver, each on the channel (0 or 1) named in `on`. */
function car(driver: string, type: string, on: number[], edit?: (b: ReturnType<typeof builder>, driver: string, motors: string[]) => void): Design {
  const b = builder();
  const d = b.add(driver);
  const motors = on.map((ch, i) => {
    const m = b.add(type);
    const [x, y] = DRIVER_CHANNELS[driver].channels[ch] as Pair;
    // Every other motor is turned round, as the two sides of a car are.
    b.wire([m, i % 2 ? "m2" : "m1"], [d, x]);
    b.wire([m, i % 2 ? "m1" : "m2"], [d, y]);
    return m;
  });
  edit?.(b, d, motors);
  return b.design;
}
const over = (d: Design, lang: "en" | "zh" = "en") => runChecks(d, lang).filter((w) => w.rule === "too-much-current");

describe("motors sharing a driver channel (R212)", () => {
  it("two TT motors a side on an L298N: one warning for the driver, naming both channels", () => {
    const d = car("l298n", "tt-gear-motor", [0, 0, 1, 1]);
    const found = over(d);
    expect(found).toHaveLength(1);
    const [w] = found;
    expect(w.severity).toBe("problem");
    expect(w.what).toBe("Motors share L298N motor driver's OUT1/OUT2 and OUT3/OUT4, and can draw up to about 3,000 mA from one channel when they stall, more than it can give.");
    expect(w.why).toContain("rated for 2,000 mA");
    expect(w.fix).toBe("Drive TT gear motor 2 and TT gear motor 4 from a second L298N motor driver, or use a driver rated for at least about 3,000 mA a channel.");
    expect(new Set(w.parts)).toEqual(new Set(d.parts.map((p) => p.id)));
    expect(new Set(w.wires)).toEqual(new Set(d.wires.map((x) => x.id)));
    expect(w.estimate).toBe(true);
  });

  it("its fix clears it: a second driver, a motor on each channel", () => {
    const b = builder();
    for (let n = 0; n < 2; n++) {
      const d = b.add("l298n");
      for (const [x, y] of DRIVER_CHANNELS.l298n.channels) {
        const m = b.add("tt-gear-motor");
        b.wire([m, "m1"], [d, x]);
        b.wire([m, "m2"], [d, y]);
      }
    }
    expect(over(b.design)).toEqual([]);
  });

  it("two on one channel with the other free: move one across, and that clears it", () => {
    const [w] = over(car("l298n", "tt-gear-motor", [0, 0]));
    expect(w.what).toBe("TT gear motor and TT gear motor 2 share L298N motor driver's OUT1/OUT2 and can draw up to about 3,000 mA together when they stall, more than one channel can give.");
    expect(w.fix).toBe("Move TT gear motor 2 to OUT3 and OUT4, the free channel on L298N motor driver.");
    expect(over(car("l298n", "tt-gear-motor", [0, 1]))).toEqual([]);
  });

  it("the other channel busy, or too small for the rest: a second driver", () => {
    expect(over(car("l298n", "tt-gear-motor", [0, 0, 1]))[0].fix).toContain("from a second L298N motor driver");
    expect(over(car("l298n", "tt-gear-motor", [0, 0, 0]))[0].fix).toContain("from a second L298N motor driver");
    expect(over(car("l298n", "tt-gear-motor", [0, 0, 0, 0]))[0]).toMatchObject({ what: expect.stringContaining("4 motors share"), fix: expect.stringContaining("Drive these 3 motors from more L298N motor driver boards") });
  });

  it("one motor a channel is how a driver is used: never flagged, the TT motor's stall over a TB6612FNG's 1.2 A included", () => {
    for (const driver of ["l298n", "tb6612fng", "drv8833"])
      for (const motor of ["tt-gear-motor", "n20-encoder-motor"]) expect(over(car(driver, motor, [0, 1])), `${driver} ${motor}`).toEqual([]);
  });

  it("small motors that fit the rating together are fine, until they don't", () => {
    // The N20 stalls at 200 mA: five are the DRV8833's 1,000 mA exactly.
    expect(over(car("drv8833", "n20-encoder-motor", [0, 0, 1, 1]))).toEqual([]);
    expect(over(car("drv8833", "n20-encoder-motor", [0, 0, 0, 0, 0]))).toEqual([]);
    const [w] = over(car("drv8833", "n20-encoder-motor", [0, 0, 0, 0, 0, 0]));
    expect(w.what).toContain("6 motors share DRV8833 motor driver's AOUT1/AOUT2 and can draw up to 1,200 mA");
    expect(w.estimate).toBe(false);
  });

  it("motors in series carry one current, and a motor across two channels is on neither", () => {
    const series = builder();
    const d = series.add("l298n"), m = [series.add("tt-gear-motor"), series.add("tt-gear-motor")];
    series.wire([d, "out1"], [m[0], "m1"]);
    series.wire([m[0], "m2"], [m[1], "m1"]);
    series.wire([m[1], "m2"], [d, "out2"]);
    expect(over(series.design)).toEqual([]);
    const across = builder();
    const e = across.add("l298n");
    for (let i = 0; i < 2; i++) {
      const x = across.add("tt-gear-motor");
      across.wire([e, "out1"], [x, "m1"]);
      across.wire([e, "out3"], [x, "m2"]);
    }
    expect(over(across.design)).toEqual([]);
  });

  it("channels joined to carry more are left alone", () => {
    const d = car("l298n", "tt-gear-motor", [0, 0], (b, driver) => {
      b.wire([driver, "out1"], [driver, "out4"]);
      b.wire([driver, "out2"], [driver, "out3"]);
    });
    expect(over(d)).toEqual([]);
  });

  it("two steppers on one L298N draw their coil current whenever they are powered, not when they stall", () => {
    const b = builder();
    const d = b.add("l298n");
    for (let i = 0; i < 2; i++) {
      const s = b.add("nema17-stepper");
      for (const [pin, out] of [["a1", "out1"], ["a2", "out2"], ["b1", "out3"], ["b2", "out4"]]) b.wire([s, pin], [d, out]);
    }
    const [w, ...more] = over(b.design);
    expect(more).toEqual([]);
    expect(w.what).not.toContain("stall");
    // One stepper, named once, though it has a coil on each channel.
    expect(w.fix).toContain("Drive NEMA 17 stepper motor 2 from a second L298N motor driver");
  });

  it("says the same in Chinese", () => {
    const [w] = over(car("l298n", "tt-gear-motor", [0, 0, 1, 1]), "zh");
    for (const s of [w.what, w.why, w.fix]) expect(s).toMatch(/[一-鿿]/);
    expect(w.what).toContain("3,000 mA");
    expect(w.why).toContain("2,000 mA");
  });

  it("every DC driver in the catalog has its rating from one of its own documents", () => {
    for (const part of CATALOG) {
      const dc = DRIVER_CHANNELS[part.id]?.drives === "dc";
      expect(Boolean(part.channelMaxMa), part.id).toBe(dc);
      if (part.channelMaxMa) expect(part.sources).toContain(part.channelMaxMa.source);
    }
    expect(["l298n", "tb6612fng", "drv8833"].map((id) => getPart(id)!.channelMaxMa!.value)).toEqual([2000, 1200, 1000]);
  });

  it("no example shares a channel past its rating", () => {
    for (const e of EXAMPLES) expect(over(e.build("en")), e.id).toEqual([]);
  });
});
