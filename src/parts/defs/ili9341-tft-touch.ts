import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's product page for the 2.8" TFT with resistive touchscreen and microSD (product 1770).
const PRODUCT = "https://www.adafruit.com/product/1770";
// Adafruit's guide to it: the pinout page, and the resistive touchscreen page.
const PINOUTS =
  "https://learn.adafruit.com/adafruit-2-8-and-3-2-color-tft-touchscreen-breakout-v2/pinouts";
const RESISTIVE =
  "https://learn.adafruit.com/adafruit-2-8-and-3-2-color-tft-touchscreen-breakout-v2/resistive-touchscreen";
// The breakout's Eagle files: header JP2 (the SPI side) pins 1-20, 74LVC245 shifters, a MIC5225-3.3.
const BOARD = "https://github.com/adafruit/2.8-TFT-Breakout-PCB";
// Microchip's MIC5225 datasheet: "150mA µCap Low Dropout Regulator".
const MIC5225 = "https://ww1.microchip.com/downloads/en/DeviceDoc/mic5225.pdf";
// Ilitek's ILI9341 datasheet, the controller.
const DATASHEET = "https://cdn-shop.adafruit.com/datasheets/ILI9341.pdf";

// "Vin - this is the power pin, connect to 3-5VDC - it has reverse polarity
// protection" (pinout page).
const VIN_MIN: Figure = { value: 3, source: PINOUTS };
const VIN_MAX: Figure = { value: 5, source: PINOUTS };
// "3.3Vout - this is the 3.3V output from the onboard regulator" (pinout
// page). Estimate: the product page's "Onboard 3.3V @ 150mA LDO regulator"
// (the MIC5225's rating) is the regulator's total, and the screen takes a
// share that no document gives, so the pin's own limit is not documented. No
// input current is documented for the board either, so Vin has no drawMa.
const OUT_3V: Figure = { value: 3.3, source: PINOUTS };
const OUT_3V_MAX: Figure = { value: 150, source: PRODUCT, estimate: true };

// "All logic pins, both 8-bit and SPI sides, are 3-5V logic level
// compatible" (pinout page): 74LVC245 shifters (board files). The level
// follows what Vin is wired to.
function input(id: string, label: string, side: PinDef["side"], extra: Partial<PinDef> = {}): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "header",
    side,
    logic: { followsPin: "vin" },
    tolerant5V: true,
    ...extra,
  };
}

// The four touch pads are the raw 4-wire resistive panel: no controller is on
// the board, and each pad is driven or read by a board pin depending on the
// step of the read (Adafruit's wiring table: Y+ and X- on analog pins, X+ and
// Y- on digital pins). They carry no logic level of their own and no figures,
// and are not required. Not `contact`: that kind belongs to a switch, which
// the panel is not.
function touch(id: string, label: string): PinDef {
  return { id, label, kind: "input", group: "touch", side: "bottom" };
}

// IM0-IM3 pick the controller's interface (the board's jumpers fix them to
// SPI); not for wiring.
function mode(id: string, label: string): PinDef {
  return { id, label, kind: "reserved", group: "mode", side: "bottom" };
}

export const ili9341TftTouch: PartDef = {
  id: "ili9341-tft-touch",
  name: 'ILI9341 colour TFT 2.8" with touch (240x320)',
  category: "Displays",
  description:
    "Adafruit's 2.8\" colour TFT (ILI9341, 240x320 pixels) with a resistive touchscreen and microSD socket, used in SPI mode on the 20-pin header (JP2): GND, Vin, 3Vo, CLK, MISO, MOSI, CS, D/C, RST, Lite, Y+, X+, Y-, X-, IM3-IM0, CCS, CD. CLK and MOSI go to the board's SPI pins; CS and D/C go to any pins that can send signals. Power Vin from 3-5 V: the board has a 3.3 V regulator (3Vo) and level shifters, so 3.3 V and 5 V boards drive it directly. RST needs no wire (the board resets itself), and the backlight (Lite) is on by default: pull it low to turn it off, or drive it with PWM to dim it. MISO, CCS and CD are for the microSD card; IM0-IM3 fix the interface and are left alone. The touch pads Y+, X+, Y- and X- are the bare 4-wire resistive panel with no controller: two of them (Y+ and X-) go to analog inputs and the other two (X+ and Y-) to digital pins, as in Adafruit's wiring table. Vizio's simulator does not model touches. The 8-bit header on the other edge is not part of this part.",
  keywords: ["ili9341", "tft", "2.8 inch", "touchscreen", "touch", "resistive", "240x320", "colour display", "color display", "lcd", "screen", "spi", "adafruit 1770"],
  // $29.95 on Adafruit's product page, read 2026-12-15.
  priceUsd: 30,
  priceCny: estimatedCny(30, "2.8寸 TFT 触摸屏 ILI9341 SPI 模块"),
  buy: searchBuy("2.8寸 TFT 触摸屏 ILI9341 SPI 模块"),
  sources: [PRODUCT, PINOUTS, RESISTIVE, BOARD, MIC5225, DATASHEET],
  // JP2 (the SPI side), as the Eagle board file numbers it: 1 GND, 2 Vin,
  // 3 3Vo, 4 CLK, 5 MISO, 6 MOSI, 7 CS, 8 D/C, 9 RST, 10 Lite, 11 Y+, 12 X+,
  // 13 Y-, 14 X-, 15 IM3, 16 IM2, 17 IM1, 18 IM0, 19 CCS, 20 CD. The second
  // 20-pin header on the far edge is the 8-bit interface: left out, SPI mode
  // only.
  pins: [
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    {
      id: "vin",
      label: "Vin",
      kind: "power-in",
      group: "header",
      side: "left",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      required: true,
    },
    {
      id: "3v3",
      label: "3Vo",
      kind: "power-out",
      group: "header",
      side: "left",
      volts: OUT_3V,
      maxCurrentMa: OUT_3V_MAX,
      drawsFrom: { pins: ["vin"], converter: "linear" },
    },
    input("sck", "CLK", "left", { needs: ["spi-sck"], required: true }),
    // "MISO … its used for the SD card mostly, and for debugging the TFT
    // display. It isn't necessary" (pinout page); no level is given. Optional.
    { id: "miso", label: "MISO", kind: "output", group: "header", side: "left", needs: ["spi-miso"] },
    input("mosi", "MOSI", "left", { needs: ["spi-mosi"], required: true }),
    input("cs", "CS", "left", { required: true }),
    input("dc", "D/C", "left", { required: true }),
    // The APX803 resets it at power-up (board files): optional.
    input("rst", "RST", "right"),
    // "Lite … by default pulled high (backlight on)" (pinout page): optional.
    input("lite", "Lite", "right"),
    touch("yp", "Y+"),
    touch("xp", "X+"),
    touch("ym", "Y-"),
    touch("xm", "X-"),
    mode("im3", "IM3"),
    mode("im2", "IM2"),
    mode("im1", "IM1"),
    mode("im0", "IM0"),
    input("ccs", "CCS", "right"),
    // CD: the microSD socket's card-detect switch, an output; no level given.
    { id: "cd", label: "CD", kind: "output", group: "header", side: "right" },
  ],
};
