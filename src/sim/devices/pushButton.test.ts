import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext, Level } from "../types";
import { pushButton } from "./pushButton";

const ctx = (fixed: Record<string, Level | null>): DeviceContext => ({
  partId: "b",
  part: { id: "b", type: "push-button-6mm", name: "", x: 0, y: 0, settings: {} },
  def: getPart("push-button-6mm")!,
  random: () => 0,
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});

describe("push button", () => {
  it("to GND (pull-up wiring): holds nothing when released, 0 while held", () => {
    // Board pin on leg 1, legs 3 and 4 on GND (the tie puts both on it).
    const b = pushButton(ctx({ p3: 0, p4: 0 }));
    expect(b.read("p1", 0)).toBeNull();
    b.setScene("pressed", true);
    expect(b.read("p1", 0)).toBe(0);
    expect(b.read("p2", 0)).toBe(0);
    expect(b.visual(0)).toEqual({ kind: "button", pressed: true });
    b.setScene("pressed", false);
    expect(b.read("p1", 0)).toBeNull();
  });

  it("to a supply (pull-down wiring): 1 while held", () => {
    const b = pushButton(ctx({ p1: 1, p2: 1 }));
    b.setScene("pressed", true);
    expect(b.read("p3", 0)).toBe(1);
    expect(b.read("p4", 0)).toBe(1);
  });

  it("with nothing fixed on the far side, holds nothing even while held", () => {
    const b = pushButton(ctx({}));
    b.setScene("pressed", true);
    expect(b.read("p1", 0)).toBeNull();
  });

  it("exposes a hold knob", () => {
    const b = pushButton(ctx({}));
    expect(b.scene).toEqual([{ id: "pressed", kind: "hold", value: false }]);
  });
});
