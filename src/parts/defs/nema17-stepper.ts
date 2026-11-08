import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Pololu's 1.7 A NEMA 17 stepper (item 2267): "Current rating: 1.68 A per
// coil, Voltage rating: 2.8 V, Resistance: 1.65 Ω per coil". Generic
// 17HS4401-class motors differ by seller (1.5 to 2 A), so this is the
// documented example of the class.
const POLOLU = "https://www.pololu.com/product/2267";

// Estimate, for both draw figures. 1.68 A is the printed coil current, but a
// chopper driver takes less than that from its supply, and a stepper draws
// its coil current whenever it is energised, holding included. One figure
// stands for both: it errs high, as the other motors do (R44). The power
// budget counts a motor once, however many terminals it has.
const COIL: Figure = { value: 1680, source: POLOLU, estimate: true };

function terminal(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "motor-in",
    group: "motor",
    side: "left",
    drawMa: COIL,
    typicalMa: COIL,
    required: true,
  };
}

export const nema17Stepper: PartDef = {
  id: "nema17-stepper",
  name: "NEMA 17 stepper motor",
  category: "Motors",
  description:
    "A 4-wire bipolar NEMA 17 stepper (17HS4401 class), about 1.7 A per coil at 2.8 V, 1.65 Ω per coil. A+ and A− are one coil and B+ and B− the other. Wire colours vary by seller, so find the pairs with a meter: the two wires of one coil read a few ohms to each other, and wires of different coils read open. It needs a stepper driver and must not be wired to board pins. Check the label on yours.",
  keywords: [
    "stepper",
    "nema 17",
    "nema17",
    "17hs4401",
    "42 stepper",
    "bipolar",
    "3d printer",
  ],
  priceUsd: 12,
  priceCny: estimatedCny(12, "42步进电机 17HS4401 1.7A"),
  buy: searchBuy("42步进电机 17HS4401 1.7A"),
  sources: [POLOLU],
  // No wire colours are claimed: sellers differ. Coils are separate, so there
  // are no ties.
  pins: [
    terminal("a1", "A+"),
    terminal("a2", "A−"),
    terminal("b1", "B+"),
    terminal("b2", "B−"),
  ],
};
