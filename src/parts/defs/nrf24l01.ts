import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Nordic Semiconductor's nRF24L01+ Product Specification v1.0, the chip on the
// module. Nordic's own download refuses scripted readers, so this is the copy
// SparkFun hosts; the quotes below were read there.
const NORDIC =
  "https://www.sparkfun.com/datasheets/Components/SMD/nRF24L01Pluss_Preliminary_Product_Specification_v1_0.pdf";
// Last Minute Engineers' guide to the module this part is: the common 8-pin
// board with the antenna printed on it ("the standard version (with PCB
// antenna)"), not the PA/LNA one with an SMA antenna.
const MODULE =
  "https://lastminuteengineers.com/nrf24l01-arduino-wireless-communication/";

// VCC goes straight to the chip, with no regulator on this board (the guide's
// adapter is what adds one: "Since the adapter has a built-in 3.3V voltage
// regulator … you can safely power it with a 5V power supply"). Nordic:
// "VDD Supply voltage 1.9 … 3.6 V" (Table 3, operating conditions) and the
// absolute maximum "VDD -0.3 … 3.6 V" (Table 2). The guide: "Connect this to
// your Arduino's 3.3V output. Never connect this to the 5V pin or you might
// damage your module!" So rule 3 flags 5 V on VCC.
const VCC_MIN: Figure = { value: 1.9, source: NORDIC };
const VCC_MAX: Figure = { value: 3.6, source: NORDIC };

// "Supply current 2Mbps … 13.5 mA" (RX), the highest of Nordic's current rows
// ("Supply current @ 0dBm output power … 11.3 mA" for TX); the guide gives
// "Max. Operating Current 13.5mA". Nordic prints these as typical figures,
// so the worst case is marked an estimate, and the typical is the printed
// figure: a radio spends most of its time listening (Table 4, power
// consumption).
const VCC_DRAW: Figure = { value: 13.5, source: NORDIC, estimate: true };
const VCC_TYPICAL: Figure = { value: 13.5, source: NORDIC };

// The chip's inputs: "5V tolerant inputs" (key features), "VIH HIGH level
// input voltage 0.7VDD … 5.25 V", with the note "If the input signal >3.6V,
// the VDD of the nRF24L01+ must be between 2.7V and 3.3V (3.0V±10%)" (§5.6,
// Table 12), and "VDD Supply voltage if input signals >3.6V 2.7 … 3.3 V" (Table
// 3). The guide: "its logic pins are 5-volt tolerant, which means you can
// connect it directly to a 5-volt microcontroller". With VCC on a board's
// 3.3 V pin that holds; the description says so. The 5.25 V top is not set
// as `maxSignalVolts`, which only board pins carry (the checks read it for
// a switch onto a board pin); no board drives a signal above 5 V.
const MIN_HIGH: Figure = { value: 0.7, source: NORDIC };

// "CE Digital Input Chip Enable Activates RX or TX mode", "CSN Digital Input
// SPI Chip Select", "SCK Digital Input SPI Clock", "MOSI Digital Input SPI
// Slave Data Input" (Nordic, Table 1). CSN is an ordinary output on the
// board; SCK and MOSI need its SPI lines.
function input(id: string, label: string, side: PinDef["side"], extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side,
    logic: { followsPin: "vcc" },
    tolerant5V: true,
    minHigh: { ofLevel: MIN_HIGH },
    required: true,
    ...extra,
  };
}

// "MISO Digital Output SPI Slave Data Output, with tri-state option", "IRQ
// Digital Output Maskable interrupt pin. Active low" (Nordic, Table 1); "VOH
// HIGH level output voltage … VDD -0.3" (Table 13), so they are at VCC's level.
function output(id: string, label: string, extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "output",
    group: "header",
    side: "right",
    logic: { followsPin: "vcc" },
    ...extra,
  };
}

export const nrf24l01: PartDef = {
  id: "nrf24l01",
  name: "NRF24L01 radio module",
  category: "Helpers",
  description:
    "The common 8-pin nRF24L01+ 2.4 GHz radio module with its antenna printed on the board and no regulator (GND, VCC, CE, CSN, SCK, MOSI, MISO, IRQ). Power VCC from 1.9-3.6 V, a board's 3.3 V pin: 5 V on VCC damages it. With VCC at 3.3 V its inputs take 5 V signals, so a 5 V board can drive it directly. SCK, MOSI and MISO go to the board's SPI pins, CE and CSN to any two pins that can send signals; IRQ is optional. A 10 µF capacitor across VCC and GND, close to the module, helps it reach farther.",
  keywords: [
    "nrf24l01",
    "nrf24l01+",
    "nrf24",
    "nrf",
    "rf24",
    "radio",
    "wireless",
    "transceiver",
    "2.4ghz",
    "spi",
  ],
  priceUsd: 2,
  priceCny: estimatedCny(2, "NRF24L01 无线模块 2.4G"),
  buy: searchBuy("NRF24L01 无线模块 2.4G"),
  sources: [NORDIC, MODULE],
  // CSN "is also an active-low pin" (guide).
  spi: { clock: "sck", data: "mosi", selects: { csn: "low" } },
  // Header order as the guide gives it: GND (the square pad), VCC, CE, CSN,
  // SCK, MOSI, MISO, IRQ. The first four on the left, the rest on the right.
  pins: [
    // "GND is the ground pin. You can identify it by its square marking" (guide).
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    {
      id: "vcc",
      label: "VCC",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VCC_MIN,
      maxInVolts: VCC_MAX,
      drawMa: VCC_DRAW,
      typicalMa: VCC_TYPICAL,
      required: true,
    },
    // CE "is an active-high pin … When you set it HIGH, the module becomes
    // active", CSN "is also an active-low pin … when you want your Arduino to
    // talk to the module, you set it LOW" (guide). "The CSN and CE pins can be
    // connected to any digital pin on your Arduino" (guide).
    input("ce", "CE", "left"),
    input("csn", "CSN", "left"),
    input("sck", "SCK", "right", { needs: ["spi-sck"] }),
    input("mosi", "MOSI", "right", { needs: ["spi-mosi"] }),
    output("miso", "MISO", { needs: ["spi-miso"], required: true }),
    // "Many simple projects don't use this pin, so you can leave it
    // disconnected unless you plan to handle interrupts" (guide). Optional.
    output("irq", "IRQ"),
  ],
};
