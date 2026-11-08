// Rule 10 (a battery that lasts under 30 minutes): the rule, its boundaries,
// and its words in both languages.

import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../../checks/index";
import { SHORT_RUNTIME_MIN } from "../../checks/rules/shortRuntime";
import { builder } from "../../checks/testing";
import type { PartDef } from "../../parts/types";
import type { RuleId } from "../../checks/types";
import { setTestParts } from "../../parts/catalog";
import { obstacleCar } from "../../examples/obstacleCar";
import { powerBudget } from "../../tables/powerBudget";
import { RULE_FIXTURES, shortLipo, shortLipoBesideOverloadedUsb } from "./fixtures";
import { checkFixture, checkModule, shape, type Cases } from "./messageTests";
import { shortRuntimeMessages } from "./shortRuntime";

const short = (d: Parameters<typeof runChecks>[0], lang: "en" | "zh" = "en") =>
  runChecks(d, lang).filter((w) => w.rule === "short-runtime");

const runtimeOf = (d: Parameters<typeof powerBudget>[0]) => powerBudget(d)[0].runtimeMin;

afterEach(() => setTestParts(null));

describe("short-runtime", () => {
  it("is 30 minutes", () => expect(SHORT_RUNTIME_MIN).toBe(30));

  it("one to-do for a short pack, with the block's own minutes", () => {
    const d = shortLipo(250)();
    const block = powerBudget(d)[0];
    const w = short(d);
    expect(w).toHaveLength(1);
    expect(w[0].severity).toBe("todo");
    expect(block.runtimeMin).toBe(25);
    expect(w[0].what).toBe(`2S LiPo battery lasts about ${block.runtimeMin} minutes at typical draw.`);
    expect(w[0].parts).toContain(d.parts[0].id);
    for (const l of block.loads) expect(w[0].parts).toContain(l.part);
    expect(w[0].estimate).toBe(block.estimate);
    expect(w[0].why).toContain("250 mAh (80% usable)");
    expect(w[0].fix).toContain("set its capacity in its settings");
    // Wiring lights up: the battery's wires are on the warning.
    expect(w[0].wires.length).toBeGreaterThan(0);
  });

  it("a rounded 25 warns, 30 doesn't", () => {
    expect(runtimeOf(shortLipo(250)())).toBe(25);
    expect(short(shortLipo(250)())).toHaveLength(1);
    expect(runtimeOf(shortLipo(300)())).toBe(30);
    expect(short(shortLipo(300)())).toHaveLength(0);
  });

  /** A part drawing `ma` mA typical, for a pack too small for it. */
  const heavy = (ma: number): PartDef => ({
    id: "test-heavy",
    name: "Test heavy load",
    category: "Helpers",
    description: "Test fixture.",
    keywords: [],
    priceUsd: 0,
    sources: ["https://example.com/test-fixture"],
    pins: [
      {
        id: "vcc",
        label: "VCC",
        kind: "power-in",
        group: "power",
        side: "left",
        minInVolts: { value: 5, source: "https://example.com/test-fixture" },
        maxInVolts: { value: 9, source: "https://example.com/test-fixture" },
        drawMa: { value: ma, source: "https://example.com/test-fixture" },
        typicalMa: { value: ma, source: "https://example.com/test-fixture" },
      },
      { id: "gnd", label: "GND", kind: "ground", group: "power", side: "left" },
    ],
  });
  const heavyOnLipo = (ma: number, capacityMah: number) => {
    setTestParts([heavy(ma)]);
    const b = builder();
    const bat = b.add("lipo-2s", { capacityMah });
    const load = b.add("test-heavy");
    b.wire([bat, "plus"], [load, "vcc"]);
    b.wire([bat, "minus"], [load, "gnd"]);
    return b.design;
  };

  it("0 minutes warns and says under 5 minutes, in both languages", () => {
    const d = heavyOnLipo(3000, 100);
    expect(runtimeOf(d)).toBe(0);
    const [en] = short(d);
    const [zh] = short(d, "zh");
    expect(en.what).toBe("2S LiPo battery lasts under 5 minutes at typical draw.");
    expect(zh.what).toContain("不到 5 分钟");
    expect(shape(zh)).toEqual(shape(en));
  });

  it("a supply that also trips too-much-current gets no runtime note", () => {
    // 3 A typical is within the pack's 5 A, but 6 A worst case is not.
    setTestParts([heavy(3000)]);
    const b = builder();
    const bat = b.add("lipo-2s", { capacityMah: 100 });
    const load = b.add("test-heavy");
    const load2 = b.add("test-heavy");
    for (const l of [load, load2]) {
      b.wire([bat, "plus"], [l, "vcc"]);
      b.wire([bat, "minus"], [l, "gnd"]);
    }
    const d = b.design;
    expect(powerBudget(d)[0].runtimeMin).toBeLessThan(30);
    expect(runChecks(d).some((w) => w.rule === "too-much-current")).toBe(true);
    expect(short(d)).toHaveLength(0);
  });

  it("a battery feeding an under-fed load gets no runtime note; a rated load still does", () => {
    const build = (minV: number) => {
      const part = heavy(3000);
      const pins = (part.pins as typeof part.pins & unknown[]) as import("../../parts/types").PinDef[];
      setTestParts([
        {
          ...part,
          pins: [
            { ...pins[0], minInVolts: { ...pins[0].minInVolts!, value: minV }, maxInVolts: { ...pins[0].maxInVolts!, value: 20 } },
            pins[1],
          ],
        },
      ]);
      const b = builder();
      const bat = b.add("lipo-2s", { capacityMah: 100 });
      const load = b.add("test-heavy");
      b.wire([bat, "plus"], [load, "vcc"]);
      b.wire([bat, "minus"], [load, "gnd"]);
      return b.design;
    };
    const wrong = build(12);
    expect(runChecks(wrong).some((w) => w.rule === "power-wrong-place")).toBe(true);
    expect(short(wrong)).toHaveLength(0);
    expect(short(build(5))).toHaveLength(1);
  });

  it("lights the pack's + net and the rails in its block, not ground", () => {
    setTestParts([heavy(1000)]);
    const b = builder();
    const bat = b.add("lipo-2s", { capacityMah: 100 });
    const buck = b.add("lm2596", { outVolts: 5 });
    const load = b.add("test-heavy");
    const plus = b.wire([bat, "plus"], [buck, "in_plus"]);
    const minus = b.wire([bat, "minus"], [buck, "in_minus"]);
    const out = b.wire([buck, "out_plus"], [load, "vcc"]);
    const outMinus = b.wire([buck, "out_minus"], [load, "gnd"]);
    const w = short(b.design);
    expect(w).toHaveLength(1);
    expect([...w[0].wires].sort()).toEqual([plus, out].sort());
    expect(w[0].wires).not.toContain(minus);
    expect(w[0].wires).not.toContain(outMinus);
  });

  it("an overload on another supply doesn't hide the pack's note", () => {
    // Rule 4 flags the USB Uno's 5V, and its parts include the TB6612FNG the
    // pack also feeds; the pack's runtime is unchanged, so it keeps its note.
    const d = shortLipoBesideOverloadedUsb();
    const pack = d.parts.find((p) => p.type === "lipo-2s")!.id;
    const driver = d.parts.find((p) => p.type === "tb6612fng")!.id;
    const block = powerBudget(d).find((x) => x.supplies[0] === pack)!;
    expect(block.runtimeMin).toBe(25);
    const over = runChecks(d).filter((w) => w.rule === "too-much-current");
    expect(over).toHaveLength(1);
    expect(over[0].parts).toContain(driver);
    expect(over[0].parts).not.toContain(pack);
    const w = short(d);
    expect(w).toHaveLength(1);
    expect(w[0].parts).toContain(pack);
    expect(w[0].what).toBe("2S LiPo battery lasts about 25 minutes at typical draw.");
  });

  it("a rail made from the pack that rule 4 flags still hides it", () => {
    // An RDK X3 too big for the LM2596 on the pack: the buck's OUT+ is the
    // flagged supply, and the buck is in the pack's block.
    const b = builder();
    const x3 = b.add("rdk-x3", { usb: false });
    const buck = b.add("lm2596");
    const bat = b.add("lipo-2s");
    b.wire([bat, "plus"], [buck, "in_plus"]);
    b.wire([bat, "minus"], [buck, "in_minus"]);
    b.wire([buck, "out_plus"], [x3, "pin2"]);
    b.wire([buck, "out_minus"], [x3, "pin6"]);
    const d = b.design;
    expect(runtimeOf(d)).toBeLessThan(SHORT_RUNTIME_MIN);
    const over = runChecks(d).filter((w) => w.rule === "too-much-current");
    expect(over).toHaveLength(1);
    expect(over[0].parts).not.toContain(bat);
    expect(short(d)).toHaveLength(0);
  });

  it("no note for a battery with no typical draw", () => {
    const b = builder();
    b.add("lipo-2s", { capacityMah: 100 });
    const block = powerBudget(b.design)[0];
    expect(block.runtimeMin).toBeUndefined();
    expect(short(b.design)).toHaveLength(0);
  });

  it("no note for a shared block", () => {
    const b = builder();
    const a = b.add("lipo-2s", { capacityMah: 100 });
    const c = b.add("lipo-2s", { capacityMah: 100 });
    const uno = b.add("arduino-uno-r3");
    b.wire([a, "plus"], [uno, "vin"]);
    b.wire([c, "plus"], [uno, "vin"]);
    b.wire([a, "minus"], [uno, "gnd1"]);
    const blocks = powerBudget(b.design);
    expect(blocks.some((x) => x.shared)).toBe(true);
    expect(short(b.design)).toHaveLength(0);
  });

  it("two batteries: one note, for the short one", () => {
    const b = builder();
    setTestParts([heavy(1000)]);
    const small = b.add("lipo-2s", { capacityMah: 100 });
    const big = b.add("lipo-2s", { capacityMah: 10000 });
    for (const bat of [small, big]) {
      const load = b.add("test-heavy");
      b.wire([bat, "plus"], [load, "vcc"]);
      b.wire([bat, "minus"], [load, "gnd"]);
    }
    const w = short(b.design);
    expect(w).toHaveLength(1);
    expect(w[0].parts).toContain(small);
    expect(w[0].parts).not.toContain(big);
  });

  it("the example car and every other fixture get none", () => {
    expect(short(obstacleCar())).toHaveLength(0);
    const offenders: string[] = [];
    for (const f of RULE_FIXTURES) {
      if (f.rule === "short-runtime") continue;
      setTestParts(f.testParts ?? null);
      if (short(f.build()).length) offenders.push(f.name);
    }
    expect(offenders).toEqual([]);
  });
});

const BAT = "2S LiPo battery";
const casesZh: Cases<typeof shortRuntimeMessages.zh> = {
  what: [[BAT, 25], { args: [BAT, 0], absent: [0] }],
  why: [[1000, 80, 444, true], [1000, 80, 444, false]],
  fix: [[true], [false]],
};
checkModule("short-runtime", shortRuntimeMessages.en, shortRuntimeMessages.zh, casesZh);

describe("short-runtime in Chinese", () => {
  it("the minutes, hedge and capacity setting carry through", () => {
    const z = shortRuntimeMessages.zh;
    expect(z.what(BAT, 25)).toBe("2S LiPo battery 按典型电流使用，大约能用 25 分钟。");
    expect(z.what(BAT, 0)).toContain("不到 5 分钟");
    expect(z.why(1000, 80, 444, true)).toContain("约 444 mA");
    expect(z.why(1000, 80, 444, false)).not.toContain("约");
    expect(z.fix(false)).not.toContain("设置");
  });

  it("the fix keeps the voltage: more capacity or fewer loads, never another chemistry", () => {
    // Swapping a pack for a 2S LiPo can over-volt 6 V parts, and the runtime
    // doesn't depend on a pack's current rating.
    for (const has of [true, false]) {
      const en = shortRuntimeMessages.en.fix(has);
      const zh = shortRuntimeMessages.zh.fix(has);
      expect(en).not.toMatch(/LiPo|higher current/);
      expect(en).toContain("more capacity (more mAh) at the same voltage");
      expect(en).toContain("run fewer loads from this pack");
      expect(zh).not.toMatch(/LiPo|锂|大电流/);
      expect(zh).toContain("相同电压");
      expect(zh).toContain("换一个相同电压、容量更大（mAh 更多）的电池组");
      expect(zh).toContain("少接几个元件");
    }
    expect(shortRuntimeMessages.zh.fix(true)).toContain("如果你的电池实际容量更大");
  });

  it("the fixture is the same warning in Chinese, end to end", () => {
    const f = RULE_FIXTURES.find((x) => x.rule === "short-runtime")!;
    const rules: RuleId[] = ["short-runtime", "unfinished"];
    checkFixture(f, rules);
  });
});
