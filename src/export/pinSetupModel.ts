// The facts behind a "Pin setup code" export: for one board, which of its
// pins are wired, the number the board's own language calls each one, what it
// connects to, a name for it and what mode it can safely be put in. Pure: no
// text for the maker lives here. A wrong pin number is the worst bug this
// feature can have, so a pin whose number can't be read from the catalog gets
// none, and a mode is only given when the wiring and the pin allow exactly it.

import { isI2cPin } from "../checks/flow";
import { buildNets, pinKey } from "../checks/nets";
import type { Net, NetPin } from "../checks/nets";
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
    | "motor";
  bus: null | "i2c-sda" | "i2c-scl" | "uart";
  otherBoard?: { part: string; pin: string };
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

function uniqueName(base: string, taken: Set<string>): string {
  let name = base.slice(0, NAME_CAP);
  for (let n = 2; taken.has(name); n++) {
    const suffix = `_${n}`;
    name = base.slice(0, NAME_CAP - suffix.length) + suffix;
  }
  taken.add(name);
  return name;
}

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
  // ASCII, otherwise the catalog id ("hc-sr04" gives HC_SR04).
  const displayName = (partId: string): string => {
    const part = d.parts.find((p) => p.id === partId);
    if (!part) return "";
    const catalogName = getPart(part.type)?.name;
    // eslint-disable-next-line no-control-regex
    if (
      part.name !== catalogName &&
      /^[\x00-\x7f]*$/.test(part.name) &&
      snake(part.name)
    )
      return part.name;
    return part.type;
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
        if (!canDrive || language === "hobot") {
          mode = "input";
          note = "no-internal-pullup";
        } else mode = "pullup";
      } else if (!hasContact && hasIn) {
        mode = canDrive ? "output" : null;
      } else if (!hasContact && hasOut) {
        mode = "input";
      }
    }
    if (bus !== undefined) mode = null;

    const first = partners[0];
    const nameBase = first
      ? `${snake(displayName(first.ref.part))}_${snake(first.def.label)}`
      : `${snake(displayName(otherBoardPin.ref.part))}_${snake(otherBoardPin.def.label)}`;
    const cleaned = nameBase.replace(/^_+|_+$/g, "") || "PIN";
    const name = uniqueName(
      /^[0-9]/.test(cleaned) ? `P_${cleaned}` : cleaned,
      taken,
    );

    const out: SetupPin = {
      boardPin: pin.id,
      number,
      name,
      partners: partners.map((p) => ({ part: p.ref.part, pin: p.ref.pin })),
      mode,
      note,
      bus: bus ?? null,
    };
    if (otherBoardPin)
      out.otherBoard = {
        part: otherBoardPin.ref.part,
        pin: otherBoardPin.ref.pin,
      };
    pins.push(out);
  }
  return { language, pins, unnumbered };
}
