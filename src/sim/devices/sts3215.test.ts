import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { Device, DeviceContext } from "../types";
import { busServoAdapter } from "./busServoAdapter";
import { INSTR, packet, STS_FULL_SPEED, sts3215 } from "./sts3215";

const ctx = (id = 1, volts: number | null = 12.0): DeviceContext => ({
  partId: `s${id}`,
  part: { id: `s${id}`, type: "sts3215", name: "", x: 0, y: 0, settings: { id } },
  def: getPart("sts3215")!,
  random: noiseFor("d", `s${id}`),
  fixedLevel: () => null,
  neighbour: () => null,
  netVolts: () => volts,
});

const servo = (id = 1, volts: number | null = 12.0) => sts3215(ctx(id, volts));
/** Send a packet, return the reply bytes. */
const ask = (d: Device, bytes: number[], t = 0) => {
  d.serial!.receive(bytes, t);
  return d.serial!.transmit(64, t);
};
const goalPacket = (id: number, pos: number) => packet(id, INSTR.WRITE, [42, pos & 0xff, pos >> 8]);
const readPosition = (d: Device, id = 1) => {
  const r = ask(d, packet(id, INSTR.READ, [56, 2]));
  return r[5] | (r[6] << 8);
};
const run = (d: Device, ms: number) => {
  for (let t = 0; t < ms; t += 10) d.tick(10, t);
};

describe("STS3215 protocol", () => {
  it("answers PING with FF FF 01 02 00 FC", () => {
    expect(ask(servo(), [0xff, 0xff, 0x01, 0x02, 0x01, 0xfb])).toEqual([0xff, 0xff, 0x01, 0x02, 0x00, 0xfc]);
    expect(ask(servo(5), packet(5, INSTR.PING))).toEqual(packet(5, 0));
  });

  it("builds packets with checksum ~sum", () => {
    expect(packet(1, INSTR.PING)).toEqual([0xff, 0xff, 0x01, 0x02, 0x01, 0xfb]);
    expect(packet(1, INSTR.WRITE, [42, 0x00, 0x08])).toEqual([0xff, 0xff, 0x01, 0x05, 0x03, 42, 0x00, 0x08, 0xc4]);
    // READ address 56, 2 bytes: the sum is 65, so the checksum is ~65 = 0xBE.
    expect(packet(1, INSTR.READ, [56, 2])).toEqual([0xff, 0xff, 0x01, 0x04, 0x02, 0x38, 0x02, 0xbe]);
  });

  it("the memory table starts with its model, ID, limits and torque on", () => {
    const d = servo(7);
    // model number 9 3, then (addr 5) the ID.
    expect(ask(d, packet(7, INSTR.READ, [3, 3]))).toEqual(packet(7, 0, [9, 3, 7]));
    expect(ask(d, packet(7, INSTR.READ, [9, 4]))).toEqual(packet(7, 0, [0, 0, 0xff, 0x0f]));
    expect(ask(d, packet(7, INSTR.READ, [40, 1]))).toEqual(packet(7, 0, [1]));
  });

  it("WRITE of the goal position moves the horn, and READ 56 returns where it is", () => {
    const d = servo();
    expect(readPosition(d)).toBe(2048);
    // The write is acknowledged with a bare status packet.
    expect(ask(d, goalPacket(1, 3000))).toEqual(packet(1, 0));
    run(d, 100);
    const mid = readPosition(d);
    expect(mid).toBeGreaterThan(2048);
    expect(mid).toBeLessThan(3000);
    run(d, 1000);
    expect(readPosition(d)).toBe(3000);
    expect(d.visual(0)).toEqual({ kind: "busServo", angle: (3000 / 4096) * 360, id: 1 });
    // The goal reads back too, low byte first.
    expect(ask(d, packet(1, INSTR.READ, [42, 2]))).toEqual(packet(1, 0, [3000 & 0xff, 3000 >> 8]));
  });

  it("moves at the goal speed (steps/s), full speed when 0", () => {
    const d = servo();
    ask(d, packet(1, INSTR.WRITE, [46, 1000 & 0xff, 1000 >> 8, 0])); // goal speed 1000, then goal 0
    ask(d, goalPacket(1, 3048));
    run(d, 500);
    expect(readPosition(d)).toBe(2548); // 500 steps in 0.5 s
    const f = servo();
    ask(f, goalPacket(1, 4000));
    run(f, 500);
    expect(readPosition(f)).toBe(2048 + STS_FULL_SPEED / 2);
  });

  it("ramps up and brakes with the acceleration register", () => {
    const d = servo();
    ask(d, packet(1, INSTR.WRITE, [41, 10])); // 10 × 100 = 1000 steps/s²
    ask(d, goalPacket(1, 2548)); // 500 steps away
    run(d, 100);
    // After 0.1 s of 1000 steps/s² the speed is ~100 steps/s: well short of full speed.
    expect(readPosition(d)).toBeLessThan(2048 + 20);
    run(d, 3000);
    expect(readPosition(d)).toBe(2548);
    expect(ask(d, packet(1, INSTR.READ, [66, 1]))).toEqual(packet(1, 0, [0])); // no longer moving
  });

  it("clamps the goal to the angle limits", () => {
    const d = servo();
    ask(d, packet(1, INSTR.WRITE, [11, 0x00, 0x0c])); // max angle 3072
    ask(d, goalPacket(1, 4000));
    run(d, 1000);
    expect(readPosition(d)).toBe(3072);
  });

  it("reads voltage in 0.1 V units from the supply net, the temperature, speed, moving and current", () => {
    const d = servo(1, 11.8);
    ask(d, goalPacket(1, 4000));
    run(d, 100);
    const r = ask(d, packet(1, INSTR.READ, [56, 15])); // 56..70
    const at = (a: number) => r[5 + a - 56];
    expect(at(62)).toBe(118);
    expect(at(66)).toBe(1);
    // Moving freely: load 100 → temperature 32 + 2; current = the catalog's typical 180 mA / 6.5 mA per unit.
    expect(at(63)).toBe(34);
    expect(at(69) | (at(70) << 8)).toBe(28);
    // Speed word: positive direction, full speed.
    expect(at(58) | (at(59) << 8)).toBe(STS_FULL_SPEED);
    // No supply: voltage reads 0.
    expect(ask(servo(1, null), packet(1, INSTR.READ, [62, 1]))).toEqual(packet(1, 0, [0]));
  });

  it("the load knob stalls the horn 10 % short, sets the load and draws the stall current", () => {
    const d = servo();
    expect(d.scene).toEqual([{ id: "load", kind: "toggle", value: false }]);
    d.setScene("load", true);
    ask(d, goalPacket(1, 2548));
    run(d, 2000);
    expect(readPosition(d)).toBe(2048 + 450);
    const r = ask(d, packet(1, INSTR.READ, [60, 2]));
    expect(r[5] | (r[6] << 8)).toBe(600);
    const c = ask(d, packet(1, INSTR.READ, [69, 2]));
    expect(c[5] | (c[6] << 8)).toBe(Math.round(2700 / 6.5));
    expect(ask(d, packet(1, INSTR.READ, [63, 1]))).toEqual(packet(1, 0, [44]));
    d.setScene("load", false);
    run(d, 2000);
    expect(readPosition(d)).toBe(2548);
  });

  it("REG_WRITE holds a write until ACTION", () => {
    const d = servo();
    expect(ask(d, packet(1, INSTR.REG_WRITE, [42, 0x00, 0x08]))).toEqual(packet(1, 0));
    run(d, 500);
    expect(readPosition(d)).toBe(2048);
    // The async flag is set until the action.
    expect(ask(d, packet(1, INSTR.READ, [64, 1]))).toEqual(packet(1, 0, [1]));
    expect(ask(d, packet(0xfe, INSTR.ACTION))).toEqual([]);
    run(d, 500);
    expect(readPosition(d)).toBe(2048); // the pending write was the goal 2048 itself
    ask(d, packet(1, INSTR.REG_WRITE, [42, 0x00, 0x0a])); // 2560
    ask(d, packet(0xfe, INSTR.ACTION));
    run(d, 1000);
    expect(readPosition(d)).toBe(2560);
    expect(ask(d, packet(1, INSTR.READ, [64, 1]))).toEqual(packet(1, 0, [0]));
  });

  it("SYNC_WRITE sets two servos' goals and answers nothing", () => {
    const a = servo(1);
    const b = servo(2);
    const sync = packet(0xfe, INSTR.SYNC_WRITE, [42, 2, 1, 0x00, 0x0a, 2, 0x00, 0x04]); // id 1 → 2560, id 2 → 1024
    expect(ask(a, sync)).toEqual([]);
    expect(ask(b, sync)).toEqual([]);
    run(a, 1000);
    run(b, 1000);
    expect(readPosition(a, 1)).toBe(2560);
    expect(readPosition(b, 2)).toBe(1024);
    // A servo not named in the list stays where it is.
    const c = servo(3);
    ask(c, sync);
    run(c, 1000);
    expect(readPosition(c, 3)).toBe(2048);
  });

  it("the broadcast id is obeyed and answers nothing", () => {
    const d = servo();
    expect(ask(d, goalPacket(0xfe, 2300))).toEqual([]);
    expect(ask(d, packet(0xfe, INSTR.PING))).toEqual([]);
    run(d, 1000);
    expect(readPosition(d)).toBe(2300);
  });

  it("a bad checksum is ignored, then the next good packet is read", () => {
    const d = servo();
    const bad = packet(1, INSTR.PING);
    bad[bad.length - 1] ^= 0x01;
    expect(ask(d, bad)).toEqual([]);
    expect(ask(d, packet(1, INSTR.PING))).toEqual(packet(1, 0));
    // Garbage before a packet is skipped; a packet split across two sends is joined.
    expect(ask(d, [0x00, 0x12, ...packet(1, INSTR.PING)])).toEqual(packet(1, 0));
    const p = packet(1, INSTR.PING);
    expect(ask(d, p.slice(0, 3), 0)).toEqual([]);
    expect(ask(d, p.slice(3), 10)).toEqual(packet(1, 0));
    // …but a half packet is forgotten after 100 ms of silence.
    ask(d, p.slice(0, 3), 1000);
    expect(ask(d, packet(1, INSTR.PING), 1200)).toEqual(packet(1, 0));
  });

  it("a packet for another id is ignored", () => {
    const d = servo(1);
    expect(ask(d, packet(2, INSTR.PING))).toEqual([]);
    expect(ask(d, goalPacket(2, 3000))).toEqual([]);
    run(d, 1000);
    expect(readPosition(d, 1)).toBe(2048);
  });

  it("WRITE to the ID register renames the servo", () => {
    const d = servo(1);
    expect(ask(d, packet(1, INSTR.WRITE, [5, 9]))).toEqual(packet(1, 0));
    expect(ask(d, packet(1, INSTR.PING))).toEqual([]);
    expect(ask(d, packet(9, INSTR.PING))).toEqual(packet(9, 0));
    expect(d.visual(0)).toMatchObject({ id: 9 });
  });

  it("status return level 0 silences write acknowledgements but not reads", () => {
    const d = servo();
    ask(d, packet(1, INSTR.WRITE, [8, 0]));
    expect(ask(d, goalPacket(1, 2100))).toEqual([]);
    expect(ask(d, packet(1, INSTR.READ, [8, 1]))).toEqual(packet(1, 0, [0]));
  });

  it("torque off leaves the horn free; writing 128 to torque sets the middle", () => {
    const d = servo();
    ask(d, packet(1, INSTR.WRITE, [40, 0]));
    ask(d, goalPacket(1, 3000));
    run(d, 500);
    expect(readPosition(d)).toBe(2048);
    ask(d, packet(1, INSTR.WRITE, [40, 1]));
    run(d, 1000);
    expect(readPosition(d)).toBe(3000);
    ask(d, packet(1, INSTR.WRITE, [40, 128]));
    expect(readPosition(d)).toBe(2048);
  });

  it("the ID comes from the part's setting, 1 by default", () => {
    const d = sts3215({ ...ctx(), part: { id: "x", type: "sts3215", name: "", x: 0, y: 0, settings: {} } });
    expect(d.visual(0)).toMatchObject({ id: 1 });
    expect(servo(253).visual(0)).toMatchObject({ id: 253 });
  });
});

describe("Bus Servo Adapter (A)", () => {
  /** An adapter whose servo1 socket sees these servos on its net. */
  const bus = (servos: Device[]) => {
    const c: DeviceContext = {
      partId: "a",
      part: { id: "a", type: "bus-servo-adapter", name: "", x: 0, y: 0, settings: {} },
      def: getPart("bus-servo-adapter")!,
      random: noiseFor("d", "a"),
      fixedLevel: () => null,
      neighbour: (pin, want) => {
        if (pin !== "servo1-vplus") return null;
        const device = servos.find((d) => !want || want(d));
        return device ? { device, pin: "bus1-vplus" } : null;
      },
    };
    return busServoAdapter(c);
  };

  it("is a 1 Mbaud serial device: TX takes the board's TX, RX gives to the board's RX", () => {
    const a = bus([]);
    expect(a.serial).toMatchObject({ baud: 1_000_000, rxPin: "tx", txPin: "rx" });
    expect(a.visual(0)).toEqual({ kind: "none" });
  });

  it("forwards the board's bytes to every servo and returns the addressed one's status", () => {
    const s1 = servo(1);
    const s2 = servo(2);
    const a = bus([s1, s2]);
    a.serial!.receive(packet(2, INSTR.PING), 0);
    expect(a.serial!.transmit(64, 0)).toEqual(packet(2, 0));
    a.serial!.receive(packet(0xfe, INSTR.SYNC_WRITE, [42, 2, 1, 0x00, 0x0a, 2, 0x00, 0x04]), 1);
    expect(a.serial!.transmit(64, 1)).toEqual([]);
    run(s1, 1000);
    run(s2, 1000);
    expect(readPosition(s1, 1)).toBe(2560);
    expect(readPosition(s2, 2)).toBe(1024);
    a.serial!.receive(packet(1, INSTR.READ, [56, 2]), 2000);
    expect(a.serial!.transmit(64, 2000)).toEqual(packet(1, 0, [2560 & 0xff, 2560 >> 8]));
  });

  it("two servos with the same ID: only the first is heard", () => {
    const s1 = servo(1);
    const s2 = servo(1);
    s2.setScene("load", true);
    const a = bus([s1, s2]);
    a.serial!.receive(packet(1, INSTR.PING), 0);
    expect(a.serial!.transmit(64, 0)).toEqual(packet(1, 0));
    // The second's reply was dropped, not queued for later.
    expect(a.serial!.transmit(64, 0)).toEqual([]);
  });

  it("ignores a part on the net that isn't a bus servo", () => {
    const other = { ...servo(1), type: "sg90" } as Device;
    const a = bus([other]);
    a.serial!.receive(packet(1, INSTR.PING), 0);
    expect(a.serial!.transmit(64, 0)).toEqual([]);
  });

  it("two adapters on one supply: each hears only the servos cabled to it, along the chain", () => {
    const s1 = servo(1);
    const s2 = servo(2);
    const s3 = servo(3);
    const all = [s1, s2, s3];
    // Adapter A: servo1 -> s1.bus1, s1.bus2 -> s2.bus1. Adapter B: servo1 -> s3.bus1.
    const cables = (own: Record<string, [Device, string]>): DeviceContext["cabled"] =>
      (port, of) => {
        const key = of ? `${of}.${port}` : port;
        const hit = own[key];
        return hit ? { device: hit[0], port: hit[1] } : null;
      };
    const adapter = (partId: string, cabled: DeviceContext["cabled"]) =>
      busServoAdapter({
        partId,
        part: { id: partId, type: "bus-servo-adapter", name: "", x: 0, y: 0, settings: {} },
        def: getPart("bus-servo-adapter")!,
        random: noiseFor("d", partId),
        fixedLevel: () => null,
        neighbour: (pin, want) => {
          const device = pin === "servo1-vplus" ? all.find((d) => !want || want(d)) : undefined;
          return device ? { device, pin: "bus1-vplus" } : null;
        },
        cabled,
      });
    const a = adapter("a", cables({ servo1: [s1, "bus1"], "s1.bus2": [s2, "bus1"] }));
    const b = adapter("b", cables({ servo1: [s3, "bus1"] }));
    a.serial!.receive(packet(3, INSTR.PING), 0);
    expect(a.serial!.transmit(64, 0)).toEqual([]);
    a.serial!.receive(packet(2, INSTR.PING), 0);
    expect(a.serial!.transmit(64, 0)).toEqual(packet(2, 0));
    b.serial!.receive(packet(2, INSTR.PING), 0);
    expect(b.serial!.transmit(64, 0)).toEqual([]);
    b.serial!.receive(packet(3, INSTR.PING), 0);
    expect(b.serial!.transmit(64, 0)).toEqual(packet(3, 0));
  });
});
