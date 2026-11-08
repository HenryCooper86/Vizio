import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildNets, pinKey } from "../checks/nets";
import { TEST_SUPPLY, builder } from "../checks/testing";
import { setTestParts } from "../parts/catalog";
import type { PartDef } from "../parts/types";
import type { TutorialDef } from "./defs";
import { stepState } from "./steps";

const SRC = "https://example.com/test-fixture";

// Two header grounds, g1 and g2, each tied to the ground line of a USB-C port.
const FIXTURE: PartDef = {
  id: "test-ground-tie",
  name: "Test ground tie",
  category: "Helpers",
  description: "Test fixture: grounds tied through a port line.",
  keywords: [],
  priceUsd: 0,
  sources: [SRC],
  pins: [
    { id: "g1", label: "GND1", kind: "ground", group: "header", side: "left" },
    { id: "g2", label: "GND2", kind: "ground", group: "header", side: "left" },
    {
      id: "usb-gnd",
      label: "GND",
      kind: "ground",
      group: "port",
      side: "bottom",
      port: { id: "usb", line: "gnd" },
    },
  ],
  ties: [
    ["g1", "usb-gnd"],
    ["usb-gnd", "g2"],
  ],
  ports: [{ id: "usb", label: "USB-C", type: "usb-c" }],
};

const DEF: TutorialDef = {
  id: "first-wiring",
  parts: { x: FIXTURE.id },
  steps: [
    {
      id: "ground",
      kind: "wire",
      pairs: [{ pin: { key: "x", pin: "g1" }, to: { key: "x", pin: "g2" } }],
    },
  ],
};

describe("ground pairs through an idle port line", () => {
  beforeAll(() => setTestParts([FIXTURE, TEST_SUPPLY]));
  afterAll(() => setTestParts(null));

  const sameNet = (d: ReturnType<typeof builder>["design"], a: string, b: string) =>
    buildNets(d).some((n) => {
      const keys = n.pins.map((p) => pinKey(p.ref));
      return keys.includes(a) && keys.includes(b);
    });

  it("is not met with nothing in the port, and the nets agree", () => {
    const b = builder();
    const x = b.add(FIXTURE.id);
    expect(sameNet(b.design, `${x}:g1`, `${x}:g2`)).toBe(false);
    expect(stepState(DEF, b.design, [], false).step).toBe("ground");
  });

  it("is met with a cable in the port, and the nets agree", () => {
    const b = builder();
    const x = b.add(FIXTURE.id);
    const s = b.add("test-supply");
    b.cable([x, "usb"], [s, "usb"]);
    expect(sameNet(b.design, `${x}:g1`, `${x}:g2`)).toBe(true);
    expect(stepState(DEF, b.design, [], false).step).not.toBe("ground");
  });
});
