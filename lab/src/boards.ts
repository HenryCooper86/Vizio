// What a lab session looks like for each board the lab runs: who logs in, the
// hostname, the header's pins in both numberings, its UART device and its I²C
// buses. Pin facts come from the catalog (`resolvePins`, `pinNumber`,
// `i2cBus`); only the login names and the device names are written here, each
// with where it was read.

import type { Design, PlacedPart } from "../../src/design/types";
import { boardLanguage, i2cBus, pinNumber } from "../../src/export/pinSetupModel";
import { slugOf } from "../../src/export/slug";
import { getPart } from "../../src/parts/catalog";
import { defaultSettings, resolvePins } from "../../src/parts/types";
import { labRuns } from "../../src/sim/lab/protocol";

type BoardFacts = {
  user: string;
  /** Hostname: a fixed name, or null for the design's slug. */
  host: string | null;
  /** The header UART's device name, for the pins carrying `uart-tx`/`uart-rx` caps. */
  uartDevice: string;
  /** Whether the board's Python numbers pins by BCM GPIO as well as by header pin. */
  bcm: boolean;
};

// Raspberry Pi OS: the first user is commonly `pi` and the shell prompt
// `pi@<hostname>:~ $`. The Pi 5's header UART is UART0 on GPIO14/15 (header
// pins 8 and 10), and its node is /dev/ttyAMA0: the device-node table in
// https://www.raspberrypi.com/documentation/computers/configuration.html#configure-uarts
// lists "/dev/ttyAMA0 | First PL011 (UART0)" and "/dev/ttyAMA10 | Debug UART
// on Raspberry Pi 5" (the separate debug header, not on the 40 pins).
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
const FACTS: Record<string, BoardFacts> = {
  "raspberry-pi-5": { user: "pi", host: null, uartDevice: "/dev/ttyAMA0", bcm: true },
  "rdk-x5": { user: "sunrise", host: "ubuntu", uartDevice: "/dev/ttyS1", bcm: false },
  "rdk-x3": { user: "sunrise", host: "ubuntu", uartDevice: "/dev/ttyS3", bcm: false },
  "rdk-x3-module": { user: "sunrise", host: "ubuntu", uartDevice: "/dev/ttyS3", bcm: false },
  "rdk-s100": { user: "sunrise", host: "ubuntu", uartDevice: "/dev/ttyS2", bcm: false },
};

/** One 40-pin header signal pin. */
export type HeaderPin = {
  /** The board part's pin id (`pin10`). */
  id: string;
  /** The physical header pin (BOARD numbering). */
  physical: number;
  /** The BCM GPIO number, or null on a board without that column. */
  bcm: number | null;
};

export type LabUart = { device: string; rx: string | null; tx: string | null };
export type LabI2c = { bus: number; controller: string; sda: string; scl: string };

export type LabBoard = {
  type: string;
  name: string;
  user: string;
  host: string;
  /** Whether `bcm` numbering exists on this board. */
  bcm: boolean;
  pins: HeaderPin[];
  uarts: LabUart[];
  i2c: LabI2c[];
};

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
  if (!facts || !def || !labRuns(board.type) || !boardLanguage(board.type)) return null;
  const resolved = resolvePins(def, { ...defaultSettings(def), ...board.settings });

  const pins: HeaderPin[] = [];
  let rx: string | null = null;
  let tx: string | null = null;
  const lines = new Map<string, { sda?: string; scl?: string; bus: number }>();
  for (const p of resolved) {
    const m = p.id.match(/^pin(\d+)$/);
    const number = pinNumber(board.type, p);
    if (!m || number === null) continue; // power, ground, reserved, or off the 40-pin header
    pins.push({ id: p.id, physical: Number(m[1]), bcm: facts.bcm ? Number(number) : null });
    const caps = p.caps ?? [];
    if (caps.includes("uart-rx")) rx = p.id;
    if (caps.includes("uart-tx")) tx = p.id;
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
  const i2c: LabI2c[] = [];
  for (const [controller, e] of lines)
    if (e.sda && e.scl && Number.isInteger(e.bus)) i2c.push({ bus: e.bus, controller, sda: e.sda, scl: e.scl });
  i2c.sort((a, b) => a.bus - b.bus);

  return {
    type: board.type,
    name: def.name,
    user: facts.user,
    host: facts.host ?? hostFor(design),
    bcm: facts.bcm,
    pins: pins.sort((a, b) => a.physical - b.physical),
    uarts: rx || tx ? [{ device: facts.uartDevice, rx, tx }] : [],
    i2c,
  };
}
