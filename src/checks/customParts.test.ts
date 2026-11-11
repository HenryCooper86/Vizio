// The checks, tables and exports treat the maker's own part like any part
// (rulings R151): wrong wiring gets the same warnings, right wiring none and
// a ready part; the pin table, parts list, summary and CSV include it, its
// text escaped and its source never a link.

import { afterEach, describe, expect, it } from "vitest";
import { partsListCsv, pinTableCsv } from "../export/csv";
import { summaryHtml } from "../export/summary";
import { CUSTOM_SOURCE } from "../parts/custom";
import { resetCustomParts, setDesignCustomParts } from "../parts/customRegistry";
import { I2C_ID, SENSOR_ID, i2c, motor, sensor, useLibrary } from "../parts/customTesting";
import { partsList } from "../tables/partsList";
import { pinTable } from "../tables/pinTable";
import { runChecks } from "./index";
import { readyParts } from "./ready";
import { builder } from "./testing";

afterEach(() => resetCustomParts());

/** The sensor on an Uno: VCC on `vcc`, GND, OUT on A0. */
function probeOn(vcc: "3v3" | "5v") {
  useLibrary(sensor(), i2c(), motor());
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const probe = b.add(SENSOR_ID);
  b.wire([probe, "p1"], [uno, vcc]);
  b.wire([probe, "p2"], [uno, "gnd1"]);
  b.wire([probe, "p3"], [uno, "a0"]);
  setDesignCustomParts(b.design.customParts);
  return { d: b.design, uno, probe };
}

describe("an own part in the checks", () => {
  it("a 3.3 V sensor on the Uno's 5V gets rule 3's over-voltage warning, naming its own figure", () => {
    const { d, probe } = probeOn("5v");
    const w = runChecks(d);
    const over = w.filter((x) => x.rule === "power-wrong-place" && x.parts.includes(probe));
    expect(over).toHaveLength(1);
    expect(over[0].severity).toBe("problem");
    expect(`${over[0].what} ${over[0].why}`).toContain("3.6");
    expect(readyParts(d, w).has(probe)).toBe(false);
  });

  it("wired right it has no warnings and is ready", () => {
    const { d, probe, uno } = probeOn("3v3");
    const w = runChecks(d);
    expect(w).toEqual([]);
    expect(readyParts(d, w)).toEqual(new Set([uno, probe]));
  });

  it("an I²C part's SDA and SCL on pins without I²C get the pin-capability warning; on A4/A5 none", () => {
    useLibrary(i2c());
    const wire = (sda: string, scl: string) => {
      const b = builder();
      const uno = b.add("arduino-uno-r3");
      const light = b.add(I2C_ID);
      b.wire([light, "p1"], [uno, "5v"]);
      b.wire([light, "p2"], [uno, "gnd1"]);
      b.wire([light, "p3"], [uno, sda]);
      b.wire([light, "p4"], [uno, scl]);
      setDesignCustomParts(b.design.customParts);
      return { d: b.design, light };
    };
    const wrong = wire("d2", "d3");
    const caps = runChecks(wrong.d).filter((x) => x.rule === "pin-capability");
    expect(caps.length).toBeGreaterThan(0);
    expect(caps.every((x) => x.parts.includes(wrong.light))).toBe(true);
    expect(caps.map((x) => x.what).join(" ")).toMatch(/I²C|SDA|SCL/);
    const right = wire("a4", "a5");
    expect(runChecks(right.d)).toEqual([]);
  });

  it("an unwired required pin is a to-finish note, as on a catalog part", () => {
    useLibrary(sensor());
    const b = builder();
    b.add("arduino-uno-r3");
    const probe = b.add(SENSOR_ID);
    setDesignCustomParts(b.design.customParts);
    const todo = runChecks(b.design).filter((x) => x.rule === "unfinished" && x.parts.includes(probe));
    expect(todo).toHaveLength(1);
  });

  it("a motor of the maker's straight on a board pin gets rule 1's warning", () => {
    useLibrary(motor());
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const m = b.add(motor().id);
    b.wire([m, "p1"], [uno, "d9"]);
    b.wire([m, "p2"], [uno, "gnd1"]);
    setDesignCustomParts(b.design.customParts);
    expect(runChecks(b.design).some((x) => x.rule === "motor-on-pin" && x.parts.includes(m))).toBe(true);
  });
});

describe("an own part in the tables and exports", () => {
  it("is in the pin table and the parts list, after the catalog parts", () => {
    const { d } = probeOn("3v3");
    const rows = pinTable(d);
    expect(rows.some((r) => r.kind === "wire" && `${r.from} ${r.to}`.includes("Soil probe · VCC"))).toBe(true);
    const list = partsList(d).rows;
    expect(list.map((r) => r.name)).toEqual(["Arduino Uno R3", "Soil probe"]);
    expect(list[1]).toMatchObject({ type: SENSOR_ID, qty: 1, unit: 0 });
    expect(list[1].buy).toBeUndefined();
  });

  it("is in the summary and the CSV with its text escaped, and its source is never a link", () => {
    useLibrary({ ...sensor(), name: '<b>"Probe", & co</b>', pins: [...sensor().pins.slice(0, 2), { ...sensor().pins[2], label: "<i>" }] });
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const probe = b.add(SENSOR_ID);
    b.wire([probe, "p1"], [uno, "3v3"]);
    b.wire([probe, "p2"], [uno, "gnd1"]);
    b.wire([probe, "p3"], [uno, "a0"]);
    setDesignCustomParts(b.design.customParts);
    const d = b.design;
    const html = summaryHtml(d);
    expect(html).toContain("&lt;b&gt;&quot;Probe&quot;, &amp; co&lt;/b&gt;");
    expect(html).toContain("&lt;i&gt;");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<i>");
    expect(html).not.toContain(CUSTOM_SOURCE);
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs.every((h) => /^https:\/\//.test(h))).toBe(true);
    const csv = pinTableCsv(d);
    expect(csv).toContain('"<b>""Probe"", & co</b> · <i>"');
    expect(csv).not.toContain(CUSTOM_SOURCE);
    const parts = partsListCsv(d);
    expect(parts).toContain('"<b>""Probe"", & co</b>"');
    expect(parts).not.toContain(CUSTOM_SOURCE);
  });
});
