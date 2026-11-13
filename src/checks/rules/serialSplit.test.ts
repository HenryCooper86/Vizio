// Rule 8's serial-split branch (R163): a part's TX and RX on two different
// serial ports of one board.

import { describe, expect, it } from "vitest";
import { runChecks } from "..";
import { pi5Humanoid } from "../../examples/pi5Humanoid";
import { builder } from "../testing";

/** A Pi 5 and an adapter with its TX on `tx` and RX on `rx`; `extra` adds more. */
function piBus(tx: string, rx: string, extra?: (b: ReturnType<typeof builder>, pi: string) => void) {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const bus = b.add("bus-servo-adapter");
  b.wire([pi, tx], [bus, "tx"]);
  b.wire([pi, rx], [bus, "rx"]);
  b.wire([pi, "pin6"], [bus, "gnd"]);
  extra?.(b, pi);
  return runChecks(b.design).filter((w) => w.rule === "pin-capability");
}

describe("serial pins on two ports", () => {
  it("TX on UART2 and RX on UART3: one problem, with the wire to move", () => {
    const w = piBus("pin7", "pin21");
    expect(w).toHaveLength(1);
    expect(w[0].severity).toBe("problem");
    expect(w[0].what).toBe(
      "Bus Servo Adapter (A) has its serial pins on two different serial ports of Raspberry Pi 5: TX is on GPIO4 (pin 7) (UART2) and RX is on GPIO9 (pin 21) (UART3).",
    );
    expect(w[0].fix).toBe("Move the wire on GPIO9 (pin 21) to GPIO5 (pin 29), the other pin of UART2.");
    expect(w[0].wires).toHaveLength(2);
  });

  it("each port's own pair is quiet, and so is the twenty-servo example", () => {
    for (const [tx, rx] of [["pin8", "pin10"], ["pin7", "pin29"], ["pin24", "pin21"], ["pin32", "pin33"]]) expect(piBus(tx, rx)).toEqual([]);
    expect(runChecks(pi5Humanoid())).toEqual([]);
  });

  it("when the first port's other pin is taken, the other wire moves instead", () => {
    const w = piBus("pin7", "pin21", (b, pi) => {
      const led = b.add("led-5mm");
      b.wire([pi, "pin29"], [led, "anode"]);
    });
    const split = w.filter((x) => x.what.includes("two different serial ports"));
    expect(split).toHaveLength(1);
    expect(split[0].fix).toBe("Move the wire on GPIO4 (pin 7) to GPIO8 (pin 24), the other pin of UART3.");
  });

  it("a pin that can't carry the line has its own warning, and no second one", () => {
    // The adapter's RX (an output) on GPIO4, a TX pin.
    const w = piBus("pin8", "pin7");
    expect(w).toHaveLength(1);
    expect(w[0].what).toContain("isn't a serial RX pin");
  });

  it("is said in Chinese", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const bus = b.add("bus-servo-adapter");
    b.wire([pi, "pin7"], [bus, "tx"]);
    b.wire([pi, "pin21"], [bus, "rx"]);
    b.wire([pi, "pin6"], [bus, "gnd"]);
    const w = runChecks(b.design, "zh").filter((x) => x.rule === "pin-capability");
    expect(w[0].what).toContain("两个不同串口");
    expect(w[0].fix).toContain("UART2");
  });
});
