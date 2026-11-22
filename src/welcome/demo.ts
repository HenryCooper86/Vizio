// The overview's live demonstration, as data: the obstacle-avoiding car and
// three wiring mistakes a visitor can make on it. Each mistake is an ordinary
// edit through the design commands, and what the page then says is whatever
// runChecks returns: nothing here writes a warning's words.

import { addWire, deleteWire } from "../design/commands";
import type { Design, PinRef } from "../design/types";
import { EXAMPLES } from "../examples";
import type { Lang } from "../i18n/lang";

/** The example the demonstration runs on. */
export const DEMO_EXAMPLE = "obstacle-car";

export const MISTAKES = ["motor", "volts", "ground"] as const;
export type MistakeId = (typeof MISTAKES)[number];

export function demoCar(lang: Lang): Design {
  return EXAMPLES.find((e) => e.id === DEMO_EXAMPLE)!.build(lang);
}

const sameEnd = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;

/** The car with one wire taken out and, for a wire moved to the wrong pin, another put in. */
export function applyMistake(car: Design, id: MistakeId): Design {
  const partOf = (type: string) => car.parts.find((p) => p.type === type)!.id;
  const uno = partOf("arduino-uno-r3");
  const driver = partOf("l298n");
  const pack = partOf("aa-pack-6");
  const motor = partOf("tt-gear-motor");
  const without = (a: PinRef, b: PinRef): Design => {
    const wire = car.wires.find((w) => (sameEnd(w.a, a) && sameEnd(w.b, b)) || (sameEnd(w.a, b) && sameEnd(w.b, a)));
    return wire ? deleteWire(car, wire.id) : car;
  };
  switch (id) {
    // The left motor's lead goes to a board pin instead of the driver's output.
    case "motor": {
      const lead = { part: motor, pin: "m1" };
      return addWire(without(lead, { part: driver, pin: "out1" }), lead, { part: uno, pin: "d9" }).design;
    }
    // The 9 V pack feeds the board's 5V pin instead of VIN.
    case "volts": {
      const plus = { part: pack, pin: "plus" };
      return addWire(without(plus, { part: uno, pin: "vin" }), plus, { part: uno, pin: "5v" }).design;
    }
    // The pack's minus reaches the driver but no longer the board.
    case "ground":
      return without({ part: pack, pin: "minus" }, { part: uno, pin: "gnd1" });
  }
}
