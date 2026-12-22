import type {
  Capability,
  Figure,
  PartDef,
  PinDef,
  SettingValues,
} from "../types";
// The board's mechanical drawing, read for its body (R165).
import { DEVKITC_DXF } from "../bodyData";
import { estimatedCny, searchBuy } from "../shops";

// Espressif documents for the ESP32-DevKitC V4 (documented today as the
// DevKitC-32E, ESP32-WROOM-32E; the pins are the same).
const GUIDE =
  "https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html";
const SCHEMATIC =
  "https://dl.espressif.com/dl/schematics/esp32_devkitc_v4-sch.pdf";
const ESP32 = "https://documentation.espressif.com/esp32_datasheet_en.pdf";
const WROOM =
  "https://documentation.espressif.com/esp32-wroom-32_datasheet_en.pdf";
// Espressif's ESP32 Technical Reference Manual (v5.9), chapter 6, "IO MUX and
// GPIO Matrix".
const TRM =
  "https://documentation.espressif.com/esp32_technical_reference_manual_en.pdf";
// Default pin numbers in the Arduino core for ESP32 (variants/esp32).
const ARDUINO_PINS =
  "https://github.com/espressif/arduino-esp32/blob/master/variants/esp32/pins_arduino.h";
// Maker of the board's 3.3 V regulator.
const AMS1117 = "http://www.advanced-monolithic.com/pdf/ds1117.pdf";

// The ESP32 runs its I/O at VDD = 3.3 V (datasheet Table 5-3). Inputs are not
// 5 V tolerant: "VIH High-level input voltage … max VDD + 0.3" = 3.6 V.
const LOGIC: Figure = { value: 3.3, source: ESP32 };

// Estimate. The datasheet gives no per-pin maximum, only a typical
// "High-level source current … 40 mA" that "is gradually reduced from around
// 40 mA to around 29 mA … as the number of current-source pins increases",
// and a typical sink current of 28 mA (Table 5-3). We use a cautious 20 mA,
// the same figure as the Uno, well below those typical values.
const IO_MAX: Figure = { value: 20, source: ESP32, estimate: true };

// Estimate. On USB, both rails come from one place: the 5V pin is USB VBUS after
// a BAT760 Schottky diode (schematic: VBUS → D3 BAT760-7 → EXT_5V, which goes to
// the 5V pin and the AMS1117-3.3). There is no fuse, so the limit is the USB 2.0
// port's 500 mA. The ESP32's own typical draw is "Transmit 802.11b … 240 mA"
// (datasheet Table 5-4, a 50% duty-cycle average) plus about 20 mA for the
// CP2102N and LED:
//   500 − 240 − 20 = 240 mA left for both rails together.
// The two pins share that, so it is split: 5V gets 120 mA and 3V3 gets 80 mA,
// 200 mA in all, which keeps about 40 mA spare because Wi-Fi transmit peaks
// rise above the average. (The regulator isn't the limit: 4.6 V in, 1.3 V drop.)
// When the board is powered through the 5V pin instead, the loads on 5V share
// the external supply directly and that supply's own limit applies; the same
// figure is kept so the rail always carries a cautious budget.
const RAIL_5V_BUDGET: Figure = {
  value: 120,
  source: SCHEMATIC,
  estimate: true,
};
const USB_3V3_BUDGET: Figure = { value: 80, source: SCHEMATIC, estimate: true };

// Estimate. Off USB with 5 V fed into the 5V pin, the AMS1117-3.3 is the limit.
// It is rated "Output Current of 1A", but in SOT-223 it is limited by heat:
// "SOT-223 package ϕJA = 90°C/W", junction maximum 125 °C. Assuming 40 °C
// ambient and the worst case for the 5V pin's range: 6.0 V, the 4×AA alkaline
// pack, the highest catalog battery the pin accepts (2.7 V drop):
//   (125 − 40) °C / 90 °C/W = 0.94 W;  0.94 W / 2.7 V = 350 mA through it.
// Take off about 260 mA for the ESP32 transmitting (240 mA + 20 mA, above):
//   350 − 260 = 90 mA for external loads.
// A cleaner 5.0 V supply (1.7 V drop) would allow more.
const EXT_3V3_BUDGET: Figure = { value: 90, source: AMS1117, estimate: true };

// Feeding the 5V pin: the AMS1117 "dropout voltage … guaranteed maximum 1.3V",
// so 3.3 + 1.3 = 4.6 V is the least that still gives a full 3.3 V.
const RAIL_5V_MIN_IN: Figure = { value: 4.6, source: AMS1117 };
// Estimate. The user guide only says "5V and GND header pins". More voltage
// just heats the regulator: with about 260 mA for the ESP32 alone, 0.94 W
// (above) allows 0.94 / 0.26 = 3.6 V of drop, so 6.9 V in, with nothing else on
// 3V3. We use a cautious 6.0 V.
const RAIL_5V_MAX_IN: Figure = { value: 6, source: AMS1117, estimate: true };

const VOLTS_5V: Figure = { value: 5, source: GUIDE };
// "Operating voltage/Power supply: 3.0 ~ 3.6 V" (WROOM-32 datasheet). Feeding
// the 3V3 pin bypasses the regulator, so it must be in this range.
const VOLTS_3V3: Figure = { value: 3.3, source: WROOM };
const RAIL_3V3_MIN_IN: Figure = { value: 3.0, source: WROOM };
const RAIL_3V3_MAX_IN: Figure = { value: 3.6, source: WROOM };

// Estimate. The board's own draw when another supply feeds its 5V or 3V3 pin:
// "Transmit 802.11b … 240 mA" (datasheet Table 5-4, a 50% duty-cycle average
// of the RF transmit current) plus about 10 mA for the power LED and the rest
// of the board, rounded to 250 mA. Wi-Fi transmit peaks rise above this, so
// a supply that just covers it may still brown out.
const BOARD_DRAW: Figure = { value: 250, source: ESP32, estimate: true };

// Estimate. The board running a typical program with Wi-Fi on and nothing
// wired: "Receive 802.11b/g/n … 95 ~ 100 mA" (datasheet Table 5-4, the radio
// listening, which is where a connected sketch spends most of its time),
// taking the top, 100 mA, plus the same 10 mA for the power LED and the rest
// of the board as BOARD_DRAW:
//   100 + 10 = 110 mA.
// A sketch with the radio off draws less (Table 4-2 gives "Modem-sleep …
// 30 mA ~ 68 mA" at 240 MHz), so this errs high (rulings R57).
const BOARD_TYPICAL: Figure = { value: 110, source: ESP32, estimate: true };

// The AMS1117 makes the 3V3 rail from the 5V rail (schematic), linear. The
// 5V pin is fed from USB through the board's diode (schematic), and USB is
// not a pin, so the 5V pin has no `drawsFrom` (rulings R56).
const FROM_5V = { pins: ["5v"], converter: "linear" as const };

// "GPIO pins 34-39 are input-only. These pins do not feature an output driver
// or internal pull-up/pull-down circuitry" (datasheet v5.3, Appendix A.1,
// Table 6-1 note 2), so they get no `out` caps and `noInternalPull`. GPIO36
// and GPIO39 are printed SVP and SVN.
const INPUT_ONLY = new Set([34, 35, 36, 37, 38, 39]);
// ADC1 channels on the DevKitC headers (datasheet pin list: GPIO32–39). ADC2
// pins are left out because ADC2 can't be read while Wi-Fi is on.
const ADC1 = new Set([32, 33, 34, 35, 36, 39]);

// Header names as silkscreened on the V4 board (the schematic's nets are
// SENSOR_VP/SENSOR_VN, SD0–SD3 and TXD0/RXD0).
const LABELS: Record<number, string> = {
  1: "TX (GPIO1)",
  3: "RX (GPIO3)",
  36: "SVP (GPIO36)",
  39: "SVN (GPIO39)",
};

// Serial through the GPIO matrix (TRM chapter 6): "The GPIO Matrix is a
// full-switching matrix between the peripheral input/output signals and the
// pins. For input to the chip: Each of the 162 internal peripheral inputs can
// select any GPIO pin as the input source. For output from the chip: The
// output signal of each of the 34 GPIO pins can be from one of the 176
// peripheral output signals" (§6.1). Inputs come "from one of the 34 GPIOs
// (0-19, 21-23, 25-27, 32-39)" (§6.2.1); outputs go "to one of the 28 GPIOs
// (0-19, 21-23, 25-27, 32-33)" (§6.3.1). The UARTs are among those signals:
// "U0RXD_in … U0TXD_out", "U1RXD_in … U1TXD_out" and "U2RXD_in … U2TXD_out"
// (Table 6.9-1). So every GPIO on the headers can be a serial RX, and every
// one but the input-only GPIO34–39 a serial TX ("GPIO pins 34-39 are
// input-only", §6.1 and the datasheet). The flash pins and EN are reserved,
// so they get none. Strapping pins can be routed as on the chip; suggestions
// list them last (src/checks/rules/shared.ts).
const SERIAL: Capability[] = ["uart-tx", "uart-rx"];
const SERIAL_IN: Capability[] = ["uart-rx"];

// SPI is routed the same way, and decided the same way as serial (rulings
// R150). The datasheet's peripheral pin table gives "General Purpose SPI …
// HSPIQ_in/_out, HSPID_in/_out, HSPICLK_in/_out … VSPIQ_in/_out, VSPID_in/_out,
// VSPICLK_in/_out … Any GPIO Pins" (datasheet v5.3, §4.10, Table 4-6), and the
// TRM's matrix has "VSPICLK_in … VSPICLK_out_mux", "VSPIQ_in … VSPIQ_out",
// "VSPID_in … VSPID_out" (Table 6.9-1). The board drives MOSI (SPID) and SCK
// (SPICLK), so those go to the output-capable GPIOs; it reads MISO (SPIQ), so
// that goes to every header GPIO, GPIO34–39 included. The fixed pins are the
// Arduino core's defaults, "MOSI = 23; MISO = 19; SCK = 18" (pins_arduino.h),
// which are VSPI's own IO MUX pins: "GPIO18 … VSPICLK", "GPIO19 … VSPIQ",
// "GPIO23 … VSPID" (TRM, IO MUX table; datasheet: "For VSPI, the pins are
// multiplexed with GPIO5, GPIO18 ~ GPIO19, GPIO21 ~ GPIO23 via the IO MUX").
// Through the matrix "Input signals will be delayed by two clkapb clock
// cycles" (TRM §20.4.2), which only limits the top speed. GPIO1 and GPIO3
// (UART0, below) get no routable SPI either.
const SPI_ROUTED: Capability[] = ["spi-mosi", "spi-miso", "spi-sck"];
const SPI_ROUTED_IN: Capability[] = ["spi-miso"];
// GPIO1 and GPIO3 are UART0, wired to the board's USB-UART bridge
// (schematic: "TXD0" → R17 "0R" → the "CP2102N-A01-GQFN28"'s "RXD", and
// "RXD0" → R18 "0R" → its "TXD"). The bridge drives GPIO3 and listens on
// GPIO1, so they keep only their fixed direction and get no routable serial:
// a part's TX on TX (GPIO1) still warns.
const UART0 = new Set([1, 3]);

// Every pin that can output can also be a PWM pin: the LED PWM controller is
// routed to any output-capable GPIO through the GPIO matrix (datasheet §4.8.8).
// I²C and UART can be routed to any GPIO too, but sketches using the Arduino
// core's defaults ("SDA = 21; SCL = 22; TX = 1; RX = 3") need these pins, so
// only those carry the I²C/UART capability. Serial elsewhere is `routable`
// (above), so warnings accept it but suggest the defaults first; the default
// pins themselves carry only their fixed direction (UART0, above).
// Strapping pins 0, 2, 5, 12 and 15 are ordinary GPIOs here; GPIO12 pulled high
// at boot selects 1.8 V flash and stops the board booting.
function gpio(n: number, side: PinDef["side"]): PinDef {
  const caps: Capability[] = [];
  if (!INPUT_ONLY.has(n)) caps.push("out", "pwm");
  if (ADC1.has(n)) caps.push("analog");
  if (n === 21) caps.push("i2c-sda");
  if (n === 22) caps.push("i2c-scl");
  if (n === 1) caps.push("uart-tx");
  if (n === 3) caps.push("uart-rx");
  if (n === 23) caps.push("spi-mosi");
  if (n === 19) caps.push("spi-miso");
  if (n === 18) caps.push("spi-sck");
  return {
    id: `gpio${n}`,
    label: LABELS[n] ?? `IO${n}`,
    kind: "io",
    group: "gpio",
    side,
    caps,
    ...(UART0.has(n)
      ? {}
      : {
          routable: INPUT_ONLY.has(n)
            ? [...SERIAL_IN, ...SPI_ROUTED_IN]
            : [...SERIAL, ...SPI_ROUTED],
        }),
    logic: LOGIC,
    tolerant5V: false,
    maxCurrentMa: IO_MAX,
    ...(INPUT_ONLY.has(n) ? { noInternalPull: true } : {}),
  };
}

// "The pins D0, D1, D2, D3, CMD and CLK are used internally for communication
// between ESP32 and SPI flash memory … Avoid using these pins" (user guide).
function flash(n: number, name: string, side: PinDef["side"]): PinDef {
  return {
    id: `gpio${n}`,
    label: `${name} (GPIO${n})`,
    kind: "reserved",
    group: "flash",
    side,
  };
}

function ground(id: string, side: PinDef["side"]): PinDef {
  return { id, label: "GND", kind: "ground", group: "power", side };
}

// Pins in header order: J2 down the left side (pin 1 = 3V3 next to the EN
// button), J3 down the right side (pin 1 = GND), USB at the bottom.
function esp32Pins(s: SettingValues): PinDef[] {
  return [
    {
      id: "3v3",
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
    },
    { id: "en", label: "EN", kind: "reserved", group: "power", side: "left" },
    gpio(36, "left"),
    gpio(39, "left"),
    gpio(34, "left"),
    gpio(35, "left"),
    gpio(32, "left"),
    gpio(33, "left"),
    gpio(25, "left"),
    gpio(26, "left"),
    gpio(27, "left"),
    gpio(14, "left"),
    gpio(12, "left"),
    ground("gnd1", "left"),
    gpio(13, "left"),
    flash(9, "SD2", "left"),
    flash(10, "SD3", "left"),
    flash(11, "CMD", "left"),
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

    ground("gnd2", "right"),
    gpio(23, "right"),
    gpio(22, "right"),
    gpio(1, "right"),
    gpio(3, "right"),
    gpio(21, "right"),
    ground("gnd3", "right"),
    gpio(19, "right"),
    gpio(18, "right"),
    gpio(5, "right"),
    gpio(17, "right"),
    gpio(16, "right"),
    gpio(4, "right"),
    gpio(0, "right"),
    gpio(2, "right"),
    gpio(15, "right"),
    flash(8, "SD1", "right"),
    flash(7, "SD0", "right"),
    flash(6, "CLK", "right"),
  ];
}

export const esp32DevkitC: PartDef = {
  id: "esp32-devkitc",
  name: "ESP32 DevKitC",
  category: "Boards",
  description:
    "Espressif's ESP32-DevKitC V4 (the DevKitC-32E, with an ESP32-WROOM-32E module; the pins match the older WROOM-32 version), 3.3 V logic and a micro-USB port. Its pins are not 5 V tolerant.",
  keywords: [
    "esp32",
    "devkitc",
    "wroom",
    "esp32-wroom-32",
    "espressif",
    "wifi",
    "bluetooth",
    "microcontroller",
    "board",
  ],
  priceUsd: 10,
  priceCny: estimatedCny(10, "ESP32-DevKitC 开发板 乐鑫"),
  buy: searchBuy("ESP32-DevKitC 开发板 乐鑫"),
  sources: [GUIDE, SCHEMATIC, ESP32, WROOM, ARDUINO_PINS, AMS1117, TRM, DEVKITC_DXF],
  settings: [
    {
      id: "usb",
      label: "Powered by USB",
      type: "boolean",
      default: true,
      help: "Turn off when the board runs from a battery or regulator wired to its 5V or 3V3 pin.",
    },
  ],
  ties: [["gnd1", "gnd2", "gnd3"]],
  pins: esp32Pins,
  poweredBySetting: "usb",
  // "There are three mutually exclusive ways to provide power to the board: Micro
  // USB port, default power supply; 5V and GND header pins; 3V3 and GND header
  // pins. … The power supply must be provided using one and only one of the
  // options above, otherwise the board and/or the power supply source can be
  // damaged" (user guide, Power Supply Options).
  onePowerWay: { pins: ["5v", "3v3"], damage: true, source: GUIDE },
};
