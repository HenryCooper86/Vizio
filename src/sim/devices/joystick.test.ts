// The KY-023 joystick: two analog axes and a switch to ground.

import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { joystick } from "./joystick";

const make = (type: string, volts: number | null = 5): DeviceContext => ({
  partId: "x",
  part: { id: "x", type, name: "", x: 0, y: 0, settings: {} },
  def: getPart(type)!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
  netVolts: () => volts,
});

describe("KY-023 joystick", () => {
  it("centred, both axes sit at half the supply; the knobs run -100 to 100 and reach ground and the supply", () => {
    const d = joystick(make("joystick-ky023", 5));
    expect(d.readAnalog!("vrx", 0)).toBe(2.5);
    expect(d.readAnalog!("vry", 0)).toBe(2.5);
    expect(d.scene.map((k) => [k.id, k.kind])).toEqual([["stickX", "range"], ["stickY", "range"], ["pressed", "hold"]]);
    d.setScene("stickX", 100);
    d.setScene("stickY", -100);
    expect(d.readAnalog!("vrx", 0)).toBe(5);
    expect(d.readAnalog!("vry", 0)).toBe(0);
    d.setScene("stickX", -50);
    expect(d.readAnalog!("vrx", 0)).toBe(1.25);
    d.setScene("stickX", 500);
    expect((d.scene[0] as { value: number }).value).toBe(100);
  });

  it("scales with the supply it is on (3.3 V), and has no reading without one", () => {
    const d = joystick(make("joystick-ky023", 3.3));
    expect(d.readAnalog!("vrx", 0)).toBeCloseTo(1.65, 10);
    expect(joystick(make("joystick-ky023", null)).readAnalog!("vrx", 0)).toBeNull();
    expect(d.readAnalog!("sw", 0)).toBeNull();
  });

  it("SW is pulled to ground while pressed and floats when released", () => {
    const d = joystick(make("joystick-ky023"));
    expect(d.read("sw", 0)).toBeNull();
    d.setScene("pressed", true);
    expect(d.read("sw", 0)).toBe(0);
    expect(d.read("vrx", 0)).toBeNull();
    expect(d.visual(0)).toEqual({ kind: "stick", x: 0, y: 0, pressed: true });
    d.setScene("pressed", false);
    expect(d.read("sw", 0)).toBeNull();
  });
});
