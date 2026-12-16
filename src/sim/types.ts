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
  | { kind: "led"; brightness: number } // an indicator LED, 0 (off) .. 1 (full)
  | { kind: "buzzer"; hz: number | null } // a passive buzzer: the square wave's frequency while it sounds, else null
  | { kind: "pixels"; colours: [number, number, number][] } // an addressable LED strip: one [r, g, b] (0..255 each) per LED
  | { kind: "oled"; lines: string[]; columns?: number; rows?: number } // up to 4 lines of 16 characters (the character LCD shows its 2 here too); `columns` and `rows` are a smaller screen's own (R197)
  | { kind: "matrix"; rows: number[] } // an 8x8 LED matrix: a byte a row, top first, bit 7 at the left
  | { kind: "digits"; cells: number[]; segments: 7 | 14; level: number } // a segment display, leftmost digit first: 7 segments (bit 0 a .. bit 6 g, bit 7 the point; TM1637, MAX7219) or 14 (HT16K33, bits 0-13 a..n, bit 14 the point); level 0..1 is its brightness, 0 off
  | { kind: "epaper"; busy: boolean; cols: number; ink: number[]; refreshes: number } // a 250 x 122 e-paper turned on its side, as `cols` x (ink.length / cols) cells of 0..1 black; the picture only changes when a refresh ends
  // A colour screen (R198): its glass as RGB565, row by row from the top left; `light` 0 (dark: asleep, off, or its
  // backlight off) .. 1; `version` counts the changes, so a drawer redraws only when it moves. The array is the
  // device's own: read it, never keep or change it.
  | { kind: "screen"; width: number; height: number; round: boolean; light: number; pixels: Uint16Array; version: number }
  | { kind: "lidar"; sweeping: boolean; angle: number } // the sweep's current angle, degrees
  | { kind: "sonar"; pinging: boolean; distanceCm: number | null }
  | { kind: "button"; pressed: boolean }
  | { kind: "line"; dark: boolean } // an IR line sensor over a dark (non-reflective) surface
  | { kind: "imu"; pitch: number; roll: number } // degrees
  | { kind: "head"; yaw: number; pitch: number; roll: number } // an orientation sensor (BNO085): the three angles of the head it rides on, degrees
  | { kind: "climate"; celsius: number; humidity: number; hpa: number | null } // °C, %RH, hPa (null: the sensor has no pressure, as the DHT22)
  | { kind: "lux"; lux: number } // a light sensor (BH1750): the illuminance it sees, in lux
  | { kind: "clock"; text: string } // a real-time clock (DS3231): the date and time it holds, "YYYY-MM-DD HH:MM:SS"
  | { kind: "tof"; distanceMm: number | null } // a time-of-flight ranger (VL53L0X): the distance it last measured, null when nothing came back
  | { kind: "motion"; detected: boolean } // a PIR sensor: its OUT is high while it sees motion
  | { kind: "gps"; fix: boolean; lat: number; lon: number } // degrees, north and east positive; the position is only meaningful with a fix
  | { kind: "stick"; x: number; y: number; pressed: boolean } // a thumb joystick: each axis −100..100 %, 0 centred
  | { kind: "knob"; turn: number } // a potentiometer's shaft: 0..100 % of its travel
  | { kind: "gauge"; what: "light" | "moisture"; percent: number } // an analog sensor's scene: the light on a photoresistor or the moisture round a soil probe, 0..100 %
  | { kind: "obstacle"; seen: boolean } // an IR obstacle sensor: something is in its range
  | { kind: "encoder"; position: number; pressed: boolean } // a rotary encoder: detents turned from where it started, and its push switch
  | { kind: "driver"; channels: number[]; outputs?: Record<string, number> } // an H-bridge's or stepper driver's per-channel drive, −1..1; an H-bridge's OUT pins, 0..1 of its motor supply (R166)
  | { kind: "pwm"; channels: number[]; freqHz: number | null } // a PWM driver's 16 outputs, 0..1 of each period high, and its frequency (null asleep)
  | { kind: "busServo"; angle: number; id: number } // an STS3215's horn, degrees 0–360, and its bus ID
  | { kind: "bluetooth"; paired: boolean; toPhone: string; fromPhone: string } // the last line each way ("" = none yet)
  | { kind: "camera"; frame: CameraFrame } // the scene the camera sees right now
  | { kind: "hdmi"; width: number; height: number; lines: string[] } // an HDMI display (R201): a test picture at the panel's size, with the lines the code sent over it; never the board's own desktop
  | { kind: "power"; volts: number; amps: number; charge: number | null } // a rail: its volts, the budget's load, a battery's charge 0–100
  | { kind: "board"; pins: Record<string, BoardPinState> } // the simulated board itself: its wired and driven pins, by board pin id (R165)
  | { kind: "none" };

/**
 * What one board pin is doing, for the console's pin readout and the bench's
 * on-board LEDs: driven to a level, a PWM wave, an input (with the level a
 * simulated device holds it at, or null when nothing does), an analog input's
 * volts, or a bus line. A pin the code drove last decides over a device.
 */
export type BoardPinState =
  | { kind: "out"; level: Level }
  | { kind: "pwm"; duty: number; hz: number }
  | { kind: "in"; level: Level | null }
  | { kind: "analog"; volts: number }
  | { kind: "bus"; bus: "i2c-sda" | "i2c-scl" | "uart" | "spi" };

/** A knob in the scene strip: what the world does to a sensor. Labels come from i18n by `id`. */
export type SceneKnob =
  | { id: "distance"; kind: "range"; min: number; max: number; step: number; value: number; unit: "cm" | "mm" }
  | { id: "pitch" | "roll" | "yaw" | "latitude" | "longitude"; kind: "range"; min: number; max: number; step: number; value: number; unit: "deg" }
  | { id: "charge" | "light" | "humidity" | "moisture" | "stickX" | "stickY" | "turn"; kind: "range"; min: number; max: number; step: number; value: number; unit: "%" }
  | { id: "position"; kind: "range"; min: number; max: number; step: number; value: number; unit: "detents" }
  | { id: "temperature"; kind: "range"; min: number; max: number; step: number; value: number; unit: "degC" }
  | { id: "pressure"; kind: "range"; min: number; max: number; step: number; value: number; unit: "hPa" }
  | { id: "illuminance"; kind: "range"; min: number; max: number; step: number; value: number; unit: "lx" }
  | { id: "pressed"; kind: "hold"; value: boolean } // shown as a press that latches until pressed again
  | { id: "dark" | "load" | "paired" | "motion" | "fix" | "obstacle"; kind: "toggle"; value: boolean }
  | { id: "message"; kind: "text"; value: string }; // a line to send (the strip shows an input and a Send button)

export type SceneValue = number | boolean | string;

/** What a camera sees: the scene description the drawers (SVG here, Python in the lab) render. */
export type CameraFrame = {
  width: number;
  height: number;
  /** Brightness, 0–100 %. */
  light: number;
  /** The object's distance in cm (the depth cameras' knob), or null on a colour-only camera. */
  distanceCm: number | null;
  /** Frames since the camera started, at the part's frame rate. */
  counter: number;
};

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
   * The simulated device at the far end of the cable on this part's port (or
   * on port `port` of part `of`, to walk a chain), and that device's port, or null (no cable, or the far part has no model that
   * is running). The bus servo adapter follows its chain with it. Optional so
   * a test context may leave it out.
   */
  cabled?(port: string, of?: string): { device: Device; port: string } | null;
  /**
   * The live supply voltage on a device pin's net (the catalog figure
   * `analyzePower` gives it), or null when the net carries none. The
   * TCRT5000's AO uses its VCC's. Optional so a test context may leave it out.
   */
  netVolts?(devicePin: string): number | null;
  /**
   * The power budget's typical load on this part's rail, in mA, or null when
   * the budget has none for it (a part that isn't a supply or a regulator).
   * A power part shows it as amps. Optional so a test context may leave it out.
   */
  loadMa?(): number | null;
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
    /** False while the device does not answer on the bus (the VL53L0X with SHDN low): it is then left out of scans and reads. Optional; a device that always answers leaves it out. */
    present?(): boolean;
    write(bytes: number[], t: number): void;
    /** Read `count` bytes, from `register` when given (a repeated-start read). */
    read(count: number, register: number | undefined, t: number): number[];
  };
  /**
   * Two-way serial bytes (the bus servo adapter, the HC-05). `rxPin` is the
   * device pin that receives what the board's TX sends; `txPin` the one the
   * device sends on (into the board's RX). `receive` takes what the board
   * transmitted; `transmit` returns up to `max` bytes the device has to say.
   * `baud` is the line speed now (it can change, as the HC-05's does in AT mode).
   */
  serial?: {
    readonly baud: number;
    rxPin: string | null;
    txPin: string | null;
    receive(bytes: number[], t: number): void;
    transmit(max: number, t: number): number[];
  };
  /** A camera describes its scene; the drawer renders it, so bytes never cross the bridge. */
  frame?(t: number): CameraFrame;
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
   * rendered. A segment display (the TM1637, the MAX7219 digits, the HT16K33
   * backpack) takes the first line as a library's print() would show it, the
   * way its `begin()` leaves the chip (on, bright): a `.` after a character
   * lights that character's point. An HDMI display (R201) takes up to 6 lines of 40 over its test
   * picture.
   */
  showText?(lines: string[]): void;
  /**
   * One packet to a MAX7219: its register `address` and `data`, as the 16
   * bits a sketch shifts out would latch them. The scripted Serial Monitor
   * sends what its sketch sends without clocking 16 edges a packet.
   */
  setRegister?(address: number, data: number): void;
  /**
   * The shells' path to an e-paper panel: send a whole picture, named, as the
   * code that clocks it out would (reset, clear the RAM, write the frame, start
   * a refresh), without clocking 32 000 bits a pin at a time. The refresh
   * still takes its time, and BUSY goes high for it.
   */
  drawPattern?(pattern: string): void;
  /**
   * Bytes clocked into a colour screen's SPI (R198): the board's SPI port
   * writing them while the screen's CS is low, each a command or data by the
   * level its DC pin has then. A shell's or real MicroPython's `spi.write`
   * reaches the screen this way; bit-banged SCK and MOSI edges reach it
   * through `write`.
   */
  spiWrite?(bytes: ArrayLike<number>, t: number): void;
  /**
   * One cycle (or part of one) on the board's SPI port to a part that answers
   * (the Arducam camera's ArduChip, R203): the bytes the board sends while the
   * part's CS is low, and the bytes clocked back, the same count. A part
   * answers only while its own CS is low (null while it is not selected, so a
   * second answering part on the bus can be heard); bit-banged edges reach it
   * through `write`, and its MISO is read through `read`.
   */
  spiExchange?(bytes: ArrayLike<number>, t: number): number[] | null;
  /**
   * One command and its data bytes to a colour screen, as a driver sends them
   * (DC low for the command, high for the data): the scripted shells send
   * what their printed code sends without driving CS and DC for each byte,
   * as the MAX7219 takes `setRegister`.
   */
  screenCommand?(command: number, data: ArrayLike<number>): void;
  /**
   * The shells' path to an addressable LED strip (the WS2812B). Its one-wire
   * bit stream is not a pin `Drive`, so, as the OLED takes `showText`, the
   * strip takes the colours the code set: one [r, g, b] per LED, LED 0 first.
   * Missing LEDs go dark, extra entries are ignored, each channel is rounded
   * and clamped to 0..255.
   */
  setPixels?(colours: readonly (readonly number[])[]): void;
  /**
   * The one-wire sensor's (DHT22) answer, as the five bytes it sends: humidity
   * ×10 (two bytes, big-endian), temperature ×10 (two bytes, the top bit the
   * sign), and their sum's low byte. The sensor's microsecond timing cannot be
   * expressed as pin `Drive`s, so, as the OLED takes `showText`, the shells
   * call this to take a reading. A reading asked for sooner than the sensor's
   * 2 seconds after the last one returns the previous bytes.
   */
  dhtFrame?(t: number): number[];
  /**
   * A rotary encoder's detents turned so far (clockwise positive), from where
   * it started. A scripted shell cannot watch a jump of several detents edge
   * by edge, so it asks for the count; the CLK and DT levels still follow the
   * last detent's transition, so a level read is truthful.
   */
  encoderCount?(): number;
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
  | { status: "usb-only" } // the bus servo adapter with its jumper on B: only a computer's USB reaches it
  | { status: "unpowered" }
  | { status: "via-shifter"; shifter: string; what: string | null } // reached only through a shifter that isn't ready (`what`: its warning, or null when unpowered)
  | { status: "via-driver"; driver: string; what: string | null }; // on the outputs of a PWM driver (a PCA9685) that isn't ready (`what` as above)

export type SimDevice = {
  part: PlacedPart;
  def: PartDef;
  /** The board pins this part's signal pins reach, with the part's own pin on each; `through` names the level shifter a signal crosses. */
  pins: { boardPin: SetupPin; devicePin: string; through?: string }[];
  /** The PWM driver outputs (a PCA9685's `pwm3`) this part's pins sit on: it is reached through the driver, not a board pin. */
  driven?: { driver: string; output: string; devicePin: string }[];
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
  /** The device sending one-way UART records into this board pin (RX), if any. */
  uartInto(boardPin: string): Device | null;
  /** The two-way serial device sending into this board pin (the board's RX), if any. */
  serialInto(boardPin: string): Device | null;
  /** The two-way serial device receiving what this board pin (the board's TX) sends, if any. */
  serialFrom(boardPin: string): Device | null;
  /** The SPI devices (the colour screens, R198) whose SCK is on board pin `sck` and MOSI on `mosi`: what the board's SPI port writes there reaches each, and each listens while its own CS is low. */
  spiOn(sck: string, mosi: string): Device[];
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

/**
 * A key that changes when any visual does, for skipping a repost or a redraw:
 * a screen's pixels stand in by their `version`, so a whole glass is never
 * turned into text.
 */
export function visualsKey(entries: Iterable<[string, SimVisual]>): string {
  return JSON.stringify([...entries], (_k, v) => (ArrayBuffer.isView(v) ? undefined : v));
}
