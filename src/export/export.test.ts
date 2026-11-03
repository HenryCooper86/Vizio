import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renamePart } from "../design/commands";
import { builder, installTestPorts, removeTestPorts } from "../checks/testing";
import { designJson, importDesignJson } from "./json";
import { partsListCsv, pinTableCsv } from "./csv";

function withSonarNamed(name: string) {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const sonar = b.add("hc-sr04");
  b.wire([uno, "d5"], [sonar, "trig"]);
  return renamePart(b.design, sonar, name);
}

describe("csv", () => {
  it("neutralizes formulas", () => {
    const csv = pinTableCsv(withSonarNamed('=HYPERLINK("x")'));
    expect(csv).toContain(`"'=HYPERLINK(""x"") · Trig"`);
    for (const lead of ["+", "-", "@"]) {
      const out = pinTableCsv(withSonarNamed(`${lead}cmd`));
      expect(out).toContain(`"'${lead}cmd · Trig"`);
    }
  });

  it("quotes commas and quotes", () => {
    const csv = pinTableCsv(withSonarNamed('Eyes, "left"'));
    expect(csv).toContain('"Eyes, ""left"" · Trig"');
  });

  it("writes headers, CRLF and a total row", () => {
    const d = withSonarNamed("Sonar");
    const pins = pinTableCsv(d).split("\r\n");
    expect(pins[0]).toBe("From,To,Type");
    expect(pins[1].endsWith(",signal")).toBe(true);
    const parts = partsListCsv(d).split("\r\n");
    expect(parts[0]).toBe("Part,Quantity,Unit price (USD approx.),Line total (USD approx.)");
    expect(parts[parts.length - 1]).toMatch(/^Total,,,\d+\.\d\d$/);
  });
});

describe("json", () => {
  it("round-trips with a fresh id", () => {
    const d = withSonarNamed("Sonar");
    const back = importDesignJson(designJson(d));
    expect(back.id).not.toBe(d.id);
    expect(back.name).toBe(d.name);
    expect(back.parts).toEqual(d.parts);
  });

  it("rejects bad json", () => {
    expect(() => importDesignJson("{nope")).toThrow("This file isn't a Vizio design.");
    expect(() => importDesignJson('{"schema":1}')).toThrow(/^This file isn't a Vizio design\. /);
    expect(() => importDesignJson(" ".repeat(5_000_001))).toThrow("This file isn't a Vizio design.");
  });
});

describe("csv with cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  it("CSV includes cable rows", () => {
    const b = builder();
    const board = b.add("test-board");
    const cam = b.add("test-camera");
    b.cable([cam, "cam"], [board, "cam1"]);
    expect(pinTableCsv(b.design).split("\r\n")[1]).toBe("Test camera Camera ribbon,Test board CAM 1,Test csi-15 cable");
    expect(partsListCsv(b.design)).toContain("Test csi-15 cable,1,2.50,2.50");
  });
});
