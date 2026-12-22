import type { Figure, PartDef, PinDef, SettingDef, SettingValues } from "../types";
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
function touch(id: string, label: string, analog = false): PinDef {
  return { id, label, kind: "input", group: "touch", side: "bottom", ...(analog ? { needs: ["analog" as const] } : {}) };
}

// Adafruit's SPI wiring page: "solder closed the three jumpers indicated IM1
// IM2 and IM3 (do not solder closed IM0!)", or, with no soldering, "wire the
// breakout pins to the 3vo pin … don't tie them to 5V".
const SPI_WIRING =
  "https://learn.adafruit.com/adafruit-2-8-and-3-2-color-tft-touchscreen-breakout-v2/spi-wiring-and-test";

// IM0-IM3 pick the controller's interface. The board file pulls all four to
// GND through 10 kΩ (R8-R11), which is the 8-bit interface: the board ships
// that way, and SPI needs IM1, IM2 and IM3 high. Each has an open jumper (SJ1-
// SJ4) to 3.3 V. With the jumpers closed (the setting), IM1-IM3 are fixed and
// not for wiring. With them open, IM1-IM3 must be wired to 3Vo (or another
// 3.3 V supply): they go straight to the controller, so not 5 V, and a wire
// that reaches only other inputs leaves them low (`heldLow`). IM0 stays low
// either way, so it is never wired (R202).
const IM_HIGH = { maxVolts: { value: 3.3, source: SPI_WIRING } satisfies Figure };
const IM_FIX = "Close the IM1, IM2 and IM3 jumpers on the back (never IM0) and say so in this part's settings, or wire {pins} to 3Vo.";
function mode(id: string, label: string): PinDef {
  return { id, label, kind: "reserved", group: "mode", side: "right" };
}
function modeWired(id: string, label: string): PinDef {
  return {
    id,
    label,
    kind: "input",
    group: "mode",
    side: "right",
    logic: { value: 3.3, source: BOARD },
    tolerant5V: false,
    required: true,
    heldLow: true,
    tieHigh: IM_HIGH,
    todoFix: IM_FIX,
  };
}

const JUMPERS: SettingDef = {
  id: "spiJumpers",
  label: "IM1–IM3 jumpers closed",
  type: "boolean",
  default: false,
  help: "The board ships set for its 8-bit interface. Turn on once you've soldered the IM1, IM2 and IM3 jumpers closed for SPI; leave off to wire those three pins to 3Vo instead.",
};

export const ili9341TftTouch: PartDef = {
  id: "ili9341-tft-touch",
  name: 'ILI9341 colour TFT 2.8" with touch (240x320)',
  category: "Displays",
  description:
    "Adafruit's 2.8\" colour TFT (ILI9341, 240x320 pixels) with a resistive touchscreen and microSD socket, used in SPI mode on the 20-pin header (JP2): GND, Vin, 3Vo, CLK, MISO, MOSI, CS, D/C, RST, Lite, Y+, X+, Y-, X-, IM3-IM0, CCS, CD. CLK and MOSI go to the board's SPI pins; CS and D/C go to any pins that can send signals. Power Vin from 3-5 V: the board has a 3.3 V regulator (3Vo) and level shifters, so 3.3 V and 5 V boards drive it directly. RST needs no wire (the board resets itself), and the backlight (Lite) is on by default: pull it low to turn it off, or drive it with PWM to dim it. MISO, CCS and CD are for the microSD card. The board ships set for its 8-bit interface: for SPI, solder the IM1, IM2 and IM3 jumpers closed (never IM0), or wire those three pins to 3Vo (never to 5 V); IM0 is left alone. The touch pads Y+, X+, Y- and X- are the bare 4-wire resistive panel with no controller: two of them (Y+ and X-) go to analog inputs and the other two (X+ and Y-) to digital pins, as in Adafruit's wiring table. Vizio's simulator does not model touches. The 8-bit header on the other edge is not part of this part.",
  keywords: ["ili9341", "tft", "2.8 inch", "touchscreen", "touch", "resistive", "240x320", "colour display", "color display", "lcd", "screen", "spi", "adafruit 1770"],
  // $29.95 on Adafruit's product page, read 2026-12-15.
  priceUsd: 30,
  priceCny: estimatedCny(30, "2.8寸 TFT 触摸屏 ILI9341 SPI 模块"),
  buy: searchBuy("2.8寸 TFT 触摸屏 ILI9341 SPI 模块"),
  sources: [PRODUCT, PINOUTS, SPI_WIRING, RESISTIVE, BOARD, MIC5225, DATASHEET],
  settings: [JUMPERS],
  // CSX: "Chip select input pin ('Low' enable)" (ILI9341); an SD card is picked low too.
  spi: { clock: "sck", data: "mosi", selects: { cs: "low", ccs: "low" } },
  // JP2 (the SPI side), as the Eagle board file numbers it: 1 GND, 2 Vin,
  // 3 3Vo, 4 CLK, 5 MISO, 6 MOSI, 7 CS, 8 D/C, 9 RST, 10 Lite, 11 Y+, 12 X+,
  // 13 Y-, 14 X-, 15 IM3, 16 IM2, 17 IM1, 18 IM0, 19 CCS, 20 CD. The second
  // 20-pin header on the far edge is the 8-bit interface: left out, SPI mode
  // only.
  pins: (s: SettingValues) => [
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
    // "The X- and Y+ pins pretty much have to connect to those analog pins" (RESISTIVE).
    touch("yp", "Y+", true),
    touch("xp", "X+"),
    touch("ym", "Y-"),
    touch("xm", "X-", true),
    ...(s.spiJumpers
      ? [mode("im3", "IM3"), mode("im2", "IM2"), mode("im1", "IM1")]
      : [modeWired("im3", "IM3"), modeWired("im2", "IM2"), modeWired("im1", "IM1")]),
    mode("im0", "IM0"),
    input("ccs", "CCS", "right"),
    // CD: the microSD socket's card-detect switch, an output; no level given.
    { id: "cd", label: "CD", kind: "output", group: "header", side: "right" },
  ],
};
