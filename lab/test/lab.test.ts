// @vitest-environment node
// The lab end to end: the built image (`npm run lab:test` builds it as
// vizio-lab:test, or VIZIO_LAB_IMAGE names another) runs on a free port, and
// a WebSocket client does what the Console panel does. Skipped unless
// VIZIO_LAB_IT is set, so `npm test` never needs Docker.

import { execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { runChecks } from "../../src/checks";
import type { Design } from "../../src/design/types";
import { pi5Lidar } from "../../src/examples/pi5Lidar";
import { rdkX5Vision } from "../../src/examples/rdkX5Vision";
import { LAB_PROTOCOL, type LabOut } from "../../src/sim/lab/protocol";
import { piSonar } from "../src/fixtures";

const IMAGE = process.env.VIZIO_LAB_IMAGE || "vizio-lab:test";
const ORIGIN = "http://127.0.0.1:5173";
const name = `vizio-lab-it-${process.pid}`;
let url = "";

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });

type Client = {
  ws: WebSocket;
  out: LabOut[];
  /** Everything the terminal printed so far. */
  text(): string;
  waitFor<T extends LabOut["type"]>(type: T, ms?: number): Promise<Extract<LabOut, { type: T }>>;
  waitText(re: RegExp, ms?: number): Promise<string>;
};

function connect(origin: string): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { origin });
    const out: LabOut[] = [];
    const listeners: (() => void)[] = [];
    ws.on("message", (d) => {
      out.push(JSON.parse(String(d)) as LabOut);
      for (const l of [...listeners]) l();
    });
    const text = () =>
      out
        .filter((m) => m.type === "term.out")
        .map((m) => (m as { data: string }).data)
        .join("")
        // Colours, bracketed paste and window titles: the text a maker reads.
        .replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, "");
    const until = <R>(check: () => R | undefined, ms: number, what: string) =>
      new Promise<R>((res, rej) => {
        const done = () => {
          const r = check();
          if (r === undefined) return;
          listeners.splice(listeners.indexOf(done), 1);
          clearTimeout(timer);
          res(r);
        };
        const timer = setTimeout(() => {
          listeners.splice(listeners.indexOf(done), 1);
          rej(new Error(`timed out waiting for ${what}; terminal so far:\n${text()}\nmessages: ${out.map((m) => m.type).join(",")}`));
        }, ms);
        listeners.push(done);
        done();
      });
    ws.on("open", () =>
      resolve({
        ws,
        out,
        text,
        waitFor: (type, ms = 20_000) => until(() => out.find((m) => m.type === type) as never, ms, type),
        waitText: (re, ms = 20_000) => until(() => text().match(re)?.[0], ms, String(re)),
      }),
    );
    ws.on("unexpected-response", (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    ws.on("error", reject);
  });
}

async function session(design: Design, boardType: string): Promise<Client> {
  const c = await connect(ORIGIN);
  c.ws.send(JSON.stringify({ type: "hello", protocol: LAB_PROTOCOL, app: "lab-test" }));
  await c.waitFor("hello");
  const board = design.parts.find((p) => p.type === boardType)!;
  c.ws.send(JSON.stringify({ type: "design", design, warnings: runChecks(design), boardId: board.id, lang: "en", cols: 120, rows: 30 }));
  return c;
}

/** Type a line and wait for the shell's prompt to come back after it. */
async function run(c: Client, line: string, expect: RegExp, ms = 30_000): Promise<string> {
  const before = c.text().length;
  c.ws.send(JSON.stringify({ type: "term.in", data: `${line}\r` }));
  const got = await new Promise<string>((resolve, reject) => {
    const start = Date.now();
    const poll = setInterval(() => {
      const after = c.text().slice(before);
      if (expect.test(after)) {
        clearInterval(poll);
        resolve(after);
      } else if (Date.now() - start > ms) {
        clearInterval(poll);
        reject(new Error(`no ${expect} after ${JSON.stringify(line)}; got:\n${JSON.stringify(after)}`));
      }
    }, 50);
  });
  return got;
}

describe.skipIf(!process.env.VIZIO_LAB_IT)("Vizio Lab in its container", () => {
  beforeAll(async () => {
    const port = await freePort();
    url = `ws://127.0.0.1:${port}/`;
    execFileSync("docker", ["run", "-d", "--rm", "--init", "--name", name, "-p", `127.0.0.1:${port}:7340`, "-e", "VIZIO_LAB_VERSION=it", IMAGE], {
      stdio: "pipe",
    });
    // Up when a hello is answered.
    const deadline = Date.now() + 30_000;
    for (;;) {
      try {
        const c = await connect(ORIGIN);
        c.ws.send(JSON.stringify({ type: "hello", protocol: LAB_PROTOCOL, app: "lab-test" }));
        const h = await c.waitFor("hello", 2000);
        expect(h).toMatchObject({ protocol: LAB_PROTOCOL, version: "it" });
        expect(["arm64", "x64"]).toContain(h.arch);
        c.ws.close();
        break;
      } catch (e) {
        if (Date.now() > deadline) throw e;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }, 60_000);

  afterAll(() => {
    try {
      execFileSync("docker", ["rm", "-f", name], { stdio: "pipe" });
    } catch {
      // already gone
    }
  });

  it("refuses a page from another origin", async () => {
    await expect(connect("https://evil.example")).rejects.toThrow("HTTP 403");
  });

  it("Pi 5 LiDAR: logs in as pi@lidar-scanner, and /dev/ttyAMA0 carries LD19 packets", async () => {
    const c = await session(pi5Lidar(), "raspberry-pi-5");
    const ready = await c.waitFor("ready", 30_000);
    expect(ready).toMatchObject({ user: "pi", host: "lidar-scanner", uarts: ["/dev/ttyAMA0"], setupFile: "lidar-scanner-raspberry-pi-5.py" });
    expect(c.text()).toContain('Raspberry Pi 5 for the design "LiDAR scanner"');
    await c.waitText(/pi@lidar-scanner:~ \$ /);
    const out = await run(
      c,
      `python3 -c "import serial; s = serial.Serial('/dev/ttyAMA0', 230400); b = s.read(47); print(b[0], b[1], len(b))"`,
      /\n\r?84 44 47\r\n/,
    );
    expect(out).toContain("84 44 47");
    expect(await run(c, "ls ~", /lidar-scanner-raspberry-pi-5\.py/)).toBeTruthy();
    expect(await run(c, "hostname; whoami", /\n\r?lidar-scanner\r\npi\r\n/)).toBeTruthy();
    // Restart is a reboot: what the shell left running, even nohup'd, is gone.
    await run(c, "nohup sleep 777 >/dev/null 2>&1 & disown; pgrep -c -f 'sleep 777'", /\n\r?1\r\n/);
    c.ws.send(JSON.stringify({ type: "restart" }));
    const deadline = Date.now() + 30_000;
    while (c.out.filter((m) => m.type === "ready").length < 2) {
      if (Date.now() > deadline) throw new Error("no second ready after restart");
      await new Promise((r) => setTimeout(r, 100));
    }
    await run(c, "pgrep -c -f 'sleep 777' || true", /\n\r?0\r\n/);
    c.ws.close();
  }, 90_000);

  it("RDK X5: logs in as sunrise, Hobot.GPIO drives BOARD 8, and the UART is listed", async () => {
    const c = await session(rdkX5Vision(), "rdk-x5");
    const ready = await c.waitFor("ready", 30_000);
    expect(ready).toMatchObject({ user: "sunrise", host: "ubuntu", uarts: ["/dev/ttyS1"] });
    expect(c.text()).toContain('RDK X5 for the design "Vision robot head"');
    await c.waitText(/sunrise@ubuntu:~ \$ /);
    await run(
      c,
      `python3 -c "import Hobot.GPIO as GPIO; GPIO.setmode(GPIO.BOARD); GPIO.setup(8, GPIO.OUT); GPIO.output(8, 1); print(GPIO.input(8))"`,
      /\n\r?1\r\n/,
    );
    const ls = await run(c, "ls /dev/tty* /dev/i2c*", /\/dev\/ttyS1[\s\S]*\$ $/);
    expect(ls).toContain("/dev/ttyS1");
    expect(ls).toMatch(/\/dev\/i2c-0[\s\S]*\/dev\/i2c-5/);
    c.ws.close();
  }, 90_000);

  it("Pi 5 with an HC-SR04 and an MPU-6050: gpiozero ranges through the Echo edges, i2cdetect finds 0x68", async () => {
    const c = await session(piSonar(), "raspberry-pi-5");
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "pi", host: "sonar-test" });
    await c.waitText(/pi@sonar-test:~ \$ /);
    // 42 cm is the model's default scene; gpiozero times the Echo pulse
    // itself in Python threads, so a loaded machine (a two-core runner) can
    // stretch one reading. Up to three tries; one must land near 42 cm.
    const readings: number[] = [];
    for (let i = 0; i < 3; i++) {
      const ranged = await run(
        c,
        `python3 -c "from gpiozero import DistanceSensor; s = DistanceSensor(echo=24, trigger=23); print('cm', round(s.distance * 100))"`,
        /\n\r?cm \d+\r\n/,
      );
      const cm = Number(ranged.match(/cm (\d+)/)![1]);
      readings.push(cm);
      if (cm >= 38 && cm <= 46) break;
    }
    expect(readings.some((cm) => cm >= 38 && cm <= 46), `readings ${readings.join(", ")}`).toBe(true);
    await run(c, "i2cdetect -y 1", /60: -- -- -- -- -- -- -- -- 68/);
    await run(c, `python3 -c "import smbus2; smbus2.SMBus(3)"`, /No such file or directory: '\/dev\/i2c-3'/);
    c.ws.close();
  }, 90_000);
});
