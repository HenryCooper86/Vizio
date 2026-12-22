// The Serial Monitor shell: prints exactly what the console sketch
// (arduinoSketch.ts) would print for a line, by driving the simulated board
// the way the sketch's code would. It builds its device list with the same
// `consoleDevices` the sketch is written from, and its words with the same
// message module, so the two agree. Every number printed is read from the
// board or comes from the command; nothing here makes up a figure.

import type { Design } from "../design/types";
import { boardLanguage } from "../export/pinSetupModel";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import type { Lang } from "../i18n/lang";
import type { NotSimulated, Shell, SimBoard } from "./types";
import { readClimate } from "./devices/bme280Math";
import { LUX_ADDRESSES, luxReading } from "./devices/bh1750Math";
import { ORIENTATION_ADDRESSES, orientationReading } from "./devices/bno085Math";
import { DS3231_ADDRESS, readClock, setBytesFor, setClock } from "./devices/ds3231Math";
import { dhtDecode } from "./devices/dht22Math";
import { EPAPER_PATTERNS } from "./devices/epaper";
import { HT16K33_ADDRESS } from "./devices/ht16k33";
import { segmentText } from "./sketchText";
import { VL53L0X_ADDRESS, VL53L0X_NO_TARGET, rangeMm } from "./devices/vl53l0xMath";
import { INSTR, packet } from "./devices/sts3215";
import { MODE1_RUN, MODE1_SETUP, PCA9685_ADDRESS, REG, SERVO_PRESCALE, SERVO_US, countsFor, ledReg } from "./devices/pca9685Math";
import {
  BUS_ACC,
  BUS_SPEED,
  ECHO_TIMEOUT_US,
  CLIMATE_ADDRESSES,
  IMU_ADDRESS,
  LCD_ADDRESS,
  LCD_COLUMNS,
  hardwareSerial,
  MATRIX_INTENSITY,
  LCD_ROWS,
  PWM_HZ,
  SERVO_MAX_US,
  SERVO_MIN_US,
  SERVO_PERIOD_US,
  STEP_LIMIT,
  TONE_MAX_HZ,
  TONE_MIN_HZ,
  analogCount,
  consoleDevices,
  consoleSketch,
  helpLines,
  isReadable,
} from "./arduinoSketch";
import { oledScreen } from "./oledScreens";
import { ARDUCAM_SENSOR_ADDRESS, arducamCapture, isJpeg } from "./devices/arducamMath";
import type { ConsoleDevice } from "./arduinoSketch";
import { SCREEN_SPECS, colourOf, fillSteps, rectSteps, startSteps, textSteps, type ScreenStep } from "./devices/screenMath";

const isNumber = (s: string) => /^[+-]?\d+$/.test(s);
const toInt = (s: string) => parseInt(s, 10);

/** A signed 16-bit value from two big-endian bytes. */
const int16 = (hi: number, lo: number) => (((hi << 8) | lo) << 16) >> 16;

export function serialMonitor(board: SimBoard, design: Design, lang: Lang): Shell | null {
  if (board.language !== "arduino" || boardLanguage(board.board.type) !== "arduino") return null;
  const devices = consoleDevices(design, board.board.id);
  const sketch = consoleSketch(design, board.board.id, lang);
  if (!devices || !sketch) return null;
  const t = SERIAL_MONITOR[lang];
  const byName = new Map(devices.map((d) => [d.name, d]));
  const level = (v: 0 | 1) => ({ kind: "level", level: v }) as const;

  // setup(): what the sketch does before its loop. First its pinMode(…, OUTPUT) lines: an AVR's and an ESP32's outputs start LOW (R166).
  for (const sp of board.setup.pins) if (sp.mode === "output" && !sp.bus) board.write(sp.boardPin, level(0));
  // The displays' start-up: the LCD on and clear; the matrix's display test off, no decoding, all 8 rows, low brightness, out of shutdown.
  const chipOf = (partId: string | undefined) => board.devices.find((x) => x.part.id === partId)?.device;
  for (const d of devices) {
    if (d.kind === "lcd") board.i2cDevice(d.address)?.showText?.([]);
    if (d.kind === "digits8" || d.kind === "tm1637") chipOf(d.partId)?.showText?.([""]);
    if (d.kind === "alpha") board.i2cDevice(d.address)?.showText?.([""]);
    if (d.kind === "matrix") for (const [reg, value] of [[0x0f, 0], [0x09, 0], [0x0b, 7], [0x0a, MATRIX_INTENSITY], [0x0c, 1]]) chipOf(d.partId)?.setRegister?.(reg, value);
  }
  // The colour screens' start-up, as setup() runs it: CS high, the backlight on, RST pulsed (or the chip's soft reset), the start-up table, then cleared to black.
  const screen = (d: ConsoleDevice & { kind: "screen" }, steps: ScreenStep[]) => {
    const chip = chipOf(d.partId);
    for (const st of steps) if ("cmd" in st) chip?.screenCommand?.(st.cmd, st.data);
  };
  for (const d of devices) {
    if (d.kind !== "screen") continue;
    board.write(d.cs.boardPin, level(SCREEN_SPECS[d.type].protocol === "sharp" ? 0 : 1)); // the Sharp screen's CS is active HIGH
    if (d.backlight) board.write(d.backlight.boardPin, level(1));
    if (d.rst) {
      board.write(d.rst.boardPin, level(0));
      board.write(d.rst.boardPin, level(1));
    }
    screen(d, [...startSteps(d.type, !d.rst, chipOf(d.partId)), ...fillSteps(d.type, 0, chipOf(d.partId))]);
  }
  for (const d of devices) if (d.kind === "imu") board.i2cDevice(d.address)?.i2c?.write([0x6b, 0], board.now());
  // The PCA9685's wake-up, as the sketch's setup() writes it: asleep to set 50 Hz, then awake with auto-increment.
  for (const address of new Set(devices.flatMap((d) => (d.kind === "driverServo" ? [d.address] : [])))) {
    const pca = board.i2cDevice(address)?.i2c;
    pca?.write([REG.MODE1, MODE1_SETUP], board.now());
    pca?.write([REG.PRE_SCALE, SERVO_PRESCALE], board.now());
    pca?.write([REG.MODE1, MODE1_RUN], board.now());
  }
  for (const d of devices) {
    if (d.kind === "motor" && d.standby) board.write(d.standby.boardPin, level(1));
    if (d.kind === "relay") board.write(d.pin.boardPin, level(1));
  }

  const whyText = (why: NotSimulated | null): string => {
    if (why?.status === "not-ready") return why.what;
    if (why?.status === "unpowered") return t.whyUnpowered;
    if (why?.status === "usb-only") return t.whyUsbOnly;
    if (why?.status === "via-driver") return t.whyViaDriver(board.devices.find((s) => s.part.id === why.driver)?.part.name ?? "", why.what);
    return t.whyNoModel;
  };
  /** The note after a command that reaches a device the console does not simulate (the sketch cannot know). */
  const noteFor = (d: ConsoleDevice): string[] => {
    if (d.kind === "pin") {
      const driven = board.devices.some((s) => s.device && s.pins.some((p) => p.boardPin.boardPin === d.pin.boardPin));
      return d.readable && !driven ? [t.nothingDrives(d.name)] : [];
    }
    const sim = d.partId ? board.devices.find((s) => s.part.id === d.partId) : undefined;
    return sim && !sim.device ? [t.notSimulated(d.name, whyText(sim.why))] : [];
  };

  /** What a GPS has sent that the sketch has not read yet, by device name (the sketch's serial buffer). */
  const gpsBuffers = new Map<string, string>();
  /** The sketch's read_gps(): the next whole line from the next `$`, waiting up to 1.5 s of the board's clock for one; null when none came. */
  const takeGpsLine = (d: Extract<ConsoleDevice, { kind: "gps" }>): string | null => {
    const pull = () => {
      const dev = board.serialInto(d.rx.boardPin);
      const got = dev?.serial ? dev.serial.transmit(4096, board.now()) : []; // always drained, so nothing waits for a later fix
      // The sketch hears the module only at its baud rate; at another one the bytes are garbage.
      return dev?.serial && dev.serial.baud === d.baud ? String.fromCharCode(...got) : "";
    };
    let buf = (gpsBuffers.get(d.name) ?? "") + pull();
    for (let waited = 0; ; waited += 100) {
      const start = buf.indexOf("$");
      const end = start < 0 ? -1 : buf.indexOf("\n", start);
      if (end >= 0) {
        gpsBuffers.set(d.name, buf.slice(end + 1));
        return buf.slice(start, end).replace(/\r$/, "");
      }
      if (start < 0) buf = ""; // nothing before a $ is a line
      if (waited >= 1500) break;
      board.tick(100);
      buf += pull();
    }
    gpsBuffers.set(d.name, buf);
    return null;
  };

  const readOne = (d: ConsoleDevice): string => {
    const n = d.name;
    switch (d.kind) {
      case "distance": {
        board.write(d.trig.boardPin, level(0));
        board.write(d.trig.boardPin, level(1));
        board.write(d.trig.boardPin, level(0));
        const us = board.pulseIn(d.echo.boardPin, ECHO_TIMEOUT_US);
        return us === 0 ? t.outOfRange(n) : t.distance(n, String(Math.floor(us / 58)));
      }
      case "button":
        return board.read(d.pin.boardPin, d.pull) === d.pressed ? t.buttonPressed(n) : t.buttonReleased(n);
      case "line": {
        const volts = board.readAnalog(d.analog.boardPin).toFixed(2);
        return board.read(d.digital.boardPin, null) === 1 ? t.lineDark(n, volts) : t.lineLight(n, volts);
      }
      case "imu": {
        const dev = board.i2cDevice(d.address);
        const b = dev?.i2c?.read(14, 0x3b, board.now()) ?? [];
        if (b.length !== 14) return t.noAnswer(n);
        const w = (i: number) => int16(b[2 * i], b[2 * i + 1]);
        return t.imu(
          n,
          (w(0) / 16384).toFixed(2),
          (w(1) / 16384).toFixed(2),
          (w(2) / 16384).toFixed(2),
          (w(4) / 131).toFixed(1),
          (w(5) / 131).toFixed(1),
          (w(6) / 131).toFixed(1),
          (w(3) / 340 + 36.53).toFixed(1),
        );
      }
      case "climate": {
        // The sketch tries 0x77, then 0x76 (SDO wired to GND), and does its sums in the same formulas.
        const i2c = (d.only ? [d.only] : CLIMATE_ADDRESSES).map((a) => board.i2cDevice(a)?.i2c).find((x) => x);
        const c = i2c && readClimate({ write: (bytes) => i2c.write(bytes, board.now()), read: (count, reg) => i2c.read(count, reg, board.now()) });
        return c ? t.climate(n, c.celsius.toFixed(1), c.humidity.toFixed(1), c.hpa.toFixed(1)) : t.noAnswer(n);
      }
      case "orientation": {
        // The sketch tries 0x4A, then 0x4B (DI high): a Set Feature packet for the rotation vector, then the header and the packet, and its quaternion turned into angles.
        const i2c = (d.only ? [d.only] : ORIENTATION_ADDRESSES).map((a) => board.i2cDevice(a)?.i2c).find((x) => x);
        const o = i2c && orientationReading({ write: (bytes) => i2c.write(bytes, board.now()), read: (count, reg) => i2c.read(count, reg, board.now()) });
        return o ? t.orientation(n, o.yaw.toFixed(1), o.pitch.toFixed(1), o.roll.toFixed(1)) : t.noAnswer(n);
      }
      case "lux": {
        // The sketch tries 0x23, then 0x5C (ADDR at 0.7 x VCC or more), sends the continuous H-resolution opcode and reads two bytes.
        const i2c = (d.only ? [d.only] : LUX_ADDRESSES).map((a) => board.i2cDevice(a)?.i2c).find((x) => x);
        const lux = i2c && luxReading({ write: (bytes) => i2c.write(bytes, board.now()), read: (count, reg) => i2c.read(count, reg, board.now()) });
        return lux === null || lux === undefined ? t.noAnswer(n) : t.lux(n, lux.toFixed(1));
      }
      case "spicam": {
        // The sketch's capture, step for step: it clocks the ArduChip with CS held low for each cycle and reaches the sensor on I²C.
        const chip = chipOf(d.partId);
        const cs = (v: 0 | 1) => board.write(d.cs.boardPin, level(v));
        const i2c = board.i2cDevice(ARDUCAM_SENSOR_ADDRESS)?.i2c;
        const r = arducamCapture({
          spi(bytes) {
            cs(0);
            const back = chip?.spiExchange?.(bytes, board.now()) ?? bytes.map(() => 0);
            cs(1);
            return back;
          },
          i2cWrite: (bytes) => (i2c ? (i2c.write(bytes, board.now()), true) : false),
          i2cRead: (count) => i2c?.read(count, undefined, board.now()) ?? [],
          wait: (ms) => board.tick(ms),
        });
        if (!r.ok) return r.why === "spi" ? t.cameraNoSpi(n) : r.why === "sensor" ? t.cameraNoSensor(n) : r.why === "timeout" ? t.cameraNoFrame(n) : t.cameraEmpty(n);
        return isJpeg(r.bytes) ? t.cameraPicture(n, String(r.bytes.length)) : t.cameraNotJpeg(n, String(r.bytes.length));
      }
      case "clock": {
        // The sketch sets the pointer to 00h and reads seven bytes from 0x68.
        const i2c = board.i2cDevice(DS3231_ADDRESS)?.i2c;
        const text = i2c && readClock({ write: (bytes) => i2c.write(bytes, board.now()), read: (count, reg) => i2c.read(count, reg, board.now()) });
        return text ? t.clock(n, text) : t.noAnswer(n);
      }
      case "lidar": {
        const dev = board.uartInto(d.rx.boardPin);
        const recs = dev?.uart?.records(12, board.now()) ?? [];
        if (!recs.length) return t.lidarNone(n);
        const mm = recs.map((r) => Math.round(r.distanceMm));
        return t.lidar(
          n,
          String(recs.length),
          String(Math.round(recs[0].angle)),
          String(Math.round(recs[recs.length - 1].angle)),
          String(Math.min(...mm)),
          String(Math.max(...mm)),
        );
      }
      case "tof": {
        // The sketch's plain Wire code: start a measurement, wait for the interrupt status, read 0x1E and 0x1F, clear the interrupt.
        const i2c = board.i2cDevice(VL53L0X_ADDRESS)?.i2c;
        const mm = i2c && rangeMm({ write: (bytes) => i2c.write(bytes, board.now()), read: (count, reg) => i2c.read(count, reg, board.now()) });
        if (mm === null || mm === undefined) return t.noAnswer(n);
        return mm >= VL53L0X_NO_TARGET ? t.outOfRange(n) : t.rangeMm(n, String(mm));
      }
      case "motion":
        return board.read(d.pin.boardPin, null) === 1 ? t.motionYes(n) : t.motionNo(n);
      case "dht": {
        // The sketch times the 40 bits and rebuilds the five bytes; the device hands them over (and keeps the sensor's 2 s rule).
        const frame = board.deviceOn(d.pin.boardPin)?.device.dhtFrame?.(board.now());
        if (!frame) return t.noAnswer(n);
        const r = dhtDecode(frame);
        return r ? t.dht(n, r.celsius.toFixed(1), r.humidity.toFixed(1)) : t.dhtChecksum(n);
      }
      case "gps": {
        // The sketch skips to the next $, then reads a line, for up to 1.5 s of the board's clock.
        const line = takeGpsLine(d);
        return line === null ? t.gpsNone(n) : t.gpsLine(n, line);
      }
      case "joystick": {
        const type = board.board.type;
        const x = String(analogCount(type, board.readAnalog(d.x.boardPin)));
        const y = String(analogCount(type, board.readAnalog(d.y.boardPin)));
        if (!d.sw) return t.joystick(n, x, y);
        return board.read(d.sw.boardPin, "up") === 0 ? t.joystickPressed(n, x, y) : t.joystickReleased(n, x, y);
      }
      case "pot":
        return t.potValue(n, String(analogCount(board.board.type, board.readAnalog(d.pin.boardPin))));
      case "encoder": {
        const pos = String(board.deviceOn(d.clk.boardPin)?.device.encoderCount?.() ?? 0);
        if (!d.sw) return t.encoder(n, pos);
        return board.read(d.sw.boardPin, "up") === 0 ? t.encoderPressed(n, pos) : t.encoderReleased(n, pos);
      }
      case "motorEncoder":
        return t.motorCount(n, String(board.deviceOn(d.clk.boardPin)?.device.encoderCount?.() ?? 0));
      case "pin":
        return t.pinValue(n, String(board.read(d.pin.boardPin, d.pull)));
      default:
        return "";
    }
  };

  const readLines = (d: ConsoleDevice): string[] => [readOne(d), ...noteFor(d)];

  /** Each strip's colours as the sketch's strip object holds them, by device name. */
  const pixelBuffers = new Map<string, number[][]>();
  /** False once a command was refused, so no note follows it. */
  let acted = true;
  const setLines = (d: ConsoleDevice, arg: string): string[] => {
    const n = d.name;
    acted = true;
    const bad = (hint: string) => {
      acted = false;
      return [t.badValue(n, hint)];
    };
    switch (d.kind) {
      case "pin": {
        if (arg !== "0" && arg !== "1") return bad(t.hintPin);
        board.write(d.pin.boardPin, level(arg === "1" ? 1 : 0));
        return [t.pinValue(n, arg)];
      }
      case "servo": {
        if (!isNumber(arg) || toInt(arg) < 0 || toInt(arg) > 180) return bad(t.hintServo);
        const deg = toInt(arg);
        const us = SERVO_MIN_US + ((SERVO_MAX_US - SERVO_MIN_US) * deg) / 180;
        board.write(d.pin.boardPin, { kind: "pwm", freqHz: 1e6 / SERVO_PERIOD_US, duty: us / SERVO_PERIOD_US });
        return [t.servo(n, String(deg))];
      }
      case "driverServo": {
        if (!isNumber(arg) || toInt(arg) < 0 || toInt(arg) > 180) return bad(t.hintServo);
        const deg = toInt(arg);
        // The sketch's pcaServo(): whole microseconds, then the counts rounded half up, written as ON = 0 and OFF.
        const off = countsFor(SERVO_US.min + Math.floor((deg * (SERVO_US.max - SERVO_US.min)) / 180));
        board.i2cDevice(d.address)?.i2c?.write([ledReg(d.channel), 0, 0, off & 0xff, off >> 8], board.now());
        return [t.servo(n, String(deg))];
      }
      case "motor": {
        if (!isNumber(arg) || toInt(arg) < -255 || toInt(arg) > 255) return bad(t.hintMotor);
        const v = toInt(arg);
        if (d.twoInput) {
          // The sketch: analogWrite on the input for the direction, the other input LOW.
          const [on, off] = v >= 0 ? [d.in1, d.in2] : [d.in2, d.in1];
          board.write(off.boardPin, level(0));
          board.write(on.boardPin, { kind: "pwm", freqHz: PWM_HZ, duty: Math.abs(v) / 255 });
        } else {
          board.write(d.in1.boardPin, level(v > 0 ? 1 : 0));
          board.write(d.in2.boardPin, level(v < 0 ? 1 : 0));
        }
        if (d.speed) board.write(d.speed.boardPin, { kind: "pwm", freqHz: PWM_HZ, duty: Math.abs(v) / 255 });
        const pct = String(Math.round((Math.abs(v) * 100) / 255));
        if (v === 0) return [t.motorStopped(n)];
        if (v > 0) return [d.speed || d.twoInput ? t.motorForward(n, pct) : t.motorForwardFull(n)];
        return [d.speed || d.twoInput ? t.motorReverse(n, pct) : t.motorReverseFull(n)];
      }
      case "stepper": {
        if (!isNumber(arg)) return bad(t.hintSteps(String(STEP_LIMIT)));
        const steps = toInt(arg);
        if (Math.abs(steps) > STEP_LIMIT) {
          acted = false;
          return [t.stepLimit(n, String(STEP_LIMIT))];
        }
        board.write(d.dir.boardPin, level(steps >= 0 ? 1 : 0));
        if (d.enable) board.write(d.enable.boardPin, level(0));
        for (let i = 0; i < Math.abs(steps); i++) {
          board.write(d.step.boardPin, level(1));
          board.write(d.step.boardPin, level(0));
        }
        return [t.stepper(n, String(steps))];
      }
      case "relay": {
        if (arg === "on") {
          board.write(d.pin.boardPin, level(0));
          return [t.relayOn(n)];
        }
        if (arg === "off") {
          board.write(d.pin.boardPin, level(1));
          return [t.relayOff(n)];
        }
        return bad(t.hintRelay);
      }
      case "led": {
        // The sketch: on is digitalWrite HIGH, off is LOW, a number is analogWrite((pct * 255 + 50) / 100).
        if (arg === "on" || arg === "off") {
          board.write(d.pin.boardPin, level(arg === "on" ? 1 : 0));
          return [arg === "on" ? t.ledOn(n) : t.ledOff(n)];
        }
        if (!isNumber(arg) || toInt(arg) < 0 || toInt(arg) > 100) return bad(t.hintLed);
        const pct = toInt(arg);
        board.write(d.pin.boardPin, { kind: "pwm", freqHz: PWM_HZ, duty: Math.floor((pct * 255 + 50) / 100) / 255 });
        return [t.ledDim(n, String(pct))];
      }
      case "buzzer": {
        // The sketch: tone(pin, hz) is a 50 % square wave at hz, noTone(pin) leaves the pin low.
        if (arg === "off") {
          board.write(d.pin.boardPin, level(0));
          return [t.buzzerOff(n)];
        }
        if (!isNumber(arg) || toInt(arg) < TONE_MIN_HZ || toInt(arg) > TONE_MAX_HZ) return bad(t.hintBuzzer);
        board.write(d.pin.boardPin, { kind: "pwm", freqHz: toInt(arg), duty: 0.5 });
        return [t.buzzerSound(n, String(toInt(arg)))];
      }
      case "pixels": {
        // The sketch's strip object keeps the colours; show() sends them to the strip.
        const strip = pixelBuffers.get(n) ?? Array.from({ length: d.count }, () => [0, 0, 0]);
        pixelBuffers.set(n, strip);
        const show = () => (d.partId ? board.devices.find((x) => x.part.id === d.partId) : undefined)?.device?.setPixels?.(strip);
        if (arg === "off") {
          strip.forEach((c) => c.fill(0));
          show();
          return [t.pixelsOff(n)];
        }
        // parseNumbers(): the words split on spaces, each a whole number, at most four.
        const words = arg.split(" ").filter((w) => w !== "");
        const v = words.map(toInt);
        const words4 = words.length === 4;
        const first = words4 ? 1 : 0;
        const colourOk = v.slice(first, first + 3).every((x) => x >= 0 && x <= 255);
        if (!words.every(isNumber) || (words.length !== 3 && !words4) || (words4 && (v[0] < 0 || v[0] > d.count - 1)) || !colourOk) return bad(t.hintPixels(String(d.count - 1)));
        const colour = v.slice(first, first + 3);
        if (!words4) {
          strip.forEach((c, i) => (strip[i] = [...colour]));
          show();
          return [t.pixelsAll(n, String(v[0]), String(v[1]), String(v[2]))];
        }
        strip[v[0]] = [...colour];
        show();
        return [t.pixelsOne(n, String(v[0]), String(v[1]), String(v[2]), String(v[3]))];
      }
      case "clockSet": {
        // The sketch checks the text, then writes register 00h and the seven bytes after it in one go.
        const i2c = board.i2cDevice(DS3231_ADDRESS)?.i2c;
        if (!setBytesFor(arg)) return bad(t.hintClock);
        if (!i2c) return [t.noAnswer(n)];
        setClock({ write: (bytes) => i2c.write(bytes, board.now()), read: () => [] }, arg);
        return [t.clockSet(n, arg)];
      }
      case "oled": {
        if (!arg.length) return bad(t.hintText);
        // The sketch prints the text in rows of the glass's width (16 characters on the 128-wide ones), at most its rows (4 on a 128x64), and says "shown" whatever the display did.
        const screen = oledScreen(d.type);
        board.i2cDevice(d.address)?.showText?.((arg.match(new RegExp(`.{1,${screen.columns}}`, "g")) ?? [arg]).slice(0, screen.rows));
        return [t.oledShown(n)];
      }
      case "lcd": {
        if (!arg.length) return bad(t.hintText);
        // As the sketch: the text in rows of 16 characters, at most 2 rows.
        board.i2cDevice(d.address)?.showText?.((arg.match(new RegExp(`.{1,${LCD_COLUMNS}}`, "g")) ?? [arg]).slice(0, LCD_ROWS));
        return [t.oledShown(n)];
      }
      case "digits8":
      case "tm1637": {
        if (!arg.length) return bad(d.kind === "tm1637" ? t.hintTm1637 : t.hintDigits8);
        // As the sketch: upper case, what the font lacks a space, a . lights the point of the character before it.
        chipOf(d.partId)?.showText?.([segmentText(arg)]);
        return [t.oledShown(n)];
      }
      case "alpha": {
        if (!arg.length) return bad(t.hintAlpha);
        board.i2cDevice(d.address)?.showText?.([segmentText(arg)]);
        return [t.oledShown(n)];
      }
      case "epaper": {
        // Without a word, the sketch says what BUSY reads.
        if (!arg.length) return [board.read(d.busy.boardPin, null) === 1 ? t.epaperBusy(n) : t.epaperReady(n)];
        if (!Object.hasOwn(EPAPER_PATTERNS, arg)) return bad(t.hintEpaper);
        // The sketch resets the chip, writes the picture into the RAM and starts a refresh, then waits on BUSY.
        chipOf(d.partId)?.drawPattern?.(arg);
        return [t.epaperRefreshing(n)];
      }
      case "screen": {
        // As the sketch: "text <words>" at the top left in white on black, "rect x y w h <colour>", or a colour that fills the glass.
        const { width, height } = SCREEN_SPECS[d.type];
        if (arg === "text" || arg.startsWith("text ")) {
          const words = arg.slice(4).trim();
          if (!words) return bad(t.hintScreen);
          screen(d, textSteps(d.type, words, 0, 0, 0xffff, 0, undefined, chipOf(d.partId)));
        } else if (arg === "rect" || arg.startsWith("rect ")) {
          const words = arg.slice(4).trim();
          const gap = words.lastIndexOf(" ");
          const colour = gap < 0 ? null : colourOf(words.slice(gap + 1));
          const nums = gap < 0 ? [] : words.slice(0, gap).trim().split(/ +/).filter((w) => w);
          if (colour === null || nums.length !== 4 || !nums.every(isNumber)) return bad(t.hintScreen);
          const [x, y, w, h] = nums.map(toInt);
          if (x < 0 || x >= width || y < 0 || y >= height || w < 1 || w > width || h < 1 || h > height) return bad(t.hintScreen);
          screen(d, rectSteps(d.type, x, y, w, h, colour, chipOf(d.partId)));
        } else {
          const colour = colourOf(arg);
          if (colour === null) return bad(t.hintScreen);
          screen(d, fillSteps(d.type, colour, chipOf(d.partId)));
        }
        return [t.oledShown(n)];
      }
      case "matrix": {
        const all = arg === "on" || arg === "off";
        if (!all && !/^[0-9a-fA-F]{16}$/.test(arg)) return bad(t.hintMatrix);
        // The packets the sketch shifts out: a row's byte into each digit register.
        const chip = chipOf(d.partId);
        for (let row = 0; row < 8; row++) chip?.setRegister?.(row + 1, all ? (arg === "on" ? 0xff : 0) : parseInt(arg.slice(row * 2, row * 2 + 2), 16));
        return [t.oledShown(n)];
      }
      case "busServo": {
        // As the sketch: the id is up to the first space, the position is everything after it.
        const gap = arg.indexOf(" ");
        const idText = gap < 0 ? arg : arg.slice(0, gap);
        const posText = gap < 0 ? "" : arg.slice(gap + 1).trim();
        const hasPos = posText !== "";
        if (!isNumber(idText) || toInt(idText) < 1 || toInt(idText) > 253 || (hasPos && (!isNumber(posText) || toInt(posText) < 0 || toInt(posText) > 4095))) return bad(t.hintBusServo);
        if (!hardwareSerial(board.board.type, d.rx.boardPin, d.tx.boardPin)) return [t.busServoSlow(n)];
        const id = toInt(idText);
        // The same bytes the SCServo library sends: READ 56 (two bytes) or WritePosEx (acceleration, position, time, speed from 41).
        const pos = hasPos ? toInt(posText) : 0;
        const reply = busAsk(d, id, hasPos ? INSTR.WRITE : INSTR.READ, hasPos ? [41, BUS_ACC, pos & 0xff, pos >> 8, 0, 0, BUS_SPEED & 0xff, BUS_SPEED >> 8] : [56, 2]);
        if (!reply) return [t.busNoAnswer(n, String(id))];
        return [hasPos ? t.busServoMoved(n, String(id), String(pos)) : t.busServoAt(n, String(id), String(reply[5] | (reply[6] << 8)))];
      }
      case "bluetooth": {
        if (!arg.length) return bad(t.hintText);
        const dev = board.serialFrom(d.tx.boardPin);
        const lines = [t.btSent(n, arg)];
        if (dev?.serial && dev.serial.baud === d.baud) dev.serial.receive(Array.from(arg + "\r\n", (c) => c.charCodeAt(0) & 0xff), board.now());
        else if (dev?.serial) lines.push(t.btBaud(n, String(dev.serial.baud)));
        return lines;
      }
      default:
        return [];
    }
  };

  /** One exchange with a bus servo: the packet out through the board's TX, the first bytes back on its RX. */
  const busAsk = (d: Extract<ConsoleDevice, { kind: "busServo" }>, id: number, instr: number, params: number[]): number[] | null => {
    const out = board.serialFrom(d.tx.boardPin);
    if (!out?.serial || out.serial.baud !== d.baud) return null;
    out.serial.receive(packet(id, instr, params), board.now());
    const back = board.serialInto(d.rx.boardPin)?.serial?.transmit(64, board.now()) ?? [];
    return back.length >= 6 && back[0] === 0xff && back[1] === 0xff && back[2] === id ? back : null;
  };

  const kindOf = (name: string): 0 | 1 | 2 => {
    const d = byName.get(name);
    return d ? (isReadable(d) ? 1 : 2) : 0;
  };

  let watch: { name: string; every: number; since: number } | null = null;
  const hasBluetooth = devices.some((d) => d.kind === "bluetooth");

  const run = (input: string): string[] => {
    const text = input.trim();
    if (!text) return [];
    const space = text.indexOf(" ");
    const word = space < 0 ? text : text.slice(0, space);
    const rest = space < 0 ? "" : text.slice(space + 1).trim();
    if (word === "help") return helpLines(t, devices);
    if (word === "read") {
      if (!rest) {
        const lines = devices.filter(isReadable).flatMap(readLines);
        return lines.length ? lines : [t.nothingToRead];
      }
      const k = kindOf(rest);
      if (k === 0) return [t.noDevice(rest)];
      if (k === 2) return [t.notReadable(rest)];
      return readLines(byName.get(rest)!);
    }
    if (word === "stop") {
      if (watch) {
        watch = null;
        return [t.watchStopped];
      }
      return [t.watchNone];
    }
    if (word === "watch") {
      const gap = rest.indexOf(" ");
      const target = gap < 0 ? rest : rest.slice(0, gap);
      const every = gap < 0 ? "500" : rest.slice(gap + 1).trim();
      if (!target || !isNumber(every) || toInt(every) < 50 || toInt(every) > 60000) return [t.watchUsage];
      const k = kindOf(target);
      if (k === 0) return [t.noDevice(target)];
      if (k === 2) return [t.notReadable(target)];
      watch = { name: target, every: toInt(every), since: 0 };
      return [t.watching(target, String(toInt(every)))];
    }
    const k = kindOf(word);
    if (k === 1) return rest ? [t.notSettable(word)] : readLines(byName.get(word)!);
    if (k === 2) {
      const d = byName.get(word)!;
      const lines = setLines(d, rest);
      return acted ? [...lines, ...noteFor(d)] : lines;
    }
    return [t.unknownCommand(text)];
  };

  // pollBluetooth(): the lines the phone sent, printed as they arrive; bytes the sketch's baud rate can't hear are lost.
  const btPartial = new Map<string, string>();
  const pollBluetooth = (): string[] => {
    const out: string[] = [];
    for (const d of devices) {
      if (d.kind !== "bluetooth") continue;
      const dev = board.serialInto(d.rx.boardPin);
      const got = dev?.serial?.transmit(256, board.now()) ?? [];
      if (!dev?.serial || dev.serial.baud !== d.baud) continue;
      let buf = btPartial.get(d.name) ?? "";
      for (const b of got) {
        const c = String.fromCharCode(b);
        if (c === "\n") {
          out.push(t.btReceived(d.name, buf));
          buf = "";
        } else if (c !== "\r") buf += c;
      }
      btPartial.set(d.name, buf);
    }
    return out;
  };

  const tick = (dtMs: number): string[] => {
    const out: string[] = [];
    if (watch) {
      watch.since += dtMs;
      let guard = 0;
      while (watch.since >= watch.every && guard++ < 20) {
        watch.since -= watch.every;
        out.push(...readLines(byName.get(watch.name)!));
      }
      if (watch.since >= watch.every) watch.since = 0;
    }
    if (hasBluetooth) out.push(...pollBluetooth());
    return out;
  };

  return { banner: t.banner(design.name, board.board.name), prompt: "> ", code: sketch.code, codeFilename: sketch.filename, run, tick };
}
