// @vitest-environment node
// The TWI handler driven with the event sequences avr8js produces for the
// Wire library's transactions, against the Uno bench's MPU-6050 model.

import { describe, expect, it } from "vitest";
import { builtAvr, unoBench } from "../fixtures";
import { createTwiHandler, type TwiPort } from "./twi";

function setup() {
  const { sim } = builtAvr(unoBench(), "arduino-uno-r3");
  const mpu = sim.devices.find(
    (sd) => sd.device?.type === "mpu6050-gy521",
  )!.device!;
  const calls: string[] = [];
  const bus = mpu.i2c!;
  const write = bus.write.bind(bus);
  const read = bus.read.bind(bus);
  bus.write = (bytes, t) => {
    calls.push(`write ${bytes.map((b) => b.toString(16)).join(" ")}`);
    write(bytes, t);
  };
  bus.read = (n, reg, t) => {
    calls.push(`read ${n} ${reg === undefined ? "-" : reg.toString(16)}`);
    return read(n, reg, t);
  };
  const done: (string | number | boolean)[][] = [];
  const delays: number[] = [];
  const twi: TwiPort = {
    sclFrequency: 100_000,
    completeStart: () => done.push(["start"]),
    completeStop: () => done.push(["stop"]),
    completeConnect: (ack) => done.push(["connect", ack]),
    completeWrite: (ack) => done.push(["write", ack]),
    completeRead: (v) => done.push(["read", v]),
  };
  const cpu = {
    addClockEvent(fn: () => void, cycles: number) {
      delays.push(cycles);
      fn();
    },
  };
  const h = createTwiHandler(twi, cpu, 16_000_000, () => sim);
  return { h, calls, done, delays };
}

describe("the TWI handler", () => {
  it("turns a register read (write one byte, repeated START, read) into one register read per byte", () => {
    const { h, calls, done, delays } = setup();
    h.start(false);
    h.connectToSlave(0x68, true);
    h.writeByte(0x75);
    h.start(true);
    h.connectToSlave(0x68, false);
    h.readByte(false);
    h.stop();
    expect(calls).toEqual(["read 1 75"]);
    expect(done).toEqual([
      ["start"],
      ["connect", true],
      ["write", true],
      ["start"],
      ["connect", true],
      ["read", 0x68],
      ["stop"],
    ]);
    // Nine SCL clocks a byte at 100 kHz: 1 440 cycles.
    expect(delays.every((d) => d === 1440)).toBe(true);
  });

  it("reads several bytes from the register on, as one read would", () => {
    const { h, calls, done } = setup();
    // PWR_MGMT_1 (0x6B) := 0x00 in one write, then read 0x6B and 0x6C.
    h.start(false);
    h.connectToSlave(0x68, true);
    h.writeByte(0x6b);
    h.writeByte(0x00);
    h.stop();
    h.start(false);
    h.connectToSlave(0x68, true);
    h.writeByte(0x6b);
    h.start(true);
    h.connectToSlave(0x68, false);
    h.readByte(true);
    h.readByte(false);
    h.stop();
    expect(calls).toEqual(["write 6b 0", "read 1 6b", "read 1 -"]);
    expect(done.filter((d) => d[0] === "read")).toEqual([
      ["read", 0x00],
      ["read", 0x00],
    ]);
  });

  it("hands a register write ended by STOP to the device, and a later plain read reads from its pointer", () => {
    const { h, calls, done } = setup();
    h.start(false);
    h.connectToSlave(0x68, true);
    h.writeByte(0x75);
    h.stop();
    h.start(false);
    h.connectToSlave(0x68, false);
    h.readByte(false);
    h.stop();
    expect(calls).toEqual(["write 75", "read 1 -"]);
    expect(done.find((d) => d[0] === "read")).toEqual(["read", 0x68]);
  });

  it("NACKs an address no device on A4/A5 answers, and reads the bus's pull-ups", () => {
    const { h, calls, done } = setup();
    h.start(false);
    h.connectToSlave(0x3c, true);
    h.writeByte(0x00);
    h.stop();
    h.start(false);
    h.connectToSlave(0x3c, false);
    h.readByte(false);
    h.stop();
    expect(calls).toEqual([]);
    expect(done).toContainEqual(["connect", false]);
    expect(done).toContainEqual(["write", false]);
    expect(done).toContainEqual(["read", 0xff]);
  });

  it("an address probe (Wire's scan: START, address, STOP) writes nothing", () => {
    const { h, calls, done } = setup();
    h.start(false);
    h.connectToSlave(0x68, true);
    h.stop();
    expect(calls).toEqual([]);
    expect(done).toEqual([["start"], ["connect", true], ["stop"]]);
  });
});
