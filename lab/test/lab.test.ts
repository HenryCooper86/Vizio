// @vitest-environment node
// The Linux image end to end: the built image (`npm run lab:test:linux` builds
// it as vizio-lab:test, or VIZIO_LAB_IMAGE names another) runs on a free port,
// and a WebSocket client does what the Console panel does. Skipped unless
// VIZIO_LAB_IT is set, so `npm test` never needs Docker.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runChecks } from "../../src/checks";
import { builder } from "../../src/checks/testing";
import { planWithParts } from "../../src/connect/withParts";
import { pi5Lidar } from "../../src/examples/pi5Lidar";
import { rdkX5Vision } from "../../src/examples/rdkX5Vision";
import { piBattery, piSonar } from "../src/fixtures";
import { starterProgram } from "../../src/program/starterProgram";
import { heredoc, run as runIn, startLab, waitUntil, type Client, type Lab } from "./harness";

const IMAGE = process.env.VIZIO_LAB_IMAGE || "vizio-lab:test";
let lab: Lab;
const connect = (origin: string) => lab.connect(origin);
const session = (d: Parameters<Lab["session"]>[0], t: string) => lab.session(d, t);
/**
 * A session that owns its board's UART name. A closed session keeps its pty for the 5 s linger,
 * and one name has one owner, so a case that follows another on the same board family can find
 * the device "in use by another session": wait for the earlier one to end and open again.
 */
async function sessionWithUart(d: Parameters<Lab["session"]>[0], t: string, device: string) {
  for (let tries = 0; ; tries++) {
    const c = await session(d, t);
    const ready = await c.waitFor("ready", 30_000);
    if (ready.uarts.includes(device)) return { c, ready };
    c.ws.close();
    if (tries >= 15) throw new Error(`${device} never came free; last ready: ${JSON.stringify(ready)}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const run = (c: Client, line: string, expect: RegExp, ms?: number) => runIn(c, line, expect, ms);

describe.skipIf(!process.env.VIZIO_LAB_IT)("Vizio Lab in its container", () => {
  beforeAll(async () => {
    lab = await startLab(IMAGE, "linux");
  }, 60_000);

  afterAll(() => lab?.stop());

  it("refuses a page from another origin", async () => {
    await expect(connect("https://evil.example")).rejects.toThrow("HTTP 403");
  });

  it("Pi 5 LiDAR: logs in as pi@lidar-scanner, and /dev/ttyAMA0 carries LD19 packets", async () => {
    const { c, ready } = await sessionWithUart(pi5Lidar(), "raspberry-pi-5", "/dev/ttyAMA0");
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
    const { c, ready } = await sessionWithUart(rdkX5Vision(), "rdk-x5", "/dev/ttyS1");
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

  it("Pi 4 (R177): logs in as pi, RPi.GPIO says it is a Pi 4 Model B, gpiozero ranges and i2cdetect finds 0x68", async () => {
    const c = await session(piSonar("raspberry-pi-4"), "raspberry-pi-4");
    expect(await c.waitFor("ready", 30_000)).toMatchObject({ user: "pi", host: "sonar-test" });
    await c.waitText(/pi@sonar-test:~ \$ /);
    expect(c.text()).toContain("Raspberry Pi 4");
    await run(c, `python3 -c "import RPi.GPIO as G; print('info', G.RPI_INFO['TYPE'], G.RPI_INFO['PROCESSOR'])"`, /\n\r?info Pi 4 Model B BCM2711\r\n/);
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
    c.ws.close();
  }, 90_000);

  it("Pi 5 on a battery with an HC-05: pyserial talks to it through /dev/ttyAMA0, the battery's files are there", async () => {
    const d = piBattery();
    const { c } = await sessionWithUart(d, "raspberry-pi-5", "/dev/ttyAMA0");
    await c.waitText(/pi@battery-pi:~ \$ /);
    expect(c.text()).toContain("/dev/ttyAMA0 (");
    const hc = d.parts.find((p) => p.type === "hc05-bluetooth")!.id;
    c.ws.send(JSON.stringify({ type: "scene", partId: hc, id: "paired", value: true }));
    // The board writes a line: the phone's side of the HC-05 shows it.
    await run(c, `python3 -c "import serial; s = serial.Serial('/dev/ttyAMA0', 9600); s.write(b'hello phone\\r\\n'); s.flush(); print('sent')"`, /\n\r?sent\r\n/);
    const deadline = Date.now() + 5000;
    const toPhone = () =>
      c.out
        .filter((m) => m.type === "visuals")
        .flatMap((m) => (m as { entries: [string, { kind: string; toPhone?: string }][] }).entries)
        .some(([id, v]) => id === hc && v.toPhone === "hello phone");
    while (!toPhone()) {
      if (Date.now() > deadline) throw new Error("the HC-05 never saw the line");
      await new Promise((r) => setTimeout(r, 50));
    }
    // The phone sends a line: the board reads it from the port.
    await run(
      c,
      `python3 -c "import serial,time; s = serial.Serial('/dev/ttyAMA0', 9600, timeout=5); time.sleep(0.5); print('got', s.readline())" & sleep 0.3; echo waiting`,
      /waiting/,
    );
    c.ws.send(JSON.stringify({ type: "scene", partId: hc, id: "message", value: "from phone" }));
    await c.waitText(/got b'from phone\\r\\n'/, 10_000);
    await run(c, "cat $VIZIO_POWER_SUPPLY/vizio-battery/voltage_now $VIZIO_POWER_SUPPLY/vizio-battery/capacity", /\n\r?8400000\r\n100\r\n/);
    c.ws.close();
  }, 90_000);

  it("Pi 5 with an ST7789 screen and the Arducam (R209): spidev reaches both, the screen draws and the camera answers", async () => {
    const b = builder();
    const board = b.add("raspberry-pi-5");
    const screen = b.add("st7789-tft-240x240");
    const camera = b.add("arducam-mini-2mp-plus");
    let d = b.design;
    for (const id of [screen, camera]) {
      const plan = planWithParts(d, id, { board });
      if (!plan.ok || !plan.complete) throw new Error(`could not wire ${id}`);
      d = plan.design;
    }
    expect(runChecks(d).filter((w) => w.severity === "problem")).toEqual([]);
    const program = starterProgram(d, board, "en")!;
    expect(program.code).toContain("spidev.SpiDev()");
    const c = await session(d, "raspberry-pi-5");
    await c.waitFor("ready", 30_000);
    await c.waitText(/pi@[\w-]+:~ \$ /);
    const type = (data: string) => c.ws.send(JSON.stringify({ type: "term.in", data }));
    type(`stty -echo\r${heredoc("starter.py", program.code)}\recho wrote-$((40+2))\r`);
    await c.waitText(/wrote-42/, 30_000);
    // The port and its chip enables: the other numbers are not a node on this board.
    await run(c, `python3 -c "import spidev; s = spidev.SpiDev(); s.open(0, 1); print('open', s.xfer2([1, 2]))"`, /open \[\d+, \d+\]/);
    await run(c, `python3 -c "import spidev; spidev.SpiDev().open(1, 0)"`, /No such file or directory: '\/dev\/spidev1\.0'/);
    const from = c.text().length;
    type("timeout 120 python3 -u starter.py\r");
    const picture = await c.waitText(/Arducam Mini 2MP Plus \(OV2640\): picture taken, \d+ bytes, a JPEG/, 110_000);
    expect(picture).toMatch(/picture taken, [1-9]\d* bytes/);
    expect(c.text().slice(from)).not.toMatch(/Traceback|no echo|didn't open/);
    type("\x03");
    const moved = () =>
      c.out.flatMap((m) => (m.type === "visuals" ? m.entries.filter(([id]) => id === screen).map(([, v]) => v as { kind: string; version?: number }) : []));
    await waitUntil(c, () => moved().some((v) => (v.version ?? 0) > 0), 10_000, "the screen's picture to move");
    expect(moved().at(-1)).toMatchObject({ kind: "screen" });
    c.ws.close();
  }, 180_000);

  it("RDK X5 with its camera: /dev/video0 exists", async () => {
    const c = await session(rdkX5Vision(), "rdk-x5");
    await c.waitFor("ready", 30_000);
    await c.waitText(/sunrise@ubuntu:~ \$ /);
    expect(c.text()).toContain("Camera: /dev/video0");
    await run(c, "ls /dev/video*", /\/dev\/video0/);
    // The RDK boards' documents give no spidev bus number, so there is no /dev/spidev node (R209).
    await run(c, `python3 -c "import spidev; spidev.SpiDev().open(0, 0)"`, /No such file or directory: '\/dev\/spidev0\.0'/);
    c.ws.close();
  }, 60_000);
});
