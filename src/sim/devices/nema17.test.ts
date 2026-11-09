import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { Device, DeviceContext } from "../types";
import { nema17 } from "./nema17";

const ctx = (neighbours: Record<string, { device: Device; pin: string }>): DeviceContext => ({
  partId: "n",
  part: { id: "n", type: "nema17-stepper", name: "", x: 0, y: 0, settings: {} },
  def: getPart("nema17-stepper")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: (pin) => neighbours[pin] ?? null,
});

describe("NEMA 17", () => {
  it("shows its driver's rotor angle", () => {
    const driver = { rotor: () => 37.8 } as unknown as Device;
    const m = nema17(ctx({ b1: { device: driver, pin: "out2a" } }));
    expect(m.visual(0)).toEqual({ kind: "stepper", angle: 37.8 });
  });

  it("is at 0 with no driver", () => {
    expect(nema17(ctx({})).visual(0)).toEqual({ kind: "stepper", angle: 0 });
  });
});
