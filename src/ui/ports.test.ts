import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { getPart } from "../parts/catalog";
import { findPort } from "./ports";

describe("findPort", () => {
  it("finds the placed part, its definition and the port", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const d = b.design;
    const def = getPart("raspberry-pi-5")!;
    expect(findPort(d, { part: pi, port: "cam1" })).toEqual({
      part: d.parts[0],
      def,
      port: def.ports!.find((p) => p.id === "cam1"),
    });
  });

  it("gives null for a missing part, a missing port or an unknown part type", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const d = b.design;
    expect(findPort(d, { part: "nope", port: "cam1" })).toBeNull();
    expect(findPort(d, { part: pi, port: "nope" })).toBeNull();
    const unknown = { ...d, parts: [{ ...d.parts[0], type: "gone" }] };
    expect(findPort(unknown, { part: pi, port: "cam1" })).toBeNull();
  });
});
