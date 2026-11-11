// Feetech STS3215 bus servo, speaking the STS serial protocol on a half-duplex
// 1 Mbit/s bus (spec sheet: "Half Duplex Asynchronous Serial Communication";
// the memory map is Feetech's STS/SMS series table, little-endian words, as the
// SCServo library reads and writes it).
//
//   packet   FF FF id len instr params... checksum   (len = params + 2,
//            checksum = ~(id + len + instr + params) & 0xFF)
//   status   FF FF id len error params... checksum
//
// Instructions: PING 01, READ 02, WRITE 03, REG_WRITE 04, ACTION 05,
// SYNC_WRITE 83. Id FE is the broadcast address: it is obeyed and answers
// nothing; so does SYNC_WRITE, which lists the ids it is for. A packet with a
// bad checksum, or for another id, is ignored. A half-sent packet is dropped
// after 100 ms of silence.
//
// Memory (addresses; words are low byte first):
//    3-4  model number (09 03 = STS3215)       5  ID (the part's `id` setting)
//     6  baud index (0 = 1 000 000)             8  status return level (1: every
//   9-10 minimum angle (0)  11-12 maximum angle (4095)       instruction answers)
//     13 max temperature (70 °C)  14 max voltage (140 = 14.0 V)  15 min (40)
//  16-17 torque limit (1000)      33 operation mode (0, position)
//     40 torque switch (1 on, 0 free; 128 = set the middle: position 2048)
//     41 acceleration (units of 100 steps/s²; 0 = none)
//  42-43 goal position, 0-4095 (4096 steps = 360°)
//  44-45 goal time (stored, not used)   46-47 goal speed, steps/s (0 = full
//        speed, 3400 steps/s; bit 15 is a sign and is ignored)
//     55 EEPROM lock (stored)   56-57 present position   58-59 present speed
//        (bit 15 = backwards)   60-61 present load (bit 10 = backwards)
//     62 voltage, 0.1 V (the bus's supply net)   63 temperature, °C
//     64 async-write flag   65 status (0)   66 moving   69-70 current, 6.5 mA
// Position moves toward the goal at the goal speed, speeding up and braking at
// the acceleration. With the `load` knob on, the horn stalls 10 % short of the
// distance it was told to travel, the load reads 600 (60 %) and the current is
// the catalog's stall figure; moving freely reads the catalog's typical current;
// at rest the load and current are 0. The temperature is 32 °C plus 20 °C at
// full load. Load, current and temperature are made up to show what code does.

import type { DeviceFactory, SceneKnob } from "../types";

export const STS_BAUD = 1_000_000;
/** "Full speed" when the goal speed is 0 (Feetech spec: 3400 steps/s). */
export const STS_FULL_SPEED = 3400;
export const STEPS = 4096;
const MA_PER_UNIT = 6.5;
const STALL_SHARE = 0.9;
const STALL_LOAD = 600;
const MOVING_LOAD = 100;
const SILENCE_MS = 100;
/** The motion integrates in steps no longer than this. */
const SUBSTEP_MS = 5;

export const INSTR = { PING: 0x01, READ: 0x02, WRITE: 0x03, REG_WRITE: 0x04, ACTION: 0x05, SYNC_WRITE: 0x83 } as const;
export const BROADCAST = 0xfe;

/** The checksum byte of a packet's bytes from the id on (without the checksum itself). */
export const checksum = (bytes: number[]) => ~bytes.reduce((a, b) => a + b, 0) & 0xff;

/** A packet as the master would send it, with its checksum. */
export function packet(id: number, instr: number, params: number[] = []): number[] {
  const body = [id, params.length + 2, instr, ...params];
  return [0xff, 0xff, ...body, checksum(body)];
}

export const sts3215: DeviceFactory = (ctx) => {
  const mem = new Uint8Array(256);
  const word = (a: number) => mem[a] | (mem[a + 1] << 8);
  const setWord = (a: number, v: number) => {
    mem[a] = v & 0xff;
    mem[a + 1] = (v >> 8) & 0xff;
  };

  const rawId = Number(ctx.part.settings.id ?? 1);
  mem[5] = Number.isFinite(rawId) ? Math.min(253, Math.max(1, Math.round(rawId))) : 1;
  mem[3] = 9;
  mem[4] = 3;
  mem[8] = 1;
  setWord(11, STEPS - 1);
  mem[13] = 70;
  mem[14] = 140;
  mem[15] = 40;
  setWord(16, 1000);
  mem[40] = 1;
  setWord(42, 2048);
  setWord(56, 2048);

  // The catalog's figures for what the servo draws (pins carry them).
  const pin = ctx.def.pins;
  const bus = (typeof pin === "function" ? pin({}) : pin).find((p) => p.id === "bus1-vplus");
  const typicalMa = bus?.typicalMa?.value ?? 0;
  const stallMa = bus?.drawMa?.value ?? 0;

  let pos = 2048; // steps, float
  let speed = 0; // steps/s, signed
  let origin = 2048; // where the horn was when the goal was last set
  let loaded = false;
  let stalled = false;
  let pending: { addr: number; data: number[] } | null = null;
  let buf: number[] = [];
  let lastByte = -Infinity;
  const out: number[] = [];

  const limit = () => {
    const max = word(11);
    return { min: Math.min(word(9), max || STEPS - 1), max: max || STEPS - 1 };
  };

  /** Fill the registers that follow the motion. */
  function sync() {
    setWord(56, Math.round(pos) % STEPS);
    const s = Math.min(0x7fff, Math.round(Math.abs(speed)));
    setWord(58, speed < 0 ? s | 0x8000 : s);
    const moving = Math.abs(speed) > 0;
    const load = stalled ? STALL_LOAD : moving ? MOVING_LOAD : 0;
    setWord(60, speed < 0 ? load | 0x400 : load);
    const volts = ctx.netVolts?.("bus1-vplus") ?? null;
    mem[62] = volts === null ? 0 : Math.round(volts * 10);
    mem[63] = 32 + Math.round((load / 1000) * 20);
    mem[66] = moving ? 1 : 0;
    const ma = stalled ? stallMa : moving ? typicalMa : 0;
    setWord(69, Math.round(ma / MA_PER_UNIT));
  }
  sync();

  function writeMem(addr: number, data: number[]) {
    for (let i = 0; i < data.length && addr + i < 256; i++) mem[addr + i] = data[i];
    const touches = (a: number, n = 1) => addr < a + n && addr + data.length > a;
    if (touches(40) && mem[40] === 128) {
      // Set the middle: the horn's present position becomes 2048.
      pos = 2048;
      origin = 2048;
      setWord(42, 2048);
      mem[40] = 1;
    }
    if (touches(42, 2)) origin = pos;
    if (touches(56, 2)) setWord(56, Math.round(pos) % STEPS); // present position is read-only
    sync();
  }

  function status(id: number, params: number[] = [], error = 0) {
    const body = [id, params.length + 2, error, ...params];
    out.push(0xff, 0xff, ...body, checksum(body));
  }

  function handle(id: number, instr: number, params: number[]) {
    const mine = mem[5];
    if (instr === INSTR.SYNC_WRITE) {
      // addr, length, then (id, data...) per servo.
      const [addr, n] = params;
      if (!n) return;
      for (let i = 2; i + n < params.length; i += n + 1)
        if (params[i] === mine) {
          writeMem(addr, params.slice(i + 1, i + 1 + n));
          return;
        }
      return;
    }
    if (id !== mine && id !== BROADCAST) return;
    const answer = id !== BROADCAST;
    switch (instr) {
      case INSTR.PING:
        if (answer) status(mine);
        return;
      case INSTR.READ: {
        const [addr, n] = params;
        if (!answer || n === undefined || addr + n > 256) return;
        sync();
        status(mine, Array.from(mem.slice(addr, addr + n)));
        return;
      }
      case INSTR.WRITE:
        if (params.length < 2) return;
        writeMem(params[0], params.slice(1));
        if (answer && mem[8] !== 0) status(mine);
        return;
      case INSTR.REG_WRITE:
        if (params.length < 2) return;
        pending = { addr: params[0], data: params.slice(1) };
        mem[64] = 1;
        if (answer && mem[8] !== 0) status(mine);
        return;
      case INSTR.ACTION:
        if (pending) writeMem(pending.addr, pending.data);
        pending = null;
        mem[64] = 0;
        if (answer && mem[8] !== 0) status(mine);
        return;
    }
  }

  function parse() {
    for (;;) {
      while (buf.length >= 2 && !(buf[0] === 0xff && buf[1] === 0xff)) buf.shift();
      if (buf.length < 4) return;
      const len = buf[3];
      if (len < 2) {
        buf.shift();
        continue;
      }
      const total = 4 + len;
      if (buf.length < total) return;
      const body = buf.slice(2, total - 1);
      if (checksum(body) !== buf[total - 1]) {
        buf.shift(); // resync on the next FF FF
        continue;
      }
      buf = buf.slice(total);
      handle(body[0], body[2], body.slice(3));
    }
  }

  return {
    type: "sts3215",
    partId: ctx.partId,
    get scene(): SceneKnob[] {
      return [{ id: "load", kind: "toggle", value: loaded }];
    },
    setScene(id, value) {
      if (id === "load" && typeof value === "boolean") loaded = value;
    },
    write() {},
    read: () => null,
    serial: {
      baud: STS_BAUD,
      rxPin: null,
      txPin: null,
      receive(bytes, t) {
        if (t - lastByte > SILENCE_MS) buf = [];
        lastByte = t;
        buf.push(...bytes);
        parse();
      },
      transmit(max) {
        return out.splice(0, max);
      },
    },
    tick(dtMs) {
      if (mem[40] !== 1) {
        speed = 0;
        stalled = false;
        sync();
        return;
      }
      const { min, max } = limit();
      const goal = Math.min(max, Math.max(min, word(42)));
      const target = loaded ? origin + (goal - origin) * STALL_SHARE : goal;
      const vmax = Math.min(STS_FULL_SPEED, word(46) & 0x7fff || STS_FULL_SPEED);
      const accel = mem[41] * 100;
      let left = dtMs;
      while (left > 0) {
        const h = Math.min(left, SUBSTEP_MS) / 1000;
        left -= SUBSTEP_MS;
        const dist = target - pos;
        const d = Math.abs(dist);
        if (d < 0.5) {
          // There: the target doesn't move within a tick, so the rest of it changes nothing.
          pos = target;
          speed = 0;
          break;
        }
        const dir = Math.sign(dist);
        let mag = vmax;
        if (accel > 0) {
          const want = Math.min(vmax, Math.sqrt(2 * accel * d));
          const now = Math.abs(speed);
          mag = now < want ? Math.min(want, now + accel * h) : Math.max(want, now - accel * h);
          mag = Math.max(mag, 1);
        }
        const step = Math.min(mag * h, d);
        pos += dir * step;
        speed = step >= d ? 0 : dir * mag;
        if (step >= d) pos = target;
      }
      stalled = loaded && Math.abs(goal - pos) > 0.5 && Math.abs(target - pos) < 0.5;
      sync();
    },
    visual: () => ({ kind: "busServo", angle: ((((pos / STEPS) * 360) % 360) + 360) % 360, id: mem[5] }),
  };
};
