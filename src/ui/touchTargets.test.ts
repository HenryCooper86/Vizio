import { describe, expect, it } from "vitest";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { UI } from "../i18n/ui";
import { MAX_ZOOM, MIN_ZOOM, screenToCanvas } from "./viewport";
import { hintFor, pinchView } from "./touchTargets";

describe("pinchView", () => {
  const view = { x: 10, y: 20, zoom: 1 };

  it("zooms by the spread and keeps the canvas point under the midpoint", () => {
    const start: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 100, y: 100 }, { x: 200, y: 100 }];
    const now: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 50, y: 100 }, { x: 250, y: 100 }];
    const next = pinchView(view, start, now);
    expect(next.zoom).toBeCloseTo(2);
    // the midpoint did not move, so the canvas point under it is unchanged
    const m = { x: 150, y: 100 };
    const before = screenToCanvas(view, m);
    const after = screenToCanvas(next, m);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("pans by how far the midpoint moved", () => {
    const start: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const now: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 30, y: 40 }, { x: 130, y: 40 }];
    expect(pinchView(view, start, now)).toEqual({ x: 40, y: 60, zoom: 1 });
  });

  it("clamps the zoom", () => {
    const start: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 100, y: 0 }, { x: 110, y: 0 }];
    expect(pinchView(view, start, [{ x: 0, y: 0 }, { x: 1000, y: 0 }]).zoom).toBe(MAX_ZOOM);
    const wide: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 0, y: 0 }, { x: 1000, y: 0 }];
    expect(pinchView(view, wide, [{ x: 500, y: 0 }, { x: 501, y: 0 }]).zoom).toBe(MIN_ZOOM);
  });

  it("treats fingers that started together as no zoom", () => {
    const p = { x: 5, y: 5 };
    expect(pinchView(view, [p, p], [{ x: 0, y: 0 }, { x: 90, y: 0 }]).zoom).toBe(1);
  });
});

describe("hintFor", () => {
  const { design } = addPart(newDesign(), "pi-pico-2", { x: 0, y: 0 });
  const name = design.parts[0].name;
  const id = design.parts[0].id;

  it("names a pin in English, as printed", () => {
    const end = { kind: "pin", ref: { part: id, pin: "pin1" } } as const;
    expect(hintFor(design, end, UI.en, "en")).toBe(`${name} · GP0 (pin 1) — tap the other pin`);
  });

  it("names the same pin in Chinese with the annotation rewritten and the printed label kept", () => {
    const end = { kind: "pin", ref: { part: id, pin: "pin1" } } as const;
    expect(hintFor(design, end, UI.zh, "zh")).toBe(`${name} · GP0（1 脚）——点按另一个引脚`);
  });

  it("names a port in both languages", () => {
    const { design: d } = addPart(newDesign(), "dc-power-supply-12v", { x: 0, y: 0 });
    const end = { kind: "port", ref: { part: d.parts[0].id, port: "dc" } } as const;
    expect(hintFor(d, end, UI.en, "en")).toBe(`${d.parts[0].name} · DC plug — tap the other port`);
    expect(hintFor(d, end, UI.zh, "zh")).toBe(`${d.parts[0].name} · DC 插头——点按另一个接口`);
  });

  it("gives nothing for an end that is not in the design", () => {
    expect(hintFor(design, { kind: "pin", ref: { part: "nope", pin: "x" } }, UI.en, "en")).toBeNull();
    expect(hintFor(design, { kind: "port", ref: { part: id, port: "nope" } }, UI.en, "en")).toBeNull();
  });
});
