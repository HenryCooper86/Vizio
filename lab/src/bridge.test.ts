// @vitest-environment node
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { builder } from "../../src/checks/testing";
import { s3SmartHelmet } from "../../src/examples/hudProjects";
import { simModel } from "../../src/sim/model";
import { labBoard } from "./boards";
import { SPI_CHUNK, createBridge, serveBridge, type BridgeReply, type BridgeRequest } from "./bridge";
import { built, esp32SonarExample, lidarExample, picoExample, piSonar, x5Example } from "./fixtures";

const bridgeOf = (b: ReturnType<typeof built>) => {
  const br = createBridge(b.sim, b.lab);
  let id = 0;
  const call = (op: string, fields: Record<string, unknown> = {}): BridgeReply => br.handle({ id: ++id, op, ...fields });
  return { br, call };
};
const ok = (r: BridgeReply) => {
  if (!r.ok) throw new Error(`not ok: ${JSON.stringify(r.error)}`);
  return r;
};
const err = (r: BridgeReply) => {
  if (r.ok) throw new Error(`ok: ${JSON.stringify(r)}`);
  return r.error;
};

describe("bridge over the Pi 5 LiDAR example", () => {
  it("hello names the board, its wired pins in both numberings and its I2C bus", () => {
    const { call } = bridgeOf(lidarExample());
    const r = ok(call("hello"));
    expect(r.board).toBe("raspberry-pi-5");
    expect(r.language).toBe("gpiozero");
    expect(r.i2c).toEqual([{ bus: 1 }]);
    const pins = r.pins as { id: string; number: number; bcm: number; name: string }[];
    expect(pins.map((p) => [p.id, p.number, p.bcm])).toEqual([["pin10", 10, 15]]);
    expect(pins[0].name).toMatch(/TX$/);
  });

  it("an unwired pin reads its pull, else 0, and writes nothing", () => {
    const { call } = bridgeOf(lidarExample());
    expect(ok(call("gpio.read", { pin: 17, numbering: "bcm" })).level).toBe(0);
    ok(call("gpio.setup", { pin: 17, numbering: "bcm", mode: "in", pull: "up" }));
    expect(ok(call("gpio.read", { pin: 17, numbering: "bcm" })).level).toBe(1);
    ok(call("gpio.setup", { pin: 11, numbering: "board", mode: "in", pull: "down" }));
    expect(ok(call("gpio.read", { pin: 17, numbering: "bcm" })).level).toBe(0);
    ok(call("gpio.write", { pin: 22, numbering: "bcm", level: 1 }));
    expect(ok(call("gpio.read", { pin: 22, numbering: "bcm" })).level).toBe(1); // an output reads back
  });

  it("I2C: bus 1 is there with nothing on it; another bus is errno 2; an empty address errno 121", () => {
    const { call } = bridgeOf(lidarExample());
    expect(ok(call("i2c.scan", { bus: 1 })).addresses).toEqual([]);
    expect(err(call("i2c.scan", { bus: 3 }))).toEqual({
      type: "FileNotFoundError",
      errno: 2,
      message: "[Errno 2] No such file or directory: '/dev/i2c-3'",
    });
    expect(err(call("i2c.read", { bus: 1, addr: 0x68, reg: 0x75, n: 1 }))).toEqual({
      type: "OSError",
      errno: 121,
      message: "[Errno 121] Remote I/O error",
    });
    expect(err(call("i2c.write", { bus: 1, addr: 0x68, bytes: [0x6b, 0] })).errno).toBe(121);
  });

  it("bad requests are ValueErrors or RuntimeErrors, with the request's id", () => {
    const { br, call } = bridgeOf(lidarExample());
    expect(err(call("gpio.read", { pin: 1, numbering: "board" })).type).toBe("ValueError");
    expect(err(call("gpio.read", { pin: 0, numbering: "bcm" })).type).toBe("ValueError");
    expect(err(call("gpio.setup", { pin: 17, numbering: "bcm", mode: "sideways", pull: null })).type).toBe("ValueError");
    expect(err(call("pwm.set", { pin: 18, numbering: "bcm", hz: 0, duty: 0.5 })).type).toBe("ValueError");
    expect(err(call("pwm.set", { pin: 18, numbering: "bcm", hz: 50, duty: 1.5 })).type).toBe("ValueError");
    expect(err(call("gpio.fly")).type).toBe("RuntimeError");
    expect(br.handle({ id: 77, op: "nope" } as BridgeRequest).id).toBe(77);
  });
});

describe("bridge over the RDK X5 example", () => {
  it("BOARD 8 is the UART TX pin: set up as an output it drives and reads back", () => {
    const { call } = bridgeOf(x5Example());
    ok(call("gpio.setup", { pin: 8, numbering: "board", mode: "out", pull: null }));
    ok(call("gpio.write", { pin: 8, numbering: "board", level: 1 }));
    expect(ok(call("gpio.read", { pin: 8, numbering: "board" })).level).toBe(1);
    // GPIO.cleanup releases it as an input: nothing holds the net then.
    ok(call("gpio.setup", { pin: 8, numbering: "board", mode: "in", pull: null }));
    expect(ok(call("gpio.read", { pin: 8, numbering: "board" })).level).toBe(0);
  });

  it("BCM numbering is a ValueError; buses 0 and 5 exist, others don't", () => {
    const { call } = bridgeOf(x5Example());
    expect(err(call("gpio.setup", { pin: 17, numbering: "bcm", mode: "out", pull: null })).type).toBe("ValueError");
    expect(ok(call("hello")).i2c).toEqual([{ bus: 0 }, { bus: 5 }]);
    expect(ok(call("i2c.scan", { bus: 5 })).addresses).toEqual([]);
    expect(err(call("i2c.scan", { bus: 1 })).errno).toBe(2);
  });
});

describe("bridge over a Pi 5 with an HC-SR04 and an MPU-6050", () => {
  const setup = () => {
    const b = built(piSonar(), "raspberry-pi-5");
    expect(b.sim.devices.filter((d) => d.device).map((d) => d.part.type).sort()).toEqual(["hc-sr04", "level-shifter-bss138", "mpu6050-gy521"]);
    return bridgeOf(b);
  };

  it("the write that ends a Trig pulse answers with the Echo pulse, on the Echo's numbers", () => {
    const { call } = setup();
    ok(call("gpio.setup", { pin: 23, numbering: "bcm", mode: "out", pull: null }));
    ok(call("gpio.setup", { pin: 24, numbering: "bcm", mode: "in", pull: null }));
    expect(ok(call("gpio.write", { pin: 23, numbering: "bcm", level: 0 })).echo).toBeUndefined();
    expect(ok(call("gpio.write", { pin: 23, numbering: "bcm", level: 1 })).echo).toBeUndefined();
    // 42 cm, the model's default scene: 42 × 58 µs.
    expect(ok(call("gpio.write", { pin: 23, numbering: "bcm", level: 0 })).echo).toEqual({ pin: 18, bcm: 24, gp: null, gpio: null, us: 2436 });
    // Idle, the Echo pin reads low.
    expect(ok(call("gpio.read", { pin: 24, numbering: "bcm" })).level).toBe(0);
    // In BOARD numbering too.
    ok(call("gpio.write", { pin: 16, numbering: "board", level: 1 }));
    expect(ok(call("gpio.write", { pin: 16, numbering: "board", level: 0 })).echo).toMatchObject({ pin: 18, bcm: 24 });
  });

  it("an output set up without `initial` drives low, or keeps the level it already had", () => {
    const b = built(piSonar(), "raspberry-pi-5");
    const writes: unknown[] = [];
    const write = b.sim.write.bind(b.sim);
    b.sim.write = (pin, drive) => {
      writes.push([pin, drive]);
      write(pin, drive);
    };
    const { call } = bridgeOf(b);
    ok(call("gpio.setup", { pin: 23, numbering: "bcm", mode: "out", pull: null }));
    expect(writes).toEqual([["pin16", { kind: "level", level: 0 }]]);
    ok(call("gpio.write", { pin: 23, numbering: "bcm", level: 1 }));
    ok(call("gpio.setup", { pin: 23, numbering: "bcm", mode: "out", pull: null }));
    expect(writes.at(-1)).toEqual(["pin16", { kind: "level", level: 1 }]);
    expect(ok(call("gpio.read", { pin: 23, numbering: "bcm" })).level).toBe(1);
  });

  it("I2C bus 1 finds the MPU-6050 at 0x68 and reads its WHO_AM_I", () => {
    const { call } = setup();
    expect(ok(call("i2c.scan", { bus: 1 })).addresses).toEqual([0x68]);
    ok(call("i2c.write", { bus: 1, addr: 0x68, bytes: [0x6b, 0] }));
    expect(ok(call("i2c.read", { bus: 1, addr: 0x68, reg: 0x75, n: 1 })).bytes).toEqual([0x68]);
    expect(ok(call("i2c.read", { bus: 1, addr: 0x68, reg: 0x3b, n: 6 })).bytes).toHaveLength(6);
    expect(err(call("i2c.read", { bus: 1, addr: 0x3c, reg: null, n: 1 })).errno).toBe(121);
  });

  it("a rebuilt board keeps the outputs the code holds and forgets nothing else", () => {
    const { br, call } = setup();
    ok(call("gpio.setup", { pin: 23, numbering: "bcm", mode: "out", pull: null }));
    ok(call("gpio.write", { pin: 23, numbering: "bcm", level: 1 }));
    const again = built(piSonar(), "raspberry-pi-5");
    br.setBoard(again.sim, again.lab);
    expect(ok(call("gpio.read", { pin: 23, numbering: "bcm" })).level).toBe(1);
    expect(ok(call("gpio.write", { pin: 23, numbering: "bcm", level: 0 })).echo).toMatchObject({ bcm: 24 });
  });
});

describe("spi.transfer over the smart helmet (R209): SSD1331 and Arducam on GPIO15/16, MISO GPIO17", () => {
  const setUp = () => {
    const b = built(s3SmartHelmet(), "esp32-s3-devkitc-1");
    const { call } = bridgeOf(b);
    for (const pin of [4, 7]) ok(call("gpio.write", { pin, numbering: "gpio", level: 1 })); // both CS high
    return { b, call };
  };

  it("the camera answers while its CS is low: a test-register write reads back", () => {
    const { call } = setUp();
    ok(call("gpio.write", { pin: 7, numbering: "gpio", level: 0 }));
    ok(call("spi.transfer", { sck: 15, mosi: 16, numbering: "gpio", bytes: [0x80, 0x55], read: false }));
    ok(call("gpio.write", { pin: 7, numbering: "gpio", level: 1 }));
    ok(call("gpio.write", { pin: 7, numbering: "gpio", level: 0 }));
    expect(ok(call("spi.transfer", { sck: 15, mosi: 16, numbering: "gpio", bytes: [0x00, 0x00] })).bytes).toEqual([0x00, 0x55]);
    ok(call("gpio.write", { pin: 7, numbering: "gpio", level: 1 }));
    // CS high: the camera is not selected and nothing else answers, so the bus reads zeros.
    expect(ok(call("spi.transfer", { sck: 15, mosi: 16, numbering: "gpio", bytes: [0x00, 0x00] })).bytes).toEqual([0, 0]);
  });

  it("the screen takes the bytes as a write and answers nothing; with read: false nothing comes back", () => {
    const { b, call } = setUp();
    const screen = b.sim.devices.find((sd) => sd.part.type === "ssd1331-oled-96x64")!.device!;
    const spy = vi.spyOn(screen, "spiWrite");
    const r = ok(call("spi.transfer", { sck: 15, mosi: 16, numbering: "gpio", bytes: [0xaf], read: false }));
    expect(r.bytes).toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(Array.from(spy.mock.calls[0][0])).toEqual([0xaf]);
  });

  it("says quiet only while no device answers, and a quiet write a device answers is an error (R210)", () => {
    const { call } = setUp();
    const rd = { sck: 15, mosi: 16, numbering: "gpio", bytes: [0x00, 0x00] };
    expect(ok(call("spi.transfer", rd)).quiet).toBe(true); // both CS high
    expect(ok(call("spi.transfer", { ...rd, read: false, quiet: true })).bytes).toBeUndefined();
    ok(call("gpio.write", { pin: 7, numbering: "gpio", level: 0 })); // the camera selected
    expect(ok(call("spi.transfer", rd)).quiet).toBe(false);
    const e = err(call("spi.transfer", { ...rd, read: false, quiet: true }));
    expect(e.type).toBe("RuntimeError");
    expect(e.message).toMatch(/already read as 0/);
  });

  it("pins with nothing on them, or swapped, give zeros; bad requests are ValueErrors", () => {
    const { call } = setUp();
    expect(ok(call("spi.transfer", { sck: 16, mosi: 15, numbering: "gpio", bytes: [1, 2, 3] })).bytes).toEqual([0, 0, 0]);
    expect(err(call("spi.transfer", { sck: 15, mosi: 15, numbering: "gpio", bytes: [1] })).type).toBe("ValueError");
    expect(err(call("spi.transfer", { sck: 15, mosi: 16, numbering: "gpio", bytes: ["x"] })).type).toBe("ValueError");
    expect(err(call("spi.transfer", { sck: 15, mosi: 16, numbering: "gpio", bytes: new Array(SPI_CHUNK + 1).fill(0) })).type).toBe("ValueError");
  });
});

describe("serveBridge", () => {
  it("answers newline JSON from several clients on a Unix socket, and removes it on close", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vizio-bridge-"));
    const path = join(dir, "board.sock");
    const b = lidarExample();
    const server = await serveBridge(path, createBridge(b.sim, b.lab));
    const ask = (lines: string[]) =>
      new Promise<unknown[]>((resolve, reject) => {
        const s = createConnection(path);
        let buf = "";
        s.setEncoding("utf8");
        s.on("data", (d: string) => {
          buf += d;
          const got = buf.split("\n").filter(Boolean);
          if (got.length === lines.length) {
            s.end();
            resolve(got.map((l) => JSON.parse(l)));
          }
        });
        s.on("error", reject);
        s.write(lines.join("\n") + "\n");
      });
    const [a, c] = await Promise.all([
      ask(['{"id":1,"op":"i2c.scan","bus":1}', '{"id":2,"op":"gpio.read","pin":17,"numbering":"bcm"}']),
      ask(["not json"]),
    ]);
    expect(a).toEqual([
      { id: 1, ok: true, addresses: [] },
      { id: 2, ok: true, level: 0 },
    ]);
    expect(c).toEqual([{ id: null, ok: false, error: { type: "RuntimeError", errno: null, message: "A request is one line of JSON" } }]);
    await server.close();
    expect(existsSync(path)).toBe(false);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("the echo reply names the Echo pin in every numbering the board has", () => {
  const ping = (call: ReturnType<typeof bridgeOf>["call"], pin: number, numbering: string) => {
    ok(call("gpio.write", { pin, numbering, level: 1 }));
    return ok(call("gpio.write", { pin, numbering, level: 0 })).echo as Record<string, unknown>;
  };
  it("Pico 2: gp 17 and header pin 22, no bcm or gpio", () => {
    const { call } = bridgeOf(picoExample());
    expect(ping(call, 16, "gp")).toMatchObject({ pin: 22, bcm: null, gp: 17, gpio: null });
  });
  it("ESP32: gpio 18, no header pin", () => {
    const { call } = bridgeOf(esp32SonarExample());
    expect(ping(call, 5, "gpio")).toMatchObject({ pin: null, bcm: null, gp: null, gpio: 18 });
  });
});

describe("spi.transfer with hz over a WS2812B strip on MOSI (R209)", () => {
  // The Pi 5's MOSI (GPIO10, header pin 19) wired to the strip's DIN, as the starter program's pixels() helper expects.
  const strip = () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const led = b.add("ws2812b-strip");
    b.wire([pi, "pin19"], [led, "din"]);
    b.wire([pi, "pin2"], [led, "5v"]);
    b.wire([pi, "pin6"], [led, "gnd"]);
    const d = b.design;
    const board = d.parts.find((p) => p.type === "raspberry-pi-5")!;
    // The design has a warning of its own (3.3 V data into a 5 V strip), so the model is built with none.
    return { sim: simModel(d, [], board.id), lab: labBoard(d, board)! };
  };
  const bytes = (colours: [number, number, number][]) => {
    let bits = "";
    for (const [r, g, b] of colours) for (const x of [g, r, b]) bits += x.toString(2).padStart(8, "0");
    let st = [...bits].map((x) => (x === "1" ? "110" : "100")).join("") + "0".repeat(120);
    st += "0".repeat((8 - (st.length % 8)) % 8);
    return Array.from({ length: st.length / 8 }, (_, i) => parseInt(st.slice(i * 8, i * 8 + 8), 2));
  };

  it("lights the strip from the bit stream; without hz nothing reaches it", () => {
    const b = strip();
    const { call } = bridgeOf(b as ReturnType<typeof built>);
    const dev = b.sim.devices.find((sd) => sd.device?.type === "ws2812b-strip")!.device!;
    const colours = (): number[][] => (dev.visual(0) as { colours: number[][] }).colours;
    const data = bytes([[255, 0, 0], [0, 64, 9]]);
    ok(call("spi.transfer", { sck: 11, mosi: 10, numbering: "bcm", bytes: data, read: false }));
    expect(colours().every((c) => c.every((x) => x === 0))).toBe(true);
    ok(call("spi.transfer", { sck: 11, mosi: 10, numbering: "bcm", bytes: data, read: false, hz: 2400000 }));
    expect(colours().slice(0, 2)).toEqual([[255, 0, 0], [0, 64, 9]]);
  });
});
