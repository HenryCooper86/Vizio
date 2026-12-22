import type {
  Capability,
  Figure,
  PartDef,
  PinDef,
  SettingValues,
} from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Written from Espressif's documents for the board, its module and its chip
// (rulings R176).

// Espressif documents for the ESP32-C3-DevKitM-1 (one hardware revision, "No
// previous versions available").
const GUIDE =
  "https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32c3/esp32-c3-devkitm-1/user_guide.html";
const SCHEMATIC =
  "https://dl.espressif.com/dl/schematics/SCH_ESP32-C3-DEVKITM-1_V1_20200915A.pdf";
// The board's drawing and its source file, linked from the user guide.
const DIMENSIONS =
  "https://dl.espressif.com/dl/schematics/DIMENSION_ESP32-C3-DEVKITM-1_V1_20200915AA.pdf";
const DIMENSIONS_DXF =
  "https://dl.espressif.com/dl/schematics/DIMENSION_ESP32-C3-DEVKITM-1_V1_20200915AA.dxf";
// ESP32-C3 Series Datasheet v2.5 and ESP32-C3-MINI-1 & MINI-1U Datasheet v2.2.
const ESP32C3 =
  "https://www.espressif.com/sites/default/files/documentation/esp32-c3_datasheet_en.pdf";
const MINI1 =
  "https://www.espressif.com/sites/default/files/documentation/esp32-c3-mini-1_datasheet_en.pdf";
// Default pin numbers in the Arduino core for ESP32-C3 (variants/esp32c3).
const ARDUINO_PINS =
  "https://github.com/espressif/arduino-esp32/blob/master/variants/esp32c3/pins_arduino.h";
// ESP-IDF GPIO documentation for the ESP32-C3.
const IDF_GPIO =
  "https://docs.espressif.com/projects/esp-idf/en/stable/esp32c3/api-reference/peripherals/gpio.html";
// Maker of the board's 3.3 V regulator (SGM2212-3.3XKC3G/TR, "U3" in the
// schematic; the same part as the ESP32-S3-DevKitC-1's).
const SGM2212 =
  "https://www.sg-micro.com/rect/assets/54089b71-cc25-4f36-af2e-34b07f00a108/SGM2212.pdf";
// Price: Espressif publishes no list price, and the user guide marks the plain
// "ESP32-C3-DevKitM-1" "(EOL)" beside "ESP32-C3-DevKitM-1-N4X". Adafruit lists
// the board (maker "Espressif", model "DevKitM-01 ESP32-C3-MINI-1", "ESP32-C3
// DevKitM-01 - 4 MB SPI Flash") at $9.95 (read 2026-11-23, R177).
const PRICE = "https://www.adafruit.com/product/5337";

// The ESP32-C3 runs its I/O at VDD = 3.3 V. Inputs are not 5 V tolerant:
// "VIH High-level input voltage 0.75 × VDD … VDD + 0.3" = 3.6 V (datasheet
// Table 5-4; the module's Table 6-3 says the same).
const LOGIC: Figure = { value: 3.3, source: ESP32C3 };

// Estimate. The datasheet gives no per-pin maximum, only a typical
// "High-level source current … 40 mA" and "Low-level sink current … 28 mA"
// at "PAD_DRIVER = 3", the strongest setting (Table 5-4), and the DEFAULT
// drive strength per pin: "GPIO2, GPIO3, MTMS, and MTDI: 10 mA", "GPIO18,
// GPIO19: 40 mA", "All other pins: 20 mA" (Table 2-1, note 4). We use a
// cautious 20 mA, as for the ESP32 DevKitC and the S3.
const IO_MAX: Figure = { value: 20, source: ESP32C3, estimate: true };
// Estimate. GPIO2, GPIO3, GPIO4 (MTMS) and GPIO5 (MTDI) default to "10 mA"
// drive strength (Table 2-1, note 4); the strength is configurable, so this
// is the default setting, not a hard limit.
const IO_MAX_WEAK: Figure = { value: 10, source: ESP32C3, estimate: true };
const WEAK_DRIVE = new Set([2, 3, 4, 5]);

// Estimate. The board's own draw: the module's "802.11b, 1 Mbps, @20.5 dBm …
// 350" mA transmit peak (MINI-1 datasheet Table 6-4, "TX current consumption
// is rated at a 100% duty cycle") plus about 15 mA for the CP2102N USB-to-UART
// bridge and the power LED, as on the S3 board: 365 mA. The chip alone is
// "802.11b, 1 Mbps, @21 dBm … 335" (ESP32-C3 datasheet Table 5-7). The
// addressable RGB LED (SK68XXMINI-HS, GPIO8) adds up to its own draw when lit;
// no document read gives that figure, so it is not counted.
const BOARD_DRAW: Figure = { value: 365, source: MINI1, estimate: true };

// Estimate. Typical program with Wi-Fi on and nothing wired: "802.11n, HT40
// … 84" mA RX (MINI-1 datasheet Table 6-4, "rated when the peripherals are
// disabled and the CPU idle") plus the same 15 mA for the bridge and power
// LED: 84 + 15 = 99 mA. A sketch with the radio off draws less, so this errs
// high (rulings R57).
const BOARD_TYPICAL: Figure = { value: 99, source: MINI1, estimate: true };

// The SGM2212 makes the 3V3 rail from VCC_5V (schematic), linear. The 5V pins
// are VCC_5V itself, fed from the one Micro-USB socket through a 1N5819HW
// diode (schematic, "D1"), and USB is not a pin, so it has no `drawsFrom`
// (rulings R56).
const FROM_5V = { pins: ["5v_1", "5v_2"], converter: "linear" as const };

// Estimates. On USB, both rails come from one place: the socket's VBUS goes
// through D1 to VCC_5V, which is the 5V pins and the SGM2212's input
// (schematic). No fuse is drawn, so the limit is one USB 2.0 port's 500 mA.
// Take off the board (365 mA, above):
//   500 − 365 = 135 mA left for both rails together.
// The pins share that, so it is split: 5V gets 85 mA and 3V3 50 mA.
const RAIL_5V_BUDGET: Figure = { value: 85, source: SCHEMATIC, estimate: true };
const USB_3V3_BUDGET: Figure = { value: 50, source: SCHEMATIC, estimate: true };

// Estimate. Off USB with 5 V fed into the 5V pins, the SGM2212 is the limit.
// It is rated "Output Current: 800mA", but in SOT-223 it is limited by heat:
// "SOT-223-3, θJA … 117℃/W" with an "Operating Junction Temperature Range …
// +125℃". Assuming 40 °C ambient and 5.0 V in (1.7 V drop):
//   (125 − 40) °C / 117 °C/W = 0.73 W;  0.73 W / 1.7 V = 429 mA through it.
// Take off 365 mA for the board itself (above):
//   429 − 365 = 64 mA, rounded down to 60 mA for external loads.
const EXT_3V3_BUDGET: Figure = { value: 60, source: SGM2212, estimate: true };

// Feeding the 5V pins: the SGM2212-3.3's dropout is at most 380 mV at 500 mA
// ("Dropout Voltage (VOUT = 3.3V) IOUT = 500mA … 380" mV), so 3.3 + 0.38 =
// 3.68 V, rounded up to 3.7 V, is the least that gives 3.3 V.
const RAIL_5V_MIN_IN: Figure = { value: 3.7, source: SGM2212 };
// Estimate. The user guide only says "5V and GND pin headers". At 5.5 V the
// 0.73 W above allows 0.73 / 2.2 = 330 mA, a little under the board's 365 mA
// transmit peak (which comes in bursts). We use 5.5 V.
const RAIL_5V_MAX_IN: Figure = { value: 5.5, source: SGM2212, estimate: true };

// "5V … 5 V power supply" and "3V3 … 3.3 V power supply" (user guide, J1).
const VOLTS_5V: Figure = { value: 5, source: GUIDE };
const VOLTS_3V3: Figure = { value: 3.3, source: GUIDE };
// "VDD33 Power supply voltage 3.0 3.3 3.6 V" (MINI-1 datasheet Table 6-2).
// Feeding a 3V3 pin bypasses the regulator, so it must be in this range.
const RAIL_3V3_MIN_IN: Figure = { value: 3.0, source: MINI1 };
const RAIL_3V3_MAX_IN: Figure = { value: 3.6, source: MINI1 };

// Strapping pins: GPIO2, GPIO8 and GPIO9 (datasheet §3, "Strapping pins:
// GPIO2, GPIO8, and GPIO9"; user guide: "GPIO2, GPIO8, and GPIO9 are
// strapping pins"). Boot mode (Table 3-3): SPI boot needs GPIO2 = 1, GPIO9 =
// 1, GPIO8 any value; Joint download boot needs GPIO2 = 1, GPIO8 = 1, GPIO9 =
// 0. Defaults (Table 3-1): GPIO2 "Floating", GPIO8 "Floating", GPIO9 "Weak
// pull-up". GPIO8 also drives the RGB LED and GPIO9 is the Boot button;
// they work as GPIOs after reset. Warnings suggest them last
// (src/checks/rules/shared.ts).

// ADC1 channels on the headers: "ADC1_CH0" … "ADC1_CH4" on GPIO0–4 (user
// guide). GPIO5 is "ADC2_CH0"; ADC2 is left out: the datasheet notes "ADC2 of
// some chip revisions is not operable" (§4.2.2.1), and ADC2 can't be read
// while Wi-Fi is on.
const ADC1 = new Set([0, 1, 2, 3, 4]);

// Header names as on the silkscreen; the numbers are printed alone ("2",
// "10") except "TX" and "RX" (dimensions drawing).
const LABELS: Record<number, string> = {
  21: "TX (GPIO21)",
  20: "RX (GPIO20)",
};

// Serial through the GPIO matrix: "Through GPIO matrix and IO MUX,
// peripheral input signals can be from any IO pins, and peripheral output
// signals can be routed to any IO pins" (ESP-IDF GPIO docs), and "Signals of
// UART0, SPI0/1, and SPI2 interface can be mapped to any GPIO pins through
// the GPIO Matrix, regardless of whether they are directly routed to fixed
// pins via IO MUX" (datasheet Table 2-7, note 2); UART1 has no fixed pins and
// "can be assigned to any GPIO pins" (§2.3.4). So every GPIO on the headers
// can be a serial TX or RX. GPIO11–17 (the in-package flash) are not on the
// headers.
const SERIAL: Capability[] = ["uart-tx", "uart-rx"];
// GPIO21 (U0TXD) and GPIO20 (U0RXD) are UART0, wired to the board's USB-UART
// bridge (user guide: "TX … GPIO21, U0TXD", "RX … GPIO20, U0RXD"; "USB-to-UART
// Bridge"; schematic "CP2102N-A02-GQFN28"). They keep only their fixed
// direction and get no routable serial, as on the S3 board.
const UART0 = new Set([20, 21]);

// SPI is routed the same way (rulings R150): the matrix has SPI2 on any GPIO
// (Table 2-7 note 2 above). The fixed pins are the Arduino core's defaults,
// "SS = 7; MOSI = 6; MISO = 5; SCK = 4" (pins_arduino.h). NOTE: these are NOT
// SPI2's IO MUX pins (FSPID = GPIO7, FSPICLK = GPIO6, FSPIQ = GPIO2, FSPIHD =
// GPIO4, FSPIWP = GPIO5, FSPICS0 = GPIO10, Table 2-7), so the core reaches
// them through the matrix. Every header GPIO can output, so all take all
// three; GPIO20 and GPIO21 (UART0) get no routable SPI either.
const SPI_ROUTED: Capability[] = ["spi-mosi", "spi-miso", "spi-sck"];

// Every GPIO can be a PWM pin: "LED PWM" is on every GPIO in Table 2-7. I²C
// and UART can be routed to any GPIO too, but sketches using the Arduino
// core's defaults ("TX = 21; RX = 20; SDA = 8; SCL = 9") need these pins, so
// only those carry the I²C/UART capability. GPIO18/19 are also the USB
// Serial/JTAG D−/D+ ("USB_D-", "USB_D+"; the Micro-USB socket is wired to
// them through resistors, some marked NC, in the schematic), and GPIO8
// drives the RGB LED; they work as GPIOs while those aren't in use.
function gpio(n: number, side: PinDef["side"]): PinDef {
  const id = `gpio${n}`;
  const label = LABELS[n] ?? `GPIO${n}`;
  const caps: Capability[] = ["out", "pwm"];
  if (ADC1.has(n)) caps.push("analog");
  if (n === 8) caps.push("i2c-sda");
  if (n === 9) caps.push("i2c-scl");
  if (n === 21) caps.push("uart-tx");
  if (n === 20) caps.push("uart-rx");
  if (n === 6) caps.push("spi-mosi");
  if (n === 5) caps.push("spi-miso");
  if (n === 4) caps.push("spi-sck");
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
    maxCurrentMa: WEAK_DRIVE.has(n) ? IO_MAX_WEAK : IO_MAX,
  };
}

function ground(id: string, side: PinDef["side"]): PinDef {
  return { id, label: "GND", kind: "ground", group: "power", side };
}

// Pins in header order (user guide, Header Block, numbered as in the
// schematic): J1 down the left side (pin 1 = GND at the antenna end), J3 down
// the right side (pin 1 = GND).
function c3Pins(s: SettingValues): PinDef[] {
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
  const v5 = (id: string): PinDef => ({
    id,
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
  });
  return [
    // J1 pins 1–15.
    ground("gnd1", "left"),
    v3("3v3_1"),
    v3("3v3_2"),
    gpio(2, "left"),
    gpio(3, "left"),
    ground("gnd2", "left"),
    // "RST … CHIP_PU" (user guide, J1 pin 7).
    { id: "rst", label: "RST", kind: "reserved", group: "power", side: "left" },
    ground("gnd3", "left"),
    gpio(0, "left"),
    gpio(1, "left"),
    gpio(10, "left"),
    ground("gnd4", "left"),
    v5("5v_1"),
    v5("5v_2"),
    ground("gnd5", "left"),

    // J3 pins 1–15.
    ground("gnd6", "right"),
    gpio(21, "right"),
    gpio(20, "right"),
    ground("gnd7", "right"),
    gpio(9, "right"),
    gpio(8, "right"),
    ground("gnd8", "right"),
    gpio(7, "right"),
    gpio(6, "right"),
    gpio(5, "right"),
    gpio(4, "right"),
    ground("gnd9", "right"),
    gpio(18, "right"),
    gpio(19, "right"),
    ground("gnd10", "right"),
  ];
}

export const esp32C3DevkitM1: PartDef = {
  id: "esp32-c3-devkitm-1",
  name: "ESP32-C3-DevKitM-1",
  category: "Boards",
  description:
    "Espressif's ESP32-C3-DevKitM-1 with the ESP32-C3-MINI-1 module (4 MB flash, RISC-V, Wi-Fi and Bluetooth LE), 3.3 V logic and one micro-USB port. Its pins are not 5 V tolerant.",
  keywords: [
    "esp32",
    "esp32-c3",
    "c3",
    "devkitm",
    "devkitm-1",
    "mini-1",
    "esp32-c3-mini-1",
    "espressif",
    "risc-v",
    "wifi",
    "bluetooth",
    "microcontroller",
    "board",
  ],
  priceUsd: 9.95, // Adafruit, $9.95 (see PRICE)
  priceCny: estimatedCny(9.95, "ESP32-C3-DevKitM-1 开发板"),
  buy: searchBuy("ESP32-C3-DevKitM-1 开发板"),
  sources: [
    GUIDE,
    SCHEMATIC,
    DIMENSIONS,
    DIMENSIONS_DXF,
    ESP32C3,
    MINI1,
    ARDUINO_PINS,
    IDF_GPIO,
    SGM2212,
    PRICE,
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
    ["gnd1", "gnd2", "gnd3", "gnd4", "gnd5", "gnd6", "gnd7", "gnd8", "gnd9", "gnd10"],
    ["3v3_1", "3v3_2"],
    ["5v_1", "5v_2"],
  ],
  pins: c3Pins,
  poweredBySetting: "usb",
  // "There are three mutually exclusive ways to provide power to the board:
  // Micro-USB Port, default power supply; 5V and GND pin headers; 3V3 and GND
  // pin headers" (user guide, Power Supply Options). It says nothing of damage.
  onePowerWay: { pins: ["5v_1", "3v3_1"], source: GUIDE },
};
