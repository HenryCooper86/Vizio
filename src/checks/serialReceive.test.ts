// Rule 8's serial branches of R177: the Mega's serial ports and the pins a
// sketch can receive on, and more serial parts than an ESP32 has ports for.

import { describe, expect, it } from "vitest";
import { softSerialRxPins, spareSerialPorts } from "../parts/serialPorts";
import { consoleSketch, megaSerial } from "../sim/arduinoSketch";
import { runChecks } from "./index";
import { builder } from "./testing";

const MEGA = "arduino-mega-2560-r3";
type B = ReturnType<typeof builder>;
const serial = (design: B["design"]) => runChecks(design).filter((w) => w.rule === "pin-capability");

/** A Mega and one part with the wires given as [part pin, board pin]. */
function onMega(part: string, wires: [string, string][]) {
  const b = builder();
  const mega = b.add(MEGA);
  const p = b.add(part);
  for (const [pin, io] of wires) b.wire([p, pin], [mega, io]);
  return serial(b.design);
}

describe("the Mega's serial ports (R177)", () => {
  it("a bus servo adapter on one port's own pair is quiet, on each of Serial1 to Serial3", () => {
    for (const [tx, rx] of [["d18", "d19"], ["d16", "d17"], ["d14", "d15"]]) {
      expect(onMega("bus-servo-adapter", [["tx", tx], ["rx", rx]])).toEqual([]);
      expect(megaSerial(MEGA, rx, tx)).toMatch(/^Serial[123]$/);
    }
  });

  it("an adapter's TX on Serial2 and RX on Serial1: one problem, named by the sketch's port names, with the wire to move", () => {
    const w = onMega("bus-servo-adapter", [["tx", "d16"], ["rx", "d19"]]);
    expect(w).toHaveLength(1);
    expect(w[0].what).toBe(
      "Bus Servo Adapter (A) has its serial pins on two different serial ports of Arduino Mega 2560 Rev3: TX is on D16 (Serial2) and RX is on D19 (Serial1).",
    );
    expect(w[0].fix).toBe("Move the wire on D19 to D17, the other pin of Serial2.");
  });

  it("an adapter on D0 and D1 is told they are the USB port's", () => {
    const w = onMega("bus-servo-adapter", [["tx", "d1"], ["rx", "d0"]]);
    expect(w).toHaveLength(1);
    expect(w[0].what).toContain("is on Arduino Mega 2560 Rev3's D0, where a sketch on Arduino Mega 2560 Rev3 can't receive serial data.");
    expect(w[0].why).toBe("D0 is the USB port's own serial line: the Serial Monitor and every upload use it, so a part wired there collides with them.");
  });

  it("a GPS on a pin with no pin-change interrupt can't be heard; the fix names the pins that can", () => {
    const w = onMega("gps-neo6m", [["txd", "d22"]]);
    expect(w).toHaveLength(1);
    expect(w[0].severity).toBe("problem");
    expect(w[0].why).toBe(
      "Arduino Mega 2560 Rev3 receives serial data on the RX pins of its hardware serial ports (D15, D17 and D19) or, with SoftwareSerial, only on D10–D13, D50–D53 and A8–A15. D22 is none of these, so the sketch would never hear the part.",
    );
    expect(w[0].fix).toBe("Move the wire on D22 to D15, D17, D19 or D10.");
    expect(w[0].wires).toHaveLength(1);
  });

  it("a GPS on a hardware RX or a SoftwareSerial pin is quiet", () => {
    for (const io of ["d19", "d17", "d15", "d10", "d53", "a8", "a15"]) expect(onMega("gps-neo6m", [["txd", io]]), io).toEqual([]);
  });

  it("an HC-05 on RX1 with its other wire off TX1: one problem; on a SoftwareSerial pin any TX pin will do", () => {
    const w = onMega("hc05-bluetooth", [["txd", "d19"], ["rxd", "d5"]]);
    expect(w).toHaveLength(1);
    expect(w[0].what).toBe("HC-05 Bluetooth module has TXD on D19, the RX pin of Serial1, but RXD on D5, which is not Serial1's TX pin (D18).");
    expect(w[0].fix).toBe("Move the wire on D5 to D18, the other pin of Serial1.");
    expect(w[0].wires).toHaveLength(2);
    expect(onMega("hc05-bluetooth", [["txd", "d10"], ["rxd", "d5"]])).toEqual([]);
    expect(onMega("hc05-bluetooth", [["txd", "d19"], ["rxd", "d18"]])).toEqual([]);
  });

  it("the pins are the Arduino core's own list, and only the Mega has one", () => {
    expect(softSerialRxPins(MEGA)).toEqual(["d10", "d11", "d12", "d13", "d50", "d51", "d52", "d53", "a8", "a9", "a10", "a11", "a12", "a13", "a14", "a15"]);
    expect(softSerialRxPins("arduino-uno-r3")).toBeNull();
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const gps = b.add("gps-neo6m");
    b.wire([gps, "txd"], [uno, "d7"]);
    expect(serial(b.design)).toEqual([]);
  });
});

/** An ESP32 board with a GPS, an HC-05 and (when `three`) an LD19, each powered and grounded. */
function crowd(board: string, pins: { v5: string; gnd: string; io: string[] }, three = false) {
  const b = builder();
  const esp = b.add(board);
  const gps = b.add("gps-neo6m");
  const bt = b.add("hc05-bluetooth");
  b.wire([gps, "vcc"], [esp, pins.v5]);
  b.wire([gps, "gnd"], [esp, pins.gnd]);
  b.wire([gps, "txd"], [esp, pins.io[0]]);
  b.wire([bt, "vcc"], [esp, pins.v5]);
  b.wire([bt, "gnd"], [esp, pins.gnd]);
  b.wire([bt, "txd"], [esp, pins.io[1]]);
  if (pins.io[3]) b.wire([bt, "rxd"], [esp, pins.io[3]]);
  const ids = { esp, gps, bt, lidar: "" };
  if (three) {
    ids.lidar = b.add("ld19-lidar");
    b.wire([ids.lidar, "tx"], [esp, pins.io[2]]);
  }
  return { design: b.design, ...ids };
}

describe("more serial parts than serial ports (R177)", () => {
  it("the counts are the chips' UARTs less the USB port's", () => {
    expect([spareSerialPorts("esp32-devkitc"), spareSerialPorts("esp32-s3-devkitc-1"), spareSerialPorts("esp32-c3-devkitm-1")]).toEqual([2, 2, 1]);
    expect(spareSerialPorts("arduino-uno-r3")).toBeNull();
    expect(spareSerialPorts("raspberry-pi-5")).toBeNull();
  });

  it("two serial parts on a C3: one problem, on the second", () => {
    const r = crowd("esp32-c3-devkitm-1", { v5: "5v_1", gnd: "gnd1", io: ["gpio4", "gpio5"] });
    const w = serial(r.design).filter((x) => x.id.includes("serial-crowd"));
    expect(w).toHaveLength(1);
    expect(w[0].what).toBe("ESP32-C3-DevKitM-1 has one serial port for parts, and 2 parts need one each: NEO-6M GPS module and HC-05 Bluetooth module.");
    expect(w[0].fix).toBe("Leave HC-05 Bluetooth module out, or use a board with more serial ports.");
    // Only the part past the count carries the problem, so the board and the first part can still be ready.
    expect(w[0].parts).toEqual([r.bt]);
    expect(w[0].wires).toHaveLength(1);
  });

  it("two on an ESP32 DevKitC fit, each on its own port in the sketch; a third does not", () => {
    const two = crowd("esp32-devkitc", { v5: "5v", gnd: "gnd1", io: ["gpio16", "gpio17", "", "gpio18"] });
    expect(runChecks(two.design).map((x) => x.what)).toEqual([]);
    expect(serial(two.design).filter((x) => x.id.includes("serial-crowd"))).toEqual([]);
    const sketch = consoleSketch(two.design, two.esp, "en")?.code ?? "";
    const ports = [...sketch.matchAll(/HardwareSerial \w+\((\d)\);/g)].map((m) => m[1]).sort();
    expect(ports).toEqual(["1", "2"]);
    const three = crowd("esp32-devkitc", { v5: "5v", gnd: "gnd1", io: ["gpio16", "gpio17", "gpio19", "gpio18"] }, true);
    const w = serial(three.design).filter((x) => x.id.includes("serial-crowd"));
    expect(w).toHaveLength(1);
    expect(w[0].what).toContain("has 2 serial ports for parts, and 3 parts need one each");
    expect(w[0].parts).toEqual([three.lidar]);
  });
});
