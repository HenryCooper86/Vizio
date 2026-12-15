// The Arducam Mini 2MP Plus (R203): the ArduChip's SPI register protocol and
// the OV2640's I²C, over the part's `camera` spec (the scene knob and the
// frame the page draws). The protocol, its sources and what is left out are in
// arducamMath.ts.
//
// SPI: CS low frames a cycle: the first byte is the command (bit 7 set writes
// the register in its low bits with the next byte, clear reads it into the
// next byte, 0x3C bursts the FIFO out byte after byte, 0x3D gives one byte);
// CS high ends it. Bytes arrive as whole buffers (`spiExchange`, the board's
// SPI port) or bit by bit on SCK (`write`, mode 0, MOSI the bit, MISO read
// through `read`), and the bytes clocked back are the same either way.
//
// The picture: a capture is asked for by writing the FIFO register's start bit.
// It finishes one frame time later (the part's frame rate) if the sensor has
// been set up (after a reset, one register write other than the bank select),
// else it never finishes, as the page says of an uninitialised sensor. The
// frame is then a small synthetic JPEG of the scene as it was at the start.

import type { Device, DeviceFactory, Drive, SceneKnob } from "../types";
import { valueOf } from "./drive";
import { DEFAULT_LIGHT } from "./camera";
import { ARDUCAM_SENSOR_ADDRESS, ARDUCHIP, OV2640, sceneJpeg } from "./arducamMath";

export const arducam: DeviceFactory = (ctx) => {
  const spec = ctx.def.camera;
  if (!spec) throw new Error(`${ctx.def.id} has no camera spec`);
  const fps = spec.fps.value;
  const frameMs = 1000 / fps;
  let light = DEFAULT_LIGHT;
  const counterAt = (t: number) => Math.floor((Math.max(0, t) * fps) / 1000);

  // The sensor (SCCB): two register banks selected by register 0xFF, a register pointer for reads.
  const bank = [new Uint8Array(256), new Uint8Array(256)];
  let sensorBank = 0;
  let pointer = 0;
  let configured = false;
  const sensorRead = (reg: number): number => {
    if (reg === OV2640.bank) return sensorBank;
    if (sensorBank === 1 && reg === OV2640.chipIdHigh) return OV2640.pidHigh;
    if (sensorBank === 1 && reg === OV2640.chipIdLow) return OV2640.pidLow;
    return bank[sensorBank][reg];
  };
  const sensorWrite = (reg: number, value: number) => {
    if (reg === OV2640.bank) {
      sensorBank = value & 1;
      return;
    }
    if (sensorBank === 1 && reg === OV2640.reset && value & OV2640.resetValue) {
      // A soft reset: the registers go back to their defaults and the sensor stops sending until it is set up again.
      bank[0].fill(0);
      bank[1].fill(0);
      configured = false;
      return;
    }
    bank[sensorBank][reg] = value;
    configured = true;
  };

  // The ArduChip.
  const regs = new Uint8Array(0x80);
  let jpeg: number[] = [];
  let length = 0;
  let readPtr = 0;
  let doneAt: number | null = null; // when the started capture finishes; null: none running, or the sensor is not sending
  let done = false;
  const poll = (t: number) => {
    if (doneAt !== null && t >= doneAt) {
      done = true;
      length = jpeg.length;
      doneAt = null;
    }
  };
  const readReg = (reg: number, t: number): number => {
    poll(t);
    if (reg === ARDUCHIP.trig) return done ? ARDUCHIP.capDone : 0;
    if (reg === ARDUCHIP.size1) return length & 0xff;
    if (reg === ARDUCHIP.size2) return (length >> 8) & 0xff;
    if (reg === ARDUCHIP.size3) return (length >> 16) & 0x7f;
    if (reg === ARDUCHIP.fifo || reg >= 0x40) return 0;
    return regs[reg];
  };
  const writeReg = (reg: number, value: number, t: number) => {
    if (reg === ARDUCHIP.fifo) {
      poll(t);
      if (value & ARDUCHIP.clear) {
        done = false;
        readPtr = 0;
        doneAt = null;
      }
      if (value & ARDUCHIP.rdPtrReset) readPtr = 0;
      if (value & ARDUCHIP.wrPtrReset) length = 0;
      if (value & ARDUCHIP.start) {
        length = 0;
        done = false;
        readPtr = 0;
        if (configured) {
          jpeg = sceneJpeg({ light, counter: counterAt(t) });
          doneAt = t + frameMs;
        } else doneAt = null;
      }
      return;
    }
    if (reg < 0x40) regs[reg] = value;
  };

  // One SPI cycle's state: the command byte, how many data bytes have come since.
  let cs = 1;
  let cmd: number | null = null;
  let dataBytes = 0;
  const respond = (t: number): number => {
    if (cmd === null) return 0;
    if (cmd === ARDUCHIP.burst || cmd === ARDUCHIP.single) {
      poll(t);
      return readPtr < length ? jpeg[readPtr] : 0;
    }
    if (cmd & ARDUCHIP.writeBit) return 0;
    return dataBytes === 0 ? readReg(cmd & 0x7f, t) : 0;
  };
  const consume = (b: number, t: number) => {
    if (cmd === null) {
      cmd = b & 0xff;
      dataBytes = 0;
      return;
    }
    if (cmd === ARDUCHIP.burst || cmd === ARDUCHIP.single) {
      if (readPtr < length) readPtr++;
    } else if (cmd & ARDUCHIP.writeBit && dataBytes === 0) writeReg(cmd & 0x7f, b & 0xff, t);
    dataBytes++;
  };
  const select = (high: boolean) => {
    cs = high ? 1 : 0;
    cmd = null;
    dataBytes = 0;
    bits = 0;
    staged = null;
  };

  // Bit by bit: SCK's rising edges while CS is low; MISO shows the staged response's bit.
  let sck = 0;
  let mosi = 0;
  let shift = 0;
  let bits = 0;
  let staged: number | null = null;
  let now = 0;
  const level = (d: Drive) => (valueOf(d) ?? 0) >= 0.5;

  const device: Device = {
    type: ctx.def.id,
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "light", kind: "range", min: 0, max: 100, step: 1, value: light, unit: "%" }];
    },
    setScene(id, value) {
      if (id === "light" && typeof value === "number" && Number.isFinite(value)) light = Math.min(100, Math.max(0, value));
    },
    write(pin, drive, t) {
      now = t;
      // A released (floating) CS is taken as not selected.
      const high = drive.kind === "float" ? pin === "cs" : level(drive);
      if (pin === "cs") {
        if (high !== (cs === 1)) select(high);
      } else if (pin === "mosi") mosi = high ? 1 : 0;
      else if (pin === "sck") {
        const rising = high && !sck;
        sck = high ? 1 : 0;
        if (rising && !cs) {
          if (bits === 0) staged ??= respond(now);
          shift = ((shift << 1) | mosi) & 0xff;
          if (++bits === 8) {
            bits = 0;
            staged = null;
            consume(shift, now);
          }
        }
      }
    },
    read(pin, t) {
      if (pin !== "miso") return null;
      now = t;
      if (cs) return null;
      staged ??= respond(t);
      return ((staged >> (7 - bits)) & 1) as 0 | 1;
    },
    spiExchange(bytes, t) {
      now = t;
      if (cs) return Array.from({ length: bytes.length }, () => 0xff);
      const out: number[] = [];
      for (let i = 0; i < bytes.length; i++) {
        out.push(respond(t));
        consume(bytes[i], t);
      }
      return out;
    },
    i2c: {
      address: ARDUCAM_SENSOR_ADDRESS,
      write(bytes) {
        if (!bytes.length) return;
        pointer = bytes[0] & 0xff;
        if (bytes.length > 1) sensorWrite(pointer, bytes[1] & 0xff);
      },
      read(count, register) {
        if (register !== undefined) pointer = register & 0xff;
        return Array.from({ length: Math.min(count, 4096) }, (_, i) => (i === 0 ? sensorRead(pointer) : 0xff));
      },
    },
    frame: (t) => ({ width: spec.width.value, height: spec.height.value, light, distanceCm: null, counter: counterAt(t) }),
    tick() {},
    visual: (t) => ({ kind: "camera", frame: { width: spec.width.value, height: spec.height.value, light, distanceCm: null, counter: counterAt(t) } }),
  };
  return device;
};
