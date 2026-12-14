// A bus line with something else on its board pin (rule 8, rulings R185).

import { describe, expect, it } from "vitest";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { runChecks } from ".";

function build(types: string[], wires: [number, string, number, string][]): Design {
  let d = newDesign("t");
  const ids: string[] = [];
  for (const [i, type] of types.entries()) {
    const r = addPart(d, type, { x: i * 500, y: 0 });
    d = r.design;
    ids.push(r.partId!);
  }
  for (const [a, pin, b, to] of wires) d = addWire(d, { part: ids[a], pin }, { part: ids[b], pin: to }).design;
  return d;
}
const problems = (d: Design) => runChecks(d).filter((w) => w.rule === "pin-capability");

describe("a bus line with another signal on its pin", () => {
  it("is a problem: the radio's MOSI and its CE on one GPIO", () => {
    const [w, ...rest] = problems(build(["esp32-s3-devkitc-1", "nrf24l01"], [[1, "mosi", 0, "gpio11"], [1, "ce", 0, "gpio11"]]));
    expect(rest).toEqual([]);
    expect(w.severity).toBe("problem");
    expect(w.what).toBe("NRF24L01 radio module's MOSI and NRF24L01 radio module's CE are both on ESP32-S3-DevKitC-1's GPIO11.");
    expect(w.why).toContain("SPI MOSI");
    expect(w.fix).toMatch(/^For CE: move the wire to a free signal pin/);
  });

  it("finds the bus line that shares its pin when another radio's is fine", () => {
    const d = build(["esp32-devkitc", "nrf24l01", "nrf24l01"], [[1, "mosi", 0, "gpio23"], [2, "mosi", 0, "gpio23"], [2, "csn", 0, "gpio23"]]);
    expect(problems(d).filter((w) => w.what.includes("are both on"))).toHaveLength(1);
  });

  it("is a problem between two lines of one bus: MOSI and SCK on one pin that can be either", () => {
    expect(problems(build(["esp32-devkitc", "nrf24l01"], [[1, "mosi", 0, "gpio25"], [1, "sck", 0, "gpio25"]]))).toHaveLength(1);
  });

  it("is not raised for the same line of several parts, nor for another part that may share it by right", () => {
    const d = build(
      ["arduino-uno-r3", "mpu6050-gy521", "bme280", "nrf24l01", "max7219-matrix"],
      [[1, "sda", 0, "a4"], [2, "sda", 0, "a4"], [3, "mosi", 0, "d11"], [4, "din", 0, "d11"]],
    );
    expect(problems(d).filter((w) => w.what.includes("are both on"))).toEqual([]);
  });

  it("leaves two outputs on one pin to the check for that", () => {
    const all = runChecks(build(["esp32-devkitc", "nrf24l01", "ir-obstacle-ky032"], [[1, "miso", 0, "gpio19"], [2, "s", 0, "gpio19"]]));
    expect(all.filter((w) => w.what.includes("are both on"))).toEqual([]);
    expect(all.some((w) => w.rule === "outputs-fighting")).toBe(true);
  });
});
