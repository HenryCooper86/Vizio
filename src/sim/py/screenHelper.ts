// The colour screen's helpers in the scripted Python shells (R198): the
// natives from displayHelpers.ts do the work, and the printed source is
// screenCode.ts's Python over each shell's own way of reaching SPI and pins:
// MicroPython's machine.SPI and Pin, the Linux boards' spidev with gpiozero's
// OutputDevice or Hobot.GPIO. Only the first fully wired screen gets them.

import type { SimBoard } from "../types";
import { SCREEN_NOTES } from "../../i18n/screens";
import { SCREEN_SPECS } from "../devices/screenMath";
import { linuxChipSelect, screenPython, screenSpiHz } from "../devices/screenCode";
import type { PyValue } from "./eval";
import { setupPinOf } from "./common";
import { screenNatives, wiredScreen } from "./displayHelpers";

export type ScreenFlavour =
  | { kind: "machine" }
  /** gpiozero: `own` is the setup code's output object on a board pin, if it made one. */
  | { kind: "gpiozero"; own(boardPin: string): string | null }
  /** Hobot.GPIO: `ready` says whether the setup code already made a board pin an output. */
  | { kind: "hobot"; ready(boardPin: string): boolean };

/** Adds `screen_start`, `screen_fill`, `screen_rect` and `screen_text` when a screen is wired: natives, import lines and source lines. */
export function addScreenHelper(board: SimBoard, natives: Record<string, PyValue>, src: string[], imports: Set<string>, flavour: ScreenFlavour): void {
  const found = wiredScreen(board);
  if (!found) return;
  const { sd, type } = found;
  const pin = (id: string) => setupPinOf(sd, id);
  const sck = pin("sck")!;
  const mosi = pin("mosi")!;
  const ctl = (["cs", "dc", "rst"] as const).flatMap((id) => {
    const p = pin(id);
    return p ? [{ id, p }] : [];
  });
  const rst = ctl.some((c) => c.id === "rst");
  const spec = SCREEN_SPECS[type];
  const chip = spec.chip;
  // A wired backlight pin is driven high before anything else, so the screen lights once it is started.
  const bl = spec.backlight ? pin(spec.backlight.pin) : null;
  Object.assign(natives, screenNatives(board, sd, type));
  imports.add("import binascii").add("import time");
  const head: string[] = [];
  let set: (p: "cs" | "dc" | "rst", level: string) => string | null;
  let write: (d: string) => string;
  // CS rests high and RST high; the Sharp screen's CS is active HIGH, so it rests low.
  const sharp = spec.protocol === "sharp";
  const rest = (id: string) => (id === "rst" || (id === "cs" && !sharp) ? 1 : 0);
  const hz = screenSpiHz(type);
  if (flavour.kind === "machine") {
    imports.add("from machine import Pin, SPI");
    head.push(
      `# ${chip} colour screen on SPI0, SCK and MOSI on its default pins; colours are RGB565`,
      `screen_spi = SPI(0, baudrate=${hz}, sck=Pin(${sck.name}), mosi=Pin(${mosi.name}))`,
      ...ctl.map((c) => `screen_${c.id} = Pin(${c.p.name}, Pin.OUT, value=${rest(c.id)})`),
      ...(bl ? [`screen_light = Pin(${bl.name}, Pin.OUT, value=1)`] : []),
    );
    set = (p, l) => `screen_${p}.value(${l})`;
    write = (d) => `screen_spi.write(${d})`;
  } else if (flavour.kind === "gpiozero") {
    imports.add("import spidev");
    // A CS on CE0 or CE1 is the SPI driver's: the port is opened on it and the code leaves it alone.
    const cs = ctl.find((c) => c.id === "cs")!;
    // The Sharp screen's CS is active HIGH, which the SPI driver's chip selects are not: it is a plain pin.
    const ce = sharp ? null : linuxChipSelect(board.board.type, cs.p.number);
    const mine = ce === null ? ctl : ctl.filter((c) => c.id !== "cs");
    const objs = new Map(mine.map((c) => [c.id, flavour.own(c.p.boardPin)]));
    if ([...objs.values()].some((o) => !o) || (bl && !flavour.own(bl.boardPin))) imports.add("from gpiozero import OutputDevice");
    head.push(
      `# ${chip} colour screen on SPI0 (/dev/spidev0.${ce ?? 0}: turn SPI on in raspi-config); colours are RGB565`,
      "screen_spi = spidev.SpiDev()",
      `screen_spi.open(0, ${ce ?? 0})`,
      `screen_spi.max_speed_hz = ${hz}`,
      ...mine.filter((c) => !objs.get(c.id)).map((c) => `screen_${c.id} = OutputDevice(${c.p.name}, initial_value=${rest(c.id) ? "True" : "False"})`),
      ...(bl ? [flavour.own(bl.boardPin) ? `${flavour.own(bl.boardPin)}.on()` : `screen_light = OutputDevice(${bl.name}, initial_value=True)`] : []),
    );
    const objOf = (p: string) => objs.get(p as "cs") ?? `screen_${p}`;
    set = (p, l) => (p === "cs" && ce !== null ? null : `${objOf(p)}.value = ${l}`);
    write = (d) => `screen_spi.writebytes2(${d})`;
  } else {
    imports.add("import spidev");
    const ready = flavour.ready;
    head.push(
      `# ${chip} colour screen on the SPI pins; colours are RGB565`,
      "SCREEN_SPI_BUS = 0  # the N of /dev/spidevN.0 for header pins 19, 21, 23 and 24: run ls /dev/spidev* to see it",
      "screen_spi = spidev.SpiDev()",
      "screen_spi.open(SCREEN_SPI_BUS, 0)",
      `screen_spi.max_speed_hz = ${hz}`,
      ...ctl.filter((c) => !ready(c.p.boardPin)).map((c) => `GPIO.setup(${c.p.name}, GPIO.OUT, initial=${rest(c.id) ? "GPIO.HIGH" : "GPIO.LOW"})`),
      ...(bl ? [ready(bl.boardPin) ? `GPIO.output(${bl.name}, GPIO.HIGH)` : `GPIO.setup(${bl.name}, GPIO.OUT, initial=GPIO.HIGH)`] : []),
    );
    const nameOf = (p: string) => ctl.find((c) => c.id === p)!.p.name;
    set = (p, l) => `GPIO.output(${nameOf(p)}, ${l})`;
    write = (d) => `screen_spi.writebytes2(${d})`;
  }
  src.push(...head, ...screenPython(type, "screen", { write, set, rst }, SCREEN_NOTES.en), "");
}
