// The TWI (I²C) master at the transaction level. avr8js reports what the
// sketch's Wire library does (start, address, byte written, byte read, stop);
// this handler turns it into the device models' `i2c.write` and `i2c.read`:
//
// - the bytes written between START and STOP are one `write(bytes)`;
// - a write of one byte ended by a repeated START, then a read of the same
//   device, is a register read: `read(…, register)`;
// - a read after STOP (or after a longer write) is a plain read from the
//   device's own pointer: `read(…, undefined)`.
//
// The AVR reads byte by byte and says it is done only with the last byte's
// NACK, so the read is asked for one byte at a time: the first with the
// register, the rest from the pointer the device moved on. For a register
// device (the MPU-6050) that is the same as one read of all the bytes.
//
// An address is acknowledged when a simulated device with it sits on the
// board's SDA and SCL pins (A4 and A5 on the Uno and Nano, D20 and D21 on the
// Mega). Each byte takes the
// nine SCL clocks it takes on the wire at the sketch's TWBR setting.

import type { AVRTWI, TWIEventHandler } from "avr8js";
import type { Device, SimBoard } from "../../../src/sim/types";

export const SDA = "a4";
export const SCL = "a5";

type Bus = NonNullable<Device["i2c"]>;
export type TwiPort = Pick<
  AVRTWI,
  | "completeStart"
  | "completeStop"
  | "completeConnect"
  | "completeWrite"
  | "completeRead"
  | "sclFrequency"
>;

export function createTwiHandler(
  twi: TwiPort,
  cpu: { addClockEvent(fn: () => void, cycles: number): unknown },
  hz: number,
  board: () => SimBoard,
  /** Called after a bus transfer, which may change what a device holds on its pins. */
  touched: () => void = () => {},
  /** The board's bus pins (the Uno's and Nano's when not given). */
  bus: { sda: string; scl: string } = { sda: SDA, scl: SCL },
): TWIEventHandler {
  let device: Bus | null = null;
  let reading = false;
  let written: number[] = [];
  /** A one-byte write held back at a repeated START: a register read when a read of the same device follows. */
  let held: { bus: Bus; reg: number } | null = null;
  let firstRead = true;

  const byteCycles = () => {
    const scl = twi.sclFrequency;
    return scl > 0 && Number.isFinite(scl)
      ? Math.max(1, Math.round((9 * hz) / scl))
      : 1;
  };
  const later = (fn: () => void) => cpu.addClockEvent(fn, byteCycles());
  const send = (bus: Bus, bytes: number[]) => {
    bus.write(bytes, board().now());
    touched();
  };
  /** The held register byte was a plain write after all. */
  const release = () => {
    if (held) send(held.bus, [held.reg]);
    held = null;
  };
  /** End a write: hand its bytes to the device, or hold a lone byte when a repeated START may make it a register read. */
  const flush = (repeated: boolean) => {
    if (device && !reading && written.length) {
      if (repeated && written.length === 1)
        held = { bus: device, reg: written[0] };
      else send(device, written);
    }
    written = [];
  };

  /** The device at this address on the board's I²C pins, or null. */
  const at = (addr: number): Bus | null => {
    const b = board();
    const d = b.i2cDevice(addr);
    if (!d?.i2c) return null;
    const sd = b.devices.find((x) => x.device === d);
    const pins = new Set(sd?.pins.map((p) => p.boardPin.boardPin) ?? []);
    return pins.has(bus.sda) && pins.has(bus.scl) ? d.i2c : null;
  };

  return {
    start(repeated) {
      release();
      flush(repeated);
      device = null;
      twi.completeStart();
    },
    stop() {
      release();
      flush(false);
      device = null;
      twi.completeStop();
    },
    connectToSlave(addr, write) {
      const d = at(addr);
      if (held && (held.bus !== d || write)) release();
      device = d;
      reading = !write;
      firstRead = true;
      later(() => twi.completeConnect(d !== null));
    },
    writeByte(value) {
      const d = device;
      if (d) written.push(value & 0xff);
      later(() => twi.completeWrite(d !== null));
    },
    readByte() {
      const d = device;
      let value = 0xff; // nothing answering: the bus's pull-ups
      if (d && reading) {
        const reg = firstRead && held?.bus === d ? held.reg : undefined;
        firstRead = false;
        held = null;
        value = (d.read(1, reg, board().now())[0] ?? 0xff) & 0xff;
        touched();
      }
      later(() => twi.completeRead(value));
    },
  };
}
