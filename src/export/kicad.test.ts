// The KiCad schematic export without KiCad: the file reads back as one
// well-formed s-expression, every label sits on a pin's end, and the labels
// join exactly the pins Vizio's nets join, for every example. Then the
// escaping, the names, determinism, own parts, an empty design and Chinese.
// kicad.cli.test.ts runs the same files through KiCad itself.

import { afterEach, describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { buildNets } from "../checks/nets";
import { renameDesign, renamePart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples/index";
import { obstacleCar } from "../examples/obstacleCar";
import { kicadMessages } from "../i18n/export";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { getPart } from "../parts/catalog";
import { resetCustomParts } from "../parts/customRegistry";
import { SENSOR_ID, sensor, useLibrary } from "../parts/customTesting";
import { resolvePins } from "../parts/types";
import { kicadPlan, kicadSchematic, quote, shownText, uuidOf, voltName } from "./kicad";
import { deep, kid, kids, labelNets, parseSexpr, sheetPins, str, type SExpr } from "./kicadTesting";

const DATE = { date: "2026-12-15" };
const read = (d: Design, lang: "en" | "zh" = "en") => parseSexpr(kicadSchematic(d, lang, DATE));

/** Vizio's own nets as sorted "REF:pin" lists, the refs read from the file's "Vizio id" properties. */
function vizioNets(d: Design, sch: SExpr[]): string[][] {
  const refOf = new Map<string, string>();
  for (const s of kids(sch, "symbol")) {
    const props = new Map(kids(s, "property").map((p) => [str(p[1]), str(p[2])]));
    refOf.set(props.get("Vizio id")!, props.get("Reference")!);
  }
  return buildNets(d)
    .map((n) => n.pins.map((p) => `${refOf.get(p.ref.part)}:${p.ref.pin}`).sort())
    .sort((a, b) => a[0].localeCompare(b[0]));
}

const sorted = (nets: Map<string, string[]>) => [...nets.values()].sort((a, b) => a[0].localeCompare(b[0]));

afterEach(() => resetCustomParts());

describe("KiCad schematic: every example", () => {
  for (const ex of EXAMPLES)
    it(`${ex.id}: well-formed, and its labels join exactly Vizio's nets`, () => {
      const d = ex.build("en");
      const text = kicadSchematic(d, "en", DATE);
      const sch = parseSexpr(text);
      expect(str(sch[0])).toBe("kicad_sch");
      expect(kid(sch, "version")?.[1]).toBe("20231120");
      // Nothing KiCad 8 doesn't know (see KICAD_SCH_VERSION).
      for (const later of ["embedded_fonts", "hide", "body_style", "in_pos_files", "duplicate_pin_numbers_are_jumpers", "jumper_pin_groups"])
        expect(deep(sch, later), later).toEqual([]);
      expect(kids(sch, "symbol")).toHaveLength(d.parts.length);
      expect(sorted(labelNets(sch))).toEqual(vizioNets(d, sch));
      // Every pin end on the 100 mil grid, so KiCad's own wiring snaps to it.
      for (const p of sheetPins(sch)) {
        expect(Math.abs(p.x / 2.54 - Math.round(p.x / 2.54)), `${p.ref}:${p.pin} x`).toBeLessThan(1e-6);
        expect(Math.abs(p.y / 2.54 - Math.round(p.y / 2.54)), `${p.ref}:${p.pin} y`).toBeLessThan(1e-6);
      }
      // UUIDs are all different.
      const ids = deep(sch, "uuid").map((u) => str(u[1]));
      expect(new Set(ids).size).toBe(ids.length);
    });

  it("each symbol has one pin per pin of its part (the lines of a port only with a cable in it), numbered by Vizio's pin id", () => {
    for (const ex of EXAMPLES) {
      const d = ex.build("en");
      const pins = sheetPins(read(d));
      for (const part of d.parts) {
        const def = getPart(part.type)!;
        const cabled = new Set(d.cables.flatMap((c) => [c.a, c.b]).filter((e) => e.part === part.id).map((e) => e.port));
        const want = resolvePins(def, part.settings)
          .filter((p) => !p.port || cabled.has(p.port.id))
          .map((p) => p.id)
          .sort();
        expect(pins.filter((p) => p.part === part.id).map((p) => p.pin).sort(), `${ex.id} ${part.name}`).toEqual(want);
      }
    }
  });

  it("no two symbols' drawings overlap", () => {
    for (const ex of EXAMPLES) {
      const sch = read(ex.build("en"));
      const boxes = kids(sch, "symbol").map((s) => {
        const props = new Map(kids(s, "property").map((p) => [str(p[1]), p]));
        const ref = str(props.get("Reference")![2]);
        const mine = sheetPins(sch).filter((p) => p.ref === ref);
        const ys = mine.map((p) => p.y);
        const xs = mine.map((p) => p.x);
        const top = Number(kid(props.get("Reference")!, "at")![2]);
        return { ref, left: Math.min(...xs), right: Math.max(...xs), top, bottom: Math.max(...ys) };
      });
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const apart = a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;
          expect(apart, `${ex.id}: ${a.ref} and ${b.ref}`).toBe(true);
        }
    }
  });
});

describe("KiCad schematic: what each symbol says", () => {
  it("names a pin by its printed label, types it only where the kind is certain, and gives no footprint", () => {
    const sch = read(obstacleCar("en"));
    const uno = kids(kid(sch, "lib_symbols")!, "symbol").find((s) => str(s[1]) === "vizio:arduino-uno-r3")!;
    const pins = deep(uno, "pin").map((p) => ({ type: str(p[1]), name: str(kid(p, "name")![1]), number: str(kid(p, "number")![1]) }));
    expect(pins).toContainEqual({ type: "bidirectional", name: "D9", number: "d9" });
    expect(pins).toContainEqual({ type: "power_in", name: "GND", number: "gnd1" });
    expect(pins).toContainEqual({ type: "passive", name: "5V", number: "5v" }); // a rail: in or out by how the board is fed
    expect(pins).toContainEqual({ type: "passive", name: "AREF", number: "aref" });
    const inst = kids(sch, "symbol").map((s) => new Map(kids(s, "property").map((p) => [str(p[1]), str(p[2])])));
    for (const p of inst) expect(p.get("Footprint")).toBe("");
    const unoProps = inst.find((p) => p.get("Vizio part") === "arduino-uno-r3")!;
    expect(unoProps.get("Reference")).toBe("U1");
    expect(unoProps.get("Value")).toBe("Arduino Uno R3");
    expect(unoProps.get("Datasheet")).toBe(getPart("arduino-uno-r3")!.sources[0]);
  });

  it("gives designators by kind, numbered in design order", () => {
    const refs = kicadPlan(obstacleCar("en")).symbols.map((s) => `${s.def.id}=${s.ref}`);
    expect(refs).toEqual(expect.arrayContaining(["arduino-uno-r3=U1", "l298n=U3", "aa-pack-6=BT1", "tt-gear-motor=M1", "tt-gear-motor=M2"]));
    const b = builder();
    b.add("push-button-6mm");
    b.add("relay-module-5v-1ch");
    b.add("power-supply-12v-5a");
    b.add("led-5mm");
    b.add("push-button-6mm");
    expect(kicadPlan(b.design).symbols.map((s) => s.ref)).toEqual(["SW1", "K1", "PS1", "D1", "SW2"]);
  });

  it("names a supply's net by its voltage and a ground net GND, only where the data says so; the rest after a pin", () => {
    const names = kicadPlan(obstacleCar("en")).nets.map((n) => n.name);
    expect(names).toEqual(expect.arrayContaining(["GND", "+5V", "+9V", "Net-U1-D4"]));
    // A supply net that isn't live (nothing powers the board) has no voltage name.
    const b = builder();
    const reg = b.add("lm2596");
    const sensor = b.add("hc-sr04");
    b.wire([reg, "out_plus"], [sensor, "vcc"]);
    expect(kicadPlan(b.design).nets.map((n) => n.name)).toEqual([expect.stringMatching(/^Net-U1-/)]);
    expect([5, 3.3, 12, 7.4, 1.25, 0.5, 1.05, 4.999].map(voltName)).toEqual(["5V", "3V3", "12V", "7V4", "1V25", "0V5", "1V05", "5V"]);
  });

  it("every net name is unique (whatever its case), stable, and plain label text", () => {
    for (const ex of EXAMPLES) {
      const names = kicadPlan(ex.build("en")).nets.map((n) => n.name);
      expect(new Set(names.map((n) => n.toLowerCase())).size, ex.id).toBe(names.length);
      for (const n of names) expect(n, ex.id).toMatch(/^[A-Za-z0-9_.+-]+$/);
    }
  });

  it("lists a cable that joins no pin, and every cable's ends", () => {
    const b = builder();
    const x5 = b.add("rdk-x5");
    const poe = b.add("rdk-x5-poe-module");
    b.cable([x5, "poe"], [poe, "poe"]);
    const sch = read(b.design);
    const note = str(kid(sch, "text")![1]);
    expect(note).toContain(kicadMessages.en.cablesHead);
    expect(note).toContain(`${kicadMessages.en.cableNoPins}`);
  });
});

describe("KiCad schematic: text", () => {
  it("escapes quotes, backslashes and line breaks", () => {
    expect(quote('a "b" \\c\nd')).toBe('"a \\"b\\" \\\\c\\nd"');
    expect(parseSexpr(`(x ${quote('a "b" \\c\nd\te')})`)).toEqual(["x", { q: 'a "b" \\c\nd\te' }]);
    expect(quote("a\u0007b\u202ec")).toBe('"abc"');
    expect(shownText("~{RST} x^{2} ${VAR} a_{b}")).toBe("~ {RST} x^ {2} $ {VAR} a_ {b}");
    expect(shownText("~")).toBe("~ ");
  });

  it("a name with quotes, backslashes and a line break reads back as written, on one line where KiCad wants one", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    let d = renameDesign(b.design, 'My "best" \\ robot');
    d = renamePart(d, uno, 'Brain "A"\\B');
    // A design from a file can carry a line break in a name.
    d = { ...d, parts: d.parts.map((p) => ({ ...p, name: "Line one\nline two" })) };
    const text = kicadSchematic(d, "en", DATE);
    const sch = parseSexpr(text);
    expect(str(kid(kid(sch, "title_block")!, "title")![1])).toBe('My "best" \\ robot');
    expect(str(kid(sch, "text")![1]).split("\n")[0]).toBe('My "best" \\ robot');
    const props = new Map(kids(kids(sch, "symbol")[0], "property").map((p) => [str(p[1]), str(p[2])]));
    expect(props.get("Vizio name")).toBe("Line one line two");
    // No raw line break inside any quoted string (parseSexpr refuses one).
    expect(() => parseSexpr(text)).not.toThrow();
  });

  it("the same design gives the same file; another date changes only the date", () => {
    const d = obstacleCar("en");
    expect(kicadSchematic(d, "en", DATE)).toBe(kicadSchematic(d, "en", DATE));
    const other = kicadSchematic(d, "en", { date: "2027-01-02" });
    const diff = kicadSchematic(d, "en", DATE)
      .split("\n")
      .filter((l, i) => l !== other.split("\n")[i]);
    expect(diff.length).toBeGreaterThan(0);
    for (const l of diff) expect(l).toContain("2026-12-15");
    expect(uuidOf("a", "b")).toBe(uuidOf("a", "b"));
    expect(uuidOf("a", "b")).not.toBe(uuidOf("ab"));
    expect(uuidOf("x")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("a design with nothing in it is still a sheet KiCad reads", () => {
    const sch = read(newDesign("Empty"));
    expect(kids(sch, "symbol")).toEqual([]);
    expect(kids(sch, "label")).toEqual([]);
    expect(str(kid(sch, "paper")![1])).toBe("A4");
    expect(str(kid(sch, "text")![1])).toContain(kicadMessages.en.pinNumbers);
  });

  it("an own part is a symbol like any other, with no datasheet", () => {
    useLibrary(sensor());
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const own = b.add(SENSOR_ID);
    b.wire([uno, "a0"], [own, "p3"]);
    b.wire([uno, "gnd1"], [own, "p2"]);
    const sch = read(b.design);
    const sym = kids(sch, "symbol").find((s) => kids(s, "property").some((p) => str(p[1]) === "Vizio part" && str(p[2]) === SENSOR_ID))!;
    const props = new Map(kids(sym, "property").map((p) => [str(p[1]), str(p[2])]));
    expect(props.get("Value")).toBe("Soil probe");
    expect(props.get("Datasheet")).toBe("");
    expect(props.get("Reference")).toBe("U2");
    expect(sorted(labelNets(sch))).toEqual(vizioNets(b.design, sch));
    expect(sheetPins(sch).filter((p) => p.ref === "U2").map((p) => p.pin)).toEqual(["p1", "p2", "p3"]);
  });

  it("a part Vizio has no data for is left off and named in the note", () => {
    const b = builder();
    b.add("arduino-uno-r3");
    const d: Design = { ...b.design, parts: [...b.design.parts, { id: "gone", type: "no-such-part", name: "Mystery box", x: 0, y: 0, settings: {} }] };
    const sch = read(d);
    expect(kids(sch, "symbol")).toHaveLength(1);
    expect(str(kid(sch, "text")![1])).toContain(kicadMessages.en.leftOut(["Mystery box"]));
  });

  it("in Chinese: the note and pin notes are Chinese, the nets and pins are the same", () => {
    const d = obstacleCar("zh");
    const en = parseSexpr(kicadSchematic(d, "en", DATE));
    const zh = parseSexpr(kicadSchematic(d, "zh", DATE));
    expect(labelNets(zh)).toEqual(labelNets(en));
    const note = str(kid(zh, "text")![1]);
    expect(note).toContain(kicadMessages.zh.pinNumbers);
    expect(note).toContain(kicadMessages.zh.exported("2026-12-15"));
    // Only the design's and parts' own names are left in English.
    const names = [...d.parts.map((p) => p.name), ...d.parts.map((p) => getPart(p.type)!.name), d.name];
    expect(strayEnglish(note, [...PART_TEXT_NAMES, ...names, "Vizio", "KiCad"])).toEqual([]);
    const pinNames = (s: SExpr[]) => deep(kid(s, "lib_symbols")!, "pin").map((p) => str(kid(p, "number")![1]));
    expect(pinNames(zh)).toEqual(pinNames(en));
  });
});
