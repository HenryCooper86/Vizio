import type { Figure, PartDef, SettingDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's guide to lithium-polymer cell voltages.
const ADAFRUIT =
  "https://learn.adafruit.com/li-ion-and-lipoly-batteries/voltages";
// The small hobby pack the 2S part is modelled on, HobbyKing's Rhino 1000mAh
// 2S 20C: this part is the same kind of pack with one more cell. No 3S pack's
// own page could be read for it, so nothing sourced rests on this page: only
// the cautious current estimate and the capacity setting's starting value.
const PACK =
  "https://hobbyking.com/en_us/rhino-1000mah-2s-20c-lipo-battery-pack-w-xt60.html";

// "the maximum voltage of the cell is 4.2v and … the "nominal" (average)
// voltage is 3.7V" (Adafruit). Three cells in series:
//   3 × 3.7 = 11.1 V nominal;  3 × 4.2 = 12.6 V fully charged.
const VOLTS: Figure = { value: 11.1, source: ADAFRUIT };
const MAX_VOLTS: Figure = { value: 12.6, source: ADAFRUIT };

// Estimate, as for the 2S pack: a 1000 mAh "20C Constant" pack (HobbyKing) is
// rated for 20 × 1 A = 20 A, far more than a small robot draws. Small packs
// often come with thin leads and small plugs, so we use a cautious 5,000 mA.
const BUDGET: Figure = { value: 5000, source: PACK, estimate: true };

// The setting starts at the 2S pack's 1000 mAh (rulings R42), a common size
// for a small 3S pack too; the maker sets what their own pack prints.
const CAPACITY: SettingDef = {
  id: "capacityMah",
  label: "Capacity (mAh)",
  type: "number",
  default: 1000,
  min: 100,
  max: 20000,
  step: 50,
  unit: "mAh",
  help: "The mAh printed on your pack.",
};

// Estimate. About 80% of the rating, so the pack is not run flat: Adafruit's
// guide says 3.7 V is nominal, and a LiPo pulled much below 3.0 V per cell is
// damaged, so a robot should stop before the end (rulings R43).
const USABLE: Figure = { value: 0.8, source: ADAFRUIT, estimate: true };

export const lipo3s: PartDef = {
  id: "lipo-3s",
  name: "3S LiPo battery",
  category: "Power",
  description:
    "A small three-cell (3S) lithium-polymer pack, such as a 1000 mAh 20C hobby pack: 11.1 V nominal, 12.6 V fully charged. Needs a LiPo balance charger.",
  keywords: ["lipo", "li-po", "3s", "11.1v", "lithium", "battery", "rc battery"],
  priceUsd: 16,
  priceCny: estimatedCny(16, "3S 11.1V 锂电池 航模 1000mAh"),
  buy: searchBuy("3S 11.1V 锂电池 航模 1000mAh"),
  sources: [ADAFRUIT, PACK],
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
