import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { addPart, addWire, renameDesign, renamePart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { TOUR_BOARD, TOUR_SENSOR, tourCopy, tourState } from "./steps";

const at = { x: 0, y: 0 };

function label(type: string, pin: string): string {
  const def = getPart(type)!;
  return resolvePins(def, {}).find((p) => p.id === pin)!.label;
}

function step(d: Design): string {
  return tourState(d, runChecks(d), false).step;
}

function wire(d: Design, a: [string, string], b: [string, string]): Design {
  const r = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] });
  expect(r.wireId).not.toBeNull();
  return r.design;
}

function setup() {
  let d = newDesign("Test");
  const u = addPart(d, TOUR_BOARD, at);
  d = u.design;
  const s = addPart(d, TOUR_SENSOR, at);
  return { d: s.design, uno: u.partId!, sensor: s.partId! };
}

describe("tutorial steps", () => {
  it("matches the checks at every step", () => {
    const empty = newDesign("Test");
    expect(step(empty)).toBe("board");
    const u = addPart(empty, TOUR_BOARD, at);
    expect(step(u.design)).toBe("sensor");
    const s = addPart(u.design, TOUR_SENSOR, at);
    let d = s.design;
    const uno = u.partId!;
    const sen = s.partId!;
    expect(step(d)).toBe("power");
    expect(runChecks(d).map((w) => w.rule)).toEqual(["unfinished"]);
    d = wire(d, [sen, "vcc"], [uno, "5v"]);
    expect(step(d)).toBe("signals");
    d = wire(d, [sen, "trig"], [uno, "d9"]);
    expect(step(d)).toBe("signals");
    d = wire(d, [sen, "echo"], [uno, "d10"]);
    expect(step(d)).toBe("ground");
    const w = runChecks(d);
    expect(w.map((x) => x.rule)).toEqual(["unfinished"]);
    expect(w[0]!.what).toBe("HC-SR04 ultrasonic sensor still needs: GND.");
    expect(w[0]!.fix).toBe("Wire GND to a GND pin.");
    d = wire(d, [sen, "gnd"], [uno, "gnd1"]);
    expect(runChecks(d)).toEqual([]);
    expect(step(d)).toBe("pins");
    expect(tourState(d, [], false).targets).toEqual([{ kind: "pin-table" }]);
  });

  it("numbers the steps", () => {
    const { d } = setup();
    expect(tourState(d, [], false).number).toBe(3);
    expect(tourState(newDesign("x"), [], false).number).toBe(1);
  });

  it("reverse wires count", () => {
    const { d, uno, sensor } = setup();
    const r = wire(d, [uno, "5v"], [sensor, "vcc"]);
    expect(step(d)).toBe("power");
    expect(step(r)).toBe("signals");
  });

  it("out of order", () => {
    const { d, uno, sensor } = setup();
    const a = wire(d, [sensor, "trig"], [uno, "d9"]);
    const b = wire(a, [sensor, "echo"], [uno, "d10"]);
    expect(step(b)).toBe("power");
    const c = wire(b, [sensor, "vcc"], [uno, "5v"]);
    expect(step(c)).toBe("ground");
    expect(step(a)).toBe("power");
    expect(step(d)).toBe("power");
  });

  it("duplicates", () => {
    const { d, uno, sensor } = setup();
    const second = addPart(d, TOUR_BOARD, at);
    const uno2 = second.partId!;
    let x = wire(second.design, [sensor, "vcc"], [uno2, "5v"]);
    const st = tourState(x, runChecks(x), false);
    expect(st.step).toBe("signals");
    expect(st.targets).toEqual([
      { kind: "pin", ref: { part: sensor, pin: "trig" } },
      { kind: "pin", ref: { part: uno, pin: "d9" } },
      { kind: "pin", ref: { part: sensor, pin: "echo" } },
      { kind: "pin", ref: { part: uno, pin: "d10" } },
    ]);
    x = wire(x, [sensor, "trig"], [uno2, "d9"]);
    x = wire(x, [sensor, "echo"], [uno2, "d10"]);
    x = wire(x, [sensor, "gnd"], [uno2, "gnd2"]);
    expect(step(x)).toBe("pins");
  });

  it("wrong wire holds the step", () => {
    const { d, uno, sensor } = setup();
    let x = wire(d, [sensor, "vcc"], [uno, "5v"]);
    x = wire(x, [sensor, "trig"], [uno, "d8"]);
    x = wire(x, [sensor, "echo"], [uno, "d10"]);
    const st = tourState(x, runChecks(x), false);
    expect(st.step).toBe("signals");
    expect(st.wrongWire!.from).toBe(label(TOUR_SENSOR, "trig"));
    expect(st.wrongWire!.to).toBe(label(TOUR_BOARD, "d8"));
    expect(x.wires.map((w) => w.id)).toContain(st.wrongWire!.wireId);
    const hint = tourCopy(st, x, runChecks(x)).hint!;
    expect(hint).toContain(st.wrongWire!.from);
    expect(hint).toContain(st.wrongWire!.to);
    expect(hint).toContain("Delete");
    expect(hint).toContain("Undo");
  });

  it("ground waits for a wrong gnd wire and for warnings", () => {
    const { d, uno, sensor } = setup();
    let x = wire(d, [sensor, "vcc"], [uno, "5v"]);
    x = wire(x, [sensor, "trig"], [uno, "d9"]);
    x = wire(x, [sensor, "echo"], [uno, "d10"]);
    const bad = wire(x, [sensor, "gnd"], [uno, "d2"]);
    expect(tourState(bad, [], false).step).toBe("ground");
    const good = wire(x, [sensor, "gnd"], [uno, "gnd3"]);
    expect(tourState(good, [], false).step).toBe("pins");
    const warn = runChecks(x);
    expect(tourState(good, warn, false).step).toBe("ground");
    const st = tourState(good, warn, false);
    expect(st.targets).toContainEqual({ kind: "warnings" });
  });

  it("ground quotes the sensor's own to-do, even when another warning sorts first", () => {
    const { d, uno, sensor } = setup();
    let x = wire(d, [sensor, "vcc"], [uno, "5v"]);
    x = wire(x, [sensor, "trig"], [uno, "d9"]);
    x = wire(x, [sensor, "echo"], [uno, "d10"]);
    const todo = runChecks(x).find((w) => w.rule === "unfinished" && w.parts.includes(sensor))!;
    expect(todo).toBeDefined();
    const other = { ...todo, id: "x:y", rule: "too-much-current" as const, severity: "problem" as const, what: "Something else is wrong.", fix: "Fix the other thing.", parts: [uno] };
    const w = [other, todo];
    const body = tourCopy(tourState(x, w, false), x, w).body;
    expect(body).toContain(todo.what);
    expect(body).toContain(todo.fix);
    expect(body).not.toContain(other.what);
  });

  it("ground wired but another warning left: quotes it with different framing", () => {
    const { d, uno, sensor } = setup();
    let x = wire(d, [sensor, "vcc"], [uno, "5v"]);
    x = wire(x, [sensor, "trig"], [uno, "d9"]);
    x = wire(x, [sensor, "echo"], [uno, "d10"]);
    x = wire(x, [sensor, "gnd"], [uno, "gnd1"]);
    const other = { ...runChecks(d)[0]!, id: "x:y", rule: "too-much-current" as const, severity: "problem" as const, what: "Something else is wrong.", fix: "Fix the other thing.", parts: [uno] };
    const body = tourCopy(tourState(x, [other], false), x, [other]).body;
    expect(body).toContain("One more thing to sort out: Something else is wrong. Fix the other thing.");
    expect(body).not.toContain("Vizio noticed something");
  });

  it("next pressed is done", () => {
    const st = tourState(newDesign("x"), [], true);
    expect(st.step).toBe("done");
    expect(st.number).toBeNull();
    expect(st.targets).toEqual([]);
  });

  it("renames don't matter", () => {
    const { d, sensor } = setup();
    const renamed = renameDesign(renamePart(d, sensor, "Eyes"), "Other");
    const a = tourState(d, [], false);
    const b = tourState(renamed, [], false);
    expect(b.step).toBe(a.step);
    expect(tourCopy(b, renamed, []).body).toBe(tourCopy(a, d, []).body);
  });

  it("names the library, not the Parts button, when the library is shown", () => {
    const board = getPart(TOUR_BOARD)!.name;
    const sensor = getPart(TOUR_SENSOR)!.name;
    const e = newDesign("x");
    const shown = { libraryShown: true };
    expect(tourCopy(tourState(e, [], false), e, [], shown).body).toBe(`Add an ${board} from the parts library.`);
    expect(tourCopy(tourState(e, [], false), e, [], { libraryShown: false }).body).toContain("Open Parts");
    const { d } = setup();
    const onlyBoard = addPart(e, TOUR_BOARD, at).design;
    expect(tourCopy(tourState(onlyBoard, [], false), onlyBoard, [], shown).body).toBe(
      `Add the ${sensor} from the parts library. It measures distance with sound.`,
    );
    void d;
  });

  it("copy uses catalog names", () => {
    const board = getPart(TOUR_BOARD)!.name;
    const sensor = getPart(TOUR_SENSOR)!.name;
    const e = newDesign("x");
    const c1 = tourCopy(tourState(e, [], false), e, []);
    expect(c1.title + c1.body).toContain(board);
    const { d, uno, sensor: sid } = setup();
    const c2 = tourCopy(
      tourState(addPart(e, TOUR_BOARD, at).design, [], false),
      d,
      [],
    );
    expect(c2.title + c2.body).toContain(sensor);
    const p = tourCopy(tourState(d, [], false), d, []);
    expect(p.body).toContain(board);
    expect(p.body).toContain(sensor);
    expect(p.body).toContain(label(TOUR_SENSOR, "vcc"));
    expect(p.body).toContain(label(TOUR_BOARD, "5v"));
    let x = wire(d, [sid, "vcc"], [uno, "5v"]);
    x = wire(x, [sid, "trig"], [uno, "d9"]);
    x = wire(x, [sid, "echo"], [uno, "d10"]);
    const w = runChecks(x);
    const g = tourCopy(tourState(x, w, false), x, w);
    expect(g.body).toContain(w[0]!.what);
    expect(g.body).toContain(w[0]!.fix);
    const done = tourCopy(tourState(x, [], true), x, []);
    expect(done.title).toBe("That's it");
    for (const word of ["Export", "Share", "Designs"])
      expect(done.body).toContain(word);
  });
  it("touch copy says Tap, with catalog labels", () => {
    const { d, uno, sensor: sid } = setup();
    const board = getPart(TOUR_BOARD)!.name;
    const sensor = getPart(TOUR_SENSOR)!.name;
    const power = tourCopy(tourState(d, [], false), d, [], { touch: true }).body;
    expect(power).toBe(
      `Tap the ${sensor}'s ${label(TOUR_SENSOR, "vcc")}, then the ${board}'s ${label(TOUR_BOARD, "5v")}.`,
    );
    const x = wire(d, [sid, "vcc"], [uno, "5v"]);
    const signals = tourCopy(tourState(x, [], false), x, [], { touch: true }).body;
    expect(signals).toBe(
      `Tap ${label(TOUR_SENSOR, "trig")}, then ${label(TOUR_BOARD, "d9")}. Then tap ${label(TOUR_SENSOR, "echo")}, then ${label(TOUR_BOARD, "d10")}.`,
    );
    for (const b of [power, signals]) {
      expect(b).toMatch(/\btap\b/i);
      expect(b).not.toMatch(/drag|Keyboard/i);
    }
  });

  it("without touch the copy is unchanged", () => {
    const { d, uno, sensor: sid } = setup();
    expect(tourCopy(tourState(d, [], false), d, []).body).toContain("drag from one pin");
    const x = wire(d, [sid, "vcc"], [uno, "5v"]);
    expect(tourCopy(tourState(x, [], false), x, [], { touch: false }).body).toBe(
      tourCopy(tourState(x, [], false), x, []).body,
    );
  });
});

describe("the first wiring step", () => {
  it("is marked, so a short phone opens it expanded and later wiring steps collapsed", () => {
    const { d, uno, sensor } = setup();
    const first = tourState(d, runChecks(d), false);
    expect(first.step).toBe("power");
    expect(first.firstWire).toBe(true);
    const x = wire(d, [sensor, "vcc"], [uno, "5v"]);
    const later = tourState(x, runChecks(x), false);
    expect(later.step).toBe("signals");
    expect(later.firstWire).toBe(false);
    expect(tourState(newDesign("Test"), [], false).firstWire).toBe(false);
  });
});
