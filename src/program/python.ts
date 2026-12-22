// The starter program in Python, in the three forms the boards take:
// MicroPython (`machine`), gpiozero, and Hobot.GPIO. Like cpp.ts it spells a
// ProgramPlan. What a chip's bytes mean comes from the same generators the
// console's helpers use (src/sim/devices/*Math.ts), with their comments left
// out: this program's own comments follow the interface's language.

import { hexAddress } from "../parts/i2c";
import { pyString } from "../export/codeText";
import type { CodeLanguage } from "../export/pinSetupModel";
import { luxPython } from "../sim/devices/bh1750Math";
import { gaugePython } from "../sim/devices/max17048Math";
import { pdPython } from "../sim/devices/husb238Math";
import { orientationPython } from "../sim/devices/bno085Math";
import { CALIB_HIGH, CALIB_HIGH_LENGTH, CALIB_LOW, CALIB_LOW_LENGTH, CLIMATE_ADDRESSES, FORCED_CTRL_HUM, FORCED_CTRL_MEAS } from "../sim/devices/bme280Math";
import { alphaPython, digits8Python, epaperPython, lcdPython, matrixPython, tm1637Python } from "../sim/devices/displayPython";
import { DS3231_ADDRESS, DS3231_STATUS, rtcTimePython } from "../sim/devices/ds3231Math";
import { GPS_BAUD } from "../sim/devices/nmeaMath";
import { servoDriverPython } from "../sim/devices/pca9685Math";
import { PIXELS_SPI_PY } from "../sim/devices/pixelPython";
import { STEPS_PER_DETENT, quadratureTableText } from "../sim/devices/quadratureMath";
import { STS_BAUD } from "../sim/devices/sts3215";
import { VL53L0X_NO_TARGET } from "../sim/devices/vl53l0xMath";
import { climateMaths } from "../sim/py/common";
import { oledCtor, oledScreen } from "../sim/oledScreens";
import { BT_BAUD, ECHO_TIMEOUT_US, LCD_ADDRESS, SERVO_MAX_US, SERVO_MIN_US } from "../sim/sketchText";
import { SCREEN_BACKGROUND, SCREEN_INK, SCREEN_SPECS, TEXT_SIZE } from "../sim/devices/screenMath";
import { ARDUCAM_SPI_HZ, arducamPython } from "../sim/devices/arducamCode";
import { linuxChipSelect, screenPython, screenSpiHz } from "../sim/devices/screenCode";
import type { Library, Written } from "./cpp";
import type { Job, JobOf, Pin, ProgramPlan, SerialPort } from "./plan";
import { BEEP_HZ, MOTOR_MS, MOTOR_PERCENT, PIXEL_LEVEL, SERVO_PATH, STEP_COUNT, STEP_HALF_MS, jobsOf, movesThings, namer, onceEach, pieces, plain } from "./words";
import type { Words } from "./words";

const hex = (v: number) => `0x${v.toString(16).toUpperCase().padStart(2, "0")}`;
const hex4 = (v: number) => `0x${v.toString(16).toUpperCase().padStart(4, "0")}`;
const indent = (lines: readonly string[], pad = "    ") => lines.map((l) => (l ? pad + l : l));
/** A shared source's lines without their English comments (none of those lines holds a # in a string). */
const bare = (lines: readonly string[]): string[] => lines.map((l) => l.replace(/\s*#.*$/, "")).filter((l) => l.trim() !== "");

/** How one form of Python spells a pin. */
type Pins = {
  /** Lines that make a pin an output resting at a level. */
  output(name: string, obj: string, high: boolean): string[];
  input(name: string, obj: string, pull: "up" | null): string[];
  set(name: string, obj: string, level: string): string;
  /** An expression true while the pin is LOW. */
  isLow(name: string, obj: string, pulled: boolean): string;
  isHigh(name: string, obj: string, pulled: boolean): string;
  /** An expression for the level, 0 or 1. */
  level(name: string, obj: string, pulled: boolean): string;
};

export function writePython(plan: ProgramPlan, w: Words, language: Exclude<CodeLanguage, "arduino">): Written {
  const { t } = w;
  const micro = language === "micropython";
  const zero = language === "gpiozero";
  const hobot = language === "hobot";
  const named = namer();
  for (const taken of ["time", "struct", "bus", "i2c", "serial", "board", "dht", "wait", "turn", "spidev"]) named(taken);

  const imports = new Set<string>(["import time"]);
  const fromModule = new Set<string>(); // names from machine, or from gpiozero
  const libraries: Library[] = [];
  const constants = new Map<string, Pin>();
  const extras: string[] = []; // constants that aren't pins
  const modes: string[] = [];
  const starts: string[] = [];
  const tries: string[] = [];
  const helpers: string[][] = [];
  const functions: string[][] = [];
  const loop: string[] = [];
  const polls: string[] = [];
  const pulled = new Set<string>();

  const note = (text: string) => `# ${plain(text)}`;
  const pin = (p: Pin): string => {
    constants.set(p.sp.name, p);
    return p.sp.name;
  };
  const library = (name: string, how: string) => {
    if (!libraries.some((l) => l.name === name)) libraries.push({ name, how });
  };
  const needPip = (name: string, pkg = name) => library(name, t.pip(pkg));
  const help = (first: string, make: () => string[]) => {
    if (!helpers.some((h) => h.includes(first))) helpers.push(make());
  };

  const pins: Pins = micro
    ? {
        output: (name, obj, high) => [`${obj} = Pin(${name}, Pin.OUT, value=${high ? 1 : 0})`],
        input: (name, obj, pull) => [`${obj} = Pin(${name}, Pin.IN${pull === "up" ? ", Pin.PULL_UP" : ""})`],
        set: (_n, obj, level) => `${obj}.value(${level})`,
        isLow: (_n, obj) => `${obj}.value() == 0`,
        isHigh: (_n, obj) => `${obj}.value() == 1`,
        level: (_n, obj) => `${obj}.value()`,
      }
    : zero
      ? {
          output: (name, obj, high) => [`${obj} = OutputDevice(${name}, initial_value=${high ? "True" : "False"})`],
          input: (name, obj, pull) => [pull === "up" ? `${obj} = DigitalInputDevice(${name}, pull_up=True)` : `${obj} = DigitalInputDevice(${name}, pull_up=None, active_state=True)`],
          set: (_n, obj, level) => `${obj}.value = ${level}`,
          // With pull_up=True gpiozero calls a pin active while it is LOW.
          isLow: (_n, obj, up) => (up ? `${obj}.is_active` : `not ${obj}.is_active`),
          isHigh: (_n, obj, up) => (up ? `not ${obj}.is_active` : `${obj}.is_active`),
          level: (_n, obj, up) => (up ? `1 - ${obj}.value` : `${obj}.value`),
        }
      : {
          output: (name, _o, high) => [`GPIO.setup(${name}, GPIO.OUT, initial=${high ? "GPIO.HIGH" : "GPIO.LOW"})`],
          input: (name) => [`GPIO.setup(${name}, GPIO.IN)`],
          set: (name, _o, level) => `GPIO.output(${name}, ${level})`,
          isLow: (name) => `GPIO.input(${name}) == GPIO.LOW`,
          isHigh: (name) => `GPIO.input(${name}) == GPIO.HIGH`,
          level: (name) => `GPIO.input(${name})`,
        };
  const objOf = (p: Pin) => p.sp.name.toLowerCase();
  const output = (p: Pin, high = false): void => {
    if (micro) fromModule.add("Pin");
    if (zero) fromModule.add("OutputDevice");
    const lines = pins.output(pin(p), objOf(p), high);
    if (!modes.includes(lines[0])) modes.push(...lines);
  };
  const input = (p: Pin, pull: "up" | null = null): void => {
    if (micro) fromModule.add("Pin");
    if (zero) fromModule.add("DigitalInputDevice");
    if (pull) pulled.add(p.sp.name);
    modes.push(...pins.input(pin(p), objOf(p), pull));
  };
  const set = (p: Pin, level: 0 | 1 | string): string => pins.set(pin(p), objOf(p), String(level));
  const isLow = (p: Pin): string => pins.isLow(pin(p), objOf(p), pulled.has(p.sp.name));
  const isHigh = (p: Pin): string => pins.isHigh(pin(p), objOf(p), pulled.has(p.sp.name));
  const level = (p: Pin): string => pins.level(pin(p), objOf(p), pulled.has(p.sp.name));

  /** `print("HC-SR04:", 12.3, "cm")`. */
  const say = (label: string, message: string, ...values: string[]): string => {
    const said = pieces(message).filter((x) => typeof x === "number" || x.trim());
    return `print(${[pyString(t.lead(label)), ...said.map((x) => (typeof x === "number" ? values[x] : pyString(x.trim())))].join(", ")})`;
  };
  const fresh = onceEach([t.externalPull]);
  const fn = (head: string, comments: string[], body: string[]) => functions.push([`def ${head}:`, ...indent([...comments.filter(fresh).map(note), ...body])]);
  /** A reading that a missing part ends with an OSError. */
  const orSilent = (body: string[], label: string, message = t.noAnswer, error = "OSError"): string[] => ["try:", ...indent(body), `except ${error}:`, ...indent([say(label, message)])];

  // ---- the buses
  const onBus = plan.bus && plan.jobs.some((j) => ["imu", "climate", "lux", "fuel", "pd", "orientation", "tof", "clock", "oled", "lcd", "alpha", "servoDriver", "spicam"].includes(j.kind));
  const api = micro ? "machine" : "smbus";
  if (plan.bus && onBus) {
    if (micro) {
      fromModule.add("Pin").add("I2C");
      starts.push(`i2c = I2C(${plan.bus.bus}, sda=Pin(${pin(plan.bus.sda)}), scl=Pin(${pin(plan.bus.scl)}))`);
    } else {
      extras.push(note(t.i2cFixed(plan.bus.sda.def.label, plan.bus.scl.def.label)));
      const controller = plan.bus.controller ?? "";
      extras.push(`I2C_BUS = ${plan.bus.bus ?? Number(/\d+$/.exec(controller)?.[0] ?? 0)}${hobot ? `  ${note(t.i2cBusLook(controller))}` : ""}`);
      if (plan.jobs.some((j) => ["imu", "climate", "lux", "fuel", "pd", "orientation", "clock", "lcd", "alpha", "servoDriver", "spicam"].includes(j.kind))) {
        imports.add("from smbus2 import SMBus");
        needPip("smbus2");
        starts.push("try:", "    bus = SMBus(I2C_BUS)", "except OSError:", `    raise SystemExit(${pyString(t.i2cClosed)})`);
      }
    }
  }
  const readMem = (address: string, reg: string, count: number) => (micro ? `i2c.readfrom_mem(${address}, ${reg}, ${count})` : `bytes(bus.read_i2c_block_data(${address}, ${reg}, ${count}))`);
  const writeMem = (address: string, reg: string, value: string) => (micro ? `i2c.writeto_mem(${address}, ${reg}, bytes([${value}]))` : `bus.write_byte_data(${address}, ${reg}, ${value})`);

  const openPort = (n: string, port: SerialPort, baud: number, rx: Pin, tx: Pin | null, timeoutMs: number): void => {
    if (port.kind === "pico") {
      fromModule.add("Pin").add("UART");
      starts.push(`${n} = UART(${port.uart}, baudrate=${baud}, ${tx ? `tx=Pin(${pin(tx)}), ` : ""}rx=Pin(${pin(rx)}), timeout=${timeoutMs})`);
    } else if (port.kind === "device") {
      imports.add("import serial");
      needPip("pyserial");
      extras.push(note(port.overlay ? t.serialOverlay(port.overlay, port.path) : t.serialLook(port.path)));
      const device = `${n.toUpperCase()}_PORT`;
      extras.push(`${device} = "${port.path}"`);
      starts.push("try:", `    ${n} = serial.Serial(${device}, ${baud}, timeout=${timeoutMs / 1000})`, "except OSError:", `    raise SystemExit(${pyString(t.portClosed(device))})`);
    }
  };
  const drop = (n: string) => (micro ? [`while ${n}.any():`, `    ${n}.read()`] : [`${n}.reset_input_buffer()`]);

  // ---- part power, for a motor: short on and off times any pin can make
  const period = micro ? 0.002 : 0.01;
  const needPulse = () =>
    help("def pulse_pin(write, percent, seconds):", () => [
      "def pulse_pin(write, percent, seconds):",
      ...indent([
        note(t.pulsePin),
        `period = ${period}`,
        "try:",
        "    for _ in range(int(seconds / period)):",
        "        write(1)",
        "        time.sleep(period * percent / 100)",
        "        write(0)",
        "        time.sleep(period * (100 - percent) / 100)",
        "finally:",
        "    write(0)",
      ]),
    ]);
  const needTable = () => {
    const table = `ENCODER_TABLE = (${quadratureTableText()})`;
    if (!extras.includes(table)) extras.push(note(t.quadrature), table);
  };
  /** A pin as a function that takes a level, for pulse_pin. */
  const writer = (p: Pin) => (micro ? `${objOf(p)}.value` : zero ? `lambda on: ${objOf(p)}.on() if on else ${objOf(p)}.off()` : `lambda on: GPIO.output(${pin(p)}, on)`);

  const write: { [K in Job["kind"]]: (j: JobOf<K>, label: string) => void } = {
    distance(j, label) {
      if (zero) {
        // Its readings are timed from the pin's own edges, which polling in Python is too slow for.
        const n = named("distance_sensor");
        fromModule.add("DistanceSensor");
        starts.push(
          `${n} = DistanceSensor(echo=${pin(j.echo)}, trigger=${pin(j.trig)}, max_distance=4, queue_len=1, partial=True)`,
          `time.sleep(0.2)  ${note(t.firstPing)}`,
        );
        const g = named("read_distance");
        fn(`${g}()`, [t.distanceSensor], [
          `cm = ${n}.distance * 100`,
          "if 0 < cm < 400:",
          ...indent([say(label, t.cm, "round(cm, 1)")]),
          "else:",
          ...indent([say(label, t.noEcho)]),
        ]);
        loop.push(`${g}()`);
        return;
      }
      output(j.trig);
      input(j.echo);
      const f = named("read_distance");
      if (micro) {
        imports.add("from machine import time_pulse_us");
        fn(`${f}()`, [t.distance], [
          set(j.trig, 1),
          "time.sleep_us(10)",
          set(j.trig, 0),
          `us = time_pulse_us(${objOf(j.echo)}, 1, ${ECHO_TIMEOUT_US})`,
          "if us < 0:",
          ...indent([say(label, t.noEcho)]),
          "else:",
          ...indent([say(label, t.cm, "round(us / 58, 1)")]),
        ]);
      } else {
        fn(`${f}()`, [t.distance], [
          set(j.trig, 1),
          "time.sleep(0.00001)",
          set(j.trig, 0),
          `give_up = time.perf_counter() + ${ECHO_TIMEOUT_US / 1e6}`,
          "start = end = time.perf_counter()",
          `while ${isLow(j.echo)} and start < give_up:`,
          "    start = time.perf_counter()",
          `while ${isHigh(j.echo)} and end < give_up:`,
          "    end = time.perf_counter()",
          "if start >= give_up or end >= give_up:",
          ...indent([say(label, t.noEcho)]),
          "else:",
          ...indent([say(label, t.cm, "round((end - start) * 1000000 / 58, 1)")]),
        ]);
      }
      loop.push(`${f}()`);
    },
    level(j, label) {
      input(j.pin, j.pull === "up" ? "up" : null);
      const f = named({ button: "read_button", line: "read_line", obstacle: "read_obstacle", motion: "read_motion" }[j.what]);
      fn(`${f}()`, [...(j.pull === "external" ? [t.externalPull] : []), ...(j.what === "line" ? [t.trimmer] : [])], [
        say(label, "{0}", isLow(j.pin).startsWith("not ") ? `${pyString(t.state[j.high])} if ${isHigh(j.pin)} else ${pyString(t.state[j.low])}` : `${pyString(t.state[j.low])} if ${isLow(j.pin)} else ${pyString(t.state[j.high])}`),
      ]);
      loop.push(`${f}()`);
    },
    analog(j, label) {
      // MicroPython only: the plan leaves analog parts out on the Linux boards.
      fromModule.add("ADC").add("Pin");
      starts.push(`${objOf(j.pin)} = ADC(Pin(${pin(j.pin)}))`);
      const f = named({ light: "read_light", soil: "read_soil", pot: "read_knob", line: "read_line_amount" }[j.what]);
      fn(`${f}()`, [t.analogTop(65535)], [say(label, t.analog(65535), `${objOf(j.pin)}.read_u16()`)]);
      loop.push(`${f}()`);
    },
    joystick(j, label) {
      const f = named("read_joystick");
      const values: string[] = [];
      for (const [p, m] of [[j.x, t.joystickX], [j.y, t.joystickY]] as const) {
        if (!p) continue;
        fromModule.add("ADC").add("Pin");
        starts.push(`${objOf(p)} = ADC(Pin(${pin(p)}))`);
        values.push(pyString(m.replace("{0}", "").trim()), `${objOf(p)}.read_u16()`);
      }
      if (j.sw) {
        input(j.sw, hobot ? null : "up");
        values.push(`${pyString(t.state.pressed)} if ${isLow(j.sw)} else ${pyString(t.state.released)}`);
      }
      fn(`${f}()`, [...(j.x || j.y ? [t.analogTop(65535)] : []), ...(j.sw ? [t.pressSwitch] : []), ...(j.sw && hobot ? [t.externalPull] : [])], [`print(${[pyString(t.lead(label)), ...values].join(", ")})`]);
      loop.push(`${f}()`);
    },
    encoder(j, label) {
      const f = named("read_knob_turns");
      const press = j.sw ? `${pyString(t.state.pressed)} if ${"%"} else ${pyString(t.state.released)}` : "";
      const pressed = () => {
        if (!j.sw) return [];
        input(j.sw, hobot ? null : "up");
        return [press.replace("%", isLow(j.sw))];
      };
      const notes = [...(j.sw ? [t.pressSwitch] : []), ...(j.sw && hobot ? [t.externalPull] : [])];
      const message = j.sw ? `${t.position} {1}` : t.position;
      if (zero) {
        fromModule.add("RotaryEncoder");
        const n = named("knob");
        modes.push(`${n} = RotaryEncoder(${pin(j.clk)}, ${pin(j.dt)}, max_steps=0)`);
        fn(`${f}()`, notes, [say(label, message, `${n}.steps`, ...pressed())]);
      } else {
        input(j.clk);
        input(j.dt);
        needTable();
        const n = named("knob");
        const poll = named("poll_knob");
        starts.push(`${n} = {"state": 3, "steps": 0}`);
        functions.push([
          `def ${poll}():`,
          ...indent([note(t.pollEncoder), `now = (${level(j.clk)} << 1) | ${level(j.dt)}`, `${n}["steps"] += ENCODER_TABLE[(${n}["state"] << 2) | now]`, `${n}["state"] = now`]),
        ]);
        fn(`${f}()`, notes, [say(label, message, `${n}["steps"] // ${STEPS_PER_DETENT}`, ...pressed())]);
        polls.push(`${poll}()`);
      }
      loop.push(`${f}()`);
    },
    dht(j, label) {
      const n = named("dht_sensor");
      const f = named("read_dht");
      if (micro) {
        imports.add("import dht");
        fromModule.add("Pin");
        starts.push(`${n} = dht.DHT22(Pin(${pin(j.pin)}))`);
        fn(`${f}()`, [t.dhtWait], orSilent([`${n}.measure()`, say(label, t.dhtReading, `${n}.temperature()`, `${n}.humidity()`)], label, t.dhtFailed, "Exception"));
      } else {
        imports.add("import board").add("import adafruit_dht");
        needPip("adafruit-circuitpython-dht");
        pin(j.pin);
        // Its other way of reading, pulseio, is a helper program not every Pi and system has.
        starts.push(`${n} = adafruit_dht.DHT22(getattr(board, "D%d" % ${pin(j.pin)}), use_pulseio=False)`);
        fn(`${f}()`, [t.dhtWait], orSilent([say(label, t.dhtReading, `${n}.temperature`, `${n}.humidity`)], label, t.dhtFailed, "RuntimeError"));
      }
      loop.push(`${f}()`);
    },
    imu(j, label) {
      imports.add("import struct");
      const a = hex(j.address);
      const f = named("read_motion_sensor");
      fn(
        `${f}()`,
        [t.imu],
        orSilent(
          [
            `${writeMem(a, "0x6B", "0")}  ${note(t.imuWake)}`,
            `ax, ay, az, _, gx, gy, gz = struct.unpack(">hhhhhhh", ${readMem(a, "0x3B", 14)})`,
            say(label, t.imuReading, ...["ax", "ay", "az"].map((v) => `round(${v} / 16384, 2)`), ...["gx", "gy", "gz"].map((v) => `round(${v} / 131)`)),
          ],
          label,
        ),
      );
      loop.push(`${f}()`);
    },
    climate(j, label) {
      imports.add("import struct");
      const f = named("read_weather");
      const m = named("measure_weather");
      functions.push([
        `def ${m}():`,
        ...indent([
          note(t.climate),
          ...(j.only
            ? [`addr = ${hex(j.only)}`, `lo = ${readMem("addr", hex(CALIB_LOW), CALIB_LOW_LENGTH)}`]
            : [
                "try:",
                `    addr = ${hex(CLIMATE_ADDRESSES[0])}`,
                `    lo = ${readMem("addr", hex(CALIB_LOW), CALIB_LOW_LENGTH)}`,
                "except OSError:",
                `    addr = ${hex(CLIMATE_ADDRESSES[1])}`,
                `    lo = ${readMem("addr", hex(CALIB_LOW), CALIB_LOW_LENGTH)}`,
              ]),
          `hi = ${readMem("addr", hex(CALIB_HIGH), CALIB_HIGH_LENGTH)}`,
          writeMem("addr", "0xF2", hex(FORCED_CTRL_HUM)),
          writeMem("addr", "0xF4", hex(FORCED_CTRL_MEAS)),
          "time.sleep(0.015)",
          `raw = ${readMem("addr", "0xF7", 8)}`,
          note(t.climateMaths),
          ...bare(climateMaths("")),
        ]),
      ]);
      fn(`${f}()`, [], orSilent([`celsius, humidity, pressure = ${m}()`, say(label, t.climateReading, "celsius", "humidity", "pressure")], label));
      loop.push(`${f}()`);
    },
    lux(j, label) {
      const f = named("read_lux");
      const m = named("measure_lux");
      functions.push([`def ${m}():`, ...indent([note(t.lux), ...bare(luxPython(api, "", j.only))])]);
      fn(`${f}()`, [], orSilent([say(label, t.luxReading, `${m}()`)], label));
      loop.push(`${f}()`);
    },
    fuel(_j, label) {
      const f = named("read_battery");
      const m = named("measure_battery");
      functions.push([`def ${m}():`, ...indent([note(t.fuel), ...bare(gaugePython(api, ""))])]);
      fn(`${f}()`, [], orSilent([`volts, percent = ${m}()`, say(label, t.fuelReading, "volts", "percent")], label));
      loop.push(`${f}()`);
    },
    pd(_j, label) {
      const f = named("read_charger");
      const m = named("measure_charger");
      functions.push([`def ${m}():`, ...indent([note(t.pd), ...bare(pdPython(api, ""))])]);
      fn(`${f}()`, [], orSilent([`volts, amps = ${m}()`, "if volts is None:", ...indent([say(label, t.pdNone)]), "else:", ...indent([say(label, t.pdReading, "volts", "amps")])], label));
      loop.push(`${f}()`);
    },
    orientation(j, label) {
      const f = named("read_orientation");
      const m = named("measure_orientation");
      imports.add("import math");
      if (!micro) imports.add("from smbus2 import i2c_msg");
      functions.push([`def ${m}():`, ...indent([note(t.orientation), ...bare(orientationPython(api, "", j.only))])]);
      fn(`${f}()`, [], orSilent([`yaw, pitch, roll = ${m}()`, say(label, t.orientationReading, "yaw", "pitch", "roll")], label));
      loop.push(`${f}()`);
    },
    tof(_j, label) {
      const n = named("range_finder");
      const f = named("read_range");
      let mm: string;
      starts.push(`${n} = None`);
      if (micro) {
        library("vl53l0x.py", t.copyFile("vl53l0x.py", "https://github.com/kevinmcaleer/vl53l0x"));
        imports.add("import vl53l0x");
        starts.push("try:", `    ${n} = vl53l0x.VL53L0X(i2c)`, "except Exception:", "    pass");
        mm = `${n}.ping()`;
      } else {
        imports.add("import board").add("import adafruit_vl53l0x");
        needPip("adafruit-circuitpython-vl53l0x");
        starts.push("try:", `    ${n} = adafruit_vl53l0x.VL53L0X(board.I2C(), io_timeout_s=0.5)`, "except Exception:", "    pass");
        mm = `${n}.range`;
      }
      fn(`${f}()`, [t.tof], [
        "try:",
        `    mm = ${mm}`,
        "except Exception:",
        `    ${say(label, t.noAnswer)}`,
        "    return",
        `if mm >= ${VL53L0X_NO_TARGET}:`,
        `    ${say(label, t.tofNothing)}`,
        "else:",
        `    ${say(label, t.tofReading, "mm")}`,
      ]);
      loop.push(`${f}()`);
    },
    clock(_j, label) {
      const f = named("read_clock");
      const m = named("clock_text");
      functions.push([`def ${m}():`, ...indent([note(t.clock), ...bare(rtcTimePython(api, ""))])]);
      fn(
        `${f}()`,
        [],
        orSilent([`if ${readMem(hex(DS3231_ADDRESS), "0x0F", 1)}[0] & ${hex(DS3231_STATUS.osf)}:`, `    ${say(label, t.clockUnset)}`, "else:", `    ${say(label, "{0}", `${m}()`)}`], label),
      );
      loop.push(`${f}()`);
    },
    gps(j, label) {
      const n = named("gps");
      const f = named("read_gps");
      openPort(n, j.port, GPS_BAUD, j.rx, null, 200);
      fn(`${f}()`, [t.gps], [
        ...drop(n),
        micro ? "give_up = time.ticks_add(time.ticks_ms(), 1500)" : "give_up = time.monotonic() + 1.5",
        micro ? "while time.ticks_diff(give_up, time.ticks_ms()) > 0:" : "while time.monotonic() < give_up:",
        `    line = ${n}.readline()`,
        '    if line and line[:1] == b"$" and line[-1:] == b"\\n":',
        `        ${say(label, "{0}", 'line.strip().decode("ascii", "ignore")')}`,
        "        return",
        ...(micro ? ["    time.sleep_ms(10)"] : []),
        say(label, t.gpsNone),
      ]);
      loop.push(`${f}()`);
    },
    bluetooth(j, label) {
      const n = named("bluetooth");
      const f = named("talk_bluetooth");
      openPort(n, j.port, BT_BAUD, j.rx, j.tx, 100);
      fn(`${f}()`, [t.bluetooth], [
        `${n}.write(("Hello from Vizio, line %d\\r\\n" % turn).encode())`,
        say(label, t.btSent),
        `heard = ${n}.read(64)`,
        "if heard:",
        `    ${say(label, t.btHeard, 'heard.decode("utf-8", "ignore").strip()')}`,
      ]);
      loop.push(`${f}()`);
    },
    busServos(j) {
      const n = named("servo_bus");
      const f = named("read_bus_servos");
      const m = named("servo_position");
      // A servo answers within a millisecond; the rest is for a serial driver that hands bytes over late.
      openPort(n, j.port, STS_BAUD, j.rx, j.tx, 100);
      functions.push([
        `def ${m}(servo_id):`,
        ...indent([
          note(t.busServoPacket),
          "body = bytes([servo_id, 4, 2, 56, 2])",
          ...drop(n),
          `${n}.write(b"\\xff\\xff" + body + bytes([~sum(body) & 0xFF]))`,
          `reply = ${n}.read(8)`,
          'if not reply or len(reply) < 8 or reply[:2] != b"\\xff\\xff" or reply[2] != servo_id:',
          "    return None",
          "if ~sum(reply[2:7]) & 0xFF != reply[7]:",
          "    return None",
          "return reply[5] | (reply[6] << 8)",
        ]),
      ]);
      fn(
        `${f}()`,
        [t.busServoRead],
        j.servos.flatMap((x) => {
          const name = w.name(x.part);
          return [`at = ${m}(${x.bus})`, "if at is None:", `    ${say(name, t.busServoNone(x.bus))}`, "else:", `    ${say(name, t.busServoAt(x.bus), "at")}`];
        }),
      );
      loop.push(`${f}()`);
    },
    servo(j, label) {
      const f = named("try_servo");
      const path = `for angle in (${SERVO_PATH.join(", ")}):`;
      const span = SERVO_MAX_US - SERVO_MIN_US;
      if (micro) {
        fromModule.add("PWM").add("Pin");
        fn(`${f}()`, [t.servo], [
          say(label, t.servoMoves),
          `servo = PWM(Pin(${pin(j.pin)}))`,
          "servo.freq(50)",
          path,
          `    servo.duty_ns(${SERVO_MIN_US * 1000} + angle * ${span * 1000} // 180)`,
          "    time.sleep(0.6)",
          "servo.deinit()",
        ]);
      } else if (zero) {
        fromModule.add("AngularServo");
        fn(`${f}()`, [t.servo], [
          say(label, t.servoMoves),
          `servo = AngularServo(${pin(j.pin)}, initial_angle=None, min_angle=0, max_angle=180, min_pulse_width=${SERVO_MIN_US / 1e6}, max_pulse_width=${SERVO_MAX_US / 1e6})`,
          path,
          "    servo.angle = angle",
          "    time.sleep(0.6)",
          "servo.close()",
        ]);
      } else {
        fn(`${f}()`, [t.servo], [
          say(label, t.servoMoves),
          `servo = GPIO.PWM(${pin(j.pin)}, 50)`,
          `servo.start(${(1500 / 20000) * 100})`,
          path,
          `    servo.ChangeDutyCycle((${SERVO_MIN_US} + angle * ${span} / 180) / 200)`,
          "    time.sleep(0.6)",
          "servo.stop()",
        ]);
      }
      tries.push(`${f}()`);
    },
    servoDriver(j, label) {
      const g = named("servo_driver");
      const f = named("try_servo_driver");
      functions.push([`def ${g}(channel, angle):`, ...indent([note(t.servoDriver), note(t.servoPulse), ...bare(servoDriverPython(api, "", false, hex(j.address)))])]);
      fn(
        `${f}()`,
        [t.servo, ...(j.servos.some((s) => s.part) ? [] : [t.servoChannel])],
        orSilent(
          j.servos.flatMap((s) => [say(s.part ? w.name(s.part) : label, t.channelMoves(s.channel)), `for angle in (${SERVO_PATH.join(", ")}):`, `    ${g}(${s.channel}, angle)`, "    time.sleep(0.6)"]),
          label,
        ),
      );
      tries.push(`${f}()`);
    },
    motors(j) {
      if (j.standby) output(j.standby);
      // gpiozero gives a pin to one object, so two motors joined to one pin are pulsed by hand instead.
      const names = j.wheels.flatMap((m) => [m.forward, m.back, m.speed].flatMap((p) => (p ? [p.sp.name] : [])));
      const joined = new Set(names).size < names.length;
      for (const m of j.wheels) {
        const label = w.wheel(j.id, m);
        const f = named("try_motor");
        const ways = [...(m.forward ? [[m.forward, t.motorForward, "forward"] as const] : []), ...(m.back ? [[m.back, t.motorBack, "backward"] as const] : [])];
        const body: string[] = [];
        if (j.standby) body.push(set(j.standby, 1), "time.sleep(0.002)");
        if (zero && !joined) {
          // Made once and kept: closing it would let the driver's inputs float.
          const n = named("motor");
          const seconds = MOTOR_MS / 1000;
          const both = ways.length === 2;
          let count: string | null = null;
          if (m.encoder) {
            fromModule.add("RotaryEncoder");
            count = named("motor_encoder");
            modes.push(`${count} = RotaryEncoder(${pin(m.encoder.a)}, ${pin(m.encoder.b)}, max_steps=0)`);
          }
          const counted = count ? [say(label, t.motorCount, `${count}.steps`)] : [];
          if (both) {
            fromModule.add("Motor");
            modes.push(`${n} = Motor(${pin(m.forward!)}, ${pin(m.back!)}${m.speed ? `, enable=${pin(m.speed)}` : ""})`);
            for (const [, message, way] of ways) body.push(...(count ? [`${count}.steps = 0`] : []), say(label, message), `${n}.${way}(${MOTOR_PERCENT / 100})`, `time.sleep(${seconds})`, `${n}.stop()`, ...counted, "time.sleep(0.5)");
          } else {
            fromModule.add("PWMOutputDevice");
            if (m.speed) output(m.speed);
            const [p, message] = ways[0];
            modes.push(`${n} = PWMOutputDevice(${pin(p)})`);
            body.push(...(m.speed ? [set(m.speed, 1)] : []), say(label, message), `${n}.value = ${MOTOR_PERCENT / 100}`, `time.sleep(${seconds})`, `${n}.off()`, ...counted, ...(m.speed ? [set(m.speed, 0)] : []));
          }
        } else {
          for (const p of [m.forward, m.back, m.speed]) if (p) output(p);
          if (m.encoder) {
            input(m.encoder.a);
            input(m.encoder.b);
            needTable();
                        help("def pulse_and_count(write, percent, seconds, read_a, read_b):", () => [
              "def pulse_and_count(write, percent, seconds, read_a, read_b):",
              ...indent([
                note(t.pulseCount),
                "count = 0",
                `state = (read_a() << 1) | read_b()`,
                `period = ${micro ? 2000 : 10000}`,
                `start = ${micro ? "time.ticks_us()" : "time.perf_counter()"}`,
                "passed = 0",
                "try:",
                "    while passed < seconds * 1000000:",
                "        write(1 if passed % period < period * percent // 100 else 0)",
                `        now = (read_a() << 1) | read_b()`,
                "        count += ENCODER_TABLE[(state << 2) | now]",
                "        state = now",
                ...(micro ? ["        time.sleep_us(20)"] : []),
                `        passed = ${micro ? "time.ticks_diff(time.ticks_us(), start)" : "int((time.perf_counter() - start) * 1000000)"}`,
                "finally:",
                "    write(0)",
                "return count",
              ]),
            ]);
          } else needPulse();
          const reader = (p: Pin) => (micro ? `${objOf(p)}.value` : `lambda: ${level(p)}`);
          for (const [p, message] of ways) {
            const power = m.speed ?? p;
            const call = m.encoder
              ? [`count = pulse_and_count(${writer(power)}, ${MOTOR_PERCENT}, ${MOTOR_MS / 1000}, ${reader(m.encoder.a)}, ${reader(m.encoder.b)})`]
              : [`pulse_pin(${writer(power)}, ${MOTOR_PERCENT}, ${MOTOR_MS / 1000})`];
            body.push(say(label, message), ...(m.speed ? [set(p, 1)] : []), ...call, ...(m.speed ? [set(p, 0)] : []), ...(m.encoder ? [say(label, t.motorCount, "count")] : []), "time.sleep(0.5)");
          }
        }
        if (j.standby) body.push(set(j.standby, 0));
        fn(`${f}()`, [t.motor, t.motorPins, ...(j.standby ? [t.standby] : [])], body);
        tries.push(`${f}()`);
      }
    },
    stepper(j, label) {
      output(j.step);
      if (j.dir) output(j.dir);
      if (j.enable) output(j.enable, true);
      for (const p of j.wake) output(p);
      const g = `def take_steps(write, count):`;
      help(g, () => [g, ...indent([note(t.steps), "for _ in range(count):", "    write(1)", `    time.sleep(${STEP_HALF_MS / 1000})`, "    write(0)", `    time.sleep(${STEP_HALF_MS / 1000})`])]);
      const step = writer(j.step);
      const f = named("try_stepper");
      const name = j.motor ? w.name(j.motor) : label;
      fn(`${f}()`, [t.stepper, t.stepperCurrent], [
        ...j.wake.map((p) => set(p, 1)),
        ...(j.enable ? [set(j.enable, 0)] : []),
        "time.sleep(0.005)",
        say(name, t.stepsForward),
        `take_steps(${step}, ${STEP_COUNT})`,
        "time.sleep(0.5)",
        ...(j.dir ? [set(j.dir, 1), say(name, t.stepsBack), `take_steps(${step}, ${STEP_COUNT})`] : []),
        ...(j.enable ? [set(j.enable, 1)] : []),
        ...j.wake.map((p) => set(p, 0)),
      ]);
      tries.push(`${f}()`);
    },
    relay(j, label) {
      modes.push(note(t.relayOff));
      output(j.pin, true);
      const f = named("try_relay");
      fn(`${f}()`, [t.relay], [say(label, t.relayOn), set(j.pin, 0), "time.sleep(1)", say(label, t.relayOffNow), set(j.pin, 1), "time.sleep(0.5)"]);
      tries.push(`${f}()`);
    },
    led(j, label) {
      output(j.pin);
      loop.push(`${set(j.pin, "turn % 2")}  ${note(`${label}: ${t.led}`)}`);
    },
    buzzer(j, label) {
      const f = named("try_buzzer");
      const body = [say(label, t.beep)];
      if (micro) {
        fromModule.add("PWM").add("Pin");
        body.push(`buzzer = PWM(Pin(${pin(j.pin)}))`, `buzzer.freq(${BEEP_HZ})`, "buzzer.duty_u16(32768)", "time.sleep(0.2)", "buzzer.deinit()", `Pin(${pin(j.pin)}, Pin.OUT, value=0)`);
      } else if (zero) {
        fromModule.add("PWMOutputDevice");
        body.push(`buzzer = PWMOutputDevice(${pin(j.pin)}, frequency=${BEEP_HZ})`, "buzzer.value = 0.5", "time.sleep(0.2)", "buzzer.close()");
      } else {
        output(j.pin);
        body.push("for _ in range(200):", `    ${set(j.pin, 1)}`, "    time.sleep(0.0005)", `    ${set(j.pin, 0)}`, "    time.sleep(0.0005)");
      }
      fn(`${f}()`, [t.buzzer], body);
      tries.push(`${f}()`);
    },
    pixels(j, label) {
      const f = named("show_strip");
      const colour = `(0, ${PIXEL_LEVEL}, ${PIXEL_LEVEL})`;
      if (micro) {
        imports.add("import neopixel");
        fromModule.add("Pin");
        const n = named("strip");
        starts.push(`${n} = neopixel.NeoPixel(Pin(${pin(j.pin)}), ${j.count})`);
        fn(`${f}()`, [t.pixels], [`${n}.fill((0, 0, 0))`, `${n}[turn % ${j.count}] = ${colour}`, `${n}.write()`]);
      } else {
        imports.add("import spidev");
        needPip("spidev");
        extras.push(`SPI_BUS = 0  ${note(t.spiBusLook)}`);
        help("def send_colours(colours):", () => ["def send_colours(colours):", ...indent([note(t.pixelsSpi), ...bare(PIXELS_SPI_PY)])]);
        fn(`${f}()`, [t.pixels], [
          `colours = [(0, 0, 0)] * ${j.count}`,
          `colours[turn % ${j.count}] = ${colour}`,
          ...orSilent(["send_colours(colours)"], label, t.spiClosed),
        ]);
      }
      loop.push(`${f}()`);
    },
    oled(j, label) {
      const screen = oledScreen(j.type);
      const n = named("display");
      const f = named("show_display");
      starts.push(`${n} = None`);
      if (micro) {
        // The SH1106's driver is not in micropython-lib; the 0.49 inch module uses ssd1306's centred columns for a 64 wide screen (R197).
        const mp = screen.micropython;
        library(mp.module, t.mip(mp.mip));
        imports.add(`import ${mp.module}`);
        starts.push("try:", `    ${n} = ${oledCtor(j.type, j.address)}`, "except OSError:", "    pass");
        fn(`${f}()`, [t.oled(hexAddress(j.address))], [`if ${n} is None:`, `    ${say(label, t.noAnswer)}`, "    return", `${n}.fill(0)`, `${n}.text("Hello!", 0, 0)`, `${n}.text(str(turn), 0, 16)`, `${n}.show()`]);
      } else {
        imports.add("from luma.core.interface.serial import i2c").add("from luma.core.render import canvas").add(`from luma.oled.device import ${screen.luma.cls}`);
        needPip("luma.oled");
        starts.push("try:", `    ${n} = ${screen.luma.cls}(i2c(port=I2C_BUS, address=${hex(j.address)})${screen.luma.size})`, "except Exception:", "    pass");
        fn(`${f}()`, [t.oled(hexAddress(j.address))], [`if ${n} is None:`, `    ${say(label, t.noAnswer)}`, "    return", `with canvas(${n}) as draw:`, '    draw.text((0, 0), "Hello!", fill="white")', '    draw.text((0, 16), str(turn), fill="white")']);
      }
      loop.push(`${f}()`);
    },
    lcd(j, label) {
      const g = named("lcd_text");
      const f = named("show_lcd");
      functions.push([`def ${g}(lines):`, ...indent([note(t.lcdPort), ...bare(lcdPython(api, "", hex(j.address)))])]);
      fn(`${f}()`, [t.lcd(hexAddress(j.address), j.address === LCD_ADDRESS ? "0x3F" : null)], orSilent([`${g}(["Hello!", str(turn)])`], label));
      loop.push(`${f}()`);
    },
    matrix(j) {
      for (const p of [j.din, j.clk]) output(p);
      output(j.cs, true);
      const g = named("matrix_rows");
      const f = named("show_matrix");
      const of = { din: j.din, cs: j.cs, clk: j.clk };
      functions.push([`def ${g}(rows):`, ...indent([note(t.matrix), ...bare(matrixPython("", (p, l) => set(of[p], l)))])]);
      fn(`${f}()`, [], [`${g}([0xAA if (row + turn) % 2 else 0x55 for row in range(8)])`]);
      loop.push(`${f}()`);
    },
    digits8(j) {
      for (const p of [j.din, j.clk]) output(p);
      output(j.cs, true);
      const g = named("digits_text");
      const f = named("show_digits");
      const of = { din: j.din, cs: j.cs, clk: j.clk } as Record<string, Pin>;
      functions.push([`def ${g}(text):`, ...indent([note(t.digitsCodeB), ...bare(digits8Python("", (p, l) => set(of[p], l)))])]);
      fn(`${f}()`, [], [`${g}(str(turn))`]);
      loop.push(`${f}()`);
    },
    tm1637(j) {
      for (const p of [j.clk, j.dio]) output(p, true);
      const g = named("tm1637_text");
      const f = named("show_tm1637");
      const of = { clk: j.clk, dio: j.dio } as Record<string, Pin>;
      functions.push([`def ${g}(text):`, ...indent([note(t.tmBits), ...bare(tm1637Python("", (p, l) => set(of[p], l)))])]);
      fn(`${f}()`, [], [`${g}(str(turn % 10000))`]);
      loop.push(`${f}()`);
    },
    alpha(j, label) {
      const g = named("alpha_text");
      const f = named("show_alpha");
      functions.push([`def ${g}(text):`, ...indent([note(t.alpha(hexAddress(j.address))), ...bare(alphaPython(api, "", hex(j.address)))])]);
      fn(`${f}()`, [], orSilent([`${g}("VIZ" + str(turn % 10))`], label));
      loop.push(`${f}()`);
    },
    epaper(j) {
      for (const p of [j.din, j.clk, j.cs, j.dc, j.rst]) output(p);
      input(j.busy);
      imports.add("import time");
      const g = named("epaper_draw");
      const f = named("show_epaper");
      const of = { din: j.din, clk: j.clk, cs: j.cs, dc: j.dc, rst: j.rst } as Record<string, Pin>;
      functions.push([`def ${g}(pattern):`, ...indent([note(t.epaperSpi), ...bare(epaperPython("", (p, l) => set(of[p], l), level(j.busy)))])]);
      fn(`${f}()`, [t.epaperOnce], [`${g}("stripes")`]);
      tries.push(`${f}()`);
    },
    spicam(j, label) {
      const f = named("take_picture");
      imports.add("import time");
      // A CS on CE0 or CE1 is the Linux SPI driver's: the port is opened on it and the program leaves the pin alone.
      const ce = zero ? linuxChipSelect(plan.board.type, j.cs.sp.number) : null;
      if (ce === null) output(j.cs, true);
      let xfer: string[];
      let i2cIo: string[];
      if (micro) {
        fromModule.add("Pin").add("SPI");
        starts.push(note(t.cameraNotes.spi), `camera_spi = SPI(0, baudrate=${ARDUCAM_SPI_HZ}, sck=Pin(${pin(j.sck)}), mosi=Pin(${pin(j.mosi)}), miso=Pin(${pin(j.miso)}))`);
        xfer = ["def camera_xfer(out):", "    back = bytearray(len(out))", `    ${set(j.cs, 0)}`, "    camera_spi.write_readinto(bytes(out), back)", `    ${set(j.cs, 1)}`, "    return back"];
        i2cIo = ["def camera_i2c_write(data):", "    i2c.writeto(CAMERA_I2C, bytes(data))", "", "def camera_i2c_read(n):", "    return i2c.readfrom(CAMERA_I2C, n)"];
      } else {
        imports.add("import spidev");
        imports.add("from smbus2 import i2c_msg");
        needPip("spidev");
        pin(j.sck);
        pin(j.mosi);
        pin(j.miso);
        const spiBus = `SPI_BUS = 0  ${note(t.spiBusLook)}`;
        if (!extras.includes(spiBus)) extras.push(spiBus);
        starts.push(note(t.cameraNotes.spi), "camera_spi = spidev.SpiDev()");
        xfer = ["def camera_xfer(out):", ...(ce === null ? [`    ${set(j.cs, 0)}`] : []), "    back = camera_spi.xfer2(list(out))", ...(ce === null ? [`    ${set(j.cs, 1)}`] : []), "    return back"];
        i2cIo = ["def camera_i2c_write(data):", "    bus.i2c_rdwr(i2c_msg.write(CAMERA_I2C, list(data)))", "", "def camera_i2c_read(n):", "    msg = i2c_msg.read(CAMERA_I2C, n)", "    bus.i2c_rdwr(msg)", "    return list(msg)"];
      }
      helpers.push([...arducamPython(t.cameraNotes).slice(0, 2), ...xfer, "", ...i2cIo], arducamPython(t.cameraNotes).slice(2));
      const opened = micro ? [] : [...(ce !== null ? [note(t.screenCe(ce))] : []), `camera_spi.open(SPI_BUS, ${ce ?? 0})`, `camera_spi.max_speed_hz = ${ARDUCAM_SPI_HZ}`, "camera_spi.mode = 0"];
      if (opened.length) {
        const g = named("open_camera");
        fn(`${g}()`, [], orSilent(opened, label, t.spiClosed));
        tries.push(`${g}()`);
      }
      fn(`${f}()`, [t.camera], ["try:", ...indent([`picture = camera_capture()`, say(label, t.cameraReading, "len(picture)")]), "except OSError as error:", ...indent([say(label, "{0}", "error")])]);
      loop.push(`${f}()`);
    },
    screen(j, label) {
      const n = named("screen");
      const first = named("start_screen");
      const f = named("show_screen");
      imports.add("import binascii");
      // A CS on CE0 or CE1 is the Linux SPI driver's: the port is opened on it and the program leaves the pin alone.
      const ce = zero ? linuxChipSelect(plan.board.type, j.cs.sp.number) : null;
      const sharp = SCREEN_SPECS[j.type].protocol === "sharp"; // its CS is active HIGH, so it rests low; and it has no DC
      if (ce === null) output(j.cs, !sharp);
      if (j.dc) output(j.dc);
      if (j.rst) output(j.rst, true);
      if (j.backlight) output(j.backlight, true);
      const spi = `${n}_spi`;
      if (micro) {
        fromModule.add("Pin").add("SPI");
        starts.push(`${spi} = SPI(0, baudrate=${screenSpiHz(j.type)}, sck=Pin(${pin(j.sck)}), mosi=Pin(${pin(j.mosi)}))`);
      } else {
        imports.add("import spidev");
        needPip("spidev");
        pin(j.sck);
        pin(j.mosi);
        const bus = `SPI_BUS = 0  ${note(t.spiBusLook)}`;
        if (!extras.includes(bus)) extras.push(bus);
        starts.push(`${spi} = spidev.SpiDev()`);
      }
      const pins = { cs: j.cs, dc: j.dc, rst: j.rst };
      const io = {
        write: (data: string) => (micro ? `${spi}.write(${data})` : `${spi}.writebytes2(${data})`),
        set: (p: "cs" | "dc" | "rst", lvl: string) => (p === "cs" && ce !== null ? null : pins[p] ? set(pins[p]!, lvl) : null),
        rst: !!j.rst,
      };
      helpers.push(screenPython(j.type, n, io, t.screenNotes));
      const bg = hex4(SCREEN_BACKGROUND);
      const ink = hex4(SCREEN_INK);
      const draw = [`${n}_start()`, `${n}_fill(${bg})`, `${n}_text("Hello!", 0, 0, ${ink}, ${bg})`];
      const opened = micro ? draw : [...(ce !== null ? [note(t.screenCe(ce))] : []), `${spi}.open(SPI_BUS, ${ce ?? 0})`, `${spi}.max_speed_hz = ${screenSpiHz(j.type)}`, ...draw];
      fn(`${first}()`, [], micro ? opened : orSilent(opened, label, t.spiClosed));
      tries.push(`${first}()`);
      const each = [`${n}_text(str(turn), 0, ${8 * TEXT_SIZE * 2}, ${ink}, ${bg})`];
      fn(`${f}()`, [t.screen], micro ? each : orSilent(each, label, t.spiClosed));
      loop.push(`${f}()`);
    },
  };

  for (const j of plan.jobs) {
    for (const h of j.holds ?? []) {
      modes.push(note(`${w.name(j.id)}: ${t.hold[h.why]}`));
      output(h.pin, h.high);
    }
    (write[j.kind] as (job: Job, label: string) => void)(j, w.name(j.id));
  }

  // ---- put together
  const slow = jobsOf(plan.jobs, "dht").length > 0;
  const moving = movesThings(plan.jobs);
  const uses = (word: string) => [...helpers, ...functions, modes, starts].some((b) => b.some((l) => new RegExp(`\\b${word}\\b`).test(l)));
  const body: string[] = [];
  const plainImports = [...imports].filter((i) => i.startsWith("import ")).sort();
  const froms = [...imports].filter((i) => i.startsWith("from ") && !i.startsWith("from machine"));
  if (micro) {
    const names = [...fromModule, ...([...imports].some((i) => i.startsWith("from machine")) ? ["time_pulse_us"] : [])].filter((n) => uses(n)).sort((a, b) => a.localeCompare(b, "en"));
    if (names.length) froms.unshift(`from machine import ${names.join(", ")}`);
  } else if (zero && fromModule.size) froms.unshift(`from gpiozero import ${[...fromModule].sort().join(", ")}`);
  else if (hobot && (modes.length || uses("GPIO"))) plainImports.push("import Hobot.GPIO as GPIO");
  body.push(...plainImports, ...(froms.length ? ["", ...froms] : []), "");
  const sorted = [...constants].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
  if (sorted.length) body.push(...sorted.map(([name, p]) => `${name} = ${p.sp.number}  # ${plain(w.partners(p))}`), "");
  if (extras.length) body.push(...extras, "");
  const usesGpio = plainImports.includes("import Hobot.GPIO as GPIO");
  if (usesGpio) body.push("GPIO.setwarnings(False)", "GPIO.setmode(GPIO.BOARD)");
  if (modes.length) body.push(...(moving ? [note(t.stopFirst)] : []), ...modes);
  if (starts.length) body.push(...starts);
  if (loop.length) body.push(`turn = 0  ${note(t.turnCount)}`);
  if (body[body.length - 1] !== "") body.push("");
  body.push("");
  for (const h of helpers) body.push(...h, "", "");
  for (const f of functions) body.push(...f, "", "");
  if (polls.length)
    body.push(
      "def wait(seconds):",
      ...indent([
        note(t.waitPolls),
        ...(micro
          ? ["end = time.ticks_add(time.ticks_ms(), int(seconds * 1000))", "while time.ticks_diff(end, time.ticks_ms()) > 0:", ...indent(polls), "    time.sleep_us(500)"]
          : ["end = time.monotonic() + seconds", "while time.monotonic() < end:", ...indent(polls), "    time.sleep(0.0005)"]),
      ]),
      "",
      "",
    );
  const run: string[] = [`print(${pyString(t.hello(plain(plan.designName)))})`];
  if (tries.length) {
    if (moving) run.push(`print(${pyString(t.keepClear)})`, "time.sleep(3)");
    run.push(...tries);
  }
  if (loop.length) {
    run.push("while True:");
    run.push(...indent(["turn += 1", ...loop, "print()", `${polls.length ? "wait" : "time.sleep"}(${slow ? 2 : 1})  ${note(slow ? t.everyTwoSeconds : t.everySecond)}`]));
  } else run.push(note(micro ? t.nothingRepeats : t.nothingRepeatsPython));
  if (micro) body.push(...run);
  else body.push("try:", ...indent(run), "except KeyboardInterrupt:", `    print(${pyString(t.stopped)})`, ...(usesGpio ? ["finally:", "    GPIO.cleanup()"] : []));
  return { libraries, body };
}
