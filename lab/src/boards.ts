// What a lab session looks like for each board the lab runs: who logs in, the
// hostname, the header's pins in both numberings, its UART device and its I²C
// buses. Pin facts come from the catalog (`resolvePins`, `pinNumber`,
// `i2cBus`); only the login names and the device names are written here, each
// with where it was read.

import { buildNets } from "../../src/checks/nets";
import type { Design, PlacedPart } from "../../src/design/types";
import { boardLanguage, i2cBus, pinNumber } from "../../src/export/pinSetupModel";
import { slugOf } from "../../src/export/slug";
import { getPart } from "../../src/parts/catalog";
import { linuxSerialPortOf, serialPortPins } from "../../src/parts/serialPorts";
import { defaultSettings, resolvePins } from "../../src/parts/types";
import { labFamilyOf, type LabFamily } from "../../src/sim/lab/protocol";
import { PICO_W_LED } from "../../src/sim/py/common";
import type { Numbering } from "./pins";

type BoardFacts = {
  user: string;
  /** Hostname: a fixed name, or null for the design's slug. */
  host: string | null;
  /** The header UART's device name, for the pins carrying `uart-tx`/`uart-rx` caps; null on a microcontroller (its UART0 is the terminal). */
  uartDevice: string | null;
  /** Whether the board's Python numbers pins by BCM GPIO as well as by header pin. */
  bcm: boolean;
  /** The numbering the board's own code uses: the bridge's default where a request names none (the I²C pins). */
  native: Numbering;
  /** The shell's workspace under the home (a microcontroller's sketch or MicroPython files), or null. */
  workspace: string | null;
};

// Raspberry Pi OS: the first user is commonly `pi` and the shell prompt
// `pi@<hostname>:~ $`. The Pi 5's header UART is UART0 on GPIO14/15 (header
// pins 8 and 10), and its node is /dev/ttyAMA0: the device-node table in
// https://www.raspberrypi.com/documentation/computers/configuration.html#configure-uarts
// lists "/dev/ttyAMA0 | First PL011 (UART0)" and "/dev/ttyAMA10 | Debug UART
// on Raspberry Pi 5" (the separate debug header, not on the 40 pins).
//
// The Pi 4 (R177) logs in the same way. Its header UART on GPIO14/15 is the
// PL011, /dev/ttyAMA0, once `dtoverlay=disable-bt` hands it back from the
// Bluetooth chip, which is what the pin setup code tells the maker to do
// (serialPorts.ts, port 0); the lab is the board after that line. UART3–5
// appear as they do on the Pi 5, each while wired.
//
// RDK boards: D-Robotics' images log in as `sunrise` on host `ubuntu`. The
// header UART names come from each board's UART page, the def's UART_DOC:
// - X3 and X5, https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/03_Basic_Application/01_40pin_user_sample/uart.md:
//   "For example, for RDK X3 choose to test `/dev/ttyS3`, for RDK X5 choose to test `/dev/ttyS1`"
//   (UART3 and UART1 on pins 8 and 10). The X3 Module shares the X3 page's
//   "RDK X3" scope (rdk-x3-module.ts says why).
// - S100, https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current/03_Basic_Application/03_40pin_user_guide/01_s100/04_uart.md:
//   "For example: On RDK S100, test `/dev/ttyS2`" (UART2 on pins 8 and 10).
//   The same page's sample output shows port='/dev/ttyS3', so the name is
//   the one the text gives, not the sample's.
//
// The microcontroller boards have no login of their own: the lab's shell is a
// workspace on the maker's computer, so the user is `maker` and the host the
// board's short name (spec 2026-11-10-vizio-lab-2-design.md, "Boards in the
// lab"). Their UART0 is the terminal (`vizio run`), so they get no UART device.
const linux = (user: string, host: string | null, uartDevice: string, bcm: boolean): BoardFacts => ({
  user,
  host,
  uartDevice,
  bcm,
  native: bcm ? "bcm" : "board",
  workspace: null,
});
const mcu = (host: string, native: Numbering, workspace: string): BoardFacts => ({
  user: "maker",
  host,
  uartDevice: null,
  bcm: false,
  native,
  workspace,
});
const FACTS: Record<string, BoardFacts> = {
  "raspberry-pi-5": linux("pi", null, "/dev/ttyAMA0", true),
  "raspberry-pi-4": linux("pi", null, "/dev/ttyAMA0", true),
  "rdk-x5": linux("sunrise", "ubuntu", "/dev/ttyS1", false),
  "rdk-x3": linux("sunrise", "ubuntu", "/dev/ttyS3", false),
  "rdk-x3-module": linux("sunrise", "ubuntu", "/dev/ttyS3", false),
  "rdk-s100": linux("sunrise", "ubuntu", "/dev/ttyS2", false),
  "pi-pico-2": mcu("pico2", "gp", "pico"),
  "pi-pico-w": mcu("picow", "gp", "pico"),
  "arduino-uno-r3": mcu("uno", "board", "sketch"),
  "arduino-nano": mcu("nano", "board", "sketch"),
  "esp32-devkitc": mcu("esp32", "gpio", "sketch"),
  "arduino-mega-2560-r3": mcu("mega", "board", "sketch"),
  "esp32-s3-devkitc-1": mcu("esp32-s3", "gpio", "sketch"),
  "esp32-c3-devkitm-1": mcu("esp32-c3", "gpio", "sketch"),
};

/**
 * The Pico 2's on-board LED: GP25, which is not on the edge ("GP25 … Connected
 * to user LED", Pico 2 datasheet §2.1, https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf).
 * `Pin("LED")` names it. It has no board pin id, so it drives nothing in the
 * diagram; it reads back what it was set to.
 */
export const PICO_LED: HeaderPin = { id: "led", physical: null, bcm: null, gp: 25 };
/**
 * The Pico W's on-board LED: on its wireless chip ("WL_GPIO0 OP connected to
 * user LED", Pico W datasheet §2.1), not on GP25. Only `Pin("LED")` reaches
 * it; the number is the simulator's own key for it (`PICO_W_LED`), which no
 * `Pin(n)` a program writes can name (R177).
 */
export const PICO_W_LED_PIN: HeaderPin = { id: "led", physical: null, bcm: null, gp: PICO_W_LED };

/** One signal pin code can name: a 40-pin header pin, a Pico 2 edge pin, an ESP32 GPIO. */
export type HeaderPin = {
  /** The board part's pin id (`pin10`, `gpio21`); `led` for the Pico 2's on-board LED. */
  id: string;
  /** The physical header or edge pin (BOARD numbering), or null where the board has none (the ESP32 boards, the Pico's LED). */
  physical: number | null;
  /** The BCM GPIO number, or null on a board without that column. */
  bcm: number | null;
  /** The Pico 2's GP number. */
  gp?: number;
  /** The ESP32's GPIO number. */
  gpio?: number;
  /** The pin reaches an ADC (the catalog's `analog` cap). */
  analog?: true;
};

export type LabUart = { device: string; rx: string | null; tx: string | null };
export type LabI2c = { bus: number; controller: string; sda: string; scl: string };

export type LabBoard = {
  type: string;
  name: string;
  family: LabFamily;
  user: string;
  host: string;
  /** Whether `bcm` numbering exists on this board. */
  bcm: boolean;
  /** The numberings the bridge takes for this board. */
  numberings: Numbering[];
  /** The board's own numbering (where a request names none). */
  native: Numbering;
  /** The workspace folder under the home, or null (the Linux boards). */
  workspace: string | null;
  /**
   * The I²C controllers code may put on its own choice of pins (the Pico 2's
   * and the ESP32s' two), so a request naming `sda`/`scl` is served from the
   * devices on those pins; 0 on the Linux boards, whose buses are fixed.
   */
  i2cControllers: number;
  /** The parts whose output feeds one of the board's own power pins (a battery on VIN, a supply on 5V): `power.list` marks them `board`. */
  powerFeeds: string[];
  /** Those parts and every supply behind them (a battery behind a regulator): what powers the board. */
  powerChain: string[];
  pins: HeaderPin[];
  uarts: LabUart[];
  i2c: LabI2c[];
};

/**
 * The parts whose power output shares a net with one of the board's own
 * supply pins (`powerFeeds`), and those with every supply upstream of them,
 * through their power inputs (`powerChain`).
 */
function powerOf(design: Design, boardId: string): { powerFeeds: string[]; powerChain: string[] } {
  const nets = buildNets(design);
  const out = (k: string) => k === "power-out" || k === "power-rail";
  const sourcesOn = (net: (typeof nets)[number], not: string) =>
    net.pins.filter((np) => np.ref.part !== not && np.ref.part !== boardId && out(np.def.kind)).map((np) => np.ref.part);
  const feeds = new Set<string>();
  for (const net of nets)
    if (net.pins.some((np) => np.ref.part === boardId && (np.def.kind === "power-in" || out(np.def.kind))))
      for (const p of sourcesOn(net, boardId)) feeds.add(p);
  const chain = new Set(feeds);
  const todo = [...feeds];
  while (todo.length) {
    const part = todo.pop()!;
    for (const net of nets) {
      if (!net.pins.some((np) => np.ref.part === part && np.def.kind === "power-in")) continue;
      for (const p of sourcesOn(net, part))
        if (!chain.has(p)) {
          chain.add(p);
          todo.push(p);
        }
    }
  }
  return { powerFeeds: [...feeds], powerChain: [...chain] };
}

/**
 * A board's other serial ports (the Pi 5's UART2–4, serialPorts.ts), each
 * only while the design has a wire on one of its pins: on the real board a
 * port's device appears once its overlay is turned on, which a maker does
 * for the ports they wired.
 */
function moreUarts(design: Design, board: PlacedPart, first: string | null): LabUart[] {
  const wired = (pin: string) => design.wires.some((w) => [w.a, w.b].some((e) => e.part === board.id && e.pin === pin));
  const byDevice = new Map<string, LabUart>();
  for (const id of serialPortPins(board.type)) {
    const at = linuxSerialPortOf(board.type, id);
    if (!at || at.device === first) continue; // a microcontroller's ports have no device node
    const u = byDevice.get(at.device) ?? { device: at.device, rx: null, tx: null };
    u[at.line] = id;
    byDevice.set(at.device, u);
  }
  return [...byDevice.values()].filter((u) => [u.rx, u.tx].some((p) => p && wired(p))).sort((a, b) => a.device.localeCompare(b.device));
}

/** A hostname from the design's name: its slug, cut to 63 characters (a DNS label). */
export function hostFor(design: Design): string {
  const slug = slugOf(design.name).slice(0, 63).replace(/-+$/, "");
  return slug || "raspberrypi";
}

/**
 * The lab's facts for a board in a design, or null when the lab doesn't run
 * this board type. Pins follow the board's current settings, so the S100's
 * 40PIN lever decides whether pins 3/5 are an I²C bus and pins 8/10 a UART.
 */
export function labBoard(design: Design, board: PlacedPart): LabBoard | null {
  const facts = Object.hasOwn(FACTS, board.type) ? FACTS[board.type] : null;
  const def = getPart(board.type);
  const family = labFamilyOf(board.type);
  if (!facts || !def || !family || !boardLanguage(board.type)) return null;
  const resolved = resolvePins(def, { ...defaultSettings(def), ...board.settings });

  const pins: HeaderPin[] = [];
  let rx: string | null = null;
  let tx: string | null = null;
  const lines = new Map<string, { sda?: string; scl?: string; bus: number }>();
  for (const p of resolved) {
    const number = pinNumber(board.type, p);
    if (number === null) continue; // power, ground, reserved, or off the header
    const caps = p.caps ?? [];
    const analog = caps.includes("analog") ? ({ analog: true } as const) : {};
    if (family === "avr") continue; // the AVR worker drives the Uno's and Nano's pins itself, not the bridge
    if (family === "esp32") {
      const m = p.id.match(/^gpio(\d+)$/);
      if (!m) continue;
      pins.push({ id: p.id, physical: null, bcm: null, gpio: Number(number), ...analog });
      continue;
    }
    const m = p.id.match(/^pin(\d+)$/);
    if (!m) continue;
    if (family === "pico") {
      pins.push({ id: p.id, physical: Number(m[1]), bcm: null, gp: Number(number), ...analog });
    } else {
      pins.push({ id: p.id, physical: Number(m[1]), bcm: facts.bcm ? Number(number) : null });
      if (caps.includes("uart-rx")) rx = p.id;
      if (caps.includes("uart-tx")) tx = p.id;
    }
    const line = i2cBus(board.type, number);
    if (line && caps.includes(`i2c-${line.line}`)) {
      // Where no source gives the bus number (the RDK boards: "It names no
      // /dev node", pinSetupModel.ts), the lab numbers a controller's bus by
      // the controller: I2C5 is /dev/i2c-5. A real board may differ, which is
      // why the setup file says to run `ls /dev/i2c*`; the lab answers that
      // the same way.
      const bus = line.bus ?? Number(line.controller.match(/(\d+)$/)?.[1] ?? NaN);
      const entry = lines.get(line.controller) ?? { bus };
      entry[line.line] = p.id;
      lines.set(line.controller, entry);
    }
  }
  if (board.type === "pi-pico-2") pins.push(PICO_LED);
  if (board.type === "pi-pico-w") pins.push(PICO_W_LED_PIN);
  const i2c: LabI2c[] = [];
  for (const [controller, e] of lines)
    if (e.sda && e.scl && Number.isInteger(e.bus)) i2c.push({ bus: e.bus, controller, sda: e.sda, scl: e.scl });
  i2c.sort((a, b) => a.bus - b.bus);
  const numberings: Numbering[] =
    family === "linux" ? (facts.bcm ? ["board", "bcm"] : ["board"]) : family === "pico" ? ["gp", "board"] : family === "esp32" ? ["gpio"] : [];

  return {
    type: board.type,
    name: def.name,
    family,
    user: facts.user,
    host: facts.host ?? hostFor(design),
    bcm: facts.bcm,
    numberings,
    native: facts.native,
    workspace: facts.workspace,
    // Two controllers each, I2C0 and I2C1: on the Pico 2 and Pico W each on
    // its own set of GPs (machine.py checks which), on the ESP32 boards on any
    // GPIO through the GPIO matrix (Wire and Wire1). The ESP32-C3 has one
    // ("1 × I2C", its datasheet's feature list): Wire only.
    i2cControllers: board.type === "esp32-c3-devkitm-1" ? 1 : family === "pico" || family === "esp32" ? 2 : 0,
    ...powerOf(design, board.id),
    pins: pins.sort((a, b) => (a.physical ?? a.gpio ?? 99) - (b.physical ?? b.gpio ?? 99)),
    uarts: [...(facts.uartDevice && (rx || tx) ? [{ device: facts.uartDevice, rx, tx }] : []), ...moreUarts(design, board, facts.uartDevice)],
    i2c,
  };
}
