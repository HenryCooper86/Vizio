import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { pinSetup } from "../export/pinSetup";
import { pinSetupModel } from "../export/pinSetupModel";
import { PY_REPL } from "../i18n/pyRepl";
import type { Lang } from "../i18n/lang";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { getPart } from "../parts/catalog";
import { pythonRepl } from "./pyRepl";
import { roundTo } from "./py/common";
import { GPIOZERO_UNDERSTOOD } from "./py/gpiozero";
import { HOBOT_UNDERSTOOD } from "./py/hobot";
import { MICROPYTHON_UNDERSTOOD } from "./py/micropython";
import type { Device, Drive, Level, SimBoard, SimDevice, UartRecord } from "./types";

// ---- a small fake SimBoard over the real pin setup model

type Fake = SimBoard & {
  writes: [string, Drive][];
  reads: [string, "up" | "down" | null][];
  levels: Record<string, Level>;
  i2c: Record<number, { data: number[]; written: number[][] }>;
  echoUs: number;
  clock: number;
  shown: string[][];
};

function fakeBoard(d: Design, boardId: string): Fake {
  const setup = pinSetupModel(d, boardId)!;
  const placed = d.parts.find((p) => p.id === boardId)!;
  const f: Fake = {
    board: placed,
    language: setup.language,
    setup,
    devices: [],
    writes: [],
    reads: [],
    levels: {},
    i2c: { 0x3c: { data: [], written: [] }, 0x68: { data: [0, 0, 0, 0, 0x40, 0x00], written: [] } }, // az = 0x4000 = 1 g
    echoUs: 2436,
    clock: 0,
    shown: [],
    now: () => f.clock,
    tick: (ms) => void (f.clock += ms),
    write: (pin, drive) => void f.writes.push([pin, drive]),
    read: (pin, pull) => {
      f.reads.push([pin, pull]);
      return pin in f.levels ? f.levels[pin] : pull === "up" ? 1 : 0;
    },
    readAnalog: () => 0,
    pulseIn: () => f.echoUs,
    i2cScan: () => [0x68, 0x3c],
    i2cDevice: (a) => {
      const dev = f.i2c[a];
      if (!dev) return null;
      return {
        type: "i2c",
        partId: "x",
        scene: [],
        setScene() {},
        write() {},
        read: () => null,
        tick() {},
        visual: () => ({ kind: "none" }),
        i2c: {
          address: a,
          write: (bytes) => void dev.written.push(bytes),
          read: (n) => dev.data.slice(0, n),
        },
      } as Device;
    },
    serialInto: () => null,
    serialFrom: () => null,
    spiOn: () => [],
    uartInto: () =>
      ({
        uart: {
          baud: 230400,
          txPin: "tx",
          records: (n: number): UartRecord[] =>
            Array.from({ length: n }, (_, i) => ({ angle: i * 30 + 0.04, distanceMm: 1500 + i, intensity: 200 })),
        },
      }) as unknown as Device,
    deviceOn: () => null,
    visuals: () => new Map(),
  };
  // every other part is a device on the board pins its partners name
  for (const part of d.parts) {
    if (part.id === boardId) continue;
    const pins = setup.pins.flatMap((sp) =>
      sp.partners.filter((x) => x.part === part.id).map((x) => ({ boardPin: sp, devicePin: x.pin })),
    );
    if (!pins.length) continue;
    const dev: SimDevice = {
      part,
      def: getPart(part.type)!,
      pins,
      device: part.type === "ssd1306-oled-i2c" ? ({ showText: (l: string[]) => f.shown.push(l) } as unknown as Device) : null,
      why: null,
    };
    f.devices.push(dev);
  }
  return f;
}

const NAME = { en: "Test robot", zh: "测试机器人" } as const;
function pico(lang: Lang = "en") {
  const b = builder();
  const board = b.add("pi-pico-2");
  const btn = b.add("push-button-6mm");
  const oled = b.add("ssd1306-oled-i2c");
  const imu = b.add("mpu6050-gy521");
  const sonar = b.add("hc-sr04");
  const lidar = b.add("ld19-lidar");
  b.wire([board, "pin20"], [btn, "p1"]);
  b.wire([board, "pin3"], [btn, "p3"]);
  b.wire([board, "pin6"], [oled, "sda"]);
  b.wire([board, "pin7"], [oled, "scl"]);
  b.wire([board, "pin6"], [imu, "sda"]);
  b.wire([board, "pin7"], [imu, "scl"]);
  b.wire([board, "pin24"], [sonar, "trig"]);
  b.wire([board, "pin25"], [sonar, "echo"]);
  b.wire([board, "pin2"], [lidar, "tx"]);
  return { d: { ...b.design, name: NAME[lang] }, board };
}
function pi5(lang: Lang = "en") {
  const b = builder();
  const board = b.add("raspberry-pi-5");
  const s = b.add("hc-sr04");
  const imu = b.add("mpu6050-gy521");
  const btn = b.add("push-button-6mm");
  b.wire([board, "pin11"], [s, "trig"]);
  b.wire([board, "pin13"], [s, "echo"]);
  b.wire([board, "pin3"], [imu, "sda"]);
  b.wire([board, "pin5"], [imu, "scl"]);
  b.wire([board, "pin36"], [btn, "p1"]); // GPIO16
  b.wire([board, "pin6"], [btn, "p3"]);
  const servo = b.add("sg90");
  b.wire([board, "pin12"], [servo, "signal"]); // GPIO18
  return { d: { ...b.design, name: NAME[lang] }, board };
}

function picoShell(lang: Lang = "en") {
  const { d, board } = pico(lang);
  const f = fakeBoard(d, board);
  const shell = pythonRepl(f, d, lang)!;
  f.writes.length = 0; // the setup code's own pin writes are not what these tests look at
  f.reads.length = 0;
  return { f, shell };
}
function piShell(lang: Lang = "en") {
  const { d, board } = pi5(lang);
  const f = fakeBoard(d, board);
  const shell = pythonRepl(f, d, lang)!;
  f.writes.length = 0;
  f.reads.length = 0;
  return { f, shell };
}

describe("MicroPython REPL (Pico 2)", () => {
  it("banner says what it is, that it is simulated, and what ran", () => {
    const { shell } = picoShell();
    expect(shell.banner[0]).toMatch(/^MicroPython v1\.24\.0 on 2024-10-25; Raspberry Pi Pico2 with RP2350$/);
    expect(shell.banner.join("\n")).toMatch(/Simulated by Vizio/);
    expect(shell.banner.at(-1)).toBe(`ran ${shell.codeFilename}`);
    expect(shell.banner.join("\n")).not.toMatch(/stopped at/);
    expect(shell.prompt).toBe(">>> ");
    expect(shell.tick(100)).toEqual([]);
  });

  it("pre-runs the setup code so its names exist", () => {
    const { shell } = picoShell();
    expect(shell.run("PUSH_BUTTON_6MM_1")).toEqual(["15"]);
    expect(shell.run("push_button_6mm_1")).toEqual(["Pin(GPIO15, mode=IN, pull=PULL_UP)"]);
    expect(shell.run("i2c")).toEqual(["<I2C object>"]);
    expect(shell.run("Pin.PULL_UP")).toEqual(["1"]);
  });

  it("accepts every construct in the golden pico file", () => {
    const { d, board } = pico();
    const f = fakeBoard(d, board);
    const golden = pinSetup(d, board, "en")!.code;
    expect(golden).toMatch(/^from machine import .*Pin/m);
    const shell = pythonRepl(f, d, "en")!;
    expect(shell.banner.join("\n")).not.toMatch(/stopped at/);
  });

  it("reads a button through board.read with the pull from the setup", () => {
    const { f, shell } = picoShell();
    expect(shell.run("push_button_6mm_1.value()")).toEqual(["1"]);
    expect(f.reads.at(-1)).toEqual(["pin20", "up"]);
    f.levels.pin20 = 0;
    expect(shell.run("push_button_6mm_1.value()")).toEqual(["0"]);
    expect(shell.run("Pin(15).value()")).toEqual(["0"]); // same number, same pull
  });

  it("writes outputs", () => {
    const { f, shell } = picoShell();
    shell.run("led = Pin(15, Pin.OUT)");
    shell.run("led.on()");
    shell.run("led.toggle()");
    expect(f.writes.filter(([p]) => p === "pin20").map(([, d]) => d)).toEqual([
      { kind: "level", level: 0 },
      { kind: "level", level: 1 },
      { kind: "level", level: 0 },
    ]);
    expect(shell.run("led.value()")).toEqual(["0"]);
  });

  it("PWM writes a pwm drive", () => {
    const { f, shell } = picoShell();
    expect(shell.run("PWM(Pin(15))")).toEqual(["NameError: name 'PWM' is not defined"]);
    shell.run("from machine import PWM");
    shell.run("pwm = PWM(Pin(15))");
    shell.run("pwm.freq(50)");
    shell.run("pwm.duty_u16(4915)");
    const last = f.writes.at(-1)!;
    expect(last[0]).toBe("pin20");
    expect(last[1]).toMatchObject({ kind: "pwm", freqHz: 50 });
    expect((last[1] as { duty: number }).duty).toBeCloseTo(4915 / 65535, 6);
    shell.run("pwm.duty_ns(1500000)");
    expect((f.writes.at(-1)![1] as { duty: number }).duty).toBeCloseTo(0.075, 6);
    expect(shell.run("pwm.freq()")).toEqual(["50"]);
  });

  it("scans and reads I2C", () => {
    const { f, shell } = picoShell();
    expect(shell.run("i2c.scan()")).toEqual(["[60, 104]"]);
    expect(shell.run("i2c.readfrom_mem(0x68, 0x3B, 6)")).toEqual(["b'\\x00\\x00\\x00\\x00@\\x00'"]);
    shell.run("i2c.writeto(0x3c, bytes([0, 1]))");
    shell.run("i2c.writeto_mem(0x3c, 0x40, b'\\xff')");
    expect(f.i2c[0x3c].written).toEqual([[0, 1], [0x40, 0xff]]);
    expect(shell.run("i2c.scan")[0]).toMatch(/^<function/);
    expect(shell.run("i2c.readfrom_mem(0x20, 0, 1)")).toEqual(["OSError: [Errno 19] ENODEV"]);
  });

  it("distance_cm triggers and reads the echo", () => {
    const { f, shell } = picoShell();
    expect(shell.run("distance_cm()")).toEqual(["42.0"]);
    const trig = f.writes.filter(([p]) => p === "pin24").map(([, d]) => d);
    expect(trig).toEqual([
      { kind: "level", level: 0 },
      { kind: "level", level: 1 },
      { kind: "level", level: 0 },
    ]);
    f.echoUs = 0;
    expect(shell.run("distance_cm()")).toEqual([]); // None prints nothing
    expect(shell.run("print(distance_cm())")).toEqual(["None"]);
    f.echoUs = 1000;
    expect(shell.run("machine.time_pulse_us")).toEqual(["NameError: name 'machine' is not defined"]);
    shell.run("import machine");
    expect(shell.run("machine.time_pulse_us(Pin(19), 1, timeout_us=30000)")).toEqual(["1000"]);
    f.echoUs = 0;
    expect(shell.run("machine.time_pulse_us(Pin(19), 1)")).toEqual(["-2"]);
  });

  it("other helpers: imu, lidar, oled", () => {
    const { f, shell } = picoShell();
    expect(shell.run("imu_accel()")).toEqual(["[0.0, 0.0, 1.0]"]);
    expect(f.i2c[0x68].written[0]).toEqual([0x6b, 0]);
    expect(shell.run("imu_gyro()")[0]).toMatch(/^\[/);
    const pts = shell.run("lidar_points(2)");
    expect(pts).toEqual(["[[0.0, 1500], [30.0, 1501]]"]);
    shell.run("oled_text('hello', 'world')");
    expect(f.shown).toEqual([["hello", "world", "", ""]]);
  });

  it("time advances the board clock", () => {
    const { f, shell } = picoShell();
    shell.run("import time");
    shell.run("time.sleep(1)");
    shell.run("time.sleep_ms(250)");
    shell.run("time.sleep_us(500)");
    expect(f.clock).toBeCloseTo(1250.5, 6);
    expect(shell.run("time.ticks_ms()")).toEqual(["1250"]);
  });

  it("a number with nothing wired reads 0 and writes nothing", () => {
    const { f, shell } = picoShell();
    const before = f.writes.length;
    shell.run("p = Pin(22, Pin.OUT)");
    shell.run("p.on()");
    expect(f.writes.length).toBe(before);
    expect(shell.run("Pin(21).value()")).toEqual(["0"]);
  });

  it("Python errors are one line", () => {
    const { shell } = picoShell();
    expect(shell.run("nope")).toEqual(["NameError: name 'nope' is not defined"]);
    expect(shell.run("push_button_6mm_1.foo")).toEqual(["AttributeError: 'Pin' object has no attribute 'foo'"]);
    expect(shell.run("Pin()")).toEqual(["TypeError: Pin() missing required argument 'id'"]);
    expect(shell.run("1 +")).toEqual(["SyntaxError: invalid syntax"]);
  });

  it("help() lists what it understands and the names defined", () => {
    const { shell } = picoShell();
    const text = shell.run("help()").join("\n");
    expect(text).toContain("It understands: ");
    expect(text).toContain("duty_u16");
    expect(text).toContain("PUSH_BUTTON_6MM_1");
    expect(text).toContain("push_button_6mm_1");
    expect(text).toContain("distance_cm()");
    expect(shell.run("dir()")[0]).toContain("'i2c'");
  });

  it("refuses syntax it does not run, with the list", () => {
    const { shell } = picoShell();
    for (const line of ["def f():", "for i in range(3):", "if True:", "while 1:", "import os; os.system('x')"]) {
      expect(shell.run(line)).toEqual([PY_REPL.en.refusal(MICROPYTHON_UNDERSTOOD)]);
    }
    expect(shell.run("")).toEqual([]);
    expect(shell.run("# nothing")).toEqual([]);
  });

  it("shows the code with the helpers as real Python before the user's own line", () => {
    const { shell } = picoShell();
    expect(shell.code).toContain("from machine import ");
    expect(shell.code).toContain("def distance_cm():");
    expect(shell.code).toContain("machine.time_pulse_us(echo, 1, 30000)");
    expect(shell.code).toContain("def imu_accel():");
    expect(shell.code).toContain("def oled_text(");
    expect(shell.code).toContain("def lidar_points(n=12):");
    expect(shell.code.trimEnd().split("\n").at(-1)).toBe("# your code here");
    expect(shell.codeFilename).toMatch(/\.py$/);
    expect(shell.code.indexOf("PUSH_BUTTON_6MM_1 = 15")).toBeLessThan(shell.code.indexOf("def distance_cm"));
  });

  it("adds a helper only for a device that is wired", () => {
    const b = builder();
    const board = b.add("pi-pico-2");
    const btn = b.add("push-button-6mm");
    b.wire([board, "pin20"], [btn, "p1"]);
    b.wire([board, "pin3"], [btn, "p3"]);
    const f = fakeBoard(b.design, board);
    const shell = pythonRepl(f, b.design, "en")!;
    expect(shell.code).not.toContain("def ");
    expect(shell.run("distance_cm()")).toEqual(["NameError: name 'distance_cm' is not defined"]);
    expect(shell.run("help()").join("\n")).not.toContain("Vizio helper functions");
  });

  it("is null for boards without a Python REPL", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const f = fakeBoard(b.design, board);
    expect(pythonRepl(f, b.design, "en")).toBeNull();
  });
});

describe("gpiozero REPL (Pi 5)", () => {
  it("banner and pre-run", () => {
    const { shell } = piShell();
    expect(shell.banner[0]).toBe("Python 3.11.2 (main) [GCC 12.2.0] on linux");
    expect(shell.banner.join("\n")).toMatch(/Simulated by Vizio/);
    expect(shell.banner.join("\n")).not.toMatch(/stopped at/);
    expect(shell.run("HC_SR04_TRIG")).toEqual(["17"]);
    expect(shell.run("hc_sr04_trig.value")).toEqual(["0"]);
  });

  it("Button reads is_pressed with the pull-up", () => {
    const { f, shell } = piShell();
    shell.run("from gpiozero import Button, AngularServo, LED, Motor, DistanceSensor, PWMOutputDevice, Servo");
    shell.run("b = Button(16)");
    expect(shell.run("b.is_pressed")).toEqual(["False"]);
    expect(f.reads.at(-1)).toEqual(["pin36", "up"]);
    f.levels.pin36 = 0;
    expect(shell.run("b.is_pressed")).toEqual(["True"]);
    expect(shell.run("b.value")).toEqual(["1"]);
    shell.run("b17 = Button(17)");
    expect(shell.run("b17.is_pressed")).toEqual(["False"]);
  });

  it("DigitalInputDevice and outputs", () => {
    const { f, shell } = piShell();
    shell.run("from gpiozero import LED, OutputDevice");
    f.levels.pin13 = 1;
    expect(shell.run("hc_sr04_echo.value")).toEqual(["1"]);
    expect(shell.run("hc_sr04_echo.is_active")).toEqual(["True"]);
    shell.run("hc_sr04_trig.on()");
    expect(f.writes.at(-1)).toEqual(["pin11", { kind: "level", level: 1 }]);
    shell.run("hc_sr04_trig.toggle()");
    expect(f.writes.at(-1)).toEqual(["pin11", { kind: "level", level: 0 }]);
    shell.run("l = LED(17)");
    shell.run("l.on()");
    expect(shell.run("l.is_lit")).toEqual(["True"]);
  });

  it("AngularServo(18).angle = 90 writes a 50 Hz pwm drive", () => {
    const { f, shell } = piShell();
    shell.run("from gpiozero import AngularServo, Servo");
    shell.run("s = AngularServo(18)");
    shell.run("s.angle = 90");
    const last = f.writes.at(-1)!;
    expect(last[0]).toBe("pin12");
    expect(last[1]).toMatchObject({ kind: "pwm", freqHz: 50 });
    expect((last[1] as { duty: number }).duty).toBeCloseTo(2 / 20, 6); // 2 ms of a 20 ms frame
    expect(shell.run("s.angle")).toEqual(["90.0"]);
    shell.run("s.angle = -90");
    expect((f.writes.at(-1)![1] as { duty: number }).duty).toBeCloseTo(1 / 20, 6);
    expect(shell.run("s.angle = 200")[0]).toMatch(/^OutputDeviceBadValue: /);
    shell.run("w = AngularServo(18, min_angle=0, max_angle=180, min_pulse_width=0.0005, max_pulse_width=0.0024)");
    shell.run("w.angle = 180");
    expect((f.writes.at(-1)![1] as { duty: number }).duty).toBeCloseTo(0.12, 6);
    shell.run("v = Servo(18)");
    shell.run("v.value = 0");
    expect((f.writes.at(-1)![1] as { duty: number }).duty).toBeCloseTo(1.5 / 20, 6);
  });

  it("DistanceSensor.distance in metres", () => {
    const { f, shell } = piShell();
    shell.run("from gpiozero import DistanceSensor");
    shell.run("d = DistanceSensor(echo=27, trigger=17)");
    expect(shell.run("d.distance")).toEqual(["0.42"]);
    expect(f.writes.filter(([p]) => p === "pin11").length).toBeGreaterThanOrEqual(3);
    f.echoUs = 0;
    expect(shell.run("d.distance")).toEqual(["1.0"]);
  });

  it("Motor and PWMOutputDevice", () => {
    const { f, shell } = piShell();
    shell.run("from gpiozero import Motor, PWMOutputDevice");
    shell.run("m = Motor(forward=17, backward=27, enable=22)");
    shell.run("m.forward(0.5)");
    const at = (pin: string) => f.writes.filter(([p]) => p === pin).at(-1)![1];
    expect(at("pin11")).toMatchObject({ kind: "pwm", duty: 0.5 });
    expect(at("pin13")).toEqual({ kind: "level", level: 0 });
    shell.run("m.backward()");
    expect(at("pin11")).toEqual({ kind: "level", level: 0 });
    expect(at("pin13")).toEqual({ kind: "level", level: 1 });
    shell.run("m.stop()");
    expect(shell.run("m.value")).toEqual(["0.0"]);
    shell.run("p = PWMOutputDevice(17)");
    shell.run("p.value = 0.25");
    expect(at("pin11")).toMatchObject({ kind: "pwm", duty: 0.25 });
  });

  it("helpers: distance_cm and imu_accel through the wired devices", () => {
    const { shell } = piShell();
    expect(shell.run("distance_cm()")).toEqual(["42.0"]);
    expect(shell.run("imu_accel()")).toEqual(["[0.0, 0.0, 1.0]"]);
    expect(shell.code).toContain("def distance_cm():");
    expect(shell.code).toContain("from smbus2 import SMBus");
    expect(shell.code).toContain("def imu_accel():");
    expect(shell.code.trimEnd().split("\n").at(-1)).toBe("# your code here");
    shell.run("import time");
    shell.run("time.sleep(2)");
    expect(Number(shell.run("time.monotonic()")[0])).toBeGreaterThanOrEqual(2);
  });

  it("help(), dir() and the refusal", () => {
    const { shell } = piShell();
    const text = shell.run("help()").join("\n");
    expect(text).toContain("It understands: ");
    expect(text).toContain("AngularServo");
    expect(text).toContain("hc_sr04_trig");
    expect(shell.run("def f(): pass")).toEqual([PY_REPL.en.refusal(GPIOZERO_UNDERSTOOD)]);
    expect(shell.run("print('hi', 2)")).toEqual(["hi 2"]);
  });
});

// ---- RDK boards (Hobot.GPIO)

function rdk(wireI2c = true) {
  const b = builder();
  const board = b.add("rdk-x5");
  const relay = b.add("relay-module-5v-1ch");
  const sonar = b.add("hc-sr04");
  const imu = b.add("mpu6050-gy521");
  const oled = b.add("ssd1306-oled-i2c");
  b.wire([board, "pin11"], [relay, "in"]);
  b.wire([board, "pin13"], [sonar, "trig"]);
  b.wire([board, "pin15"], [sonar, "echo"]);
  if (wireI2c) {
    b.wire([board, "pin3"], [imu, "sda"]);
    b.wire([board, "pin5"], [imu, "scl"]);
    b.wire([board, "pin3"], [oled, "sda"]);
    b.wire([board, "pin5"], [oled, "scl"]);
  } else {
    b.wire([board, "pin7"], [imu, "sda"]);
    b.wire([board, "pin8"], [imu, "scl"]);
  }
  return { d: { ...b.design, name: "Test robot" }, board };
}
function rdkShell(wireI2c = true, lang: Lang = "en") {
  const { d, board } = rdk(wireI2c);
  const f = fakeBoard(d, board);
  const shell = pythonRepl(f, d, lang)!;
  f.writes.length = 0;
  f.reads.length = 0;
  return { f, shell };
}

describe("Hobot.GPIO REPL (RDK)", () => {
  it("banner and pre-run define GPIO and the names", () => {
    const { shell } = rdkShell();
    expect(shell.banner[0]).toBe("Python 3.10.12 (main) [GCC 11.4.0] on linux");
    expect(shell.banner.join("\n")).toMatch(/Simulated by Vizio/);
    expect(shell.banner.join("\n")).not.toMatch(/stopped at/);
    expect(shell.banner.at(-1)).toMatch(/^ran /);
    expect(shell.run("RELAY_MODULE_5V_1CH_IN")).toEqual(["11"]);
    expect(shell.run("GPIO.getmode() == GPIO.BOARD")).toEqual(["True"]);
  });

  it("output writes a level on the right board pin", () => {
    const { f, shell } = rdkShell();
    shell.run("GPIO.output(RELAY_MODULE_5V_1CH_IN, GPIO.LOW)");
    expect(f.writes.at(-1)).toEqual(["pin11", { kind: "level", level: 0 }]);
    shell.run("GPIO.output(RELAY_MODULE_5V_1CH_IN, GPIO.HIGH)");
    expect(f.writes.at(-1)).toEqual(["pin11", { kind: "level", level: 1 }]);
    expect(shell.run("GPIO.output(40, 1)")).toEqual(["RuntimeError: The GPIO channel has not been set up as an OUTPUT"]);
  });

  it("input reads with the pull from setup", () => {
    const { f, shell } = rdkShell();
    shell.run("GPIO.setup(21, GPIO.IN, pull_up_down=GPIO.PUD_UP)");
    expect(shell.run("GPIO.input(21)")).toEqual(["1"]);
    shell.run("GPIO.setup(23, GPIO.IN)");
    expect(shell.run("GPIO.input(23)")).toEqual(["0"]);
    shell.run("GPIO.setup(15, GPIO.IN, pull_up_down=GPIO.PUD_UP)");
    f.reads.length = 0;
    shell.run("GPIO.input(15)");
    expect(f.reads.at(-1)).toEqual(["pin15", "up"]);
    shell.run("GPIO.setup(15, GPIO.IN)");
    shell.run("GPIO.input(15)");
    expect(f.reads.at(-1)).toEqual(["pin15", null]);
    expect(shell.run("GPIO.input(29)")).toEqual(["RuntimeError: You must setup() the GPIO channel first"]);
  });

  it("BCM mode raises, and setup needs a mode", () => {
    const { shell } = rdkShell();
    expect(shell.run("GPIO.setmode(GPIO.BCM)")[0]).toMatch(/^ValueError: .*BOARD/);
    shell.run("GPIO.cleanup()");
    expect(shell.run("GPIO.setup(11, GPIO.OUT)")[0]).toMatch(/^RuntimeError: Please set pin numbering mode/);
  });

  it("PWM writes a pwm Drive", () => {
    const { f, shell } = rdkShell();
    shell.run("p = GPIO.PWM(RELAY_MODULE_5V_1CH_IN, 1000)");
    shell.run("p.start(25)");
    expect(f.writes.at(-1)).toEqual(["pin11", { kind: "pwm", freqHz: 1000, duty: 0.25 }]);
    shell.run("p.ChangeDutyCycle(80)");
    expect(f.writes.at(-1)).toEqual(["pin11", { kind: "pwm", freqHz: 1000, duty: 0.8 }]);
    shell.run("p.ChangeFrequency(50)");
    expect(f.writes.at(-1)).toEqual(["pin11", { kind: "pwm", freqHz: 50, duty: 0.8 }]);
    expect(shell.run("p.start(101)")[0]).toMatch(/^ValueError/);
    shell.run("p.stop()");
    expect(f.writes.at(-1)).toEqual(["pin11", { kind: "level", level: 0 }]);
  });

  it("SMBus answers when SDA and SCL are on the I2C pins", () => {
    const { shell } = rdkShell();
    shell.run("from smbus2 import SMBus");
    expect(shell.run("SMBus(5).read_byte_data(0x68, 0x3B)")).toEqual(["0"]);
    expect(shell.run("SMBus(0).read_i2c_block_data(0x68, 0x3B, 6)")).toEqual(["[0, 0, 0, 0, 64, 0]"]);
  });

  it("SMBus raises FileNotFoundError when I2C is not wired to the header pins", () => {
    const { shell } = rdkShell(false);
    shell.run("import smbus2");
    expect(shell.run("smbus2.SMBus(5)")).toEqual(["FileNotFoundError: [Errno 2] No such file or directory: '/dev/i2c-5'"]);
  });

  it("WHO_AM_I reads 104", () => {
    const { f, shell } = rdkShell();
    f.i2c[0x68].data = [104];
    shell.run("from smbus2 import SMBus");
    expect(shell.run("SMBus(5).read_byte_data(0x68, 0x75)")).toEqual(["104"]);
  });

  it("distance_cm, imu and oled helpers", () => {
    const { f, shell } = rdkShell();
    expect(shell.run("distance_cm()")).toEqual(["42.0"]);
    expect(shell.run("imu_accel()")).toEqual(["[0.0, 0.0, 1.0]"]);
    shell.run("oled_text('hi', 'there')");
    expect(f.shown.at(-1)).toEqual(["hi", "there", "", ""]);
  });

  it("help lists the names and helpers; the shown code ends with real Python helpers", () => {
    const { shell } = rdkShell();
    const text = shell.run("help()").join("\n");
    expect(text).toContain("RELAY_MODULE_5V_1CH_IN");
    expect(text).toContain("distance_cm()");
    expect(text).toContain(HOBOT_UNDERSTOOD.slice(0, 20));
    expect(shell.code).toContain("import Hobot.GPIO as GPIO");
    expect(shell.code).toContain("def distance_cm():");
    expect(shell.code).toContain("GPIO.input(");
    expect(shell.code).toContain("luma.oled");
    expect(shell.code.trimEnd().endsWith("# your code here")).toBe(true);
  });

  it("Chinese help and refusal carry no stray English", () => {
    const { shell } = rdkShell(true, "zh");
    const extra = [...PART_TEXT_NAMES, "Vizio", "Python", "RDK", "X5", "def", "if", "for", "while",
      ...(HOBOT_UNDERSTOOD.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []), ...(shell.code.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []), ...(shell.codeFilename.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [])];
    const text = [...shell.banner.slice(2), ...shell.run("def f():"), ...shell.run("help()")].join("\n");
    expect(text).toContain("Vizio 的控制台不运行这一行");
    expect(strayEnglish(text, extra)).toEqual([]);
  });
});

describe("review fixes", () => {
  it("unwired pins read their pull (MicroPython and gpiozero)", () => {
    const { shell } = picoShell();
    expect(shell.run("Pin(26, Pin.IN, Pin.PULL_UP).value()")).toEqual(["1"]);
    expect(shell.run("Pin(27, Pin.IN, Pin.PULL_DOWN).value()")).toEqual(["0"]);
    const pi = piShell().shell;
    pi.run("from gpiozero import Button, DigitalInputDevice");
    expect(pi.run("Button(26).is_pressed")).toEqual(["False"]);
    expect(pi.run("Button(26, pull_up=False).is_pressed")).toEqual(["False"]);
    expect(pi.run("DigitalInputDevice(26, pull_up=True).value")).toEqual(["0"]);
  });

  it("MicroPython I2C answers only on the wired SDA/SCL pins", () => {
    const { shell } = picoShell();
    expect(shell.run("I2C(0, sda=Pin(4), scl=Pin(5)).scan()")).toEqual(["[60, 104]"]);
    expect(shell.run("I2C(1, sda=Pin(2), scl=Pin(3)).scan()")).toEqual(["[]"]);
    expect(shell.run("I2C(0, sda=Pin(5), scl=Pin(4)).scan()")).toEqual(["[]"]);
    expect(shell.run("I2C(1, sda=Pin(2), scl=Pin(3)).readfrom_mem(0x68, 0x3B, 6)")).toEqual(["OSError: [Errno 5] EIO"]);
    expect(shell.run("I2C(1, sda=Pin(2), scl=Pin(3)).writeto(0x3c, b'\\x00')")).toEqual(["OSError: [Errno 5] EIO"]);
  });

  it("smbus2: only bus 1 exists, and only when the design's I2C is on GPIO2/3", () => {
    const { shell } = piShell();
    shell.run("from smbus2 import SMBus");
    expect(shell.run("SMBus(3)")).toEqual(["FileNotFoundError: [Errno 2] No such file or directory: '/dev/i2c-3'"]);
    expect(shell.run("SMBus(1).read_byte_data(0x68, 0x3B)")).toEqual(["0"]);
    const b = builder();
    const board = b.add("raspberry-pi-5");
    const imu = b.add("mpu6050-gy521");
    b.wire([board, "pin27"], [imu, "sda"]);
    b.wire([board, "pin28"], [imu, "scl"]);
    const f = fakeBoard(b.design, board);
    const other = pythonRepl(f, b.design, "en")!;
    other.run("from smbus2 import SMBus");
    expect(other.run("SMBus(1).read_byte_data(0x68, 0x3B)")).toEqual(["OSError: [Errno 121] Remote I/O error"]);
  });

  it("bytes() is bounded and nothing escapes run", () => {
    const { shell } = picoShell();
    expect(shell.run("bytes(-1)")).toEqual(["ValueError: negative count"]);
    expect(shell.run("bytes(500000000)")).toEqual(["MemoryError"]);
    expect(shell.run("len(bytes(4096))")).toEqual(["4096"]);
  });

  it("a non-Python error becomes one RuntimeError line", () => {
    const { f, shell } = picoShell();
    f.read = () => {
      throw new Error("boom");
    };
    expect(shell.run("push_button_6mm_1.value()")).toEqual(["RuntimeError: boom"]);
  });

  it("big ints and int(inf)", () => {
    const { shell } = picoShell();
    expect(shell.run("123456789*987654321")).toEqual(["OverflowError: int too large for Vizio's console"]);
    expect(shell.run("int(1e400)")).toEqual(["OverflowError: cannot convert float infinity to integer"]);
    expect(shell.run("int(1e400 - 1e400)")).toEqual(["ValueError: cannot convert float NaN to integer"]);
    expect(shell.run("2**3")).toHaveLength(1);
  });

  it("rounds half to even like Python", () => {
    const { shell } = picoShell();
    expect(shell.run("round(0.125, 2)")).toEqual(["0.12"]);
    expect(shell.run("round(0.375, 2)")).toEqual(["0.38"]);
    expect(shell.run("round(2.5)")).toEqual(["2"]);
    expect(shell.run("round(3.5)")).toEqual(["4"]);
    expect(shell.run("round(2.675, 2)")).toEqual(["2.67"]);
    expect(roundTo(0.0625, 3)).toBe(0.062);
  });

  it("the shown LiDAR helper resyncs on the header and gives up", () => {
    const { shell } = picoShell();
    expect(shell.code).toContain("b = uart.read(1)");
    expect(shell.code).toContain("b[0] != 0x2C");
    expect(shell.code).toContain("skipped < 2000");
    expect(shell.code).not.toContain("uart.read(47)");
  });
});

describe("Chinese", () => {
  const words = (s: string) => s.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  it.each([
    ["micropython", () => picoShell("zh")],
    ["gpiozero", () => piShell("zh")],
  ] as const)("%s: banner, refusal and help carry no stray English", (_n, make) => {
    const { shell } = make();
    const understood = _n === "micropython" ? MICROPYTHON_UNDERSTOOD : GPIOZERO_UNDERSTOOD;
    const extra = [...PART_TEXT_NAMES, "Vizio", "MicroPython", "Python", "Raspberry", "Pico", "RP2350", "def", "if", "for", "while", ...words(understood), ...words(shell.code), ...words(shell.codeFilename)];
    const text = [...shell.banner.slice(2), ...shell.run("def f():"), ...shell.run("help()")].join("\n");
    expect(text).toContain("Vizio 的控制台不运行这一行");
    expect(strayEnglish(text, extra)).toEqual([]);
    expect(shell.banner.join("\n")).toContain("已运行");
    // Python's own errors stay English
    expect(shell.run("nope")).toEqual(["NameError: name 'nope' is not defined"]);
  });

  it("every Chinese message is called with samples", () => {
    const m = PY_REPL.zh;
    const text = [
      m.refusal("Pin(n)"), m.helpIntro, m.helpUnderstands("Pin(n)"), m.helpNames(["A", "B"]), m.helpNoNames,
      m.helpHelpers(["distance_cm()"]), m.simulated, m.preRan("a.py"), m.preRanFailed("x = 1"),
    ].join("\n");
    expect(strayEnglish(text, ["Vizio", "Pin", "def", "if", "for", "while", "print", "True", "False", "None", "Python", "distance_cm", "a", "py", "A", "B"])).toEqual([]);
  });
});

describe("2026-11-11 audit: REPL", () => {
  it("Hobot: input() on an output reads back the level just written", () => {
    const { shell } = rdkShell();
    shell.run("GPIO.output(RELAY_MODULE_5V_1CH_IN, GPIO.HIGH)");
    expect(shell.run("GPIO.input(RELAY_MODULE_5V_1CH_IN)")).toEqual(["1"]);
    shell.run("GPIO.output(RELAY_MODULE_5V_1CH_IN, GPIO.LOW)");
    expect(shell.run("GPIO.input(RELAY_MODULE_5V_1CH_IN)")).toEqual(["0"]);
  });

  it("shows what a line printed before its error", () => {
    const { shell } = rdkShell();
    expect(shell.run("[print('hi'), nope]")).toEqual(["hi", "NameError: name 'nope' is not defined"]);
  });
});
