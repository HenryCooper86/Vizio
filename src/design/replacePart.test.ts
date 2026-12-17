// replacePart (R213): another type in a part's place, its wires moved to a
// pin of the same id, else the same printed label exactly, and never by
// position; everything else dropped and said.

import { afterEach, describe, expect, it } from "vitest";
import { getPart } from "../parts/catalog";
import type { CustomPartSpec } from "../parts/custom";
import { registerAssistantParts, resetCustomParts } from "../parts/customRegistry";
import { defaultSettings } from "../parts/types";
import { addPart, addWire, renamePart, replacePart, setPartColor, setPartNote, setSetting } from "./commands";
import { placeInPicture } from "./commands";
import { newDesign } from "./schema";
import type { Design } from "./types";

afterEach(() => resetCustomParts());

function wired(): { d: Design; uno: string; servo: string; sonar: string } {
  let d = newDesign("Bench");
  const uno = addPart(d, "arduino-uno-r3", { x: 0, y: 0 });
  const servo = addPart(uno.design, "sg90", { x: 400, y: 0 });
  const sonar = addPart(servo.design, "hc-sr04", { x: 400, y: 300 });
  d = sonar.design;
  const ids = { uno: uno.partId!, servo: servo.partId!, sonar: sonar.partId! };
  for (const [a, b] of [
    [{ part: ids.uno, pin: "d9" }, { part: ids.servo, pin: "signal" }],
    [{ part: ids.uno, pin: "gnd3" }, { part: ids.servo, pin: "gnd" }],
    [{ part: ids.uno, pin: "ioref" }, { part: ids.sonar, pin: "vcc" }],
    [{ part: ids.uno, pin: "5v" }, { part: ids.servo, pin: "vplus" }],
  ] as const)
    d = addWire(d, a, b).design;
  return { d, ...ids };
}

const pinOf = (d: Design, wireId: string, part: string) => {
  const w = d.wires.find((x) => x.id === wireId)!;
  return w.a.part === part ? w.a.pin : w.b.pin;
};

describe("replacePart", () => {
  it("keeps the id, moves wires by pin id, else by exact label among pins joined inside, and drops the rest", () => {
    const { d, uno } = wired();
    const r = replacePart(d, uno, "arduino-nano");
    const nano = r.design.parts.find((p) => p.id === uno)!;
    expect(nano).toMatchObject({ type: "arduino-nano", name: "Arduino Nano", settings: defaultSettings(getPart("arduino-nano")!) });
    // d9 and 5v by id; gnd3 (label GND) to the Nano's first GND, which it joins to its other inside.
    expect(r.kept.map((k) => [k.from, k.to, k.by])).toEqual([
      ["d9", "d9", "id"],
      ["gnd3", "gnd2", "label"],
      ["5v", "5v", "id"],
    ]);
    // IOREF has no pin on a Nano by id or label: that wire goes, and is said.
    expect(r.dropped).toEqual([{ wireId: d.wires[2]!.id, pin: "ioref", why: "no-match" }]);
    expect(r.design.wires).toHaveLength(3);
    expect(pinOf(r.design, d.wires[1]!.id, uno)).toBe("gnd2");
    expect(d.parts[0]!.type).toBe("arduino-uno-r3"); // pure
  });

  it("never moves a wire by position, and a label must match exactly, case and all", () => {
    let d = newDesign("Bench");
    const buzzer = addPart(d, "buzzer-ky006", { x: 0, y: 0 });
    const uno = addPart(buzzer.design, "arduino-uno-r3", { x: 400, y: 0 });
    d = addWire(uno.design, { part: buzzer.partId!, pin: "s" }, { part: uno.partId!, pin: "d8" }).design;
    d = addWire(d, { part: buzzer.partId!, pin: "gnd" }, { part: uno.partId!, pin: "gnd1" }).design;
    // The LED has no "s" and no pin printed "S": the signal wire goes, though the LED's first pin sits where S did.
    const r = replacePart(d, buzzer.partId!, "led-5mm");
    expect(r.dropped.map((x) => [x.pin, x.why])).toEqual([["s", "no-match"]]);
    // "−" is printed on the buzzer's ground and the LED's cathode: that wire moves, by label.
    expect(r.kept).toEqual([{ wireId: d.wires[1]!.id, from: "gnd", to: "cathode", by: "label" }]);

    const a: CustomPartSpec = { id: "custom-aaaaaaaa-0000-4000-8000-000000000001", name: "Probe A", category: "Sensors", pins: [{ id: "p1", label: "VCC", kind: "power-in" }, { id: "p2", label: "SIG", kind: "signal-out" }, { id: "p3", label: "GND", kind: "ground" }] };
    const b: CustomPartSpec = { id: "custom-aaaaaaaa-0000-4000-8000-000000000002", name: "Probe B", category: "Sensors", pins: [{ id: "p1", label: "GND", kind: "ground" }, { id: "p2", label: "Sig", kind: "signal-out" }, { id: "p3", label: "VCC", kind: "power-in" }] };
    registerAssistantParts([a, b]);
    let e = newDesign("Own");
    const pa = addPart(e, a.id, { x: 0, y: 0 });
    const board = addPart(pa.design, "arduino-uno-r3", { x: 400, y: 0 });
    e = board.design;
    for (const [pin, to] of [["p1", "5v"], ["p2", "a0"], ["p3", "gnd1"]] as const) e = addWire(e, { part: pa.partId!, pin }, { part: board.partId!, pin: to }).design;
    const s = replacePart(e, pa.partId!, b.id);
    // Own parts' ids are places in a list: p1 (VCC) does not go to p1 (GND); "SIG" is not "Sig".
    expect(s.kept.map((k) => [k.from, k.to, k.by])).toEqual([
      ["p1", "p3", "label"],
      ["p3", "p1", "label"],
    ]);
    expect(s.dropped.map((x) => [x.pin, x.why])).toEqual([["p2", "no-match"]]);
    expect(s.design.customParts?.map((x) => x.id)).toEqual([b.id]); // the old part's copy goes with its last use
  });

  it("drops a label on pins the new part doesn't join inside, and a wire it would repeat", () => {
    const a: CustomPartSpec = { id: "custom-bbbbbbbb-0000-4000-8000-000000000001", name: "One", category: "Helpers", pins: [{ id: "p1", label: "IO", kind: "signal-in" }] };
    // Two pins printed alike and not joined inside (the strict check refuses this; the registry trusts what it's given).
    const b: CustomPartSpec = { id: "custom-bbbbbbbb-0000-4000-8000-000000000002", name: "Two", category: "Helpers", pins: [{ id: "p1", label: "IO", kind: "signal-in" }, { id: "p2", label: "IO", kind: "signal-in" }] };
    registerAssistantParts([a, b]);
    let d = newDesign("Twin");
    const one = addPart(d, a.id, { x: 0, y: 0 });
    const uno = addPart(one.design, "arduino-uno-r3", { x: 400, y: 0 });
    d = addWire(uno.design, { part: one.partId!, pin: "p1" }, { part: uno.partId!, pin: "d2" }).design;
    const r = replacePart(d, one.partId!, b.id);
    expect(r.kept).toEqual([]);
    expect(r.dropped.map((x) => x.why)).toEqual(["ambiguous"]);

    // An Uno's GND pins 2 and 3 both to a servo's GND: on a Nano both are its GND 2 (by id, then by label), so one goes.
    const w = wired();
    let e = addWire(w.d, { part: w.uno, pin: "gnd2" }, { part: w.servo, pin: "gnd" }).design;
    const n = replacePart(e, w.uno, "arduino-nano");
    expect(n.dropped.map((x) => [x.pin, x.why])).toEqual([["ioref", "no-match"], ["gnd2", "duplicate"]]);
    e = n.design;
    expect(e.wires.filter((x) => [x.a, x.b].some((end) => end.part === w.servo && end.pin === "gnd"))).toHaveLength(1);
  });

  it("keeps a name the maker gave, a note and a colour; follows an automatic name; drops places and a joint the new type can't take", () => {
    const { d, servo } = wired();
    let e = setPartNote(d, servo, "pan");
    e = setPartColor(e, servo, "red");
    e = placeInPicture(e, new Map([[servo, { x: 10, y: 10 }]]));
    e = { ...e, parts: e.parts.map((p) => (p.id === servo ? { ...p, joint: 1 as const } : p)) };
    const auto = replacePart(e, servo, "mg996r").design.parts.find((p) => p.id === servo)!;
    expect(auto).toMatchObject({ name: "MG996R servo", note: "pan", color: "red", joint: 1 });
    expect(auto.picture).toBeUndefined();
    const named = replacePart(renamePart(e, servo, "Pan"), servo, "hc-sr04").design.parts.find((p) => p.id === servo)!;
    expect(named.name).toBe("Pan");
    expect(named.joint).toBeUndefined();
  });

  it("settings start at the new type's defaults; a missing part, an unknown or the same type change nothing", () => {
    const { d, uno } = wired();
    const esp = replacePart(d, uno, "esp32-devkitc");
    const p = esp.design.parts.find((x) => x.id === uno)!;
    expect(p.settings).toEqual(defaultSettings(getPart("esp32-devkitc")!));
    expect(replacePart(d, "nope", "sg90").design).toBe(d);
    expect(replacePart(d, uno, "flux-capacitor").design).toBe(d);
    expect(replacePart(d, uno, "arduino-uno-r3").design).toBe(d);
    // a setting changed before does not carry over
    const s = d.parts.find((x) => x.type === "hc-sr04")!;
    const def = getPart("hc-sr04")!;
    if (def.settings?.length) {
      const set = setSetting(d, s.id, def.settings[0]!.id, def.settings[0]!.default);
      expect(replacePart(set, s.id, "tcrt5000").design.parts.find((x) => x.id === s.id)!.settings).toEqual(defaultSettings(getPart("tcrt5000")!));
    }
  });
});
