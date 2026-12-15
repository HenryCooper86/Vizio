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
    "Adafruit's USB Type C Power Delivery Dummy Breakout (product 5807), on Hynetek's HUSB238: plug a USB-C power-delivery charger into its socket and it asks the charger for 5, 9, 12, 15, 18 or 20 V, then gives that voltage on V+ and GND (and the terminal block). It is the supply here: the charger it plugs into is not a part, and the part always has it. No microcontroller is needed: the jumpers set the request, 5 V and 1 A as shipped (cut the 5 V jumper and close the 9, 12, 15 or 18 V one; leave every voltage jumper open for 20 V, or the highest the charger offers; close 2 A, or open both current jumpers for 3 A). Over I²C (0x08, SDA and SCL, which need pull-ups to your logic level, as the board has none) a program can read what the charger offers and pick a voltage instead; the jumpers set what it asks for at power-up. V+ is the output at whatever voltage is chosen, up to 20 V, so check it before wiring anything that takes less. If the charger cannot give the current you ask for, the chip may settle on a different voltage. The D+ and D− data pads are left out.",
  keywords: ["husb238", "usb-c", "usb c", "usb type c", "power delivery", "pd", "pd trigger", "pd decoy", "dummy", "adafruit 5807", "charger", "wearable", "helmet"],
  priceUsd: 5.95,
  priceCny: estimatedCny(5.95, "HUSB238 USB-C PD 诱骗 快充 触发 模块"),
  buy: searchBuy("HUSB238 USB-C PD 诱骗 快充 触发 模块"),
  sources: [GUIDE, SHOP, DS, LIB, BOARD],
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
      options: AMPS.map((a) => ({ value: a, label: a === "3" ? "3 A (both open)" : `${a} A` })),
      help: "The current it asks the charger for: 1 A as shipped, 2 A when that jumper is closed, 3 A with both open. If the charger can't give it you may get the wrong voltage.",
    },
  ],
  pins,
  alwaysPowered: true,
  mains: true,
};
