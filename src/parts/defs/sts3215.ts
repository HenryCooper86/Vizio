import { portLine } from "../ports";
import type { Figure, PartDef, PinDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Feetech's own product page and specification for the 12 V 30 kg·cm STS3215,
// model ST-3215-C018 ("12V 30KG.CM magnetic encoding servo STS3215").
const PAGE = "https://www.feetechrc.com/525603.html";
const SPEC =
  "https://www.feetechrc.com/Data/feetechrc/upload/file/20260622/6391772519923113075854851.pdf";
// Waveshare sells the same servo as the "ST3215 Servo" (30kg.cm@12V, SKU
// 22414) with the same figures: "0.222sec/60° (45RPM)@12V", "Locked-rotor
// Current: 2.7 A", "up to 30kg.cm@12V". Its wiki: "There are two interfaces on
// each servo, which can be used in series", and "It is 5264/2.54 3P
// connector". Waveshare gives "Input Voltage: 6-12.6V", narrower than
// Feetech's own figure below.
const WIKI = "https://www.waveshare.com/wiki/ST3215_Servo";
// $21.99 for the 30kg.cm@12V option (Waveshare). Its package photo shows the
// servo with one 3-pin cable (see ports.ts).
const PRICE = "https://www.waveshare.com/st3215-servo.htm?sku=22414";
const PACK =
  "https://www.waveshare.com/img/devkit/accessories/ST3215-Servo/ST3215-Servo-details-pack.jpg";

// The SO-ARM100 arm, whose makers (The Robot Studio, with Hugging Face's
// LeRobot) list six STS3215s, one Waveshare "Motor Control Board" and one
// "Power Supply" for a follower arm, and say of this 12 V servo: "if you would
// like more powerful motors you can buy the 12V version … Note if you do this,
// you will also have to buy a 12V 5A+ power supply instead of a 5V one."
// Six of these servos on one 12 V supply of 5 A or more is therefore the
// arm's makers' own figure for the set (rulings R157).
const SO_ARM = "https://github.com/TheRobotStudio/SO-ARM100";
const KIT = { count: 6, volts: { value: 12, source: SO_ARM }, minMa: { value: 5000, source: SO_ARM } };

// "Rated Input Voltage 4V-14V" (spec 5-7; "Operating Voltage 12V", 5-1).
// Outside it the servo protects itself: "大于14V或者小于4V进入保护" (above 14 V
// or below 4 V it enters protection, spec 7-11).
const MIN_IN: Figure = { value: 4, source: SPEC };
const MAX_IN: Figure = { value: 14, source: SPEC };
// "Stall Current (at locked) 2.7A" ±10% (spec 5-5); "Stall current:
// 2.7A@12V" (product page).
const STALL: Figure = { value: 2700, source: SPEC };

// "Running Current ( no load) 180mA" at the 12 V operating voltage (spec 5-3;
// "Idle Current (at stopped) 30mA", 5-6, and "Rated Current 900mA" at its
// 10 kg·cm rated torque, 5-9). A robot arm joint under light load runs between
// idle and rated, so the printed no-load running figure is taken as typical
// (rulings R46). Both Vcc lines carry it; they are tied, so it counts once.
const TYPICAL: Figure = { value: 180, source: SPEC };

// "Connector and Cable | Type 5264-3P", pins "1 GND, 2 Vcc, 3 Signal/TTL"
// (spec 6-7). The servo has two such sockets, wired straight through, so
// servos daisy-chain and power runs down the chain. Neither socket is
// required: the last servo of a chain uses one. The signal line is a
// half-duplex serial bus ("Half Duplex Asynchronous Serial Communication",
// spec 7-2) and isn't modelled; only Vcc and GND are.
const PORTS: PortDef[] = [
  { id: "bus1", label: "Bus 1", type: "feetech-bus" },
  { id: "bus2", label: "Bus 2", type: "feetech-bus" },
];

// Vcc is required, so a servo with no cable is asked for power. It has no
// powersPart: a cable between two servos must carry power down the chain,
// not be read as two power inputs. Both Vcc lines carry the stall current;
// they are tied, so the servo's draw is counted once.
const lines = (port: PortDef): PinDef[] => [
  portLine(port.id, "vplus", `${port.label} Vcc`, "power-in", {
    minInVolts: MIN_IN,
    maxInVolts: MAX_IN,
    drawMa: STALL,
    typicalMa: TYPICAL,
    required: true,
  }),
  portLine(port.id, "gnd", `${port.label} GND`, "ground"),
];

export const sts3215: PartDef = {
  id: "sts3215",
  name: "STS3215 bus servo",
  category: "Motors",
  description:
    "Feetech STS3215 serial bus servo, 12 V 30 kg·cm version (ST-3215-C018; Waveshare sells it as the ST3215 Servo). It takes 4–14 V and can draw 2.7 A when stalled. Its two 3-pin sockets let servos be chained, each one's cable carrying power to the next.",
  keywords: [
    "feetech",
    "sts3215",
    "sts-3215",
    "st3215",
    "st-3215",
    "st-3215-c018",
    "c018",
    "waveshare",
    "servo",
    "bus servo",
    "serial bus servo",
    "smart servo",
    "magnetic encoder",
    "12v",
    "30kg",
  ],
  priceUsd: 22, // Waveshare, $21.99 (see PRICE)
  priceCny: estimatedCny(22, "STS3215 总线舵机 飞特"),
  buy: searchBuy("STS3215 总线舵机 飞特"),
  sources: [PAGE, SPEC, WIKI, PRICE, PACK, SO_ARM],
  kitSupply: KIT,
  // The servo's ID on the bus (memory address 5, "ID", default 1): a bus
  // servo answers only packets addressed to its ID. 254 (0xFE) is the
  // broadcast address, so 1-253 are the usable IDs. It changes no pin.
  settings: [
    {
      id: "id",
      label: "Bus ID",
      type: "number",
      default: 1,
      min: 1,
      max: 253,
      step: 1,
      unit: "",
      help: "The ID this servo answers to on the bus. Servos on one bus need different IDs; a new servo is ID 1.",
    },
  ],
  ties: [
    ["bus1-vplus", "bus2-vplus"],
    ["bus1-gnd", "bus2-gnd"],
  ],
  pins: PORTS.flatMap(lines),
  ports: PORTS,
};
