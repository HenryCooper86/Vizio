import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's product page for the 1.3" 168x144 SHARP Memory Display breakout (product 3502).
const PRODUCT = "https://www.adafruit.com/product/3502";
// Adafruit's guide: wiring ("Microcontroller 5V to LCD Vin", D13 to Clk, D11 to DI, D10 to CS) and downloads.
const GUIDE = "https://learn.adafruit.com/adafruit-sharp-memory-display-breakout";
// The breakout's Eagle files (Adafruit_SharpMemoryDisplay: header JP1, an MCP1824T-3302E regulator, a 74HC4050 shifter, pull resistors R1 to R3).
const BOARD = "https://github.com/adafruit/Adafruit-Sharp-Memory-Display-PCBs";
// Sharp's LS013B7DH05 datasheet (the 144 x 168 panel) as Adafruit hosts it.
const DATASHEET = "https://cdn-learn.adafruit.com/assets/assets/000/068/725/original/LS013B7DH05.pdf?1546719395";
// Microchip's MCP1824 datasheet: a 300 mA LDO, input 2.1 V to 6.0 V.
const MCP1824 = "https://ww1.microchip.com/downloads/en/DeviceDoc/22070a.pdf";
// Adafruit's library for it.
const LIBRARY = "https://github.com/adafruit/Adafruit_SHARP_Memory_Display";

// The board's silk reads "VIN (3.3-5V)" (board file).
const VIN_MIN: Figure = { value: 3.3, source: BOARD };
const VIN_MAX: Figure = { value: 5, source: BOARD };
// The regulator's output on pin 3V3. Estimate: the MCP1824's 300 mA (datasheet) is all it gives in total and the
// panel takes microamps, but no document says how much of it the pin may supply.
const OUT_3V: Figure = { value: 3.3, source: BOARD };
const OUT_3V_MAX: Figure = { value: 300, source: MCP1824, estimate: true };
// The 74HC4050 is powered from that 3.3 V (schematic net 3.3V): the pins read 3.3 V logic and take 5 V ("use it safely with 3 or 5V power and logic", product page).
const LEVEL: Figure = { value: 3.3, source: BOARD };

function input(id: string, label: string, side: PinDef["side"], extra: Partial<PinDef> = {}): PinDef {
  return { id, label, kind: "input", group: "header", side, logic: LEVEL, tolerant5V: true, ...extra };
}

export const sharpMemoryLcd144x168: PartDef = {
  id: "sharp-memory-lcd-144x168",
  name: 'Sharp Memory LCD 1.3" (144x168)',
  category: "Displays",
  description:
    "Adafruit's 1.3\" SHARP Memory LCD breakout (LS013B7DH05, 144 x 168 pixels, black and white): a reflective, daylight-readable screen with no backlight that draws microamps (the maker's page gives 12 µW, 4 µA at 3.3 V, for a 1 Hz refresh of the display alone). Nine pins: Vin, 3V3, GND, CLK, DI, CS, EMD, DISP, EIN. Only CLK, DI and CS carry the picture: CLK and DI go to the board's SPI pins, and CS is an ordinary output that is active HIGH (the opposite of most SPI parts). Power Vin from 3.3-5 V: a 3.3 V regulator (3V3) and a level shifter on the board let 3.3 V and 5 V boards drive it. The screen is write-only, so the program keeps the whole picture in memory (3,024 bytes): too much for an Uno or Nano. DISP is pulled up to 3.3 V on the board (the display is on; pull it low to blank the glass), and EMD and EIN are pulled low (the chip's VCOM flag in each write toggles the glass's polarity); wire them only for an external 60 Hz EXTCOMIN signal.",
  keywords: ["sharp", "memory lcd", "memory display", "ls013b7dh05", "1.3 inch", "144x168", "168x144", "monochrome", "e-paper like", "reflective", "low power", "screen", "spi", "adafruit 3502"],
  // $24.95 for one on Adafruit's product page, read 2026-12-15.
  priceUsd: 25,
  priceCny: estimatedCny(25, "夏普 Memory LCD 1.3寸 屏幕 模块"),
  buy: searchBuy("夏普 Memory LCD 1.3寸 屏幕 模块"),
  sources: [PRODUCT, GUIDE, BOARD, DATASHEET, MCP1824, LIBRARY],
  // "CS ... ACTIVE HIGH" (the library).
  spi: { clock: "sck", data: "mosi", selects: { cs: "high" } },
  // Header JP1 as the board file numbers it, left to right: 1 VIN, 2 3V3, 3 GND, 4 CLK (SCLK), 5 DI (MOSI), 6 CS, 7 EMD (EXTMD), 8 DISP, 9 EIN (EXTIN).
  pins: [
    {
      id: "vin",
      label: "Vin",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      // Estimate: the panel itself draws microwatts, so the MCP1824's own input
      // quiescent current is the floor: "Input Quiescent Current … 120 … 220 µA"
      // (datasheet), 0.22 mA at most and 0.12 mA typical.
      drawMa: { value: 0.22, source: MCP1824, estimate: true },
      typicalMa: { value: 0.12, source: MCP1824, estimate: true },
      required: true,
    },
    {
      id: "3v3",
      label: "3V3",
      kind: "power-out",
      group: "header",
      side: "left",
      volts: OUT_3V,
      maxCurrentMa: OUT_3V_MAX,
      drawsFrom: { pins: ["vin"], converter: "linear" },
    },
    { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left", required: true },
    input("sck", "CLK", "right", { needs: ["spi-sck"], required: true }),
    input("mosi", "DI", "right", { needs: ["spi-mosi"], required: true }),
    // "CS ... ACTIVE HIGH" (the library); R1..R3 are not on this line.
    input("cs", "CS", "right", { required: true }),
    // EXTMODE: R3 (10 kΩ) pulls it low, "serial input flag is enable" (datasheet).
    input("emd", "EMD", "right"),
    // DISP: R1 (10 kΩ) pulls it up to the board's 3.3 V.
    input("disp", "DISP", "right"),
    // EXTCOMIN: R2 (10 kΩ) pulls it low, as the datasheet says to with EXTMODE low.
    input("ein", "EIN", "right"),
  ],
};
