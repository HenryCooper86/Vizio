import type { PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// A 6x6 mm tactile switch has four legs. The two legs on each side are one
// connection inside, and pressing joins the two sides. No datasheet figure is
// used: the part has no voltage, current or logic level of its own.
const leg = (n: number, side: "left" | "right"): PinDef => ({
  id: `p${n}`,
  label: String(n),
  kind: "contact",
  group: "legs",
  side,
});

export const pushButton6mm: PartDef = {
  id: "push-button-6mm",
  name: "Push button (6x6 mm)",
  category: "Helpers",
  description:
    "A 6x6 mm tactile push button with 4 legs. The two legs on each side (1 and 2, 3 and 4) are always joined inside; pressing joins the two sides. Wire one side to a board pin and the other to GND, and use INPUT_PULLUP in code (or add a 10 kΩ resistor). ESP32 GPIO34–39 have no internal pull-up: add a 10 kΩ resistor to 3.3 V, or use another pin.",
  keywords: ["button", "push button", "tactile", "switch", "tact", "6x6"],
  // Cents each by the hundred: a small estimate.
  priceUsd: 0.1,
  priceCny: estimatedCny(0.1, "6x6 轻触开关 四脚"),
  buy: searchBuy("6x6 轻触开关 四脚"),
  sources: [],
  ties: [
    ["p1", "p2"],
    ["p3", "p4"],
  ],
  // Pressing joins leg 1's side to leg 3's; the ties carry it to 2 and 4.
  switches: [{ a: "p1", b: "p3", when: "pressed" }],
  pins: [leg(1, "left"), leg(2, "left"), leg(3, "right"), leg(4, "right")],
};
