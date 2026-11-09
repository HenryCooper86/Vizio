import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { tcrt5000 } from "./tcrt5000";

const ctx = (vcc: number | null): DeviceContext => ({
  partId: "l",
  part: { id: "l", type: "tcrt5000", name: "", x: 0, y: 0, settings: {} },
  def: getPart("tcrt5000")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
  netVolts: (pin) => (pin === "vcc" ? vcc : null),
});

describe("TCRT5000", () => {
  it("DO is low over a light surface and high over a dark one (ruling)", () => {
    const s = tcrt5000(ctx(5));
    expect(s.scene).toEqual([{ id: "dark", kind: "toggle", value: false }]);
    expect(s.read("do", 0)).toBe(0);
    expect(s.visual(0)).toEqual({ kind: "line", dark: false });
    s.setScene("dark", true);
    expect(s.read("do", 0)).toBe(1);
    expect(s.visual(0)).toEqual({ kind: "line", dark: true });
  });

  it("AO is 0 V over light and the module's VCC over dark", () => {
    const s = tcrt5000(ctx(3.3));
    expect(s.readAnalog!("ao", 0)).toBe(0);
    s.setScene("dark", true);
    expect(s.readAnalog!("ao", 0)).toBe(3.3);
    expect(s.readAnalog!("do", 0)).toBeNull();
  });

  it("AO gives nothing over dark when its VCC carries no known supply", () => {
    const s = tcrt5000(ctx(null));
    s.setScene("dark", true);
    expect(s.readAnalog!("ao", 0)).toBeNull();
  });
});
