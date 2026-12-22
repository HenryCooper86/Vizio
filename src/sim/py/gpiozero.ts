// The Pi 5's Python with gpiozero, over a SimBoard: Button, LED, the digital
// and PWM output devices, servos, DistanceSensor, Motor, plus time and smbus2
// and the Vizio helper functions. Pin numbers are BCM numbers;
// `board.setup.pins` maps them to board pins. A number nothing is wired to
// still works: it reads 0 and writes nothing.

import { addPixelsHelper } from "./pixels";
import { pyserialModule } from "./serialPort";
import { addCameraHelper } from "./cameraHelper";
import { addScreenHelper } from "./screenHelper";
import { servoDriverNative } from "./servoDriver";
import { servoDriverPython } from "../devices/pca9685Math";
import { VIZIO_UNDERSTOOD } from "./vizio";
import type { Drive, Level, SimBoard } from "../types";
import { lcdPython, matrixPython } from "../devices/displayPython";
import { lcdTextNative, matrixRowsNative, oledTextNative, segmentTextNative } from "./displayHelpers";
import { alphaPython } from "../devices/displayPython";
import { addPinDisplays } from "./pinDisplays";
import { BH1750, BNO085, BME280, DHT22, DS3231, HCSR04, HT16K33, LCD1602, MAX7219, MPU6050, MPU_ADDR, addressText, servoDriverParams, PCA9685, VL53L0X, boardPinFor, climateMaths, climateReading, luxReadingAt, orientationAt, int16s, rangeReading, roundTo, setupPinOf, wiredOfType, wiredOled } from "./common";
import { oledScreen } from "../oledScreens";
import { dhtDecode } from "../devices/dht22Math";
import { rangePython } from "../devices/vl53l0xMath";
import { luxPython } from "../devices/bh1750Math";
import { orientationPython } from "../devices/bno085Math";
import { rtcSetPython, rtcTimePython } from "../devices/ds3231Math";
import { rtcNatives } from "./rtc";
import {
  NONE, PyError, asBool, asInt, asNum, bool, cls, float, fn, instance, int, list, module, parseArgs, str,
  type Bindings, type Prop, type PyValue,
} from "./eval";

export const GPIOZERO_UNDERSTOOD =
  "Button(n).is_pressed; MotionSensor(n).motion_detected .value; RotaryEncoder(a, b).steps .value; DigitalInputDevice(n).value; LED(n), DigitalOutputDevice(n), OutputDevice(n) .on() .off() .toggle() .value; " +
  "PWMOutputDevice(n, frequency=).value .frequency; PWMLED(n).value; TonalBuzzer(n).play(Tone(hz)) .stop(); AngularServo(n).angle; Servo(n).value; DistanceSensor(echo=, trigger=).distance; " +
  "Motor(forward=, backward=, enable=) .forward() .backward() .stop(); serial.Serial(port, baudrate) .write() .read() .readline() .in_waiting; time.sleep(); " +
  "pixels(colours) with a WS2812B strip on GPIO10; print(), help(), dir(), round(), len(); names, numbers, text, True, False, None, lists, + - * / // %, comparisons" + "; " + VIZIO_UNDERSTOOD;

const num = (v: PyValue | undefined, name: string) => asNum(v, name);

export function gpiozeroBindings(board: SimBoard): Bindings {
  const pinOf = (v: PyValue | undefined, name: string) => boardPinFor(board, asInt(v, name));
  const level = (p: string | null, l: Level) => {
    if (p) board.write(p, { kind: "level", level: l });
  };
  const drive = (p: string | null, d: Drive) => {
    if (p) board.write(p, d);
  };
  /** 0 and 1 are plain levels; anything between is PWM. */
  const value = (p: string | null, freqHz: number, v: number) =>
    drive(p, v <= 0 ? { kind: "level", level: 0 } : v >= 1 ? { kind: "level", level: 1 } : { kind: "pwm", freqHz, duty: v });

  // ---- inputs
  const pullFor = (pullUp: PyValue | undefined): "up" | "down" | null =>
    pullUp === undefined ? "down" : pullUp.k === "none" ? null : asBool(pullUp) ? "up" : "down";

  const inputDevice = (name: string, args: PyValue[], kw: Record<string, PyValue>, defaultPullUp: boolean | undefined): PyValue => {
    const [pin, pullUp] = parseArgs(name, args, kw, ["pin", "pull_up"], 1);
    const bp = pinOf(pin, "pin");
    const pull = pullUp === undefined && defaultPullUp ? "up" : pullFor(pullUp);
    // gpiozero: with a pull-up the device is active when the pin is low
    const activeLow = pull === "up";
    // nothing wired: the pin sits at whatever its pull gives (up reads high, anything else low)
    const raw = () => (bp ? board.read(bp, pull) : pull === "up" ? 1 : 0);
    const active = () => (raw() === (activeLow ? 0 : 1) ? 1 : 0);
    const props: Record<string, Prop> = {
      value: { get: () => int(active()) },
      is_active: { get: () => bool(active() === 1) },
      pin: { get: () => str(`GPIO${asInt(pin, "pin")}`) },
    };
    if (name === "Button") props.is_pressed = { get: () => bool(active() === 1) };
    if (name === "MotionSensor") props.motion_detected = { get: () => bool(active() === 1) };
    return instance(name, {}, props);
  };

  // ---- RotaryEncoder(a, b): steps count the detents turned since it was made (clockwise is positive), held to +-max_steps unless that is 0.
  // gpiozero counts edge by edge and clamps along the way; here the net count is clamped, which is the same unless the knob went past the limit and back.
  const makeEncoder = (args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [a, b, , maxS] = parseArgs("RotaryEncoder", args, kw, ["a", "b", "bounce_time", "max_steps", "threshold_steps", "wrap"], 2);
    const pa = pinOf(a, "a");
    pinOf(b, "b");
    const dev = pa ? board.deviceOn(pa)?.device : undefined;
    const base = dev?.encoderCount?.() ?? 0;
    const max = maxS && maxS.k !== "none" ? asInt(maxS, "max_steps") : 16;
    const steps = () => {
      const raw = (dev?.encoderCount?.() ?? 0) - base;
      return max > 0 ? Math.max(-max, Math.min(max, raw)) : raw;
    };
    return instance("RotaryEncoder", {}, {
      steps: { get: () => int(steps()) },
      value: { get: () => float(max > 0 ? steps() / max : 0) },
      max_steps: { get: () => int(max) },
    });
  };

  // ---- outputs
  const outputDevice = (name: string, args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [pin, activeHigh, initial] = parseArgs(name, args, kw, ["pin", "active_high", "initial_value"], 1);
    const bp = pinOf(pin, "pin");
    const high = activeHigh === undefined || asBool(activeHigh);
    let on = initial !== undefined && initial.k !== "none" && asBool(initial);
    const push = () => level(bp, (on === high ? 1 : 0) as Level);
    push();
    const set = (v: boolean) => {
      on = v;
      push();
      return NONE;
    };
    const props: Record<string, Prop> = {
      value: {
        get: () => int(on ? 1 : 0),
        set: (v) => void set(asBool(v)),
      },
      is_active: { get: () => bool(on) },
    };
    if (name === "LED") props.is_lit = { get: () => bool(on) };
    return instance(name, { on: () => set(true), off: () => set(false), toggle: () => set(!on) }, props);
  };

  const pwmDevice = (name: string, args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [pin, , initial, freq] = parseArgs(name, args, kw, ["pin", "active_high", "initial_value", "frequency"], 1);
    const bp = pinOf(pin, "pin");
    let hz = freq ? num(freq, "frequency") : 100;
    let v = initial ? num(initial, "initial_value") : 0;
    const check = (x: number) => {
      if (x < 0 || x > 1) throw new PyError("OutputDeviceBadValue", "PWM value must be between 0 and 1");
      return x;
    };
    check(v);
    value(bp, hz, v);
    const set = (x: number) => {
      v = check(x);
      value(bp, hz, v);
      return NONE;
    };
    return instance(
      name,
      { on: () => set(1), off: () => set(0), toggle: () => set(1 - v) },
      {
        value: { get: () => float(v), set: (x) => void set(num(x, "value")) },
        is_active: { get: () => bool(v > 0) },
        // The PWM frequency in Hz: a buzzer's pitch, a servo's frame rate.
        frequency: {
          get: () => float(hz),
          set: (x) => {
            const f = num(x, "frequency");
            if (!(f > 0)) throw new PyError("ValueError", "frequency must be greater than 0");
            hz = f;
            value(bp, hz, v);
          },
        },
      },
    );
  };

  // ---- Tone and TonalBuzzer (gpiozero.tones): a note name, a MIDI number (int) or a frequency in Hz (float)
  const toneHz = new WeakMap<object, number>();
  const NOTES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const hzOf = (v: PyValue | undefined): number => {
    if (v && v.k === "obj" && toneHz.has(v.o)) return toneHz.get(v.o)!;
    if (v && v.k === "float") {
      if (!(v.v > 0)) throw new PyError("ValueError", "Tone frequency must be positive");
      return v.v;
    }
    if (v && v.k === "int") {
      if (v.v < 0 || v.v > 127) throw new PyError("ValueError", "Tone MIDI note must be between 0 and 127");
      return 440 * 2 ** ((v.v - 69) / 12);
    }
    if (v && v.k === "str") {
      const m = /^([A-Ga-g])([#b\u266f\u266d]?)(-?\d+)$/.exec(v.v.trim());
      if (!m) throw new PyError("ValueError", `Unable to parse ${JSON.stringify(v.v)} as a note`);
      const midi = 12 * (Number(m[3]) + 1) + NOTES[m[1].toUpperCase()] + (m[2] === "#" || m[2] === "\u266f" ? 1 : m[2] ? -1 : 0);
      return 440 * 2 ** ((midi - 69) / 12);
    }
    throw new PyError("TypeError", "Tone: expected a note name, a MIDI number (int) or a frequency in Hz (float)");
  };
  const makeTone = (args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [x] = parseArgs("Tone", args, kw, ["value", "frequency", "midi", "note"]);
    const hz = hzOf(x ?? (kw.frequency ? float(num(kw.frequency, "frequency")) : kw.midi ? kw.midi : kw.note));
    const t = instance("Tone", {}, {
      frequency: { get: () => float(hz) },
      midi: { get: () => int(Math.round(69 + 12 * Math.log2(hz / 440))) },
    });
    if (t.k === "obj") toneHz.set(t.o, hz);
    return t;
  };
  const makeTonalBuzzer = (args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [pin, initial, mid, oct] = parseArgs("TonalBuzzer", args, kw, ["pin", "initial_value", "mid_tone", "octaves"], 1);
    const bp = pinOf(pin, "pin");
    const midHz = mid && mid.k !== "none" ? hzOf(mid) : 440;
    const octaves = oct ? asInt(oct, "octaves") : 1;
    if (octaves < 1) throw new PyError("ValueError", "octaves must be at least 1");
    let current: number | null = null; // the frequency sounding, or null
    const sound = (hz: number | null) => {
      current = hz;
      if (hz === null) level(bp, 0);
      else drive(bp, { kind: "pwm", freqHz: hz, duty: 0.5 });
    };
    // value -1..1 spans `octaves` octaves down and up from the middle tone
    const setValue = (x: number | null) => {
      if (x === null) return sound(null);
      if (!(x >= -1 && x <= 1)) throw new PyError("OutputDeviceBadValue", "TonalBuzzer value must be between -1 and 1, or None");
      sound(midHz * 2 ** (x * octaves));
    };
    const play = (a: PyValue[], k: Record<string, PyValue>) => {
      const [t] = parseArgs("play", a, k, ["tone"], 1);
      const f = t!.k === "none" ? null : hzOf(t);
      setValue(f === null ? null : Math.log2(f / midHz) / octaves);
      return NONE;
    };
    if (initial && initial.k !== "none") setValue(num(initial, "initial_value"));
    else sound(null);
    return instance(
      "TonalBuzzer",
      { play, stop: () => (setValue(null), NONE) },
      {
        value: { get: () => (current === null ? NONE : float(Math.log2(current / midHz) / octaves)), set: (x) => void setValue(x.k === "none" ? null : num(x, "value")) },
        is_active: { get: () => bool(current !== null) },
        mid_tone: { get: () => makeTone([float(midHz)], {}) },
        octaves: { get: () => int(octaves) },
        min_tone: { get: () => makeTone([float(midHz / 2 ** octaves)], {}) },
        max_tone: { get: () => makeTone([float(midHz * 2 ** octaves)], {}) },
      },
    );
  };

  // ---- servos: 50 Hz frames, a pulse width inside the frame
  const servoPulse = (name: string, args: PyValue[], kw: Record<string, PyValue>, angular: boolean): PyValue => {
    const names = angular
      ? ["pin", "initial_angle", "min_angle", "max_angle", "min_pulse_width", "max_pulse_width", "frame_width"]
      : ["pin", "initial_value", "min_pulse_width", "max_pulse_width", "frame_width"];
    const got = parseArgs(name, args, kw, names, 1);
    const at = (n: string) => got[names.indexOf(n)];
    const bp = pinOf(at("pin"), "pin");
    const minPw = at("min_pulse_width") ? num(at("min_pulse_width"), "min_pulse_width") : 1 / 1000;
    const maxPw = at("max_pulse_width") ? num(at("max_pulse_width"), "max_pulse_width") : 2 / 1000;
    const frame = at("frame_width") ? num(at("frame_width"), "frame_width") : 20 / 1000;
    const minA = angular && at("min_angle") ? num(at("min_angle"), "min_angle") : -90;
    const maxA = angular && at("max_angle") ? num(at("max_angle"), "max_angle") : 90;
    const initial = angular ? at("initial_angle") : at("initial_value");
    let current: number | null = null; // angle, or value for Servo; null is detached
    const send = (unit: number) => {
      // unit is -1..1 across the pulse range
      const pw = minPw + ((unit + 1) / 2) * (maxPw - minPw);
      drive(bp, { kind: "pwm", freqHz: 1 / frame, duty: pw / frame });
    };
    const setAngle = (a: number) => {
      if (a < minA || a > maxA) throw new PyError("OutputDeviceBadValue", `Servo angle must be between ${minA} and ${maxA} degrees`);
      current = a;
      send(((a - minA) / (maxA - minA)) * 2 - 1);
    };
    const setValue = (x: number) => {
      if (x < -1 || x > 1) throw new PyError("OutputDeviceBadValue", "Servo value must be between -1 and 1, or None");
      current = x;
      send(x);
    };
    const detach = () => {
      current = null;
      drive(bp, { kind: "float" });
      return NONE;
    };
    const set = angular ? setAngle : setValue;
    if (initial === undefined) set(0);
    else if (initial.k === "none") detach();
    else set(num(initial, "initial"));
    const val = (): PyValue => (current === null ? NONE : float(current));
    const assign = (v: PyValue) => (v.k === "none" ? void detach() : void set(num(v, angular ? "angle" : "value")));
    if (angular)
      return instance(
        name,
        { detach },
        {
          angle: { get: val, set: assign },
          min_angle: { get: () => float(minA) },
          max_angle: { get: () => float(maxA) },
          is_active: { get: () => bool(current !== null) },
        },
      );
    return instance(
      name,
      { detach, min: () => (setValue(-1), NONE), mid: () => (setValue(0), NONE), max: () => (setValue(1), NONE) },
      { value: { get: val, set: assign }, is_active: { get: () => bool(current !== null) } },
    );
  };

  // ---- DistanceSensor
  const ping = (trig: string | null, echo: string | null): number => {
    level(trig, 0);
    board.tick(0.002);
    level(trig, 1);
    board.tick(0.01);
    level(trig, 0);
    return echo ? board.pulseIn(echo, 30000) : 0;
  };
  const makeDistance = (args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [echo, trigger, , maxD] = parseArgs("DistanceSensor", args, kw, ["echo", "trigger", "queue_len", "max_distance"], 2);
    const e = pinOf(echo, "echo");
    const t = pinOf(trigger, "trigger");
    const max = maxD ? num(maxD, "max_distance") : 1;
    const metres = () => {
      const us = ping(t, e);
      return us <= 0 ? max : Math.min(max, us / 58 / 100);
    };
    return instance("DistanceSensor", {}, {
      distance: { get: () => float(metres()) },
      value: { get: () => float(metres() / max) },
      max_distance: { get: () => float(max) },
    });
  };

  // ---- Motor
  const makeMotor = (args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [fwd, bwd, enable] = parseArgs("Motor", args, kw, ["forward", "backward", "enable"], 2);
    const f = pinOf(fwd, "forward");
    const b = pinOf(bwd, "backward");
    const en = enable && enable.k !== "none" ? pinOf(enable, "enable") : null;
    let speed = 0;
    const apply = (s: number) => {
      speed = s;
      level(en, 1);
      value(f, 100, Math.max(s, 0));
      value(b, 100, Math.max(-s, 0));
    };
    apply(0);
    const check = (x: number, n: string) => {
      if (x < 0 || x > 1) throw new PyError("OutputDeviceBadValue", `${n} must be between 0 and 1`);
      return x;
    };
    const speedArg = (a: PyValue[], k: Record<string, PyValue>, n: string) => {
      const [s] = parseArgs(n, a, k, ["speed"]);
      return s ? check(num(s, "speed"), "speed") : 1;
    };
    return instance(
      "Motor",
      {
        forward: (a, k) => (apply(speedArg(a, k, "forward")), NONE),
        backward: (a, k) => (apply(-speedArg(a, k, "backward")), NONE),
        stop: () => (apply(0), NONE),
        reverse: () => (apply(-speed), NONE),
      },
      {
        value: {
          get: () => float(speed),
          set: (v) => {
            const x = num(v, "value");
            if (x < -1 || x > 1) throw new PyError("OutputDeviceBadValue", "Motor value must be between -1 and 1");
            apply(x);
          },
        },
        is_active: { get: () => bool(speed !== 0) },
      },
    );
  };

  const gpiozero = module("gpiozero", {
    DigitalInputDevice: cls("DigitalInputDevice", (a, k) => inputDevice("DigitalInputDevice", a, k, false)),
    Button: cls("Button", (a, k) => inputDevice("Button", a, k, true)),
    MotionSensor: cls("MotionSensor", (a, k) => inputDevice("MotionSensor", a, k, false)),
    RotaryEncoder: cls("RotaryEncoder", makeEncoder),
    DigitalOutputDevice: cls("DigitalOutputDevice", (a, k) => outputDevice("DigitalOutputDevice", a, k)),
    OutputDevice: cls("OutputDevice", (a, k) => outputDevice("OutputDevice", a, k)),
    LED: cls("LED", (a, k) => outputDevice("LED", a, k)),
    PWMOutputDevice: cls("PWMOutputDevice", (a, k) => pwmDevice("PWMOutputDevice", a, k)),
    PWMLED: cls("PWMLED", (a, k) => pwmDevice("PWMLED", a, k)),
    TonalBuzzer: cls("TonalBuzzer", makeTonalBuzzer),
    AngularServo: cls("AngularServo", (a, k) => servoPulse("AngularServo", a, k, true)),
    Servo: cls("Servo", (a, k) => servoPulse("Servo", a, k, false)),
    DistanceSensor: cls("DistanceSensor", makeDistance),
    Motor: cls("Motor", makeMotor),
  });

  const tones = module("gpiozero.tones", { Tone: cls("Tone", makeTone) });

  const time = module("time", {
    sleep: fn("sleep", (a) => (board.tick(num(a[0], "sleep") * 1000), NONE)),
    time: fn("time", () => float(board.now() / 1000)),
    monotonic: fn("monotonic", () => float(board.now() / 1000)),
  });

  // ---- smbus2: the Pi's I2C bus 1 is the board's I2C
  // SMBus(1) is GPIO2 (SDA) and GPIO3 (SCL); it answers only when the design's I2C lines are there.
  const bus1Wired = () =>
    board.setup.pins.some((p) => p.number === "2" && p.bus === "i2c-sda") &&
    board.setup.pins.some((p) => p.number === "3" && p.bus === "i2c-scl");
  const device = (addr: PyValue | undefined) => {
    const d = bus1Wired() ? board.i2cDevice(asInt(addr, "address")) : null;
    if (!d?.i2c) throw new PyError("OSError", "[Errno 121] Remote I/O error");
    return d.i2c;
  };
  const smbus2 = module("smbus2", {
    SMBus: cls("SMBus", (a, k) => {
      const [busV] = parseArgs("SMBus", a, k, ["bus"], 1);
      const busN = asInt(busV, "bus");
      if (busN !== 1) throw new PyError("FileNotFoundError", `[Errno 2] No such file or directory: '/dev/i2c-${busN}'`);
      return instance("SMBus", {
        write_byte_data: (x, y) => {
          const [addr, reg, v] = parseArgs("write_byte_data", x, y, ["i2c_addr", "register", "value"], 3);
          device(addr).write([asInt(reg, "register") & 0xff, asInt(v, "value") & 0xff], board.now());
          return NONE;
        },
        write_byte: (x, y) => {
          const [addr, v] = parseArgs("write_byte", x, y, ["i2c_addr", "value"], 2);
          device(addr).write([asInt(v, "value") & 0xff], board.now());
          return NONE;
        },
        read_byte_data: (x, y) => {
          const [addr, reg] = parseArgs("read_byte_data", x, y, ["i2c_addr", "register"], 2);
          return int(device(addr).read(1, asInt(reg, "register"), board.now())[0] & 0xff);
        },
        read_i2c_block_data: (x, y) => {
          const [addr, reg, n] = parseArgs("read_i2c_block_data", x, y, ["i2c_addr", "register", "length"], 3);
          return list(device(addr).read(asInt(n, "length"), asInt(reg, "register"), board.now()).map((b) => int(b & 0xff)));
        },
        write_i2c_block_data: (x, y) => {
          const [addr, reg, data] = parseArgs("write_i2c_block_data", x, y, ["i2c_addr", "register", "data"], 3);
          const bytes = data && data.k === "list" ? data.v.map((b) => asInt(b, "data") & 0xff) : [];
          device(addr).write([asInt(reg, "register") & 0xff, ...bytes], board.now());
          return NONE;
        },
        close: () => NONE,
      });
    }),
  });

  // ---- Vizio helpers
  const natives: Record<string, PyValue> = {};
  const src: string[] = [];
  const imports = new Set<string>();
  // The setup code's own objects, by their lowercase names, so a helper never opens a pin twice.
  const objectFor = (boardPin: string, modes: SetupMode[]) => {
    const p = board.setup.pins.find((x) => x.boardPin === boardPin);
    return p && p.mode && modes.includes(p.mode) ? p.name.toLowerCase() : null;
  };
  type SetupMode = "output" | "input" | "pullup";

  wiredOfType(board, HCSR04).forEach((d, i) => {
    const trig = setupPinOf(d, "trig");
    const echo = setupPinOf(d, "echo");
    const trigObj = trig && objectFor(trig.boardPin, ["output"]);
    const echoObj = echo && objectFor(echo.boardPin, ["input"]);
    if (!trig || !echo || !trigObj || !echoObj) return;
    const name = i === 0 ? "distance_cm" : `distance_cm_${i + 1}`;
    imports.add("import time");
    natives[name] = fn(name, () => {
      const us = ping(trig.boardPin, echo.boardPin);
      return us <= 0 ? NONE : float(roundTo(us / 58, 1));
    });
    src.push(
      `def ${name}():`,
      `    # HC-SR04: a 10 us pulse on Trig, then the Echo pulse width / 58 is the distance in cm`,
      `    ${trigObj}.off()`,
      `    time.sleep(0.000002)`,
      `    ${trigObj}.on()`,
      `    time.sleep(0.00001)`,
      `    ${trigObj}.off()`,
      `    deadline = time.monotonic() + 0.03`,
      `    while not ${echoObj}.is_active:`,
      `        if time.monotonic() > deadline:`,
      `            return None`,
      `    rise = time.monotonic()`,
      `    while ${echoObj}.is_active:`,
      `        if time.monotonic() > deadline:`,
      `            return None`,
      `    return round((time.monotonic() - rise) * 1e6 / 58, 1)`,
      "",
    );
  });

  const imu = wiredOfType(board, MPU6050)[0];
  const sda = imu && setupPinOf(imu, "sda");
  const scl = imu && setupPinOf(imu, "scl");
  // Bus 1 is GPIO 2 and 3 on the Pi 5 (the pin setup code says so too).
  if (imu && sda && scl && sda.number === "2" && scl.number === "3") {
    imports.add("import struct").add("from smbus2 import SMBus");
    const read = (reg: number, scale: number, digits: number): PyValue => {
      const i2c = device(int(imu.device?.i2c?.address ?? MPU_ADDR));
      i2c.write([0x6b, 0], board.now()); // wake the chip
      const raw = int16s(i2c.read(6, reg, board.now()).map((x) => x & 0xff));
      return list(raw.map((x) => float(roundTo(x / scale, digits))));
    };
    natives.imu_accel = fn("imu_accel", () => read(0x3b, 16384, 3));
    natives.imu_gyro = fn("imu_gyro", () => read(0x43, 131, 2));
    const at = addressText(imu, MPU_ADDR);
    src.push(
      "def imu_accel():",
      `    # MPU-6050 at ${at} on I2C bus 1: wake it, read ACCEL_XOUT_H.. (6 bytes); at +/-2 g, 16384 counts is 1 g`,
      "    with SMBus(1) as bus:",
      `        bus.write_byte_data(${at}, 0x6B, 0)`,
      `        ax, ay, az = struct.unpack('>hhh', bytes(bus.read_i2c_block_data(${at}, 0x3B, 6)))`,
      "    return [round(ax / 16384, 3), round(ay / 16384, 3), round(az / 16384, 3)]",
      "",
      "def imu_gyro():",
      "    # GYRO_XOUT_H.. (6 bytes); at +/-250 deg/s, 131 counts is 1 deg/s",
      "    with SMBus(1) as bus:",
      `        bus.write_byte_data(${at}, 0x6B, 0)`,
      `        gx, gy, gz = struct.unpack('>hhh', bytes(bus.read_i2c_block_data(${at}, 0x43, 6)))`,
      "    return [round(gx / 131, 2), round(gy / 131, 2), round(gz / 131, 2)]",
      "",
    );
  }

  const wx = wiredOfType(board, BME280)[0];
  const wxSda = wx && setupPinOf(wx, "sdi");
  const wxScl = wx && setupPinOf(wx, "sck");
  if (wx && wxSda && wxScl && wxSda.number === "2" && wxScl.number === "3") {
    imports.add("import struct").add("from smbus2 import SMBus");
    natives.climate = fn("climate", () => {
      const c = climateReading((a) => (bus1Wired() ? board.i2cDevice(a)?.i2c : null), board.now());
      if (!c) throw new PyError("OSError", "[Errno 121] Remote I/O error");
      return list(c.map(float), true);
    });
    src.push(
      "def climate():",
      "    # BME280 at 0x77 on I2C bus 1 (0x76 with SDO on GND): read the trimming words, take one forced measurement, then compensate",
      "    with SMBus(1) as bus:",
      "        try:",
      "            bus.read_byte_data(0x77, 0xD0)",
      "            addr = 0x77",
      "        except OSError:",
      "            addr = 0x76",
      "        lo = bytes(bus.read_i2c_block_data(addr, 0x88, 26))",
      "        hi = bytes(bus.read_i2c_block_data(addr, 0xE1, 7))",
      "        bus.write_byte_data(addr, 0xF2, 0x01)  # humidity x1",
      "        bus.write_byte_data(addr, 0xF4, 0x25)  # temperature x1, pressure x1, forced mode",
      "        time.sleep(0.015)",
      "        raw = bytes(bus.read_i2c_block_data(addr, 0xF7, 8))",
      ...climateMaths("    "),
      "",
    );
  }

  const lightSensor = wiredOfType(board, BH1750)[0];
  const lightSda = lightSensor && setupPinOf(lightSensor, "sda");
  const lightScl = lightSensor && setupPinOf(lightSensor, "scl");
  if (lightSensor && lightSda && lightScl && lightSda.number === "2" && lightScl.number === "3") {
    imports.add("import time").add("from smbus2 import SMBus");
    natives.lux = fn("lux", () => {
      const lux = luxReadingAt((a) => (bus1Wired() ? board.i2cDevice(a)?.i2c : null), board.now());
      if (lux === null) throw new PyError("OSError", "[Errno 121] Remote I/O error");
      return float(lux);
    });
    src.push(
      "def lux():",
      "    # BH1750 at 0x23 on I2C bus 1 (0x5C with ADDR at 0.7 x VCC or more): start a continuous measurement, wait for the first result, read it in lux",
      "    with SMBus(1) as bus:",
      ...luxPython("smbus", "        "),
      "",
    );
  }

  const headSensor = wiredOfType(board, BNO085)[0];
  const headSda = headSensor && setupPinOf(headSensor, "sda");
  const headScl = headSensor && setupPinOf(headSensor, "scl");
  if (headSensor && headSda && headScl && headSda.number === "2" && headScl.number === "3") {
    imports.add("import time").add("import math").add("from smbus2 import SMBus, i2c_msg");
    natives.orientation = fn("orientation", () => {
      const o = orientationAt((a) => (bus1Wired() ? board.i2cDevice(a)?.i2c : null), board.now());
      if (o === null) throw new PyError("OSError", "[Errno 121] Remote I/O error");
      return list(o.map((v) => float(v)), true);
    });
    src.push(
      "def orientation():",
      "    # BNO085 at 0x4A on I2C bus 1 (0x4B with DI high): switch the rotation vector on, read its packet, turn the quaternion into (yaw, pitch, roll) in degrees",
      "    # (it takes no register byte before a read, so the reads are plain i2c_rdwr messages)",
      "    with SMBus(1) as bus:",
      ...orientationPython("smbus", "        "),
      "",
    );
  }

  const rtc = wiredOfType(board, DS3231)[0];
  const rtcSda = rtc && setupPinOf(rtc, "sda");
  const rtcScl = rtc && setupPinOf(rtc, "scl");
  if (rtc && rtcSda && rtcScl && rtcSda.number === "2" && rtcScl.number === "3") {
    imports.add("from smbus2 import SMBus");
    Object.assign(natives, rtcNatives(board, (a) => (bus1Wired() ? board.i2cDevice(a)?.i2c : null), () => new PyError("OSError", "[Errno 121] Remote I/O error")));
    src.push(
      "def rtc_time():",
      "    # DS3231 at 0x68 on I2C bus 1: read registers 00h-06h (all BCD) and make 'YYYY-MM-DD HH:MM:SS' of them",
      "    with SMBus(1) as bus:",
      ...rtcTimePython("smbus", "        "),
      "",
      "",
      "def rtc_set(year, month, day, hour, minute, second):",
      "    # DS3231 at 0x68 on I2C bus 1: write registers 00h-06h in one go, 24-hour mode; the weekday is worked out from the date",
      "    with SMBus(1) as bus:",
      ...rtcSetPython("smbus", "        "),
      "",
    );
  }

  const tof = wiredOfType(board, VL53L0X)[0];
  const tofSda = tof && setupPinOf(tof, "sda");
  const tofScl = tof && setupPinOf(tof, "scl");
  if (tof && tofSda && tofScl && tofSda.number === "2" && tofScl.number === "3") {
    imports.add("import time").add("from smbus2 import SMBus");
    natives.range_mm = fn("range_mm", () => {
      const mm = rangeReading((a) => (bus1Wired() ? board.i2cDevice(a)?.i2c : null), board.now());
      if (mm === null) throw new PyError("OSError", "[Errno 121] Remote I/O error");
      return int(mm);
    });
    src.push(
      "def range_mm():",
      "    # VL53L0X at 0x29 on I2C bus 1: start one measurement, wait for it, read the distance in mm (a real sensor needs its library's start-up first)",
      "    with SMBus(1) as bus:",
      ...rangePython("smbus", "        "),
      "",
    );
  }

  const dht = wiredOfType(board, DHT22)[0];
  const dhtData = dht && setupPinOf(dht, "data");
  if (dht && dhtData) {
    natives.dht_read = fn("dht_read", () => {
      const frame = dht.device?.dhtFrame?.(board.now());
      const r = frame && dhtDecode(frame);
      if (!r) throw new PyError("RuntimeError", frame ? "Checksum did not validate. Try again." : "DHT sensor not found, check wiring");
      return list([float(r.celsius), float(r.humidity)], true);
    });
    const held = objectFor(dhtData.boardPin, ["output", "input", "pullup"]);
    src.push(
      "def dht_read():",
      `    # DHT22 on GPIO${dhtData.number} with Adafruit's library (pip install adafruit-circuitpython-dht); it needs the pin to itself, so the setup code's object for it is closed first`,
      "    import board",
      "    import adafruit_dht",
      ...(held ? [`    ${held}.close()`] : []),
      `    sensor = adafruit_dht.DHT22(board.D${dhtData.number})`,
      "    try:",
      "        return (sensor.temperature, sensor.humidity)  # read no more than once every 2 seconds",
      "    finally:",
      "        sensor.exit()",
      "",
    );
  }

  const pca = wiredOfType(board, PCA9685)[0];
  const pcaSda = pca && setupPinOf(pca, "sda");
  const pcaScl = pca && setupPinOf(pca, "scl");
  if (pca && pcaSda && pcaScl && pcaSda.number === "2" && pcaScl.number === "3") {
    imports.add("import time").add("from smbus2 import SMBus");
    const servoArgs = servoDriverParams(wiredOfType(board, PCA9685));
    natives.servo_driver = servoDriverNative(board, (a) => (bus1Wired() ? board.i2cDevice(a)?.i2c : null), () => new PyError("OSError", "[Errno 121] Remote I/O error"), servoArgs.first);
    src.push(
      `def servo_driver(${servoArgs.params}):`,
      "    # a servo on output `channel` of the PCA9685 at " + (servoArgs.address === "address" ? "`address`" : "0x40") + " on I2C bus 1 to `angle` degrees: 50 Hz, then the channel's ON/OFF counts",
      "    with SMBus(1) as bus:",
      ...servoDriverPython("smbus", "        ", true, servoArgs.address),
      "",
    );
  }

  // The displays (R177). Bus 1 is GPIO 2 and 3, as for every I2C helper here.
  const onBus1 = (d: ReturnType<typeof wiredOfType>[number]) => setupPinOf(d, "sda")?.number === "2" && setupPinOf(d, "scl")?.number === "3";
  const oled = wiredOled(board)[0];
  if (oled && onBus1(oled)) {
    natives.oled_text = oledTextNative(oled);
    const screen = oledScreen(oled.part.type);
    src.push(
      "def oled_text(line1, line2='', line3='', line4=''):",
      "    # needs a driver library, for example: pip install luma.oled",
      "    from luma.core.interface.serial import i2c",
      "    from luma.core.render import canvas",
      `    from luma.oled.device import ${screen.luma.cls}`,
      `    oled = ${screen.luma.cls}(i2c(port=1, address=${addressText(oled, 0x3c)})${screen.luma.size})`,
      "    with canvas(oled) as draw:",
      `        for row, text in enumerate([line1, line2, line3, line4]${screen.rows < 4 ? `[:${screen.rows}]` : ""}):`,
      "            draw.text((0, row * 16), text, fill='white')",
      "",
    );
  }

  const lcd = wiredOfType(board, LCD1602)[0];
  if (lcd && onBus1(lcd)) {
    imports.add("import time").add("from smbus2 import SMBus");
    natives.lcd_text = lcdTextNative(lcd);
    src.push(
      "def lcd_text(line1, line2=''):",
      "    # 16x2 character LCD on its I2C backpack, on I2C bus 1: no library beyond smbus2",
      "    lines = [line1, line2]",
      "    with SMBus(1) as bus:",
      ...lcdPython("smbus", "        ", addressText(lcd, 0x27)),
      "",
    );
  }

  // The matrix's three wires: the setup code's own output device where it made one, else (behind a level
  // shifter, where the setup code leaves the mode to the part on the far side) one the helper opens for the call.
  const matrix = wiredOfType(board, MAX7219)[0];
  const mPins = (["din", "cs", "clk"] as const).map((pin) => {
    const p = matrix && setupPinOf(matrix, pin);
    return p ? { pin, own: objectFor(p.boardPin, ["output"]), name: p.name } : null;
  });
  if (matrix && mPins.every((p) => p !== null)) {
    const pins = mPins.filter((p) => p !== null);
    const opened = pins.filter((p) => !p.own);
    if (opened.length) imports.add("from gpiozero import OutputDevice");
    const indent = opened.length ? "        " : "    ";
    const obj = (pin: "din" | "cs" | "clk") => pins.find((p) => p.pin === pin)!.own ?? pin;
    natives.matrix_rows = matrixRowsNative(matrix);
    src.push(
      "def matrix_rows(rows):",
      "    # MAX7219 8x8 matrix: 8 numbers from 0 to 255, top row first, the left LED is the highest bit",
      ...(opened.length ? [`    with ${opened.map((p) => `OutputDevice(${p.name}) as ${p.pin}`).join(", ")}:`] : []),
      ...matrixPython(indent, (pin, level) => `${obj(pin)}.value = ${level}`),
      "",
    );
  }

  const alpha = wiredOfType(board, HT16K33)[0];
  if (alpha && onBus1(alpha)) {
    imports.add("from smbus2 import SMBus");
    natives.alpha_text = segmentTextNative("alpha_text", alpha);
    src.push(
      "def alpha_text(text):",
      "    # Adafruit's quad alphanumeric backpack (HT16K33 at " + addressText(alpha, 0x70) + ") on I2C bus 1: up to 4 characters, a . lights the point of the one before it; no library beyond smbus2",
      "    with SMBus(1) as bus:",
      ...alphaPython("smbus", "        ", addressText(alpha, 0x70)),
      "",
    );
  }

  // The TM1637, the 8-digit MAX7219 and the e-paper: the pins the setup code made devices, else ones the helper opens for the call.
  const beforeDisplays = src.length;
  addPinDisplays(board, natives, src, {
    open: (pins) => {
      const own = (p: (typeof pins)[number]) => objectFor(p.pin.boardPin, [p.input ? "input" : "output"]);
      const opened = pins.filter((p) => !own(p));
      const obj = (role: string) => {
        const p = pins.find((x) => x.role === role)!;
        return own(p) ?? role;
      };
      if (opened.some((p) => p.input)) imports.add("from gpiozero import DigitalInputDevice");
      if (opened.some((p) => !p.input)) imports.add("from gpiozero import OutputDevice");
      return {
        head: opened.length ? [`    with ${opened.map((p) => `${p.input ? "DigitalInputDevice" : "OutputDevice"}(${p.pin.name}) as ${p.role}`).join(", ")}:`] : [],
        indent: opened.length ? "        " : "    ",
        write: (pin, level) => `${obj(pin)}.value = ${level}`,
        read: (role) => `${obj(role)}.value`,
      };
    },
  });
  if (src.length > beforeDisplays) imports.add("import time");
  addScreenHelper(board, natives, src, imports, { kind: "gpiozero", own: (bp) => objectFor(bp, ["output"]) });
  addCameraHelper(board, natives, src, imports, { kind: "gpiozero", own: (bp) => objectFor(bp, ["output"]), bus1: bus1Wired });

  // A WS2812B strip: the Pi 5 can only clock it out of the SPI MOSI pin, GPIO10.
  addPixelsHelper(board, natives, src, { mosi: "10", where: "the SPI0 MOSI pin (GPIO10)", busLine: "SPI_BUS = 0  # SPI0: enable it with dtparam=spi=on in /boot/firmware/config.txt" });

  // One smbus2 import line when a helper needs i2c_msg too.
  if (imports.has("from smbus2 import SMBus, i2c_msg")) imports.delete("from smbus2 import SMBus");
  const helperSource = src.length ? [...imports, "", ...src].join("\n").replace(/\n+$/, "\n") : "";
  return { modules: { gpiozero, "gpiozero.tones": tones, time, smbus2, serial: pyserialModule(board) }, natives, helperSource };
}
