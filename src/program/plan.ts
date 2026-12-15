// What a starter program does with each part of a design, before any code is
// written: for one board, the parts wired to it that a program can use (a
// `Job` each, with the board pins from pinSetupModel), and the ones it can't,
// each with its reason. Pure, and the same for every language: the languages'
// own limits (no analog inputs on a Pi, Hobot.GPIO's PWM range) are read here
// so the writers (cpp.ts, python.ts) only spell what the plan says.
//
// A part with a *problem* raised against it is left out: driving it may harm
// it. One that is only to finish is used when the pins it needs are wired,
// because the wiring guides' two-part designs have no supply in them.

import { runChecks } from "../checks";
import { analyzePower, buildNets, pinKey } from "../checks/nets";
import { farContacts, switchPairs } from "../checks/switches";
import type { Design, PlacedPart } from "../design/types";
import { i2cBus, pinSetupModel } from "../export/pinSetupModel";
import type { SetupModel, SetupPin } from "../export/pinSetupModel";
import type { Lang } from "../i18n/lang";
import { isCustomPartId } from "../parts/custom";
import { getPart } from "../parts/catalog";
import { linuxSerialPortOf, softSerialRxPins, spareSerialPorts } from "../parts/serialPorts";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PinDef } from "../parts/types";
import { ARDUCAM_SENSOR_ADDRESS } from "../sim/devices/arducamMath";
import { BH1750_ADDRESS, BH1750_ADDRESS_HIGH } from "../sim/devices/bh1750Math";
import { BNO085_ADDRESS, BNO085_ADDRESS_HIGH } from "../sim/devices/bno085Math";
import { CLIMATE_ADDRESSES } from "../sim/devices/bme280Math";
import { DS3231_ADDRESS } from "../sim/devices/ds3231Math";
import { MAX17048_ADDRESS } from "../sim/devices/max17048Math";
import { HUSB238_ADDRESS } from "../sim/devices/husb238Math";
import { H_BRIDGES } from "../sim/devices/hBridge";
import { PCA9685_ADDRESS } from "../sim/devices/pca9685Math";
import { VL53L0X_ADDRESS } from "../sim/devices/vl53l0xMath";
import { ledCount } from "../sim/devices/ws2812b";
import { SCREEN_SPECS, isScreenType, type ScreenType } from "../sim/devices/screenMath";
import { linuxChipSelect } from "../sim/devices/screenCode";
import { behindDrivers } from "../sim/servoDrivers";
import { throughShifters } from "../sim/shifters";
import { HT16K33_ADDRESS } from "../sim/devices/ht16k33";
import { IMU_ADDRESS, LCD_ADDRESS, OLED_ADDRESS, megaSerial } from "../sim/sketchText";

/** A board pin a job uses. `through` is the level shifter its signal passes, if one does. */
export type Pin = { sp: SetupPin; def: PinDef; through?: string };
/** A pin set to one level at the start and left there. */
export type Hold = { pin: Pin; high: boolean; why: "address" | "enable" | "dataMode" | "fullStep" };

/** How one part's serial port is opened on this board. */
export type SerialPort =
  | { kind: "mega"; name: string } // Serial1, Serial2 or Serial3
  | { kind: "soft" } // SoftwareSerial
  | { kind: "esp"; uart: number } // HardwareSerial(n) on any pins
  | { kind: "pico"; uart: number }
  | { kind: "device"; path: string; overlay: string | null };

/** What a digital sensor's two levels mean. */
export type State = "pressed" | "released" | "dark" | "light" | "obstacle" | "clear" | "motion" | "still" | "low" | "high";

type Base = { id: string; holds?: Hold[]; shifters?: string[] };
export type Wheel = {
  /** The motor part on this bridge, if one is wired there. */
  motor: string | null;
  out: [string, string]; // the driver's two output pins
  forward: Pin | null;
  back: Pin | null;
  speed: Pin | null;
  encoder: { a: Pin; b: Pin } | null;
};
export type Job = Base &
  (
    | { kind: "distance"; trig: Pin; echo: Pin }
    | { kind: "level"; what: "button" | "line" | "obstacle" | "motion"; pin: Pin; low: State; high: State; pull: "up" | "external" | null }
    | { kind: "analog"; pin: Pin; what: "light" | "soil" | "pot" | "line" }
    | { kind: "joystick"; x: Pin | null; y: Pin | null; sw: Pin | null }
    | { kind: "encoder"; clk: Pin; dt: Pin; sw: Pin | null }
    | { kind: "dht"; pin: Pin }
    | { kind: "imu"; address: number }
    | { kind: "climate" }
    | { kind: "lux" }
    | { kind: "fuel" }
    | { kind: "pd" }
    | { kind: "orientation" }
    | { kind: "tof" }
    | { kind: "clock" }
    | { kind: "gps"; rx: Pin; port: SerialPort }
    | { kind: "bluetooth"; rx: Pin; tx: Pin; port: SerialPort }
    | { kind: "busServos"; rx: Pin; tx: Pin; port: SerialPort; servos: { part: string; bus: number }[] }
    | { kind: "servo"; pin: Pin }
    | { kind: "servoDriver"; servos: { part: string | null; channel: number }[] }
    | { kind: "motors"; wheels: Wheel[]; standby: Pin | null }
    | { kind: "stepper"; motor: string | null; step: Pin; dir: Pin | null; enable: Pin | null; wake: Pin[] }
    | { kind: "relay"; pin: Pin }
    | { kind: "led"; pin: Pin }
    | { kind: "buzzer"; pin: Pin }
    | { kind: "pixels"; pin: Pin; count: number }
    | { kind: "oled"; type: string } // `type`: which OLED (R197), for its size and driver
    | { kind: "lcd" }
    | { kind: "matrix"; din: Pin; cs: Pin; clk: Pin }
    | { kind: "digits8"; din: Pin; cs: Pin; clk: Pin }
    | { kind: "tm1637"; clk: Pin; dio: Pin }
    | { kind: "alpha" }
    | { kind: "epaper"; din: Pin; clk: Pin; cs: Pin; dc: Pin; rst: Pin; busy: Pin }
    // A colour screen on the board's SPI port (R198): SCK and MOSI on the port's pins, CS, DC and RST plain outputs, a wired backlight held high.
    | { kind: "screen"; type: ScreenType; sck: Pin; mosi: Pin; cs: Pin; dc: Pin | null; rst: Pin | null; backlight: Pin | null }
    // The Arducam Mini 2MP Plus (R203): SPI for the ArduChip and the picture (CS a plain output), the sensor on the program's I²C bus.
    | { kind: "spicam"; sck: Pin; mosi: Pin; miso: Pin; cs: Pin }
  );
export type JobOf<K extends Job["kind"]> = Extract<Job, { kind: K }>;

/** The regulators that get a reason in the list of what is left out (R205); other supplies are not listed. */
const REGULATORS: ReadonlySet<string> = new Set(["pololu-s9v11f5", "pololu-s9v11f3s5"]);

/** Why a part wired to the board is not in the program. */
export type Reason =
  | { why: "problem" }
  | { why: "pins"; pins: string[] } // the part's pins that still need a wire the program could use
  | { why: "noAnalog" | "notAnalogPin" | "dhtTiming" | "servoPwm" | "servoPwmPin" | "pixelsPin" | "tofLibrary" | "spiPins" | "cameraSpi" | "sharpRam" | "sharpCs" }
  | { why: "i2cPins" | "secondBus" }
  | { why: "sameAddress"; other: string }
  | { why: "sharedPin"; other: string }
  | { why: "consolePins" | "serialPin" | "serialBusy" | "serialFast" }
  | { why: "switchSide" | "shifterIdle" | "motorIdle" | "usbOnly" | "noBusServo" }
  | { why: "regulator" | "radio" | "lidar" | "camera" | "hdmi" | "otherBoard" | "ownPart" | "unknown" };

/** The one I²C bus the program opens: its two board pins, and where Linux or MicroPython finds it. */
export type Bus = { sda: Pin; scl: Pin; bus: number | null; controller: string | null };

export type ProgramPlan = {
  designName: string;
  board: PlacedPart;
  setup: SetupModel;
  jobs: Job[];
  left: { id: string; reason: Reason }[];
  covered: string[];
  bus: Bus | null;
  problems: number;
  todos: number;
};

// The pins a board's USB-to-serial link uses, which the program prints
// through, by catalog cap: the Uno's, Nano's and Mega's D0 and D1 ("Serial"),
// and the UART0 pins of the ESP32 boards, which their USB-to-UART bridge
// holds (the catalog's comments on those pins cite each board's page).
const CONSOLE_PINS: Record<string, readonly string[]> = {
  "arduino-uno-r3": ["d0", "d1"],
  "arduino-nano": ["d0", "d1"],
  "arduino-mega-2560-r3": ["d0", "d1"],
  "esp32-devkitc": ["gpio1", "gpio3"],
  "esp32-s3-devkitc-1": ["gpio43", "gpio44"],
  "esp32-c3-devkitm-1": ["gpio20", "gpio21"],
};

// The device of the header's UART on the RDK boards (pins 8 and 10), from
// each board's UART page, which lab/src/boards.ts quotes: "for RDK X3 choose
// to test /dev/ttyS3, for RDK X5 choose to test /dev/ttyS1"
// (https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/03_Basic_Application/01_40pin_user_sample/uart.md);
// "on RDK S100, test /dev/ttyS2"
// (https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/03_Basic_Application/03_40pin_user_guide/01_s100/04_uart.md).
const RDK_SERIAL: Record<string, string> = {
  "rdk-x5": "/dev/ttyS1",
  "rdk-x3": "/dev/ttyS3",
  "rdk-x3-module": "/dev/ttyS3",
  "rdk-s100": "/dev/ttyS2",
};

// Hobot.GPIO has hardware PWM only. "Supported frequency range: X3: 48KHz ~
// 192MHz X5: 0.05HZ ~ 1MHZ" and "By default, PWM3 is enabled on the RDK X5",
// whose two outputs are header pins 32 and 33
// (https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/03_Basic_Application/01_40pin_user_sample/pwm.md);
// the S100's page gives 48 kHz to 192 MHz
// (https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/03_Basic_Application/03_40pin_user_guide/01_s100/03_pwm.md).
// So of the RDK boards only the X5 can make a servo's 50 Hz signal.
const RDK_SERVO_PINS: Record<string, readonly string[]> = { "rdk-x5": ["32", "33"] };

// The Linux boards' WS2812B data goes out of the SPI MOSI pin (see
// src/sim/py/pixels.ts): GPIO10 on the Pi, header pin 19 on the RDK boards.
const PIXEL_PIN = { gpiozero: "10", hobot: "19" } as const;

const SERVOS = new Set(["sg90", "mg90s", "mg996r"]);
const CAMERAS = /camera|realsense/;

const clean = (v: Job): Job => {
  if (!v.holds?.length) delete v.holds;
  if (!v.shifters?.length) delete v.shifters;
  return v;
};

/** The plan for one board, or null where there is no pin setup code for it. */
export function programPlan(d: Design, boardId: string, lang: Lang): ProgramPlan | null {
  const setup = pinSetupModel(d, boardId);
  const board = d.parts.find((p) => p.id === boardId);
  const boardDef = board && getPart(board.type);
  if (!setup || !board || !boardDef) return null;
  const language = setup.language;
  const python = language !== "arduino";
  const boardPins = new Map(resolvePins(boardDef, { ...defaultSettings(boardDef), ...board.settings }).map((p) => [p.id, p]));

  const warnings = runChecks(d, lang);
  const troubled = new Set(warnings.filter((w) => w.severity === "problem").flatMap((w) => w.parts));
  const partOf = new Map(d.parts.map((p) => [p.id, p]));
  const typeOf = (id: string) => partOf.get(id)?.type ?? "";

  // Which board pin each part's pin reaches: its own wire, else through a level shifter's channel.
  const isShifter = (id: string) => typeOf(id) === "level-shifter-bss138";
  const conducting = new Set(d.parts.filter((p) => isShifter(p.id) && !troubled.has(p.id)).map((p) => p.id));
  const through = throughShifters(d, setup, boardId, conducting).partners;
  const reach = new Map<string, Map<string, Pin>>();
  const join = (part: string, pin: string, at: Pin) => {
    const mine = reach.get(part) ?? new Map<string, Pin>();
    if (!mine.has(pin)) mine.set(pin, at);
    reach.set(part, mine);
  };
  const otherBoards = new Set<string>();
  for (const sp of setup.pins) {
    const def = boardPins.get(sp.boardPin);
    if (!def) continue;
    for (const r of sp.partners) join(r.part, r.pin, { sp, def });
    for (const r of through.get(sp.boardPin) ?? []) join(r.part, r.pin, { sp, def, through: r.through });
    if (sp.otherBoard) otherBoards.add(sp.otherBoard.part);
  }

  // What a pin's net holds with no code at all: ground, a supply, or neither.
  const nets = buildNets(d);
  const power = analyzePower(d, nets);
  const netOf = new Map<string, (typeof nets)[number]>();
  for (const n of nets) for (const p of n.pins) netOf.set(pinKey(p.ref), n);
  const fixed = (part: string, pin: string): "low" | "high" | null => {
    const n = netOf.get(pinKey({ part, pin }));
    if (!n) return null;
    if (n.pins.some((p) => p.def.kind === "ground")) return "low";
    return power.netVolts.has(n.id) || n.pins.some((p) => p.def.kind === "power-out" || p.def.kind === "power-rail") ? "high" : null;
  };

  const jobs: Job[] = [];
  const left: ProgramPlan["left"] = [];
  const covered = new Set<string>();
  // Board pins in use. A shared one ("aux": an enable, a display's clock) may serve several parts; any other only one.
  const owner = new Map<string, { part: string; aux: boolean }>();
  let shifters: string[] = [];
  let claims: { pin: Pin; aux: boolean }[] = [];

  const at = (part: string, pin: string): Pin | null => reach.get(part)?.get(pin) ?? null;
  const consolePins = CONSOLE_PINS[board.type] ?? [];
  const onConsole = (p: Pin) => consolePins.includes(p.sp.boardPin);
  const canDrive = (p: Pin) => (p.def.caps ?? []).includes("out") && !p.sp.otherBoard;
  const canRead = (p: Pin) => !p.def.analogOnly && !p.sp.otherBoard;
  const take = (p: Pin, aux = false): Pin => {
    claims.push({ pin: p, aux });
    if (p.through) shifters.push(p.through);
    return p;
  };
  /** The part's pin as one the code can drive, or null. */
  const out = (part: string, pin: string, aux = false): Pin | null => {
    const p = at(part, pin);
    return p && canDrive(p) ? take(p, aux) : null;
  };
  const input = (part: string, pin: string): Pin | null => {
    const p = at(part, pin);
    return p && canRead(p) ? take(p) : null;
  };
  /** Hold a pin at a level, when it is on a board pin at all. */
  const hold = (part: string, pin: string, high: boolean, why: Hold["why"]): Hold[] => {
    const p = out(part, pin, true);
    return p ? [{ pin: p, high, why }] : [];
  };
  const label = (part: string, pin: string) => {
    const def = getPart(typeOf(part));
    const placed = partOf.get(part);
    return (def && placed && resolvePins(def, { ...defaultSettings(def), ...placed.settings }).find((x) => x.id === pin)?.label) || pin;
  };
  const missing = (part: string, ...pins: string[]): Reason => ({ why: "pins", pins: pins.map((p) => label(part, p)) });

  // ---- the I²C bus: the first part's, and every part on it
  let bus: Bus | null = null;
  const addresses = new Map<number, string[]>(); // address -> part ids
  const i2cLine = (p: Pin, line: "sda" | "scl") => {
    const cap = `i2c-${line}` as const;
    if (language === "arduino") return (p.def.caps ?? []).includes(cap) || (board.type.startsWith("esp32") && canDrive(p));
    const l = i2cBus(board.type, p.sp.number);
    return !!l && l.line === line && (p.def.caps ?? []).includes(cap) && (language === "hobot" || l.bus !== undefined);
  };
  /** Put a part on the program's bus, or say why not. */
  const onBus = (part: string, sdaPin: string, sclPin: string, address: number): Reason | null => {
    const sda = at(part, sdaPin);
    const scl = at(part, sclPin);
    if (!sda || !scl) return missing(part, ...[sda ? "" : sdaPin, scl ? "" : sclPin].filter(Boolean));
    const a = i2cBus(board.type, sda.sp.number);
    const b = i2cBus(board.type, scl.sp.number);
    if (!i2cLine(sda, "sda") || !i2cLine(scl, "scl") || (python && a?.controller !== b?.controller)) return { why: "i2cPins" };
    if (bus && (bus.sda.sp.boardPin !== sda.sp.boardPin || bus.scl.sp.boardPin !== scl.sp.boardPin)) return { why: "secondBus" };
    const twin = addresses.get(address)?.find((id) => id !== part);
    if (twin) return { why: "sameAddress", other: twin };
    bus ??= { sda, scl, bus: a?.bus ?? null, controller: a?.controller ?? null };
    for (const p of [sda, scl]) if (p.through) shifters.push(p.through);
    return null;
  };
  // Addresses first: two parts that share one would both answer, so neither is read.
  const addressOf = (id: string): number | null => {
    switch (typeOf(id)) {
      case "mpu6050-gy521":
        return fixed(id, "ad0") === "high" ? IMU_ADDRESS + 1 : IMU_ADDRESS;
      case "bme280":
        return fixed(id, "sdo") === "low" ? CLIMATE_ADDRESSES[1] : CLIMATE_ADDRESSES[0];
      case "bno085":
        return fixed(id, "di") === "high" ? BNO085_ADDRESS_HIGH : BNO085_ADDRESS;
      case "bh1750":
        return fixed(id, "addr") === "high" ? BH1750_ADDRESS_HIGH : BH1750_ADDRESS;
      case "vl53l0x":
        return VL53L0X_ADDRESS;
      case "ds3231":
        return DS3231_ADDRESS;
      case "max17048-fuel-gauge":
        return MAX17048_ADDRESS;
      case "husb238-pd":
        return HUSB238_ADDRESS;
      case "pca9685":
        return PCA9685_ADDRESS;
      case "ssd1306-oled-i2c":
      case "ssd1306-oled-128x32-i2c":
      case "sh1106-oled-i2c":
      case "waveshare-oled-049-i2c":
        return OLED_ADDRESS;
      case "lcd-1602-i2c":
        return LCD_ADDRESS;
      case "ht16k33-alphanumeric":
        return HT16K33_ADDRESS;
      case "arducam-mini-2mp-plus":
        return ARDUCAM_SENSOR_ADDRESS;
      default:
        return null;
    }
  };
  const lineOf = (id: string) => ["sda", "sdi"].map((p) => at(id, p)?.sp.boardPin).find(Boolean);
  for (const p of d.parts) {
    const a = addressOf(p.id);
    if (a !== null && lineOf(p.id)) addresses.set(a, [...(addresses.get(a) ?? []), p.id]);
  }
  // Parts on different buses may share an address: only the ones on the same SDA clash.
  for (const [a, ids] of addresses) addresses.set(a, ids.filter((id) => ids.some((o) => o !== id && lineOf(o) === lineOf(id))));

  // ---- serial ports
  let espPorts = spareSerialPorts(board.type) ?? 0;
  let espNext = 1;
  const taken = new Set<string>();
  const serialPort = (rx: Pin, tx: Pin | null, fast = false): SerialPort | Reason => {
    if (onConsole(rx) || (tx && onConsole(tx))) return { why: "consolePins" };
    const own = (key: string, port: SerialPort): SerialPort | Reason => {
      if (taken.has(key)) return { why: "serialBusy" };
      taken.add(key);
      return port;
    };
    if (board.type.startsWith("esp32")) {
      if (tx && !canDrive(tx)) return { why: "serialPin" };
      if (espPorts < 1) return { why: "serialBusy" };
      espPorts--;
      return { kind: "esp", uart: espNext++ };
    }
    if (language === "arduino") {
      const mega = megaSerial(board.type, rx.sp.boardPin, tx?.sp.boardPin);
      if (mega) return own(mega, { kind: "mega", name: mega });
      if (fast) return { why: "serialFast" };
      const only = softSerialRxPins(board.type);
      if (!canRead(rx) || (tx && !canDrive(tx)) || (only && !only.includes(rx.sp.boardPin))) return { why: "serialPin" };
      return { kind: "soft" };
    }
    if (language === "micropython") {
      // The catalog marks the Pico's default UART0 pair only: GP0 (TX) and GP1 (RX).
      const is = (p: Pin, cap: "uart-tx" | "uart-rx", gp: string) => (p.def.caps ?? []).includes(cap) && p.sp.number === gp;
      return is(rx, "uart-rx", "1") && (!tx || is(tx, "uart-tx", "0")) ? own("0", { kind: "pico", uart: 0 }) : { why: "serialPin" };
    }
    const line = linuxSerialPortOf(board.type, rx.sp.boardPin);
    const lineTx = tx && linuxSerialPortOf(board.type, tx.sp.boardPin);
    if (language === "gpiozero")
      return line?.line === "rx" && (!tx || (lineTx?.line === "tx" && lineTx.port === line.port))
        ? own(line.device, { kind: "device", path: line.device, overlay: line.overlay })
        : { why: "serialPin" };
    const device = RDK_SERIAL[board.type];
    // The S100's other serial pins are its MCU header's, which Linux can't open.
    return device && rx.def.group !== "mcu" && (rx.def.caps ?? []).includes("uart-rx") && (!tx || (tx.def.caps ?? []).includes("uart-tx"))
      ? own(device, { kind: "device", path: device, overlay: null })
      : { why: "serialPin" };
  };

  // ---- one part
  const busServosOf = (adapter: string): string[] => {
    const isServo = (id: string) => typeOf(id) === "sts3215";
    const seen = new Set<string>();
    const queue = [adapter];
    while (queue.length) {
      const here = queue.shift()!;
      for (const c of d.cables) {
        const next = c.a.part === here ? c.b.part : c.b.part === here ? c.a.part : null;
        if (next && isServo(next) && !seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return d.parts.filter((p) => seen.has(p.id)).map((p) => p.id);
  };
  /** The part of one of `types` on either of a driver's two outputs. */
  const motorOn = (driver: string, outs: string[], types: string[]): string | null => {
    for (const o of outs)
      for (const p of netOf.get(pinKey({ part: driver, pin: o }))?.pins ?? []) if (types.includes(p.partType) && !troubled.has(p.ref.part)) return p.ref.part;
    return null;
  };

  const analogJob = (id: string, pin: string, what: JobOf<"analog">["what"]): Job | Reason => {
    if (language === "gpiozero" || language === "hobot") return { why: "noAnalog" };
    const p = at(id, pin);
    if (!p) return missing(id, pin);
    if (p.through || p.sp.otherBoard || !(p.def.caps ?? []).includes("analog")) return { why: "notAnalogPin" };
    return { kind: "analog", id, pin: take(p), what };
  };
  const levelJob = (id: string, pin: string, what: JobOf<"level">["what"], low: State, high: State): Job | Reason => {
    const p = input(id, pin);
    return p ? { kind: "level", id, what, pin: p, low, high, pull: null } : missing(id, pin);
  };
  /** A module's own push switch, which only ever pulls its line to ground. */
  const pressSwitch = (id: string): Pin | null => {
    const p = at(id, "sw");
    return p && canRead(p) && !p.def.noInternalPull ? take(p) : null;
  };

  const switchJob = (part: PlacedPart): Job | Reason => {
    const def = getPart(part.type)!;
    const pins = [...(reach.get(part.id) ?? [])].filter(([, p]) => !p.through);
    for (const [, p] of pins) {
      const { mode, note } = p.sp;
      const pull = mode === "pullup" ? "up" : note === "no-internal-pullup" ? "external" : note === "pull-down" ? null : undefined;
      if (pull === undefined || !canRead(p)) continue;
      // When the contacts between this pin and the far side are joined: while pressed, or (a limit switch's NC) while released.
      const here = pins.filter(([, q]) => q.sp === p.sp).map(([id]) => id);
      const wired = (id: string) => fixed(part.id, id) !== null;
      const whens = new Set(switchPairs(def).filter(({ a, b }) => here.some((h) => [a, b].some((x) => x === h || tied(def, h, x))) && here.some((h) => farContacts(def, h).some((f) => wired(f) && [a, b].some((x) => x === f || tied(def, f, x))))).map((s) => s.when));
      const joined: State = whens.size === 1 ? (whens.has("pressed") ? "pressed" : whens.has("released") ? "released" : "low") : "low";
      const open: State = joined === "pressed" ? "released" : joined === "released" ? "pressed" : "high";
      const toGround = pull !== null;
      const states: [State, State] = joined === "low" ? ["low", "high"] : toGround ? [joined, open] : [open, joined];
      return { kind: "level", id: part.id, what: "button", pin: take(p), low: states[0], high: states[1], pull: pull ?? "external" };
    }
    return { why: "switchSide" };
  };

  const driverJob = (id: string, type: keyof typeof H_BRIDGES): Job | Reason => {
    const { channels, standby } = H_BRIDGES[type];
    const settings = { ...defaultSettings(getPart(type)!), ...partOf.get(id)?.settings };
    const alwaysOn = type === "l298n" && settings.enJumpers === true;
    let sleep: Pin | null = null;
    if (standby && fixed(id, standby) !== "high") {
      sleep = out(id, standby, true);
      if (!sleep) return missing(id, standby);
    }
    const wheels: Wheel[] = [];
    const lacks: string[] = [];
    for (const c of channels) {
      const used = [c.in1, c.in2].some((p) => at(id, p));
      if (!used) continue;
      const ok = (pin: string) => at(id, pin) !== null || fixed(id, pin) === "low";
      const speed = c.en && !alwaysOn && fixed(id, c.en) !== "high" ? at(id, c.en) : null;
      const needs = [c.in1, c.in2].filter((p) => !ok(p));
      if (c.en && !alwaysOn && fixed(id, c.en) !== "high" && !speed) needs.push(c.en);
      if (needs.length) {
        lacks.push(...needs);
        continue;
      }
      const forward = out(id, c.in1);
      const back = out(id, c.in2);
      const en = speed ? out(id, c.en!) : null;
      if ((!forward && !back) || (speed && !en)) {
        lacks.push(c.in1, c.in2);
        continue;
      }
      const motor = motorOn(id, [c.out1, c.out2], ["tt-gear-motor", "n20-encoder-motor"]);
      const a = motor && at(motor, "enc_a");
      const b = motor && at(motor, "enc_b");
      const encoder = a && b && canRead(a) && canRead(b) && !onConsole(a) && !onConsole(b) && !owner.has(a.sp.boardPin) && !owner.has(b.sp.boardPin) ? { a: take(a), b: take(b) } : null;
      wheels.push({ motor, out: [c.out1, c.out2], forward, back, speed: en, encoder });
    }
    if (!wheels.length) return lacks.length ? missing(id, ...new Set(lacks)) : missing(id, channels[0].in1, channels[0].in2);
    return { kind: "motors", id, wheels, standby: sleep };
  };

  const stepperJob = (id: string, type: "a4988" | "drv8825"): Job | Reason => {
    const step = out(id, "step");
    if (!step) return missing(id, "step");
    const dir = out(id, "dir");
    if (!dir && type === "a4988" && fixed(id, "dir") === null) return missing(id, "dir");
    if (fixed(id, "en") === "high") return missing(id, "en");
    const enable = out(id, "en", true);
    const wake: Pin[] = [];
    for (const pin of ["slp", "rst"]) {
      const level = fixed(id, pin);
      if (level === "high") continue;
      const p = out(id, pin, true);
      if (p) {
        if (!wake.some((w) => w.sp === p.sp)) wake.push(p);
      } else if (level === "low" || type === "drv8825" || !netOf.get(pinKey({ part: id, pin }))) return missing(id, pin);
    }
    const holds = (type === "a4988" ? ["ms1", "ms2", "ms3"] : ["m0", "m1", "m2"]).flatMap((p) => hold(id, p, false, "fullStep"));
    const outs = type === "a4988" ? ["out1a", "out1b", "out2a", "out2b"] : ["outa1", "outa2", "outb1", "outb2"];
    return { kind: "stepper", id, motor: motorOn(id, outs, ["nema17-stepper"]), step, dir, enable, wake, holds };
  };

  // A colour screen: the program's SPI port sends its bytes, so SCK and MOSI must be on the port's own pins (or, on an ESP32, pins it can route the port to).
  const screenJob = (id: string, type: string): Job | Reason => {
    if (!isScreenType(type)) return { why: "unknown" };
    // The Sharp Memory LCD has no DC (or RST), is write-only, and takes its chip select active HIGH (R204).
    const sharp = SCREEN_SPECS[type].protocol === "sharp";
    const lacking = (sharp ? (["sck", "mosi", "cs"] as const) : (["sck", "mosi", "cs", "dc"] as const)).filter((p) => !at(id, p));
    if (lacking.length) return missing(id, ...lacking);
    // Its picture is kept in the program's memory: 3,024 bytes, more than an ATmega328P has (the maker's page).
    if (sharp && (board.type === "arduino-uno-r3" || board.type === "arduino-nano")) return { why: "sharpRam" };
    const spi = (p: Pin, cap: "spi-sck" | "spi-mosi") => [...(p.def.caps ?? []), ...(p.def.routable ?? [])].includes(cap) && !p.sp.otherBoard;
    const sck = at(id, "sck")!;
    const mosi = at(id, "mosi")!;
    if (!spi(sck, "spi-sck") || !spi(mosi, "spi-mosi")) return { why: "spiPins" };
    const cs = out(id, "cs");
    const dc = sharp ? null : out(id, "dc");
    if (!cs || (!sharp && !dc)) return missing(id, ...(cs ? [] : ["cs"]), ...(sharp || dc ? [] : ["dc"]));
    // A Linux board's SPI driver owns GPIO8 and GPIO7 as active-LOW chip selects, which this screen's is not.
    if (sharp && linuxChipSelect(board.type, cs.sp.number) !== null) return { why: "sharpCs" };
    const light = SCREEN_SPECS[type].backlight;
    return { kind: "screen", id, type, sck: take(sck, true), mosi: take(mosi, true), cs, dc, rst: out(id, "rst"), backlight: light ? out(id, light.pin) : null };
  };

  const jobsFor = (part: PlacedPart): (Job | Reason)[] => {
    const id = part.id;
    const one = (pin: string, make: (p: Pin) => Job): Job | Reason => {
      const p = out(id, pin);
      return p ? make(p) : missing(id, pin);
    };
    const i2c = (sda: string, scl: string, make: () => Job): Job | Reason => onBus(id, sda, scl, addressOf(id)!) ?? make();
    switch (part.type) {
      case "hc-sr04": {
        const trig = out(id, "trig");
        const echo = input(id, "echo");
        return [trig && echo ? { kind: "distance", id, trig, echo } : missing(id, ...(trig ? [] : ["trig"]), ...(echo ? [] : ["echo"]))];
      }
      case "push-button-6mm":
      case "limit-switch":
        return [switchJob(part)];
      case "tcrt5000": {
        const both: (Job | Reason)[] = [];
        if (at(id, "do")) both.push(levelJob(id, "do", "line", "light", "dark"));
        if (at(id, "ao")) both.push(analogJob(id, "ao", "line"));
        return both.length ? both : [missing(id, "do")];
      }
      case "ir-obstacle-ky032": {
        const job = levelJob(id, "s", "obstacle", "obstacle", "clear");
        return ["kind" in job ? { ...job, holds: hold(id, "en", true, "enable") } : job];
      }
      case "pir-hc-sr501":
        return [levelJob(id, "out", "motion", "still", "motion")];
      case "dht22": {
        if (language === "hobot") return [{ why: "dhtTiming" }];
        return [one("data", (pin) => ({ kind: "dht", id, pin }))];
      }
      case "photoresistor-ky018":
        return [analogJob(id, "s", "light")];
      case "soil-moisture-capacitive":
        return [analogJob(id, "aout", "soil")];
      case "potentiometer-10k":
        return [analogJob(id, "wiper", "pot")];
      case "joystick-ky023": {
        const x = at(id, "vrx") ? analogJob(id, "vrx", "pot") : null;
        const y = at(id, "vry") ? analogJob(id, "vry", "pot") : null;
        const sw = pressSwitch(id);
        const axis = (v: Job | Reason | null) => (v && "kind" in v && v.kind === "analog" ? v.pin : null);
        if (axis(x) || axis(y) || sw) return [{ kind: "joystick", id, x: axis(x), y: axis(y), sw }];
        return [x && "why" in x ? x : y && "why" in y ? y : missing(id, "vrx", "vry")];
      }
      case "rotary-encoder-ky040": {
        const clk = input(id, "clk");
        const dt = input(id, "dt");
        return [clk && dt ? { kind: "encoder", id, clk, dt, sw: pressSwitch(id) } : missing(id, ...(clk ? [] : ["clk"]), ...(dt ? [] : ["dt"]))];
      }
      case "mpu6050-gy521":
        return [i2c("sda", "scl", () => ({ kind: "imu", id, address: addressOf(id)!, holds: hold(id, "ad0", false, "address") }))];
      case "bme280":
        return [i2c("sdi", "sck", () => ({ kind: "climate", id, holds: [...hold(id, "sdo", true, "address"), ...hold(id, "cs", true, "enable")] }))];
      case "bno085":
        return [i2c("sda", "scl", () => ({ kind: "orientation", id, holds: hold(id, "di", false, "address") }))];
      case "bh1750":
        return [i2c("sda", "scl", () => ({ kind: "lux", id, holds: hold(id, "addr", false, "address") }))];
      case "vl53l0x":
        if (language === "hobot") return [{ why: "tofLibrary" }];
        return [i2c("sda", "scl", () => ({ kind: "tof", id, holds: hold(id, "shdn", true, "enable") }))];
      case "ds3231":
        return [i2c("sda", "scl", () => ({ kind: "clock", id }))];
      case "max17048-fuel-gauge":
        return [i2c("sda", "scl", () => ({ kind: "fuel", id }))];
      case "husb238-pd":
        return [i2c("sda", "scl", () => ({ kind: "pd", id }))];
      // A regulator only changes a voltage: the program has nothing to ask it.
      case "pololu-s9v11f5":
      case "pololu-s9v11f3s5":
        return [{ why: "regulator" }];
      case "ssd1306-oled-i2c":
      case "ssd1306-oled-128x32-i2c":
      case "sh1106-oled-i2c":
      case "waveshare-oled-049-i2c":
        return [i2c("sda", "scl", () => ({ kind: "oled", id, type: part.type }))];
      case "lcd-1602-i2c":
        return [i2c("sda", "scl", () => ({ kind: "lcd", id }))];
      case "pca9685": {
        const servos = behindDrivers(d, [id], boardId, new Set([id]))
          .partners.filter((p) => SERVOS.has(typeOf(p.part)) && p.pin === "signal" && !troubled.has(p.part))
          .map((p) => ({ part: p.part as string | null, channel: p.channel }));
        return [i2c("sda", "scl", () => ({ kind: "servoDriver", id, servos: servos.length ? servos : [{ part: null, channel: 0 }], holds: hold(id, "oe", false, "enable") }))];
      }
      case "sg90":
      case "mg90s":
      case "mg996r": {
        const p = at(id, "signal");
        if (language === "hobot") {
          const pins = RDK_SERVO_PINS[board.type];
          if (!pins) return [{ why: "servoPwm" }];
          if (p && !pins.includes(p.sp.number)) return [{ why: "servoPwmPin" }];
        }
        return [one("signal", (pin) => ({ kind: "servo", id, pin }))];
      }
      case "l298n":
      case "tb6612fng":
      case "drv8833":
        return [driverJob(id, part.type)];
      case "a4988":
      case "drv8825":
        return [stepperJob(id, part.type)];
      case "relay-module-5v-1ch":
        return [one("in", (pin) => ({ kind: "relay", id, pin }))];
      case "led-5mm":
        return [one("anode", (pin) => ({ kind: "led", id, pin }))];
      case "buzzer-ky006":
        return [one("s", (pin) => ({ kind: "buzzer", id, pin }))];
      case "ws2812b-strip":
      case "neopixel-ring-16": {
        const p = at(id, "din");
        if ((language === "gpiozero" || language === "hobot") && p && p.sp.number !== PIXEL_PIN[language]) return [{ why: "pixelsPin" }];
        return [one("din", (pin) => ({ kind: "pixels", id, pin, count: ledCount({ ...defaultSettings(getPart(part.type)!), ...part.settings }, part.type) }))];
      }
      case "max7219-matrix": {
        const din = out(id, "din", true);
        const cs = out(id, "cs");
        const clk = out(id, "clk", true);
        return [din && cs && clk ? { kind: "matrix", id, din, cs, clk } : missing(id, ...(["din", "cs", "clk"] as const).filter((p) => !at(id, p)))];
      }
      case "max7219-digits": {
        const din = out(id, "din", true);
        const cs = out(id, "cs");
        const clk = out(id, "clk", true);
        return [din && cs && clk ? { kind: "digits8", id, din, cs, clk } : missing(id, ...(["din", "cs", "clk"] as const).filter((p) => !at(id, p)))];
      }
      case "tm1637-display": {
        const clk = out(id, "clk");
        const dio = out(id, "dio");
        return [clk && dio ? { kind: "tm1637", id, clk, dio } : missing(id, ...(["clk", "dio"] as const).filter((p) => !at(id, p)))];
      }
      case "ht16k33-alphanumeric":
        return [i2c("sda", "scl", () => ({ kind: "alpha", id }))];
      case "epaper-2in13-v4": {
        const [din, clk, cs, dc, rst] = (["din", "clk", "cs", "dc", "rst"] as const).map((pin) => out(id, pin));
        const busy = input(id, "busy");
        if (din && clk && cs && dc && rst && busy) return [{ kind: "epaper", id, din, clk, cs, dc, rst, busy }];
        return [missing(id, ...(["din", "clk", "cs", "dc", "rst", "busy"] as const).filter((p) => !at(id, p)))];
      }
      case "st7735r-tft-128x160":
      case "st7789-tft-240x240":
      case "gc9a01-tft-round":
      case "ili9341-tft-touch":
      case "ssd1351-oled-128x128":
      case "ssd1331-oled-96x64":
      case "sharp-memory-lcd-144x168":
        return [screenJob(id, part.type)];
      case "arducam-mini-2mp-plus": {
        const lacking = (["sck", "mosi", "miso", "cs"] as const).filter((p) => !at(id, p));
        if (lacking.length) return [missing(id, ...lacking)];
        const spi = (p: Pin, cap: "spi-sck" | "spi-mosi" | "spi-miso") => [...(p.def.caps ?? []), ...(p.def.routable ?? [])].includes(cap) && !p.sp.otherBoard;
        const sck = at(id, "sck")!;
        const mosi = at(id, "mosi")!;
        const miso = at(id, "miso")!;
        if (!spi(sck, "spi-sck") || !spi(mosi, "spi-mosi") || !spi(miso, "spi-miso")) return [{ why: "cameraSpi" }];
        const cs = out(id, "cs");
        if (!cs) return [missing(id, "cs")];
        return [i2c("sda", "scl", () => ({ kind: "spicam", id, sck: take(sck, true), mosi: take(mosi, true), miso: take(miso, true), cs }))];
      }
      case "gps-neo6m": {
        const rx = at(id, "txd");
        if (!rx) return [missing(id, "txd")];
        const port = serialPort(rx, null);
        return ["why" in port ? port : { kind: "gps", id, rx: take(rx), port }];
      }
      case "hc05-bluetooth": {
        const rx = at(id, "txd");
        const tx = at(id, "rxd");
        if (!rx || !tx) return [missing(id, ...(rx ? [] : ["txd"]), ...(tx ? [] : ["rxd"]))];
        const port = serialPort(rx, tx);
        return ["why" in port ? port : { kind: "bluetooth", id, rx: take(rx), tx: take(tx), port, holds: hold(id, "en", false, "dataMode") }];
      }
      case "bus-servo-adapter": {
        if ({ ...defaultSettings(getPart(part.type)!), ...part.settings }.jumper === "b") return [{ why: "usbOnly" }];
        // The adapter's header is named from the board's side: its TX takes the board's TX.
        const rx = at(id, "rx");
        const tx = at(id, "tx");
        if (!rx || !tx) return [missing(id, ...(tx ? [] : ["tx"]), ...(rx ? [] : ["rx"]))];
        const servos = busServosOf(id)
          .filter((s) => !troubled.has(s))
          .map((s) => ({ part: s, bus: Number({ ...defaultSettings(getPart("sts3215")!), ...partOf.get(s)?.settings }.id) }));
        if (!servos.length) return [{ why: "noBusServo" }];
        const port = serialPort(rx, tx, true);
        return ["why" in port ? port : { kind: "busServos", id, rx: take(rx), tx: take(tx), port, servos }];
      }
      case "nrf24l01":
        return [{ why: "radio" }];
      case "ld19-lidar":
        return [{ why: "lidar" }];
      // An HDMI display on a cable from the board's HDMI port (R201): the board's own graphics drive it.
      case "micro-oled-hdmi-kit":
        return [{ why: "hdmi" }];
      case "tt-gear-motor":
      case "n20-encoder-motor":
      case "nema17-stepper":
        return [{ why: "motorIdle" }];
      default:
        if (isCustomPartId(part.type)) return [{ why: "ownPart" }];
        return [{ why: CAMERAS.test(part.type) ? "camera" : getPart(part.type)?.category === "Boards" ? "otherBoard" : "unknown" }];
    }
  };

  // ---- every part wired to this board, in design order: drivers before the motors they turn
  const cabled = new Set(d.cables.flatMap((c) => (c.a.part === boardId ? [c.b.part] : c.b.part === boardId ? [c.a.part] : [])));
  const wired = d.parts.filter((p) => {
    if (p.id === boardId) return false;
    const category = getPart(p.type)?.category;
    if (category === "Power") return p.type === "husb238-pd" || REGULATORS.has(p.type);
    return reach.has(p.id) || otherBoards.has(p.id) || (cabled.has(p.id) && (category === "Sensors" || category === "Displays"));
  });
  const isMotor = (p: PlacedPart) => getPart(p.type)?.category === "Motors" && !SERVOS.has(p.type);
  for (const part of [...wired.filter((p) => !isMotor(p) && !isShifter(p.id)), ...wired.filter(isMotor)]) {
    if (covered.has(part.id)) continue; // a motor its driver's job already turns
    if (troubled.has(part.id)) {
      left.push({ id: part.id, reason: { why: "problem" } });
      continue;
    }
    claims = [];
    shifters = [];
    const before: Bus | null = bus;
    const made = jobsFor(part);
    const good = made.filter((x): x is Job => "kind" in x);
    let reason: Reason | null = good.length ? null : (made[0] as Reason);
    if (!reason) {
      const clash = claims.find(({ pin, aux }) => {
        const o = owner.get(pin.sp.boardPin);
        return o && o.part !== part.id && !(aux && o.aux);
      });
      if (claims.some(({ pin }) => onConsole(pin))) reason = { why: "consolePins" };
      else if (clash) reason = { why: "sharedPin", other: owner.get(clash.pin.sp.boardPin)!.part };
    }
    if (reason) {
      bus = before;
      left.push({ id: part.id, reason });
      continue;
    }
    for (const { pin, aux } of claims) owner.set(pin.sp.boardPin, { part: part.id, aux });
    covered.add(part.id);
    for (const s of shifters) covered.add(s);
    for (const job of good) {
      jobs.push(clean(job));
      if (job.kind === "motors") for (const w of job.wheels) if (w.motor) covered.add(w.motor);
      if (job.kind === "stepper" && job.motor) covered.add(job.motor);
      if (job.kind === "servoDriver") for (const s of job.servos) if (s.part) covered.add(s.part);
      if (job.kind === "busServos") for (const s of job.servos) covered.add(s.part);
    }
  }
  for (const p of wired) if (isShifter(p.id) && !covered.has(p.id)) left.push({ id: p.id, reason: { why: troubled.has(p.id) ? "problem" : "shifterIdle" } });

  const order = new Map(d.parts.map((p, i) => [p.id, i]));
  const byOrder = (a: string, b: string) => order.get(a)! - order.get(b)!;
  return {
    designName: d.name,
    board,
    setup,
    jobs: jobs.sort((a, b) => byOrder(a.id, b.id)),
    left: left.sort((a, b) => byOrder(a.id, b.id)),
    covered: [...covered].sort(byOrder),
    bus,
    problems: warnings.filter((w) => w.severity === "problem").length,
    todos: warnings.filter((w) => w.severity !== "problem").length,
  };
}

/** Whether two pins of a part are tied inside it (a button's legs 1 and 2). */
function tied(def: { ties?: string[][] }, a: string, b: string): boolean {
  return (def.ties ?? []).some((g) => g.includes(a) && g.includes(b));
}
