// The studio round's part data (rulings R153): an own part's pin sides,
// colour and icon; an exact editable copy of a catalog part, or none; the
// parts file; a placed part's note and colour.

import { afterEach, describe, expect, it } from "vitest";
import { addPart, duplicatePart, setPartColor, setPartNote } from "../design/commands";
import { cleanNote } from "../design/note";
import { newDesign, parseDesign } from "../design/schema";
import { NOTE_MAX } from "../design/types";
import { PART_ACCENTS } from "./accents";
import { CATALOG, getPart } from "./catalog";
import { CUSTOM_SOURCE, customPartDef, parseCustomPart, specFromCatalog } from "./custom";
import { PREVIEW_PART_ID, customPartSpec, resetCustomParts, setPreviewCustomPart } from "./customRegistry";
import { SENSOR_ID, sensor } from "./customTesting";
import { PARTS_FILE_MAX_CHARS, partsFileText, readPartsFile } from "./partsFile";
import { defaultSettings, resolvePins, type Figure, type PinDef } from "./types";

afterEach(() => resetCustomParts());

const NEW_ID = "custom-11111111-1111-4111-8111-111111111111";

describe("an own part's look and layout", () => {
  it("keeps a pin's side, the colour and the icon, and draws the pin on that side", () => {
    const s = { ...sensor(), accent: "pink", icon: "gauge", pins: sensor().pins.map((p, i) => (i === 2 ? { ...p, side: "top" } : p)) };
    const spec = parseCustomPart(s)!;
    expect(spec).toMatchObject({ accent: "pink", icon: "gauge" });
    expect(spec.pins[2]).toMatchObject({ side: "top" });
    const pins = customPartDef(spec).pins as PinDef[];
    expect(pins.map((p) => p.side)).toEqual(["left", "left", "top"]);
  });

  it("refuses a colour that isn't one of the named ones, a side that isn't an edge, and an icon that isn't a plain name", () => {
    expect(parseCustomPart({ ...sensor(), accent: "#ff0000" })).toBeNull();
    expect(parseCustomPart({ ...sensor(), accent: "url(x)" })).toBeNull();
    expect(parseCustomPart({ ...sensor(), icon: "M0 0<script>" })).toBeNull();
    expect(parseCustomPart({ ...sensor(), icon: "a".repeat(41) })).toBeNull();
    expect(parseCustomPart({ ...sensor(), pins: [{ ...sensor().pins[0], side: "middle" }, ...sensor().pins.slice(1)] })).toBeNull();
  });

  it("a spec made before these fields existed parses to exactly itself", () => {
    expect(JSON.stringify(parseCustomPart(sensor()))).toBe(JSON.stringify(sensor()));
  });

  it("the form's preview is found only under the preview id, and never under a stored part's", () => {
    setPreviewCustomPart({ ...sensor(), name: "Draft" });
    expect(getPart(PREVIEW_PART_ID)?.name).toBe("Draft");
    expect(customPartSpec(PREVIEW_PART_ID)?.id).toBe(PREVIEW_PART_ID);
    expect(getPart(SENSOR_ID)).toBeUndefined();
    setPreviewCustomPart(null);
    expect(getPart(PREVIEW_PART_ID)).toBeUndefined();
  });
});

describe("an editable copy of a catalog part", () => {
  const copyOf = (id: string) => {
    const def = getPart(id)!;
    return specFromCatalog(def, defaultSettings(def), NEW_ID, `${def.name} (my copy)`);
  };
  const value = (f: Figure | { followsPin: string } | undefined) => (f && "value" in f ? f.value : undefined);

  it("carries every label, side and figure of the catalog part, as the maker's own figures", () => {
    for (const def of CATALOG) {
      const spec = specFromCatalog(def, defaultSettings(def), NEW_ID, "Copy");
      if (!spec) continue;
      const src = resolvePins(def, defaultSettings(def));
      const out = customPartDef(spec).pins as PinDef[];
      expect(out.map((p) => p.label), def.id).toEqual(src.map((p) => p.label));
      expect(out.map((p) => p.side), def.id).toEqual(src.map((p) => p.side));
      expect(out.map((p) => p.kind), def.id).toEqual(src.map((p) => p.kind));
      expect(out.map((p) => !!p.required), def.id).toEqual(src.map((p) => !!p.required));
      for (const key of ["minInVolts", "maxInVolts", "drawMa", "typicalMa", "volts", "maxCurrentMa", "logic"] as const) {
        expect(out.map((p) => value(p[key])), `${def.id} ${key}`).toEqual(src.map((p) => value(p[key])));
      }
      expect(out.map((p) => !!p.tolerant5V), def.id).toEqual(src.map((p) => !!p.tolerant5V));
      expect(out.map((p) => !!p.analogOut), def.id).toEqual(src.map((p) => !!p.analogOut));
      expect(out.map((p) => p.needs ?? []), def.id).toEqual(src.map((p) => p.needs ?? []));
      // A level that follows a pin follows the same pin (by position).
      const follows = (pins: PinDef[]) => pins.map((p) => (p.logic && "followsPin" in p.logic ? pins.findIndex((q) => q.id === (p.logic as { followsPin: string }).followsPin) : -1));
      expect(follows(out), def.id).toEqual(follows(src));
      // Every figure of the copy says it is the maker's, never a datasheet's.
      for (const p of out)
        for (const f of Object.values(p))
          if (f && typeof f === "object" && "source" in f) expect(f).toMatchObject({ source: CUSTOM_SOURCE, estimate: true });
    }
  });

  it("is offered for simple modules", () => {
    for (const id of ["hc-sr04", "sg90", "tt-gear-motor", "bme280"]) expect(copyOf(id), id).not.toBeNull();
  });

  it("is refused for anything an own part cannot fully say: boards, settings, sockets, joined pins, switches", () => {
    for (const def of CATALOG) {
      const lossy = def.category === "Boards" || def.settings?.length || def.ports?.length || def.ties?.length || def.switches?.length;
      if (lossy) expect(specFromCatalog(def, defaultSettings(def), NEW_ID, "Copy"), def.id).toBeNull();
    }
    for (const id of ["arduino-uno-r3", "l298n", "relay-module-1ch", "push-button"]) if (getPart(id)) expect(copyOf(id), id).toBeNull();
  });

  it("is refused when a pin carries a fact the form has no field for", () => {
    const def = getPart("hc-sr04")!;
    const pins = resolvePins(def, {});
    const withLimit = { ...def, pins: pins.map((p, i) => (i === 1 ? { ...p, maxSignalVolts: { value: 5.5, source: def.sources[0]! } } : p)) };
    expect(specFromCatalog(withLimit, {}, NEW_ID, "Copy")).toBeNull();
    const withPull = { ...def, pins: pins.map((p, i) => (i === 1 ? { ...p, pullUp: true } : p)) };
    expect(specFromCatalog(withPull, {}, NEW_ID, "Copy")).toBeNull();
  });
});

describe("the parts file", () => {
  it("round-trips the library", () => {
    const parts = [parseCustomPart(sensor())!];
    expect(readPartsFile(partsFileText(parts))).toEqual({ ok: true, parts, skipped: 0 });
  });

  it("keeps the valid parts and counts the rest", () => {
    const text = JSON.stringify({ vizioParts: 1, parts: [sensor(), { ...sensor(), extra: 1 }, sensor(), "nope", null] });
    const r = readPartsFile(text);
    expect(r).toMatchObject({ ok: true, skipped: 4 });
    expect(r.ok && r.parts).toHaveLength(1);
  });

  it("refuses what isn't a parts file, without throwing", () => {
    for (const text of ["", "{", "[]", "null", '{"parts":[]}', '{"vizioParts":2,"parts":[]}', '{"vizioParts":1,"parts":{}}', JSON.stringify(newDesign())])
      expect(readPartsFile(text), text.slice(0, 20)).toEqual({ ok: false, why: "not-parts" });
    expect(readPartsFile(" ".repeat(PARTS_FILE_MAX_CHARS + 1))).toEqual({ ok: false, why: "too-big" });
  });
});

describe("a placed part's note and colour", () => {
  const one = () => {
    const r = addPart(newDesign("T"), "hc-sr04", { x: 0, y: 0 });
    return { d: r.design, id: r.partId! };
  };

  it("sets, trims and clears a note; an unchanged note is no edit", () => {
    const { d, id } = one();
    const noted = setPartNote(d, id, "  front bumper  ");
    expect(noted.parts[0].note).toBe("front bumper");
    expect(setPartNote(noted, id, "front bumper")).toBe(noted);
    const cleared = setPartNote(noted, id, "   ");
    expect(cleared.parts[0]).not.toHaveProperty("note");
    expect(setPartNote(d, "nope", "x")).toBe(d);
  });

  it("caps a note and strips control and direction-override characters, keeping line breaks", () => {
    expect(cleanNote("a\u0000b‮c\r\nd")).toBe("abc\nd");
    expect(cleanNote("x".repeat(NOTE_MAX + 50))).toHaveLength(NOTE_MAX);
    expect(cleanNote(42)).toBe("");
  });

  it("sets and clears a colour, and takes only a named one", () => {
    const { d, id } = one();
    const pink = setPartColor(d, id, "pink");
    expect(pink.parts[0].color).toBe("pink");
    expect(setPartColor(pink, id, "pink")).toBe(pink);
    expect(setPartColor(pink, id, null).parts[0]).not.toHaveProperty("color");
    expect(setPartColor(d, id, "#f00" as never)).toBe(d);
  });

  it("survives a save and load; a bad note or colour in a file drops only itself", () => {
    const { d, id } = one();
    const full = setPartColor(setPartNote(d, id, "front"), id, PART_ACCENTS[3]);
    expect(parseDesign(JSON.parse(JSON.stringify(full))).parts[0]).toMatchObject({ note: "front", color: PART_ACCENTS[3] });
    const raw = JSON.parse(JSON.stringify(full));
    raw.parts[0].note = { evil: true };
    raw.parts[0].color = "javascript:alert(1)";
    const back = parseDesign(raw);
    expect(back.parts).toHaveLength(1);
    expect(back.parts[0]).not.toHaveProperty("note");
    expect(back.parts[0]).not.toHaveProperty("color");
  });

  it("a design without them loads exactly as before, and a duplicate keeps both", () => {
    const { d, id } = one();
    expect(parseDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
    const full = setPartColor(setPartNote(d, id, "front"), id, "teal");
    const dup = duplicatePart(full, id).design;
    expect(dup.parts[1]).toMatchObject({ note: "front", color: "teal" });
  });
});
