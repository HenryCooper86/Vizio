import type { Figure, PartDef, PinDef, SettingValues } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's guide to the HUSB238 USB Type C Power Delivery Dummy Breakout
// (product 5807): the jumpers, the pins and the 0x08 address.
const GUIDE = "https://learn.adafruit.com/adafruit-husb238-usb-type-c-power-delivery-breakout";
const SHOP = "https://www.adafruit.com/product/5807";
// Hynetek's HUSB238 datasheet (the copy Adafruit hosts): VSET and ISET
// resistor tables, "VIN … 3 … 25 V", I²C address 0x08 and its supply range.
const DS = "https://cdn-learn.adafruit.com/assets/assets/000/125/150/original/husb238_datasheet_full.pdf?1697209172";
// Adafruit's Arduino library: the registers (PD_STATUS0 0x00 … GO_COMMAND 0x09).
const LIB = "https://github.com/adafruit/Adafruit_HUSB238";
// Adafruit's board files (the schematic and the fab print are in the guide's downloads).
const BOARD = "https://github.com/adafruit/Adafruit-USB-Type-C-Power-Delivery-Dummy-Breakout-PCB";

// "Cut the 5V jumper and solder closed the 9V, 12V, 15V, 18V or 20V jumper …
// To select 20V, or the highest available voltage from your adapter, leave all
// of the voltage jumpers open" and "By default, the 5V and 1A jumpers are
// closed" (Adafruit); the datasheet's VSET table has the same six voltages.
const VOLTS = ["5", "9", "12", "15", "18", "20"];
// "You can also select the desired current from 2A to 3A … To select 3A, leave
// both the 1A and 2A jumpers open" (Adafruit).
const AMPS = ["1", "2", "3"];
// What the chip asks for (datasheet Table 6, the ISET pin): ISET to GND asks
// 1.25 A, 13.7 kΩ asks 2.25 A, open asks 3.25 A. It takes a charger's offer
// only if that offer's current is at least the asked current, else it falls
// back to the highest voltage whose offer passes.
const ASKS: Record<string, string> = { "1": "1.25", "2": "2.25", "3": "3.25" };

function pins(s: SettingValues): PinDef[] {
  const volts = Number(s.volts);
  const amps = Number(s.amps);
  return [
    // "V+ - This is the voltage output (Vout) pin. This pin will output the
    // voltage selected from the HUSB238. It is also available from the + pin
    // from the terminal block."
    {
      id: "vplus",
      label: "V+",
      kind: "power-out",
      group: "output",
      side: "right",
      volts: { value: volts, source: GUIDE },
      // The V+ budgets 1000/2000/3000 mA are conservative: the chip asks a little
      // more (1.25, 2.25 or 3.25 A, Table 6), so the charger gives at least these.
      maxCurrentMa: { value: amps * 1000, source: GUIDE } satisfies Figure,
      required: true,
    },
    // "GND - Common ground for power and logic. It is also available from the - pin from the terminal block."
    { id: "gnd", label: "GND", kind: "ground", group: "output", side: "right", required: true },
    // "SCL - I2C clock pin", "SDA - I2C data pin": "we don't have an onboard
    // voltage regulator or pull-up resistors on the I2C lines", so the board
    // it is wired to supplies the pull-ups. The chip's I²C supply range is
    // 2.5 V to 5.5 V and its SDA and SCL absolute maximum is 6 V (datasheet).
    ...(["scl", "sda"] as const).map(
      (id): PinDef => ({
        id,
        label: id.toUpperCase(),
        kind: "input",
        group: "i2c",
        side: "left",
        tolerant5V: true,
        needs: [id === "scl" ? "i2c-scl" : "i2c-sda"],
      }),
    ),
  ];
}

export const husb238Pd: PartDef = {
  id: "husb238-pd",
  name: "HUSB238 USB-C PD dummy breakout",
  category: "Power",
  description:
    "Adafruit's USB Type C Power Delivery Dummy Breakout (product 5807), on Hynetek's HUSB238: plug a USB-C power-delivery charger or power bank into its socket and it asks the charger for 5, 9, 12, 15, 18 or 20 V, then gives that voltage on V+ and GND (and the terminal block). It is the supply here: the charger it plugs into is not a part, and the part always has it. No microcontroller is needed: the jumpers set the request, 5 V and 1 A as shipped (cut the 5 V jumper and close the 9, 12, 15 or 18 V one; leave every voltage jumper open for 20 V, or the highest the charger offers; close 2 A, or open both current jumpers for 3 A). Over I²C (0x08, SDA and SCL, which need pull-ups to your logic level, as the board has none) a program can read what the charger offers and pick a voltage instead; the jumpers set what it asks for at power-up. V+ is the output at whatever voltage is chosen, up to 20 V, so check it before wiring anything that takes less. The chip asks for a little more than each jumper's name (1.25, 2.25 or 3.25 A); if the charger cannot give the asked current at the chosen voltage, the chip falls back to a lower voltage the charger offers with enough current. The D+ and D− data pads are left out.",
  keywords: ["husb238", "usb-c", "usb c", "usb type c", "power delivery", "pd", "pd trigger", "pd decoy", "dummy", "adafruit 5807", "charger", "wearable", "helmet"],
  priceUsd: 5.95,
  priceCny: estimatedCny(5.95, "HUSB238 USB-C PD 诱骗 快充 触发 模块"),
  buy: searchBuy("HUSB238 USB-C PD 诱骗 快充 触发 模块"),
  sources: [GUIDE, SHOP, DS, LIB, BOARD],
  // Fixed ("HUSB238_I2CADDR_DEFAULT 0x08", Adafruit's library).
  i2c: { address: 0x08, source: LIB },
  settings: [
    {
      id: "volts",
      label: "Voltage jumper",
      type: "choice",
      default: "5",
      options: VOLTS.map((v) => ({ value: v, label: v === "20" ? "20 V (all open: the highest the charger offers)" : `${v} V` })),
      help: "The voltage jumper that is closed: 5 V as shipped. A higher one needs the charger to offer it; with all open the board asks for 20 V or the highest the charger has.",
    },
    {
      id: "amps",
      label: "Current jumper",
      type: "choice",
      default: "1",
      options: AMPS.map((a) => ({ value: a, label: a === "3" ? `3 A, both open (asks ${ASKS[a]} A: a 3 A charger falls short)` : `${a} A (asks ${ASKS[a]} A)` })),
      help: "The current it asks the charger for: 1 A as shipped, 2 A when that jumper is closed, 3 A with both open. If the charger can't give the asked current (1.25, 2.25 or 3.25 A) at that voltage, the chip falls back to a lower voltage the charger offers with enough current.",
    },
  ],
  pins,
  alwaysPowered: true,
  mains: true,
};
