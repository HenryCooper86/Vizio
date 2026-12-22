import type {
  Capability,
  Figure,
  PartDef,
  PinDef,
  SettingValues,
} from "../types";
// The board's mechanical drawing, read for its body (R165).
import { S3_DXF } from "../bodyData";
import { estimatedCny, searchBuy } from "../shops";

// Espressif documents for the ESP32-S3-DevKitC-1 v1.1.
const GUIDE =
  "https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html";
const SCHEMATIC =
  "https://dl.espressif.com/dl/schematics/SCH_ESP32-S3-DevKitC-1_V1.1_20221130.pdf";
const ESP32S3 = "https://documentation.espressif.com/esp32-s3_datasheet_en.pdf";
const WROOM1 =
  "https://documentation.espressif.com/esp32-s3-wroom-1_wroom-1u_datasheet_en.pdf";
// Espressif's ESP32-S3 Technical Reference Manual (v1.8), chapter 6, "IO MUX
// and GPIO Matrix".
const TRM =
  "https://documentation.espressif.com/esp32-s3_technical_reference_manual_en.pdf";
// Default pin numbers in the Arduino core for ESP32-S3 (variants/esp32s3).
const ARDUINO_PINS =
  "https://github.com/espressif/arduino-esp32/blob/master/variants/esp32s3/pins_arduino.h";
// Maker of the board's 3.3 V regulator (SGM2212-3.3XKC3G, a SOT-223, in the
// schematic).
const SGM2212 =
  "https://www.sg-micro.com/rect/assets/54089b71-cc25-4f36-af2e-34b07f00a108/SGM2212.pdf";
// Price. Espressif publishes no list price, and no distributor listing of the
// N16R8 board was found (DigiKey's search for "ESP32-S3-DEVKITC-1-N16R8"
// says it "did not return any results"). DigiKey's listing of the N8R8 board,
// the same DevKitC-1 with half the flash, gives "$15.00000" for one, "All
// prices are in USD", "Active" (checked 2026-11-04), so this is the N8R8's
// price.
const PRICE =
  "https://www.digikey.com/en/products/detail/espressif-systems/ESP32-S3-DEVKITC-1-N8R8/15295894";

// The ESP32-S3 runs its I/O at VDD = 3.3 V. Inputs are not 5 V tolerant:
// "VIH High-level input voltage … max VDD + 0.3" = 3.6 V (datasheet Table 5-4).
const LOGIC: Figure = { value: 3.3, source: ESP32S3 };

// Estimate. The datasheet gives no per-pin maximum, only a typical
// "High-level source current … 40 mA" and "Low-level sink current … 28 mA"
// at the strongest drive setting (Table 5-4). We use a cautious 20 mA, the
// same figure as the ESP32 DevKitC and the Uno.
const IO_MAX: Figure = { value: 20, source: ESP32S3, estimate: true };

// Estimate. The board's own draw: the module's "802.11b, 1 Mbps, @20.5 dBm …
// 355" mA transmit peak (WROOM-1 datasheet, current consumption table, rated
// at a 100 % duty cycle) plus about 15 mA for the CP2102N USB-to-UART bridge
// and the power LED: 370 mA. Real Wi-Fi transmits in bursts, so the average is
// lower, but a supply that can't give the peak may brown out.
const BOARD_DRAW: Figure = { value: 370, source: WROOM1, estimate: true };

// Estimate. The board running a typical program with Wi-Fi on and nothing
// wired: "802.11b/g/n, HT20 … 88" and "802.11n, HT40 … 91" mA for RX
// (ESP32-S3 datasheet Table 5-7, "rated when the peripherals are disabled
// and the CPU idle"), taking the higher, 91 mA, plus the same 15 mA for the
// CP2102N and power LED as BOARD_DRAW:
//   91 + 15 = 106 mA.
// A sketch with the radio off draws less (the WROOM-1 datasheet's Modem-sleep
// table starts at 13.2 mA for an idle CPU at 40 MHz), so this errs high
// (rulings R57).
const BOARD_TYPICAL: Figure = { value: 106, source: ESP32S3, estimate: true };

// The SGM2212 makes the 3V3 rail from VCC_5V (schematic), linear. The 5V pin
// is VCC_5V itself, fed from either USB socket through its diode, and USB is
// not a pin, so it has no `drawsFrom` (rulings R56).
const FROM_5V = { pins: ["5v"], converter: "linear" as const };

// Estimates. On USB, both rails come from one place: each micro-USB socket's
// VBUS goes through its own 1N5819 Schottky diode to VCC_5V, which is the 5V
// pin and the SGM2212's input (schematic). There is no fuse, so the limit is
// one USB 2.0 port's 500 mA. Take off the board (370 mA, above):
//   500 − 370 = 130 mA left for both rails together.
// The two pins share that, so it is split: 5V gets 80 mA and 3V3 50 mA.
// When the board is powered through the 5V pin instead, the loads on 5V share
// the external supply directly; the same figure is kept.
const RAIL_5V_BUDGET: Figure = { value: 80, source: SCHEMATIC, estimate: true };
const USB_3V3_BUDGET: Figure = { value: 50, source: SCHEMATIC, estimate: true };

// Estimate. Off USB with 5 V fed into the 5V pin, the SGM2212 is the limit.
// It is rated "Output Current: 800mA", but in SOT-223 it is limited by heat:
// "SOT-223-3, θJA … 117℃/W" with an "Operating Junction Temperature Range …
// +125℃". Assuming 40 °C ambient and 5.0 V in (1.7 V drop):
//   (125 − 40) °C / 117 °C/W = 0.73 W;  0.73 W / 1.7 V = 429 mA through it.
// Take off 370 mA for the board itself (above):
//   429 − 370 = 59 mA, rounded down to 50 mA for external loads.
const EXT_3V3_BUDGET: Figure = { value: 50, source: SGM2212, estimate: true };

// Feeding the 5V pin: the SGM2212-3.3's dropout is at most 380 mV at 500 mA
// over temperature ("Dropout Voltage (VOUT = 3.3V) IOUT = 500mA … 380" mV), so
// 3.3 + 0.38 = 3.68 V, rounded up to 3.7 V, is the least that gives 3.3 V.
const RAIL_5V_MIN_IN: Figure = { value: 3.7, source: SGM2212 };
// Estimate. The user guide only says "5V and G (GND) pins". More voltage just
// heats the regulator: at 5.5 V (5 V + 10 %) the 0.73 W above allows
// 0.73 / 2.2 = 330 mA through it, a little under the board's 370 mA transmit
// peak. That peak comes in bursts, so the average heat stays lower, but each
// volt more takes about 100 mA off what the regulator can pass. We use 5.5 V.
const RAIL_5V_MAX_IN: Figure = { value: 5.5, source: SGM2212, estimate: true };

// "5V … 5 V power supply" and "3V3 … 3.3 V power supply" (user guide, J1).
const VOLTS_5V: Figure = { value: 5, source: GUIDE };
const VOLTS_3V3: Figure = { value: 3.3, source: GUIDE };
// "VDD33 Power supply voltage 3.0 … 3.6 V" (WROOM-1 datasheet Table 6-2).
// Feeding a 3V3 pin bypasses the regulator, so it must be in this range.
const RAIL_3V3_MIN_IN: Figure = { value: 3.0, source: WROOM1 };
const RAIL_3V3_MAX_IN: Figure = { value: 3.6, source: WROOM1 };

// Strapping pins 0, 3, 45 and 46 are ordinary GPIOs here, as on the ESP32
// DevKitC. Espressif: "GPIO0, GPIO3, GPIO45, GPIO46: Strapping pins", which
// "need to be at certain logic levels at startup" (datasheet, pin overview).
// They set the boot mode (GPIO0, GPIO46), the flash voltage (GPIO45: high at
// boot selects 1.8 V for the module's 3.3 V flash) and the JTAG source
// (GPIO3), and GPIO0 carries the Boot button. Warnings suggest them last
// (src/checks/rules/shared.ts).

// "For modules with Octal SPI PSRAM, i.e., modules embedded with ESP32-S3R8
// … pins IO35, IO36, and IO37 are connected to the Octal SPI PSRAM and are
// not available for other uses" (WROOM-1 datasheet); the N16R8 has "8 MB
// (Octal SPI)" PSRAM. A board without PSRAM (N8) would free them; the
// boards sold today have it.
const PSRAM = new Set([35, 36, 37]);
// ADC1 channels on the headers ("ADC1_CH0" … "ADC1_CH9" on GPIO1–10, user
// guide). ADC2 pins are left out because ADC2 can't be read while Wi-Fi is on.
const ADC1 = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

// Header names as on the pin layout; the silkscreen prints only the number
// ("4") or "TX"/"RX".
const LABELS: Record<number, string> = {
  43: "TX (GPIO43)",
  44: "RX (GPIO44)",
};

// Serial through the GPIO matrix (TRM chapter 6): "Through GPIO matrix, IO
// MUX, and RTC IO MUX, peripheral input signals can be from any GPIO pin, and
// peripheral output signals can be routed to any GPIO pin", and "the 45 GPIO
// pins are numbered from 0 ~ 21 and 26 ~ 48. All these pins can be configured
// either as input or output" (§6.1). The UARTs are among those signals:
// "U0RXD_in … U0TXD_out", "U1RXD_in … U1TXD_out" and "U2RXD_in … U2TXD_out"
// (Table 6.11-1). So every GPIO on the headers can be a serial TX or RX. The
// octal PSRAM pins (35–37) and RST are reserved, so they get none; GPIO26–32
// (the flash) aren't on the headers. Strapping pins can be routed as on the
// chip; suggestions list them last (src/checks/rules/shared.ts).
const SERIAL: Capability[] = ["uart-tx", "uart-rx"];
// GPIO43 and GPIO44 are UART0, wired to the board's USB-UART bridge
// (schematic: the module's "TXD0"/"RXD0" are "U0TXD"/"U0RXD", which go
// through R9 and R7, "0(1%)", to the "CP2102N-A02-GQFN28"'s "RXD" and
// "TXD"). The bridge drives GPIO44 and listens on GPIO43, so they keep only
// their fixed direction and get no routable serial: a part's TX on TX
// (GPIO43) still warns.
const UART0 = new Set([43, 44]);

// SPI is routed the same way, and decided the same way as serial (rulings
// R150): "Signals of UART0, UART1, SPI0/1, and SPI2 interfaces can be mapped
// to any GPIO pins through the GPIO Matrix, regardless of whether they are
// directly routed to fixed pins via IO MUX" (datasheet v2.2, pin overview
// note 2), and the TRM's matrix has "FSPICLK_in … FSPICLK_out_mux", "FSPIQ_in
// … FSPIQ_out", "FSPID_in … FSPID_out" (Table 6.11-1). The fixed pins are the
// Arduino core's defaults, "MOSI = 11; MISO = 13; SCK = 12" (pins_arduino.h),
// which are SPI2's own IO MUX pins: "GPIO11 … FSPID", "GPIO12 … FSPICLK",
// "GPIO13 … FSPIQ" (datasheet Table 2-4, IO MUX Functions), with "FSPID
// Master out, slave in", "FSPIQ Master in, slave out", "FSPICLK Clock"
// (Table 2-3). Every header GPIO can output, so all take all three; GPIO43
// and GPIO44 (UART0) get no routable SPI either.
const SPI_ROUTED: Capability[] = ["spi-mosi", "spi-miso", "spi-sck"];

// Every GPIO can be a PWM pin: the pin layout marks each one "PWM Capable
// Pin". I²C and UART can be routed to any GPIO too, but sketches using the
// Arduino core's defaults ("TX = 43; RX = 44; SDA = 8; SCL = 9") need these
// pins, so only those carry the I²C/UART capability. Serial elsewhere is
// `routable` (above), so warnings accept it but suggest the defaults first;
// the default pins themselves carry only their fixed direction (UART0, above).
// GPIO19/20 are also the ESP32-S3 USB port's D−/D+, and GPIO38 drives the RGB
// LED (v1.1); they work as GPIOs while that port or LED isn't in use.
function gpio(n: number, side: PinDef["side"]): PinDef {
  const id = `gpio${n}`;
  const label = LABELS[n] ?? `GPIO${n}`;
  if (PSRAM.has(n)) return { id, label, kind: "reserved", group: "gpio", side };
  const caps: Capability[] = ["out", "pwm"];
  if (ADC1.has(n)) caps.push("analog");
  if (n === 8) caps.push("i2c-sda");
  if (n === 9) caps.push("i2c-scl");
  if (n === 43) caps.push("uart-tx");
  if (n === 44) caps.push("uart-rx");
  if (n === 11) caps.push("spi-mosi");
  if (n === 13) caps.push("spi-miso");
  if (n === 12) caps.push("spi-sck");
  return {
    id,
    label,
    kind: "io",
    group: "gpio",
    side,
    caps,
    ...(UART0.has(n) ? {} : { routable: [...SERIAL, ...SPI_ROUTED] }),
    logic: LOGIC,
    tolerant5V: false,
    maxCurrentMa: IO_MAX,
  };
}

function ground(id: string, side: PinDef["side"]): PinDef {
  return { id, label: "GND", kind: "ground", group: "power", side };
}

// Pins in header order (user guide, Header Block): J1 down the left side
// (pin 1 = 3V3 at the antenna end), J3 down the right side (pin 1 = G).
function s3Pins(s: SettingValues): PinDef[] {
  const v3 = (id: string): PinDef => ({
    id,
    label: "3V3",
    kind: "power-rail",
    group: "power",
    side: "left",
    volts: VOLTS_3V3,
    maxCurrentMa: s.usb ? USB_3V3_BUDGET : EXT_3V3_BUDGET,
    minInVolts: RAIL_3V3_MIN_IN,
    maxInVolts: RAIL_3V3_MAX_IN,
    drawMa: BOARD_DRAW,
    typicalMa: BOARD_TYPICAL,
    drawsFrom: FROM_5V,
    powersPart: true,
  });
  return [
    v3("3v3_1"),
    v3("3v3_2"),
    // "RST … EN" (user guide, J1 pin 3).
    { id: "rst", label: "RST", kind: "reserved", group: "power", side: "left" },
    ...[4, 5, 6, 7, 15, 16, 17, 18, 8, 3, 46, 9, 10, 11, 12, 13, 14].map((n) =>
      gpio(n, "left"),
    ),
    {
      id: "5v",
      label: "5V",
      kind: "power-rail",
      group: "power",
      side: "left",
      volts: VOLTS_5V,
      maxCurrentMa: RAIL_5V_BUDGET,
      minInVolts: RAIL_5V_MIN_IN,
      maxInVolts: RAIL_5V_MAX_IN,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      powersPart: true,
    },
    ground("gnd1", "left"),

    ground("gnd2", "right"),
    ...[
      43, 44, 1, 2, 42, 41, 40, 39, 38, 37, 36, 35, 0, 45, 48, 47, 21, 20, 19,
    ].map((n) => gpio(n, "right")),
    ground("gnd3", "right"),
    ground("gnd4", "right"),
  ];
}

export const esp32S3DevkitC1: PartDef = {
  id: "esp32-s3-devkitc-1",
  name: "ESP32-S3-DevKitC-1",
  category: "Boards",
  description:
    "Espressif's ESP32-S3-DevKitC-1 v1.1 with the ESP32-S3-WROOM-1-N16R8 module (16 MB flash, 8 MB octal PSRAM, which uses GPIO35–37), 3.3 V logic and two micro-USB ports. Its pins are not 5 V tolerant.",
  keywords: [
    "esp32",
    "esp32-s3",
    "s3",
    "devkitc",
    "devkitc-1",
    "wroom",
    "esp32-s3-wroom-1",
    "n16r8",
    "espressif",
    "wifi",
    "bluetooth",
    "microcontroller",
    "board",
  ],
  priceUsd: 15, // DigiKey, $15.00 for the N8R8 board (see PRICE)
  priceCny: estimatedCny(15, "ESP32-S3-DevKitC-1 N8R8 开发板"),
  buy: searchBuy("ESP32-S3-DevKitC-1 N8R8 开发板"),
  sources: [
    GUIDE,
    SCHEMATIC,
    ESP32S3,
    WROOM1,
    ARDUINO_PINS,
    SGM2212,
    TRM,
    PRICE,
    S3_DXF,
  ],
  settings: [
    {
      id: "usb",
      label: "Powered by USB",
      type: "boolean",
      default: true,
      help: "Turn off when the board runs from a battery or regulator wired to its 5V or 3V3 pin.",
    },
  ],
  ties: [
    ["gnd1", "gnd2", "gnd3", "gnd4"],
    ["3v3_1", "3v3_2"],
  ],
  pins: s3Pins,
  poweredBySetting: "usb",
  // "There are three mutually exclusive ways to provide power to the board:
  // USB-to-UART Port and ESP32-S3 USB Port (either one or both) …; 5V and G
  // (GND) pins; 3V3 and G (GND) pins" (user guide v1.1, Power Supply Options).
  // That page says nothing of damage.
  onePowerWay: { pins: ["5v", "3v3_1"], source: GUIDE },
};
