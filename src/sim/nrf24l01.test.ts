// The NRF24L01 radio has no simulator model (rulings R150): SPI is not a bus
// the console carries. A ready radio is listed as not simulated, and the
// console says so in its usual words.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import { CONSOLE } from "../i18n/console";
import { deviceFactory } from "./devices";
import { simModel } from "./model";

describe("NRF24L01 in the console", () => {
  it("is ready on an Uno but has no model", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const r = b.add("nrf24l01");
    const wires: [string, string][] = [
      ["gnd", "gnd1"], ["vcc", "3v3"], ["ce", "d9"], ["csn", "d8"], ["sck", "d13"], ["mosi", "d11"], ["miso", "d12"],
    ];
    for (const [pin, at] of wires) b.wire([r, pin], [uno, at]);
    const ws = runChecks(b.design);
    expect(ws).toEqual([]);
    expect(readyParts(b.design, ws).has(r)).toBe(true);
    expect(deviceFactory("nrf24l01")).toBeNull();
    const m = simModel(b.design, ws, uno);
    expect(m.devices.map((x) => [x.part.id, x.device, x.why])).toEqual([[r, null, { status: "no-model" }]]);
    expect(CONSOLE.en.status.noModel).toBe("No simulation for this part yet.");
  });
});
