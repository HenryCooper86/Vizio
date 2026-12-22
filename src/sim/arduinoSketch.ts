// The Vizio console sketch: the pin setup code for a board, plus a loop()
// that reads one command per line from Serial and answers a small protocol
// (help, read, <name> <value>, watch, stop). `consoleDevices` is the one place
// that decides which devices a board has and what each is called; the sketch
// is written from it here and the Serial Monitor shell (arduinoShell.ts)
// behaves from the same list, so the two agree. The words the sketch prints
// come from src/i18n/serialMonitor.ts. Code and identifiers are ASCII; the
// sketch's comments, and the prose in the strings it prints, follow `lang`.

import { CLIMATE_ADDRESSES } from "./devices/bme280Math";
import { BH1750_OP, LUX_ADDRESSES } from "./devices/bh1750Math";
import { BNO085_ADDRESS, BNO085_ADDRESS_HIGH } from "./devices/bno085Math";
import { DS3231_ADDRESS } from "./devices/ds3231Math";
import { ledCount } from "./devices/ws2812b";
import { isOledType, oledScreen } from "./oledScreens";
import { GPS_BAUD } from "./devices/nmeaMath";
import { quadratureTableText } from "./devices/quadratureMath";
import { H_BRIDGES } from "./devices/hBridge";
import { VL53L0X_ADDRESS, VL53L0X_NO_TARGET, VL53L0X_REG } from "./devices/vl53l0xMath";
import { analyzePower, buildNets } from "../checks/nets";
import { i2cLook } from "../checks/i2c";
import { hexAddress } from "../parts/i2c";
import { pinSetup } from "../export/pinSetup";
import { boardLanguage, pinSetupModel } from "../export/pinSetupModel";
import { readyParts } from "../checks/ready";
import { runChecks } from "../checks";
import { throughShifters, withThroughPartners } from "./shifters";
import { behindDrivers, driversOnBus } from "./servoDrivers";
import {
  BT_BAUD, CLIMATE_WORDS_CPP, ECHO_TIMEOUT_US, IMU_ADDRESS, LCD_ADDRESS, MATRIX_INTENSITY, OLED_ADDRESS, pcaName, servoDriverSetupCpp, SERVO_MAX_US, SERVO_MIN_US,
  climateMathsCpp, alphaCpp, alphaSetupCpp, digits8Cpp, digits8SetupCpp, epaperCpp, lcdCpp, lcdSetupCpp, matrixCpp, matrixSetupCpp, megaSerial, tm1637Cpp, readRegistersCpp, servoDriverCpp,
} from "./sketchText";
import { cString, oneLine } from "../export/codeText";
import type { SetupPin } from "../export/pinSetupModel";
import type { Design } from "../design/types";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import type { SerialMonitorMessages } from "../i18n/serialMonitor";
import type { Lang } from "../i18n/lang";
import { spareSerialPorts } from "../parts/serialPorts";
import { SCREEN_COLOURS, SCREEN_SPECS, type ScreenType } from "./devices/screenMath";
import { screenCpp, spiBeginCpp } from "./devices/screenCode";
import { arducamCpp, arducamSpiBeginCpp } from "./devices/arducamCode";
import { ARDUCAM_NOTES } from "../i18n/arducam";
import { SCREEN_NOTES } from "../i18n/screens";

/** A board pin a device uses: the board's pin id, the sketch's constant, the pin's mode. */
export type ConsolePin = { boardPin: string; constName: string; mode: SetupPin["mode"] };

export type ConsoleDevice = (
  | { kind: "distance"; name: string; trig: ConsolePin; echo: ConsolePin }
  | { kind: "button"; name: string; pin: ConsolePin; pressed: 0 | 1; pull: "up" | "down" }
  | { kind: "line"; name: string; digital: ConsolePin; analog: ConsolePin }
  | { kind: "imu"; name: string; address: number } // `address`: where the part answers on the I²C bus (R218)
  | { kind: "orientation"; name: string; only?: number } // a BNO085 on I²C: the console reads one rotation vector with plain Wire code
  | { kind: "climate"; name: string; only?: number }
  | { kind: "lux"; name: string; only?: number } // a BH1750 on I²C: the console reads one measurement with plain Wire code
  | { kind: "clock"; name: string } // a DS3231 on I²C: the console reads the date and time with plain Wire code
  | { kind: "clockSet"; name: string } // the same DS3231: `setclock` writes them
  | { kind: "tof"; name: string } // a VL53L0X on I²C: the console reads one range with plain Wire code
  // An orientation, climate or lux sensor is looked for at both its addresses; `only` is its own one where the design has two of them (R218).
  | { kind: "motion"; name: string; pin: ConsolePin }
  | { kind: "dht"; name: string; pin: ConsolePin }
  | { kind: "gps"; name: string; rx: ConsolePin; baud: number }
  | { kind: "joystick"; name: string; x: ConsolePin; y: ConsolePin; sw: ConsolePin | null }
  | { kind: "pot"; name: string; pin: ConsolePin }
  | { kind: "encoder"; name: string; clk: ConsolePin; dt: ConsolePin; sw: ConsolePin | null }
  | { kind: "lidar"; name: string; rx: ConsolePin; baud: number }
  | { kind: "servo"; name: string; pin: ConsolePin }
  | { kind: "driverServo"; name: string; channel: number; address: number } // a servo on a PCA9685's output: the board writes the chip over I²C
  // `twoInput`: the DRV8833's scheme (no speed pin: analogWrite on the input that is high, the other held LOW; `standby` is its SLP).
  | { kind: "motor"; name: string; in1: ConsolePin; in2: ConsolePin; speed: ConsolePin | null; standby: ConsolePin | null; twoInput?: boolean }
  // The encoder of a motor on a driver channel (an N20's A and B), read with the same quadrature decoder as the KY-040.
  | { kind: "motorEncoder"; name: string; clk: ConsolePin; dt: ConsolePin }
  | { kind: "stepper"; name: string; step: ConsolePin; dir: ConsolePin; enable: ConsolePin | null }
  | { kind: "relay"; name: string; pin: ConsolePin }
  | { kind: "oled"; name: string; type: string; address: number } // `type`: which OLED, for its size and library (R197)
  | { kind: "lcd"; name: string; address: number }
  | { kind: "matrix"; name: string; din: ConsolePin; cs: ConsolePin; clk: ConsolePin }
  | { kind: "digits8"; name: string; din: ConsolePin; cs: ConsolePin; clk: ConsolePin }
  | { kind: "tm1637"; name: string; clk: ConsolePin; dio: ConsolePin }
  | { kind: "alpha"; name: string; address: number }
  | { kind: "epaper"; name: string; din: ConsolePin; clk: ConsolePin; cs: ConsolePin; dc: ConsolePin; rst: ConsolePin; busy: ConsolePin }
  // A colour screen on the board's SPI port (R198): CS, DC and RST, and the backlight pin where it has one, are plain outputs.
  | { kind: "screen"; name: string; type: ScreenType; sck: ConsolePin; mosi: ConsolePin; cs: ConsolePin; dc: ConsolePin | null; rst: ConsolePin | null; backlight: ConsolePin | null }
  // The Arducam Mini 2MP Plus (R203): SPI for the ArduChip and the picture, I²C for the sensor; CS is a plain output.
  | { kind: "spicam"; name: string; sck: ConsolePin; mosi: ConsolePin; miso: ConsolePin; cs: ConsolePin }
  | { kind: "led"; name: string; pin: ConsolePin }
  | { kind: "buzzer"; name: string; pin: ConsolePin }
  | { kind: "pixels"; name: string; pin: ConsolePin; count: number }
  | { kind: "busServo"; name: string; tx: ConsolePin; rx: ConsolePin; baud: number }
  | { kind: "bluetooth"; name: string; tx: ConsolePin; rx: ConsolePin; baud: number }
  | { kind: "pin"; name: string; pin: ConsolePin; readable: boolean; pull: "up" | null }
  ) & { /** The design part the device comes from; none for a bare pin. */ partId?: string };

/** The lowest and highest frequency (Hz) the console's `buzzer` command takes: tone() on an Uno cannot go below 31 Hz, and 20 kHz is the top of hearing. */
export const TONE_MIN_HZ = 31;
export const TONE_MAX_HZ = 20000;

export const SERVO_PERIOD_US = 20000;
export const PWM_HZ = 490;
export const STEP_LIMIT = 10000;
export { CLIMATE_ADDRESSES, LUX_ADDRESSES };
export { BT_BAUD, ECHO_TIMEOUT_US, IMU_ADDRESS, LCD_ADDRESS, MATRIX_INTENSITY, OLED_ADDRESS, SERVO_MAX_US, SERVO_MIN_US, megaSerial };
/** The OLED text area the model and the badge show: 16 characters by 4 rows, 16 pixels apart. */
export const OLED_COLUMNS = 16;
export const OLED_ROWS = 4;
/** The character LCD's glass: 2 rows of 16. */
export const LCD_COLUMNS = 16;
export const LCD_ROWS = 2;
export const OLED_ROW_PX = 16;
/** The bus servo adapter's line speed (the STS3215's 1 Mbit/s bus). */
export const BUS_BAUD = 1_000_000;
/** The speed (steps/s) and acceleration the console's `servo` command passes to WritePosEx. */
export const BUS_SPEED = 1500;
export const BUS_ACC = 50;

/** Whether a serial part on these board pins gets a hardware port in the sketch (any ESP32 pin, a Mega port's own pins) and not SoftwareSerial. */
export const hardwareSerial = (boardType: string, rx: string, tx?: string | null): boolean =>
  boardType.startsWith("esp32") || megaSerial(boardType, rx, tx) !== null;

/**
 * What `analogRead` gives for a voltage: an Uno or Nano has a 10-bit ADC on a 5 V
 * reference (it truncates, so 5 V is 1023), an ESP32 a 12-bit one over 3.3 V.
 */
export function analogCount(boardType: string, volts: number): number {
  const esp = boardType.startsWith("esp32");
  const max = esp ? 4095 : 1023;
  return Math.max(0, Math.min(max, Math.floor((volts / (esp ? 3.3 : 5)) * (max + 1))));
}

const MOTOR_LETTERS = "abcdefgh";

/** The boards whose RAM is too small for the Sharp Memory LCD's picture: the ATmega328P's 2 KB (R204). */
export const SHARP_NEEDS_RAM: ReadonlySet<string> = new Set(["arduino-uno-r3", "arduino-nano"]);
const boardTypeOf = (design: Design, boardId: string): string => design.parts.find((p) => p.id === boardId)?.type ?? "";

type Role = Record<string, string>; // device pin id -> board pin id (first)

/** The devices on a board, in design order, each with its name; pins no device uses come last as pin<N>. */
export function consoleDevices(design: Design, boardId: string): ConsoleDevice[] | null {
  const model = pinSetupModel(design, boardId);
  if (!model || model.language !== "arduino") return null;
  const byPartPin = new Map<string, SetupPin>();
  // Through a ready level shifter too, so a 5 V sensor behind a BSS138 gets its name (R117).
  const ready = readyParts(design, runChecks(design));
  const through = throughShifters(design, model, boardId, ready).partners;
  const reached = withThroughPartners(model, through);
  for (const { sp, part, pin } of reached) if (!byPartPin.has(`${part}/${pin}`)) byPartPin.set(`${part}/${pin}`, sp);
  const nets = buildNets(design);
  // An address pin on a board pin is an output of the setup code's, which starts low.
  const addresses = new Map(i2cLook(design, nets, analyzePower(design, nets)).parts.map((p) => [p.id, p.byCode && p.facts.pin!.when === "low" ? p.facts.pin!.address : p.address]));
  const addressOf = (id: string) => addresses.get(id)!;
  // Servos on the outputs of a PCA9685 on the board's I²C, ready or not: the sketch writes the chip either way.
  const behind = behindDrivers(design, driversOnBus(design, reached), boardId, ready);
  const channelOf = new Map<string, { channel: number; address: number }>();
  for (const r of [...behind.partners, ...behind.blocked]) if (!channelOf.has(`${r.part}/${r.pin}`)) channelOf.set(`${r.part}/${r.pin}`, { channel: r.channel, address: addressOf(r.driver) });
  const pinOf = (sp: SetupPin): ConsolePin => ({ boardPin: sp.boardPin, constName: sp.name, mode: sp.mode });
  const used = new Set<string>();
  const take = (partId: string, pin: string): ConsolePin | null => {
    const sp = byPartPin.get(`${partId}/${pin}`);
    if (!sp) return null;
    used.add(sp.boardPin);
    return pinOf(sp);
  };
  const has = (partId: string, pin: string) => byPartPin.has(`${partId}/${pin}`);
  const count: Record<string, number> = {};
  const next = (kind: string, bare: boolean): string => {
    const n = (count[kind] = (count[kind] ?? 0) + 1);
    return bare && n === 1 ? kind : `${kind}${n}`;
  };
  let channel = 0;
  const devices: ConsoleDevice[] = [];
  /** The encoder motor whose M+ or M− sits on a driver's outputs, if any. */
  const motorWithEncoder = (driver: string, out1: string, out2: string): string | null => {
    for (const net of nets) {
      if (!net.pins.some((p) => p.ref.part === driver && (p.ref.pin === out1 || p.ref.pin === out2))) continue;
      const m = net.pins.find((p) => p.partType === "n20-encoder-motor" && (p.ref.pin === "m1" || p.ref.pin === "m2"));
      if (m) return m.ref.part;
    }
    return null;
  };

  for (const part of design.parts) {
    const id = part.id;
    const before = devices.length;
    switch (part.type) {
      case "hc-sr04": {
        if (!has(id, "trig") || !has(id, "echo")) break;
        devices.push({ kind: "distance", name: next("distance", true), trig: take(id, "trig")!, echo: take(id, "echo")! });
        break;
      }
      case "sg90":
      case "mg90s":
      case "mg996r": {
        const pin = take(id, "signal");
        const channel = channelOf.get(`${id}/signal`);
        if (pin) devices.push({ kind: "servo", name: next("servo", false), pin });
        else if (channel !== undefined) devices.push({ kind: "driverServo", name: next("servo", false), ...channel });
        break;
      }
      case "l298n":
      case "tb6612fng":
      case "drv8833": {
        const { channels, standby: standbyPin } = H_BRIDGES[part.type];
        for (const c of channels) {
          if (!has(id, c.in1) || !has(id, c.in2)) continue;
          const name = `motor_${MOTOR_LETTERS[channel++] ?? channel}`;
          const standby = standbyPin ? take(id, standbyPin) : null;
          devices.push({
            kind: "motor",
            name,
            in1: take(id, c.in1)!,
            in2: take(id, c.in2)!,
            speed: c.en ? take(id, c.en) : null,
            standby,
            ...(c.en ? {} : { twoInput: true }),
          });
          // An N20 on this channel with its A and B wired to the board: its count can be read.
          const motor = motorWithEncoder(id, c.out1, c.out2);
          if (motor && has(motor, "enc_a") && has(motor, "enc_b"))
            devices.push({ kind: "motorEncoder", name: `${name}_encoder`, clk: take(motor, "enc_a")!, dt: take(motor, "enc_b")! });
        }
        break;
      }
      case "a4988":
      case "drv8825": {
        if (!has(id, "step") || !has(id, "dir")) break;
        devices.push({ kind: "stepper", name: next("stepper", true), step: take(id, "step")!, dir: take(id, "dir")!, enable: take(id, "en") });
        break;
      }
      case "relay-module-5v-1ch": {
        const pin = take(id, "in");
        if (pin) devices.push({ kind: "relay", name: next("relay", true), pin });
        break;
      }
      case "led-5mm": {
        const pin = take(id, "anode");
        if (pin) devices.push({ kind: "led", name: next("led", false), pin });
        break;
      }
      case "buzzer-ky006": {
        const pin = take(id, "s");
        if (pin) devices.push({ kind: "buzzer", name: next("buzzer", false), pin });
        break;
      }
      case "ws2812b-strip":
      case "neopixel-ring-16": {
        const pin = take(id, "din");
        if (pin) devices.push({ kind: "pixels", name: next("pixels", false), pin, count: ledCount(part.settings, part.type) });
        break;
      }
      case "ssd1306-oled-i2c":
      case "ssd1306-oled-128x32-i2c":
      case "sh1106-oled-i2c":
      case "waveshare-oled-049-i2c":
      case "mpu6050-gy521": {
        if (!has(id, "sda") || !has(id, "scl")) break;
        take(id, "sda");
        take(id, "scl");
        const oled = isOledType(part.type);
        devices.push(oled ? { kind: "oled", name: next("oled", true), type: part.type, address: addressOf(id) } : { kind: "imu", name: next("imu", true), address: addressOf(id) });
        break;
      }
      case "lcd-1602-i2c": {
        if (!has(id, "sda") || !has(id, "scl")) break;
        take(id, "sda");
        take(id, "scl");
        devices.push({ kind: "lcd", name: next("lcd", true), address: addressOf(id) });
        break;
      }
      case "max7219-matrix": {
        if (!has(id, "din") || !has(id, "cs") || !has(id, "clk")) break;
        devices.push({ kind: "matrix", name: next("matrix", true), din: take(id, "din")!, cs: take(id, "cs")!, clk: take(id, "clk")! });
        break;
      }
      case "max7219-digits": {
        if (!has(id, "din") || !has(id, "cs") || !has(id, "clk")) break;
        devices.push({ kind: "digits8", name: next("digits", true), din: take(id, "din")!, cs: take(id, "cs")!, clk: take(id, "clk")! });
        break;
      }
      case "tm1637-display": {
        if (!has(id, "clk") || !has(id, "dio")) break;
        devices.push({ kind: "tm1637", name: next("tm1637", true), clk: take(id, "clk")!, dio: take(id, "dio")! });
        break;
      }
      case "ht16k33-alphanumeric": {
        if (!has(id, "sda") || !has(id, "scl")) break;
        take(id, "sda");
        take(id, "scl");
        devices.push({ kind: "alpha", name: next("alpha", true), address: addressOf(id) });
        break;
      }
      case "epaper-2in13-v4": {
        const pins = (["din", "clk", "cs", "dc", "rst", "busy"] as const).map((pin) => take(id, pin));
        if (pins.some((x) => !x)) break;
        const [din, clk, cs, dc, rst, busy] = pins as ConsolePin[];
        devices.push({ kind: "epaper", name: next("epaper", true), din, clk, cs, dc, rst, busy });
        break;
      }
      case "arducam-mini-2mp-plus": {
        if (!has(id, "sck") || !has(id, "mosi") || !has(id, "miso") || !has(id, "cs") || !has(id, "sda") || !has(id, "scl")) break;
        take(id, "sda");
        take(id, "scl");
        devices.push({ kind: "spicam", name: next("camera", true), sck: take(id, "sck")!, mosi: take(id, "mosi")!, miso: take(id, "miso")!, cs: take(id, "cs")! });
        break;
      }
      case "st7735r-tft-128x160":
      case "st7789-tft-240x240":
      case "gc9a01-tft-round":
      case "ili9341-tft-touch":
      case "ssd1351-oled-128x128":
      case "ssd1331-oled-96x64":
      case "sharp-memory-lcd-144x168": {
        const sharp = part.type === "sharp-memory-lcd-144x168";
        if (!has(id, "sck") || !has(id, "mosi") || !has(id, "cs") || (!sharp && !has(id, "dc"))) break;
        // The Sharp screen is write-only: the program keeps its 3,024-byte picture, which an ATmega328P's 2 KB cannot hold (the maker's page: "you cannot use this with an ATmega328").
        if (sharp && SHARP_NEEDS_RAM.has(boardTypeOf(design, boardId))) break;
        const backlight = SCREEN_SPECS[part.type].backlight;
        take(id, "miso");
        devices.push({
          kind: "screen",
          name: next("screen", true),
          type: part.type,
          sck: take(id, "sck")!,
          mosi: take(id, "mosi")!,
          cs: take(id, "cs")!,
          dc: sharp ? null : take(id, "dc")!,
          rst: take(id, "rst"),
          backlight: backlight ? take(id, backlight.pin) : null,
        });
        break;
      }
      case "bme280": {
        if (!has(id, "sdi") || !has(id, "sck")) break;
        take(id, "sdi");
        take(id, "sck");
        devices.push({ kind: "climate", name: next("climate", true) });
        break;
      }
      case "bno085": {
        if (!has(id, "sda") || !has(id, "scl")) break;
        take(id, "sda");
        take(id, "scl");
        take(id, "di");
        devices.push({ kind: "orientation", name: next("orientation", true) });
        break;
      }
      case "bh1750": {
        if (!has(id, "sda") || !has(id, "scl")) break;
        take(id, "sda");
        take(id, "scl");
        take(id, "addr");
        devices.push({ kind: "lux", name: next("lux", true) });
        break;
      }
      case "ds3231": {
        if (!has(id, "sda") || !has(id, "scl")) break;
        take(id, "sda");
        take(id, "scl");
        devices.push({ kind: "clock", name: next("clock", true) }, { kind: "clockSet", name: next("setclock", true) });
        break;
      }
      case "vl53l0x": {
        if (!has(id, "sda") || !has(id, "scl")) break;
        take(id, "sda");
        take(id, "scl");
        take(id, "shdn");
        take(id, "gpio");
        devices.push({ kind: "tof", name: next("distance", true) });
        break;
      }
      // The analog sensors read like the potentiometer: analogRead on their one output.
      case "photoresistor-ky018": {
        const pin = take(id, "s");
        if (pin) devices.push({ kind: "pot", name: next("light", true), pin });
        break;
      }
      case "soil-moisture-capacitive": {
        const pin = take(id, "aout");
        if (pin) devices.push({ kind: "pot", name: next("soil", true), pin });
        break;
      }
      // S is a plain level, LOW while an obstacle is in range; a wired EN stays a pin of its own.
      case "ir-obstacle-ky032": {
        const pin = take(id, "s");
        if (pin) devices.push({ kind: "pin", name: next("obstacle", true), pin, readable: true, pull: null });
        break;
      }
      case "pir-hc-sr501": {
        const pin = take(id, "out");
        if (pin) devices.push({ kind: "motion", name: next("motion", true), pin });
        break;
      }
      case "dht22": {
        const pin = take(id, "data");
        if (pin) devices.push({ kind: "dht", name: next("dht", true), pin });
        break;
      }
      case "gps-neo6m": {
        const rx = take(id, "txd");
        take(id, "rxd");
        if (rx) devices.push({ kind: "gps", name: next("gps", true), rx, baud: GPS_BAUD });
        break;
      }
      case "joystick-ky023": {
        if (!has(id, "vrx") || !has(id, "vry")) break;
        devices.push({ kind: "joystick", name: next("joystick", true), x: take(id, "vrx")!, y: take(id, "vry")!, sw: take(id, "sw") });
        break;
      }
      case "potentiometer-10k": {
        const pin = take(id, "wiper");
        if (pin) devices.push({ kind: "pot", name: next("pot", true), pin });
        break;
      }
      case "rotary-encoder-ky040": {
        if (!has(id, "clk") || !has(id, "dt")) break;
        devices.push({ kind: "encoder", name: next("encoder", true), clk: take(id, "clk")!, dt: take(id, "dt")!, sw: take(id, "sw") });
        break;
      }
      case "tcrt5000": {
        if (!has(id, "do") || !has(id, "ao")) break;
        devices.push({ kind: "line", name: next("line", true), digital: take(id, "do")!, analog: take(id, "ao")! });
        break;
      }
      case "push-button-6mm": {
        const leg = ["p1", "p2", "p3", "p4"].map((l) => byPartPin.get(`${id}/${l}`)).find((x) => x);
        if (!leg) break;
        const pressed = leg.note === "pull-down" ? 1 : leg.mode === "pullup" || leg.note === "no-internal-pullup" ? 0 : null;
        if (pressed === null) break;
        used.add(leg.boardPin);
        devices.push({ kind: "button", name: next("button", false), pin: pinOf(leg), pressed, pull: pressed === 1 ? "down" : "up" });
        break;
      }
      // A limit switch is a plain level: which way it reads depends on the terminal the board is on
      // (NO or NC), so the console prints the level and leaves the meaning to the maker.
      case "limit-switch": {
        const leg = ["no", "nc", "com"].map((l) => byPartPin.get(`${id}/${l}`)).find((x) => x);
        if (!leg || used.has(leg.boardPin)) break;
        used.add(leg.boardPin);
        devices.push({ kind: "pin", name: next("switch", true), pin: pinOf(leg), readable: true, pull: leg.mode === "pullup" ? "up" : null });
        break;
      }
      case "bus-servo-adapter": {
        // Named from the board's side: the adapter's TX takes the board's TX. One adapter per console.
        const tx = take(id, "tx");
        const rx = take(id, "rx");
        if (tx && rx && !devices.some((x) => x.kind === "busServo")) devices.push({ kind: "busServo", name: "servo", tx, rx, baud: BUS_BAUD });
        break;
      }
      case "hc05-bluetooth": {
        // RXD takes the board's TX, TXD gives the board's RX.
        const tx = take(id, "rxd");
        const rx = take(id, "txd");
        if (tx && rx && !devices.some((x) => x.kind === "bluetooth")) devices.push({ kind: "bluetooth", name: "bt", tx, rx, baud: BT_BAUD });
        break;
      }
      case "ld19-lidar": {
        const rx = take(id, "tx");
        take(id, "pwm");
        if (rx) devices.push({ kind: "lidar", name: next("lidar", true), rx, baud: 230400 });
        break;
      }
    }
    for (let i = before; i < devices.length; i++) devices[i].partId = id;
  }
  for (const kind of ["orientation", "climate", "lux"] as const) {
    const same = devices.filter((d) => d.kind === kind) as Extract<ConsoleDevice, { kind: typeof kind }>[];
    if (same.length > 1) for (const d of same) d.only = addressOf(d.partId!);
  }
  for (const p of model.pins) {
    if (used.has(p.boardPin) || p.bus !== null || p.mode === null) continue;
    devices.push({
      kind: "pin",
      name: `pin${p.number}`,
      pin: pinOf(p),
      readable: p.mode !== "output",
      pull: p.mode === "pullup" ? "up" : null,
    });
  }
  return devices;
}

export const isReadable = (d: ConsoleDevice): boolean =>
  d.kind === "distance" || d.kind === "button" || d.kind === "line" || d.kind === "imu" || d.kind === "orientation" || d.kind === "climate" || d.kind === "lux" || d.kind === "clock" || d.kind === "lidar" ||
  d.kind === "tof" || d.kind === "spicam" || d.kind === "motion" || d.kind === "dht" || d.kind === "gps" || d.kind === "joystick" || d.kind === "pot" || d.kind === "encoder" || d.kind === "motorEncoder" ||
  (d.kind === "pin" && d.readable);

/** The help text: the base list, with a line for each device that has its own command before the device names. */
export function helpLines(t: SerialMonitorMessages, devices: ConsoleDevice[]): string[] {
  const base = t.help(devices.map((d) => d.name).join(", "));
  const extra: string[] = [];
  if (devices.some((d) => d.kind === "busServo")) extra.push(t.helpBusServo);
  if (devices.some((d) => d.kind === "bluetooth")) extra.push(t.helpBluetooth);
  if (devices.some((d) => d.kind === "led")) extra.push(t.helpLed);
  if (devices.some((d) => d.kind === "buzzer")) extra.push(t.helpBuzzer);
  if (devices.some((d) => d.kind === "pixels")) extra.push(t.helpPixels);
  if (devices.some((d) => d.kind === "clockSet")) extra.push(t.helpClock);
  if (devices.some((d) => d.kind === "screen")) extra.push(t.helpScreen);
  return [...base.slice(0, -1), ...extra, base[base.length - 1]];
}

// ---- C++ text -------------------------------------------------------------

const SLOT = /([\u0001-\u0008])/;
/**
 * A string literal kept in program memory: `F("…")`. An Uno has 2 KB of RAM,
 * and every plain literal a sketch prints is copied into it at start-up; with
 * a few parts wired the messages alone would fill it. Every core the lab
 * compiles for has `F()`.
 */
const flash = (s: string): string => `F(${cString(s)})`;

const wrapString = (e: string): string => (e.startsWith("String(") ? e : `String(${e})`);

/**
 * `Serial.println(...)` for a message with run-time values: `fn` gets one
 * placeholder per C++ expression in `exprs` and the text around them becomes
 * string literals.
 */
function say(fn: (...slots: string[]) => string, ...exprs: string[]): string {
  const text = fn(...exprs.map((_, i) => String.fromCharCode(i + 1)));
  const parts = text.split(SLOT).filter((x) => x !== "");
  const pieces = parts.map((x) => (SLOT.test(x) ? wrapString(exprs[x.charCodeAt(0) - 1]) : flash(x)));
  if (pieces.length === 1) return `Serial.println(${pieces[0]});`;
  return `Serial.println(${pieces[0].startsWith("String(") ? "" : "String() + "}${pieces.join(" + ")});`;
}

/** The number parser the NeoPixel strip and the colour screen share: its first line, also how the sketch knows it wrote it once. */
const PARSE_NUMBERS = "int parseNumbers(const String& arg, long* out, int max) {";
const parseNumbersFunc = (comment: string): string[] => [
  `// ${oneLine(comment)}`,
  PARSE_NUMBERS,
  "  int count = 0;",
  "  String rest = arg;",
  "  rest.trim();",
  "  while (rest.length() > 0) {",
  "    int gap = rest.indexOf(' ');",
  "    String word = gap < 0 ? rest : rest.substring(0, gap);",
  "    if (!isNumber(word) || count >= max) return -1;",
  "    out[count++] = word.toInt();",
  "    rest = gap < 0 ? \"\" : rest.substring(gap + 1);",
  "    rest.trim();",
  "  }",
  "  return count;",
  "}",
  "",
];
/** The colour screens' colour reader: its first line, also how the sketch knows it wrote it once. */
const SCREEN_COLOUR_FUNC = "long screenColour(String w) {";

/** The guard that makes the NeoPixel code compile with or without the library. */
const NEO_HAS = "#if __has_include(<Adafruit_NeoPixel.h>)";
const NEO_MISSING_IF = "#if !__has_include(<Adafruit_NeoPixel.h>)";
/** Without the library the strip's calls do nothing, so every command still runs and replies the same. */
const NEO_GUARD = (comment: string): string[] => [
  NEO_HAS,
  "#include <Adafruit_NeoPixel.h>",
  "#else",
  `// ${comment}`,
  "#define NEO_GRB 0",
  "#define NEO_KHZ800 0",
  "class Adafruit_NeoPixel {",
  " public:",
  "  Adafruit_NeoPixel(int count, int pin, int type) {}",
  "  void begin() {}",
  "  void show() {}",
  "  void clear() {}",
  "  void fill(uint32_t colour) {}",
  "  void setPixelColor(int n, uint32_t colour) {}",
  "  uint32_t Color(uint8_t r, uint8_t g, uint8_t b) { return 0; }",
  "};",
  "#endif",
];

/** The DS3231 helpers' first lines: also how the sketch knows it wrote them once. */
const BCD_FUNC = "int fromBcd(int v) {";
const TO_BCD_FUNC = "int toBcd(int v) {";

/** The PCA9685 helper's first line: also how the sketch knows it wrote the helpers once. */
const pcaWriteHead = (address: number) => `void ${pcaName(address)}Write(uint8_t reg, uint8_t value) {`;

function sketchBody(devices: ConsoleDevice[], lang: Lang, boardType: string): {
  includes: string[];
  globals: string[];
  setup: string[];
  funcs: string[];
  loop: string[];
} {
  const t: SerialMonitorMessages = SERIAL_MONITOR[lang];
  const c = t.comments;
  const esp = boardType.startsWith("esp32");
  // An ESP32's serial parts each take one of the hardware ports left after UART0, the Serial Monitor's
  // (two on the ESP32 and the S3, one on the C3: `spareSerialPorts`): the one asked for, or the other when
  // that is taken. Rule 8 keeps a part past the count out of the sketch (rulings R177).
  const espTaken = new Set<number>();
  const espUart = (prefer: 1 | 2): number => {
    const ports = spareSerialPorts(boardType) ?? 2;
    const n = [prefer, 1, 2].find((x) => x <= ports && !espTaken.has(x)) ?? Math.min(prefer, ports);
    espTaken.add(n);
    return n;
  };
  // A Mega's own hardware port, declared under the name the rest of the sketch uses.
  const megaPort = (ser: string, baud: number, rx: ConsolePin, tx?: ConsolePin | null): boolean => {
    const port = megaSerial(boardType, rx.boardPin, tx?.boardPin);
    if (!port) return false;
    globals.push(`HardwareSerial& ${ser} = ${port};`);
    setup.push(`${ser}.begin(${baud});`);
    return true;
  };
  const includes: string[] = [];
  const globals: string[] = [];
  const setup: string[] = [];
  const funcs: string[] = [];
  const loop: string[] = []; // lines for loop(), after the command reader
  const addInclude = (x: string) => !includes.includes(x) && includes.push(x);
  const kindLine: string[] = []; // `if (n == "x") return k;`
  const readCases: string[] = [];
  const readAll: string[] = [];
  const setCases: string[] = [];
  const needsWire = devices.some((d) => d.kind === "oled" || d.kind === "lcd" || d.kind === "alpha" || d.kind === "imu" || d.kind === "orientation" || d.kind === "climate" || d.kind === "lux" || d.kind === "clock" || d.kind === "clockSet" || d.kind === "tof" || d.kind === "spicam" || d.kind === "driverServo");
  const modeLines = new Set<string>();
  const ensureMode = (p: ConsolePin, mode: "OUTPUT" | "INPUT") => {
    if (p.mode === null && !modeLines.has(p.constName)) {
      modeLines.add(p.constName);
      setup.push(`pinMode(${p.constName}, ${mode});`);
    }
  };

  for (const d of devices) {
    const n = d.name;
    const q = cString(n);
    kindLine.push(`if (n == ${q}) return ${isReadable(d) ? 1 : 2};`);
    if (isReadable(d)) {
      readCases.push(`if (name == ${q}) { read_${n}(); return; }`);
      readAll.push(`read_${n}();`);
    }
    switch (d.kind) {
      case "distance": {
        ensureMode(d.trig, "OUTPUT");
        ensureMode(d.echo, "INPUT");
        funcs.push(
          `void read_${n}() {`,
          `  digitalWrite(${d.trig.constName}, LOW);`,
          `  delayMicroseconds(2);`,
          `  digitalWrite(${d.trig.constName}, HIGH);`,
          `  delayMicroseconds(10);`,
          `  digitalWrite(${d.trig.constName}, LOW);`,
          `  unsigned long us = pulseIn(${d.echo.constName}, HIGH, ${ECHO_TIMEOUT_US}UL);`,
          `  if (us == 0) {`,
          `    ${say(() => t.outOfRange(n))}`,
          `  } else {`,
          `    ${say((v) => t.distance(n, v), "us / 58")}`,
          `  }`,
          `}`,
          "",
        );
        break;
      }
      case "button": {
        ensureMode(d.pin, "INPUT");
        funcs.push(
          `void read_${n}() {`,
          `  if (digitalRead(${d.pin.constName}) == ${d.pressed ? "HIGH" : "LOW"}) {`,
          `    ${say(() => t.buttonPressed(n))}`,
          `  } else {`,
          `    ${say(() => t.buttonReleased(n))}`,
          `  }`,
          `}`,
          "",
        );
        break;
      }
      case "line": {
        ensureMode(d.digital, "INPUT");
        const volts = esp ? "analogRead(" + d.analog.constName + ") * 3.3 / 4095.0" : "analogRead(" + d.analog.constName + ") * 5.0 / 1023.0";
        funcs.push(
          `void read_${n}() {`,
          `  float volts = ${volts};`,
          `  if (digitalRead(${d.digital.constName}) == HIGH) {`,
          `    ${say((v) => t.lineDark(n, v), "String(volts, 2)")}`,
          `  } else {`,
          `    ${say((v) => t.lineLight(n, v), "String(volts, 2)")}`,
          `  }`,
          `}`,
          "",
        );
        break;
      }
      case "imu": {
        const addr = "0x" + d.address.toString(16);
        setup.push(`Wire.begin();`, `// ${oneLine(c.imuWake)}`, `Wire.beginTransmission(${addr});`, `Wire.write(0x6B);`, `Wire.write(0);`, `Wire.endTransmission();`);
        if (!funcs.includes("int16_t readInt16() {"))
          funcs.push("int16_t readInt16() {", "  int hi = Wire.read();", "  int lo = Wire.read();", "  return (int16_t)((hi << 8) | lo);", "}", "");
        funcs.push(
          `void read_${n}() {`,
          `  Wire.beginTransmission(${addr});`,
          `  Wire.write(0x3B);`,
          `  Wire.endTransmission(false);`,
          `  if (Wire.requestFrom((uint8_t)${addr}, (uint8_t)14, (uint8_t)true) != 14) {`,
          `    ${say(() => t.noAnswer(n))}`,
          `    return;`,
          `  }`,
          `  int16_t ax = readInt16();`,
          `  int16_t ay = readInt16();`,
          `  int16_t az = readInt16();`,
          `  int16_t raw = readInt16();`,
          `  int16_t gx = readInt16();`,
          `  int16_t gy = readInt16();`,
          `  int16_t gz = readInt16();`,
          `  ${say(
            (a, b, cc, e, f, g, h) => t.imu(n, a, b, cc, e, f, g, h),
            "String(ax / 16384.0, 2)",
            "String(ay / 16384.0, 2)",
            "String(az / 16384.0, 2)",
            "String(gx / 131.0, 1)",
            "String(gy / 131.0, 1)",
            "String(gz / 131.0, 1)",
            "String(raw / 340.0 + 36.53, 1)",
          )}`,
          `}`,
          "",
        );
        break;
      }
      case "climate": {
        const [a0, a1] = CLIMATE_ADDRESSES.map((a) => "0x" + a.toString(16));
        setup.push(`Wire.begin();`);
        if (!funcs.includes("bool bmeRead(uint8_t addr, uint8_t reg, uint8_t* buf, uint8_t count) {"))
          funcs.push(...readRegistersCpp("bmeRead"), "", ...CLIMATE_WORDS_CPP, "");
        funcs.push(
          `void read_${n}() {`,
          `  // ${oneLine(c.climate)}`,
          ...(d.only
            ? [`  uint8_t addr = 0x${d.only.toString(16)};`]
            : [`  uint8_t addr = ${a0};`, `  Wire.beginTransmission(addr);`, `  if (Wire.endTransmission() != 0) addr = ${a1};`]),
          `  uint8_t lo[26], hi[7], raw[8];`,
          `  if (!bmeRead(addr, 0x88, lo, 26) || !bmeRead(addr, 0xE1, hi, 7)) {`,
          `    ${say(() => t.noAnswer(n))}`,
          `    return;`,
          `  }`,
          `  Wire.beginTransmission(addr);`,
          `  Wire.write(0xF2);`,
          `  Wire.write(0x01);`,
          `  Wire.endTransmission();`,
          `  Wire.beginTransmission(addr);`,
          `  Wire.write(0xF4);`,
          `  Wire.write(0x25);`,
          `  Wire.endTransmission();`,
          `  delay(15);`,
          `  if (!bmeRead(addr, 0xF7, raw, 8)) {`,
          `    ${say(() => t.noAnswer(n))}`,
          `    return;`,
          `  }`,
          ...climateMathsCpp(oneLine(c.climateCompensate)).map((l) => `  ${l}`),
          `  ${say((a, b, cc) => t.climate(n, a, b, cc), "String(celsius, 1)", "String(h, 1)", "String(pa / 100.0, 1)")}`,
          `}`,
          "",
        );
        break;
      }
      case "orientation": {
        const [a0, a1] = [BNO085_ADDRESS, BNO085_ADDRESS_HIGH].map((a) => "0x" + a.toString(16));
        if (!setup.includes("Wire.begin();")) setup.push("Wire.begin();");
        funcs.push(
          `void read_${n}() {`,
          `  // ${oneLine(c.orientation)}`,
          `  const uint8_t setFeature[21] = {21, 0, 2, 0, 0xFD, 0x05, 0, 0, 0, 0x10, 0x27, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};`,
          `  uint8_t addr = ${d.only ? "0x" + d.only.toString(16) : a0};`,
          `  Wire.beginTransmission(addr);`,
          `  Wire.write(setFeature, 21);`,
          `  if (Wire.endTransmission() != 0) {`,
          ...(d.only
            ? [`    ${say(() => t.noAnswer(n))}`, `    return;`]
            : [
                `    addr = ${a1};`,
                `    Wire.beginTransmission(addr);`,
                `    Wire.write(setFeature, 21);`,
                `    if (Wire.endTransmission() != 0) {`,
                `      ${say(() => t.noAnswer(n))}`,
                `      return;`,
                `    }`,
              ]),
          `  }`,
          `  for (int round = 0; round < 8; round++) {`,
          `    delay(20);`,
          `    if (Wire.requestFrom(addr, (uint8_t)4) != 4) continue;`,
          `    uint8_t head[4];`,
          `    for (int i = 0; i < 4; i++) head[i] = Wire.read();`,
          `    int len = (head[0] | (head[1] << 8)) & 0x7FFF;`,
          `    if (len <= 4 || len > 32) continue;`,
          `    if (Wire.requestFrom(addr, (uint8_t)len) != len) continue;`,
          `    uint8_t data[32];`,
          `    for (int i = 0; i < len; i++) data[i] = Wire.read();`,
          `    int k = (data[4] == 0xFB) ? 9 : 4;`,
          `    if (data[2] != 3 || data[k] != 0x05) continue;`,
          `    float q[4];`,
          `    for (int i = 0; i < 4; i++) q[i] = (int16_t)(data[k + 4 + 2 * i] | (data[k + 5 + 2 * i] << 8)) / 16384.0;`,
          `    float roll = atan2(2 * (q[3] * q[0] + q[1] * q[2]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])) * 180 / PI;`,
          `    float pitch = asin(constrain(2 * (q[3] * q[1] - q[2] * q[0]), -1, 1)) * 180 / PI;`,
          `    float yaw = atan2(2 * (q[3] * q[2] + q[0] * q[1]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])) * 180 / PI;`,
          `    ${say((a, b, cc) => t.orientation(n, a, b, cc), "String(yaw, 1)", "String(pitch, 1)", "String(roll, 1)")}`,
          `    return;`,
          `  }`,
          `  ${say(() => t.noAnswer(n))}`,
          `}`,
          "",
        );
        break;
      }
      case "lux": {
        const [a0, a1] = LUX_ADDRESSES.map((a) => "0x" + a.toString(16));
        if (!setup.includes("Wire.begin();")) setup.push("Wire.begin();");
        funcs.push(
          `void read_${n}() {`,
          `  // ${oneLine(c.lux)}`,
          `  uint8_t addr = ${d.only ? "0x" + d.only.toString(16) : a0};`,
          `  Wire.beginTransmission(addr);`,
          `  Wire.write(0x${BH1750_OP.contHigh.toString(16)});`,
          `  if (Wire.endTransmission() != 0) {`,
          ...(d.only
            ? [`    ${say(() => t.noAnswer(n))}`, `    return;`]
            : [
                `    addr = ${a1};`,
                `    Wire.beginTransmission(addr);`,
                `    Wire.write(0x${BH1750_OP.contHigh.toString(16)});`,
                `    if (Wire.endTransmission() != 0) {`,
                `      ${say(() => t.noAnswer(n))}`,
                `      return;`,
                `    }`,
              ]),
          `  }`,
          `  delay(180);`,
          `  if (Wire.requestFrom(addr, (uint8_t)2, (uint8_t)true) != 2) {`,
          `    ${say(() => t.noAnswer(n))}`,
          `    return;`,
          `  }`,
          `  int hi = Wire.read();`,
          `  int lo = Wire.read();`,
          `  float lux = ((hi << 8) | lo) / 1.2;`,
          `  ${say((v) => t.lux(n, v), "String(lux, 1)")}`,
          `}`,
          "",
        );
        break;
      }
      case "clock": {
        const addr = "0x" + DS3231_ADDRESS.toString(16);
        if (!setup.includes("Wire.begin();")) setup.push("Wire.begin();");
        if (!funcs.includes(BCD_FUNC)) funcs.push(BCD_FUNC, "  return (v >> 4) * 10 + (v & 0x0F);", "}", "");
        funcs.push(
          `void read_${n}() {`,
          `  // ${oneLine(c.clock)}`,
          `  Wire.beginTransmission(${addr});`,
          `  Wire.write(0x00);`,
          `  if (Wire.endTransmission() != 0 || Wire.requestFrom((uint8_t)${addr}, (uint8_t)7, (uint8_t)true) != 7) {`,
          `    ${say(() => t.noAnswer(n))}`,
          `    return;`,
          `  }`,
          `  int sec = fromBcd(Wire.read() & 0x7F);`,
          `  int minute = fromBcd(Wire.read() & 0x7F);`,
          `  int hr = Wire.read();`,
          `  Wire.read();`,
          `  int date = fromBcd(Wire.read() & 0x3F);`,
          `  int mo = Wire.read();`,
          `  int year = 2000 + fromBcd(Wire.read()) + ((mo & 0x80) ? 100 : 0);`,
          `  int hour = (hr & 0x40) ? (fromBcd(hr & 0x1F) % 12) + ((hr & 0x20) ? 12 : 0) : fromBcd(hr & 0x3F);`,
          `  char text[20];`,
          `  snprintf(text, sizeof(text), "%04d-%02d-%02d %02d:%02d:%02d", year, fromBcd(mo & 0x1F), date, hour, minute, sec);`,
          `  ${say((v) => t.clock(n, v), "String(text)")}`,
          `}`,
          "",
        );
        break;
      }
      case "clockSet": {
        const addr = "0x" + DS3231_ADDRESS.toString(16);
        if (!setup.includes("Wire.begin();")) setup.push("Wire.begin();");
        if (!funcs.includes(BCD_FUNC)) funcs.push(BCD_FUNC, "  return (v >> 4) * 10 + (v & 0x0F);", "}", "");
        if (!funcs.includes(TO_BCD_FUNC)) funcs.push(TO_BCD_FUNC, "  return ((v / 10) << 4) | (v % 10);", "}", "");
        setCases.push(
          `if (name == ${q}) {`,
          `  // ${oneLine(c.clockSet)}`,
          `  bool ok = arg.length() == 19 && arg.charAt(4) == '-' && arg.charAt(7) == '-' && arg.charAt(10) == ' ' && arg.charAt(13) == ':' && arg.charAt(16) == ':';`,
          `  int year = arg.substring(0, 4).toInt();`,
          `  int mo = arg.substring(5, 7).toInt();`,
          `  int date = arg.substring(8, 10).toInt();`,
          `  int hour = arg.substring(11, 13).toInt();`,
          `  int minute = arg.substring(14, 16).toInt();`,
          `  int sec = arg.substring(17, 19).toInt();`,
          `  int days = (mo == 2) ? ((year % 4 == 0) ? 29 : 28) : ((mo == 4 || mo == 6 || mo == 9 || mo == 11) ? 30 : 31);`,
          `  if (!ok || year < 2000 || year > 2099 || mo < 1 || mo > 12 || date < 1 || date > days || hour > 23 || minute > 59 || sec > 59) { ${say(() => t.badValue(n, t.hintClock))} return 1; }`,
          `  int y = year - (mo < 3 ? 1 : 0);`,
          `  int weekday = (y + y / 4 - y / 100 + y / 400 + "032503514624"[mo - 1] - '0' + date) % 7 + 1;`,
          `  Wire.beginTransmission(${addr});`,
          `  Wire.write(0x00);`,
          `  Wire.write(toBcd(sec));`,
          `  Wire.write(toBcd(minute));`,
          `  Wire.write(toBcd(hour));`,
          `  Wire.write(weekday);`,
          `  Wire.write(toBcd(date));`,
          `  Wire.write(toBcd(mo));`,
          `  Wire.write(toBcd(year - 2000));`,
          `  if (Wire.endTransmission() != 0) { ${say(() => t.noAnswer(n))} return 1; }`,
          `  ${say((v) => t.clockSet(n, v), "arg")}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "tof": {
        const addr = "0x" + VL53L0X_ADDRESS.toString(16);
        const hex = (v: number) => "0x" + v.toString(16).toUpperCase().padStart(2, "0");
        if (!setup.includes("Wire.begin();")) setup.push("Wire.begin();");
        funcs.push(
          `void read_${n}() {`,
          `  // ${oneLine(c.tof)}`,
          `  Wire.beginTransmission(${addr});`,
          `  Wire.write(${hex(VL53L0X_REG.sysrangeStart)});`,
          `  Wire.write(0x01);`,
          `  if (Wire.endTransmission() != 0) {`,
          `    ${say(() => t.noAnswer(n))}`,
          `    return;`,
          `  }`,
          `  uint8_t status = 0;`,
          `  unsigned long until = millis() + 100;`,
          `  while ((status & 0x07) == 0 && millis() < until) {`,
          `    Wire.beginTransmission(${addr});`,
          `    Wire.write(${hex(VL53L0X_REG.interruptStatus)});`,
          `    Wire.endTransmission(false);`,
          `    if (Wire.requestFrom((uint8_t)${addr}, (uint8_t)1, (uint8_t)true) == 1) status = Wire.read();`,
          `  }`,
          `  Wire.beginTransmission(${addr});`,
          `  Wire.write(${hex(VL53L0X_REG.rangeMm)});`,
          `  Wire.endTransmission(false);`,
          `  if ((status & 0x07) == 0 || Wire.requestFrom((uint8_t)${addr}, (uint8_t)2, (uint8_t)true) != 2) {`,
          `    ${say(() => t.noAnswer(n))}`,
          `    return;`,
          `  }`,
          `  int hi = Wire.read();`,
          `  int lo = Wire.read();`,
          `  uint16_t mm = (hi << 8) | lo;`,
          `  Wire.beginTransmission(${addr});`,
          `  Wire.write(${hex(VL53L0X_REG.interruptClear)});`,
          `  Wire.write(0x01);`,
          `  Wire.endTransmission();`,
          `  if (mm >= ${VL53L0X_NO_TARGET}) {`,
          `    ${say(() => t.outOfRange(n))}`,
          `  } else {`,
          `    ${say((v) => t.rangeMm(n, v), "mm")}`,
          `  }`,
          `}`,
          "",
        );
        break;
      }
      case "motion": {
        ensureMode(d.pin, "INPUT");
        funcs.push(
          `void read_${n}() {`,
          `  if (digitalRead(${d.pin.constName}) == HIGH) {`,
          `    ${say(() => t.motionYes(n))}`,
          `  } else {`,
          `    ${say(() => t.motionNo(n))}`,
          `  }`,
          `}`,
          "",
        );
        break;
      }
      case "dht": {
        const pin = d.pin.constName;
        if (!funcs.includes("unsigned long dhtPulse(uint8_t pin, uint8_t level) {"))
          funcs.push(
            "// How long the line stays at `level`, in microseconds; 0 when it never changes (no sensor answered).",
            "unsigned long dhtPulse(uint8_t pin, uint8_t level) {",
            "  unsigned long start = micros();",
            "  while (digitalRead(pin) == level) {",
            "    if (micros() - start > 200) return 0;",
            "  }",
            "  return micros() - start;",
            "}",
            "",
          );
        funcs.push(
          `void read_${n}() {`,
          `  // ${oneLine(c.dht)}`,
          `  uint8_t data[5] = {0, 0, 0, 0, 0};`,
          `  pinMode(${pin}, OUTPUT);`,
          `  digitalWrite(${pin}, LOW);`,
          `  delay(2);`,
          `  digitalWrite(${pin}, HIGH);`,
          `  pinMode(${pin}, INPUT_PULLUP);`,
          `  bool ok;`,
          `  noInterrupts();`,
          `  ok = dhtPulse(${pin}, HIGH) > 0 && dhtPulse(${pin}, LOW) > 0 && dhtPulse(${pin}, HIGH) > 0;`,
          `  for (int i = 0; ok && i < 40; i++) {`,
          `    if (dhtPulse(${pin}, LOW) == 0) { ok = false; break; }`,
          `    unsigned long high = dhtPulse(${pin}, HIGH);`,
          `    if (high == 0) { ok = false; break; }`,
          `    data[i / 8] <<= 1;`,
          `    if (high > 50) data[i / 8] |= 1;`,
          `  }`,
          `  interrupts();`,
          `  if (!ok) {`,
          `    ${say(() => t.noAnswer(n))}`,
          `    return;`,
          `  }`,
          `  if ((uint8_t)(data[0] + data[1] + data[2] + data[3]) != data[4]) {`,
          `    ${say(() => t.dhtChecksum(n))}`,
          `    return;`,
          `  }`,
          `  float humidity = ((data[0] << 8) | data[1]) / 10.0;`,
          `  float celsius = (((data[2] & 0x7F) << 8) | data[3]) / 10.0;`,
          `  if (data[2] & 0x80) celsius = -celsius;`,
          `  ${say((a, b) => t.dht(n, a, b), "String(celsius, 1)", "String(humidity, 1)")}`,
          `}`,
          "",
        );
        break;
      }
      case "gps": {
        const ser = `${n}Serial`;
        if (esp) {
          globals.push(`HardwareSerial ${ser}(${espUart(2)});`);
          setup.push(`${ser}.begin(${d.baud}, SERIAL_8N1, ${d.rx.constName}, -1);`);
        } else if (!megaPort(ser, d.baud, d.rx)) {
          addInclude("<SoftwareSerial.h>");
          globals.push(`SoftwareSerial ${ser}(${d.rx.constName}, 255);`);
          setup.push(`${ser}.begin(${d.baud});`);
        }
        funcs.push(
          `void read_${n}() {`,
          `  // ${oneLine(c.gps)}`,
          `  unsigned long until = millis() + 1500;`,
          `  String line = "";`,
          `  bool started = false;`,
          `  while (millis() < until) {`,
          `    if (!${ser}.available()) continue;`,
          `    char ch = ${ser}.read();`,
          `    if (ch == '$') {`,
          `      started = true;`,
          `      line = "";`,
          `    }`,
          `    if (!started) continue;`,
          `    if (ch == '\\n') {`,
          `      ${say((v) => t.gpsLine(n, v), "line")}`,
          `      return;`,
          `    }`,
          `    if (ch != '\\r') line += ch;`,
          `  }`,
          `  ${say(() => t.gpsNone(n))}`,
          `}`,
          "",
        );
        break;
      }
      case "joystick": {
        setup.push(`// ${oneLine(esp ? c.analogEsp : c.analogAvr)}`);
        if (d.sw) setup.push(`// ${oneLine(c.switchPullup)}`, `pinMode(${d.sw.constName}, INPUT_PULLUP);`);
        funcs.push(
          `void read_${n}() {`,
          `  int x = analogRead(${d.x.constName});`,
          `  int y = analogRead(${d.y.constName});`,
          ...(d.sw
            ? [
                `  if (digitalRead(${d.sw.constName}) == LOW) {`,
                `    ${say((a, b) => t.joystickPressed(n, a, b), "x", "y")}`,
                `  } else {`,
                `    ${say((a, b) => t.joystickReleased(n, a, b), "x", "y")}`,
                `  }`,
              ]
            : [`  ${say((a, b) => t.joystick(n, a, b), "x", "y")}`]),
          `}`,
          "",
        );
        break;
      }
      case "pot": {
        funcs.push(`void read_${n}() {`, `  // ${oneLine(esp ? c.analogEsp : c.analogAvr)}`, `  ${say((v) => t.potValue(n, v), "analogRead(" + d.pin.constName + ")")}`, `}`, "");
        break;
      }
      case "encoder":
      case "motorEncoder": {
        const sw = d.kind === "encoder" ? d.sw : null;
        if (!globals.includes("const int8_t encTable[16] = {" + quadratureTableText() + "};"))
          globals.push(`// ${oneLine(c.encoder)}`, "const int8_t encTable[16] = {" + quadratureTableText() + "};");
        if (sw) setup.push(`// ${oneLine(c.switchPullup)}`, `pinMode(${sw.constName}, INPUT_PULLUP);`);
        globals.push(`long ${n}Position = 0;`, `int ${n}Steps = 0;`, `uint8_t ${n}State = 3;`);
        funcs.push(
          `void poll_${n}() {`,
          `  uint8_t now = (digitalRead(${d.clk.constName}) << 1) | digitalRead(${d.dt.constName});`,
          `  ${n}Steps += encTable[(${n}State << 2) | now];`,
          `  ${n}State = now;`,
          `  if (${n}Steps >= 4) {`,
          `    ${n}Position++;`,
          `    ${n}Steps -= 4;`,
          `  } else if (${n}Steps <= -4) {`,
          `    ${n}Position--;`,
          `    ${n}Steps += 4;`,
          `  }`,
          `}`,
          "",
          `void read_${n}() {`,
          ...(sw
            ? [
                `  if (digitalRead(${sw.constName}) == LOW) {`,
                `    ${say((v) => t.encoderPressed(n, v), `${n}Position`)}`,
                `  } else {`,
                `    ${say((v) => t.encoderReleased(n, v), `${n}Position`)}`,
                `  }`,
              ]
            : [`  ${say((v) => (d.kind === "motorEncoder" ? t.motorCount(n, v) : t.encoder(n, v)), `${n}Position`)}`]),
          `}`,
          "",
        );
        loop.push(`poll_${n}();`);
        break;
      }
      case "lidar": {
        const ser = `${n}Serial`;
        if (esp) {
          globals.push(`HardwareSerial ${ser}(${espUart(2)});`);
          setup.push(`${ser}.begin(${d.baud}, SERIAL_8N1, ${d.rx.constName}, -1);`);
        } else if (!megaPort(ser, d.baud, d.rx)) {
          addInclude("<SoftwareSerial.h>");
          globals.push(`// ${oneLine(c.lidarSlow)}`, `SoftwareSerial ${ser}(${d.rx.constName}, 255);`);
          setup.push(`${ser}.begin(${d.baud});`);
        }
        funcs.push(
          `void read_${n}() {`,
          `  unsigned long until = millis() + 500;`,
          `  while (millis() < until) {`,
          `    if (!${ser}.available() || ${ser}.read() != 0x54) continue;`,
          `    byte frame[47];`,
          `    frame[0] = 0x54;`,
          `    if (${ser}.readBytes(frame + 1, 46) != 46 || frame[1] != 0x2C) continue;`,
          `    float from = (frame[4] | (frame[5] << 8)) / 100.0;`,
          `    float to = (frame[42] | (frame[43] << 8)) / 100.0;`,
          `    unsigned int low = 65535, high = 0;`,
          `    for (int i = 0; i < 12; i++) {`,
          `      unsigned int mm = frame[6 + 3 * i] | (frame[7 + 3 * i] << 8);`,
          `      if (mm < low) low = mm;`,
          `      if (mm > high) high = mm;`,
          `    }`,
          `    ${say((a, b, e, f) => t.lidar(n, "12", a, b, e, f), "(long)round(from)", "(long)round(to)", "low", "high")}`,
          `    return;`,
          `  }`,
          `  ${say(() => t.lidarNone(n))}`,
          `}`,
          "",
        );
        break;
      }
      case "busServo": {
        addInclude("<SCServo.h>");
        globals.push("SMS_STS st;");
        const fast = hardwareSerial(boardType, d.rx.boardPin, d.tx.boardPin);
        if (esp) {
          globals.push(`HardwareSerial servoSerial(${espUart(1)});`);
          setup.push(`servoSerial.begin(${d.baud}, SERIAL_8N1, ${d.rx.constName}, ${d.tx.constName});`);
        } else if (megaPort("servoSerial", d.baud, d.rx, d.tx)) {
          // Serial1, 2 or 3: a hardware port, so the servos' baud rate is no trouble.
        } else {
          addInclude("<SoftwareSerial.h>");
          globals.push(`// ${oneLine(c.busServoSlow)}`, `SoftwareSerial servoSerial(${d.rx.constName}, ${d.tx.constName});`);
          setup.push(`servoSerial.begin(${d.baud});`);
        }
        setup.push(`// ${oneLine(c.busServo)}`, "st.pSerial = &servoSerial;");
        setCases.push(
          `if (name == ${q}) {`,
          `  int gap = arg.indexOf(' ');`,
          `  String idText = gap < 0 ? arg : arg.substring(0, gap);`,
          `  String posText = gap < 0 ? "" : arg.substring(gap + 1);`,
          `  posText.trim();`,
          `  if (!isNumber(idText) || idText.toInt() < 1 || idText.toInt() > 253 || (posText.length() > 0 && (!isNumber(posText) || posText.toInt() < 0 || posText.toInt() > 4095))) {`,
          `    ${say(() => t.badValue(n, t.hintBusServo))}`,
          `    return 1;`,
          `  }`,
          `  int id = idText.toInt();`,
          ...(fast
            ? [
                `  if (posText.length() == 0) {`,
                `    int pos = st.ReadPos(id);`,
                `    if (pos < 0) {`,
                `      ${say((i) => t.busNoAnswer(n, i), "id")}`,
                `    } else {`,
                `      ${say((i, p) => t.busServoAt(n, i, p), "id", "pos")}`,
                `    }`,
                `    return 1;`,
                `  }`,
                `  int pos = posText.toInt();`,
                `  if (st.WritePosEx(id, pos, ${BUS_SPEED}, ${BUS_ACC}) != 1) {`,
                `    ${say((i) => t.busNoAnswer(n, i), "id")}`,
                `  } else {`,
                `    ${say((i, p) => t.busServoMoved(n, i, p), "id", "pos")}`,
                `  }`,
              ]
            : [`  ${say(() => t.busServoSlow(n))}`]),
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "bluetooth": {
        if (esp) {
          globals.push(`HardwareSerial btSerial(${espUart(2)});`);
          setup.push(`btSerial.begin(${d.baud}, SERIAL_8N1, ${d.rx.constName}, ${d.tx.constName});`);
        } else if (!megaPort("btSerial", d.baud, d.rx, d.tx)) {
          addInclude("<SoftwareSerial.h>");
          globals.push(`SoftwareSerial btSerial(${d.rx.constName}, ${d.tx.constName});`);
          setup.push(`btSerial.begin(${d.baud});`);
        }
        globals.push('String btLine = "";');
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg.length() == 0) { ${say(() => t.badValue(n, t.hintText))} return 1; }`,
          `  btSerial.println(arg);`,
          `  ${say((v) => t.btSent(n, v), "arg")}`,
          `  return 1;`,
          `}`,
        );
        funcs.push(
          `// ${oneLine(c.btReceive)}`,
          `void pollBluetooth() {`,
          `  while (btSerial.available()) {`,
          `    char ch = btSerial.read();`,
          `    if (ch == '\\n') {`,
          `      ${say((v) => t.btReceived(n, v), "btLine")}`,
          `      btLine = "";`,
          `    } else if (ch != '\\r') {`,
          `      btLine += ch;`,
          `    }`,
          `  }`,
          `}`,
          "",
        );
        loop.push("pollBluetooth();");
        break;
      }
      case "pin": {
        if (d.readable) {
          ensureMode(d.pin, "INPUT");
          funcs.push(`void read_${n}() {`, `  ${say((v) => t.pinValue(n, v), `digitalRead(${d.pin.constName})`)}`, `}`, "");
        } else {
          ensureMode(d.pin, "OUTPUT");
          setCases.push(
            `if (name == ${q}) {`,
            `  if (arg != "0" && arg != "1") { ${say(() => t.badValue(n, t.hintPin))} return 1; }`,
            `  digitalWrite(${d.pin.constName}, arg == "1" ? HIGH : LOW);`,
            `  ${say((v) => t.pinValue(n, v), "arg")}`,
            `  return 1;`,
            `}`,
          );
        }
        break;
      }
      case "servo": {
        addInclude(esp ? "<ESP32Servo.h>" : "<Servo.h>");
        ensureMode(d.pin, "OUTPUT");
        globals.push(`Servo ${n};`);
        setup.push(`// ${oneLine(c.servo)}`, `${n}.attach(${d.pin.constName}, ${SERVO_MIN_US}, ${SERVO_MAX_US});`);
        setCases.push(
          `if (name == ${q}) {`,
          `  if (!isNumber(arg) || arg.toInt() < 0 || arg.toInt() > 180) { ${say(() => t.badValue(n, t.hintServo))} return 1; }`,
          `  ${n}.write(arg.toInt());`,
          `  ${say((v) => t.servo(n, v), "arg.toInt()")}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "driverServo": {
        if (!funcs.includes(pcaWriteHead(d.address))) {
          setup.push(
            `// ${oneLine(c.servoDriver).replace("0x40", hexAddress(d.address))}`,
            ...(setup.includes("Wire.begin();") ? [] : ["Wire.begin();"]),
            ...servoDriverSetupCpp(d.address),
          );
          funcs.push(...servoDriverCpp(oneLine(c.servoDriverPulse), d.address), "");
        }
        setCases.push(
          `if (name == ${q}) {`,
          `  if (!isNumber(arg) || arg.toInt() < 0 || arg.toInt() > 180) { ${say(() => t.badValue(n, t.hintServo))} return 1; }`,
          `  ${pcaName(d.address)}Servo(${d.channel}, arg.toInt());`,
          `  ${say((v) => t.servo(n, v), "arg.toInt()")}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "motor": {
        ensureMode(d.in1, "OUTPUT");
        ensureMode(d.in2, "OUTPUT");
        if (d.speed) ensureMode(d.speed, "OUTPUT");
        if (d.standby && !modeLines.has(d.standby.constName + "!")) {
          modeLines.add(d.standby.constName + "!");
          ensureMode(d.standby, "OUTPUT");
          setup.push(`// ${oneLine(d.twoInput ? c.sleep : c.standby)}`, `digitalWrite(${d.standby.constName}, HIGH);`);
        }
        const body: string[] = [
          `if (name == ${q}) {`,
          `  if (!isNumber(arg) || arg.toInt() < -255 || arg.toInt() > 255) { ${say(() => t.badValue(n, t.hintMotor))} return 1; }`,
          `  int v = arg.toInt();`,
        ];
        if (d.twoInput) {
          // No speed pin: the speed is a PWM on the input for the direction, the other input held LOW.
          body.push(
            `  // ${oneLine(c.twoInput)}`,
            `  if (v >= 0) {`,
            `    analogWrite(${d.in1.constName}, v);`,
            `    digitalWrite(${d.in2.constName}, LOW);`,
            `  } else {`,
            `    digitalWrite(${d.in1.constName}, LOW);`,
            `    analogWrite(${d.in2.constName}, -v);`,
            `  }`,
            `  int pct = (abs(v) * 100 + 127) / 255;`,
          );
        } else {
          body.push(`  digitalWrite(${d.in1.constName}, v > 0 ? HIGH : LOW);`, `  digitalWrite(${d.in2.constName}, v < 0 ? HIGH : LOW);`);
          if (d.speed) body.push(`  analogWrite(${d.speed.constName}, abs(v));`, `  int pct = (abs(v) * 100 + 127) / 255;`);
        }
        const percent = d.speed || d.twoInput;
        body.push(
          `  if (v == 0) {`,
          `    ${say(() => t.motorStopped(n))}`,
          `  } else if (v > 0) {`,
          `    ${percent ? say((p) => t.motorForward(n, p), "pct") : say(() => t.motorForwardFull(n))}`,
          `  } else {`,
          `    ${percent ? say((p) => t.motorReverse(n, p), "pct") : say(() => t.motorReverseFull(n))}`,
          `  }`,
          `  return 1;`,
          `}`,
        );
        setCases.push(...body);
        break;
      }
      case "stepper": {
        ensureMode(d.step, "OUTPUT");
        ensureMode(d.dir, "OUTPUT");
        if (d.enable) ensureMode(d.enable, "OUTPUT");
        const body = [
          `if (name == ${q}) {`,
          `  // ${oneLine(c.stepper)}`,
          `  if (!isNumber(arg)) { ${say(() => t.badValue(n, t.hintSteps(String(STEP_LIMIT))))} return 1; }`,
          `  long steps = arg.toInt();`,
          `  if (abs(steps) > ${STEP_LIMIT}) { ${say(() => t.stepLimit(n, String(STEP_LIMIT)))} return 1; }`,
          `  digitalWrite(${d.dir.constName}, steps >= 0 ? HIGH : LOW);`,
        ];
        if (d.enable) body.push(`  digitalWrite(${d.enable.constName}, LOW);`);
        body.push(
          `  for (long i = 0; i < abs(steps); i++) {`,
          `    digitalWrite(${d.step.constName}, HIGH);`,
          `    delayMicroseconds(800);`,
          `    digitalWrite(${d.step.constName}, LOW);`,
          `    delayMicroseconds(800);`,
          `  }`,
          `  ${say((v) => t.stepper(n, v), "steps")}`,
          `  return 1;`,
          `}`,
        );
        setCases.push(...body);
        break;
      }
      case "relay": {
        ensureMode(d.pin, "OUTPUT");
        setup.push(`// ${oneLine(c.relay)}`, `digitalWrite(${d.pin.constName}, HIGH);`);
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg == "on") {`,
          `    digitalWrite(${d.pin.constName}, LOW);`,
          `    ${say(() => t.relayOn(n))}`,
          `  } else if (arg == "off") {`,
          `    digitalWrite(${d.pin.constName}, HIGH);`,
          `    ${say(() => t.relayOff(n))}`,
          `  } else {`,
          `    ${say(() => t.badValue(n, t.hintRelay))}`,
          `  }`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "led": {
        ensureMode(d.pin, "OUTPUT");
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg == "on") {`,
          `    digitalWrite(${d.pin.constName}, HIGH);`,
          `    ${say(() => t.ledOn(n))}`,
          `  } else if (arg == "off") {`,
          `    digitalWrite(${d.pin.constName}, LOW);`,
          `    ${say(() => t.ledOff(n))}`,
          `  } else if (isNumber(arg) && arg.toInt() >= 0 && arg.toInt() <= 100) {`,
          `    int pct = arg.toInt();`,
          `    // ${oneLine(c.led)}`,
          `    analogWrite(${d.pin.constName}, (pct * 255 + 50) / 100);`,
          `    ${say((v) => t.ledDim(n, v), "pct")}`,
          `  } else {`,
          `    ${say(() => t.badValue(n, t.hintLed))}`,
          `  }`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "buzzer": {
        ensureMode(d.pin, "OUTPUT");
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg == "off") {`,
          `    noTone(${d.pin.constName});`,
          `    ${say(() => t.buzzerOff(n))}`,
          `  } else if (isNumber(arg) && arg.toInt() >= ${TONE_MIN_HZ} && arg.toInt() <= ${TONE_MAX_HZ}) {`,
          `    // ${oneLine(c.buzzer)}`,
          `    tone(${d.pin.constName}, arg.toInt());`,
          `    ${say((v) => t.buzzerSound(n, v), "arg.toInt()")}`,
          `  } else {`,
          `    ${say(() => t.badValue(n, t.hintBuzzer))}`,
          `  }`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "pixels": {
        addInclude("<Adafruit_NeoPixel.h>");
        if (!setup.includes(NEO_MISSING_IF))
          setup.push(NEO_MISSING_IF, `Serial.println(${flash(t.pixelsMissing)});`, "#endif");
        ensureMode(d.pin, "OUTPUT");
        globals.push(`// ${oneLine(c.pixels)}`, `Adafruit_NeoPixel ${n}(${d.count}, ${d.pin.constName}, NEO_GRB + NEO_KHZ800);`);
        setup.push(`${n}.begin();`, `${n}.show();`);
        if (!funcs.includes(PARSE_NUMBERS)) funcs.push(...parseNumbersFunc(c.parseNumbers));
        const last = d.count - 1;
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg == "off") {`,
          `    ${n}.clear();`,
          `    ${n}.show();`,
          `    ${say(() => t.pixelsOff(n))}`,
          `    return 1;`,
          `  }`,
          `  long v[4];`,
          `  int words = parseNumbers(arg, v, 4);`,
          `  int first = words == 4 ? 1 : 0;`,
          `  if ((words != 3 && words != 4) || (words == 4 && (v[0] < 0 || v[0] > ${last}))) {`,
          `    ${say(() => t.badValue(n, t.hintPixels(String(last))))}`,
          `    return 1;`,
          `  }`,
          `  for (int i = first; i < first + 3; i++) {`,
          `    if (v[i] < 0 || v[i] > 255) {`,
          `      ${say(() => t.badValue(n, t.hintPixels(String(last))))}`,
          `      return 1;`,
          `    }`,
          `  }`,
          `  // ${oneLine(c.pixelsShow)}`,
          `  uint32_t colour = ${n}.Color(v[first], v[first + 1], v[first + 2]);`,
          `  if (words == 3) {`,
          `    ${n}.fill(colour);`,
          `    ${n}.show();`,
          `    ${say((a, b, e) => t.pixelsAll(n, a, b, e), "v[0]", "v[1]", "v[2]")}`,
          `  } else {`,
          `    ${n}.setPixelColor(v[0], colour);`,
          `    ${n}.show();`,
          `    ${say((a, b, e, f) => t.pixelsOne(n, a, b, e, f), "v[0]", "v[1]", "v[2]", "v[3]")}`,
          `  }`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "lcd": {
        // The backpack's port expander over Wire, with no library: P0 RS, P2 E, P3 the backlight, P4-P7 the data lines.
        funcs.push(...lcdCpp(n, oneLine(c.lcdPort), oneLine(c.lcdNibble), d.address), "");
        setup.push(`// ${oneLine(c.lcdBegin)}`, ...lcdSetupCpp(n));
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg.length() == 0) { ${say(() => t.badValue(n, t.hintText))} return 1; }`,
          `  ${n}_byte(0x01, 0); delay(2);`,
          `  // ${oneLine(c.lcdRows)}`,
          `  for (int row = 0; row < ${LCD_ROWS}; row++) {`,
          `    if ((int)arg.length() <= row * ${LCD_COLUMNS}) break;`,
          `    ${n}_byte(row == 0 ? 0x80 : 0xC0, 0);`,
          `    for (int i = row * ${LCD_COLUMNS}; i < (row + 1) * ${LCD_COLUMNS} && i < (int)arg.length(); i++) ${n}_byte(arg.charAt(i), 1);`,
          `  }`,
          `  ${say(() => t.oledShown(n))}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "spicam": {
        addInclude("<SPI.h>");
        ensureMode(d.cs, "OUTPUT");
        funcs.push(...arducamCpp(n, d.cs.constName, ARDUCAM_NOTES[lang]), "");
        // One SPI.begin() however many parts share the port; this one names MISO too, so it replaces a screen's (which leaves MISO out).
        const line = arducamSpiBeginCpp(boardType, d.sck.constName, d.miso.constName, d.mosi.constName);
        const at = setup.findIndex((x) => x.startsWith("SPI.begin("));
        if (at < 0) setup.push(`// ${oneLine(c.cameraSpi)}`, line);
        else if (setup[at].endsWith(", -1, " + d.mosi.constName + ");")) setup[at] = line;
        if (!setup.includes("Wire.begin();")) setup.push("Wire.begin();");
        setup.push(`digitalWrite(${d.cs.constName}, HIGH);`);
        funcs.push(
          `void read_${n}() {`,
          `  bool jpeg = false;`,
          `  long size = ${n}_capture(&jpeg);`,
          `  if (size == -1) {`,
          `    ${say(() => t.cameraNoSpi(n))}`,
          `  } else if (size == -2) {`,
          `    ${say(() => t.cameraNoSensor(n))}`,
          `  } else if (size == -3) {`,
          `    ${say(() => t.cameraNoFrame(n))}`,
          `  } else if (size < 0) {`,
          `    ${say(() => t.cameraEmpty(n))}`,
          `  } else if (jpeg) {`,
          `    ${say((v) => t.cameraPicture(n, v), "String(size)")}`,
          `  } else {`,
          `    ${say((v) => t.cameraNotJpeg(n, v), "String(size)")}`,
          `  }`,
          `}`,
          "",
        );
        break;
      }
      case "screen": {
        addInclude("<SPI.h>");
        ensureMode(d.cs, "OUTPUT");
        if (d.dc) ensureMode(d.dc, "OUTPUT");
        if (d.rst) ensureMode(d.rst, "OUTPUT");
        if (d.backlight) ensureMode(d.backlight, "OUTPUT");
        const { width, height } = SCREEN_SPECS[d.type];
        funcs.push(...screenCpp(d.type, n, { cs: d.cs.constName, dc: d.dc?.constName ?? "", rst: d.rst?.constName ?? null }, SCREEN_NOTES[lang]), "");
        if (!funcs.includes(SCREEN_COLOUR_FUNC))
          funcs.push(
            `// ${oneLine(c.screenColour)}`,
            SCREEN_COLOUR_FUNC,
            "  w.toLowerCase();",
            ...Object.entries(SCREEN_COLOURS).map(([word, v]) => `  if (w == ${cString(word)}) return 0x${v.toString(16).toUpperCase().padStart(4, "0")};`),
            "  if (w.length() != 4) return -1;",
            "  long v = 0;",
            "  for (int i = 0; i < 4; i++) {",
            "    char ch = w.charAt(i);",
            "    int digit = ch >= '0' && ch <= '9' ? ch - '0' : ch >= 'a' && ch <= 'f' ? ch - 'a' + 10 : -1;",
            "    if (digit < 0) return -1;",
            "    v = v * 16 + digit;",
            "  }",
            "  return v;",
            "}",
            "",
          );
        if (!funcs.includes(PARSE_NUMBERS)) funcs.push(...parseNumbersFunc(c.parseNumbers));
        // One SPI.begin() however many screens there are: they share the port, each with its own CS.
        const begin = `// ${oneLine(c.screenSpi)}`;
        if (!setup.includes(begin) && !setup.some((x) => x.startsWith("SPI.begin("))) setup.push(begin, spiBeginCpp(boardType, d.sck.constName, d.mosi.constName));
        setup.push(
          `digitalWrite(${d.cs.constName}, ${SCREEN_SPECS[d.type].protocol === "sharp" ? "LOW" : "HIGH"});`, // the Sharp screen's CS is active HIGH
          ...(d.backlight ? [`digitalWrite(${d.backlight.constName}, HIGH);`] : []),
          `${n}_start();`,
          `${n}_fill(0x0000);`,
        );
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg == "text" || arg.startsWith("text ")) {`,
          `    String words = arg.substring(4);`,
          `    words.trim();`,
          `    if (words.length() == 0) { ${say(() => t.badValue(n, t.hintScreen))} return 1; }`,
          `    ${n}_text(words.c_str(), 0, 0, 0xFFFF, 0x0000);`,
          `  } else if (arg == "rect" || arg.startsWith("rect ")) {`,
          `    String words = arg.substring(4);`,
          `    words.trim();`,
          `    int gap = words.lastIndexOf(' ');`,
          `    long v[4];`,
          `    long colour = gap < 0 ? -1 : screenColour(words.substring(gap + 1));`,
          `    if (colour < 0 || parseNumbers(words.substring(0, gap), v, 4) != 4 || v[0] < 0 || v[0] >= ${width} || v[1] < 0 || v[1] >= ${height} || v[2] < 1 || v[2] > ${width} || v[3] < 1 || v[3] > ${height}) {`,
          `      ${say(() => t.badValue(n, t.hintScreen))}`,
          `      return 1;`,
          `    }`,
          `    ${n}_rect(v[0], v[1], v[2], v[3], colour);`,
          `  } else {`,
          `    long colour = screenColour(arg);`,
          `    if (colour < 0) { ${say(() => t.badValue(n, t.hintScreen))} return 1; }`,
          `    ${n}_fill(colour);`,
          `  }`,
          `  ${say(() => t.oledShown(n))}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "matrix": {
        ensureMode(d.din, "OUTPUT");
        ensureMode(d.cs, "OUTPUT");
        ensureMode(d.clk, "OUTPUT");
        funcs.push(
          ...matrixCpp(n, { din: d.din.constName, cs: d.cs.constName, clk: d.clk.constName }, oneLine(c.matrixSend)),
          "",
          `int ${n}_hex(char ch) {`,
          `  if (ch >= '0' && ch <= '9') return ch - '0';`,
          `  if (ch >= 'a' && ch <= 'f') return ch - 'a' + 10;`,
          `  if (ch >= 'A' && ch <= 'F') return ch - 'A' + 10;`,
          `  return -1;`,
          `}`,
          "",
        );
        setup.push(`// ${oneLine(c.matrixBegin)}`, ...matrixSetupCpp(n));
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg == "on" || arg == "off") {`,
          `    for (uint8_t row = 0; row < 8; row++) ${n}_send(row + 1, arg == "on" ? 0xFF : 0);`,
          `    ${say(() => t.oledShown(n))}`,
          `    return 1;`,
          `  }`,
          `  bool ok = arg.length() == 16;`,
          `  for (unsigned int i = 0; ok && i < 16; i++) ok = ${n}_hex(arg.charAt(i)) >= 0;`,
          `  if (!ok) { ${say(() => t.badValue(n, t.hintMatrix))} return 1; }`,
          `  // ${oneLine(c.matrixRows)}`,
          `  for (uint8_t row = 0; row < 8; row++) ${n}_send(row + 1, ${n}_hex(arg.charAt(row * 2)) * 16 + ${n}_hex(arg.charAt(row * 2 + 1)));`,
          `  ${say(() => t.oledShown(n))}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "digits8": {
        ensureMode(d.din, "OUTPUT");
        ensureMode(d.cs, "OUTPUT");
        ensureMode(d.clk, "OUTPUT");
        funcs.push(...digits8Cpp(n, { din: d.din.constName, cs: d.cs.constName, clk: d.clk.constName }, { send: oneLine(c.matrixSend), codeB: oneLine(c.digitsCodeB) }), "");
        setup.push(...digits8SetupCpp(n));
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg.length() == 0) { ${say(() => t.badValue(n, t.hintDigits8))} return 1; }`,
          `  ${n}_show(arg);`,
          `  ${say(() => t.oledShown(n))}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "tm1637": {
        ensureMode(d.clk, "OUTPUT");
        ensureMode(d.dio, "OUTPUT");
        funcs.push(...tm1637Cpp(n, { clk: d.clk.constName, dio: d.dio.constName }, { bits: oneLine(c.tmBits), font: oneLine(c.tmFont) }), "");
        setup.push(`${n}_show("");`);
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg.length() == 0) { ${say(() => t.badValue(n, t.hintTm1637))} return 1; }`,
          `  ${n}_show(arg);`,
          `  ${say(() => t.oledShown(n))}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "alpha": {
        funcs.push(...alphaCpp(n, { font: oneLine(c.alphaFont), ram: oneLine(c.alphaRam).replace("0x70", hexAddress(d.address)) }, d.address), "");
        if (!setup.includes("Wire.begin();")) setup.push("Wire.begin();");
        setup.push(...alphaSetupCpp(n));
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg.length() == 0) { ${say(() => t.badValue(n, t.hintAlpha))} return 1; }`,
          `  ${n}_show(arg);`,
          `  ${say(() => t.oledShown(n))}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "epaper": {
        for (const p of [d.din, d.clk, d.cs, d.dc, d.rst]) ensureMode(p, "OUTPUT");
        ensureMode(d.busy, "INPUT");
        funcs.push(
          ...epaperCpp(
            n,
            { din: d.din.constName, clk: d.clk.constName, cs: d.cs.constName, dc: d.dc.constName, rst: d.rst.constName, busy: d.busy.constName },
            { spi: oneLine(c.epaperSpi), init: oneLine(c.epaperInit), wait: oneLine(c.epaperWait) },
          ),
          "",
          `void read_${n}() {`,
          `  if (digitalRead(${d.busy.constName}) == HIGH) {`,
          `    ${say(() => t.epaperBusy(n))}`,
          `  } else {`,
          `    ${say(() => t.epaperReady(n))}`,
          `  }`,
          `}`,
          "",
        );
        setup.push(`digitalWrite(${d.cs.constName}, HIGH);`, `digitalWrite(${d.rst.constName}, HIGH);`);
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg.length() == 0) { read_${n}(); return 1; }`,
          `  uint8_t mode = arg == "white" ? 0 : arg == "black" ? 1 : arg == "stripes" ? 2 : arg == "box" ? 3 : 255;`,
          `  if (mode == 255) { ${say(() => t.badValue(n, t.hintEpaper))} return 1; }`,
          `  ${n}_show(mode);`,
          `  ${say(() => t.epaperRefreshing(n))}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
      case "oled": {
        const screen = oledScreen(d.type);
        const g = `${n}Display`;
        // The text goes in rows of `columns` characters, `rows` of them, each 16 pixels down (R197: a smaller glass holds fewer).
        if (screen.arduino.lib === "u8g2") {
          // The SH1106 and the 0.49 inch module need a driver that knows their column offset: U8g2's.
          addInclude("<U8g2lib.h>");
          globals.push(`${screen.arduino.ctor} ${g}(U8G2_R0, U8X8_PIN_NONE);`);
          setup.push(...(d.address === OLED_ADDRESS ? [] : [`${g}.setI2CAddress(0x${d.address.toString(16)} * 2);`]), `${g}.begin();`, `${g}.setFont(u8g2_font_8x13_tf);`);
          setCases.push(
            `if (name == ${q}) {`,
            `  if (arg.length() == 0) { ${say(() => t.badValue(n, t.hintText))} return 1; }`,
            `  ${g}.clearBuffer();`,
            `  // ${oneLine(c.oledRows)}`,
            `  for (int row = 0; row < ${screen.rows}; row++) {`,
            `    if ((int)arg.length() <= row * ${screen.columns}) break;`,
            `    ${g}.drawStr(0, ${OLED_ROW_PX} * row + 13, arg.substring(row * ${screen.columns}, (row + 1) * ${screen.columns}).c_str());`,
            `  }`,
            `  ${g}.sendBuffer();`,
            `  ${say(() => t.oledShown(n))}`,
            `  return 1;`,
            `}`,
          );
          break;
        }
        addInclude("<Adafruit_GFX.h>");
        addInclude("<Adafruit_SSD1306.h>");
        globals.push(`Adafruit_SSD1306 ${g}(${screen.width}, ${screen.height}, &Wire, -1);`);
        setup.push(`${g}.begin(SSD1306_SWITCHCAPVCC, 0x${d.address.toString(16)});`, `${g}.setTextSize(1);`, `${g}.setTextColor(SSD1306_WHITE);`);
        setCases.push(
          `if (name == ${q}) {`,
          `  if (arg.length() == 0) { ${say(() => t.badValue(n, t.hintText))} return 1; }`,
          `  ${g}.clearDisplay();`,
          `  // ${oneLine(c.oledRows)}`,
          `  for (int row = 0; row < ${screen.rows}; row++) {`,
          `    if ((int)arg.length() <= row * ${screen.columns}) break;`,
          `    ${g}.setCursor(0, ${OLED_ROW_PX} * row);`,
          `    ${g}.print(arg.substring(row * ${screen.columns}, (row + 1) * ${screen.columns}));`,
          `  }`,
          `  ${g}.display();`,
          `  ${say(() => t.oledShown(n))}`,
          `  return 1;`,
          `}`,
        );
        break;
      }
    }
  }
  if (needsWire) addInclude("<Wire.h>");

  // Dispatch helpers.
  funcs.push(
    "bool isNumber(const String& s) {",
    "  if (s.length() == 0) return false;",
    "  for (unsigned int i = 0; i < s.length(); i++) {",
    "    char ch = s.charAt(i);",
    "    if (!(isDigit(ch) || (i == 0 && s.length() > 1 && (ch == '-' || ch == '+')))) return false;",
    "  }",
    "  return true;",
    "}",
    "",
    "// 0 = no such device, 1 = it gives readings, 2 = it is an output",
    "int kindOf(const String& n) {",
    ...kindLine.map((l) => `  ${l}`),
    "  return 0;",
    "}",
    "",
    "void readDevice(const String& name) {",
    ...readCases.map((l) => `  ${l}`),
    "}",
    "",
    "void readEverything() {",
    ...(readAll.length ? readAll.map((l) => `  ${l}`) : [`  ${say(() => t.nothingToRead)}`]),
    "}",
    "",
    "// Returns 1 once the command is handled, 0 for a name that is not an output.",
    "int setDevice(const String& name, const String& arg) {",
    ...setCases.map((l) => `  ${l}`),
    "  return 0;",
    "}",
    "",
    "void printHelp() {",
    ...helpLines(t, devices).map((l) => `  Serial.println(${flash(l)});`),
    "}",
    "",
    "String watchName = \"\";",
    "unsigned long watchEvery = 500;",
    "unsigned long lastWatch = 0;",
    "",
    "void handleLine(String text) {",
    "  text.trim();",
    "  if (text.length() == 0) return;",
    "  int space = text.indexOf(' ');",
    "  String word = space < 0 ? text : text.substring(0, space);",
    "  String rest = space < 0 ? \"\" : text.substring(space + 1);",
    "  rest.trim();",
    "  if (word == \"help\") {",
    "    printHelp();",
    "  } else if (word == \"read\") {",
    "    if (rest.length() == 0) {",
    "      readEverything();",
    "    } else if (kindOf(rest) == 0) {",
    `      ${say((v) => t.noDevice(v), "rest")}`,
    "    } else if (kindOf(rest) == 2) {",
    `      ${say((v) => t.notReadable(v), "rest")}`,
    "    } else {",
    "      readDevice(rest);",
    "    }",
    "  } else if (word == \"stop\") {",
    "    if (watchName.length() > 0) {",
    "      watchName = \"\";",
    `      ${say(() => t.watchStopped)}`,
    "    } else {",
    `      ${say(() => t.watchNone)}`,
    "    }",
    "  } else if (word == \"watch\") {",
    "    int gap = rest.indexOf(' ');",
    "    String target = gap < 0 ? rest : rest.substring(0, gap);",
    "    String every = gap < 0 ? \"500\" : rest.substring(gap + 1);",
    "    every.trim();",
    "    if (target.length() == 0 || !isNumber(every) || every.toInt() < 50 || every.toInt() > 60000) {",
    `      ${say(() => t.watchUsage)}`,
    "    } else if (kindOf(target) == 0) {",
    `      ${say((v) => t.noDevice(v), "target")}`,
    "    } else if (kindOf(target) == 2) {",
    `      ${say((v) => t.notReadable(v), "target")}`,
    "    } else {",
    "      watchName = target;",
    "      watchEvery = every.toInt();",
    "      lastWatch = millis();",
    `      ${say((a, b) => t.watching(a, b), "target", "watchEvery")}`,
    "    }",
    "  } else if (kindOf(word) == 1) {",
    "    if (rest.length() == 0) {",
    "      readDevice(word);",
    "    } else {",
    `      ${say((v) => t.notSettable(v), "word")}`,
    "    }",
    "  } else if (kindOf(word) == 2) {",
    "    setDevice(word, rest);",
    "  } else {",
    `    ${say((v) => t.unknownCommand(v), "text")}`,
    "  }",
    "}",
    "",
  );
  return { includes, globals, setup, funcs, loop };
}

/**
 * The console sketch for one board, or null when the board's language isn't
 * Arduino. It starts with the pin setup code's header, constants and setup()
 * pin modes, unchanged, and adds the console to them.
 */
export function consoleSketch(design: Design, boardId: string, lang: Lang): { code: string; filename: string } | null {
  const placed = design.parts.find((p) => p.id === boardId);
  if (!placed || boardLanguage(placed.type) !== "arduino") return null;
  const base = pinSetup(design, boardId, lang);
  const devices = consoleDevices(design, boardId);
  if (!base || !devices) return null;
  const t = SERIAL_MONITOR[lang];

  const marker = "void setup() {\n";
  const at = base.code.indexOf(marker);
  const end = base.code.indexOf("\n}\n", at);
  if (at < 0 || end < 0) return null;
  const head = base.code.slice(0, at);
  const setupBody = base.code.slice(at + marker.length, end).split("\n").filter((l) => l.trim() !== "");

  const body = sketchBody(devices, lang, placed.type);

  // Includes go after the header comments, before the constants.
  const include = (x: string) => `#include ${x}` + (x === "<ESP32Servo.h>" ? ` // ${oneLine(t.comments.esp32Servo)}` : "");
  const headLines = head.split("\n");
  let k = 0;
  while (k < headLines.length && headLines[k].startsWith("//")) k++;
  const out: string[] = [...headLines.slice(0, k)];
  const neo = body.includes.includes("<Adafruit_NeoPixel.h>");
  const incs = ["<Servo.h>", "<ESP32Servo.h>", "<SoftwareSerial.h>", "<SCServo.h>", "<SPI.h>", "<Wire.h>", "<Adafruit_GFX.h>", "<Adafruit_SSD1306.h>", "<U8g2lib.h>"].filter((x) => body.includes.includes(x));
  const neoLines = neo ? NEO_GUARD(oneLine(t.comments.pixelsMissing)) : [];
  if (k > 0 && headLines[k] === "" && (incs.length || neo)) {
    out.push("", ...incs.map(include), ...neoLines);
  } else if (incs.length || neo) out.push(...incs.map(include), ...neoLines);
  out.push(...headLines.slice(k));
  while (out[out.length - 1] === "") out.pop();
  out.push("");
  out.push(`// ${oneLine(t.comments.protocol)}`, "String inputLine = \"\";");
  if (body.globals.length) out.push(...body.globals);
  out.push("");
  out.push("void setup() {", ...setupBody);
  out.push("  Serial.begin(115200);", ...body.setup.map((l) => `  ${l}`));
  out.push(...t.banner(design.name, placed.name).map((l) => `  Serial.println(${flash(l)});`), "}", "");
  out.push(...body.funcs);
  out.push(
    "void loop() {",
    "  while (Serial.available()) {",
    "    char ch = Serial.read();",
    "    if (ch == '\\n') {",
    "      handleLine(inputLine);",
    "      inputLine = \"\";",
    "    } else if (ch != '\\r') {",
    "      inputLine += ch;",
    "    }",
    "  }",
    "  if (watchName.length() > 0 && millis() - lastWatch >= watchEvery) {",
    "    lastWatch = millis();",
    "    readDevice(watchName);",
    "  }",
    ...body.loop.map((l) => `  ${l}`),
    "}",
  );
  return { code: out.join("\n") + "\n", filename: base.filename };
}
