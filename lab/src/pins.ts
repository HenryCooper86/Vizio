// Pin numbers as code writes them → the board's own pin ids. "board" is the
// physical header pin (RPi.GPIO's and Hobot.GPIO's BOARD mode, and a Pico 2's
// edge pin), "bcm" the Pi's GPIO number (gpiozero's, and RPi.GPIO's BCM mode),
// "gp" the Pico 2's GP number (MicroPython's `Pin(15)`), "gpio" the ESP32's
// GPIO number (Arduino's `pinMode(21, …)` on an ESP32). Only signal pins have
// numbers: a supply, a ground or a reserved pin is not a channel, as on the
// real boards. A wrong mapping is the worst bug this can have, so every
// numbering comes from the catalog (`pinNumber` and the pin ids), never from a
// table of our own.

import type { SetupPin } from "../../src/export/pinSetupModel";
import type { HeaderPin, LabBoard } from "./boards";

export type Numbering = "board" | "bcm" | "gp" | "gpio";
const NUMBERINGS: readonly string[] = ["board", "bcm", "gp", "gpio"];

export class PinError extends Error {
  readonly type = "ValueError";
}

/** The pin a number names, or a ValueError naming what is wrong. */
export function headerPin(lab: LabBoard, pin: unknown, numbering: unknown): HeaderPin {
  if (typeof numbering !== "string" || !NUMBERINGS.includes(numbering))
    throw new PinError(`An invalid numbering was given: ${String(numbering)}`);
  if (typeof pin !== "number" || !Number.isInteger(pin)) throw new PinError("The channel sent is invalid: a channel is a whole number");
  if (!lab.numberings.includes(numbering as Numbering)) {
    // The RDK boards' Python here numbers pins by the physical header pin
    // only, as Vizio's scripted shell says (src/sim/py/hobot.ts).
    if (numbering === "bcm" && lab.family === "linux")
      throw new PinError(`The ${lab.name} has no BCM numbering here: use GPIO.setmode(GPIO.BOARD) (the physical header pin)`);
    throw new PinError(`The ${lab.name} has no ${numbering} numbering in Vizio Lab`);
  }
  switch (numbering as Numbering) {
    case "bcm": {
      const p = lab.pins.find((x) => x.bcm === pin);
      if (!p) throw new PinError(`The channel sent is invalid on a ${lab.name}: there is no GPIO${pin} on its header`);
      return p;
    }
    case "gp": {
      const p = lab.pins.find((x) => x.gp === pin);
      if (!p)
        throw new PinError(
          lab.type === "pi-pico-w"
            ? `GP${pin} is not a pin code can use on a ${lab.name} (GP0–GP22 and GP26–GP28; its LED is Pin("LED"), on the wireless chip)`
            : `GP${pin} is not a pin code can use on a ${lab.name} (GP0–GP22, GP26–GP28 and the LED, GP25)`,
        );
      return p;
    }
    case "gpio": {
      const p = lab.pins.find((x) => x.gpio === pin);
      if (!p) throw new PinError(`GPIO${pin} is not a pin code can use on an ${lab.name} (not on its headers, or kept for its flash)`);
      return p;
    }
    default: {
      const p = lab.pins.find((x) => x.physical === pin);
      if (!p) throw new PinError(`The channel sent is invalid on a ${lab.name}: header pin ${pin} is not a GPIO`);
      return p;
    }
  }
}

/** The setup pin for a header pin, or undefined when nothing is wired to it. */
export function setupPinFor(pins: SetupPin[], header: HeaderPin): SetupPin | undefined {
  return pins.find((p) => p.boardPin === header.id);
}

/** A header pin by the board's own pin id. */
export function headerById(lab: LabBoard, id: string): HeaderPin | undefined {
  return lab.pins.find((p) => p.id === id);
}
