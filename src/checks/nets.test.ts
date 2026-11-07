import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addPart, addWire, deleteCable, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design, PinRef } from "../design/types";
import { analyzePower, buildNets, pinKey } from "./nets";
import type { Net, PowerState } from "./nets";
import { setTestParts } from "../parts/catalog";
import {
  TEST_GMSL_CAMERA,
  TEST_HUB,
  TEST_LOAD,
  TEST_SUPPLY,
  builder as portBuilder,
  installTestPorts,
  removeTestPorts,
} from "./testing";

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
        const next = setSetting(d, r.partId!, k, v);
        if (
          next === d &&
          d.parts.find((p) => p.id === r.partId!)!.settings[k] !== v
        ) {
          throw new Error(`setting ${k}=${String(v)} rejected`);
        }
        d = next;
      }
      return r.partId!;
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
    get design() {
      return d;
    },
  };
}

function analyze(d: Design): { nets: Net[]; power: PowerState } {
  const nets = buildNets(d);
  return { nets, power: analyzePower(d, nets) };
}

const ref = (part: string, pin: string): PinRef => ({ part, pin });

function netOf(nets: Net[], r: PinRef): Net | undefined {
  return nets.find((n) =>
    n.pins.some((p) => p.ref.part === r.part && p.ref.pin === r.pin),
  );
}

function voltsOn(nets: Net[], power: PowerState, r: PinRef) {
  const net = netOf(nets, r);
  return net ? power.netVolts.get(net.id) : undefined;
}

const sourceKeys = (v: { sources: { ref: PinRef }[] } | undefined) =>
  (v?.sources ?? []).map((s) => pinKey(s.ref)).sort();

describe("pinKey", () => {
  it("joins part and pin", () => {
    expect(pinKey({ part: "p1", pin: "5v" })).toBe("p1:5v");
  });
});

describe("buildNets", () => {
  it("ties join GND pins", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    const drv = b.add("l298n");
    const w1 = b.wire([uno, "gnd1"], [hc, "gnd"]);
    const w2 = b.wire([uno, "gnd3"], [drv, "gnd"]);
    const nets = buildNets(b.design);
    const gnd = nets.filter((n) => n.pins.some((p) => p.def.kind === "ground"));
    expect(gnd).toHaveLength(1);
    const keys = gnd[0].pins.map((p) => pinKey(p.ref)).sort();
    // gnd2 is unwired but tied to the wired GND pins, so it belongs to the net.
    expect(keys).toEqual(
      [
        `${uno}:gnd1`,
        `${uno}:gnd2`,
        `${uno}:gnd3`,
        `${hc}:gnd`,
        `${drv}:gnd`,
      ].sort(),
    );
    expect([...gnd[0].wireIds].sort()).toEqual([w1, w2].sort());
    expect(gnd[0].pins.find((p) => p.ref.part === uno)!.partType).toBe(
      "arduino-uno-r3",
    );
  });

  it("unconnected pins are not nets", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    b.add("hc-sr04");
    expect(buildNets(b.design)).toEqual([]);
    const hc2 = b.add("hc-sr04");
    b.wire([uno, "d12"], [hc2, "echo"]);
    const nets = buildNets(b.design);
    expect(nets).toHaveLength(1);
    expect(nets[0].pins.map((p) => pinKey(p.ref)).sort()).toEqual(
      [`${uno}:d12`, `${hc2}:echo`].sort(),
    );
  });

  it("separate wires stay separate nets", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([uno, "d12"], [hc, "echo"]);
    b.wire([uno, "d13"], [hc, "trig"]);
    const nets = buildNets(b.design);
    expect(nets).toHaveLength(2);
    expect(new Set(nets.map((n) => n.id)).size).toBe(2);
  });
});

describe("analyzePower", () => {
  it("usb-powered uno rail is a source", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([uno, "5v"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(uno)).toBe(true);
    const v = voltsOn(nets, power, ref(hc, "vcc"));
    expect(v?.volts).toBe(5);
    expect(v?.maxVolts).toBe(5);
    expect(sourceKeys(v)).toEqual([`${uno}:5v`]);
  });

  it("uno with usb off is unpowered until VIN gets 9V", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const pack = b.add("aa-pack-6");
    const hc = b.add("hc-sr04");
    b.wire([uno, "5v"], [hc, "vcc"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    let r = analyze(b.design);
    expect(r.power.poweredParts.has(uno)).toBe(false);
    expect(voltsOn(r.nets, r.power, ref(hc, "vcc"))).toBeUndefined();

    b.wire([pack, "plus"], [uno, "vin"]);
    r = analyze(b.design);
    expect(r.power.poweredParts.has(uno)).toBe(true);
    expect(voltsOn(r.nets, r.power, ref(uno, "vin"))?.volts).toBe(9);
    // Powered through VIN, the 5V rail is a live source.
    const v = voltsOn(r.nets, r.power, ref(hc, "vcc"));
    expect(v?.volts).toBe(5);
    expect(sourceKeys(v)).toEqual([`${uno}:5v`]);
  });

  it("uno 5V fed from external 5V powers the uno and is a sink", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const pack = b.add("aa-pack-6");
    const buck = b.add("lm2596"); // default 5.0 V out
    const hc = b.add("hc-sr04");
    b.wire([pack, "plus"], [buck, "in_plus"]);
    b.wire([buck, "out_plus"], [uno, "5v"]);
    b.wire([uno, "5v"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(buck)).toBe(true);
    expect(power.poweredParts.has(uno)).toBe(true);
    const v = voltsOn(nets, power, ref(uno, "5v"));
    expect(v?.volts).toBe(5);
    expect(sourceKeys(v)).toEqual([`${buck}:out_plus`]);
  });

  it("L298N 5V is a source only with jumper and ≤12V supply", () => {
    // 2S LiPo (8.4 V max) on +12V with the jumper fitted: 5V is a source.
    {
      const b = builder();
      const lipo = b.add("lipo-2s");
      const drv = b.add("l298n");
      const hc = b.add("hc-sr04");
      b.wire([lipo, "plus"], [drv, "vs"]);
      b.wire([drv, "5v"], [hc, "vcc"]);
      const { nets, power } = analyze(b.design);
      const vs = voltsOn(nets, power, ref(drv, "vs"));
      expect(vs?.volts).toBe(7.4);
      expect(vs?.maxVolts).toBe(8.4);
      const v = voltsOn(nets, power, ref(drv, "5v"));
      expect(v?.volts).toBe(5);
      expect(sourceKeys(v)).toEqual([`${drv}:5v`]);
      expect(power.levels.get(pinKey(ref(hc, "echo")))).toBe(5);
    }
    // An LM2596 set to 14 V on +12V: over the 12 V threshold, not a source.
    {
      const b = builder();
      const lipo = b.add("lipo-2s");
      const buck = b.add("lm2596", { outVolts: 14 });
      const drv = b.add("l298n");
      const hc = b.add("hc-sr04");
      b.wire([lipo, "plus"], [buck, "in_plus"]);
      b.wire([buck, "out_plus"], [drv, "vs"]);
      b.wire([drv, "5v"], [hc, "vcc"]);
      const { nets, power } = analyze(b.design);
      expect(voltsOn(nets, power, ref(drv, "vs"))?.maxVolts).toBe(14);
      expect(voltsOn(nets, power, ref(drv, "5v"))).toBeUndefined();
      expect(power.levels.has(pinKey(ref(hc, "echo")))).toBe(false);
    }
    // Jumper removed: 5V is an input, not a source.
    {
      const b = builder();
      const lipo = b.add("lipo-2s");
      const drv = b.add("l298n", { reg5v: false });
      const hc = b.add("hc-sr04");
      b.wire([lipo, "plus"], [drv, "vs"]);
      b.wire([drv, "5v"], [hc, "vcc"]);
      const { nets, power } = analyze(b.design);
      expect(voltsOn(nets, power, ref(drv, "vs"))?.volts).toBe(7.4);
      expect(voltsOn(nets, power, ref(drv, "5v"))).toBeUndefined();
    }
  });

  it("HC-SR04 echo level follows its VCC net", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const hc5 = b.add("hc-sr04");
    const hc3 = b.add("hc-sr04");
    const loose = b.add("hc-sr04");
    b.wire([uno, "5v"], [hc5, "vcc"]);
    b.wire([esp, "3v3"], [hc3, "vcc"]);
    const { power } = analyze(b.design);
    expect(power.levels.get(`${hc5}:echo`)).toBe(5);
    expect(power.levels.get(`${hc5}:trig`)).toBe(5);
    expect(power.levels.get(`${hc3}:echo`)).toBe(3.3);
    // VCC not wired: the level is unknown.
    expect(power.levels.has(`${loose}:echo`)).toBe(false);
    // Numeric logic figures give their value, wired or not.
    expect(power.levels.get(`${uno}:d12`)).toBe(5);
    expect(power.levels.get(`${esp}:gpio18`)).toBe(3.3);
  });

  it("level shifter LV side resolves to LV rail", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const ls = b.add("level-shifter-bss138");
    b.wire([esp, "3v3"], [ls, "lv"]);
    b.wire([uno, "5v"], [ls, "hv"]);
    const { power } = analyze(b.design);
    for (const n of [1, 2, 3, 4]) {
      expect(power.levels.get(`${ls}:lv${n}`)).toBe(3.3);
      expect(power.levels.get(`${ls}:hv${n}`)).toBe(5);
    }
  });

  it("battery packs follow their cell setting", () => {
    const b = builder();
    const pack = b.add("aa-pack-4", { cells: "nimh" });
    const hc = b.add("hc-sr04");
    b.wire([pack, "plus"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(pack)).toBe(true);
    const v = voltsOn(nets, power, ref(hc, "vcc"));
    expect(v?.volts).toBe(4.8);
    expect(v?.maxVolts).toBe(4.8);
  });

  it("keeps every source and reports the highest", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const pack = b.add("aa-pack-4");
    const hc = b.add("hc-sr04");
    b.wire([lipo, "plus"], [hc, "vcc"]);
    b.wire([pack, "plus"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    const v = voltsOn(nets, power, ref(hc, "vcc"));
    expect(sourceKeys(v)).toEqual([`${lipo}:plus`, `${pack}:plus`].sort());
    expect(v?.volts).toBe(7.4);
    expect(v?.maxVolts).toBe(8.4);
    expect(v?.estimate).toBe(false);
  });

  it("terminates on two unpowered rails feeding each other", () => {
    const b = builder();
    const a = b.add("arduino-uno-r3", { usb: false });
    const c = b.add("arduino-uno-r3", { usb: false });
    b.wire([a, "5v"], [c, "5v"]);
    b.wire([a, "3v3"], [c, "vin"]);
    b.wire([c, "3v3"], [a, "vin"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.size).toBe(0);
    expect(voltsOn(nets, power, ref(a, "5v"))).toBeUndefined();
  });

  it("terminates on two rails each powering the other", () => {
    const b = builder();
    const a = b.add("esp32-devkitc", { usb: false });
    const c = b.add("esp32-devkitc", { usb: false });
    b.wire([a, "5v"], [c, "5v"]);
    b.wire([a, "3v3"], [c, "3v3"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(a)).toBe(false);
    expect(power.poweredParts.has(c)).toBe(false);
    expect(voltsOn(nets, power, ref(a, "5v"))).toBeUndefined();
    expect(voltsOn(nets, power, ref(a, "3v3"))).toBeUndefined();
  });

  it("a board powered elsewhere feeds a board powered only by its rail", () => {
    const b = builder();
    const a = b.add("arduino-uno-r3");
    const c = b.add("arduino-uno-r3", { usb: false });
    b.wire([a, "5v"], [c, "5v"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(c)).toBe(true);
    expect(sourceKeys(voltsOn(nets, power, ref(a, "5v")))).toEqual([`${a}:5v`]);
  });

  it("an unpowered part's outputs are not sources", () => {
    const b = builder();
    const buck = b.add("lm2596");
    const hc = b.add("hc-sr04");
    b.wire([buck, "out_plus"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(buck)).toBe(false);
    expect(voltsOn(nets, power, ref(hc, "vcc"))).toBeUndefined();
  });

  it("esp32 fed 3.3 V on 3V3 is powered but its 5V rail is not a source", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: false });
    const lipo = b.add("lipo-2s");
    const buck = b.add("lm2596", { outVolts: 3.3 });
    const hc = b.add("hc-sr04");
    b.wire([lipo, "plus"], [buck, "in_plus"]);
    b.wire([buck, "out_plus"], [esp, "3v3"]);
    b.wire([esp, "5v"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(esp)).toBe(true);
    // 3V3 is a sink: only the buck output feeds that net.
    const v3 = voltsOn(nets, power, ref(esp, "3v3"));
    expect(v3?.volts).toBe(3.3);
    expect(sourceKeys(v3)).toEqual([`${buck}:out_plus`]);
    // A 3.3 V input can't make 5 V.
    expect(voltsOn(nets, power, ref(hc, "vcc"))).toBeUndefined();
    expect(power.levels.has(`${hc}:echo`)).toBe(false);
  });

  it("esp32 fed 5 V on 5V makes 3V3 a live source", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: false });
    const lipo = b.add("lipo-2s");
    const buck = b.add("lm2596"); // default 5.0 V out
    const ls = b.add("level-shifter-bss138");
    b.wire([lipo, "plus"], [buck, "in_plus"]);
    b.wire([buck, "out_plus"], [esp, "5v"]);
    b.wire([esp, "3v3"], [ls, "lv"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(esp)).toBe(true);
    expect(sourceKeys(voltsOn(nets, power, ref(esp, "5v")))).toEqual([
      `${buck}:out_plus`,
    ]);
    const v3 = voltsOn(nets, power, ref(ls, "lv"));
    expect(v3?.volts).toBe(3.3);
    expect(sourceKeys(v3)).toEqual([`${esp}:3v3`]);
    expect(power.levels.get(`${ls}:lv1`)).toBe(3.3);
  });

  // R67: a rail fed from outside passes on at most its own rated voltage, so
  // a higher supply on a lower rail can't make a higher rail.
  it("esp32 fed 5 V on 3V3 is powered but its 5V rail is not a source", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: false });
    const lipo = b.add("lipo-2s");
    const buck = b.add("lm2596"); // default 5.0 V out
    const hc = b.add("hc-sr04");
    b.wire([lipo, "plus"], [buck, "in_plus"]);
    b.wire([buck, "out_plus"], [esp, "3v3"]);
    b.wire([esp, "5v"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(esp)).toBe(true);
    expect(voltsOn(nets, power, ref(hc, "vcc"))).toBeUndefined();
  });

  it("a Pico 2 fed 5 V on VSYS does not make VBUS live", () => {
    const b = builder();
    const pico = b.add("pi-pico-2", { usb: false });
    const lipo = b.add("lipo-2s");
    const buck = b.add("lm2596"); // default 5.0 V out
    const hc = b.add("hc-sr04");
    b.wire([lipo, "plus"], [buck, "in_plus"]);
    b.wire([buck, "out_plus"], [pico, "pin39"]);
    b.wire([pico, "pin40"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(pico)).toBe(true);
    expect(voltsOn(nets, power, ref(hc, "vcc"))).toBeUndefined();
  });

  it("a Pico 2 fed 6 V from 4×AA on VSYS does not make VBUS live", () => {
    const b = builder();
    const pico = b.add("pi-pico-2", { usb: false });
    const pack = b.add("aa-pack-4");
    const hc = b.add("hc-sr04");
    b.wire([pack, "plus"], [pico, "pin39"]);
    b.wire([pico, "pin40"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    expect(power.poweredParts.has(pico)).toBe(true);
    expect(voltsOn(nets, power, ref(hc, "vcc"))).toBeUndefined();
  });

  it("a Pico 2 fed 5 V on VBUS makes VSYS a live source", () => {
    const b = builder();
    const pico = b.add("pi-pico-2", { usb: false });
    const lipo = b.add("lipo-2s");
    const buck = b.add("lm2596"); // default 5.0 V out
    const hc = b.add("hc-sr04");
    b.wire([lipo, "plus"], [buck, "in_plus"]);
    b.wire([buck, "out_plus"], [pico, "pin40"]);
    b.wire([pico, "pin39"], [hc, "vcc"]);
    const { nets, power } = analyze(b.design);
    const v = voltsOn(nets, power, ref(hc, "vcc"));
    expect(v?.volts).toBe(4.7);
    expect(sourceKeys(v)).toEqual([`${pico}:pin39`]);
  });
});

describe("cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  it("a cable joins matching lines only", () => {
    const b = portBuilder();
    const s = b.add("test-supply");
    const l = b.add("test-load");
    b.cable([s, "usb"], [l, "usb"]);
    const nets = buildNets(b.design);
    const of = (part: string, pin: string) =>
      nets.find((n) => n.pins.some((p) => pinKey(p.ref) === `${part}:${pin}`));
    const vbus = of(s, "usb-vbus");
    const gnd = of(s, "usb-gnd");
    expect(vbus?.pins.map((p) => pinKey(p.ref)).sort()).toEqual(
      [`${s}:usb-vbus`, `${l}:usb-vbus`].sort(),
    );
    expect(gnd?.pins.map((p) => pinKey(p.ref)).sort()).toEqual(
      [`${s}:usb-gnd`, `${l}:usb-gnd`].sort(),
    );
    expect(vbus).not.toBe(gnd);
    expect(nets).toHaveLength(2);
  });

  it("a supply powers a load through a cable", () => {
    const b = portBuilder();
    const s = b.add("test-supply");
    const l = b.add("test-load");
    b.cable([s, "usb"], [l, "usb"]);
    const nets = buildNets(b.design);
    const power = analyzePower(b.design, nets);
    expect(power.poweredParts.has(l)).toBe(true);
    expect(voltsOn(nets, power, ref(l, "usb-vbus"))).toBeDefined();
  });

  it("unplugging the cable unpowers the load", () => {
    const b = portBuilder();
    const s = b.add("test-supply");
    const l = b.add("test-load");
    const c = b.cable([s, "usb"], [l, "usb"]);
    const d = deleteCable(b.design, c);
    const nets = buildNets(d);
    expect(nets).toEqual([]);
    expect(analyzePower(d, nets).poweredParts.has(l)).toBe(false);
  });

  it("net.wireIds lists the cable", () => {
    const b = portBuilder();
    const s = b.add("test-supply");
    const l = b.add("test-load");
    const c = b.cable([s, "usb"], [l, "usb"]);
    const w = b.wire([s, "out"], [l, "gnd"]);
    const nets = buildNets(b.design);
    const vbus = nets.find((n) =>
      n.pins.some((p) => p.ref.pin === "usb-vbus"),
    )!;
    expect(vbus.wireIds).toEqual([c]);
    const out = nets.find((n) => n.pins.some((p) => p.ref.pin === "out"))!;
    expect(out.wireIds).toEqual([w]);
  });

  // B10: a cable that names a missing part or port, or whose ports share no
  // line, joins nothing.
  describe("ignored cables", () => {
    function rig() {
      const b = portBuilder();
      const s = b.add("test-supply");
      const l = b.add("test-load");
      const h = b.add("test-hub");
      return { b, s, l, h };
    }
    const withCable = (d: Design, a: { part: string; port: string }, b: { part: string; port: string }): Design => ({
      ...d,
      cables: [...d.cables, { id: "k1", a, b }],
    });

    it("a cable to a missing part adds nothing", () => {
      const { b, s } = rig();
      const none = buildNets(b.design);
      const d = withCable(b.design, { part: s, port: "usb" }, { part: "ghost", port: "usb" });
      expect(buildNets(d)).toEqual(none);
    });

    it("a cable to a missing port adds nothing", () => {
      const { b, s, l } = rig();
      const none = buildNets(b.design);
      const d = withCable(b.design, { part: s, port: "usb" }, { part: l, port: "ghost" });
      expect(buildNets(d)).toEqual(none);
    });

    it("a cable between ports with no lines in common adds nothing", () => {
      // The hub's ports have no lines at all, so no line is on both sides.
      const { b, s, h } = rig();
      const none = buildNets(b.design);
      const d = withCable(b.design, { part: s, port: "usb" }, { part: h, port: "a" });
      expect(buildNets(d)).toEqual(none);
    });

    it("lists a net's wires before its cables", () => {
      // The load ties its header GND to its USB-C ground line, so a wire to
      // that GND and a cable to the supply are on one net.
      const tied = { ...TEST_LOAD, id: "test-tied-load", ties: [["gnd", "usb-gnd"]] };
      setTestParts([TEST_SUPPLY, tied, TEST_HUB]);
      try {
        const b = portBuilder();
        const s = b.add("test-supply");
        const l = b.add("test-tied-load");
        const h = b.add("test-hub");
        const c = b.cable([s, "usb"], [l, "usb"]); // the cable is added first
        const w = b.wire([l, "gnd"], [h, "gnd"]);
        const nets = buildNets(b.design);
        const net = nets.find((n) => n.pins.some((p) => pinKey(p.ref) === `${l}:gnd`))!;
        expect(net.pins.map((p) => pinKey(p.ref))).toContain(`${s}:usb-gnd`);
        expect(net.wireIds).toEqual([w, c]);
      } finally {
        installTestPorts();
      }
    });
  });
});

// Ruling R4: a line with `untilPlugged` gives power only while that port of
// its part is empty. The S100 camera board's GMSL 12 V comes from J25 until a
// supply is plugged into its DC jack, and then from the supply alone.
describe("a line that gives power until a port is plugged", () => {
  beforeAll(() => setTestParts([TEST_GMSL_CAMERA]));
  afterAll(() => setTestParts(null));

  function mounted() {
    const b = portBuilder();
    const s100 = b.add("rdk-s100");
    const board = b.add("rdk-s100-camera-board");
    const cam = b.add(TEST_GMSL_CAMERA.id);
    b.cable([board, "j25"], [s100, "j25"]);
    b.cable([cam, "gmsl"], [board, "gmsl1"]);
    return { b, s100, board, cam };
  }
  const gmslSources = (d: Design, cam: string) => {
    const nets = buildNets(d);
    const power = analyzePower(d, nets);
    return {
      power,
      net: nets.find((n) =>
        n.pins.some((p) => pinKey(p.ref) === `${cam}:gmsl-12v`),
      )!,
      sources: sourceKeys(voltsOn(nets, power, ref(cam, "gmsl-12v"))),
    };
  };

  it("with the jack empty, the board's GMSL 12 V (fed from J25) is the only source", () => {
    const { b, s100, board, cam } = mounted();
    const { power, net, sources } = gmslSources(b.design, cam);
    expect(sources).toEqual([`${board}:gmsl1-12v`]);
    expect(power.poweredParts.has(cam)).toBe(true);
    // The S100's J25 12 V isn't on the cameras' net.
    expect(net.pins.some((p) => p.ref.part === s100)).toBe(false);
  });

  it("with a supply in the jack, only the supply feeds the cameras", () => {
    const { b, s100, board, cam } = mounted();
    const psu = b.add("dc-power-supply-12v");
    b.cable([psu, "dc"], [board, "jack"]);
    const { power, net, sources } = gmslSources(b.design, cam);
    expect(sources).toEqual([`${psu}:dc-vplus`]);
    expect(power.poweredParts.has(cam)).toBe(true);
    // The board's GMSL line is on the net, but it no longer gives power.
    expect(net.pins.map((p) => pinKey(p.ref))).toContain(`${board}:gmsl1-12v`);
    expect(net.pins.some((p) => p.ref.part === s100)).toBe(false);
  });
});
