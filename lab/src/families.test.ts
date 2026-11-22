// @vitest-environment node
// The board families' facts and the bridge ops the microcontroller clients
// and the camera/power shims use: numberings, adc.read, gpio.pulse, uart.*,
// i2c on chosen pins, camera.*, power.list, and the TCP listener.
import { mkdtempSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { builder } from "../../src/checks/testing";
import { createBridge, serveBridge, serveBridgeTcp, type BridgeClient, type BridgeReply } from "./bridge";
import { labBoard } from "./boards";
import { boardOf, built, esp32Example, picoExample, piBattery, unoRelay, x5Example } from "./fixtures";
import { headerPin, PinError } from "./pins";

const bridgeOf = (b: ReturnType<typeof built>) => {
  const br = createBridge(b.sim, b.lab);
  let id = 0;
  const call = (op: string, fields: Record<string, unknown> = {}): BridgeReply => br.handle({ id: ++id, op, ...fields });
  return { br, call };
};
const ok = (r: BridgeReply) => {
  if (!r.ok) throw new Error(`not ok: ${JSON.stringify(r.error)}`);
  return r as Record<string, unknown>;
};
const err = (r: BridgeReply) => {
  if (r.ok) throw new Error(`ok: ${JSON.stringify(r)}`);
  return r.error;
};
const visualOf = (b: ReturnType<typeof built>, type: string) => {
  const sd = b.sim.devices.find((d) => d.part.type === type)!;
  return b.sim.visuals().get(sd.part.id)!;
};
const text = (bytes: unknown) => String.fromCharCode(...(bytes as number[]));

describe("labBoard per family", () => {
  it("Pico 2: maker@pico2 in ~/pico, GP numbers on the edge pins, the LED on GP25, I2C0 on GP4/GP5, no UART device", () => {
    const l = picoExample().lab;
    expect(l).toMatchObject({ family: "pico", user: "maker", host: "pico2", workspace: "pico", native: "gp", numberings: ["gp", "board"], i2cControllers: 2 });
    expect(headerPin(l, 15, "gp")).toEqual({ id: "pin20", physical: 20, bcm: null, gp: 15 });
    expect(headerPin(l, 0, "gp").id).toBe("pin1");
    expect(headerPin(l, 26, "gp")).toMatchObject({ id: "pin31", analog: true });
    expect(headerPin(l, 28, "gp").id).toBe("pin34");
    expect(headerPin(l, 25, "gp")).toEqual({ id: "led", physical: null, bcm: null, gp: 25 });
    expect(headerPin(l, 20, "board").gp).toBe(15);
    for (const gp of [23, 24, 29, 30, -1]) expect(() => headerPin(l, gp, "gp")).toThrow(PinError);
    expect(() => headerPin(l, 15, "bcm")).toThrow(/no bcm numbering/);
    // 26 GPs on the edge (GP0–22, GP26–28) and the LED.
    expect(l.pins).toHaveLength(27);
    expect(l.i2c).toEqual([{ bus: 0, controller: "I2C0", sda: "pin6", scl: "pin7" }]);
    expect(l.uarts).toEqual([]);
  });

  it("ESP32 boards: maker@esp32 / maker@esp32-s3, GPIO numbers only; the flash pins are not channels", () => {
    const l = esp32Example().lab;
    expect(l).toMatchObject({ family: "esp32", user: "maker", host: "esp32", workspace: "sketch", numberings: ["gpio"] });
    expect(headerPin(l, 21, "gpio")).toEqual({ id: "gpio21", physical: null, bcm: null, gpio: 21 });
    expect(headerPin(l, 36, "gpio")).toMatchObject({ analog: true });
    expect(() => headerPin(l, 6, "gpio")).toThrow(/flash/);
    expect(() => headerPin(l, 21, "board")).toThrow(PinError);
    const b = builder();
    b.add("esp32-s3-devkitc-1");
    const s3 = labBoard(b.design, boardOf(b.design, "esp32-s3-devkitc-1"))!;
    expect(s3).toMatchObject({ host: "esp32-s3", user: "maker", numberings: ["gpio"] });
    expect(s3.i2c).toEqual([]); // Wire picks its pins; the bridge serves the ones a request names
  });

  it("Uno and Nano: maker@uno / maker@nano in ~/sketch; their pins belong to the AVR worker, not the bridge", () => {
    const l = built(unoRelay(), "arduino-uno-r3").lab;
    expect(l).toMatchObject({ family: "avr", user: "maker", host: "uno", workspace: "sketch", numberings: [], pins: [], uarts: [] });
    expect(() => headerPin(l, 7, "board")).toThrow(/no board numbering/);
  });

  it("the four boards of R177: a Pi 4 as pi with BCM numbers, a Pico W whose LED is not a GP, an ESP32-C3 with one I2C controller, a Mega on the AVR worker", () => {
    const one = (type: string, wire?: (b: ReturnType<typeof builder>, id: string) => void) => {
      const b = builder();
      const id = b.add(type);
      wire?.(b, id);
      return labBoard(b.design, boardOf(b.design, type))!;
    };
    const pi4 = one("raspberry-pi-4");
    expect(pi4).toMatchObject({ family: "linux", user: "pi", bcm: true, native: "bcm", numberings: ["board", "bcm"], workspace: null });
    expect(headerPin(pi4, 17, "bcm")).toEqual({ id: "pin11", physical: 11, bcm: 17 });
    expect(headerPin(pi4, 11, "board").bcm).toBe(17);
    // UART0 on GPIO14/15 is /dev/ttyAMA0 once dtoverlay=disable-bt gives it back, as the pin setup code says.
    expect(pi4.uarts).toEqual([{ device: "/dev/ttyAMA0", rx: "pin10", tx: "pin8" }]);
    expect(pi4.i2c).toEqual([{ bus: 1, controller: "I2C1", sda: "pin3", scl: "pin5" }]);

    const picoW = one("pi-pico-w");
    expect(picoW).toMatchObject({ family: "pico", user: "maker", host: "picow", workspace: "pico", native: "gp", numberings: ["gp", "board"], i2cControllers: 2 });
    expect(picoW.pins).toHaveLength(27);
    expect(headerPin(picoW, 15, "gp")).toEqual({ id: "pin20", physical: 20, bcm: null, gp: 15 });
    // The LED is the wireless chip's: the bridge's own number for it, which Pin("LED") sends; GP25 is not a pin.
    expect(headerPin(picoW, 64, "gp")).toEqual({ id: "led", physical: null, bcm: null, gp: 64 });
    expect(() => headerPin(picoW, 25, "gp")).toThrow(/its LED is Pin\("LED"\), on the wireless chip/);

    const c3 = one("esp32-c3-devkitm-1");
    expect(c3).toMatchObject({ family: "esp32", user: "maker", host: "esp32-c3", workspace: "sketch", numberings: ["gpio"], i2cControllers: 1 });
    expect(headerPin(c3, 8, "gpio")).toEqual({ id: "gpio8", physical: null, bcm: null, gpio: 8 });
    for (const n of [0, 1, 2, 3, 4]) expect(headerPin(c3, n, "gpio")).toMatchObject({ analog: true });
    expect(headerPin(c3, 5, "gpio").analog).toBeUndefined(); // ADC2, which the part leaves out
    // GPIO11–17 are the module's flash; nothing past GPIO21 exists.
    for (const n of [12, 15, 17, 22, 34]) expect(() => headerPin(c3, n, "gpio")).toThrow(PinError);

    const mega = one("arduino-mega-2560-r3");
    expect(mega).toMatchObject({ family: "avr", user: "maker", host: "mega", workspace: "sketch", numberings: [], pins: [], uarts: [] });
  });

  it("power: the parts on the board's supply pins, and the supplies behind them", () => {
    const b = built(piBattery(), "raspberry-pi-5");
    const id = (t: string) => b.design.parts.find((p) => p.type === t)!.id;
    expect(b.lab.powerFeeds).toEqual([id("lm2596")]);
    expect(new Set(b.lab.powerChain)).toEqual(new Set([id("lm2596"), id("lipo-2s")]));
    // The X5 example's LiPo feeds the servo adapter, not the board.
    const x = x5Example();
    expect(x.lab.powerChain).not.toContain(x.design.parts.find((p) => p.type === "lipo-2s")!.id);
  });
});

describe("a Pico's on-board LED in the lab (R177)", () => {
  const pinsOf = (b: ReturnType<typeof built>) => (b.sim.visuals().get(b.board.id) as { kind: "board"; pins: Record<string, unknown> }).pins;

  it("the Pico 2's LED on GP25 shows in the board's pins, as in the page's console", () => {
    const b = picoExample();
    const { call } = bridgeOf(b);
    ok(call("gpio.setup", { pin: 25, numbering: "gp", mode: "out" }));
    ok(call("gpio.write", { pin: 25, numbering: "gp", level: 1 }));
    expect(pinsOf(b).gp25).toEqual({ kind: "out", level: 1 });
    ok(call("gpio.write", { pin: 25, numbering: "gp", level: 0 }));
    expect(pinsOf(b).gp25).toEqual({ kind: "out", level: 0 });
  });

  it("the Pico W's LED is the bridge's pin 64, the wireless chip's WL_GPIO0; GP25 is refused", () => {
    const d = builder();
    d.add("pi-pico-w");
    const b = built(d.design, "pi-pico-w");
    const { call } = bridgeOf(b);
    expect(ok(call("hello"))).toMatchObject({ board: "pi-pico-w", family: "pico", language: "micropython" });
    ok(call("gpio.setup", { pin: 64, numbering: "gp", mode: "out" }));
    ok(call("gpio.write", { pin: 64, numbering: "gp", level: 1 }));
    expect(pinsOf(b)["wl-gpio0"]).toEqual({ kind: "out", level: 1 });
    expect(ok(call("gpio.read", { pin: 64, numbering: "gp" })).level).toBe(1);
    expect(err(call("gpio.setup", { pin: 25, numbering: "gp", mode: "out" })).message).toMatch(/GP25 is not a pin code can use on a Raspberry Pi Pico W/);
  });
});

describe("bridge ops for the Pico 2", () => {
  it("GP15 drives the relay (active low); the LED on GP25 reads back and drives nothing", () => {
    const b = picoExample();
    const { call } = bridgeOf(b);
    ok(call("gpio.setup", { pin: 15, numbering: "gp", mode: "out" }));
    ok(call("gpio.write", { pin: 15, numbering: "gp", level: 0 }));
    expect(visualOf(b, "relay-module-5v-1ch")).toEqual({ kind: "relay", on: true });
    ok(call("gpio.write", { pin: 15, numbering: "gp", level: 1 }));
    expect(visualOf(b, "relay-module-5v-1ch")).toEqual({ kind: "relay", on: false });
    ok(call("gpio.write", { pin: 25, numbering: "gp", level: 1 }));
    expect(ok(call("gpio.read", { pin: 25, numbering: "gp" })).level).toBe(1);
    const hello = ok(call("hello"));
    expect(hello).toMatchObject({ board: "pi-pico-2", family: "pico", language: "micropython" });
    expect((hello.pins as { id: string; gp: number }[]).find((p) => p.id === "pin20")).toMatchObject({ number: 20, gp: 15 });
  });

  it("I2C on the pins the code chose: GP4/GP5 find the MPU-6050, other pins nothing; a third controller is a ValueError", () => {
    const { call } = bridgeOf(picoExample());
    expect(ok(call("i2c.scan", { bus: 0, sda: 4, scl: 5 })).addresses).toEqual([0x68]);
    expect(ok(call("i2c.scan", { bus: 0, sda: 8, scl: 9 })).addresses).toEqual([]);
    expect(ok(call("i2c.read", { bus: 0, sda: 4, scl: 5, addr: 0x68, reg: 0x75, n: 1 })).bytes).toEqual([0x68]);
    expect(err(call("i2c.read", { bus: 0, sda: 8, scl: 9, addr: 0x68, reg: 0x75, n: 1 })).errno).toBe(121);
    expect(err(call("i2c.scan", { bus: 2, sda: 4, scl: 5 })).type).toBe("ValueError");
    expect(err(call("i2c.scan", { bus: 0, sda: 23, scl: 5 })).type).toBe("ValueError");
    // Without pins, the board's own bus by number.
    expect(ok(call("i2c.scan", { bus: 0 })).addresses).toEqual([0x68]);
  });

  it("adc.read: a GP without an ADC is a ValueError, an open ADC pin reads 0", () => {
    const { call } = bridgeOf(picoExample());
    expect(err(call("adc.read", { pin: 15, numbering: "gp" }))).toMatchObject({ type: "ValueError", message: "Pin doesn't have ADC capabilities" });
    expect(ok(call("adc.read", { pin: 26, numbering: "gp" })).volts).toBe(0);
  });

  it("gpio.pulse times the HC-SR04's echo after a Trig pulse (through the shifter), 0 without one or past the timeout", () => {
    const { call } = bridgeOf(picoExample());
    expect(ok(call("gpio.pulse", { pin: 17, numbering: "gp", level: 1, timeoutUs: 30000 })).us).toBe(0);
    ok(call("gpio.write", { pin: 16, numbering: "gp", level: 1 }));
    ok(call("gpio.write", { pin: 16, numbering: "gp", level: 0 }));
    const us = ok(call("gpio.pulse", { pin: 17, numbering: "gp", level: 1, timeoutUs: 30000 })).us as number;
    expect(Math.abs(us - 42 * 58)).toBeLessThanOrEqual(58); // the model's 42 cm, ±1 cm
    expect(ok(call("gpio.pulse", { pin: 17, numbering: "gp", level: 1, timeoutUs: 30000 })).us).toBe(0); // one echo per ping
    ok(call("gpio.write", { pin: 16, numbering: "gp", level: 1 }));
    ok(call("gpio.write", { pin: 16, numbering: "gp", level: 0 }));
    expect(ok(call("gpio.pulse", { pin: 17, numbering: "gp", level: 1, timeoutUs: 1000 })).us).toBe(0);
    expect(ok(call("gpio.pulse", { pin: 17, numbering: "gp", level: 0, timeoutUs: 1000 })).us).toBe(0);
  });

  it("uart.*: bytes reach the HC-05 on TX at its baud, its phone line comes back on RX; another baud carries nothing", () => {
    const b = picoExample();
    const { call } = bridgeOf(b);
    const hc = b.sim.devices.find((d) => d.part.type === "hc05-bluetooth")!.device!;
    hc.setScene("paired", true);
    const uart = ok(call("uart.open", { port: 0, baud: 9600, tx: 0, rx: 1, numbering: "gp" })).uart as number;
    expect(uart).toBeGreaterThan(0);
    ok(call("uart.write", { uart, bytes: [..."hello\r\n"].map((c) => c.charCodeAt(0)) }));
    expect(visualOf(b, "hc05-bluetooth")).toMatchObject({ toPhone: "hello" });
    expect(ok(call("uart.read", { uart, max: 64 })).bytes).toEqual([]);
    hc.setScene("message", "hi");
    expect(text(ok(call("uart.read", { uart, max: 64 })).bytes)).toBe("hi\r\n");
    const fast = ok(call("uart.open", { port: 0, baud: 115200, tx: 0, rx: 1, numbering: "gp" })).uart as number;
    hc.setScene("message", "again");
    expect(ok(call("uart.read", { uart: fast, max: 64 })).bytes).toEqual([]);
    expect(text(ok(call("uart.read", { uart, max: 64 })).bytes)).toBe("again\r\n");
    ok(call("uart.close", { uart }));
    expect(err(call("uart.read", { uart, max: 1 })).errno).toBe(9);
    // Pins with nothing on them: writes vanish, reads are empty.
    const bare = ok(call("uart.open", { port: 1, baud: 9600, tx: 8, rx: 9 })).uart as number;
    ok(call("uart.write", { uart: bare, bytes: [1, 2, 3] }));
    expect(ok(call("uart.read", { uart: bare, max: 8 })).bytes).toEqual([]);
    expect(err(call("uart.open", { port: 0, baud: 0, tx: 0, rx: 1 })).type).toBe("ValueError");
  });
});

describe("bridge ops for cameras and power", () => {
  it("camera.list names the cabled camera by its sensor; camera.frame follows the knobs", () => {
    const b = x5Example();
    const { call } = bridgeOf(b);
    const cams = ok(call("camera.list")).cameras as Record<string, unknown>[];
    const cam = b.design.parts.find((p) => p.type === "rdk-x5-camera-rs800w")!;
    expect(cams).toHaveLength(1);
    expect(cams[0]).toMatchObject({ camera: 0, partId: cam.id, model: "imx219", depth: false });
    expect(cams[0].width).toBeGreaterThan(0);
    b.sim.devices.find((d) => d.part.id === cam.id)!.device!.setScene("light", 30);
    b.sim.tick(1000);
    const f = ok(call("camera.frame", { camera: 0 }));
    expect(f).toMatchObject({ light: 30, distanceCm: null, width: cams[0].width, height: cams[0].height });
    expect(f.counter).toBeGreaterThan(0);
    expect(err(call("camera.frame", { camera: 1 })).errno).toBe(19);
  });

  it("power.list gives each rail's volts, load and charge, and marks the one on the board's supply pins", () => {
    const b = built(piBattery(), "raspberry-pi-5");
    const { call } = bridgeOf(b);
    const rails = ok(call("power.list")).rails as { partId: string; volts: number; charge: number | null; board: boolean }[];
    const byType = (t: string) => rails.find((r) => r.partId === b.design.parts.find((p) => p.type === t)!.id)!;
    expect(byType("lipo-2s")).toMatchObject({ volts: 8.4, charge: 100, board: false });
    expect(byType("lm2596")).toMatchObject({ volts: 5, charge: null, board: true });
  });
});

describe("the bridge's listeners", () => {
  const ask = (connect: () => ReturnType<typeof createConnection>, lines: string[], want: number) =>
    new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const sock = connect();
      const got: Record<string, unknown>[] = [];
      let buf = "";
      sock.setEncoding("utf8");
      sock.on("data", (d: string) => {
        buf += d;
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          got.push(JSON.parse(buf.slice(0, nl)) as Record<string, unknown>);
          buf = buf.slice(nl + 1);
        }
        if (got.length >= want) {
          sock.destroy();
          resolve(got);
        }
      });
      sock.on("error", reject);
      sock.on("connect", () => sock.write(lines.map((l) => `${l}\n`).join("")));
    });

  it("the Unix socket and 127.0.0.1 TCP answer the same hello", async () => {
    const b = picoExample();
    const br = createBridge(b.sim, b.lab);
    const dir = mkdtempSync(join(tmpdir(), "vz"));
    const unix = await serveBridge(join(dir, "b.sock"), br);
    const tcp = await serveBridgeTcp(br);
    try {
      expect(tcp.address).toMatch(/^127\.0\.0\.1:\d+$/);
      const [host, port] = tcp.address.split(":");
      const viaUnix = await ask(() => createConnection(join(dir, "b.sock")), [JSON.stringify({ id: 1, op: "hello" })], 1);
      const viaTcp = await ask(() => createConnection(Number(port), host), [JSON.stringify({ id: 1, op: "hello" })], 1);
      expect(viaTcp).toEqual(viaUnix);
      expect(viaTcp[0]).toMatchObject({ id: 1, ok: true, board: "pi-pico-2" });
    } finally {
      await unix.close();
      await tcp.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a family's op may answer later and stream events; replies keep their order", async () => {
    const b = picoExample();
    let pushTo: BridgeClient | null = null;
    const br = createBridge(b.sim, b.lab, {
      "x.slow": () => new Promise((r) => setTimeout(() => r({ slow: true }), 30)),
      "x.attach": (_req, client) => {
        pushTo = client;
        setTimeout(() => client!.push({ event: "serial", bytes: [72, 105] }), 5);
        return { attached: true };
      },
    });
    const tcp = await serveBridgeTcp(br);
    try {
      const [host, port] = tcp.address.split(":");
      const got = await ask(
        () => createConnection(Number(port), host),
        [JSON.stringify({ id: 1, op: "x.slow" }), JSON.stringify({ id: 2, op: "hello" }), JSON.stringify({ id: 3, op: "x.attach" })],
        4,
      );
      expect(got.map((m) => m.id ?? m.event)).toEqual([1, 2, 3, "serial"]);
      expect(got[3]).toEqual({ event: "serial", bytes: [72, 105] });
      expect(pushTo).not.toBeNull();
      // A family op through handle() alone is not there.
      expect(br.handle({ id: 9, op: "x.slow" }).ok).toBe(false);
    } finally {
      await tcp.close();
    }
  });
});
