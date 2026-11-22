import type { Figure, PartDef, SettingDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Energizer 522 (9 V alkaline, ANSI 1604A / IEC 6LR61) product datasheet,
// form 522GL1019.
const ENERGIZER_522 = "https://data.energizer.com/pdfs/522.pdf";

// "Nominal Voltage: 9.0 volts" (Energizer 522). "Designation: ANSI 1604A,
// IEC-6LF22 or 6LR61"; "Terminal: Miniature Snap".
const VOLTS: Figure = { value: 9, source: ENERGIZER_522 };

// Estimate. The 522 sheet prints no maximum or continuous current. Its
// capacity chart ("Continuous discharge to 4.8 volts at 21°C") stops at
// 50 mA, and its heaviest test, "TOY 270 ohm 1 hr/day", draws about
// 9 V / 270 Ω = 33 mA. A 9 V battery has no data above 50 mA, and its
// capacity already falls from about 600 mAh at 10 mA to about 445 mAh at
// 50 mA, so we take 50 mA as the most to plan on.
const BUDGET: Figure = { value: 50, source: ENERGIZER_522, estimate: true };

// The mAh of the battery. Read from the bar chart "Milliamp-Hours Capacity,
// Continuous discharge to 4.8 volts at 21°C" in the 522 sheet (the bars have
// no numbers on them; read against the 0 to 800 axis): about 600 mAh at
// 10 mA, 565 mAh at 25 mA and 445 mAh at 50 mA. The default is the 50 mA bar,
// the lowest and the nearest to a board's draw, so it is a chart reading,
// approximate (rulings R41 does the same for the AA cells).
const CAPACITY: SettingDef = {
  id: "capacityMah",
  label: "Capacity (mAh)",
  type: "number",
  default: 450,
  min: 50,
  max: 1000,
  step: 50,
  unit: "mAh",
  help: "A 9 V alkaline gives about 600 mAh at 10 mA but only about 450 mAh at 50 mA, so keep 450 unless your battery's sheet says otherwise.",
};

// Estimate. The 522 capacity is measured down to 4.8 V, but a board's
// regulator needs more: an Arduino Uno's VIN wants 7 V or more. On the sheet's
// own curves the voltage falls below 7.0 V after about 38 of 50 hours (RADIO,
// 620 ohm) and about 13 of 23 hours (TOY, 270 ohm), so only about 60% to 75%
// of the service is above 7 V. We take the lower, 60%.
const USABLE: Figure = { value: 0.6, source: ENERGIZER_522, estimate: true };

export const battery9v: PartDef = {
  id: "battery-9v",
  name: "9 V battery",
  category: "Power",
  description:
    "A 9 V alkaline battery (6LR61, also called PP3) with a snap connector, 9 V nominal. It gives only about 450 mAh at 50 mA and the sheet shows nothing above that, so it suits a board and small sensors, not motors or servos.",
  keywords: ["9v", "9 v", "battery", "6lr61", "pp3", "1604a", "alkaline", "snap"],
  priceUsd: 3,
  priceCny: estimatedCny(3, "9V 碱性电池 6LR61 方块电池"),
  buy: searchBuy("9V 碱性电池 6LR61 方块电池"),
  sources: [ENERGIZER_522],
  settings: [CAPACITY],
  pins: [
    {
      id: "plus",
      label: "+",
      kind: "power-out",
      group: "snap",
      side: "right",
      volts: VOLTS,
      maxCurrentMa: BUDGET,
      usableFraction: USABLE,
    },
    { id: "minus", label: "−", kind: "ground", group: "snap", side: "right" },
  ],
  alwaysPowered: true,
};
