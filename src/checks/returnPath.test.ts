// The way back to a supply, and a board powered two ways (ruling R217).
import { planWithParts } from "../connect/withParts";
import { runChecks } from "./index";
import { readyParts } from "./ready";
import { builder } from "./testing";

type B = ReturnType<typeof builder>;
const said = (b: B, rule?: string) => runChecks(b.design).filter((w) => !rule || w.rule === rule);

describe("a battery's −", () => {
  it("wired to nothing is one to-do; the board isn't ready; wired, nothing is left", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false }), pack = b.add("battery-9v");
    expect(said(b).some((w) => w.parts.includes(pack))).toBe(false); // a battery only placed says nothing
    b.wire([pack, "plus"], [uno, "vin"]);
    const [w, ...more] = said(b);
    expect(more).toEqual([]);
    expect(w).toMatchObject({ rule: "unfinished", severity: "todo", what: "9 V battery still needs: −.", fix: "Wire − to Arduino Uno R3's GND." });
    expect(readyParts(b.design, [w]).size).toBe(0);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    expect(said(b)).toEqual([]);
  });
  it("names the converter's IN−, and a charger's B− before anything else on the cell", () => {
    const b = builder();
    const cell = b.add("lipo-1s"), gauge = b.add("max17048-fuel-gauge"), charger = b.add("tp4056-module");
    b.wire([cell, "plus"], [gauge, "bat"]);
    b.wire([cell, "plus"], [charger, "b_plus"]);
    expect(said(b).find((w) => w.what.startsWith("1S LiPo"))!.fix).toContain("B−");
  });
  it("wired to another part than the one it feeds is a problem; joined through that part, it isn't", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false }), pack = b.add("lipo-2s"), drv = b.add("tb6612fng");
    b.wire([pack, "plus"], [uno, "vin"]);
    b.wire([pack, "minus"], [drv, "gnd1"]);
    expect(said(b, "missing-ground")).toHaveLength(1);
    b.wire([drv, "gnd2"], [uno, "gnd1"]);
    expect(said(b, "missing-ground")).toEqual([]);
  });
  it("packs in series, and a switch on the − side, are ways back", () => {
    const s = builder();
    const uno = s.add("arduino-uno-r3", { usb: false }), low = s.add("lipo-1s"), high = s.add("aa-pack-4");
    s.wire([high, "plus"], [uno, "vin"]);
    s.wire([high, "minus"], [low, "plus"]);
    s.wire([low, "minus"], [uno, "gnd1"]);
    expect([...said(s, "missing-ground"), ...said(s, "unfinished")]).toEqual([]);
    const k = builder();
    const nano = k.add("arduino-nano", { usb: false }), pack = k.add("battery-9v"), sw = k.add("limit-switch");
    k.wire([pack, "plus"], [nano, "vin"]);
    k.wire([pack, "minus"], [sw, "com"]);
    k.wire([sw, "no"], [nano, "gnd1"]);
    expect([...said(k, "missing-ground"), ...said(k, "unfinished")]).toEqual([]);
  });
});

describe("an ESP32 board takes power one way at a time", () => {
  const rig = (type: string, usb: boolean, pin: string) => {
    const b = builder();
    const esp = b.add(type, { usb }), reg = b.add("pololu-s9v11f5"), pack = b.add("lipo-2s");
    b.wire([pack, "plus"], [reg, "vin"]);
    b.wire([pack, "minus"], [reg, "gnd"]);
    b.wire([reg, "vout"], [esp, pin]);
    b.wire([reg, "gnd"], [esp, "gnd1"]);
    return b;
  };
  it.each([["esp32-devkitc", "5v", true], ["esp32-s3-devkitc-1", "5v", false], ["esp32-c3-devkitm-1", "5v_2", false]] as const)("%s: USB and a supply at once, damage only where the guide says so", (type, pin, damage) => {
    const w = said(rig(type, true, pin));
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ rule: "power-wrong-place", severity: "problem" });
    expect(/damage/.test(w[0].why)).toBe(damage);
    expect(said(rig(type, false, pin))).toEqual([]);
  });
  it("a 6 V pack against USB's 5 V keeps its one warning", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc"), pack = b.add("aa-pack-4");
    b.wire([pack, "plus"], [esp, "5v"]);
    b.wire([pack, "minus"], [esp, "gnd1"]);
    expect(said(b, "power-wrong-place")).toHaveLength(1);
  });
  it("what a board feeds isn't a second way in", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc"), servo = b.add("sg90");
    b.wire([esp, "5v"], [servo, "vplus"]);
    b.wire([esp, "gnd1"], [servo, "gnd"]);
    expect(said(b, "power-wrong-place")).toEqual([]);
  });
});

it("Connect it for me wires both of a loose battery's leads, and never one", () => {
  const b = builder();
  const uno = b.add("arduino-uno-r3"), pack = b.add("aa-pack-4"), servo = b.add("sg90");
  const plan = planWithParts(b.design, servo);
  if (!plan.ok) throw new Error(plan.reason);
  const ends = plan.wires.flatMap((w) => [w.from, w.to]).filter((e) => e.part === pack).map((e) => e.pin).sort();
  expect(ends).toEqual(["minus", "plus"]);
  expect(plan.design.wires.some((w) => [w.a, w.b].some((e) => e.part === uno))).toBe(true);
  expect(runChecks(plan.design)).toEqual([]);
});

