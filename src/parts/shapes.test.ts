import { describe, expect, it } from "vitest";
import { BODIES } from "./bodies";
import { getPart } from "./catalog";
import { SHAPES } from "./shapeData";
import { shapeBounds, type Feature } from "./shapes";
import { defaultSettings, resolvePins } from "./types";

const entries = Object.entries(SHAPES);

describe("part shapes (R169)", () => {
  it("are for catalogue parts, and take every feature from the part's sources or the shape's own", () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const [id, shape] of entries) {
      const part = getPart(id);
      expect(part, id).toBeTruthy();
      const allowed = new Set([...part!.sources, ...(shape.extraSources ?? [])]);
      for (const url of shape.extraSources ?? []) expect(url, id).toMatch(/^https?:\/\//);
      expect(allowed.has(shape.size.source), `${id} size`).toBe(true);
      for (const f of shape.features) expect(allowed.has(f.source), `${id} ${f.kind} ${f.source}`).toBe(true);
    }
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
        if (f.kind === "header") expect([2.54, 2.0, 1.27], `${id} header pitch`).toContain(f.pitch);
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
        if (led.pin && led.pin !== "power" && led.pin !== "gp25") expect(pins.has(led.pin), `${id} LED pin ${led.pin}`).toBe(true);
        const known = body.leds.find((l) => Math.hypot(l.x - led.x, l.y - led.y) < 1.5);
        if (known) expect(led.pin ?? "", `${id} LED at ${led.x},${led.y}`).toBe(known.pin);
      }
    }
  });
});
