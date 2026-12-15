import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { consoleDevices } from "./arduinoSketch";
import { serialMonitor } from "./arduinoShell";
import type { Device, Drive, Level, NotSimulated, SimBoard, SimDevice, UartRecord } from "./types";

function robot(lang: Lang = "en") {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const sonar = b.add("hc-sr04");
  const servo = b.add("sg90");
  const drv = b.add("l298n");
  const step = b.add("a4988");
  const relay = b.add("relay-module-5v-1ch");
  const oled = b.add("ssd1306-oled-i2c");
  const imu = b.add("mpu6050-gy521");
  const line = b.add("tcrt5000");
  const btn = b.add("push-button-6mm");
  const btn2 = b.add("push-button-6mm");
  const lidar = b.add("ld19-lidar");
  b.wire([uno, "d2"], [lidar, "tx"]);
  b.wire([uno, "d3"], [sonar, "trig"]);
  b.wire([uno, "d4"], [sonar, "echo"]);
  b.wire([uno, "d5"], [line, "do"]);
  b.wire([uno, "a2"], [line, "ao"]);
  b.wire([uno, "d6"], [btn, "p1"]);
  b.wire([uno, "gnd1"], [btn, "p3"]);
  b.wire([uno, "d7"], [servo, "signal"]);
  b.wire([uno, "d9"], [drv, "in1"]);
  b.wire([uno, "d10"], [drv, "in2"]);
  b.wire([uno, "d11"], [drv, "ena"]);
  b.wire([uno, "d12"], [drv, "in3"]);
  b.wire([uno, "d13"], [drv, "in4"]);
  b.wire([uno, "d0"], [step, "step"]);
  b.wire([uno, "d1"], [step, "dir"]);
  b.wire([uno, "a3"], [relay, "in"]);
  b.wire([uno, "a4"], [oled, "sda"]);
  b.wire([uno, "a5"], [oled, "scl"]);
  b.wire([uno, "a4"], [imu, "sda"]);
  b.wire([uno, "a5"], [imu, "scl"]);
  b.wire([uno, "a0"], [btn2, "p1"]); // far side unwired: a bare input, pinA0
  return { d: { ...b.design, name: lang === "en" ? "Test robot" : "测试机器人" } as Design, board: uno };
}

type Fake = Omit<SimBoard, "devices"> & {
  devices: SimDevice[];
  writes: [string, Drive][];
  levels: Record<string, Level>;
  analog: Record<string, number>;
  pulse: number;
  imuBytes: number[];
  records: UartRecord[];
  shown: string[];
  clock: { t: number };
};

function fakeBoard(d: Design, boardId: string): Fake {
  const placed = d.parts.find((p) => p.id === boardId)!;
  const f: Fake = {
    writes: [],
    levels: {},
    analog: {},
    pulse: 2436,
    imuBytes: [],
    records: [],
    shown: [],
    clock: { t: 0 },
    board: placed,
    language: "arduino",
    setup: { language: "arduino", pins: [], unnumbered: [] },
    devices: [] as SimDevice[],
    now: () => f.clock.t,
    tick: (dt) => void (f.clock.t += dt),
    write: (pin, drive) => void f.writes.push([pin, drive]),
    read: (pin, pull) => f.levels[pin] ?? (pull === "up" ? 1 : 0),
    readAnalog: (pin) => f.analog[pin] ?? 0,
    pulseIn: () => f.pulse,
    i2cScan: () => [0x3c, 0x68],
    i2cDevice: (addr) => {
      if (addr === 0x68)
        return { i2c: { address: 0x68, write: () => {}, read: () => f.imuBytes } } as unknown as Device;
      if (addr === 0x3c)
        return { i2c: { address: 0x3c, write: () => {}, read: () => [] }, showText: (lines: string[]) => void f.shown.push(...lines) } as unknown as Device;
      return null;
    },
    uartInto: () => ({ uart: { baud: 230400, txPin: "tx", records: () => f.records } }) as unknown as Device,
    serialInto: () => null,
    serialFrom: () => null,
    spiOn: () => [],
    deviceOn: () => null,
    visuals: () => new Map(),
  };
  return f;
}

function setup(lang: Lang = "en") {
  const { d, board } = robot(lang);
  const fake = fakeBoard(d, board);
  const shell = serialMonitor(fake, d, lang)!;
  fake.writes.length = 0; // the sketch's own setup() writes (the relay held off) are not the test's
  const pin = (name: string) => {
    const dev = consoleDevices(d, board)!.find((x) => x.name === name)! as never as Record<string, { boardPin: string }>;
    return dev;
  };
  return { d, fake, shell, pin, board };
}

const be = (v: number) => [(v >> 8) & 0xff, v & 0xff];

describe("serialMonitor", () => {
  it("is null for a board that isn't Arduino-language", () => {
    const { d, board } = robot();
    const fake = { ...fakeBoard(d, board), language: "micropython" } as unknown as SimBoard;
    expect(serialMonitor(fake, d, "en")).toBeNull();
  });

  it("has a banner, a prompt and the sketch", () => {
    const { shell } = setup();
    expect(shell.banner.join("\n")).toContain("Test robot");
    expect(shell.prompt).toBe("> ");
    expect(shell.code).toContain("void loop()");
    expect(shell.codeFilename).toMatch(/\.ino$/);
  });

  it("help lists the commands and the names present", () => {
    const { shell } = setup();
    const out = shell.run("help").join("\n");
    expect(out).toContain("watch <name>");
    expect(out).toMatch(/Devices: distance, servo1, motor_a, motor_b, stepper, relay, oled, imu, line, button1, lidar, pinA0/);
    for (const n of ["distance", "servo1", "motor_a", "motor_b", "stepper", "relay", "oled", "imu", "line", "button1", "lidar", "pinA0"])
      expect(out).toContain(n);
  });

  it("reads the distance from pulseIn, and says out of range for none", () => {
    const { shell, fake } = setup();
    expect(shell.run("read distance")).toEqual(["distance: 42 cm"]);
    fake.pulse = 0;
    expect(shell.run("read distance")).toEqual(["distance: out of range"]);
  });

  it("read prints one line per readable device", () => {
    const { shell, fake } = setup();
    fake.imuBytes = [...be(0), ...be(0), ...be(16384), ...be(0), ...be(0), ...be(0), ...be(0)];
    fake.records = Array.from({ length: 12 }, (_, i) => ({ angle: i, distanceMm: 1500 + i * 10, intensity: 100 }));
    const out = shell.run("read");
    expect(out.map((l) => l.split(":")[0])).toEqual(["distance", "imu", "line", "button1", "lidar", "pinA0", "\u2139 note"]);
  });

  it("button1: pull-up wiring reads 0 as pressed", () => {
    const { shell, fake, pin } = setup();
    const btn = pin("button1").pin.boardPin;
    expect(shell.run("button1")).toEqual(["button1: released"]);
    fake.levels[btn] = 0;
    expect(shell.run("read button1")).toEqual(["button1: pressed"]);
  });

  it("servo1 90 writes a 50 Hz pulse of 1500 us", () => {
    const { shell, fake, pin } = setup();
    expect(shell.run("servo1 90")).toEqual(["servo1: 90 deg"]);
    expect(fake.writes).toEqual([[pin("servo1").pin.boardPin, { kind: "pwm", freqHz: 50, duty: 1500 / 20000 }]]);
    expect(shell.run("servo1 181")[0]).toContain("0 to 180");
    expect(shell.run("servo1")[0]).toContain("0 to 180");
  });

  it("motor_a drives IN1/IN2 and ENA", () => {
    const { shell, fake, pin } = setup();
    const m = pin("motor_a");
    expect(shell.run("motor_a 200")).toEqual(["motor_a: forward 78%"]);
    expect(fake.writes).toEqual([
      [m.in1.boardPin, { kind: "level", level: 1 }],
      [m.in2.boardPin, { kind: "level", level: 0 }],
      [m.speed.boardPin, { kind: "pwm", freqHz: 490, duty: 200 / 255 }],
    ]);
    fake.writes.length = 0;
    expect(shell.run("motor_a -200")).toEqual(["motor_a: reverse 78%"]);
    expect(fake.writes[0]).toEqual([m.in1.boardPin, { kind: "level", level: 0 }]);
    expect(fake.writes[1]).toEqual([m.in2.boardPin, { kind: "level", level: 1 }]);
    fake.writes.length = 0;
    expect(shell.run("motor_a 0")).toEqual(["motor_a: stopped"]);
    expect(fake.writes[2]).toEqual([m.speed.boardPin, { kind: "pwm", freqHz: 490, duty: 0 }]);
  });

  it("motor_b has no speed pin: direction only", () => {
    const { shell, fake } = setup();
    expect(shell.run("motor_b 50")).toEqual(["motor_b: forward"]);
    expect(fake.writes).toHaveLength(2);
  });

  it("relay on and off", () => {
    const { shell, fake, pin } = setup();
    const p = pin("relay").pin.boardPin;
    expect(shell.run("relay on")).toEqual(["relay: on"]);
    expect(fake.writes.at(-1)).toEqual([p, { kind: "level", level: 0 }]);
    expect(shell.run("relay off")).toEqual(["relay: off"]);
    expect(fake.writes.at(-1)).toEqual([p, { kind: "level", level: 1 }]);
    expect(shell.run("relay maybe")[0]).toContain("on or off");
  });

  it("oled shows the text", () => {
    const { shell, fake } = setup();
    expect(shell.run("oled hello world")).toEqual(["oled: shown"]);
    expect(fake.shown).toEqual(["hello world"]);
    expect(shell.run("oled abcdefghijklmnopqrstuvwxyz")).toEqual(["oled: shown"]);
    expect(fake.shown.slice(1)).toEqual(["abcdefghijklmnop", "qrstuvwxyz"]);
  });

  it("a pin read with a simulated device on it has no note", () => {
    const { shell, fake, pin, board, d } = setup();
    const boardPin = pin("pinA0").pin.boardPin;
    fake.devices = [{ part: d.parts.find((p) => p.id !== board)!, pins: [{ boardPin: { boardPin } as never, devicePin: "p1" }], device: {} as Device, why: null } as unknown as SimDevice];
    expect(shell.run("read pinA0")).toEqual(["pinA0: 0"]);
  });

  it("watch echoes the parsed interval, not the typed text", () => {
    const { shell } = setup();
    expect(shell.run("watch distance 0500")).toEqual(["watching distance every 500 ms"]);
    expect(shell.run("watch distance +250")).toEqual(["watching distance every 250 ms"]);
  });

  it("oled always says shown, with a note when it is not simulated, and keeps 4 rows of 16", () => {
    const { shell, fake, d } = setup();
    expect(shell.run("oled a".padEnd(200, "b"))).toEqual(["oled: shown"]);
    expect(fake.shown).toHaveLength(4);
    const oledPart = d.parts.find((p) => p.type === "ssd1306-oled-i2c")!;
    fake.devices = [{ part: oledPart, pins: [], device: null, why: { status: "no-model" } } as unknown as SimDevice];
    fake.i2cDevice = () => null; // nothing at 0x3C
    expect(shell.run("oled hi")).toEqual(["oled: shown", "\u2139 note: oled isn't simulated: no simulation for this part yet"]);
    expect(shell.run("oled").join()).not.toContain("no answer");
  });

  it("a device the console does not simulate gets a note after its readings and commands", () => {
    const { shell, fake, d } = setup();
    const partOf = (type: string) => d.parts.find((p) => p.type === type)!;
    const sim = (type: string, why: NotSimulated) => ({ part: partOf(type), pins: [], device: null, why }) as unknown as SimDevice;
    fake.devices = [
      sim("tcrt5000", { status: "not-ready", what: "line has a problem" }),
      sim("hc-sr04", { status: "unpowered" }),
      sim("sg90", { status: "usb-only" }),
      sim("push-button-6mm", { status: "no-model" }),
    ];
    const note = (n: string, why: string) => `\u2139 note: ${n} isn't simulated: ${why}`;
    expect(shell.run("line")).toEqual(["line: light 0.00 V", note("line", "line has a problem")]);
    expect(shell.run("read distance")).toEqual(["distance: 42 cm", note("distance", "it has no power")]);
    expect(shell.run("servo1 90")).toEqual(["servo1: 90 deg", note("servo1", "its jumper is on B, so only a computer's USB reaches it")]);
    expect(shell.run("servo1 999")).toHaveLength(1); // refused: no note
    expect(shell.run("button1")).toEqual(["button1: released", note("button1", "no simulation for this part yet")]);
    expect(shell.run("read").filter((l) => l.startsWith("\u2139"))).toHaveLength(4); // three devices and the bare pinA0
    shell.run("watch line 100");
    expect(shell.tick(100)).toHaveLength(2);
  });

  it("Chinese notes and relay states use the glossary terms", () => {
    const { shell, fake, d } = setup("zh");
    fake.devices = [{ part: d.parts.find((p) => p.type === "hc-sr04")!, pins: [], device: null, why: { status: "unpowered" } } as unknown as SimDevice];
    expect(shell.run("distance")).toEqual(["distance: 42 厘米", "\u2139 注意：distance 没有被模拟：它没有供电"]);
    expect(shell.run("relay on")).toEqual(["relay: 吸合"]);
    expect(shell.run("relay off")).toEqual(["relay: 未吸合"]);
  });

  it("imu reads big-endian registers", () => {
    const { shell, fake } = setup();
    fake.imuBytes = [...be(8192), ...be(-8192), ...be(16384), ...be(0), ...be(131), ...be(-262), ...be(0)];
    expect(shell.run("read imu")).toEqual(["imu: ax 0.50 g ay -0.50 g az 1.00 g gx 1.0 dps gy -2.0 dps gz 0.0 dps t 36.5 C"]);
    fake.imuBytes = [];
    expect(shell.run("imu")).toEqual(["imu: no answer"]);
  });

  it("line prints DO level and AO volts", () => {
    const { shell, fake, pin } = setup();
    const l = pin("line");
    fake.levels[l.digital.boardPin] = 1;
    fake.analog[l.analog.boardPin] = 0.726;
    expect(shell.run("line")).toEqual(["line: dark 0.73 V"]);
    fake.levels[l.digital.boardPin] = 0;
    fake.analog[l.analog.boardPin] = 0.21;
    expect(shell.run("line")).toEqual(["line: light 0.21 V"]);
  });

  it("lidar summarises 12 records", () => {
    const { shell, fake } = setup();
    expect(shell.run("lidar")).toEqual(["lidar: no data"]);
    fake.records = Array.from({ length: 12 }, (_, i) => ({ angle: i, distanceMm: 1500 + i * 10, intensity: 100 }));
    expect(shell.run("lidar")).toEqual(["lidar: 12 points, 0-11 deg, 1500-1610 mm"]);
  });

  it("stepper 200 pulses STEP 200 times and sets DIR by sign", () => {
    const { shell, fake, pin } = setup();
    const s = pin("stepper");
    expect(shell.run("stepper 200")).toEqual(["stepper: 200 steps"]);
    expect(fake.writes[0]).toEqual([s.dir.boardPin, { kind: "level", level: 1 }]);
    const stepWrites = fake.writes.filter(([p]) => p === s.step.boardPin);
    expect(stepWrites).toHaveLength(400);
    expect(stepWrites.slice(0, 4).map(([, dr]) => (dr as { level: number }).level)).toEqual([1, 0, 1, 0]);
    fake.writes.length = 0;
    shell.run("stepper -5");
    expect(fake.writes[0]).toEqual([s.dir.boardPin, { kind: "level", level: 0 }]);
    expect(shell.run("stepper 99999")[0]).toContain("too many");
  });

  it("watch prints at the interval until stop", () => {
    const { shell } = setup();
    expect(shell.run("watch distance 500")).toEqual(["watching distance every 500 ms"]);
    expect(shell.tick(400)).toEqual([]);
    expect(shell.tick(100)).toEqual(["distance: 42 cm"]);
    expect(shell.tick(1000)).toHaveLength(2);
    expect(shell.run("stop")).toEqual(["stopped watching"]);
    expect(shell.tick(1000)).toEqual([]);
    expect(shell.run("stop")).toEqual(["not watching anything"]);
    shell.run("watch distance");
    expect(shell.tick(500)).toHaveLength(1); // the default is 500 ms
    shell.run("watch line 100"); // replaces the first watch
    expect(shell.tick(100)[0]).toContain("line:");
  });

  it("reads an unlabelled input as pin<N>", () => {
    const { shell } = setup();
    expect(shell.run("read pinA0")).toEqual(["pinA0: 0", "\u2139 note: nothing drives pinA0; the board reads its pull"]);
  });

  it("unknown command and unknown name", () => {
    const { shell } = setup();
    expect(shell.run("dance now")).toEqual(["unknown command: dance now. Type help."]);
    expect(shell.run("read nosuch")).toEqual(["no device named nosuch."]);
    expect(shell.run("watch nosuch")).toEqual(["no device named nosuch."]);
    expect(shell.run("servo1 90 90")[0]).toContain("0 to 180");
    expect(shell.run("distance 5")[0]).toContain("cannot be set");
    expect(shell.run("read servo1")[0]).toContain("nothing to read");
    expect(shell.run("   ")).toEqual([]);
  });

  it("Chinese output has no stray English", () => {
    const { shell, fake, d, pin } = setup("zh");
    const names = consoleDevices(d, d.parts.find((p) => p.type === "arduino-uno-r3")!.id)!.map((x) => x.name);
    const extra = [...PART_TEXT_NAMES, ...names, "help", "read", "watch", "stop", "on", "off", "Vizio", "dance", "nosuch", "name", "value", "Arduino Uno R3", "oled", "hello", "world"];
    fake.imuBytes = [...be(0), ...be(0), ...be(16384), ...be(0), ...be(0), ...be(0), ...be(0)];
    fake.records = Array.from({ length: 12 }, (_, i) => ({ angle: i, distanceMm: 1500 + i, intensity: 1 }));
    fake.levels[pin("button1").pin.boardPin] = 0;
    const lines = [
      ...shell.banner,
      ...["help", "read", "servo1 90", "motor_a 100", "motor_a -100", "motor_b 1", "motor_a 0", "relay on", "relay off", "oled hello world",
        "stepper 3", "stepper 99999", "watch distance 100", "stop", "stop", "watch", "dance", "read nosuch", "read servo1", "distance 1", "servo1 x", "relay x"].flatMap((c) => shell.run(c)),
    ];
    fake.pulse = 0;
    lines.push(...shell.run("distance"));
    expect(lines.length).toBeGreaterThan(30);
    for (const l of lines) expect(strayEnglish(l, extra), l).toEqual([]);
    expect(shell.run("distance")[0]).toContain("超出范围");
  });
});
