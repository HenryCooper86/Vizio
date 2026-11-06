import { portLine } from "../ports";
import type { Figure, PartDef, PinDef, PortDef, SettingValues } from "../types";
import { SEARCH_SHOP, estimatedCny, searchUrl } from "../shops";

// Waveshare's wiki and schematic for the Bus Servo Adapter (A), "a serial bus
// servo adapter board integrating the servo power supply and servo control
// circuit" for "ST/SC series serial bus servos".
const WIKI = "https://www.waveshare.com/wiki/Bus_Servo_Adapter_(A)";
const SCHEMATIC =
  "https://files.waveshare.com/wiki/Bus-Servo-Adapter-(A)/Bus%20Servo%20Adapter%20(A)-Sch.pdf";
// The wiki's photo of the board with the jumper caps on A: silkscreen "TX RX
// GND" and "UART" on the header, "A UART ~ SERVO / B USB ~ SERVO" by the
// jumper, "DC 9~12.6V" by the jack, "DC+ DC-" on the screw terminal, and "D V
// G" under each servo socket.
const PHOTO =
  "https://www.waveshare.com/w/upload/a/a3/Bus_Servo_Adapter%28A%29-A.jpg";
// $4.99, "Bus Servo Adapter (A) x1" in the package (Waveshare).
const PRICE = "https://www.waveshare.com/bus-servo-adapter-a.htm";
// TI's datasheet for the SN74LVC1G126 buffer that takes the TX pin: "Inputs
// accept voltages to 5.5V".
const BUFFER = "https://www.ti.com/lit/ds/symlink/sn74lvc1g126.pdf";

// "Power supply interface: 5.5*2.1mm DC" (wiki). No catalog supply has that
// plug (the 12 V Power Supply's is 6.0 × 2.5 mm), so the jack isn't modelled
// as a port: in Vizio the supply is drawn and wired to the terminal, and the
// DC+/DC− todo says so. "{pins}" is whichever of the two is still missing.
const DC_TODO =
  "A supply in its 5.5 × 2.1 mm DC jack is joined to DC+ and DC−. In Vizio, draw the supply and wire it to {pins}.";

// "Input voltage: 9~12.6V (should match servo voltage)" (wiki). Only the top
// is modelled: the wiki adds that the input "can also accept the power voltage
// for the SC series servos", which run lower, so 9 V isn't the board's floor.
// The servos on the bus carry their own range.
const MAX_IN: Figure = { value: 12.6, source: WIKI };

// The header's lines go through SN74LVC1G125/126 buffers powered from 3V3,
// with 10K pull-ups to 3V3 (schematic: U3, U4, R5, R8), so the board sees
// 3.3 V on RX. TX feeds U3's input, which takes up to 5.5 V (BUFFER); the wiki
// names Arduino among the boards to wire to it.
const LOGIC: Figure = { value: 3.3, source: SCHEMATIC };

// The jumper (schematic H4): on A it joins the TX/RX header to the bus, on B
// the USB-C port's CH343P does instead and the header is cut off. "For
// hardware devices without USB connectors, such as Raspberry Pi Zero, ESP32,
// Arduino, and STM32 … the jumper cap … must be on the A"; "For hardware
// devices with USB connectors … the jumper cap … should be at the B position"
// (wiki). No catalog part has a USB port to plug into, so the USB-C port isn't
// modelled.
const JUMPER = "jumper";

// The two servo sockets, H3 and H5 (5264-3P): pin 1 DATA, pin 2 DC_IN0, pin 3
// GND, "MAX:6A" (schematic). DC_IN0 is the DC jack's and the screw terminal's
// input itself, so the sockets' V lines are tied to DC+ and pass it straight
// through to the servos; they draw nothing of their own. The data line isn't
// modelled.
const PORTS: PortDef[] = [
  { id: "servo1", label: "Servo 1", type: "feetech-bus" },
  { id: "servo2", label: "Servo 2", type: "feetech-bus" },
];

const lines = (port: PortDef): PinDef[] => [
  portLine(port.id, "vplus", `${port.label} V`, "power-in"),
  portLine(port.id, "gnd", `${port.label} G`, "ground"),
];

function pins(s: SettingValues): PinDef[] {
  const uart = s[JUMPER] === "a";
  // On B the header isn't connected to anything (R11: a reserved pin that
  // the other jumper position connects).
  const header = (
    id: string,
    label: string,
    kind: "input" | "output",
  ): PinDef =>
    uart
      ? {
          id,
          label,
          kind,
          group: "uart",
          side: "right",
          logic: LOGIC,
          required: true,
          ...(kind === "input"
            ? { tolerant5V: true, needs: ["uart-tx" as const] }
            : { needs: ["uart-rx" as const] }),
        }
      : { id, label, kind: "reserved", group: "uart", side: "right" };
  return [
    // The green screw terminal, H1 (KF350-2P): pin 2 feeds DC_IN0 through
    // an AO4407 reverse-polarity guard, pin 1 is GND (schematic). "You can
    // input it via the DC5521 power header and green power screw terminal"
    // (wiki); the jack and the terminal are the same input.
    {
      id: "dc-plus",
      label: "DC+",
      kind: "power-in",
      group: "power",
      side: "left",
      maxInVolts: MAX_IN,
      required: true,
      todoFix: DC_TODO,
    },
    {
      id: "dc-minus",
      label: "DC−",
      kind: "ground",
      group: "power",
      side: "left",
      required: true,
      todoFix: DC_TODO,
    },
    // H2: pin 3 TXD, pin 2 RXD, pin 1 GND (schematic). They are named from
    // the board's side: "the connection must be RX-RX, TX-TX" (wiki), so TX
    // takes the board's serial TX and RX gives to the board's RX.
    header("tx", "TX", "input"),
    header("rx", "RX", "output"),
    { id: "gnd", label: "GND", kind: "ground", group: "uart", side: "right" },
    ...PORTS.flatMap(lines),
  ];
}

export const busServoAdapter: PartDef = {
  id: "bus-servo-adapter",
  name: "Bus Servo Adapter (A)",
  category: "Drivers",
  description:
    "Waveshare Bus Servo Adapter (A): drives Feetech ST/SC serial bus servos from a board's TX and RX pins (jumper on A) or a computer's USB (jumper on B). Servo power, 9–12.6 V for ST servos, goes into its DC+/DC− screw terminal or the DC jack beside it (the same input) and straight out to its two servo sockets.",
  keywords: [
    "waveshare",
    "bus servo adapter",
    "servo adapter",
    "bus servo",
    "serial bus servo",
    "servo driver board",
    "feetech",
    "sts3215",
    "st3215",
    "uart",
    "ttl",
  ],
  priceUsd: 5, // Waveshare, $4.99 (see PRICE)
  priceCny: estimatedCny(5, "总线舵机驱动板 串口舵机调试板"),
  buy: { url: searchUrl("总线舵机驱动板 串口舵机调试板"), shop: SEARCH_SHOP },
  sources: [WIKI, SCHEMATIC, PHOTO, PRICE, BUFFER],
  settings: [
    {
      id: JUMPER,
      label: "Jumper",
      type: "choice",
      default: "a",
      options: [
        { value: "a", label: "A: UART ~ SERVO" },
        { value: "b", label: "B: USB ~ SERVO" },
      ],
      help: "Where the two jumper caps sit. On A, a board drives the servos through TX and RX. On B, a computer drives them through the USB-C port, and TX and RX aren't connected.",
    },
  ],
  ties: [
    ["dc-plus", "servo1-vplus", "servo2-vplus"],
    ["dc-minus", "gnd", "servo1-gnd", "servo2-gnd"],
  ],
  pins,
  ports: PORTS,
};
