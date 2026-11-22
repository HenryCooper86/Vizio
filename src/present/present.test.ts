// The presentation's stops and its link.

import { describe, expect, it } from "vitest";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { presentBase, presentRequested, withoutPresent } from "./link";
import { presentStops, stepFrom } from "./stops";

describe("presentation stops", () => {
  it("is the whole design alone when there are no parts", () => {
    expect(presentStops(newDesign("Empty"))).toEqual([{ kind: "overview" }]);
  });

  it("starts with the whole design, then every part once", () => {
    const car = obstacleCar();
    const stops = presentStops(car);
    expect(stops[0]).toEqual({ kind: "overview" });
    expect(stops.slice(1).map((s) => (s.kind === "part" ? s.id : "")).sort()).toEqual(car.parts.map((p) => p.id).sort());
  });

  it("reads rows top to bottom and each row left to right", () => {
    let d = newDesign("Rows");
    const place = (type: string, x: number, y: number) => {
      const r = addPart(d, type, { x, y });
      d = r.design;
      return r.partId!;
    };
    const lowLeft = place("hc-sr04", 0, 400);
    const topRight = place("hc-sr04", 600, 20);
    const topLeft = place("arduino-uno-r3", 100, 60); // a little lower than its neighbour, still the top row
    const lowRight = place("hc-sr04", 500, 380);
    expect(presentStops(d).slice(1).map((s) => (s.kind === "part" ? s.id : ""))).toEqual([topLeft, topRight, lowLeft, lowRight]);
  });

  it("names a stop as the part is named in the design", () => {
    const car = obstacleCar();
    const names = presentStops(car).flatMap((s) => (s.kind === "part" ? [s.name] : []));
    expect(names.sort()).toEqual(car.parts.map((p) => p.name).sort());
  });

  it("steps without leaving the list", () => {
    expect(stepFrom(0, 1, 4)).toBe(1);
    expect(stepFrom(3, 1, 4)).toBe(3);
    expect(stepFrom(0, -1, 4)).toBe(0);
    expect(stepFrom(2, -1, 4)).toBe(1);
    expect(stepFrom(0, 1, 1)).toBe(0);
  });
});

describe("a presentation link", () => {
  it("is asked for by the address's parameter, whatever its value", () => {
    expect(presentRequested("?present=1")).toBe(true);
    expect(presentRequested("?a=b&present")).toBe(true);
    expect(presentRequested("")).toBe(false);
    expect(presentRequested("?presented=1")).toBe(false);
  });
  it("is the page's own address with the parameter, ready for the design's fragment", () => {
    expect(presentBase("https://vizio.example", "/app")).toBe("https://vizio.example/app?present=1");
  });
  it("loses only its own parameter when the presentation ends", () => {
    expect(withoutPresent("?present=1")).toBe("");
    expect(withoutPresent("?a=b&present=1&c=d")).toBe("?a=b&c=d");
    expect(withoutPresent("")).toBe("");
  });
});
