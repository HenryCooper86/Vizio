import { UNLISTED_PIN_LABEL } from "../sim/pinReadout";
import { describe, expect, it } from "vitest";
import { BODIES } from "./bodies";
import { CATALOG, getPart } from "./catalog";
import { SHAPES } from "./shapeData";
import { PCB_ART } from "./shapeData/pcbArt";
import { shapeBounds, type Feature } from "./shapes";
import { defaultSettings, resolvePins } from "./types";

const entries = Object.entries(SHAPES);

describe("board artwork (R170)", () => {
  it("is for parts whose shape has a board of the same size, each with its maker's credit and a Creative Commons ShareAlike licence", () => {
    expect(Object.keys(PCB_ART).sort()).toEqual(["arduino-nano", "arduino-uno-r3", "bme280", "level-shifter-bss138", "pca9685", "tb6612fng"]);
    for (const [id, art] of Object.entries(PCB_ART)) {
      const pcb = SHAPES[id]?.features.find((f): f is Extract<Feature, { kind: "pcb" }> => f.kind === "pcb");
      expect(pcb, id).toBeTruthy();
      expect(Math.abs(pcb!.w - art.size[0]), `${id} length`).toBeLessThan(0.3);
      expect(Math.abs(pcb!.d - art.size[1]), `${id} width`).toBeLessThan(0.3);
      expect(art.licence, id).toMatch(/^CC BY-SA [34]\.0$/);
      expect(art.work && art.by, id).toBeTruthy();
      expect(art.source, id).toMatch(/^https:\/\//);
      expect(art.traces.length % 5 === 0 && art.pads.length % 5 === 0 && art.rings.length % 4 === 0 && art.silk.length % 5 === 0, id).toBe(true);
      expect(art.traces.length, id).toBeGreaterThan(100);
      // Everything drawn lies on the board (a silkscreen outline may run a little past its edge).
      for (let i = 0; i < art.traces.length; i += 5) {
        expect(art.traces[i] >= -0.5 && art.traces[i] <= art.size[0] + 0.5, `${id} trace x`).toBe(true);
        expect(art.traces[i + 1] >= -0.5 && art.traces[i + 1] <= art.size[1] + 0.5, `${id} trace y`).toBe(true);
      }
    }
  });

  it("puts the Uno's drilled pads where its shape puts its header pins", () => {
    const art = PCB_ART["arduino-uno-r3"];
    const headers = SHAPES["arduino-uno-r3"].features.filter((f): f is Extract<Feature, { kind: "header" }> => f.kind === "header");
    expect(headers.length).toBeGreaterThan(3);
    for (const h of headers) {
      let near = false;
      for (let i = 0; i < art.rings.length; i += 4) if (Math.hypot(art.rings[i] - h.x, art.rings[i + 1] - h.y) < 0.2) near = true;
      expect(near, `header at ${h.x},${h.y}`).toBe(true);
    }
  });
});

describe("part shapes (R169)", () => {
  it("are for catalogue parts, and take every feature from the part's sources or the shape's own", () => {
    expect(Object.keys(SHAPES).sort()).toEqual(CATALOG.map((part) => part.id).sort());
    for (const [id, shape] of entries) {
      const part = getPart(id);
      expect(part, id).toBeTruthy();
      const allowed = new Set([...part!.sources, ...(shape.extraSources ?? [])]);
      for (const url of shape.extraSources ?? []) expect(url, id).toMatch(/^https?:\/\//);
      expect(allowed.has(shape.size.source), `${id} size`).toBe(true);
      if (shape.legends) expect(allowed.has(shape.legends.source), id).toBe(true);
      if (shape.surfaceMount) {
        expect(allowed.has(shape.surfaceMount.source), id).toBe(true);
        for (const component of shape.surfaceMount.parts) {
          expect(component.x >= 0 && component.x <= shape.size.w, id).toBe(true);
          expect(component.y >= 0 && component.y <= shape.size.d, id).toBe(true);
        }
      }
      for (const f of shape.features) expect(allowed.has(f.source), `${id} ${f.kind} ${f.source}`).toBe(true);
    }
  });

  it("matches the four RDK boards' distinct USB-A banks", () => {
    const banks = (id: string) => SHAPES[id].features
      .filter((f): f is Extract<Feature, { kind: "box" }> => f.kind === "box" && f.socket?.startsWith("usb") === true)
      .map((f) => f.socket);
    expect(banks("rdk-x3")).toEqual(["usb3", "usb2-stack"]);
    expect(banks("rdk-x3-module")).toEqual(["usb3", "usb3"]);
    expect(banks("rdk-s100")).toEqual(["usb3-stack", "usb3-stack"]);
    expect(banks("rdk-x5")).toEqual(["usb3-stack", "usb3-stack"]);
  });

  it("have positive sizes, and features inside the size they claim (give or take a millimetre)", () => {
    for (const [id, shape] of entries) {
      expect(shape.size.w > 0 && shape.size.d > 0 && shape.size.h > 0, id).toBe(true);
      const [x0, y0, x1, y1, z1] = shapeBounds(shape);
      // A board's size is its PCB; its connectors and a module's antenna reach past it by what its body documents.
      const body = BODIES[id];
      const past = (edges: string[]) =>
        body ? Math.max(0, ...body.connectors.filter((c) => edges.includes(c.edge)).map((c) => c.overhang), ...body.beyond.filter((b) => edges.includes(b.edge)).map((b) => b.mm)) : 0;
      expect(x1 - x0, `${id} width`).toBeLessThanOrEqual(shape.size.w + past(["left"]) + past(["right"]) + 1.5);
      expect(y1 - y0, `${id} depth`).toBeLessThanOrEqual(shape.size.d + past(["top"]) + past(["bottom"]) + 1.5);
      expect(z1, `${id} height`).toBeLessThanOrEqual(shape.size.h + 1.5);
      for (const f of shape.features) {
        const dims = Object.entries(f).filter(([k, v]) => ["w", "d", "h", "t", "diameter", "size"].includes(k) && typeof v === "number");
        for (const [k, v] of dims) expect(v as number, `${id} ${f.kind}.${k}`).toBeGreaterThan(0);
        if (f.kind === "header") expect([2.54, 2.0, 1.27, 1.25], `${id} header pitch`).toContain(f.pitch);
      }
    }
  });

  it("keep a board's shape on its body: the same outline, holes and LEDs, and LEDs lit by pins it has", () => {
    for (const [id, body] of Object.entries(BODIES)) {
      const shape = SHAPES[id];
      if (!shape) continue;
      const pcb = shape.features.find((f): f is Extract<Feature, { kind: "pcb" }> => f.kind === "pcb");
      expect(pcb, id).toBeTruthy();
      expect(pcb!.w, `${id} length`).toBeCloseTo(body.outline.length, 1);
      expect(pcb!.d, `${id} width`).toBeCloseTo(body.outline.width, 1);
      for (const h of body.holes) expect(pcb!.holes?.some(([x, y]) => Math.hypot(x - h.x, y - h.y) < 0.2), `${id} hole ${h.x},${h.y}`).toBe(true);
      const pins = new Set(resolvePins(getPart(id)!, defaultSettings(getPart(id)!)).map((p) => p.id));
      for (const led of shape.features.filter((f): f is Extract<Feature, { kind: "led" }> => f.kind === "led")) {
        if (led.pin && led.pin !== "power" && !(led.pin in UNLISTED_PIN_LABEL)) expect(pins.has(led.pin), `${id} LED pin ${led.pin}`).toBe(true);
        const known = body.leds.find((l) => Math.hypot(l.x - led.x, l.y - led.y) < 1.5);
        if (known) expect(led.pin ?? "", `${id} LED at ${led.x},${led.y}`).toBe(known.pin);
      }
    }
  });
});
