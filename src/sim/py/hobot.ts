// The RDK boards' Python (RDK X3, X3 Module, X5, S100) with Hobot.GPIO, over a
// SimBoard: GPIO setup/output/input/PWM, plus time and smbus2 and the Vizio
// helper functions. Hobot.GPIO follows RPi.GPIO's API (D-Robotics 40-pin
// Python guide, https://developer.d-robotics.cc/rdk_doc/en/Basic_Application/03_40pin_user_guide/40pin_define:
// "import Hobot.GPIO as GPIO", GPIO.setmode(GPIO.BOARD), GPIO.setup, GPIO.output,
// GPIO.input, GPIO.PWM(channel, frequency_hz) with start/ChangeDutyCycle/
// ChangeFrequency/stop, GPIO.cleanup). Channel numbers are BOARD numbers: the
// physical 40-pin header pin, which is `SetupPin.number` for the RDK boards.
// A number nothing is wired to still works: it reads 0 and writes nothing.

import { addPixelsHelper } from "./pixels";
import { pyserialModule } from "./serialPort";
import { addCameraHelper } from "./cameraHelper";
import { addScreenHelper } from "./screenHelper";
import { servoDriverNative } from "./servoDriver";
import { servoDriverPython } from "../devices/pca9685Math";
import { VIZIO_UNDERSTOOD } from "./vizio";
import { i2cBus } from "../../export/pinSetupModel";
import type { Level, SimBoard } from "../types";
import { lcdPython, matrixPython } from "../devices/displayPython";
import { lcdTextNative, matrixRowsNative, oledTextNative, segmentTextNative } from "./displayHelpers";
import { alphaPython } from "../devices/displayPython";
import { addPinDisplays } from "./pinDisplays";
import { BH1750, BNO085, BME280, DHT22, DS3231, HCSR04, HT16K33, LCD1602, MAX7219, MPU6050, MPU_ADDR, addressText, servoDriverParams, PCA9685, VL53L0X, climateMaths, climateReading, luxReadingAt, orientationAt, int16s, rangeReading, roundTo, setupPinOf, wiredOfType, wiredOled } from "./common";
import { oledScreen } from "../oledScreens";
import { dhtDecode, dhtDecodePython } from "../devices/dht22Math";
import { rangePython } from "../devices/vl53l0xMath";
import { luxPython } from "../devices/bh1750Math";
import { orientationPython } from "../devices/bno085Math";
import { rtcSetPython, rtcTimePython } from "../devices/ds3231Math";
import { rtcNatives } from "./rtc";
import {
  NONE, PyError, asInt, asNum, asStr, float, fn, instance, int, list, module, parseArgs, str,
  type Bindings, type PyValue,
} from "./eval";

export const HOBOT_UNDERSTOOD =
  "GPIO.setmode(GPIO.BOARD), GPIO.setup(pin, GPIO.OUT or GPIO.IN, initial=, pull_up_down=), GPIO.output(pin, GPIO.HIGH or GPIO.LOW), GPIO.input(pin), " +
  "GPIO.PWM(pin, hz) .start(duty) .ChangeDutyCycle(duty) .ChangeFrequency(hz) .stop(), GPIO.cleanup(), GPIO.gpio_function(pin); " +
  "serial.Serial(port, baudrate) .write() .read() .readline() .in_waiting; time.sleep(); smbus2.SMBus(bus) .write_byte_data() .read_byte_data() .read_i2c_block_data() .write_i2c_block_data(); " +
  "pixels(colours) with a WS2812B strip on header pin 19; print(), help(), dir(), round(), len(); names, numbers, text, True, False, None, lists, + - * / // %, comparisons" + "; " + VIZIO_UNDERSTOOD;

// RPi.GPIO's constant values, which Hobot.GPIO keeps.
const C = { OUT: 0, IN: 1, LOW: 0, HIGH: 1, BOARD: 10, BCM: 11, PUD_OFF: 20, PUD_DOWN: 21, PUD_UP: 22, UNKNOWN: -1 };

export function hobotBindings(board: SimBoard): Bindings {
  const pinFor = (n: number): string | null => board.setup.pins.find((p) => p.number === String(n))?.boardPin ?? null;
  /** What each output channel was last set to: input() on an output reads it back. */
  const latch = new Map<number, Level>();
  const write = (n: number, level: Level) => {
    latch.set(n, level);
    const bp = pinFor(n);
    if (bp) board.write(bp, { kind: "level", level });
  };

  // ---- GPIO
  let mode: number | null = null;
  const dirs = new Map<number, { dir: number; pull: "up" | "down" | null }>();
  const needMode = () => {
    if (mode === null)
      throw new PyError("RuntimeError", "Please set pin numbering mode using GPIO.setmode(GPIO.BOARD) or GPIO.setmode(GPIO.BCM)");
  };
  const channels = (v: PyValue | undefined): number[] =>
    v && v.k === "list" ? v.v.map((x) => asInt(x, "channel")) : [asInt(v, "channel")];
  const levelOf = (v: PyValue | undefined): Level => (asInt(v, "value") ? 1 : 0);
  const levels = (v: PyValue | undefined, n: number): Level[] =>
    v && v.k === "list" ? v.v.map(levelOf) : Array<Level>(n).fill(levelOf(v));

  const gpio = module("Hobot.GPIO", {
    BOARD: int(C.BOARD), BCM: int(C.BCM), OUT: int(C.OUT), IN: int(C.IN), HIGH: int(C.HIGH), LOW: int(C.LOW),
    PUD_UP: int(C.PUD_UP), PUD_DOWN: int(C.PUD_DOWN), PUD_OFF: int(C.PUD_OFF), UNKNOWN: int(C.UNKNOWN),
    setmode: fn("setmode", (a, k) => {
      const [m] = parseArgs("setmode", a, k, ["mode"], 1);
      const v = asInt(m, "mode");
      if (v === C.BCM)
        throw new PyError("ValueError", "Vizio's pin numbers are BOARD numbers (the physical header pin), so use GPIO.setmode(GPIO.BOARD)");
      if (v !== C.BOARD) throw new PyError("ValueError", "An invalid mode was passed to setmode()");
      mode = v;
      return NONE;
    }),
    getmode: fn("getmode", () => (mode === null ? NONE : int(mode))),
    setwarnings: fn("setwarnings", () => NONE),
    setup: fn("setup", (a, k) => {
      const [ch, direction, initial, pud] = parseArgs("setup", a, k, ["channel", "direction", "initial", "pull_up_down"], 2);
      needMode();
      const dir = asInt(direction, "direction");
      if (dir !== C.OUT && dir !== C.IN) throw new PyError("ValueError", "An invalid direction was passed to setup()");
      const list_ = channels(ch);
      const init = initial && initial.k !== "none" ? levels(initial, list_.length) : null;
      const p = pud ? asInt(pud, "pull_up_down") : C.PUD_OFF;
      if (p !== C.PUD_OFF && p !== C.PUD_UP && p !== C.PUD_DOWN) throw new PyError("ValueError", "Invalid value for pull_up_down - should be either PUD_OFF, PUD_UP or PUD_DOWN");
      list_.forEach((n, i) => {
        dirs.set(n, { dir, pull: dir === C.IN ? (p === C.PUD_UP ? "up" : p === C.PUD_DOWN ? "down" : null) : null });
        latch.delete(n);
        if (dir === C.OUT && init) write(n, init[i]);
      });
      return NONE;
    }),
    output: fn("output", (a, k) => {
      const [ch, value] = parseArgs("output", a, k, ["channel", "value"], 2);
      needMode();
      const list_ = channels(ch);
      const vals = levels(value, list_.length);
      if (vals.length !== list_.length) throw new PyError("RuntimeError", "Number of channel != number of value");
      list_.forEach((n, i) => {
        if (dirs.get(n)?.dir !== C.OUT) throw new PyError("RuntimeError", "The GPIO channel has not been set up as an OUTPUT");
        write(n, vals[i]);
      });
      return NONE;
    }),
    input: fn("input", (a, k) => {
      const [ch] = parseArgs("input", a, k, ["channel"], 1);
      needMode();
      const [n] = channels(ch);
      const d = dirs.get(n);
      if (!d) throw new PyError("RuntimeError", "You must setup() the GPIO channel first");
      if (d.dir === C.OUT) return int(latch.get(n) ?? 0);
      const bp = pinFor(n);
      // nothing wired: the pin sits at whatever its pull gives (up reads high, anything else low)
      return int(bp ? board.read(bp, d.pull) : d.pull === "up" ? 1 : 0);
    }),
    cleanup: fn("cleanup", (a, k) => {
      const [ch] = parseArgs("cleanup", a, k, ["channel"]);
      const list_ = ch && ch.k !== "none" ? channels(ch) : [...dirs.keys()];
      for (const n of list_) {
        const bp = pinFor(n);
        if (dirs.get(n)?.dir === C.OUT && bp) board.write(bp, { kind: "float" });
        dirs.delete(n);
      }
      if (!ch || ch.k === "none") mode = null;
      return NONE;
    }),
    gpio_function: fn("gpio_function", (a, k) => {
      const [ch] = parseArgs("gpio_function", a, k, ["channel"], 1);
      needMode();
      return int(dirs.get(asInt(ch, "channel"))?.dir ?? C.UNKNOWN);
    }),
    PWM: fn("PWM", (a, k) => {
      const [ch, freq] = parseArgs("PWM", a, k, ["channel", "frequency_hz"], 2);
      needMode();
      const n = asInt(ch, "channel");
      let hz = asNum(freq, "frequency_hz");
      if (hz <= 0) throw new PyError("ValueError", "frequency must be greater than 0");
      let duty = 0;
      let running = false;
      const bp = pinFor(n);
      const out = () => {
        if (bp) board.write(bp, { kind: "pwm", freqHz: hz, duty: duty / 100 });
      };
      const checkDuty = (v: PyValue | undefined) => {
        const x = asNum(v, "duty_cycle_percent");
        if (x < 0 || x > 100) throw new PyError("ValueError", "dutycycle must have a value from 0 to 100");
        return x;
      };
      return instance("PWM", {
        start: (x, y) => {
          const [d] = parseArgs("start", x, y, ["duty_cycle_percent"], 1);
          duty = checkDuty(d);
          running = true;
          out();
          return NONE;
        },
        ChangeDutyCycle: (x, y) => {
          const [d] = parseArgs("ChangeDutyCycle", x, y, ["dc"], 1);
          duty = checkDuty(d);
          if (running) out();
          return NONE;
        },
        ChangeFrequency: (x, y) => {
          const [f] = parseArgs("ChangeFrequency", x, y, ["frequency_hz"], 1);
          const v = asNum(f, "frequency_hz");
          if (v <= 0) throw new PyError("ValueError", "frequency must be greater than 0");
          hz = v;
          if (running) out();
          return NONE;
        },
        stop: () => {
          running = false;
          if (bp) board.write(bp, { kind: "level", level: 0 });
          return NONE;
        },
      });
    }),
  });

  const time = module("time", {
    sleep: fn("sleep", (a) => (board.tick(asNum(a[0], "sleep") * 1000), NONE)),
    time: fn("time", () => float(board.now() / 1000)),
    monotonic: fn("monotonic", () => float(board.now() / 1000)),
  });

  // ---- smbus2
  // The RDK I2C map gives the controller (I2C5 on pins 3 and 5, say) but no bus
  // number: the pin setup says to run `ls /dev/i2c*` to find it. So SMBus(N)
  // accepts any N when the design's SDA and SCL are on the board's I2C header
  // pins, and raises the real missing-device error when they are not.
  const onHeaderI2c = (p: { bus: string | null; number: string } | undefined, line: "sda" | "scl") =>
    !!p && p.bus === `i2c-${line}` && i2cBus(board.board.type, p.number)?.line === line;
  const i2cWired = () =>
    board.setup.pins.some((p) => onHeaderI2c(p, "sda")) && board.setup.pins.some((p) => onHeaderI2c(p, "scl"));
  const device = (addr: PyValue | undefined) => {
    const d = board.i2cDevice(asInt(addr, "address"));
    if (!d?.i2c) throw new PyError("OSError", "[Errno 121] Remote I/O error");
    return d.i2c;
  };
  const smbus2 = module("smbus2", {
    SMBus: fn("SMBus", (a, k) => {
      const [busV] = parseArgs("SMBus", a, k, ["bus"], 1);
      const busN = asInt(busV, "bus");
      if (!i2cWired()) throw new PyError("FileNotFoundError", `[Errno 2] No such file or directory: '/dev/i2c-${busN}'`);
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

  wiredOfType(board, HCSR04).forEach((d, i) => {
    const trig = setupPinOf(d, "trig");
    const echo = setupPinOf(d, "echo");
    if (!trig || !echo || trig.mode !== "output" || echo.mode !== "input") return;
    const name = i === 0 ? "distance_cm" : `distance_cm_${i + 1}`;
    imports.add("import time");
    natives[name] = fn(name, () => {
      board.write(trig.boardPin, { kind: "level", level: 0 });
      board.tick(0.002);
      board.write(trig.boardPin, { kind: "level", level: 1 });
      board.tick(0.01);
      board.write(trig.boardPin, { kind: "level", level: 0 });
      const us = board.pulseIn(echo.boardPin, 30000);
      return us <= 0 ? NONE : float(roundTo(us / 58, 1));
    });
    src.push(
      `def ${name}():`,
      `    # HC-SR04: a 10 us pulse on Trig, then the Echo pulse width / 58 is the distance in cm`,
      `    GPIO.output(${trig.name}, GPIO.LOW)`,
      `    time.sleep(0.000002)`,
      `    GPIO.output(${trig.name}, GPIO.HIGH)`,
      `    time.sleep(0.00001)`,
      `    GPIO.output(${trig.name}, GPIO.LOW)`,
      `    deadline = time.time() + 0.03`,
      `    while GPIO.input(${echo.name}) == GPIO.LOW:`,
      `        if time.time() > deadline:`,
      `            return None`,
      `    rise = time.time()`,
      `    while GPIO.input(${echo.name}) == GPIO.HIGH:`,
      `        if time.time() > deadline:`,
      `            return None`,
      `    return round((time.time() - rise) * 1e6 / 58, 1)`,
      "",
    );
  });

  const onI2c = (d: ReturnType<typeof wiredOfType>[number]) =>
    onHeaderI2c(setupPinOf(d, "sda"), "sda") && onHeaderI2c(setupPinOf(d, "scl"), "scl");

  const imu = wiredOfType(board, MPU6050)[0];
  if (imu && onI2c(imu)) {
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
      `    # MPU-6050 at ${at}: wake it, read ACCEL_XOUT_H.. (6 bytes); at +/-2 g, 16384 counts is 1 g`,
      "    with SMBus(I2C_BUS) as bus:",
      `        bus.write_byte_data(${at}, 0x6B, 0)`,
      `        ax, ay, az = struct.unpack('>hhh', bytes(bus.read_i2c_block_data(${at}, 0x3B, 6)))`,
      "    return [round(ax / 16384, 3), round(ay / 16384, 3), round(az / 16384, 3)]",
      "",
      "def imu_gyro():",
      "    # GYRO_XOUT_H.. (6 bytes); at +/-250 deg/s, 131 counts is 1 deg/s",
      "    with SMBus(I2C_BUS) as bus:",
      `        bus.write_byte_data(${at}, 0x6B, 0)`,
      `        gx, gy, gz = struct.unpack('>hhh', bytes(bus.read_i2c_block_data(${at}, 0x43, 6)))`,
      "    return [round(gx / 131, 2), round(gy / 131, 2), round(gz / 131, 2)]",
      "",
    );
  }

  const wx = wiredOfType(board, BME280)[0];
  if (wx && onHeaderI2c(setupPinOf(wx, "sdi"), "sda") && onHeaderI2c(setupPinOf(wx, "sck"), "scl")) {
    imports.add("import struct").add("from smbus2 import SMBus");
    natives.climate = fn("climate", () => {
      const c = climateReading((a) => board.i2cDevice(a)?.i2c, board.now());
      if (!c) throw new PyError("OSError", "[Errno 121] Remote I/O error");
      return list(c.map(float), true);
    });
    src.push(
      "def climate():",
      "    # BME280 at 0x77 (0x76 with SDO on GND): read the trimming words, take one forced measurement, then compensate",
      "    with SMBus(I2C_BUS) as bus:",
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
  if (lightSensor && onI2c(lightSensor)) {
    imports.add("import time").add("from smbus2 import SMBus");
    natives.lux = fn("lux", () => {
      const lux = luxReadingAt((a) => board.i2cDevice(a)?.i2c, board.now());
      if (lux === null) throw new PyError("OSError", "[Errno 121] Remote I/O error");
      return float(lux);
    });
    src.push(
      "def lux():",
      "    # BH1750 at 0x23 (0x5C with ADDR at 0.7 x VCC or more): start a continuous measurement, wait for the first result, read it in lux",
      "    with SMBus(I2C_BUS) as bus:",
      ...luxPython("smbus", "        "),
      "",
    );
  }

  const headSensor = wiredOfType(board, BNO085)[0];
  if (headSensor && onI2c(headSensor)) {
    imports.add("import time").add("import math").add("from smbus2 import SMBus, i2c_msg");
    natives.orientation = fn("orientation", () => {
      const o = orientationAt((a) => board.i2cDevice(a)?.i2c, board.now());
      if (o === null) throw new PyError("OSError", "[Errno 121] Remote I/O error");
      return list(o.map((v) => float(v)), true);
    });
    src.push(
      "def orientation():",
      "    # BNO085 at 0x4A (0x4B with DI high): switch the rotation vector on, read its packet, turn the quaternion into (yaw, pitch, roll) in degrees",
      "    # (it takes no register byte before a read, so the reads are plain i2c_rdwr messages)",
      "    with SMBus(I2C_BUS) as bus:",
      ...orientationPython("smbus", "        "),
      "",
    );
  }

  const rtc = wiredOfType(board, DS3231)[0];
  if (rtc && onI2c(rtc)) {
    imports.add("from smbus2 import SMBus");
    Object.assign(natives, rtcNatives(board, (a) => board.i2cDevice(a)?.i2c, () => new PyError("OSError", "[Errno 121] Remote I/O error")));
    src.push(
      "def rtc_time():",
      "    # DS3231 at 0x68: read registers 00h-06h (all BCD) and make 'YYYY-MM-DD HH:MM:SS' of them",
      "    with SMBus(I2C_BUS) as bus:",
      ...rtcTimePython("smbus", "        "),
      "",
      "",
      "def rtc_set(year, month, day, hour, minute, second):",
      "    # DS3231 at 0x68: write registers 00h-06h in one go, 24-hour mode; the weekday is worked out from the date",
      "    with SMBus(I2C_BUS) as bus:",
      ...rtcSetPython("smbus", "        "),
      "",
    );
  }

  const tof = wiredOfType(board, VL53L0X)[0];
  if (tof && onI2c(tof)) {
    imports.add("import time").add("from smbus2 import SMBus");
    natives.range_mm = fn("range_mm", () => {
      const mm = rangeReading((a) => board.i2cDevice(a)?.i2c, board.now());
      if (mm === null) throw new PyError("OSError", "[Errno 121] Remote I/O error");
      return int(mm);
    });
    src.push(
      "def range_mm():",
      "    # VL53L0X at 0x29: start one measurement, wait for it, read the distance in mm (a real sensor needs its library's start-up first)",
      "    with SMBus(I2C_BUS) as bus:",
      ...rangePython("smbus", "        "),
      "",
    );
  }

  const dht = wiredOfType(board, DHT22)[0];
  const dhtData = dht && setupPinOf(dht, "data");
  if (dht && dhtData) {
    imports.add("import time");
    natives.dht_read = fn("dht_read", () => {
      const frame = dht.device?.dhtFrame?.(board.now());
      const r = frame && dhtDecode(frame);
      if (!r) throw new PyError("OSError", frame ? "DHT22 checksum error" : "the DHT22 did not answer");
      return list([float(r.celsius), float(r.humidity)], true);
    });
    src.push(
      "def dht_read():",
      `    # DHT22 on header pin ${dhtData.number}, timed in Python: pull the line low for 2 ms, let go, then note when it changes level (Python is slow, so a read can fail: wait 2 s and try again)`,
      `    GPIO.setup(${dhtData.name}, GPIO.OUT)`,
      `    GPIO.output(${dhtData.name}, GPIO.LOW)`,
      "    time.sleep(0.002)",
      `    GPIO.output(${dhtData.name}, GPIO.HIGH)`,
      `    GPIO.setup(${dhtData.name}, GPIO.IN)`,
      "    changes = []",
      `    last = GPIO.input(${dhtData.name})`,
      "    start = now = time.perf_counter()",
      "    while now - start < 0.01:",
      `        level = GPIO.input(${dhtData.name})`,
      "        now = time.perf_counter()",
      "        if level != last:",
      "            changes.append((now, level))",
      "            last = level",
      "    # each of the 40 bits is a low of about 50 us, then a high: about 26 us is a 0, about 70 us is a 1",
      "    highs = [changes[i + 1][0] - changes[i][0] for i in range(len(changes) - 1) if changes[i][1] == 1]",
      "    if len(highs) < 40:",
      "        raise OSError('the DHT22 did not answer')",
      "    bits = [1 if h > 0.00005 else 0 for h in highs[-40:]]",
      "    data = bytes(sum(b << (7 - j) for j, b in enumerate(bits[i:i + 8])) for i in range(0, 40, 8))",
      ...dhtDecodePython("    "),
      "",
    );
  }

  const oled = wiredOled(board)[0];
  if (oled && onI2c(oled)) {
    natives.oled_text = oledTextNative(oled);
    const screen = oledScreen(oled.part.type);
    src.push(
      "def oled_text(line1, line2='', line3='', line4=''):",
      "    # needs a driver library, for example: pip install luma.oled",
      "    from luma.core.interface.serial import i2c",
      "    from luma.core.render import canvas",
      `    from luma.oled.device import ${screen.luma.cls}`,
      `    oled = ${screen.luma.cls}(i2c(port=I2C_BUS, address=${addressText(oled, 0x3c)})${screen.luma.size})`,
      "    with canvas(oled) as draw:",
      `        for row, text in enumerate([line1, line2, line3, line4]${screen.rows < 4 ? `[:${screen.rows}]` : ""}):`,
      "            draw.text((0, row * 16), text, fill='white')",
      "",
    );
  }

  const lcd = wiredOfType(board, LCD1602)[0];
  if (lcd && onI2c(lcd)) {
    imports.add("import time").add("from smbus2 import SMBus");
    natives.lcd_text = lcdTextNative(lcd);
    src.push(
      "def lcd_text(line1, line2=''):",
      "    # 16x2 character LCD on its I2C backpack: no library beyond smbus2",
      "    lines = [line1, line2]",
      "    with SMBus(I2C_BUS) as bus:",
      ...lcdPython("smbus", "        ", addressText(lcd, 0x27)),
      "",
    );
  }

  // The matrix's three wires (R177): channels the setup code made outputs, or (behind a level shifter,
  // where the setup code leaves the mode to the part on the far side) ones the helper sets up itself.
  const matrix = wiredOfType(board, MAX7219)[0];
  const mPins = (["din", "cs", "clk"] as const).map((pin) => {
    const p = matrix && setupPinOf(matrix, pin);
    return p ? { pin, name: p.name, ready: p.mode === "output" } : null;
  });
  if (matrix && mPins.every((p) => p !== null)) {
    const pins = mPins.filter((p) => p !== null);
    const name = (pin: "din" | "cs" | "clk") => pins.find((p) => p.pin === pin)!.name;
    natives.matrix_rows = matrixRowsNative(matrix);
    src.push(
      "def matrix_rows(rows):",
      "    # MAX7219 8x8 matrix: 8 numbers from 0 to 255, top row first, the left LED is the highest bit",
      ...pins.filter((p) => !p.ready).map((p) => `    GPIO.setup(${p.name}, GPIO.OUT)`),
      ...matrixPython("    ", (pin, level) => `GPIO.output(${name(pin)}, ${level})`),
      "",
    );
  }

  const alpha = wiredOfType(board, HT16K33)[0];
  if (alpha && onI2c(alpha)) {
    imports.add("from smbus2 import SMBus");
    natives.alpha_text = segmentTextNative("alpha_text", alpha);
    src.push(
      "def alpha_text(text):",
      "    # Adafruit's quad alphanumeric backpack (HT16K33 at " + addressText(alpha, 0x70) + "): up to 4 characters, a . lights the point of the one before it; no library beyond smbus2",
      "    with SMBus(I2C_BUS) as bus:",
      ...alphaPython("smbus", "        ", addressText(alpha, 0x70)),
      "",
    );
  }

  // The TM1637, the 8-digit MAX7219 and the e-paper: channels the setup code made, or ones the helper sets up itself.
  const beforeDisplays = src.length;
  addPinDisplays(board, natives, src, {
    open: (pins) => ({
      head: pins.filter((p) => p.pin.mode !== (p.input ? "input" : "output")).map((p) => `    GPIO.setup(${p.pin.name}, GPIO.${p.input ? "IN" : "OUT"})`),
      indent: "    ",
      write: (pin, level) => `GPIO.output(${pins.find((p) => p.role === pin)!.pin.name}, ${level})`,
      read: (role) => `GPIO.input(${pins.find((p) => p.role === role)!.pin.name})`,
    }),
  });
  if (src.length > beforeDisplays) imports.add("import time");
  addScreenHelper(board, natives, src, imports, { kind: "hobot", ready: (bp) => board.setup.pins.find((x) => x.boardPin === bp)?.mode === "output" });
  addCameraHelper(board, natives, src, imports, { kind: "hobot", ready: (bp) => board.setup.pins.find((x) => x.boardPin === bp)?.mode === "output", i2c: i2cWired });

  const pca = wiredOfType(board, PCA9685)[0];
  if (pca && onI2c(pca)) {
    imports.add("import time").add("from smbus2 import SMBus");
    const servoArgs = servoDriverParams(wiredOfType(board, PCA9685));
    natives.servo_driver = servoDriverNative(board, (a) => board.i2cDevice(a)?.i2c, () => new PyError("OSError", "[Errno 121] Remote I/O error"), servoArgs.first);
    src.push(
      `def servo_driver(${servoArgs.params}):`,
      "    # a servo on output `channel` of the PCA9685 at " + (servoArgs.address === "address" ? "`address`" : "0x40") + " to `angle` degrees: 50 Hz, then the channel's ON/OFF counts",
      "    with SMBus(I2C_BUS) as bus:",
      ...servoDriverPython("smbus", "        ", true, servoArgs.address),
      "",
    );
  }

  if (natives.imu_accel || natives.oled_text || natives.lcd_text || natives.climate || natives.lux || natives.orientation || natives.rtc_time || natives.servo_driver || natives.range_mm || natives.camera_capture)
    src.unshift("I2C_BUS = 5  # the bus number `ls /dev/i2c*` shows for the I2C controller named in the notes above", "");
  // A WS2812B strip: Hobot.GPIO has no NeoPixel driver, so the helper clocks the strip out of the SPI MOSI pin (header pin 19).
  addPixelsHelper(board, natives, src, { mosi: "19", where: "the SPI MOSI pin (header pin 19)", busLine: "SPI_BUS = 0  # the N of /dev/spidevN.0 for header pins 19, 21, 23 and 24: run ls /dev/spidev* to see it" });

  // One smbus2 import line when a helper needs i2c_msg too.
  if (imports.has("from smbus2 import SMBus, i2c_msg")) imports.delete("from smbus2 import SMBus");
  const helperSource = src.length ? [...imports, "", ...src].join("\n").replace(/\n+$/, "\n") : "";
  return { modules: { "Hobot.GPIO": gpio, time, smbus2, serial: pyserialModule(board) }, natives, helperSource };
}
