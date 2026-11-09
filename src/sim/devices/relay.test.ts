import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext, Level } from "../types";
import { relay } from "./relay";

const ctx = (fixed: Record<string, Level>): DeviceContext => ({
  partId: "r",
  part: { id: "r", type: "relay-module-5v-1ch", name: "", x: 0, y: 0, settings: {} },
  def: getPart("relay-module-5v-1ch")!,
  random: () => 0,
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});
const hi = { kind: "level" as const, level: 1 as const };
const lo = { kind: "level" as const, level: 0 as const };

describe("relay module (active LOW)", () => {
  it("off at rest: COM joins NC", () => {
    const r = relay(ctx({ no: 1, nc: 0 }));
    expect(r.visual(0)).toEqual({ kind: "relay", on: false });
    expect(r.read("com", 0)).toBe(0); // NC's net is on GND
    expect(r.read("no", 0)).toBeNull(); // open
  });

  it("IN low turns the coil on: COM joins NO", () => {
    const r = relay(ctx({ no: 1, nc: 0, com: 0 }));
    r.write("in", lo, 0);
    expect(r.visual(0)).toEqual({ kind: "relay", on: true });
    expect(r.read("com", 0)).toBe(1);
    expect(r.read("no", 0)).toBe(0);
    expect(r.read("nc", 0)).toBeNull();
    r.write("in", hi, 0);
    expect(r.visual(0)).toEqual({ kind: "relay", on: false });
    expect(r.read("nc", 0)).toBe(0);
  });

  it("IN tied to GND holds it on; an undriven IN leaves it off", () => {
    expect(relay(ctx({ in: 0 })).visual(0)).toEqual({ kind: "relay", on: true });
    const r = relay(ctx({}));
    r.write("in", lo, 0);
    r.write("in", { kind: "float" }, 0);
    expect(r.visual(0)).toEqual({ kind: "relay", on: false });
  });
});
