import type { Figure, PartDef, SettingDef } from "../types";
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

// Adafruit's guide to lithium-polymer cell voltages.
const ADAFRUIT =
  "https://learn.adafruit.com/li-ion-and-lipoly-batteries/voltages";
// A typical small hobby pack: HobbyKing's Rhino 1000mAh 2S 20C.
const PACK =
  "https://hobbyking.com/en_us/rhino-1000mah-2s-20c-lipo-battery-pack-w-xt60.html";

// "the maximum voltage of the cell is 4.2v and … the "nominal" (average)
// voltage is 3.7V" (Adafruit). Two cells in series:
//   2 × 3.7 = 7.4 V nominal;  2 × 4.2 = 8.4 V fully charged.
const VOLTS: Figure = { value: 7.4, source: ADAFRUIT };
const MAX_VOLTS: Figure = { value: 8.4, source: ADAFRUIT };

// Estimate. A 1000 mAh "20C Constant" pack (HobbyKing) is rated for
// 20 × 1 A = 20 A, far more than a small robot draws. Small packs often come
// with thin leads and small plugs, so we use a cautious 5,000 mA.
const BUDGET: Figure = { value: 5000, source: PACK, estimate: true };

// The pack is modelled on HobbyKing's "Rhino 1000mah 2S 20C"; 1000 mAh is
// its printed rating, not an estimate (rulings R42).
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

export const lipo2s: PartDef = {
  id: "lipo-2s",
  name: "2S LiPo battery",
  category: "Power",
  description:
    "A small two-cell (2S) lithium-polymer pack, such as a 1000 mAh 20C hobby pack: 7.4 V nominal, 8.4 V fully charged. Needs a LiPo balance charger.",
  keywords: ["lipo", "li-po", "2s", "7.4v", "lithium", "battery", "rc battery"],
  priceUsd: 12,
  priceCny: estimatedCny(12, "2S 7.4V 锂电池 航模 1000mAh"),
  buy: { url: searchUrl("2S 7.4V 锂电池 航模 1000mAh"), shop: SEARCH_SHOP },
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
