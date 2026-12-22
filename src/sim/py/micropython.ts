// The Pico 2's MicroPython, over a SimBoard: machine.Pin, PWM, I2C,
// time_pulse_us, time, and the Vizio helper functions. Pin numbers are GP
// numbers; `board.setup.pins` maps them to board pins. A number nothing is
// wired to still works: it reads 0 and writes nothing.

import type { Level, SimBoard } from "../types";
import {
  BH1750, BME280, BNO085, DS3231, HCSR04, HT16K33, LCD1602, LD19, MAX7219, MPU6050, MPU_ADDR, addressText, servoDriverParams, PCA9685, VL53L0X, PICO_LED_GP, PICO_W_LED, ledPinNumber, boardPinFor, climateMaths, climateReading, luxReadingAt, orientationAt, int16s, rangeReading, roundTo, setupPinOf, wiredOfType, wiredOled,
} from "./common";
import { oledCtor, oledScreen } from "../oledScreens";
import { dhtDecode } from "../devices/dht22Math";
import { lcdPython, matrixPython } from "../devices/displayPython";
import { lcdTextNative, matrixRowsNative, oledTextNative, segmentTextNative } from "./displayHelpers";
import { alphaPython } from "../devices/displayPython";
import { addPinDisplays } from "./pinDisplays";
import { addScreenHelper } from "./screenHelper";
import { addCameraHelper } from "./cameraHelper";
import { rangePython } from "../devices/vl53l0xMath";
import { luxPython } from "../devices/bh1750Math";
import { orientationPython } from "../devices/bno085Math";
import { rtcSetPython, rtcTimePython } from "../devices/ds3231Math";
import { rtcNatives } from "./rtc";
import { neopixelModule } from "./pixels";
import { uartClass } from "./serialPort";
import { servoDriverNative } from "./servoDriver";
import { servoDriverPython } from "../devices/pca9685Math";
import { VIZIO_UNDERSTOOD } from "./vizio";
import {
  NONE, PyError, asByteList, asInt, asNum, asStr, bytes, cls, float, fn, instance, int, list, module, parseArgs, str,
  type Bindings, type PyValue,
} from "./eval";

// MicroPython's rp2 port values.
const IN = 0;
const OUT = 1;
const PULL_UP = 1;
const PULL_DOWN = 2;

type PinState = { mode: number; pull: number | null; latch: Level };

export const MICROPYTHON_UNDERSTOOD =
  "Pin(n, mode, pull) .value() .on() .off() .toggle(); ADC(pin) .read_u16(); PWM(pin) .freq() .duty_u16() .duty_ns(); " +
  "dht.DHT22(pin) .measure() .temperature() .humidity(); " +
  "neopixel.NeoPixel(pin, n) [i] = (r, g, b) .fill() .write(); I2C(id, sda=, scl=) .scan() .readfrom_mem() .writeto() .writeto_mem(); UART(id, baudrate, tx=, rx=) .write() .read() .readline() .any(); machine.time_pulse_us(); " +
  "time.sleep() .sleep_ms() .sleep_us() .ticks_ms(); bytes(), len(), round(), print(), help(), dir(); " +
  "names, numbers, text, True, False, None, lists, + - * / // %, comparisons" + "; " + VIZIO_UNDERSTOOD;

const eio = () => new PyError("OSError", "[Errno 5] EIO");
const enodev = () => new PyError("OSError", "[Errno 19] ENODEV");

class PinObj {
  constructor(
    readonly n: number,
    readonly st: PinState,
    readonly boardPin: string | null,
  ) {}
}
const pinObjs = new WeakMap<object, PinObj>();

export function micropythonBindings(board: SimBoard): Bindings {
  const states = new Map<number, PinState>();
  const stateOf = (n: number): PinState => {
    let s = states.get(n);
    if (!s) states.set(n, (s = { mode: IN, pull: null, latch: 0 }));
    return s;
  };
  const pullName = (p: number | null): "up" | "down" | null => (p === PULL_UP ? "up" : p === PULL_DOWN ? "down" : null);
  const sleepMs = (ms: number) => board.tick(ms);

  // ---- Pin
  const writeLevel = (p: PinObj, level: Level) => {
    p.st.latch = level;
    if (p.boardPin && p.st.mode === OUT) board.write(p.boardPin, { kind: "level", level });
  };
  const readPin = (p: PinObj): Level => {
    if (p.st.mode === OUT) return p.st.latch;
    // nothing wired: the pin sits at whatever its pull gives
    return p.boardPin ? board.read(p.boardPin, pullName(p.st.pull)) : p.st.pull === PULL_UP ? 1 : 0;
  };
  const applyMode = (p: PinObj, mode: number) => {
    p.st.mode = mode;
    if (!p.boardPin) return;
    if (mode === OUT) board.write(p.boardPin, { kind: "level", level: p.st.latch });
    else board.write(p.boardPin, { kind: "float" });
  };

  const makePin = (args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [idv, mode, pull, value] = parseArgs("Pin", args, kw, ["id", "mode", "pull", "value"], 1);
    // Pin("LED") is the on-board LED, as on the real port: GP25 on a Pico 2, the wireless chip's pin on a Pico W.
    const n = idv?.k === "str" && idv.v.toUpperCase() === "LED" ? (ledPinNumber(board.board.type) ?? PICO_LED_GP) : asInt(idv, "Pin id");
    // A program's own numbers are the RP2040's GPIOs: nothing but the name reaches the Pico W's LED.
    if (n === PICO_W_LED && idv?.k !== "str") throw new PyError("ValueError", "invalid pin");
    const st = stateOf(n);
    const p = new PinObj(n, st, boardPinFor(board, n));
    if (pull !== undefined) st.pull = pull.k === "none" ? null : asInt(pull, "pull");
    if (value !== undefined && value.k !== "none") st.latch = asInt(value, "value") ? 1 : 0;
    if (mode !== undefined && mode.k !== "none") applyMode(p, asInt(mode, "mode"));
    const set = (level: Level) => {
      writeLevel(p, level);
      return NONE;
    };
    const valueFn = (a: PyValue[]) => {
      if (a.length === 0) return int(readPin(p));
      set(asInt(a[0], "value") ? 1 : 0);
      return NONE;
    };
    const v = instance(
      "Pin",
      {
        value: (a) => valueFn(a),
        on: () => set(1),
        off: () => set(0),
        high: () => set(1),
        low: () => set(0),
        toggle: () => set(readPin(p) ? 0 : 1),
      },
      {},
      (a) => valueFn(a),
    );
    if (v.k === "obj") {
      pinObjs.set(v.o, p);
      const base = v.o.repr;
      v.o.repr =
        base ??
        (() => `Pin(${n === PICO_W_LED ? "EXT_GPIO0" : `GPIO${n}`}, mode=${st.mode === OUT ? "OUT" : "IN"}${st.pull === PULL_UP ? ", pull=PULL_UP" : st.pull === PULL_DOWN ? ", pull=PULL_DOWN" : ""})`);
    }
    return v;
  };
  const pinOf = (v: PyValue | undefined, what: string): PinObj => {
    const p = v && v.k === "obj" ? pinObjs.get(v.o) : undefined;
    if (!p) throw new PyError("TypeError", `${what}: expecting a Pin`);
    return p;
  };
  const Pin = cls("Pin", makePin, {
    IN: int(IN),
    OUT: int(OUT),
    PULL_UP: int(PULL_UP),
    PULL_DOWN: int(PULL_DOWN),
  });

  // ---- PWM
  const makePwm = (args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [pv, freqV, dutyV, nsV] = parseArgs("PWM", args, kw, ["dest", "freq", "duty_u16", "duty_ns"], 1);
    const p = pinOf(pv, "PWM");
    p.st.mode = OUT;
    let freq = 0;
    let duty = 0;
    const push = () => {
      if (p.boardPin && freq > 0) board.write(p.boardPin, { kind: "pwm", freqHz: freq, duty });
    };
    const setFreq = (hz: number) => {
      if (hz <= 0) throw new PyError("ValueError", "freq out of range");
      freq = hz;
      push();
    };
    const setDuty = (d: number) => {
      duty = Math.min(1, Math.max(0, d));
      push();
    };
    if (freqV) setFreq(asNum(freqV, "freq"));
    if (dutyV) setDuty(asInt(dutyV, "duty_u16") / 65535);
    if (nsV) setDuty((asInt(nsV, "duty_ns") * freq) / 1e9);
    return instance("PWM", {
      freq: (a) => {
        if (a.length === 0) return int(freq);
        setFreq(asNum(a[0], "freq"));
        return NONE;
      },
      duty_u16: (a) => {
        if (a.length === 0) return int(Math.round(duty * 65535));
        setDuty(asInt(a[0], "duty_u16") / 65535);
        return NONE;
      },
      duty_ns: (a) => {
        if (a.length === 0) return int(freq > 0 ? Math.round((duty * 1e9) / freq) : 0);
        setDuty((asInt(a[0], "duty_ns") * freq) / 1e9);
        return NONE;
      },
      deinit: () => {
        if (p.boardPin) board.write(p.boardPin, { kind: "float" });
        return NONE;
      },
    });
  };
  const PWM = cls("PWM", makePwm);

  // ---- I2C
  const makeI2c = (args: PyValue[], kw: Record<string, PyValue>): PyValue => {
    const [idv, sclv, sdav] = parseArgs("I2C", args, kw, ["id", "scl", "sda", "freq"], 0);
    // Pico defaults when the pins are not given: I2C0 is GP4/GP5, I2C1 is GP6/GP7.
    const id = idv ? asInt(idv, "id") : 0;
    const lineOf = (v: PyValue | undefined, dflt: number): string | null =>
      v && v.k !== "none" ? pinOf(v, "I2C").boardPin : boardPinFor(board, dflt);
    const busOf = (bp: string | null) => (bp ? board.setup.pins.find((p) => p.boardPin === bp)?.bus : undefined);
    const wired =
      busOf(lineOf(sdav, id === 1 ? 6 : 4)) === "i2c-sda" && busOf(lineOf(sclv, id === 1 ? 7 : 5)) === "i2c-scl";
    const i2cDevice = (addr: number) => {
      if (!wired) throw eio();
      return board.i2cDevice(addr);
    };
    return instance("I2C", {
      scan: () => list(wired ? board.i2cScan().sort((a, b) => a - b).map(int) : []),
      readfrom_mem: (a, k) => {
        const [addr, reg, n] = parseArgs("readfrom_mem", a, k, ["addr", "memaddr", "nbytes"], 3);
        const d = i2cDevice(asInt(addr, "addr"));
        if (!d?.i2c) throw enodev();
        return bytes(d.i2c.read(asInt(n, "nbytes"), asInt(reg, "memaddr"), board.now()).map((x) => x & 0xff));
      },
      readfrom: (a, k) => {
        const [addr, n] = parseArgs("readfrom", a, k, ["addr", "nbytes"], 2);
        const d = i2cDevice(asInt(addr, "addr"));
        if (!d?.i2c) throw enodev();
        return bytes(d.i2c.read(asInt(n, "nbytes"), undefined, board.now()).map((x) => x & 0xff));
      },
      writeto: (a, k) => {
        const [addr, buf] = parseArgs("writeto", a, k, ["addr", "buf"], 2);
        const data = asByteList(buf, "buf");
        const d = i2cDevice(asInt(addr, "addr"));
        if (!d?.i2c) throw enodev();
        d.i2c.write(data, board.now());
        return int(data.length);
      },
      writeto_mem: (a, k) => {
        const [addr, reg, buf] = parseArgs("writeto_mem", a, k, ["addr", "memaddr", "buf"], 3);
        const data = asByteList(buf, "buf");
        const d = i2cDevice(asInt(addr, "addr"));
        if (!d?.i2c) throw enodev();
        d.i2c.write([asInt(reg, "memaddr") & 0xff, ...data], board.now());
        return NONE;
      },
    });
  };
  const I2C = cls("I2C", makeI2c);

  // ---- machine and time
  const timePulseUs = fn("time_pulse_us", (a, k) => {
    const [pv, , timeout] = parseArgs("time_pulse_us", a, k, ["pin", "pulse_level", "timeout_us"], 2);
    const p = pinOf(pv, "time_pulse_us");
    const us = p.boardPin ? board.pulseIn(p.boardPin, timeout ? asInt(timeout, "timeout_us") : 1_000_000) : 0;
    // MicroPython answers -2 when no pulse starts before the timeout.
    return int(us > 0 ? us : -2);
  });
  const UART = uartClass(board, (v, what) => pinOf(v, what).boardPin, (n) => boardPinFor(board, n));
  // ADC(pin): the Pico's four analog inputs, GP26 to GP29 (or channel numbers 0 to 3). read_u16() spreads 0 to 3.3 V over 0 to 65535.
  const ADC = cls("ADC", (args, kw) => {
    const [pv] = parseArgs("ADC", args, kw, ["pin"], 1);
    const isPin = pv?.k === "obj";
    const gp = isPin ? pinOf(pv, "ADC").n : asInt(pv, "pin") >= 0 && asInt(pv, "pin") <= 3 ? asInt(pv, "pin") + 26 : asInt(pv, "pin");
    if (gp < 26 || gp > 29) throw new PyError("ValueError", "Pin doesn't have ADC capabilities");
    const bp = boardPinFor(board, gp);
    return instance("ADC", {
      read_u16: () => int(Math.floor((Math.min(Math.max(bp ? board.readAnalog(bp) : 0, 0), 3.3) / 3.3) * 65535 + 0.5)),
    });
  });
  const machine = module("machine", { Pin, PWM, I2C, ADC, UART, time_pulse_us: timePulseUs });
  // MicroPython's own dht module: DHT22(pin) .measure() asks the sensor, .temperature() and .humidity() give what it said.
  // A read sooner than the sensor's 2 s after the last one gets the last values (the device keeps that rule).
  const dht = module("dht", {
    DHT22: cls("DHT22", (args, kw) => {
      const p = pinOf(parseArgs("DHT22", args, kw, ["pin"], 1)[0], "DHT22");
      let reading = { celsius: 0, humidity: 0 };
      return instance("DHT22", {
        measure: () => {
          const frame = p.boardPin ? board.deviceOn(p.boardPin)?.device.dhtFrame?.(board.now()) : undefined;
          if (!frame) throw new PyError("OSError", "[Errno 110] ETIMEDOUT");
          const r = dhtDecode(frame);
          if (!r) throw new PyError("Exception", "checksum error");
          reading = r;
          return NONE;
        },
        temperature: () => float(reading.celsius),
        humidity: () => float(reading.humidity),
      });
    }),
  });
  // The real `neopixel` module: NeoPixel(pin, n) takes the pin as an output, like the module does.
  const neopixel = neopixelModule(board, (v) => pinOf(v, "NeoPixel").boardPin, (v) => void (pinOf(v, "NeoPixel").st.mode = OUT));

  const time = module("time", {
    sleep: fn("sleep", (a) => (sleepMs(asNum(a[0], "sleep") * 1000), NONE)),
    sleep_ms: fn("sleep_ms", (a) => (sleepMs(asNum(a[0], "sleep_ms")), NONE)),
    sleep_us: fn("sleep_us", (a) => (sleepMs(asNum(a[0], "sleep_us") / 1000), NONE)),
    ticks_ms: fn("ticks_ms", () => int(Math.floor(board.now()))),
    ticks_us: fn("ticks_us", () => int(Math.floor(board.now() * 1000))),
    ticks_diff: fn("ticks_diff", (a) => int(asInt(a[0], "ticks_diff") - asInt(a[1], "ticks_diff"))),
  });

  // ---- Vizio helpers: native here, real Python in `helperSource`
  const natives: Record<string, PyValue> = {};
  const src: string[] = [];
  const imports = new Set<string>();

  const sonars = wiredOfType(board, HCSR04).filter((d) => setupPinOf(d, "trig") && setupPinOf(d, "echo"));
  sonars.forEach((d, i) => {
    const trig = setupPinOf(d, "trig")!;
    const echo = setupPinOf(d, "echo")!;
    const name = i === 0 ? "distance_cm" : `distance_cm_${i + 1}`;
    imports.add("import time").add("import machine");
    natives[name] = fn(name, () => {
      board.write(trig.boardPin, { kind: "level", level: 0 });
      sleepMs(0.002);
      board.write(trig.boardPin, { kind: "level", level: 1 });
      sleepMs(0.01);
      board.write(trig.boardPin, { kind: "level", level: 0 });
      const us = board.pulseIn(echo.boardPin, 30000);
      return us <= 0 ? NONE : float(roundTo(us / 58, 1));
    });
    src.push(
      `def ${name}():`,
      `    # HC-SR04: a 10 us pulse on Trig, then the Echo pulse width / 58 is the distance in cm`,
      `    trig = Pin(${trig.name}, Pin.OUT)`,
      `    echo = Pin(${echo.name}, Pin.IN)`,
      `    trig.low()`,
      `    time.sleep_us(2)`,
      `    trig.high()`,
      `    time.sleep_us(10)`,
      `    trig.low()`,
      `    us = machine.time_pulse_us(echo, 1, 30000)`,
      `    if us <= 0:`,
      `        return None`,
      `    return round(us / 58, 1)`,
      "",
    );
  });

  const imu = wiredOfType(board, MPU6050)[0];
  const sda = imu && setupPinOf(imu, "sda");
  const scl = imu && setupPinOf(imu, "scl");
  if (imu && sda && scl && sda.bus === "i2c-sda" && scl.bus === "i2c-scl") {
    imports.add("import struct");
    const read = (reg: number, scale: number, digits: number): PyValue => {
      const d = board.i2cDevice(imu.device?.i2c?.address ?? MPU_ADDR);
      if (!d?.i2c) throw enodev();
      d.i2c.write([0x6b, 0], board.now()); // wake the chip
      const raw = int16s(d.i2c.read(6, reg, board.now()).map((x) => x & 0xff));
      return list(raw.map((x) => float(roundTo(x / scale, digits))));
    };
    natives.imu_accel = fn("imu_accel", () => read(0x3b, 16384, 3));
    natives.imu_gyro = fn("imu_gyro", () => read(0x43, 131, 2));
    const at = addressText(imu, MPU_ADDR);
    src.push(
      "def imu_accel():",
      `    # MPU-6050 at ${at}: wake it, read ACCEL_XOUT_H.. (6 bytes); at +/-2 g, 16384 counts is 1 g`,
      `    i2c.writeto_mem(${at}, 0x6B, b'\\x00')`,
      `    ax, ay, az = struct.unpack('>hhh', i2c.readfrom_mem(${at}, 0x3B, 6))`,
      "    return [round(ax / 16384, 3), round(ay / 16384, 3), round(az / 16384, 3)]",
      "",
      "def imu_gyro():",
      "    # GYRO_XOUT_H.. (6 bytes); at +/-250 deg/s, 131 counts is 1 deg/s",
      `    i2c.writeto_mem(${at}, 0x6B, b'\\x00')`,
      `    gx, gy, gz = struct.unpack('>hhh', i2c.readfrom_mem(${at}, 0x43, 6))`,
      "    return [round(gx / 131, 2), round(gy / 131, 2), round(gz / 131, 2)]",
      "",
    );
  }

  const wx = wiredOfType(board, BME280)[0];
  const wxSda = wx && setupPinOf(wx, "sdi");
  const wxScl = wx && setupPinOf(wx, "sck");
  if (wx && wxSda && wxScl && wxSda.bus === "i2c-sda" && wxScl.bus === "i2c-scl") {
    imports.add("import struct");
    natives.climate = fn("climate", () => {
      const c = climateReading((a) => board.i2cDevice(a)?.i2c, board.now());
      if (!c) throw enodev();
      return list(c.map(float), true);
    });
    src.push(
      "def climate():",
      "    # BME280 at 0x77 (0x76 with SDO on GND): read the trimming words, take one forced measurement, then compensate",
      "    addr = 0x77 if 0x77 in i2c.scan() else 0x76",
      "    lo = i2c.readfrom_mem(addr, 0x88, 26)",
      "    hi = i2c.readfrom_mem(addr, 0xE1, 7)",
      "    i2c.writeto_mem(addr, 0xF2, b'\\x01')  # humidity x1",
      "    i2c.writeto_mem(addr, 0xF4, b'\\x25')  # temperature x1, pressure x1, forced mode",
      "    time.sleep_ms(15)",
      "    raw = i2c.readfrom_mem(addr, 0xF7, 8)",
      ...climateMaths("    "),
      "",
    );
  }

  const lightSensor = wiredOfType(board, BH1750)[0];
  const lightSda = lightSensor && setupPinOf(lightSensor, "sda");
  const lightScl = lightSensor && setupPinOf(lightSensor, "scl");
  if (lightSensor && lightSda && lightScl && lightSda.bus === "i2c-sda" && lightScl.bus === "i2c-scl") {
    imports.add("import time");
    natives.lux = fn("lux", () => {
      const lux = luxReadingAt((a) => board.i2cDevice(a)?.i2c, board.now());
      if (lux === null) throw enodev();
      return float(lux);
    });
    src.push(
      "def lux():",
      "    # BH1750 at 0x23 (0x5C with ADDR at 0.7 x VCC or more): start a continuous measurement, wait for the first result, read it in lux",
      ...luxPython("machine", "    "),
      "",
    );
  }

  const headSensor = wiredOfType(board, BNO085)[0];
  const headSda = headSensor && setupPinOf(headSensor, "sda");
  const headScl = headSensor && setupPinOf(headSensor, "scl");
  if (headSensor && headSda && headScl && headSda.bus === "i2c-sda" && headScl.bus === "i2c-scl") {
    imports.add("import time").add("import math");
    natives.orientation = fn("orientation", () => {
      const o = orientationAt((a) => board.i2cDevice(a)?.i2c, board.now());
      if (o === null) throw enodev();
      return list(o.map((v) => float(v)), true);
    });
    src.push(
      "def orientation():",
      "    # BNO085 at 0x4A (0x4B with DI high): switch the rotation vector on, read its packet, turn the quaternion into (yaw, pitch, roll) in degrees",
      ...orientationPython("machine", "    "),
      "",
    );
  }

  const rtc = wiredOfType(board, DS3231)[0];
  const rtcSda = rtc && setupPinOf(rtc, "sda");
  const rtcScl = rtc && setupPinOf(rtc, "scl");
  if (rtc && rtcSda && rtcScl && rtcSda.bus === "i2c-sda" && rtcScl.bus === "i2c-scl") {
    Object.assign(natives, rtcNatives(board, (a) => board.i2cDevice(a)?.i2c, enodev));
    src.push(
      "def rtc_time():",
      "    # DS3231 at 0x68: read registers 00h-06h (all BCD) and make 'YYYY-MM-DD HH:MM:SS' of them",
      ...rtcTimePython("machine", "    "),
      "",
      "",
      "def rtc_set(year, month, day, hour, minute, second):",
      "    # DS3231 at 0x68: write registers 00h-06h in one go, 24-hour mode; the weekday is worked out from the date",
      ...rtcSetPython("machine", "    "),
      "",
    );
  }

  const tof = wiredOfType(board, VL53L0X)[0];
  const tofSda = tof && setupPinOf(tof, "sda");
  const tofScl = tof && setupPinOf(tof, "scl");
  if (tof && tofSda && tofScl && tofSda.bus === "i2c-sda" && tofScl.bus === "i2c-scl") {
    imports.add("import time");
    natives.range_mm = fn("range_mm", () => {
      const mm = rangeReading((a) => board.i2cDevice(a)?.i2c, board.now());
      if (mm === null) throw enodev();
      return int(mm);
    });
    src.push(
      "def range_mm():",
      "    # VL53L0X at 0x29: start one measurement, wait for it, read the distance in mm (a real sensor needs its library's start-up first)",
      ...rangePython("machine", "    "),
      "",
    );
  }

  const pca = wiredOfType(board, PCA9685)[0];
  const pcaSda = pca && setupPinOf(pca, "sda");
  const pcaScl = pca && setupPinOf(pca, "scl");
  if (pca && pcaSda && pcaScl && pcaSda.bus === "i2c-sda" && pcaScl.bus === "i2c-scl") {
    imports.add("import time");
    const servoArgs = servoDriverParams(wiredOfType(board, PCA9685));
    natives.servo_driver = servoDriverNative(board, (a) => board.i2cDevice(a)?.i2c, enodev, servoArgs.first);
    src.push(
      `def servo_driver(${servoArgs.params}):`,
      "    # a servo on output `channel` of the PCA9685 at " + (servoArgs.address === "address" ? "`address`" : "0x40") + " to `angle` degrees: 50 Hz, then the channel's ON/OFF counts",
      ...servoDriverPython("machine", "    ", true, servoArgs.address),
      "",
    );
  }

  const oled = wiredOled(board)[0];
  if (oled && setupPinOf(oled, "sda") && setupPinOf(oled, "scl")) {
    natives.oled_text = oledTextNative(oled);
    const size = oledScreen(oled.part.type);
    const screen = size.micropython;
    src.push(
      "def oled_text(line1, line2='', line3='', line4=''):",
      screen.module === "sh1106"
        ? "    # needs sh1106.py (mpremote mip install github:robert-hh/SH1106): the SH1106 is not an SSD1306"
        : "    # needs ssd1306.py from the MicroPython drivers (copy it to the board)",
      `    import ${screen.module}`,
      `    oled = ${oledCtor(oled.part.type, oled.device?.i2c?.address ?? size.address)}`,
      "    oled.fill(0)",
      `    for row, text in enumerate((line1, line2, line3, line4)${size.rows < 4 ? `[:${size.rows}]` : ""}):`,
      "        oled.text(text, 0, row * 16)",
      "    oled.show()",
      "",
    );
  }

  const lcd = wiredOfType(board, LCD1602)[0];
  if (lcd && setupPinOf(lcd, "sda") && setupPinOf(lcd, "scl")) {
    imports.add("import time");
    natives.lcd_text = lcdTextNative(lcd);
    src.push(
      "def lcd_text(line1, line2=''):",
      "    # 16x2 character LCD on its I2C backpack: no library needed",
      "    lines = [line1, line2]",
      ...lcdPython("machine", "    ", addressText(lcd, 0x27)),
      "",
    );
  }

  const matrix = wiredOfType(board, MAX7219)[0];
  const mDin = matrix && setupPinOf(matrix, "din");
  const mCs = matrix && setupPinOf(matrix, "cs");
  const mClk = matrix && setupPinOf(matrix, "clk");
  if (matrix && mDin && mCs && mClk) {
    natives.matrix_rows = matrixRowsNative(matrix);
    src.push(
      "def matrix_rows(rows):",
      "    # MAX7219 8x8 matrix: 8 numbers from 0 to 255, top row first, the left LED is the highest bit",
      `    din = Pin(${mDin.name}, Pin.OUT)`,
      `    cs = Pin(${mCs.name}, Pin.OUT)`,
      `    clk = Pin(${mClk.name}, Pin.OUT)`,
      ...matrixPython("    "),
      "",
    );
  }

  const alpha = wiredOfType(board, HT16K33)[0];
  if (alpha && setupPinOf(alpha, "sda") && setupPinOf(alpha, "scl")) {
    natives.alpha_text = segmentTextNative("alpha_text", alpha);
    src.push(
      "def alpha_text(text):",
      "    # Adafruit's quad alphanumeric backpack (HT16K33 at " + addressText(alpha, 0x70) + "): up to 4 characters, a . lights the point of the one before it; no library needed",
      ...alphaPython("machine", "    ", addressText(alpha, 0x70)),
      "",
    );
  }

  const before = src.length;
  addPinDisplays(board, natives, src, {
    open: (pins) => ({
      head: pins.map((p) => `    ${p.role} = Pin(${p.pin.name}, Pin.${p.input ? "IN" : "OUT"})`),
      indent: "    ",
      write: (pin, level) => `${pin}.value(${level})`,
      read: (role) => `${role}.value()`,
    }),
  });
  if (src.length > before) imports.add("import time");
  addScreenHelper(board, natives, src, imports, { kind: "machine" });
  addCameraHelper(board, natives, src, imports, { kind: "machine" });

  const lidar = wiredOfType(board, LD19)[0];
  const tx = lidar && setupPinOf(lidar, "tx");
  // Pico UART RX pins: UART0 on GP1/13/17, UART1 on GP5/9. Any other pin gets no helper.
  const uartId = tx ? ({ "1": 0, "13": 0, "17": 0, "5": 1, "9": 1 } as Record<string, number>)[tx.number] : undefined;
  if (lidar && tx && uartId !== undefined) {
    imports.add("from machine import UART");
    natives.lidar_points = fn("lidar_points", (a, k) => {
      const [nv] = parseArgs("lidar_points", a, k, ["n"]);
      const n = nv ? asInt(nv, "n") : 12;
      const dev = board.uartInto(tx.boardPin);
      const recs = dev?.uart?.records(n, board.now()) ?? [];
      return list(recs.map((r) => list([float(roundTo(r.angle, 1)), int(r.distanceMm)])));
    });
    src.push(
      "def lidar_points(n=12):",
      `    # LD19 sends 47-byte frames (0x54 header, 12 points each) at 230400 baud on its Tx`,
      `    uart = UART(${uartId}, baudrate=230400, rx=Pin(${tx.name}))`,
      "    points = []",
      "    skipped = 0",
      "    while len(points) < n and skipped < 2000:",
      "        # resync: find the 0x54 header, then its 0x2C length byte, then the other 45 bytes",
      "        b = uart.read(1)",
      "        if not b or b[0] != 0x54:",
      "            skipped += 1",
      "            continue",
      "        b = uart.read(1)",
      "        if not b or b[0] != 0x2C:",
      "            skipped += 1",
      "            continue",
      "        rest = uart.read(45)",
      "        if rest is None or len(rest) < 45:",
      "            skipped += 1",
      "            continue",
      "        frame = b'\\x54\\x2c' + rest",
      "        start = (frame[4] | frame[5] << 8) / 100",
      "        end = (frame[42] | frame[43] << 8) / 100",
      "        if end < start:",
      "            end += 360",
      "        step = (end - start) / 11",
      "        for i in range(12):",
      "            mm = frame[6 + i * 3] | frame[7 + i * 3] << 8",
      "            points.append([round((start + step * i) % 360, 1), mm])",
      "    return points[:n]",
      "",
    );
  }

  const helperSource = src.length ? [...imports, "", ...src].join("\n").replace(/\n+$/, "\n") : "";
  return { modules: { machine, time, neopixel, dht }, natives, helperSource };
}
