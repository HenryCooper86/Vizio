import type { Figure, PartDef, SettingDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's Lithium Ion Polymer Battery - 3.7v 1200mAh (product 258), the one
// cell this part is modelled on: a pre-attached 2-pin JST-PH lead, a built-in
// protection circuit, 34 x 62 x 5 mm.
const CELL = "https://www.adafruit.com/product/258";
// Adafruit's guide to lithium-polymer cell voltages.
const ADAFRUIT = "https://learn.adafruit.com/li-ion-and-lipoly-batteries/voltages";

// "Output of 4.2V when completely charged to 3.7V" and "protection circuit
// … over-discharge" (Adafruit's product page): 3.7 V nominal, 4.2 V full.
const VOLTS: Figure = { value: 3.7, source: CELL };
const MAX_VOLTS: Figure = { value: 4.2, source: CELL };

// "the included cables are rated for 2A" (Adafruit's product page). The page
// gives no discharge rating for the cell itself, so the lead's rating is the
// only sourced limit and the part's budget.
const BUDGET: Figure = { value: 2000, source: CELL };

// The setting starts at the product's 1200 mAh; a maker sets what their own
// cell prints (the same family has 400, 2000 and 2500 mAh cells).
const CAPACITY: SettingDef = {
  id: "capacityMah",
  label: "Capacity (mAh)",
  type: "number",
  default: 1200,
  min: 100,
  max: 20000,
  step: 50,
  unit: "mAh",
  help: "The mAh printed on your cell.",
};

// Estimate, as for the 2S and 3S packs (rulings R43): about 80% of the rating,
// so the cell is not run flat. The page says the protection circuit cuts out
// at 3.0 V; a robot should stop before that.
const USABLE: Figure = { value: 0.8, source: CELL, estimate: true };

export const lipo1s: PartDef = {
  id: "lipo-1s",
  name: "1S LiPo battery 3.7 V",
  category: "Power",
  description:
    "A single lithium-polymer cell with a JST-PH lead and a protection circuit, such as Adafruit's 1200 mAh cell: 3.7 V nominal, 4.2 V fully charged, cut out at 3.0 V. It is the usual battery for a small wearable or a Pico; charge it with a 1S charger at no more than its maker's rate (500 mA for Adafruit's 1200 mAh cell), never with a 2S or 3S balance charger. A TP4056 module charges at 1 A unless its RPROG resistor is changed to 2.4 kΩ, which sets 500 mA. The lead is rated for 2 A.",
  keywords: ["lipo", "li-po", "1s", "3.7v", "lithium", "li-ion", "battery", "jst-ph", "single cell", "wearable"],
  priceUsd: 9.95,
  priceCny: estimatedCny(9.95, "3.7V 锂电池 聚合物 1200mAh JST"),
  buy: searchBuy("3.7V 锂电池 聚合物 1200mAh JST"),
  sources: [CELL, ADAFRUIT],
  settings: [CAPACITY],
  pins: [
    {
      id: "plus",
      label: "+",
      kind: "power-out",
      group: "leads",
      side: "right",
      volts: VOLTS,
      maxVolts: MAX_VOLTS,
      maxCurrentMa: BUDGET,
      usableFraction: USABLE,
    },
    { id: "minus", label: "−", kind: "ground", group: "leads", side: "right" },
  ],
  alwaysPowered: true,
};
