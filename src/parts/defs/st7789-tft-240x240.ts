import type { Figure, PartDef, PinDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Adafruit's product page for the 1.54" 240x240 wide-angle TFT with microSD (product 3787).
const PRODUCT = "https://www.adafruit.com/product/3787";
// Adafruit's guide to it (shared with the 1.3" display): the pinout page.
const PINOUTS =
  "https://learn.adafruit.com/adafruit-1-3-and-1-54-240-x-240-wide-angle-tft-lcd-displays/pinouts";
// The board's fabrication print: the silk legends beside the header, "Power: 3.3-5V" among them.
const FAB_PRINT =
  "https://cdn-learn.adafruit.com/assets/assets/000/079/154/medium800/adafruit_products_1-54in_IPS_TFT_Fab_Print.png?1565200963";
// The rev G schematic: header JP2 pins 1-12, an AP2112 regulator, a 74HC4050 shifter, an APX803 reset.
const SCHEMATIC =
  "https://cdn-learn.adafruit.com/assets/assets/000/079/157/medium800/adafruit_products_1-54in_IPS_Sch.png?1565202416";
// The board sold since November 2022 is the EYESPI revision ("As of November
// 2022 - we've updated this TFT breakout with a EYESPI connector", PRODUCT):
// its schematic in Adafruit's board repository has an AP2127K-3.3 where rev G
// had the AP2112, and the same 12-pin header order.
const BOARD_FILES = "https://github.com/adafruit/Adafruit-1.54-inch-240x240-TFT-PCB";
// Diodes Incorporated's AP2127 datasheet, a 300 mA regulator.
const AP2127 = "https://www.diodes.com/assets/Datasheets/AP2127.pdf";
// Sitronix's ST7789VW specification, the controller.
const DATASHEET = "https://cdn-learn.adafruit.com/assets/assets/000/082/882/original/ST7789VW_SPEC_V1.0.pdf";

// The silk says "Power: 3.3-5V" (fab print); the pinout page says "connect to
// 3-5VDC". The tighter, printed figure is used: 3.3 V to 5 V.
const VIN_MIN: Figure = { value: 3.3, source: FAB_PRINT };
const VIN_MAX: Figure = { value: 5, source: FAB_PRINT };
// "3Vo": the regulator's 3.3 V output (schematic). Estimate: the EYESPI
// board's AP2127's 300 mA (datasheet) is all it can give in total (rev G's
// AP2112 gave 600 mA; the board sold now has the smaller one, R202), and
// the screen and its backlight take a share that no document gives, so the
// pin's own limit is not documented. No input current is documented for the
// board either, so Vin has no drawMa or typicalMa.
const OUT_3V: Figure = { value: 3.3, source: PINOUTS };
const OUT_3V_MAX: Figure = { value: 300, source: AP2127, estimate: true };

// "SCK - this is the SPI clock input pin. Use 3-5V logic level" (guide); the
// product page: "a 3/5V level shifter". The shifter takes the logic level
// of what Vin is wired to.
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

export const st7789Tft240x240: PartDef = {
  id: "st7789-tft-240x240",
  name: 'ST7789 colour TFT 1.54" (240x240)',
  category: "Displays",
  description:
    "Adafruit's 1.54\" 240x240 wide-angle colour TFT (ST7789) with a microSD socket, over SPI, with twelve pins: Vin, 3Vo, GND, SCK, MISO, MOSI, TFTCS, RST, DC, SDCS, Lite, TE. SCK and MOSI go to the board's SPI pins; TFTCS and DC go to any pins that can send signals. Power Vin from 3.3-5 V: the board has a 3.3 V regulator (3Vo) and a level shifter, so 3.3 V and 5 V boards drive it directly. RST needs no wire (the board resets itself at power-up), and the backlight (Lite) is on by default: pull Lite low to turn it off, or drive it with PWM to dim it. MISO and SDCS are for the microSD card only; TE is the tear-effect output. Vizio uses none of these; leave them unwired.",
  keywords: ["st7789", "tft", "1.54 inch", "240x240", "colour display", "color display", "ips", "lcd", "screen", "spi", "adafruit 3787"],
  // $17.50 on Adafruit's product page, read 2026-12-15.
  priceUsd: 18,
  priceCny: estimatedCny(18, "1.54寸 TFT ST7789 240x240 IPS 彩屏模块"),
  buy: searchBuy("1.54寸 TFT ST7789 240x240 IPS 彩屏模块"),
  sources: [PRODUCT, PINOUTS, FAB_PRINT, SCHEMATIC, BOARD_FILES, AP2127, DATASHEET],
  // CSX: "Low enable" (ST7789VW); an SD card is picked low too.
  spi: { clock: "sck", data: "mosi", selects: { cs: "low", ccs: "low" } },
  // Header order as the rev G schematic's JP2 and the fab print list it:
  // Vin, 3Vo, GND, SCK, MISO, MOSI, TFTCS, RST, DC, SDCS, Lite, TE.
  pins: [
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
    {
      id: "gnd",
      label: "GND",
      kind: "ground",
      group: "header",
      side: "left",
      required: true,
    },
    input("sck", "SCK", "left", { needs: ["spi-sck"], required: true }),
    // "SO - this is the SPI MISO … it's used for the SD card. It isn't used
    // for the TFT display which is write-only. It is 3.3V logic out (but can
    // be read by 5V logic)" (guide). Optional.
    {
      id: "miso",
      label: "MISO",
      kind: "output",
      group: "header",
      side: "left",
      logic: { value: 3.3, source: PINOUTS },
      needs: ["spi-miso"],
    },
    input("mosi", "MOSI", "right", { needs: ["spi-mosi"], required: true }),
    input("cs", "TFTCS", "right", { required: true }),
    // "RST - this is the TFT reset pin. Connect to ground to reset" (guide);
    // the schematic has an APX803 reset chip: optional.
    input("rst", "RST", "right"),
    input("dc", "DC", "right", { required: true }),
    input("ccs", "SDCS", "right"),
    // "Lite - this is the PWM input for the backlight control. It is by
    // default pulled high (backlight on)" (guide): optional.
    input("lite", "Lite", "right"),
    // "TE - this is the Tear Effect output … 1.54" display only" (guide). The
    // level is not given; none is claimed. Optional.
    { id: "te", label: "TE", kind: "output", group: "header", side: "right" },
  ],
};
