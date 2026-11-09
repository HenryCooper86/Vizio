// The simulated board and its devices: the contract every piece of the
// console shares. Device models (./devices) stand in for the parts wired to
// a board; shells (the Serial Monitor, the Python REPLs) drive the board's
// pins and read what the devices answer; the diagram draws each device's
// `SimVisual`. Everything here is plain data and pure functions of time: no
// DOM, no React. Readings are made up to show what code does; they are never
// measurements, and no figure here is an electrical claim about a real part.

import type { PlacedPart } from "../design/types";
import type { CodeLanguage, SetupModel, SetupPin } from "../export/pinSetupModel";
import type { PartDef } from "../parts/types";

export type Level = 0 | 1;

/** What a board pin puts on a net. */
export type Drive =
  | { kind: "level"; level: Level }
  | { kind: "pwm"; freqHz: number; duty: number } // duty 0..1
  | { kind: "float" }; // an input, or nothing driving

/** What a device shows on the diagram and in the device strip. */
export type SimVisual =
  | { kind: "servo"; angle: number } // degrees, 0–180
  | { kind: "motor"; speed: number } // −1..1, sign is direction
  | { kind: "stepper"; angle: number } // rotor degrees, unbounded
  | { kind: "relay"; on: boolean }
  | { kind: "oled"; lines: string[] } // up to 4 lines of 16 characters
  | { kind: "lidar"; sweeping: boolean; angle: number } // the sweep's current angle, degrees
  | { kind: "sonar"; pinging: boolean; distanceCm: number | null }
  | { kind: "button"; pressed: boolean }
  | { kind: "line"; dark: boolean } // an IR line sensor over a dark (non-reflective) surface
  | { kind: "imu"; pitch: number; roll: number } // degrees
  | { kind: "driver"; channels: number[] } // an H-bridge's or stepper driver's per-channel drive, −1..1
  | { kind: "none" };

/** A knob in the scene strip: what the world does to a sensor. Labels come from i18n by `id`. */
export type SceneKnob =
  | { id: "distance"; kind: "range"; min: number; max: number; step: number; value: number; unit: "cm" }
  | { id: "pitch" | "roll"; kind: "range"; min: number; max: number; step: number; value: number; unit: "deg" }
  | { id: "pressed"; kind: "hold"; value: boolean } // shown as a press that latches until pressed again
  | { id: "dark"; kind: "toggle"; value: boolean };

export type SceneValue = number | boolean;

/** What a device can ask about the nets its pins sit on. */
export type DeviceContext = {
  partId: string;
  part: PlacedPart;
  def: PartDef;
  /** Deterministic noise, seeded from the design and part ids. Returns [0, 1). */
  random(): number;
  /**
   * A fixed level a device pin's net holds without any board pin driving it:
   * 0 for a net with a ground pin, 1 for a net with a live supply pin, null
   * otherwise (a bare board pin, or nothing). A push button uses it to know
   * what its far leg is tied to.
   */
  fixedLevel(devicePin: string): Level | null;
  /**
   * The device on the other side of a device pin's net, by that device's pin
   * (a TT motor's terminal reaches its driver's OUT pin). `want` picks among
   * several (two motors in parallel on one channel share the net with the
   * driver: the motor asks for the device with `terminal`). Null when the net
   * holds no other simulated device that fits.
   */
  neighbour(devicePin: string, want?: (device: Device) => boolean): { device: Device; pin: string } | null;
  /**
   * The live supply voltage on a device pin's net (the catalog figure
   * `analyzePower` gives it), or null when the net carries none. The
   * TCRT5000's AO uses its VCC's. Optional so a test context may leave it out.
   */
  netVolts?(devicePin: string): number | null;
};

/**
 * One simulated part. Pins are the part's own pin ids. Time `t` is the
 * model's clock in milliseconds, so a device can answer "the pulse that
 * ranging started at t−1 produced".
 */
export interface Device {
  readonly type: string;
  readonly partId: string;
  /** The scene knobs this device exposes (in the order the strip shows them). */
  readonly scene: SceneKnob[];
  setScene(id: SceneKnob["id"], value: SceneValue): void;
  /** A board pin drives one of this device's pins. */
  write(pin: string, drive: Drive, t: number): void;
  /** The level the device itself holds on `pin`, or null when it lets the net float. */
  read(pin: string, t: number): Level | null;
  /** A voltage the device puts on an analog output pin, in volts, or null when `pin` isn't one. */
  readAnalog?(pin: string, t: number): number | null;
  /**
   * `pulseIn` semantics: the high time in microseconds of the pulse the device
   * emits on `pin` after its trigger, or 0 when there is none (the HC-SR04's
   * Echo with nothing in range, or Trig never pulsed).
   */
  pulse?(pin: string, t: number): number;
  /** The level this device drives onto a terminal it feeds (an H-bridge OUT pin), 0..1 of its supply. */
  terminal?(pin: string, t: number): number;
  /** A stepper driver's rotor position in degrees (the motor on its coil outputs shows it). */
  rotor?(t: number): number;
  /** I²C, when the device is a bus device. */
  i2c?: {
    address: number;
    write(bytes: number[], t: number): void;
    /** Read `count` bytes, from `register` when given (a repeated-start read). */
    read(count: number, register: number | undefined, t: number): number[];
  };
  /** One-way UART the device sends on (the LD19's Tx): parsed records, not bytes. */
  uart?: {
    baud: number;
    txPin: string;
    /** The next `count` records the device has sent since the last call. */
    records(count: number, t: number): UartRecord[];
  };
  /**
   * The shells' plain text path to a display (the SSD1306): show these lines,
   * at most 4, each cut to 16 characters. Drawing bytes sent over I²C are not
   * rendered.
   */
  showText?(lines: string[]): void;
  /** Advance the device's own time (a sweep, a spinning motor). */
  tick(dtMs: number, t: number): void;
  visual(t: number): SimVisual;
}

/** One parsed UART record (an LD19 point: angle in degrees, distance in mm, intensity 0–255). */
export type UartRecord = { angle: number; distanceMm: number; intensity: number };

export type DeviceFactory = (ctx: DeviceContext) => Device;

/** Why a part wired to the board isn't simulated. */
export type NotSimulated =
  | { status: "not-ready"; what: string } // a warning's `what`, or the part's own unfinished todo
  | { status: "no-model" }
  | { status: "via-cable" }
  | { status: "unpowered" }
  | { status: "via-shifter"; shifter: string; what: string | null }; // reached only through a shifter that isn't ready (`what`: its warning, or null when unpowered)

export type SimDevice = {
  part: PlacedPart;
  def: PartDef;
  /** The board pins this part's signal pins reach, with the part's own pin on each; `through` names the level shifter a signal crosses. */
  pins: { boardPin: SetupPin; devicePin: string; through?: string }[];
  device: Device | null;
  why: NotSimulated | null; // null when `device` is set
};

/** The simulated board, built by `simModel`; shells drive it through these. */
export interface SimBoard {
  readonly board: PlacedPart;
  readonly language: CodeLanguage | null;
  readonly setup: SetupModel;
  readonly devices: SimDevice[];
  /** The clock, in ms. */
  now(): number;
  tick(dtMs: number): void;
  /** Board pin ids (the board part's own pin ids, as in `SetupPin.boardPin`). */
  write(boardPin: string, drive: Drive): void;
  /** What the board pin reads: a device's level, else the pin's pull, else 0 with `pull` null (nothing holds it; the shell may warn). */
  read(boardPin: string, pull: "up" | "down" | null): Level;
  /** The analog voltage on a board pin, in volts (0 when nothing drives it). */
  readAnalog(boardPin: string): number;
  pulseIn(boardPin: string, timeoutUs?: number): number;
  i2cScan(): number[];
  i2cDevice(address: number): Device | null;
  /** The device sending UART into this board pin (RX), if any. */
  uartInto(boardPin: string): Device | null;
  /** The device whose pin a board pin reaches, if simulated. */
  deviceOn(boardPin: string): { device: Device; pin: string } | null;
  visuals(): Map<string, SimVisual>; // by part id, every simulated device
};

/** A shell over a `SimBoard`: one per board language. */
export interface Shell {
  /** Lines printed when the console opens (the Serial Monitor's banner, the REPL's version line). */
  readonly banner: string[];
  readonly prompt: string;
  /** The program the simulated board runs (the console sketch, or the REPL's pre-run setup). */
  readonly code: string;
  readonly codeFilename: string;
  /** Run one input line; returns the lines printed. */
  run(line: string): string[];
  /** Advance time; returns lines a running `watch` printed. */
  tick(dtMs: number): string[];
}
