// The starter program, played in the scripted console (R192): the same plan
// the starter program is written from (src/program/plan.ts), turned into a
// timeline of the shell's own lines, so the console runs by itself when it
// starts. Each line is one the maker could type (a Serial Monitor command, or
// a line of the console's Python), fed to the running shell one at a time and
// echoed as if typed: no new syntax, no second simulator.
//
// Like the starter program, outputs start at rest; after a notice each thing
// that moves does so once, slowly; then a loop reads every sensor about once a
// second and moves one thing a little and back each turn, so the diagram, the
// bench and the 3D view keep showing life. A job no line can express is left
// out with a note, as are the parts the plan leaves out, with its reason.
//
// Pure and deterministic: the hook (useConsole) does the timing.

import { hexAddress } from "../parts/i2c";
import type { Design } from "../design/types";
import type { CodeLanguage } from "../export/pinSetupModel";
import { AUTOPLAY } from "../i18n/autoplay";
import type { Lang } from "../i18n/lang";
import { programPlan } from "../program/plan";
import type { Job, JobOf, Pin, ProgramPlan, Wheel } from "../program/plan";
import { pixelPinOf, reasonText } from "../program/starterProgram";
import { BEEP_HZ, MOTOR_MS, MOTOR_PERCENT, PIXEL_LEVEL, SERVO_PATH, STEP_COUNT, STEP_HALF_MS, movesThings, pinsOf, wordsFor } from "../program/words";
import { BUS_ACC, BUS_SPEED, SERVO_MAX_US, SERVO_MIN_US, consoleDevices, isReadable } from "./arduinoSketch";
import type { ConsoleDevice } from "./arduinoSketch";
import { SCREEN_BACKGROUND } from "./devices/screenMath";

/** One step: a line for the shell, or a note for the log; then a wait. `rest` puts back at rest what is moving until the next step. */
export type PlayStep = { line: string; waitMs: number; rest?: string[] } | { note: string; waitMs: number };
export type Timeline = {
  /** The notes, the objects made at rest, then each thing that moves, once. */
  start: PlayStep[];
  /** Turn `n` of the loop, from 1. */
  turn(n: number): PlayStep[];
};

/** The pause between lines typed one after another. */
export const LINE_GAP_MS = 150;
/** The notice before the first thing moves. */
export const NOTICE_MS = 3000;
/**
 * How far a bus servo swings from its middle in the loop (2048 of 4096 steps:
 * about 35 degrees), and how long it holds there: long enough to watch the arm
 * get there at a servo's speed and stay, so the views show it moving.
 */
export const BUS_SWING = 400;
const BUS_MIDDLE = 2048;
const SWING_MS = 1800;
/** A hobby servo's sway in the loop: a little either side of the middle, then the middle. */
export const SERVO_SWAY = [75, 105, 90] as const;
const SERVO_MS = 1000;
/** The starter program's pause between turns, and with a DHT22 (which answers every 2 s). */
const TURN_MS = 1000;
const TURN_SLOW_MS = 2000;
/** How long the loop keeps the wheels turning each time. */
const LOOP_MOTOR_MS = 2500;
/** The step pulses' rate: the starter program's half-step times, as a pulse train. */
const STEP_HZ = Math.round(1000 / (2 * STEP_HALF_MS));
const STEP_MS = Math.round((STEP_COUNT / STEP_HZ) * 1000);
const PWM_HZ = 1000;
const DUTY_U16 = Math.round((65535 * MOTOR_PERCENT) / 100);
const MOTOR_255 = Math.round((255 * MOTOR_PERCENT) / 100);
const HELLO = "Hello!";
/** Python's own words, which a part's name must not become. */
const KEYWORDS = new Set(["and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield", "print", "help", "len", "list"]);

type Mover = PlayStep[];

/**
 * One adapter's bus servos, together: each a little off its middle (every other
 * one the other way), the first one's position read on the way, then all back.
 * `say(id, to)` is the shell's line that sends servo `id` to `to`, or reads it when `to` is null.
 */
function busSwing(ids: number[], say: (id: number, to: number | null) => string): Mover {
  const out = ids.map((id, i) => line(say(id, BUS_MIDDLE + (i % 2 ? -BUS_SWING : BUS_SWING)), i === ids.length - 1 ? SWING_MS : LINE_GAP_MS / 3));
  const back = ids.map((id, i) => line(say(id, BUS_MIDDLE), i === ids.length - 1 ? SWING_MS : LINE_GAP_MS / 3));
  return [...out, ...(ids.length ? [line(say(ids[0], null))] : []), ...back];
}
type Gap = { id: string; why: "noCommand" | "noLoops" };

/** What one language makes of the plan: lines made once at rest, the moves made once, each turn's lines, the movers, and what it can't say. */
type Parts = { make: string[]; once: PlayStep[]; reads: string[]; every: ((n: number) => string[])[]; movers: Mover[]; gaps: Gap[] };

const line = (text: string, waitMs = LINE_GAP_MS, rest?: string[]): PlayStep => (rest?.length ? { line: text, waitMs, rest } : { line: text, waitMs });
const num = (v: number) => String(Math.round(v * 1000) / 1000);
const hex2 = (v: number) => v.toString(16).toUpperCase().padStart(2, "0");
/** The starter program's checkerboard: rows alternate 0xAA and 0x55, swapped each turn. */
const checker = (n: number) => Array.from({ length: 8 }, (_, row) => ((row + n) % 2 ? 0xaa : 0x55));
const servoUs = (deg: number) => SERVO_MIN_US + (deg * (SERVO_MAX_US - SERVO_MIN_US)) / 180;

/**
 * The timeline for one board of a design, or null where there is nothing to
 * play (no plan, or nothing it could use). `shellCode` is the running shell's
 * own code (`Shell.code`): a Python console's setup names and helper functions
 * are read from it, so every line names only what the shell has.
 */
export function autoplay(d: Design, boardId: string, shellCode: string, lang: Lang): Timeline | null {
  const plan = programPlan(d, boardId, lang);
  if (!plan || !plan.covered.length) return null;
  const t = AUTOPLAY[lang];
  const w = wordsFor(d, plan, lang);
  const language = plan.setup.language;
  const parts = language === "arduino" ? arduinoParts(d, boardId, plan) : pythonParts(plan, language, shellCode, w.name);
  if (!parts) return null;

  const notes: PlayStep[] = [{ note: t.intro(plan.designName), waitMs: LINE_GAP_MS }];
  for (const l of plan.left) notes.push({ note: t.left(w.name(l.id), reasonText(l.reason, w, pixelPinOf(language))), waitMs: 0 });
  for (const g of parts.gaps) notes.push({ note: t.left(w.name(g.id), t[g.why]), waitMs: 0 });

  // A light or a beep is no reason to keep clear: only what moves is.
  const moving = plan.jobs.some((j) => j.kind === "busServos" || movesThings([j])) && parts.once.length + parts.movers.length > 0;
  const start: PlayStep[] = [...notes, ...parts.make.map((l) => line(l))];
  if (moving) start.push({ note: t.keepClear(NOTICE_MS / 1000), waitMs: NOTICE_MS });
  start.push(...parts.once);
  const pause = plan.jobs.some((j) => j.kind === "dht") ? TURN_SLOW_MS : TURN_MS;
  const turn = (n: number): PlayStep[] => {
    const steps = [...parts.reads, ...parts.every.flatMap((f) => f(n))].map((l) => line(l));
    if (parts.movers.length) steps.push(...parts.movers[(n - 1) % parts.movers.length]);
    // The starter program's pause between turns comes after the turn's last line.
    const last = steps.pop();
    if (last) steps.push({ ...last, waitMs: last.waitMs + pause });
    return steps;
  };
  if (!parts.make.length && !parts.once.length && !turn(1).some((s) => "line" in s)) return null;
  return { start, turn };
}

/** Every step, start then the turns, for as long as the caller asks. */
export function* playSteps(tl: Timeline): Generator<PlayStep> {
  yield* tl.start;
  for (let n = 1; ; n++) {
    const steps = tl.turn(n);
    if (!steps.length) return; // nothing repeats
    yield* steps;
  }
}

// ---- the Serial Monitor (Uno, Nano, Mega, the ESP32 boards): its devices' names

function arduinoParts(d: Design, boardId: string, plan: ProgramPlan): Parts | null {
  const devices = consoleDevices(d, boardId);
  if (!devices) return null;
  const of = (partId: string | null | undefined, kind?: ConsoleDevice["kind"]) => devices.filter((x) => x.partId === partId && (!kind || x.kind === kind));
  const p: Parts = { make: [], once: [], reads: [], every: [], movers: [], gaps: [] };
  const readName = new Set<string>();
  const read = (x: ConsoleDevice) => {
    if (!isReadable(x) || readName.has(x.name)) return;
    readName.add(x.name);
    p.reads.push(`read ${x.name}`);
  };
  const servoPath = (name: string, path: readonly number[]): PlayStep[] => path.map((deg) => line(`${name} ${deg}`, SERVO_MS));
  const allMotors: string[] = [];

  for (const j of plan.jobs) {
    // A hold that has to be high (an enable, a chip select) is a plain pin on the console.
    for (const h of j.holds ?? []) {
      const pin = devices.find((x) => x.kind === "pin" && !x.readable && x.pin.boardPin === h.pin.sp.boardPin);
      if (h.high && pin) p.make.push(`${pin.name} 1`);
    }
    const mine = of(j.id);
    switch (j.kind) {
      case "servo":
      case "servoDriver": {
        const servos = j.kind === "servo" ? of(j.id, "servo") : j.servos.flatMap((s) => (s.part ? of(s.part, "driverServo") : []));
        if (!servos.length) p.gaps.push({ id: j.id, why: "noCommand" });
        for (const s of servos) {
          p.once.push(...servoPath(s.name, SERVO_PATH));
          p.movers.push(servoPath(s.name, SERVO_SWAY));
        }
        break;
      }
      case "busServos": {
        const bus = of(j.id, "busServo")[0];
        if (!bus) {
          p.gaps.push({ id: j.id, why: "noCommand" });
          break;
        }
        p.movers.push(busSwing(j.servos.map((s) => s.bus), (id, to) => (to === null ? `${bus.name} ${id}` : `${bus.name} ${id} ${to}`)));
        break;
      }
      case "motors": {
        const motors = of(j.id, "motor");
        if (!motors.length) p.gaps.push({ id: j.id, why: "noCommand" });
        for (const m of motors) {
          const stop = `${m.name} 0`;
          p.once.push(line(`${m.name} ${MOTOR_255}`, MOTOR_MS, [stop]), line(stop, 500), line(`${m.name} -${MOTOR_255}`, MOTOR_MS, [stop]), line(stop, 500));
          allMotors.push(m.name);
        }
        for (const x of mine) read(x); // an encoder motor's count
        break;
      }
      case "stepper": {
        const s = of(j.id, "stepper")[0];
        if (!s) {
          p.gaps.push({ id: j.id, why: "noCommand" });
          break;
        }
        const there = [line(`${s.name} ${STEP_COUNT}`, 500), line(`${s.name} -${STEP_COUNT}`, 500)];
        p.once.push(...there);
        p.movers.push(there);
        break;
      }
      case "relay": {
        const r = of(j.id, "relay")[0];
        if (r) p.once.push(line(`${r.name} on`, 1000, [`${r.name} off`]), line(`${r.name} off`, 500));
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "buzzer": {
        const b = of(j.id, "buzzer")[0];
        if (b) p.once.push(line(`${b.name} ${BEEP_HZ}`, 200, [`${b.name} off`]), line(`${b.name} off`));
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "led": {
        const l = of(j.id, "led")[0];
        if (l) p.every.push((n) => [`${l.name} ${n % 2 ? "on" : "off"}`]);
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "pixels": {
        const s = of(j.id, "pixels")[0];
        if (s) p.every.push((n) => [`${s.name} off`, `${s.name} ${n % j.count} 0 ${PIXEL_LEVEL} ${PIXEL_LEVEL}`]);
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "oled":
      case "lcd": {
        const s = of(j.id, j.kind)[0];
        if (s) p.every.push((n) => [`${s.name} ${HELLO} ${n}`]);
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "matrix": {
        const s = of(j.id, "matrix")[0];
        if (s) p.every.push((n) => [`${s.name} ${checker(n).map(hex2).join("")}`]);
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "digits8":
      case "tm1637":
      case "alpha": {
        const s = of(j.id, j.kind)[0];
        // The starter program counts: the loop's turn on the digits, "VIZ" and a digit on the alphanumeric display.
        const text = (n: number) => (j.kind === "alpha" ? `VIZ${n % 10}` : j.kind === "tm1637" ? String(n % 10000) : String(n));
        if (s) p.every.push((n) => [`${s.name} ${text(n)}`]);
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "epaper": {
        // Drawn once, as the starter program does: a refresh takes about 2 seconds and wears the panel.
        const s = of(j.id, "epaper")[0];
        if (s) p.once.push(line(`${s.name} stripes`));
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "screen": {
        // Setup() has cleared it to black: fill it as the starter program does, then write a line each turn.
        const s = of(j.id, "screen")[0];
        if (s) {
          p.make.push(`${s.name} ${SCREEN_BACKGROUND.toString(16).toUpperCase().padStart(4, "0")}`);
          p.every.push((n) => [`${s.name} text ${HELLO} ${n}`]);
        } else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      case "bluetooth": {
        const s = of(j.id, "bluetooth")[0];
        if (s) p.every.push((n) => [`${s.name} Hello from Vizio, line ${n}`]);
        else p.gaps.push({ id: j.id, why: "noCommand" });
        break;
      }
      default: {
        // The sensors: each of the part's readable devices, else the plain pin the console names for its wire (a line sensor's DO alone).
        const pins = new Set(pinsOf(j).map((x) => x.sp.boardPin));
        const own = mine.filter(isReadable);
        const readable = own.length ? own : devices.filter((x) => x.kind === "pin" && x.readable && !x.partId && pins.has(x.pin.boardPin));
        if (!readable.length) p.gaps.push({ id: j.id, why: "noCommand" });
        readable.forEach(read);
      }
    }
  }
  if (allMotors.length) {
    // The loop drives every wheel forward together for a while (longer than the first,
    // careful move, so the views show it running), then stops them.
    const stops = allMotors.map((n) => `${n} 0`);
    p.movers.unshift([
      ...allMotors.map((n, i) => line(`${n} ${MOTOR_255}`, i === allMotors.length - 1 ? LOOP_MOTOR_MS : 0, stops.slice(0, i + 1))),
      ...stops.map((s, i) => line(s, i === stops.length - 1 ? 500 : 0, stops.slice(i + 1))),
    ]);
  }
  return p;
}

// ---- the console's Python: MicroPython (Pico), gpiozero (Pi), Hobot.GPIO (RDK)

function pythonParts(plan: ProgramPlan, language: Exclude<CodeLanguage, "arduino">, code: string, partName: (id: string) => string): Parts {
  const micro = language === "micropython";
  const zero = language === "gpiozero";
  const p: Parts = { make: [], once: [], reads: [], every: [], movers: [], gaps: [] };
  // Every name the code has, comments and strings aside, so the player's own never hide one.
  const words = new Set(code.replace(/#.*$/gm, "").replace(/(["'])(?:\\.|(?!\1).)*\1/g, "").match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []);
  const named = (base: string, part?: string) => {
    // A part's own name where it is a plain English one ("Pan servo" is pan_servo), else the kind's.
    const own = part ? partName(part).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") : "";
    let n = /^[a-z][a-z0-9_]{1,23}$/.test(own) && !KEYWORDS.has(own) ? own : base;
    for (let i = 2; words.has(n); i++) n = `${base}${i}`;
    words.add(n);
    return n;
  };
  const defs = code.split(/^(?=def )/m).filter((b) => b.startsWith("def "));
  /** A helper the shell has: `def name(` exactly, or the first `def prefix…(` whose body names `mention`. */
  const helper = (name: string, mention?: string): string | null => {
    const found = defs.find((b) => (mention ? new RegExp(`^def ${name}\\w*\\(`).test(b) && b.includes(mention) : b.startsWith(`def ${name}(`)));
    return found ? /^def (\w+)\(/.exec(found)![1] : null;
  };
  /** The pin's constant from the setup code, or its number where the code has none. */
  const pin = (x: Pin) => (words.has(x.sp.name) ? x.sp.name : x.sp.number);
  /** The setup code's object on this pin, if it made one. */
  const setupObj = (x: Pin): string | null => {
    const o = x.sp.name.toLowerCase();
    return new RegExp(`^${o} = `, "m").test(code) ? o : null;
  };
  const hobotOut = new Set<string>();
  /** Hobot.GPIO: a pin set up as an output at a level, once. */
  const gpioOut = (x: Pin, high = false) => {
    if (hobotOut.has(x.sp.boardPin)) return;
    hobotOut.add(x.sp.boardPin);
    p.make.push(`GPIO.setup(${pin(x)}, GPIO.OUT, initial=GPIO.${high ? "HIGH" : "LOW"})`);
  };
  const level = (x: Pin, high: boolean) => `GPIO.output(${pin(x)}, GPIO.${high ? "HIGH" : "LOW"})`;
  /** An output pin as an object with on() and off(), resting low (or high), made once. */
  const outputs = new Map<string, string>();
  const output = (x: Pin, base: string, high = false, part?: string): string => {
    const had = outputs.get(x.sp.boardPin);
    if (had) return had;
    const o = named(base, part);
    p.make.push(micro ? `${o} = Pin(${pin(x)}, Pin.OUT, value=${high ? 1 : 0})` : `${o} = OutputDevice(${pin(x)}, initial_value=${high ? "True" : "False"})`);
    outputs.set(x.sp.boardPin, o);
    return o;
  };
  /** A digital input's level, 0 or 1. */
  const readLevel = (x: Pin, pull: "up" | "external" | null): string => {
    const o = setupObj(x);
    if (micro) return o ? `${o}.value()` : `Pin(${pin(x)}, Pin.IN${pull === "up" ? ", Pin.PULL_UP" : ""}).value()`;
    if (zero) {
      if (o) return `${o}.value`;
      const n = named("sensor");
      p.make.push(`${n} = DigitalInputDevice(${pin(x)}${pull === "up" ? ", pull_up=True" : ", pull_up=None"})`);
      return `${n}.value`;
    }
    if (!new RegExp(`^GPIO\\.setup\\(${x.sp.name}, GPIO\\.IN`, "m").test(code)) p.make.push(`GPIO.setup(${pin(x)}, GPIO.IN${pull === "up" ? ", pull_up_down=GPIO.PUD_UP" : ""})`);
    return `GPIO.input(${pin(x)})`;
  };
  /** A PWM output at a frequency with nothing on it yet; `set(f)` gives the line for a fraction f of on time. */
  const pwm = (x: Pin, base: string, hz: number, part?: string): { set(f: number): string } | null => {
    if (language === "hobot") return null;
    const o = named(base, part);
    if (micro) {
      p.make.push(`${o} = PWM(Pin(${pin(x)}))`, `${o}.freq(${hz})`, `${o}.duty_u16(0)`);
      return { set: (f) => `${o}.duty_u16(${Math.round(65535 * f)})` };
    }
    if (zero) {
      p.make.push(`${o} = PWMOutputDevice(${pin(x)}, frequency=${hz})`);
      return { set: (f) => `${o}.value = ${num(f)}` };
    }
    return null;
  };
  const gap = (j: Job, why: Gap["why"] = "noCommand") => p.gaps.push({ id: j.id, why });
  const helperRead = (j: Job, name: string, mention?: string) => {
    const h = helper(name, mention);
    if (h) p.reads.push(`${h}()`);
    else gap(j);
  };

  let screened = false;
  const write: { [K in Job["kind"]]: (j: JobOf<K>) => void } = {
    distance(j) {
      if (zero) {
        const n = named("sonar", j.id);
        p.make.push(`${n} = DistanceSensor(echo=${pin(j.echo)}, trigger=${pin(j.trig)})`);
        p.reads.push(`${n}.distance`);
      } else helperRead(j, "distance_cm", micro ? `Pin(${j.trig.sp.name},` : j.trig.sp.name);
    },
    level(j) {
      p.reads.push(readLevel(j.pin, j.pull));
    },
    analog(j) {
      // The plan gives analog jobs on the Pico only.
      const n = named({ light: "light", soil: "soil", pot: "knob", line: "line_amount" }[j.what], j.id);
      p.make.push(`${n} = ADC(Pin(${pin(j.pin)}))`);
      p.reads.push(`${n}.read_u16()`);
    },
    joystick(j) {
      const values: string[] = [];
      for (const [x, base] of [[j.x, "stick_x"], [j.y, "stick_y"]] as const) {
        if (!x || !micro) continue;
        const n = named(base);
        p.make.push(`${n} = ADC(Pin(${pin(x)}))`);
        values.push(`${n}.read_u16()`);
      }
      if (j.sw) values.push(readLevel(j.sw, "up"));
      if (values.length) p.reads.push(`print(${values.join(", ")})`);
      else gap(j);
    },
    encoder(j) {
      if (!zero) return gap(j);
      const n = named("knob");
      p.make.push(`${n} = RotaryEncoder(${pin(j.clk)}, ${pin(j.dt)}, max_steps=0)`);
      p.reads.push(`${n}.steps`);
    },
    dht(j) {
      if (!micro) return helperRead(j, "dht_read");
      const n = named("dht_sensor");
      p.make.push("import dht", `${n} = dht.DHT22(Pin(${pin(j.pin)}))`);
      p.reads.push(`${n}.measure()`, `print(${n}.temperature(), ${n}.humidity())`);
    },
    imu: (j) => helperRead(j, "imu_accel"),
    climate: (j) => helperRead(j, "climate"),
    lux: (j) => helperRead(j, "lux"),
    // The Arducam (R203): the console's own camera_capture() takes a picture; reading it is the proof.
    spicam: (j) => helperRead(j, "camera_capture"),
    // No shell command reads the gauge or the charger yet (R205); they are read over I²C by the program.
    fuel: (j) => gap(j),
    pd: (j) => gap(j),
    orientation: (j) => helperRead(j, "orientation"),
    tof: (j) => helperRead(j, "range_mm"),
    clock: (j) => helperRead(j, "rtc_time"),
    gps() {
      p.reads.push("vizio.gps.sentence()");
    },
    bluetooth() {
      p.every.push((n) => [`vizio.bluetooth.send("Hello from Vizio, line ${n}")`]);
    },
    busServos(j) {
      p.movers.push(busSwing(j.servos.map((s) => s.bus), (id, to) => `vizio.bus_servo(${id}).${to === null ? "position()" : `move(${to}, ${BUS_SPEED}, ${BUS_ACC})`}`));
    },
    servo(j) {
      const n = named("servo", j.id);
      let go: (deg: number) => string;
      let first: string | null = null;
      if (micro) {
        p.make.push(`${n} = PWM(Pin(${pin(j.pin)}))`, `${n}.freq(50)`);
        go = (deg) => `${n}.duty_ns(${Math.round(servoUs(deg) * 1000)})`;
      } else if (zero) {
        p.make.push(`${n} = AngularServo(${pin(j.pin)}, min_angle=0, max_angle=180, min_pulse_width=${SERVO_MIN_US / 1e6}, max_pulse_width=${SERVO_MAX_US / 1e6})`);
        go = (deg) => `${n}.angle = ${deg}`;
      } else {
        // Hobot.GPIO's PWM sends nothing until start(): the first move starts it at the middle.
        p.make.push(`${n} = GPIO.PWM(${pin(j.pin)}, 50)`);
        go = (deg) => `${n}.ChangeDutyCycle(${num(servoUs(deg) / 200)})`;
        first = `${n}.start(${num(servoUs(90) / 200)})`;
      }
      p.once.push(...(first ? [line(first, SERVO_MS)] : []), ...SERVO_PATH.map((deg) => line(go(deg), SERVO_MS)));
      p.movers.push(SERVO_SWAY.map((deg) => line(go(deg), SERVO_MS)));
    },
    servoDriver(j) {
      const h = helper("servo_driver");
      if (!h) return gap(j);
      for (const s of j.servos) {
        if (!s.part) continue;
        // A helper that takes an address has more than one board to choose from (R218).
        const at = code.includes(`def ${h}(channel, angle, address=`) ? `, ${hexAddress(j.address)}` : "";
        p.once.push(...SERVO_PATH.map((deg) => line(`${h}(${s.channel}, ${deg}${at})`, SERVO_MS)));
        p.movers.push(SERVO_SWAY.map((deg) => line(`${h}(${s.channel}, ${deg}${at})`, SERVO_MS)));
      }
    },
    motors(j) {
      if (j.standby) {
        if (language === "hobot") gpioOut(j.standby, true);
        else output(j.standby, "standby", true);
      }
      const wheels = j.wheels.map((m) => wheel(m)).filter((x): x is NonNullable<typeof x> => x !== null);
      if (!wheels.length) return gap(j);
      for (const m of wheels) {
        p.once.push(...m.go(true), ...stopping(m.stop, 500));
        if (m.back) p.once.push(...m.back, ...stopping(m.stop, 500));
      }
      // The loop drives every wheel forward (or the one way it has) for a moment, then stops them.
      const stops = wheels.flatMap((m) => m.stop);
      p.movers.unshift([
        ...wheels.flatMap((m, i) => {
          const started = wheels.slice(0, i + 1).flatMap((x) => x.stop);
          return m.go(false).map((s, k, all) => ({ ...s, waitMs: k === all.length - 1 && i === wheels.length - 1 ? MOTOR_MS : 0, rest: started }));
        }),
        ...stopping(stops, 500),
      ]);
    },
    stepper(j) {
      if (language === "hobot") return gap(j, "noLoops");
      const step = pwm(j.step, "step_pulses", STEP_HZ)!;
      const dir = j.dir && output(j.dir, "step_dir");
      const enable = j.enable && output(j.enable, "step_enable", true);
      const wake = j.wake.map((x) => output(x, "step_wake"));
      const run = (dirHigh: boolean): PlayStep[] => [
        ...(dir ? [line(`${dir}.${dirHigh ? "on" : "off"}()`, 0)] : []),
        line(step.set(0.5), STEP_MS, [step.set(0)]),
        line(step.set(0), 500),
      ];
      const steps = [
        ...wake.map((x) => line(`${x}.on()`, 0)),
        ...(enable ? [line(`${enable}.off()`, 5)] : []),
        ...run(false),
        ...(dir ? run(true) : []),
        ...(enable ? [line(`${enable}.on()`, 0)] : []),
        ...wake.map((x) => line(`${x}.off()`, 0)),
      ];
      p.once.push(...steps);
      p.movers.push(steps);
    },
    relay(j) {
      // The module is on while its IN is low.
      let make: string[];
      let onLine: string;
      let offLine: string;
      if (language === "hobot") {
        gpioOut(j.pin, true);
        [make, onLine, offLine] = [[], level(j.pin, false), level(j.pin, true)];
      } else {
        const n = named("relay", j.id);
        make = [micro ? `${n} = Pin(${pin(j.pin)}, Pin.OUT, value=1)` : `${n} = OutputDevice(${pin(j.pin)}, active_high=False)`];
        [onLine, offLine] = micro ? [`${n}.value(0)`, `${n}.value(1)`] : [`${n}.on()`, `${n}.off()`];
      }
      p.make.push(...make);
      p.once.push(line(onLine, 1000, [offLine]), line(offLine, 500));
    },
    led(j) {
      if (language === "hobot") gpioOut(j.pin);
      const o = language === "hobot" ? null : (setupObj(j.pin) ?? output(j.pin, "led", false, j.id));
      p.every.push((n) => [o ? `${o}.${n % 2 ? "on" : "off"}()` : level(j.pin, n % 2 === 1)]);
    },
    buzzer(j) {
      const b = pwm(j.pin, "buzzer", BEEP_HZ, j.id);
      if (!b) return gap(j, "noLoops");
      p.once.push(line(b.set(0.5), 200, [b.set(0)]), line(b.set(0)));
    },
    pixels(j) {
      const off = "(0, 0, 0)";
      const lit = `(0, ${PIXEL_LEVEL}, ${PIXEL_LEVEL})`;
      if (micro) {
        const n = named("strip");
        p.make.push("import neopixel", `${n} = neopixel.NeoPixel(Pin(${pin(j.pin)}), ${j.count})`);
        p.every.push((k) => [`${n}.fill(${off})`, `${n}[${k % j.count}] = ${lit}`, `${n}.write()`]);
        return;
      }
      const h = helper("pixels");
      if (!h) return gap(j);
      // The helper takes the first LEDs' colours and keeps the rest: the loop walks the first eight.
      const span = Math.min(j.count, 8);
      p.every.push((k) => [`${h}([${Array.from({ length: span }, (_, i) => (i === k % span ? lit : off)).join(", ")}])`]);
    },
    oled(j) {
      const h = helper("oled_text");
      if (h) p.every.push((n) => [`${h}("${HELLO}", "${n}")`]);
      else gap(j);
    },
    lcd(j) {
      const h = helper("lcd_text");
      if (h) p.every.push((n) => [`${h}("${HELLO}", "${n}")`]);
      else gap(j);
    },
    matrix(j) {
      const h = helper("matrix_rows");
      if (h) p.every.push((n) => [`${h}([${checker(n).join(", ")}])`]);
      else gap(j);
    },
    digits8(j) {
      const h = helper("digits_text");
      if (h) p.every.push((n) => [`${h}("${n}")`]);
      else gap(j);
    },
    tm1637(j) {
      const h = helper("tm1637_text");
      if (h) p.every.push((n) => [`${h}("${n % 10000}")`]);
      else gap(j);
    },
    alpha(j) {
      const h = helper("alpha_text");
      if (h) p.every.push((n) => [`${h}("VIZ${n % 10}")`]);
      else gap(j);
    },
    epaper(j) {
      const h = helper("epaper_show");
      if (h) p.once.push(line(`${h}("stripes")`));
      else gap(j);
    },
    screen(j) {
      // The console's screen helpers drive the first wired screen only.
      const [start, fill, text] = ["screen_start", "screen_fill", "screen_text"].map((x) => helper(x));
      if (!start || !fill || !text || screened) return gap(j);
      screened = true;
      const bg = `0x${SCREEN_BACKGROUND.toString(16).toUpperCase().padStart(4, "0")}`;
      p.make.push(`${start}()`, `${fill}(${bg})`);
      p.every.push((n) => [`${text}("${HELLO} ${n}", 0, 0, 0xFFFF, ${bg})`]);
    },
  };

  type Spelled = { go(once: boolean): PlayStep[]; back: PlayStep[] | null; stop: string[] };
  /** One wheel's lines: forward (or the one way it has) and back at part power, and stop. */
  function wheel(m: Wheel): Spelled | null {
    const ways = [m.forward, m.back].filter((x): x is Pin => x !== null);
    if (!ways.length) return null;
    if (language === "hobot") {
      // Hobot.GPIO's PWM is the hardware's only: the wheel runs at full power for the same short time.
      for (const x of [...ways, ...(m.speed ? [m.speed] : [])]) gpioOut(x);
      const run = (x: Pin): string[] => [level(x, true), ...(m.speed ? [level(m.speed, true)] : [])];
      const stop = [...(m.speed ? [level(m.speed, false)] : []), ...ways.map((x) => level(x, false))];
      return spelled(run(ways[0]), ways[1] ? run(ways[1]) : null, stop);
    }
    if (zero && m.forward && m.back) {
      const n = named("motor");
      p.make.push(`${n} = Motor(forward=${pin(m.forward)}, backward=${pin(m.back)}${m.speed ? `, enable=${pin(m.speed)}` : ""})`);
      const f = num(MOTOR_PERCENT / 100);
      return spelled([`${n}.forward(${f})`], [`${n}.backward(${f})`], [`${n}.stop()`]);
    }
    if (m.speed) {
      // Its direction on the inputs, its part power on the speed pin.
      const speed = pwm(m.speed, "motor_speed", PWM_HZ)!;
      const pins = ways.map((x) => output(x, "motor_in"));
      const run = (i: number) => [`${pins[i]}.on()`, speed.set(MOTOR_PERCENT / 100)];
      return spelled(run(0), pins[1] ? run(1) : null, [speed.set(0), ...pins.map((o) => `${o}.off()`)]);
    }
    // No speed pin: part power on the input itself, as the console's own motor command does.
    const outs = ways.map((x) => pwm(x, "motor_in", PWM_HZ)!);
    return spelled([outs[0].set(MOTOR_PERCENT / 100)], outs[1] ? [outs[1].set(MOTOR_PERCENT / 100)] : null, outs.map((o) => o.set(0)));
  }
  function spelled(go: string[], back: string[] | null, stop: string[]): Spelled {
    const steps = (ls: string[], hold: boolean) => ls.map((l, i) => line(l, i === ls.length - 1 && hold ? MOTOR_MS : 0, stop));
    return { go: (once) => steps(go, once), back: back && steps(back, true), stop };
  }
  /** The lines that stop a wheel, the last one after a pause. */
  const stopping = (stop: string[], pause: number): PlayStep[] => stop.map((l, i) => line(l, i === stop.length - 1 ? pause : 0, stop.slice(i + 1)));

  // The console's helpers for these speak to the first such part, so a second one (at its own address, R218) has no line here.
  const single = new Set<Job["kind"]>(["imu", "climate", "lux", "orientation", "oled", "lcd", "alpha"]);
  const spoken = new Set<Job["kind"]>();
  for (const j of plan.jobs) {
    for (const h of j.holds ?? []) {
      if (!h.high) continue;
      if (language === "hobot") gpioOut(h.pin, true);
      else output(h.pin, "hold", true);
    }
    if (single.has(j.kind) && spoken.has(j.kind)) {
      gap(j);
      continue;
    }
    spoken.add(j.kind);
    (write[j.kind] as (job: Job) => void)(j);
  }
  // gpiozero's classes come from its module; the console's MicroPython has Pin and PWM from machine.
  const used = (name: string) => [...p.make, ...p.reads].some((l) => new RegExp(`\\b${name}\\(`).test(l));
  if (zero) {
    const classes = ["OutputDevice", "DigitalInputDevice", "PWMOutputDevice", "DistanceSensor", "RotaryEncoder", "AngularServo", "Motor"].filter((c) => used(c) && !new RegExp(`^from gpiozero import .*\\b${c}\\b`, "m").test(code));
    if (classes.length) p.make.unshift(`from gpiozero import ${classes.join(", ")}`);
  }
  if (micro) {
    const classes = ["Pin", "PWM", "ADC"].filter((c) => used(c) && !new RegExp(`^from machine import .*\\b${c}\\b`, "m").test(code));
    if (classes.length) p.make.unshift(`from machine import ${classes.join(", ")}`);
  }
  // An import two jobs need is typed once.
  p.make = p.make.filter((l, i) => p.make.indexOf(l) === i);
  return p;
}
