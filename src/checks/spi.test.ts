// SPI on the boards and the NRF24L01 radio (rulings R150): the radio on a
// board's real SPI pins is clean and ready; a line moved off them gets rule
// 5's SPI warning with a fix naming the right pin; 5 V on its VCC gets the
// over-voltage warning, and only that: the levels its pins would follow from
// 5 V are no working levels, so rule 2 leaves them to rule 3.

import { describe, expect, it } from "vitest";
import { strayEnglish } from "../i18n/testing";
import { runChecks } from "./index";
import { readyParts } from "./ready";
import { builder } from "./testing";
import type { Warning } from "./types";

type Wiring = {
  board: string;
  settings?: Record<string, boolean | number | string>;
  gnd: string;
  v3: string;
  v5: string;
  ce: string;
  csn: string;
  sck: string;
  mosi: string;
  miso: string;
};

/** The radio on a board: VCC on 3.3 V, CE and CSN on two plain pins, SPI on the board's SPI pins. */
function radio(w: Wiring, change: Partial<Pick<Wiring, "mosi" | "miso" | "sck">> & { vcc?: "v3" | "v5" } = {}) {
  const b = builder();
  const board = b.add(w.board, w.settings);
  const r = b.add("nrf24l01");
  const pins = { ...w, ...change };
  b.wire([r, "gnd"], [board, w.gnd]);
  b.wire([r, "vcc"], [board, change.vcc === "v5" ? w.v5 : w.v3]);
  b.wire([r, "ce"], [board, w.ce]);
  b.wire([r, "csn"], [board, w.csn]);
  b.wire([r, "sck"], [board, pins.sck]);
  b.wire([r, "mosi"], [board, pins.mosi]);
  b.wire([r, "miso"], [board, pins.miso]);
  return { d: b.design, board, r };
}

const problems = (ws: Warning[]) => ws.filter((x) => x.severity === "problem");

const UNO: Wiring = {
  board: "arduino-uno-r3",
  gnd: "gnd1",
  v3: "3v3",
  v5: "5v",
  ce: "d9",
  csn: "d8",
  sck: "d13",
  mosi: "d11",
  miso: "d12",
};
const ESP32: Wiring = {
  board: "esp32-devkitc",
  gnd: "gnd1",
  v3: "3v3",
  v5: "5v",
  ce: "gpio4",
  csn: "gpio5",
  sck: "gpio18",
  mosi: "gpio23",
  miso: "gpio19",
};
// Header pins: 1 3V3, 2 5V, 6 GND, 19 GPIO10 (MOSI), 21 GPIO9 (MISO),
// 23 GPIO11 (SCLK), 22 GPIO25, 24 GPIO8.
const PI5: Wiring = {
  board: "raspberry-pi-5",
  gnd: "pin6",
  v3: "pin1",
  v5: "pin2",
  ce: "pin22",
  csn: "pin24",
  sck: "pin23",
  mosi: "pin19",
  miso: "pin21",
};

describe("the NRF24L01 on its board's SPI pins", () => {
  for (const w of [UNO, ESP32, PI5])
    it(`${w.board}: no warnings, and the radio is ready`, () => {
      const { d, r } = radio(w);
      const ws = runChecks(d);
      expect(ws).toEqual([]);
      expect(readyParts(d, ws).has(r)).toBe(true);
    });
});

describe("an SPI line off the SPI pins", () => {
  it("Uno: MOSI on D7 gets rule 5's SPI warning, naming D11", () => {
    const { d } = radio(UNO, { mosi: "d7" });
    const ws = problems(runChecks(d));
    expect(ws.map((x) => x.rule)).toEqual(["pin-capability"]);
    expect(ws[0].what).toBe("NRF24L01 radio module's MOSI is on Arduino Uno R3's D7, which isn't an SPI MOSI pin.");
    expect(ws[0].why).toBe(
      "SPI only works on the board's SPI pins (MOSI, MISO and SCK), so NRF24L01 radio module won't respond.",
    );
    expect(ws[0].fix).toBe("Move the wire to an SPI MOSI pin: D11.");
  });

  it("Uno: MISO (the radio's output) on D7 names D12", () => {
    const { d } = radio(UNO, { miso: "d7" });
    const ws = problems(runChecks(d));
    expect(ws.map((x) => x.rule)).toEqual(["pin-capability"]);
    expect(ws[0].what).toContain("isn't an SPI MISO pin");
    expect(ws[0].fix).toBe("Move the wire to an SPI MISO pin: D12.");
  });

  it("Uno: SCK on A0 names D13", () => {
    const { d } = radio(UNO, { sck: "a0" });
    const ws = problems(runChecks(d));
    expect(ws.map((x) => x.rule)).toEqual(["pin-capability"]);
    expect(ws[0].fix).toBe("Move the wire to an SPI SCK pin: D13.");
  });

  it("ESP32: MOSI routes to any output GPIO, so IO25 is fine", () => {
    const { d } = radio(ESP32, { mosi: "gpio25" });
    expect(runChecks(d)).toEqual([]);
  });

  it("ESP32: MISO on input-only IO34 is fine (the board reads it)", () => {
    const { d } = radio(ESP32, { miso: "gpio34" });
    expect(runChecks(d)).toEqual([]);
  });

  it("ESP32: MOSI on input-only IO34 can't be driven; the fix names IO23 first", () => {
    const { d } = radio(ESP32, { mosi: "gpio34" });
    const ws = problems(runChecks(d));
    expect(ws.map((x) => x.rule)).toEqual(["pin-capability"]);
    expect(ws[0].what).toBe("ESP32 DevKitC's IO34 is input-only, so it can't drive NRF24L01 radio module's MOSI.");
    expect(ws[0].fix).toMatch(/^Move the wire to an SPI MOSI pin, such as IO23, /);
  });

  it("ESP32: MISO on TX (GPIO1), the USB bridge's UART0, is warned", () => {
    const { d } = radio(ESP32, { miso: "gpio1" });
    const ws = problems(runChecks(d));
    expect(ws.map((x) => x.rule)).toContain("pin-capability");
    const w = ws.find((x) => x.rule === "pin-capability")!;
    expect(w.what).toContain("isn't an SPI MISO pin");
    expect(w.fix).toMatch(/^Move the wire to an SPI MISO pin, such as IO19, /);
  });

  it("Pi 5: MOSI on GPIO25 (pin 22) names GPIO10 (pin 19)", () => {
    const { d } = radio({ ...PI5, ce: "pin15" }, { mosi: "pin22" });
    const ws = problems(runChecks(d));
    expect(ws.map((x) => x.rule)).toEqual(["pin-capability"]);
    expect(ws[0].what).toContain("isn't an SPI MOSI pin");
    expect(ws[0].fix).toBe("Move the wire to an SPI MOSI pin: GPIO10 (pin 19).");
  });
});

describe("5 V on the radio's VCC", () => {
  for (const w of [UNO, ESP32, PI5])
    it(`${w.board}: rule 3's over-voltage warning`, () => {
      const { d } = radio(w, { vcc: "v5" });
      const ws = problems(runChecks(d));
      expect(ws.map((x) => x.rule)).toEqual(["power-wrong-place"]);
      expect(ws[0].what).toContain("VCC, which takes at most 3.6 V");
      expect(ws[0].fix).toBe("Power VCC from a supply of 1.9–3.6 V instead.");
    });
});

describe("in Chinese", () => {
  it("the SPI warning has no stray English", () => {
    const { d } = radio(UNO, { mosi: "d7" });
    const [w] = problems(runChecks(d, "zh"));
    expect(w.rule).toBe("pin-capability");
    expect(w.what).toContain("SPI MOSI");
    expect(w.fix).toContain("D11");
    for (const text of [w.what, w.why, w.fix]) expect(strayEnglish(text), text).toEqual([]);
  });
});
