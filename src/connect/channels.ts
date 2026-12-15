// Which of a motor driver's outputs make one channel, and which of a motor's
// terminals make one winding (R180). "Connect it for me" wires a winding to a
// channel and nothing else: two outputs of different channels on one winding
// is a mistake no check would name, so a driver or motor that is not listed
// here is left to the maker.
//
// Every pair below is already in the repository with its document:
// - L298N, TB6612FNG, DRV8833: the simulator's H-bridge table
//   (src/sim/devices/hBridge.ts, from ST's, Toshiba's and TI's datasheets).
// - A4988: "1A/1B as one coil and 2A/2B as the other" (src/parts/defs/a4988.ts,
//   from Pololu's schematic).
// - DRV8825: "A1/A2 is one coil and B1/B2 the other" (src/parts/defs/drv8825.ts).
// - NEMA 17: "A+ and A− are one coil and B+ and B− the other" (the def's
//   description, src/parts/defs/nema17-stepper.ts).
// plan.test.ts holds every id here to the catalog.

export type DriverChannels = {
  /** What the driver turns: a brushed motor per channel, or one stepper on both. */
  drives: "dc" | "stepper";
  /** Each channel's two output pin ids. */
  channels: readonly (readonly [string, string])[];
};

export const DRIVER_CHANNELS: Readonly<Record<string, DriverChannels>> = {
  l298n: { drives: "dc", channels: [["out1", "out2"], ["out3", "out4"]] },
  tb6612fng: { drives: "dc", channels: [["ao1", "ao2"], ["bo1", "bo2"]] },
  drv8833: { drives: "dc", channels: [["aout1", "aout2"], ["bout1", "bout2"]] },
  a4988: { drives: "stepper", channels: [["out1a", "out1b"], ["out2a", "out2b"]] },
  drv8825: { drives: "stepper", channels: [["outa1", "outa2"], ["outb1", "outb2"]] },
};

export type MotorWindings = {
  kind: "dc" | "stepper";
  /** Each winding's two terminal pin ids. */
  windings: readonly (readonly [string, string])[];
};

export const MOTOR_WINDINGS: Readonly<Record<string, MotorWindings>> = {
  "tt-gear-motor": { kind: "dc", windings: [["m1", "m2"]] },
  "n20-encoder-motor": { kind: "dc", windings: [["m1", "m2"]] },
  "nema17-stepper": { kind: "stepper", windings: [["a1", "a2"], ["b1", "b2"]] },
};

/**
 * A signal input its maker says to tie to ground when nothing drives it, so
 * the plan grounds it rather than leave it on a board pin no code sets. The
 * LD19's datasheet: "When external speed control is not used, the PWM pin must
 * be grounded" (quoted with its place in src/parts/defs/ld19-lidar.ts).
 */
export const GROUND_WHEN_UNUSED: Readonly<Record<string, readonly string[]>> = {
  "ld19-lidar": ["pwm"],
};

/**
 * Pins a part works without, so the checks never ask for them, but whose part
 * is of little use unwired: "Connect it for me" wires these too (R185). A
 * joystick with only power reads nothing, an encoder motor's encoder counts
 * nothing, and a DRV8825 with DIR open turns one way only.
 */
export const WORTH_WIRING: Readonly<Record<string, readonly string[]>> = {
  "joystick-ky023": ["vrx", "vry", "sw"],
  "rotary-encoder-ky040": ["sw"],
  "n20-encoder-motor": ["enc_vcc", "enc_gnd", "enc_a", "enc_b"],
  drv8825: ["dir"],
};

/**
 * Where a part's signal goes first on a board whose code can only drive it
 * from certain pins (R185). An LED strip's data leaves a Linux board through
 * the SPI MOSI pin, and Hobot.GPIO's 50 Hz PWM on the RDK X5 is on header pins
 * 32 and 33 (both with their documents in src/program/plan.ts). No check asks
 * for it, as the wire itself is sound on any pin.
 */
const STRIP = { pin: "din", boards: { "raspberry-pi-5": ["pin19"], "raspberry-pi-4": ["pin19"], "rdk-x5": ["pin19"], "rdk-x3": ["pin19"], "rdk-x3-module": ["pin19"], "rdk-s100": ["pin19"] } };
const SERVO = { pin: "signal", boards: { "rdk-x5": ["pin32", "pin33"] } };
export const DRIVEN_FROM: Readonly<Record<string, { pin: string; boards: Readonly<Record<string, readonly string[]>> }>> = {
  "ws2812b-strip": STRIP,
  "neopixel-ring-16": STRIP,
  sg90: SERVO,
  mg90s: SERVO,
  mg996r: SERVO,
};

/**
 * The pin group the plan never uses: the RDK S100's 16-pin header belongs to
 * its real-time MCU, "not to Linux" (src/parts/defs/rdk-s100.ts), so a Python
 * program on the board can't reach a part wired there.
 */
export const MCU_GROUP = "mcu";

/**
 * A board setting that puts a serial port on the main header: the RDK S100's
 * SW6 switch, which ships with I2C5 on pins 3 and 5 and no UART (its help text
 * has the document's words). The wiring guides set it for a serial part and
 * say so; "Connect it for me" never changes a board's settings.
 */
export const SERIAL_SETTING: Readonly<Record<string, { id: string; value: string }>> = {
  "rdk-s100": { id: "sw", value: "uart" },
};

/**
 * The boards whose one hardware serial port is the USB's, where a slow serial
 * part is read on any two pins with SoftwareSerial. On every other board the
 * plan puts a part's serial pins on a hardware port (R185).
 */
export const SOFT_SERIAL_BOARDS: readonly string[] = ["arduino-uno-r3", "arduino-nano"];
