import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPart } from "../parts/catalog";
import { cableTypeFor } from "../parts/ports";
import { defaultSettings } from "../parts/types";
import {
  addCable, addPart, addWire, deleteCable, deletePart, deleteWire, duplicatePart, movePart,
  renameDesign, renamePart, setPrice, setSetting,
} from "./commands";
import { newDesign, parseDesign } from "./schema";
import { MAX_CABLES, MAX_PARTS, MAX_WIRES, type Design } from "./types";
import { createHistory, record, undo } from "./history";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { withParts, withWires } from "../test/limits";

const at = { x: 10, y: 20 };
function setup() {
  let d = newDesign();
  const u = addPart(d, "arduino-uno-r3", at);
  const m = addPart(u.design, "tt-gear-motor", at);
  return { d: m.design, uno: u.partId!, motor: m.partId! };
}

describe("commands", () => {
  it("addPart uses catalog defaults", () => {
    const { design, partId } = addPart(newDesign(), "arduino-uno-r3", at);
    const p = design.parts.find((x) => x.id === partId)!;
    const def = getPart("arduino-uno-r3")!;
    expect(p.settings).toEqual(defaultSettings(def));
    expect(p.name).toBe(def.name);
  });

  it("second part of same type is numbered", () => {
    const a = addPart(newDesign(), "tt-gear-motor", at);
    const b = addPart(a.design, "tt-gear-motor", at);
    expect(b.design.parts[1].name).toBe("TT gear motor 2");
  });

  it("deletePart removes its wires", () => {
    const { d, uno, motor } = setup();
    const w = addWire(d, { part: uno, pin: "d9" }, { part: motor, pin: "m1" });
    expect(w.wireId).not.toBeNull();
    const out = deletePart(w.design, motor);
    expect(out.wires).toHaveLength(0);
    expect(out.parts).toHaveLength(1);
    expect(deletePart(out, "nope")).toBe(out);
  });

  it("addWire ignores self and duplicates", () => {
    const { d, uno, motor } = setup();
    const a = { part: uno, pin: "d9" };
    const b = { part: motor, pin: "m1" };
    const self = addWire(d, a, a);
    expect(self.wireId).toBeNull();
    expect(self.design).toBe(d);
    const w = addWire(d, a, b);
    expect(addWire(w.design, a, b).design).toBe(w.design);
    expect(addWire(w.design, b, a).wireId).toBeNull();
    const bad = addWire(d, a, { part: motor, pin: "zzz" });
    expect(bad.wireId).toBeNull();
    expect(bad.design).toBe(d);
  });

  it("addWire allows two wires on one pin", () => {
    const { d, uno, motor } = setup();
    const w1 = addWire(d, { part: uno, pin: "d9" }, { part: motor, pin: "m1" });
    const w2 = addWire(w1.design, { part: uno, pin: "d9" }, { part: motor, pin: "m2" });
    expect(w2.wireId).not.toBeNull();
    expect(w2.design.wires).toHaveLength(2);
    expect(deleteWire(w2.design, w2.wireId!).wires).toHaveLength(1);
  });

  it("renamePart caps length", () => {
    const { d, uno } = setup();
    expect(renamePart(d, uno, "x".repeat(100)).parts[0].name).toHaveLength(60);
    expect(renamePart(d, uno, "   ")).toBe(d);
    expect(renameDesign(d, "  ")).toBe(d);
    expect(renameDesign(d, "y".repeat(100)).name).toHaveLength(60);
  });

  it("setPrice validates", () => {
    const d0 = newDesign();
    const set = setPrice(d0, "tt-gear-motor", "12.5");
    expect(set.design.prices["tt-gear-motor"]).toBe(12.5);
    expect(setPrice(set.design, "tt-gear-motor", "").design.prices).toEqual({});
    for (const bad of ["-1", "abc", "20000", "1e9", "NaN"]) {
      const r = setPrice(set.design, "tt-gear-motor", bad);
      expect(r.error).toBe("Enter a price between $0 and $10,000.");
      expect(r.design).toBe(set.design);
    }
    expect(setPrice(d0, "tt-gear-motor", "1.239").design.prices["tt-gear-motor"]).toBe(1.24);
  });

  it("setPrice in yuan keeps whole yuan apart from dollars", () => {
    const d0 = newDesign();
    const usd = setPrice(d0, "l298n", "3.5").design;
    const set = setPrice(usd, "l298n", "85", "cny");
    expect(set.error).toBeNull();
    expect(set.design.pricesCny).toEqual({ l298n: 85 });
    expect(set.design.prices).toEqual({ l298n: 3.5 });
    for (const bad of ["85.5", "¥85", "100001", "-1", "abc"]) {
      const r = setPrice(set.design, "l298n", bad, "cny");
      expect(r.error).toBe("Enter a price between ¥0 and ¥100,000.");
      expect(r.design).toBe(set.design);
    }
    const cleared = setPrice(set.design, "l298n", "", "cny").design;
    expect(cleared.pricesCny ?? {}).toEqual({});
    expect(cleared.prices).toEqual({ l298n: 3.5 });
    expect("pricesCny" in cleared).toBe(false);
  });

  it("setSetting rejects unknown keys and wrong types", () => {
    let d = newDesign();
    const u = addPart(d, "arduino-uno-r3", at);
    const l = addPart(u.design, "lm2596", at);
    d = l.design;
    expect(setSetting(d, u.partId!, "usb", true).parts[0].settings.usb).toBe(true);
    expect(setSetting(d, u.partId!, "nope", true)).toBe(d);
    expect(setSetting(d, u.partId!, "usb", "yes")).toBe(d);
    expect(setSetting(d, l.partId!, "outVolts", 5).parts[1].settings.outVolts).toBe(5);
    expect(setSetting(d, l.partId!, "outVolts", 99)).toBe(d);
    expect(setSetting(d, l.partId!, "outVolts", NaN)).toBe(d);
  });

  it("movePart and duplicatePart", () => {
    const { d, uno, motor } = setup();
    expect(movePart(d, uno, at)).toBe(d);
    expect(movePart(d, uno, { x: 1, y: 2 }).parts[0].x).toBe(1);
    expect(movePart(d, uno, { x: NaN, y: 2 })).toBe(d);
    const w = addWire(d, { part: uno, pin: "d9" }, { part: motor, pin: "m1" });
    const dup = duplicatePart(w.design, motor);
    const copy = dup.design.parts.find((p) => p.id === dup.partId!)!;
    expect(copy.x).toBe(34);
    expect(copy.name).toBe("TT gear motor 2");
    expect(dup.design.wires).toHaveLength(1);
  });
});

// Designs over the caps fail to load, so editing never goes past them.
describe("part and wire caps", () => {
  it("the caps are 200 parts and 600 wires", () => {
    expect(MAX_PARTS).toBe(200);
    expect(MAX_WIRES).toBe(600);
  });

  it("addPart adds the last part up to the cap, then refuses", () => {
    const almost = withParts(newDesign(), MAX_PARTS - 1);
    const last = addPart(almost, "sg90", at);
    expect(last.design.parts).toHaveLength(MAX_PARTS);
    expect(last.partId).not.toBeNull();
    const over = addPart(last.design, "sg90", at);
    expect(over.design).toBe(last.design);
    expect(over.partId).toBeNull();
  });

  it("duplicatePart refuses at the cap", () => {
    const full = withParts(newDesign(), MAX_PARTS);
    const r = duplicatePart(full, full.parts[0].id);
    expect(r.design).toBe(full);
    expect(r.partId).toBeNull();
    const below = withParts(newDesign(), MAX_PARTS - 1);
    expect(duplicatePart(below, below.parts[0].id).design.parts).toHaveLength(MAX_PARTS);
  });

  it("addWire adds the last wire up to the cap, then refuses", () => {
    const { d, uno, motor } = setup();
    const almost = withWires(d, MAX_WIRES - 1);
    const last = addWire(almost, { part: uno, pin: "d9" }, { part: motor, pin: "m1" });
    expect(last.design.wires).toHaveLength(MAX_WIRES);
    expect(last.wireId).not.toBeNull();
    const over = addWire(last.design, { part: uno, pin: "d10" }, { part: motor, pin: "m2" });
    expect(over.design).toBe(last.design);
    expect(over.wireId).toBeNull();
    expect(over.atLimit).toBe(true);
  });

  it("other refused wires aren't reported as the cap", () => {
    const { d, uno } = setup();
    expect(addWire(d, { part: uno, pin: "d9" }, { part: uno, pin: "d9" }).atLimit).toBeFalsy();
  });

  it("a design edited up to the caps still loads", () => {
    const { d, uno, motor } = setup();
    let full = withWires(d, MAX_WIRES - 1);
    full = addWire(full, { part: uno, pin: "d9" }, { part: motor, pin: "m1" }).design;
    full = withParts(full, MAX_PARTS - 1);
    full = addPart(full, "sg90", at).design;
    full = addPart(full, "sg90", at).design; // refused
    full = duplicatePart(full, uno).design; // refused
    const back = parseDesign(JSON.parse(JSON.stringify(full)));
    expect(back.parts).toHaveLength(MAX_PARTS);
    expect(back.wires).toHaveLength(MAX_WIRES);
  });
});

describe("cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  function rig() {
    let d = newDesign();
    const add = (type: string) => {
      const r = addPart(d, type, at);
      d = r.design;
      return r.partId!;
    };
    const supply = add("test-supply");
    const load = add("test-load");
    const hub = add("test-hub");
    return { d, supply, load, hub };
  }

  it("addCable joins two free ports", () => {
    const { d, supply, load } = rig();
    const r = addCable(d, { part: supply, port: "usb" }, { part: load, port: "usb" });
    expect(r.cableId).not.toBeNull();
    expect(r.design.cables).toEqual([
      { id: r.cableId, a: { part: supply, port: "usb" }, b: { part: load, port: "usb" } },
    ]);
  });

  it("addCable refuses a busy port and says so", () => {
    const { d, supply, load, hub } = rig();
    const first = addCable(d, { part: supply, port: "usb" }, { part: load, port: "usb" });
    const r = addCable(first.design, { part: supply, port: "usb" }, { part: hub, port: "a" });
    expect(r.cableId).toBeNull();
    expect(r.busy).toBe(true);
    expect(r.design).toBe(first.design);
    const other = addCable(first.design, { part: hub, port: "a" }, { part: load, port: "usb" });
    expect(other.busy).toBe(true);
  });

  it("addCable refuses the same part, the same port and missing ports", () => {
    const { d, hub, supply } = rig();
    const same = addCable(d, { part: hub, port: "a" }, { part: hub, port: "b" });
    expect(same.cableId).toBeNull();
    expect(same.design).toBe(d);
    expect(addCable(d, { part: hub, port: "a" }, { part: hub, port: "a" }).cableId).toBeNull();
    expect(addCable(d, { part: hub, port: "a" }, { part: supply, port: "zzz" }).cableId).toBeNull();
    expect(addCable(d, { part: hub, port: "a" }, { part: "nope", port: "usb" }).cableId).toBeNull();
  });

  it("addCable at the limit", () => {
    // Real cables between real hub ports (4 ports per hub), so the design is valid.
    const base = rig();
    const { supply, load } = base;
    let d = base.d;
    const hubs = MAX_CABLES / 2;
    const ids: string[] = [];
    for (let i = 0; i < hubs; i++) {
      const r = addPart(d, "test-hub", at);
      d = r.design;
      ids.push(r.partId!);
    }
    // A cable may not join a part to itself, so pair the hubs instead.
    const cables: Design["cables"] = [];
    for (let i = 0; i < ids.length; i += 2) {
      cables.push({ id: `pad-${i}-1`, a: { part: ids[i], port: "a" }, b: { part: ids[i + 1], port: "a" } });
      cables.push({ id: `pad-${i}-2`, a: { part: ids[i], port: "b" }, b: { part: ids[i + 1], port: "b" } });
      cables.push({ id: `pad-${i}-3`, a: { part: ids[i], port: "c" }, b: { part: ids[i + 1], port: "c" } });
      cables.push({ id: `pad-${i}-4`, a: { part: ids[i], port: "d" }, b: { part: ids[i + 1], port: "d" } });
    }
    const full = { ...d, cables: cables.slice(0, MAX_CABLES) };
    expect(full.cables).toHaveLength(MAX_CABLES);
    expect(() => parseDesign(JSON.parse(JSON.stringify(full)))).not.toThrow();
    const r = addCable(full, { part: supply, port: "usb" }, { part: load, port: "usb" });
    expect(r.cableId).toBeNull();
    expect(r.atLimit).toBe(true);
    expect(r.design).toBe(full);
  });

  it("addCable allows a plug that does not fit", () => {
    let d = newDesign();
    const board = addPart(d, "test-board", at);
    const cam = addPart(board.design, "test-camera", at);
    d = cam.design;
    // csi-22 to csi-15: no cable type joins them, and warnings never block.
    const a = getPart("test-board")!.ports!.find((p) => p.id === "cam0")!;
    const b = getPart("test-camera")!.ports!.find((p) => p.id === "cam")!;
    expect(cableTypeFor(a.type, b.type)).toBeUndefined();
    const r = addCable(d, { part: board.partId!, port: "cam0" }, { part: cam.partId!, port: "cam" });
    expect(r.cableId).not.toBeNull();
    expect(r.design.cables).toHaveLength(1);
  });

  it("deletePart removes its cables, and undo restores both", () => {
    const { d, supply, load, hub } = rig();
    const c1 = addCable(d, { part: supply, port: "usb" }, { part: hub, port: "a" });
    const c2 = addCable(c1.design, { part: hub, port: "b" }, { part: load, port: "usb" });
    const h = record(createHistory(c2.design), deletePart(c2.design, hub));
    expect(h.present.cables).toHaveLength(0);
    expect(h.present.parts).toHaveLength(2);
    const back = undo(h);
    expect(back.present.cables).toHaveLength(2);
    expect(back.present.parts).toHaveLength(3);
  });

  it("deletePart keeps cables of other parts", () => {
    const { d, supply, load, hub } = rig();
    const c = addCable(d, { part: supply, port: "usb" }, { part: load, port: "usb" });
    expect(deletePart(c.design, hub).cables).toHaveLength(1);
  });

  it("duplicatePart copies no cables", () => {
    const { d, supply, load } = rig();
    const c = addCable(d, { part: supply, port: "usb" }, { part: load, port: "usb" });
    expect(duplicatePart(c.design, supply).design.cables).toHaveLength(1);
  });

  it("deleteCable", () => {
    const { d, supply, load } = rig();
    const c = addCable(d, { part: supply, port: "usb" }, { part: load, port: "usb" });
    expect(deleteCable(c.design, c.cableId!).cables).toHaveLength(0);
    expect(deleteCable(c.design, "nope")).toBe(c.design);
  });

  it("addWire refuses a port line pin", () => {
    const { d, supply, load } = rig();
    const toLine = addWire(d, { part: supply, pin: "usb-vbus" }, { part: load, pin: "gnd" });
    expect(toLine.wireId).toBeNull();
    expect(toLine.design).toBe(d);
    expect(addWire(d, { part: load, pin: "gnd" }, { part: supply, pin: "usb-gnd" }).wireId).toBeNull();
    expect(addWire(d, { part: supply, pin: "out" }, { part: load, pin: "gnd" }).wireId).not.toBeNull();
  });
});
