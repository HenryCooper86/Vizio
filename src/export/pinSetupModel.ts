// The facts behind a "Pin setup code" export: for one board, which of its
// pins are wired, the number the board's own language calls each one, what it
// connects to, a name for it and what mode it can safely be put in. Pure: no
// text for the maker lives here. A wrong pin number is the worst bug this
// feature can have, so a pin whose number can't be read from the catalog gets
// none, and a mode is only given when the wiring and the pin allow exactly it.

import { isI2cPin } from "../checks/flow";
import { analyzePower, buildNets, pinKey } from "../checks/nets";
import type { Net, NetPin } from "../checks/nets";
import { switchLimit } from "../checks/rules/shared";
import { farContacts } from "../checks/switches";
import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PinDef, PinKind } from "../parts/types";

export type CodeLanguage = "arduino" | "micropython" | "gpiozero" | "hobot";

const LANGUAGE: Record<string, CodeLanguage> = {
  "arduino-uno-r3": "arduino",
  "arduino-nano": "arduino",
  "esp32-devkitc": "arduino",
  "esp32-s3-devkitc-1": "arduino",
  "pi-pico-2": "micropython",
  "raspberry-pi-5": "gpiozero",
  "rdk-x3": "hobot",
  "rdk-x3-module": "hobot",
  "rdk-x5": "hobot",
  "rdk-s100": "hobot",
};

/** The language people use on this board, or null for a part that isn't one of the ten boards. */
export function boardLanguage(partType: string): CodeLanguage | null {
  return Object.hasOwn(LANGUAGE, partType) ? LANGUAGE[partType] : null;
}

// The largest pull-down resistor (kΩ) that holds a pin low, where a source
// limits it. RP2350 erratum E9 (RP2350 datasheet, Appendix D.5.1, "Affects
// RP2350 A2"; https://datasheets.raspberrypi.com/rp2350/rp2350-datasheet.pdf),
// for GPIO 0 through 47: "Driving / pulling the pad input low with a low
// impedance source of 8.2 kΩ or less will overcome the erroneous leakage".
// A Pico 2 doesn't say which stepping it carries, so the limit always holds
// (rulings R74, R94). Elsewhere the usual 10 kΩ does.
const PULL_DOWN_MAX_KOHM: Record<string, number> = { "pi-pico-2": 8.2 };

/** The largest pull-down resistor in kΩ that holds this board's pins low, or null for no limit (10 kΩ is fine). */
export function pullDownMaxKohm(partType: string): number | null {
  return Object.hasOwn(PULL_DOWN_MAX_KOHM, partType) ? PULL_DOWN_MAX_KOHM[partType] : null;
}

/**
 * The number the board's language uses for an io pin, or null when there is
 * none to read (never guessed). Uno/Nano: the id (`d9` is 9, `a4` is A4).
 * ESP32s: the id's GPIO number. Pico 2 and Pi 5: the GP / GPIO number in the
 * label, since their ids are physical pins. RDK boards: the physical header
 * pin from the id; the S100's `mcuN` pins are not on the 40-pin header.
 */
export function pinNumber(partType: string, pin: PinDef): string | null {
  if (pin.kind !== "io" || !boardLanguage(partType)) return null;
  let m: RegExpMatchArray | null;
  switch (partType) {
    case "arduino-uno-r3":
    case "arduino-nano":
      m = pin.id.match(/^([da])(\d+)$/);
      return m ? (m[1] === "a" ? `A${m[2]}` : m[2]) : null;
    case "esp32-devkitc":
    case "esp32-s3-devkitc-1":
      m = pin.id.match(/^gpio(\d+)$/);
      return m ? m[1] : null;
    case "pi-pico-2":
      m = pin.label.match(/^GP(\d+) \(pin \d+\)$/);
      return m ? m[1] : null;
    case "raspberry-pi-5":
      m = pin.label.match(/^GPIO(\d+) \(pin \d+\)$/);
      return m ? m[1] : null;
    default:
      m = pin.id.match(/^pin(\d+)$/);
      return m ? m[1] : null;
  }
}

/**
 * One board pin's I²C line: the controller as the board's documents print it,
 * the line, and the bus number code can open, only where a source gives one.
 */
export type I2cLine = { controller: string; line: "sda" | "scl"; bus?: number };

// Only the board pins the catalog marks with I²C caps (rule 8 warns about an
// I²C part on any other pin), keyed by `pinNumber`. Ruling R76.
const I2C_MAP: Record<string, Record<string, I2cLine>> = {
  // RP2350 datasheet §1.2.3 Table 3 (https://datasheets.raspberrypi.com/rp2350/rp2350-datasheet.pdf):
  // GPIO 4 "I2C0 SDA", GPIO 5 "I2C0 SCL"; the Pico 2 pinout marks them "I2C (default)".
  // MicroPython's rp2 quick reference (https://docs.micropython.org/en/latest/rp2/quickref.html):
  // "i2c = I2C(0)   # default assignment for Pico: scl=Pin(5), sda=Pin(4)".
  "pi-pico-2": {
    "4": { controller: "I2C0", line: "sda", bus: 0 },
    "5": { controller: "I2C0", line: "scl", bus: 0 },
  },
  // Raspberry Pi's kernel tree, Pi 5 device tree
  // (https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm64/boot/dts/broadcom/bcm2712-rpi.dtsi):
  // "i2c1_pins: &rp1_i2c1_2_3 {};", "i2c_arm: &i2c1 {", alias "i2c1 = &i2c1;".
  // Overlay README (https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm/boot/dts/overlays/README):
  // "i2c1-pi5 … pins_2_3 Use GPIOs 2 and 3 (default)", "Use i2c-1 with jumper wires from GPIOs 2&3".
  "raspberry-pi-5": {
    "2": { controller: "I2C1", line: "sda", bus: 1 },
    "3": { controller: "I2C1", line: "scl", bus: 1 },
  },
  // D-Robotics 40-pin I2C page (https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/03_Basic_Application/01_40pin_user_sample/i2c.md):
  // "By default, RDK X3 enables I2C0 on pin 40, with physical pin numbers 3 and 5"
  // (scoped to the RDK X3 series, the Module included). It names no /dev node.
  "rdk-x3": {
    "3": { controller: "I2C0", line: "sda" },
    "5": { controller: "I2C0", line: "scl" },
  },
  "rdk-x3-module": {
    "3": { controller: "I2C0", line: "sda" },
    "5": { controller: "I2C0", line: "scl" },
  },
  // Same page: "By default, RDK X5 enables I2C5 (physical pin numbers 3 and 5)
  // and I2C0 (physical pin numbers 27 and 28)".
  "rdk-x5": {
    "3": { controller: "I2C5", line: "sda" },
    "5": { controller: "I2C5", line: "scl" },
    "27": { controller: "I2C0", line: "sda" },
    "28": { controller: "I2C0", line: "scl" },
  },
  // S100 I2C page (https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/03_Basic_Application/03_40pin_user_guide/01_s100/05_i2c.md):
  // "By default, the RDX S100 enables I2C5 (physical pins 3 and 5) and I2C4
  // (physical pins 27 and 28) on the 40-pin header". Pins 3 and 5 need the
  // 40PIN lever on I2C5; on UART2 they are reserved and never reach here.
  "rdk-s100": {
    "3": { controller: "I2C5", line: "sda" },
    "5": { controller: "I2C5", line: "scl" },
    "27": { controller: "I2C4", line: "sda" },
    "28": { controller: "I2C4", line: "scl" },
  },
};

/** The I²C line a board pin (by `pinNumber`) carries, or null outside the map. */
export function i2cBus(partType: string, pinNumber: string): I2cLine | null {
  const board = Object.hasOwn(I2C_MAP, partType) ? I2C_MAP[partType] : null;
  return board && Object.hasOwn(board, pinNumber) ? { ...board[pinNumber] } : null;
}

/** One board pin's serial port: the port's number and device, and the overlay that turns it on. */
export type UartLine = { port: number; device: string; overlay: string };

const pi5Uart = (port: number): UartLine => ({ port, device: `/dev/ttyAMA${port}`, overlay: `uart${port}-pi5` });

// Only boards with more than one serial port on their header, keyed by
// `pinNumber` (rulings R163).
// RP1 peripherals, the GPIO function table (https://datasheets.raspberrypi.com/rp1/rp1-peripherals.pdf):
// GPIO14 "UART0_TX", GPIO15 "UART0_RX", GPIO4 "UART2_TX", GPIO5 "UART2_RX",
// GPIO8 "UART3_TX", GPIO9 "UART3_RX", GPIO12 "UART4_TX", GPIO13 "UART4_RX".
// Overlay README (https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm/boot/dts/overlays/README):
// "uart0-pi5 … Enable uart 0 on GPIOs 14-15. Pi 5 only", and the same for
// uart2-pi5 (GPIOs 4-5), uart3-pi5 (8-9) and uart4-pi5 (12-13).
// The Pi 5 device tree (https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm64/boot/dts/broadcom/bcm2712-rpi-5-b.dts):
// aliases "serial0 = &uart0;", "serial2 = &uart2;", "serial3 = &uart3;",
// "serial4 = &uart4;", which the kernel names /dev/ttyAMA0, 2, 3 and 4.
const UART_MAP: Record<string, Record<string, UartLine>> = {
  "raspberry-pi-5": {
    "14": pi5Uart(0),
    "15": pi5Uart(0),
    "4": pi5Uart(2),
    "5": pi5Uart(2),
    "8": pi5Uart(3),
    "9": pi5Uart(3),
    "12": pi5Uart(4),
    "13": pi5Uart(4),
  },
};

/** The serial port a board pin (by `pinNumber`) belongs to, or null outside the map. */
export function uartPort(partType: string, pinNumber: string): UartLine | null {
  const board = Object.hasOwn(UART_MAP, partType) ? UART_MAP[partType] : null;
  return board && Object.hasOwn(board, pinNumber) ? { ...board[pinNumber] } : null;
}

export type SetupPin = {
  boardPin: string; // pin id on the board
  number: string;
  name: string; // ASCII UPPER_SNAKE, unique per board, at most 32
  partners: { part: string; pin: string }[]; // part ids and pin ids, in design order
  mode: "output" | "input" | "pullup" | null;
  note:
    | null
    | "both-directions"
    | "shifter"
    | "other-board"
    | "analog-only"
    | "no-internal-pullup"
    | "motor"
    | "pull-down" // a switch to a supply: input, add a pull-down
    | "switch-over" // a switch to a supply above the pin's limit: input, wire it to GND
    | "switch-far-side" // a switch whose other side is unwired, mixed or unknown
    | "input-only" // an input partner on a pin that can't drive: `noteAbout`
    | "mixed-switch"; // a switch and other parts on one net
  bus: null | "i2c-sda" | "i2c-scl" | "uart" | "spi";
  otherBoard?: { part: string; pin: string };
  /** The partner pin a note is about (the input an input-only pin can't drive). */
  noteAbout?: { part: string; pin: string };
};
export type SetupModel = {
  language: CodeLanguage;
  pins: SetupPin[];
  unnumbered: string[]; // board pin ids that are wired but have no number
};

export const NAME_CAP = 32;

// A net with any of these on it is a supply or ground, not a signal.
const LEAVE_OUT = new Set<PinKind>([
  "ground",
  "power-out",
  "power-rail",
  "power-in",
]);
const SDA_LABELS = new Set(["SDA", "XDA"]);
const SCL_LABELS = new Set(["SCL", "XCL"]);
const UART_LABELS = new Set(["TX", "RX", "TXD", "RXD"]);

function busOf(partners: NetPin[]): SetupPin["bus"] | undefined {
  for (const p of partners) {
    const d = p.def;
    if (!isI2cPin(d)) continue;
    if ((d.needs ?? []).includes("i2c-sda") || SDA_LABELS.has(d.label))
      return "i2c-sda";
    if ((d.needs ?? []).includes("i2c-scl") || SCL_LABELS.has(d.label))
      return "i2c-scl";
    return null; // an I²C line of unknown side: still a bus, no mode
  }
  // SPI by the part's needs only: labels like "SCK" are shared with I²C
  // parts (the BME280's SCK is its I²C clock). Its library sets these pins
  // up, so they get no mode (rulings R150).
  for (const p of partners) {
    const needs = p.def.needs ?? [];
    if (needs.some((c) => c === "spi-mosi" || c === "spi-miso" || c === "spi-sck"))
      return "spi";
  }
  for (const p of partners) {
    const d = p.def;
    if (
      (d.needs ?? []).some((c) => c === "uart-tx" || c === "uart-rx") ||
      UART_LABELS.has(d.label.toUpperCase())
    )
      return "uart";
  }
  return undefined;
}

/** ASCII UPPER_SNAKE from any text: other characters become one underscore. */
function snake(text: string): string {
  return text
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
}

/**
 * `<PART>_<LABEL><suffix>` in at most NAME_CAP characters: the part is cut,
 * never the pin label or the suffix, and a cut leaves no trailing underscore.
 */
function fitName(part: string, label: string, suffix: string): string {
  const tail = `${label}${suffix}`;
  const room = NAME_CAP - tail.length - 1;
  const cut = part.slice(0, Math.max(0, room)).replace(/_+$/, "");
  if (cut) return `${cut}_${tail}`;
  // No room for the part (a label of 30 characters or more): cut the label.
  return `${label.slice(0, NAME_CAP - suffix.length).replace(/_+$/, "")}${suffix}`;
}

function uniqueName(part: string, label: string, taken: Set<string>): string {
  let name = fitName(part, label, "");
  for (let n = 2; taken.has(name); n++) name = fitName(part, label, `_${n}`);
  taken.add(name);
  return name;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function pinSetupModel(
  d: Design,
  boardPartId: string,
): SetupModel | null {
  const placed = d.parts.find((p) => p.id === boardPartId);
  if (!placed) return null;
  const language = boardLanguage(placed.type);
  const def = getPart(placed.type);
  if (!language || !def) return null;
  const boardPins = resolvePins(def, {
    ...defaultSettings(def),
    ...placed.settings,
  });

  const nets = buildNets(d);
  const power = analyzePower(d, nets);
  const netOf = new Map<string, Net>();
  for (const net of nets)
    for (const p of net.pins) netOf.set(pinKey(p.ref), net);

  const partOrder = new Map(d.parts.map((p, i) => [p.id, i]));
  const pinOrder = new Map<string, number>();
  for (const net of nets)
    for (const p of net.pins) {
      const pd = getPart(p.partType);
      const placedP = d.parts.find((x) => x.id === p.ref.part);
      if (!pd || !placedP) continue;
      const list = resolvePins(pd, {
        ...defaultSettings(pd),
        ...placedP.settings,
      });
      pinOrder.set(
        pinKey(p.ref),
        list.findIndex((x) => x.id === p.ref.pin),
      );
    }
  const byDesignOrder = (a: NetPin, b: NetPin) =>
    (partOrder.get(a.ref.part) ?? 0) - (partOrder.get(b.ref.part) ?? 0) ||
    (pinOrder.get(pinKey(a.ref)) ?? 0) - (pinOrder.get(pinKey(b.ref)) ?? 0);
  const isBoard = (p: NetPin) => getPart(p.partType)?.category === "Boards";

  // Names: the maker's own name when they renamed the part and it is plain
  // ASCII, otherwise the catalog id ("hc-sr04" gives HC_SR04). The app's own
  // name for a second copy ("<catalog name> 2") is not a rename: HC_SR04_2.
  const partSnake = (partId: string): string => {
    const part = d.parts.find((p) => p.id === partId);
    if (!part) return "";
    const catalogName = getPart(part.type)?.name ?? "";
    const copy = part.name.match(
      new RegExp(`^${escapeRe(catalogName)} (\\d+)$`),
    );
    if (copy) return `${snake(part.type)}_${copy[1]}`;
    if (
      part.name !== catalogName &&
      /^[\x00-\x7f]*$/.test(part.name) &&
      snake(part.name)
    )
      return snake(part.name);
    return snake(part.type);
  };

  // Contact pins and their far sides: every net a far contact sits on.
  type FarSide = "ground" | "supply" | "over" | "unknown";
  const sideOf = (net: Net): FarSide => {
    const ground = net.pins.some((p) => p.def.kind === "ground");
    const supply =
      power.netVolts.has(net.id) ||
      net.pins.some(
        (p) => p.def.kind === "power-out" || p.def.kind === "power-rail",
      );
    if (ground && !supply) return "ground";
    if (supply && !ground) return "supply";
    return "unknown";
  };
  /** What every switch on this net reaches on its other side, as one answer. */
  const farSide = (net: Net, contacts: NetPin[], io: NetPin): FarSide => {
    const sides = new Set<FarSide>();
    // A far net with a supply above what the pin can take (and no ground on
    // it) is "over", whatever else the switch reaches: that is rule 2's
    // problem, and a pull-down is never advised for it.
    const limit = switchLimit({ power }, io);
    let over = false;
    for (const partId of new Set(contacts.map((c) => c.ref.part))) {
      const placedP = d.parts.find((x) => x.id === partId);
      const pd = placedP && getPart(placedP.type);
      const onNet = new Set(
        contacts.filter((c) => c.ref.part === partId).map((c) => c.ref.pin),
      );
      const far = new Set<string>();
      if (pd)
        for (const id of onNet)
          for (const f of farContacts(pd, id)) if (!onNet.has(f)) far.add(f);
      // Far contacts that are wired: an unwired relay NC is an open contact.
      const farNets = new Set<Net>();
      for (const id of far) {
        const n = netOf.get(pinKey({ part: partId, pin: id }));
        if (n && n !== net) farNets.add(n);
      }
      if (!farNets.size) return "unknown";
      for (const n of farNets) {
        sides.add(sideOf(n));
        const top = power.netVolts.get(n.id)?.maxVolts;
        if (
          limit &&
          top !== undefined &&
          top > limit.volts &&
          !n.pins.some((p) => p.def.kind === "ground")
        )
          over = true;
      }
    }
    if (over) return "over";
    return sides.size === 1 ? [...sides][0] : "unknown";
  };

  const taken = new Set<string>();
  const pins: SetupPin[] = [];
  const unnumbered: string[] = [];

  for (const pin of boardPins) {
    if (pin.kind !== "io") continue;
    const net = netOf.get(pinKey({ part: boardPartId, pin: pin.id }));
    if (!net) continue;
    if (net.pins.some((p) => LEAVE_OUT.has(p.def.kind))) continue;

    const others = net.pins.filter(
      (p) =>
        !(p.ref.part === boardPartId && isBoard(p)) &&
        p.def.kind !== "reserved",
    );
    const partners = others.filter((p) => !isBoard(p)).sort(byDesignOrder);
    const otherBoardPin = others
      .filter((p) => isBoard(p) && p.def.kind === "io")
      .sort(byDesignOrder)[0];
    if (!partners.length && !otherBoardPin) continue;

    const number = pinNumber(placed.type, pin);
    if (number === null) {
      unnumbered.push(pin.id);
      continue;
    }

    const kinds = new Set(partners.map((p) => p.def.kind));
    const hasIn = kinds.has("input");
    const hasOut = kinds.has("output");
    const hasContact = kinds.has("contact");
    const canDrive = (pin.caps ?? []).includes("out");
    const bus = busOf(partners);

    let mode: SetupPin["mode"] = null;
    let note: SetupPin["note"] = null;
    let noteAbout: SetupPin["noteAbout"];
    if (pin.analogOnly) {
      note = "analog-only";
    } else if (kinds.has("motor-in") || kinds.has("motor-out")) {
      note = "motor";
    } else if (kinds.has("shifted")) {
      note = "shifter";
    } else if (otherBoardPin) {
      note = "other-board";
    } else if (hasIn && hasOut) {
      note = "both-directions";
    } else if (bus === undefined) {
      if (hasContact && !hasIn && !hasOut) {
        // A switch: the pin's resting level comes from what the far side
        // reaches. GND needs a pull-up, a supply a pull-down (external only:
        // no internal pull-down is offered, RP2350 erratum E9), anything else
        // can't be told.
        const io = net.pins.find(
          (p) => p.ref.part === boardPartId && p.ref.pin === pin.id,
        )!;
        const side = farSide(
          net,
          partners.filter((p) => p.def.kind === "contact"),
          io,
        );
        mode = "input";
        if (side === "ground") {
          if (pin.noInternalPull || language === "hobot")
            note = "no-internal-pullup";
          else mode = "pullup";
        } else
          note =
            side === "supply"
              ? "pull-down"
              : side === "over"
                ? "switch-over"
                : "switch-far-side";
      } else if (hasContact) {
        note = "mixed-switch";
      } else if (hasIn) {
        if (canDrive) mode = "output";
        else {
          note = "input-only";
          const about = partners.find((p) => p.def.kind === "input")!;
          noteAbout = { part: about.ref.part, pin: about.ref.pin };
        }
      } else if (hasOut) {
        mode = "input";
      }
    }
    if (bus !== undefined) mode = null;

    const first = partners[0] ?? otherBoardPin;
    let part = partSnake(first.ref.part);
    let label = snake(first.def.label) || "PIN";
    if (/^[0-9]/.test(part || label)) {
      if (part) part = `P_${part}`;
      else label = `P_${label}`;
    }
    const name = uniqueName(part, label, taken);

    const out: SetupPin = {
      boardPin: pin.id,
      number,
      name,
      partners: partners.map((p) => ({ part: p.ref.part, pin: p.ref.pin })),
      mode,
      note,
      bus: bus ?? null,
    };
    if (noteAbout) out.noteAbout = noteAbout;
    if (otherBoardPin)
      out.otherBoard = {
        part: otherBoardPin.ref.part,
        pin: otherBoardPin.ref.pin,
      };
    pins.push(out);
  }
  return { language, pins, unnumbered };
}
