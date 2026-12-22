// Part data model. Every later layer (warning rules, pin table, diagram) reads
// these types. A part is one data file in ./defs with no new code needed.

import type { I2cFacts } from "./i2c";
import type { PortType } from "./ports";

/** A number taken from a document. `source` must be one of the part's `sources`. */
export type Figure = { value: number; source: string; estimate?: boolean };

// SPI: the board drives MOSI and SCK and reads MISO. A part's chip select is
// an ordinary output, so it needs only "out" (rulings R150).
export type Capability =
  | "out"
  | "pwm"
  | "analog"
  | "i2c-sda"
  | "i2c-scl"
  | "uart-tx"
  | "uart-rx"
  | "spi-mosi"
  | "spi-miso"
  | "spi-sck";

export type PinKind =
  | "ground"
  | "power-out" // supplies power while its part is powered (regulator OUT, battery +, Uno 3.3V)
  | "power-rail" // supplies power if the part is powered some other way, otherwise it can power the part (Uno 5V, ESP32 5V/3V3, Pi 5V)
  | "power-in" // consumes power (sensor VCC, servo V+, Uno VIN, driver VS)
  | "io" // general-purpose board pin (direction unknown)
  | "input" // a part's signal input (driver IN1, servo signal, Trig)
  | "output" // a part's signal output (Echo, IR DO)
  | "shifted" // level-shifter channel side; level follows its rail
  | "motor-out" // driver output terminal
  | "motor-in" // motor terminal
  | "contact" // a switch contact: no voltage or direction of its own (relay COM/NO/NC, push-button legs)
  | "reserved"; // exposed but not for user wiring (ESP32 flash pins, RESET, AREF…)

export type PinDef = {
  id: string; // stable across all settings
  label: string; // as printed on the board: "D9", "5V", "IN1", "Trig"
  kind: PinKind;
  group: string; // layout grouping, e.g. "digital", "power", "analog"
  side: "left" | "right" | "top" | "bottom";
  caps?: Capability[]; // io pins
  // io pins: capabilities the chip's routing matrix can give the pin besides
  // its fixed `caps` (ESP32 serial on most GPIOs). Warnings accept them, but
  // suggestions keep to `caps` except for serial (see freePins).
  routable?: Capability[];
  logic?: Figure | { followsPin: string }; // io/input/output/shifted level in volts
  tolerant5V?: boolean; // io/input: accepts 5 V signals
  maxSignalVolts?: Figure; // io/input: the most a signal pin may be driven to
  volts?: Figure; // power-out/power-rail nominal
  maxVolts?: Figure; // power-out max (e.g. LiPo full 8.4 V)
  maxCurrentMa?: Figure; // power-out/power-rail budget; io per-pin limit
  minInVolts?: Figure; // power-in/power-rail accepted range
  maxInVolts?: Figure;
  drawMa?: Figure; // power-in worst-case draw (stall/peak); motor-in stall; a board's own draw on its feeding rails
  typicalMa?: Figure; // power-in / motor-in / port power line: draw while doing its normal job
  drawsFrom?: {
    pins: string[];
    converter: "linear" | "switching";
    efficiency?: Figure;
  }; // power-out / power-rail / motor-out: which input pins this output's current is drawn from
  usableFraction?: Figure; // battery + pin: share of the rated capacity a robot can use (0-1)
  powersPart?: boolean; // power-in/power-rail: feeding it powers the whole part
  // power-in: the pin is the cell a gauge measures (the MAX17048's Bat), so
  // "Connect it for me" feeds it only from a battery and never from a board's
  // own rail, which would fit its voltage range but measure nothing (R205).
  cellOnly?: boolean;
  required?: boolean; // must be connected for the part to work (rule 7)
  // required pins: the todo's fix for this pin, in place of the generic "Wire
  // X to …" step, when the maker's own instruction says more (the LD19's
  // "the PWM pin must be grounded"). Pins with the same text share one copy,
  // and these sentences come after the generic steps.
  todoFix?: string;
  needs?: Capability[]; // input or output: capabilities the connected board pin must have
  pullUp?: boolean; // input: an open-drain line the part pulls up to its own logic level (an I²C breakout's pull-ups)
  port?: { id: string; line: string }; // a line inside port `id` (e.g. "vbus"); never drawn on an edge, takes no wire
  // power-out: the id of a port of the same part. The line gives power only
  // while that port has no cable: plugging a supply into it hands the line's
  // net over to the supply (the S100 camera board's GMSL 12 V comes from J25
  // until its DC jack is used). Tie the line to the port's power line so the
  // supply reaches it.
  untilPlugged?: string;
  // power-out/power-rail: the id of the power pin of the same part whose
  // budget this rail's load also counts against (the Uno's 3.3 V regulator
  // runs from its 5V, so off USB a load on 3.3V uses 5V's budget too).
  fedFrom?: string;
  // a port's power line: the most current this socket's line carries to the
  // part at the cable's far end (each of the S100 camera board's GMSL
  // sockets, 550 mA), checked per socket on top of any shared budget.
  lineMaxMa?: Figure;
  // io pins: reaches only the chip's analog-to-digital converter, so it can't
  // read or drive a digital signal (the Nano's A6 and A7).
  analogOnly?: boolean;
  // output pins: gives a voltage to be measured, not a digital level (the
  // TCRT5000's AO), so it belongs on an analog input, `analogOnly` ones too.
  analogOut?: boolean;
  // io pins: the chip has no internal pull-up or pull-down on this pin, so a
  // switch alone leaves it floating (the ESP32's GPIO34–39).
  noInternalPull?: boolean;
  // io pins: the chip has an internal pull-up but no usable pull-down on this
  // pin, so a switch to a supply alone leaves it floating while open (the
  // ATmega328P's port pins; the RP2350's GPIOs, whose pull-down erratum E9
  // defeats). Never set from a guess: the part's sources must say so.
  noInternalPullDown?: boolean;
  // input pins: the lowest level that reads as high. Volts, or `ofLevel`: a
  // fraction of the pin's own logic level (0.7 × VDD on the A4988, whose
  // level follows VDD).
  minHigh?: Figure | { ofLevel: Figure };
  // required input pins: the board itself holds this pin low until something
  // outside takes it high (the DRV8825 carrier's RST and SLP), so a wire that
  // only reaches other inputs, as RST joined to SLP, doesn't finish it.
  // Never set from a guess: the part's sources must say so.
  heldLow?: boolean;
  // input pins: the maker's document says this pin may be wired straight to
  // a supply to hold it high, up to this voltage (the DRV8825 carrier's RST
  // and SLP: "a logic high voltage between 2.2 and 5.25 V"). Rule 3 then
  // leaves a supply on it alone while every source on the net stays at or
  // under this and at or over the pin's `minHigh` (R176). Never set from a
  // guess: without the document's own voltage a supply on a signal pin
  // stays a problem (R82).
  //
  // `sameAs` (a power pin of the same part) is for a page that says to tie the
  // pin to the part's own supply (the GY-302's ADDR "connected to VCC"): only
  // a source that also feeds that pin will do (R218).
  tieHigh?: { maxVolts: Figure; sameAs?: string };
};

/**
 * Two contact pins the part's switch joins, and when: a button while it is
 * pressed, a hand-worked change-over switch while it is pressed or while it
 * is released (a limit switch's COM and NC, R176), a relay while its coil is
 * on, or while it is off (at rest). Vizio never models which state the
 * switch is in.
 */
export type SwitchPair = { a: string; b: string; when: "pressed" | "released" | "on" | "off" };

/** A socket a cable plugs into. One cable per port. */
export type PortDef = {
  id: string;
  label: string; // as printed: "CAM 0", "USB-C power"
  type: PortType;
  required?: boolean; // the part can't work without this cable
  worksWith?: string[]; // board part ids the maker documents this accessory for; absent = any board
  // A supply's plug: the boards the maker sells or documents this supply
  // for. Wording only, not a fit rule: a fix names this supply for these
  // boards, and "a … power supply such as" it for any other (ruling R8′).
  madeFor?: string[];
  // A socket whose line has its own limit (`lineMaxMa`): what kind of socket
  // it is and what plugs into it, for that warning's copy ("Each GMSL socket
  // carries …", "Use a GMSL camera that draws …").
  socketNoun?: { kind: string; takes: string };
  // A video socket: "out" sends a picture (a board's HDMI port), "in" takes
  // one (a display's HDMI input). A cable between two outs or two ins is a
  // plug-fit warning even when the plugs fit (ruling R201).
  video?: "out" | "in";
};

export type SettingDef =
  | {
      id: string;
      label: string;
      type: "boolean";
      default: boolean;
      help: string;
      /**
       * The maker says this must be off while the part's `poweredBySetting`
       * is on (the RDK X3 Module's U112 jumper with its 12 V adapter).
       */
      offWithOwnSupply?: boolean;
    }
  | {
      id: string;
      label: string;
      type: "number";
      default: number;
      min: number;
      max: number;
      step: number;
      unit: string;
      help: string;
    }
  | {
      id: string;
      label: string;
      type: "choice";
      default: string;
      options: { value: string; label: string }[];
      help: string;
    };

export type SettingValues = Record<string, boolean | number | string>;

export type Category =
  "Boards" | "Motors" | "Drivers" | "Sensors" | "Displays" | "Power" | "Helpers";

export type Currency = "usd" | "cny";
export type CnyPrice = {
  value: number; // whole yuan
  source: string; // where to check the price (the listing it was read from, or for an estimate a search page)
  checked: string; // YYYY-MM-DD, the date the figure was set or checked
  estimate?: boolean;
};
// `query` is the search a link was built from; with it, the same search can be
// pointed at either shop (buyUrl in shops.ts). Without it, `url` is fixed.
export type BuyLink = { url: string; shop: string; checked?: string; query?: string };

/**
 * The frames a simulated camera makes: size, rate, and whether it measures
 * distance too (a depth map). Each number is a Figure, so it carries its
 * source or `estimate: true`.
 */
export type CameraSpec = { width: Figure; height: Figure; fps: Figure; depth: boolean };

export type PartDef = {
  id: string; // "arduino-uno-r3"
  name: string; // "Arduino Uno R3"
  category: Category;
  description: string; // states the exact variant
  keywords: string[]; // search aliases
  priceUsd: number; // approx typical
  priceCny?: CnyPrice;
  buy?: BuyLink;
  sources: string[]; // all URLs used
  /** A part on the I²C bus: the address it answers at and how its maker lets it change (R218). A new I²C part needs it. */
  i2c?: I2cFacts;
  /**
   * A part a board picks by a chip select: its clock and data-in pins, and
   * each select pin with the level that picks it (R221). A screen with a card
   * socket has two (Arduino's SD library picks a card by driving its select
   * LOW, Sd2Card.cpp). A new SPI part needs it.
   */
  spi?: { clock: string; data: string; selects: Record<string, "low" | "high"> };
  settings?: SettingDef[];
  ties?: string[][]; // pin ids internally connected (e.g. all GND pins)
  // A name for a tie group, keyed by its first pin id. Warnings that name the
  // whole group by one of its pins use this instead of that pin's label.
  tieNames?: Record<string, string>;
  // Which contact pins the part's switch joins (every part with contact pins
  // has them). Ties carry a join on to the pins tied to its ends.
  switches?: SwitchPair[];
  pins: PinDef[] | ((s: SettingValues) => PinDef[]);
  ports?: PortDef[]; // static, not setting-dependent
  camera?: CameraSpec; // a camera: the frames the console simulates
  alwaysPowered?: boolean; // batteries
  // A plug-in supply, not a battery: where a fix names "a battery such as …"
  // to wire up, it is never one of them (rulings R157).
  mains?: boolean;
  // A motor its kit's maker runs several of from one supply: `count` of them
  // on a supply of `volts` that gives at least `minMa` are not counted by
  // their stall currents (rule 4), because the maker documents that supply
  // for that many. Each figure carries the maker's page as its source.
  kitSupply?: { count: number; volts: Figure; minMa: Figure };
  // A motor driver: the most current each of its channels is rated to give for
  // as long as the motor runs (not a peak). Which outputs make one channel is
  // in src/connect/channels.ts. Rule 4 holds motors sharing a channel to it.
  channelMaxMa?: Figure;
  // A brushed motor: the top of the voltage range its maker rates it for. Rule 3
  // warns about a supply far over it (src/checks/rules/motorVoltage.ts, R219). A
  // stepper has none: its driver limits the current whatever the supply.
  motorMaxVolts?: Figure;
  poweredBySetting?: string; // boolean setting id that powers the part (USB)
  /**
   * The maker says the board takes power one way at a time: through its
   * `poweredBySetting`, or through one of these supply pins (one id for each
   * tied group). `damage` only where that same page says two can damage it.
   */
  onePowerWay?: { pins: string[]; damage?: true; source: string };
};

/** Every setting of the part at its default value. */
export function defaultSettings(part: PartDef): SettingValues {
  const values: SettingValues = {};
  for (const s of part.settings ?? []) values[s.id] = s.default;
  return values;
}

/** The part's pins for the given settings. Missing settings take their defaults. */
export function resolvePins(part: PartDef, settings: SettingValues): PinDef[] {
  if (typeof part.pins !== "function") return part.pins;
  return part.pins({ ...defaultSettings(part), ...settings });
}
