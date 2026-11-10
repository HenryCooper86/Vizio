// The reasons a listed part is not simulated, for a part type whose factory
// is taken away (every non-board part in the catalog has one now).

import { describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { simModel } from "./model";

vi.mock("./devices", async (original) => {
  const real = await original<typeof import("./devices")>();
  return {
    ...real,
    deviceFactory: (type: string) =>
      type === "hc05-bluetooth" || type === "pi-camera-module-3" ? null : real.deviceFactory(type),
  };
});

const model = (d: Design, boardId: string) => simModel(d, runChecks(d), boardId);

describe("simModel without a factory", () => {
  it("a ready part wired to the board with no model is no-model", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const h = b.add("hc05-bluetooth");
    b.wire([h, "vcc"], [esp, "5v"]);
    b.wire([h, "gnd"], [esp, "gnd1"]);
    b.wire([h, "txd"], [esp, "gpio16"]);
    b.wire([h, "rxd"], [esp, "gpio17"]);
    expect(runChecks(b.design)).toEqual([]);
    const m = model(b.design, esp);
    expect(m.devices.map((x) => x.why)).toEqual([{ status: "no-model" }]);
    expect(m.serialInto("gpio16")).toBeNull();
  });

  it("a cable's far end with neither pins nor a model (a plain plug) is not listed at all", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const cam = b.add("pi-camera-module-3");
    b.cable([pi, "cam0"], [cam, "cam"]);
    expect(model(b.design, pi).devices).toEqual([]);
  });
});
