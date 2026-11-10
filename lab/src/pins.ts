// Pin numbers as Python code writes them → the board's own pin ids. "board"
// is the physical header pin (RPi.GPIO's and Hobot.GPIO's BOARD mode), "bcm"
// the GPIO number (gpiozero's, and RPi.GPIO's BCM mode). Only the 40-pin
// header's signal pins have numbers: a supply, a ground or a reserved pin is
// not a channel, as on the real boards. A wrong mapping is the worst bug this
// can have, so both numberings come from the catalog (`pinNumber` and the pin
// ids), never from a table of our own.

import type { SetupPin } from "../../src/export/pinSetupModel";
import type { HeaderPin, LabBoard } from "./boards";

export type Numbering = "board" | "bcm";

export class PinError extends Error {
  readonly type = "ValueError";
}

/** The header pin a number names, or a ValueError naming what is wrong. */
export function headerPin(lab: LabBoard, pin: unknown, numbering: unknown): HeaderPin {
  if (numbering !== "board" && numbering !== "bcm") throw new PinError(`An invalid numbering was given: ${String(numbering)}`);
  if (typeof pin !== "number" || !Number.isInteger(pin)) throw new PinError("The channel sent is invalid: a channel is a whole number");
  if (numbering === "bcm") {
    // The RDK boards' Python here numbers pins by the physical header pin
    // only, as Vizio's scripted shell says (src/sim/py/hobot.ts).
    if (!lab.bcm)
      throw new PinError(`The ${lab.name} has no BCM numbering here: use GPIO.setmode(GPIO.BOARD) (the physical header pin)`);
    const p = lab.pins.find((x) => x.bcm === pin);
    if (!p) throw new PinError(`The channel sent is invalid on a ${lab.name}: there is no GPIO${pin} on its header`);
    return p;
  }
  const p = lab.pins.find((x) => x.physical === pin);
  if (!p) throw new PinError(`The channel sent is invalid on a ${lab.name}: header pin ${pin} is not a GPIO`);
  return p;
}

/** The setup pin for a header pin, or undefined when nothing is wired to it. */
export function setupPinFor(pins: SetupPin[], header: HeaderPin): SetupPin | undefined {
  return pins.find((p) => p.boardPin === header.id);
}

/** A header pin by the board's own pin id. */
export function headerById(lab: LabBoard, id: string): HeaderPin | undefined {
  return lab.pins.find((p) => p.id === id);
}
