// @vitest-environment node
// A servo behind a PCA9685 on an emulated Uno: the TWI handler turns the
// Wire transactions of the console sketch's setup() and pcaServo() into the
// chip's register writes, and the chip moves the servo on its output.

import { describe, expect, it } from "vitest";
import { builder } from "../../../src/checks/testing";
import { builtAvr } from "../fixtures";
import { createTwiHandler, type TwiPort } from "./twi";

function unoArm() {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const driver = b.add("pca9685");
  const servo = b.add("sg90");
  const pack = b.add("aa-pack-4", { cells: "nimh" });
  b.wire([driver, "vcc"], [uno, "5v"]);
  b.wire([driver, "gnd"], [uno, "gnd1"]);
  b.wire([driver, "sda"], [uno, "a4"]);
  b.wire([driver, "scl"], [uno, "a5"]);
  b.wire([driver, "pwm3"], [servo, "signal"]);
  b.wire([pack, "plus"], [servo, "vplus"]);
  b.wire([pack, "minus"], [servo, "gnd"]);
  b.wire([pack, "minus"], [driver, "gnd"]);
  return { design: { ...b.design, name: "Uno arm" }, servo };
}

describe("the TWI handler and a PCA9685", () => {
  it("the sketch's wake-up and a channel write over TWI turn the servo on that output", () => {
    const { design, servo } = unoArm();
    const { sim } = builtAvr(design, "arduino-uno-r3");
    const sd = sim.devices.find((x) => x.part.id === servo)!;
    expect(sd.device).not.toBeNull();
    expect(sd.driven).toEqual([expect.objectContaining({ output: "pwm3" })]);
    const twi: TwiPort = {
      sclFrequency: 100_000,
      completeStart: () => {},
      completeStop: () => {},
      completeConnect: (ack) => expect(ack).toBe(true),
      completeWrite: (ack) => expect(ack).toBe(true),
      completeRead: () => {},
    };
    const h = createTwiHandler(twi, { addClockEvent: (fn) => fn() }, 16_000_000, () => sim);
    const transmit = (...bytes: number[]) => {
      h.start(false);
      h.connectToSlave(0x40, true);
      for (const b of bytes) h.writeByte(b);
      h.stop();
    };
    const angle = () => {
      const v = sd.device!.visual(sim.now());
      return v.kind === "servo" ? v.angle : NaN;
    };
    expect(angle()).toBe(90);
    // setup(): pcaWrite(0x00, 0x31); pcaWrite(0xFE, 121); pcaWrite(0x00, 0x21)
    transmit(0x00, 0x31);
    transmit(0xfe, 121);
    transmit(0x00, 0x21);
    // pcaServo(3, 180): us 2000, off (2000 * 25 + 61) / 122 = 410
    transmit(0x06 + 4 * 3, 0, 0, 410 & 0xff, 410 >> 8);
    expect(angle()).toBeGreaterThan(179);
    // pcaServo(3, 0): us 1000, off 205
    transmit(0x06 + 4 * 3, 0, 0, 205, 0);
    expect(angle()).toBeLessThan(1);
  });
});
