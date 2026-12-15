import { headerPins } from "../headers";
import { portLine } from "../ports";
import type {
  Capability,
  Figure,
  PartDef,
  PinDef,
  PortDef,
  SettingValues,
} from "../types";
import { estimatedCny, searchBuy } from "../shops";

// D-Robotics' own documentation. The resource centre
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK S100 readers to the
// rdk_s_doc site, which is built from these source files; that is where the
// quotes below were read. The older rdk_doc repository says the same.
const DOCS =
  "https://github.com/D-Robotics/rdk_s_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const HW_INTRO = `${DOCS}/01_Quick_start/01_hardware_introduction/01_rdk_s100/01_rdk_s100.md`;
const FAQ = `${DOCS}/01_Quick_start/01_hardware_introduction/01_rdk_s100/04_FAQ.md`;
const PIN_DOC = `${DOCS}/03_Basic_Application/03_40pin_user_guide/01_s100/01_40pin_define.md`;
const PWM_DOC = `${DOCS}/03_Basic_Application/03_40pin_user_guide/01_s100/03_pwm.md`;
const UART_DOC = `${DOCS}/03_Basic_Application/03_40pin_user_guide/01_s100/04_uart.md`;
const I2C_DOC = `${DOCS}/03_Basic_Application/03_40pin_user_guide/01_s100/05_i2c.md`;
const SPI_DOC = `${DOCS}/03_Basic_Application/03_40pin_user_guide/01_s100/06_spi.md`;
const MCU_DOCS = `${DOCS}/07_Advanced_development/05_mcu_development`;
const MCU_INFO = `${MCU_DOCS}/01_basic_information.md`;
const MCU_UART = `${MCU_DOCS}/04_mcu_uart.md`;
const MCU_PWM = `${MCU_DOCS}/05_mcu_pwm.md`;
const MCU_SPI = `${MCU_DOCS}/06_mcu_spi.md`;
// The "S100 RDK 40-Pin Function Comparison Table" on the 40-pin page: pin
// names ("CVM Function Name"), BCM numbers and alternate functions.
const PINOUT =
  "https://rdk-doc.oss-cn-beijing.aliyuncs.com/doc/img/01_Quick_start/image/hardware_interface/image-rdk_100_mainboard_40pin-en.png";
// The board's pin list ("Interface Definition"): one sheet per connector,
// with each pin's signal name, IO voltage, functions and direction. The
// hardware introduction links V1P1 (in Chinese); D-Robotics' English folder
// has the V1P0 translation. The two agree on the J22 and J24 sheets (V1P1
// changes only the M.2 Key E sheet). Quotes are from the English one.
const PINLIST =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_s100/rdk_s100/drobotics_rdk_s100_pinlist_v1p1_20261022.xlsx";
const PINLIST_EN =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_s100/rdk_s100/drobotics_rdk_s100_pinlist_v1p0-eng.xlsx";
// The board's datasheet (from the download page).
const DATASHEET =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_s100/rdk_s100/d_robotics_rdk_s100_board_en_v1_2.pdf";
// D-Robotics publishes no price. Waveshare, "the official distributor of
// D-Robotics RDK series", sells the "RDK S100 (80 TOPS)" kit (SKU 31641,
// with its power supply and case) at $599.99.
// Price rule (follow-ups spec), second branch: no listing sells the board
// without its supply. Waveshare's only options are the S100 and S100P kits,
// each with "Power supply (CN plug) × 1"; Switch Science sells the kits with
// a Japan-compliant adapter swapped in; LCSC's "RDK S100 12GB" says "90W
// power adapter included". So the S100 keeps the kit price, and the 12 V
// Power Supply, which comes in the kit, is $0 (dc-power-supply-12v.ts).
const PRICE = "https://www.waveshare.com/rdk-s100.htm?sku=31641";
// J1's connector, G-Switch DC-044B-D025 (Connector Models table), at LCSC:
// "Inside Contact Diameter 2.5mm, Outside Contact Diameter 6mm".
const JACK_PART =
  "https://lcsc.com/product-detail/DC-Power-Connectors_G-Switch-DC-044B-D025_C3001296.html";
// The S100 SIP (the module on the board) power workbook, linked from the
// hardware introduction's model table.
const SIP_POWER =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_s100/rdk_s100/S100_SIP_Typical_Scenario_Power_Consumption_V1P0_20251015-en.xlsx";

// "The RDKS100 provides a 40-pin header for user peripheral expansion, with
// digital I/O pins designed for 3.3V logic levels" (40-pin page), and the pin
// list gives every signal pin of the 40-pin and 16-pin headers "IO Voltage
// 3.3V". No page says they take 5 V, so they aren't 5 V tolerant.
const LOGIC: Figure = { value: 3.3, source: PIN_DOC };
const MCU_LOGIC: Figure = { value: 3.3, source: PINLIST_EN };

// No per-pin current is given. No D-Robotics page gives one, the S100's pin
// register data is only on the commercial FTP server, and ten of the header's
// GPIOs come from a separate GPIO expander chip ("U21") that no page names.
// So the io pins have no maxCurrentMa rather than a guessed one (ruling R10);
// a motor on a pin is still warned about, in general terms. The pinctrl
// page's debugfs example prints "output drive strength (1 mA)" for some
// header pins, but the same page sets drive strength as a register code
// ("drive-strength = <7>"), so that reading isn't used.

// The 40-pin header's power pins. The pin list gives pins 1 and 17
// "VDD_PERI_3V3 | POWER | 3.3V" and pins 2 and 4 "VDD_PERI2_5V | POWER | 5V",
// both "AO" (an output). The hardware introduction (Main Expansion Header,
// J24): "The maximum supply current for VDD_PERI_3V3 and VDD_PERI_5V is
// 1000mA each." That sentence names the 5 V rail VDD_PERI_5V, while the pin
// list and the pinout name the header's 5V pins VDD_PERI2_5V; the sentence is
// in the J24 (40-pin header) section, so its 1000 mA is used for pins 2 and 4.
// No other S100 page gives a header budget, so there is nothing lower to take
// (ruling R7). Both rails are off in light and deep sleep.
const VOLTS_5V: Figure = { value: 5, source: PINLIST_EN };
const BUDGET_5V: Figure = { value: 1000, source: HW_INTRO };
const VOLTS_3V3: Figure = { value: 3.3, source: PINLIST_EN };
const BUDGET_3V3: Figure = { value: 1000, source: HW_INTRO };

// The MCU header's power pins: "VDD_AON_PERI_MCU_3V3" (pin 1) and
// "VDD_AON_PERI_MCU_5V" (pin 2), both "AO". "The maximum supply currents for
// VDD_AON_PERI_MCU_3V3 and VDD_AON_PERI_MCU_5V are 300mA and 200mA
// respectively" (hardware introduction, MCU Expansion Header, J22). The pin
// list's "IO Voltage" column says 3.3V for pin 2 as well, but the rail is
// named 5V in both documents, so 5 V is used.
const VOLTS_MCU_3V3: Figure = { value: 3.3, source: PINLIST_EN };
const BUDGET_MCU_3V3: Figure = { value: 300, source: HW_INTRO };
const VOLTS_MCU_5V: Figure = { value: 5, source: HW_INTRO };
const BUDGET_MCU_5V: Figure = { value: 200, source: HW_INTRO };

// The DC input. "The S100 main board accepts 12~20V power input" (hardware
// introduction, DC Jack J1); "Exceeding 20V may damage the RDK S100
// development board; going below 12V may cause abnormal startup" (FAQ).
const VIN_MIN: Figure = { value: 12, source: HW_INTRO };
const VIN_MAX: Figure = { value: 20, source: FAQ };
// Estimate. No page gives the board's own current. "For typical scenarios, a
// 70W power supply (12V@5.5A) is recommended" (hardware introduction), and
// the datasheet gives the power input as "12–20V ≈ 5.5–7.5A". The current at
// the lowest input voltage, 5,500 mA, is taken as what the board and its
// peripherals may draw.
// The SIP power workbook gives "Power@5V | Normal | 20W" (S100E SIP; 25W for
// the S100P), but that is the module alone, before the board's converters,
// USB ports, headers and slots, so it isn't the board's draw.
const BOARD_DRAW: Figure = { value: 5500, source: HW_INTRO, estimate: true };

// Estimate. The SIP power workbook's "Normal" row, "Power@5V | S100E SIP
// 20W | S100P SIP 25W", is D-Robotics' typical-scenario figure, but it is
// measured with six A78 cores and the BPU at 80 % load, memory at full
// bandwidth and six cameras running, and it is the module alone. It is far
// heavier than a program with nothing wired, so it errs high, but nothing
// lower for the active board is printed ("Light sleep | 1W" is a sleep
// state). The larger, S100P, figure is taken so it covers both; at the
// lowest input voltage the board accepts, 12 V:
//   25 W / 12 V = 2,083 mA, rounded to 2,100 mA (rulings R60).
// The board's own converters, ports and slots are not in it, so the real
// board draws more than the module alone would; the worst case above stays
// the larger figure.
const BOARD_TYPICAL: Figure = {
  value: 2100,
  source: SIP_POWER,
  estimate: true,
};

// Every output is made from the DC input, by the DC pin or the jack (tied).
// The docs name no regulator type, so each pass-through is linear, which
// reads high (rulings R60).
const FROM_DC = { pins: ["dc-in", "jack-vplus"], converter: "linear" as const };

// Header pin → the name D-Robotics prints for it (the pinout's "CVM Function
// Name"), less the "_3V3" every signal name ends in (Vizio shows the level
// separately), or a power/ground name. The pinout prints pins 1 and 17
// "VDD_40PIN_3V3" (the pin list's VDD_PERI_3V3), pins 2 and 4 "VDD_PERI2_5V",
// and pin 12 "PCM0_BCLk_3V3"; the pin list has "PCM0_BCLK_3V3". The pin list
// agrees with every other name, except that it spells pin 35 "PCM0_FYSNC_3V3"
// where the pinout has "PCM0_FSYNC_3V3".
// prettier-ignore
const HEADER: string[] = [
  "3V3", "5V", "I2C5_SDA", "5V", "I2C5_SCL", "GND", "PCM0_MCLK", "UART2_TX", "GND", "UART2_RX", // pins 1–10
  "40PIN_GPIO0", "PCM0_BCLK", "40PIN_GPIO1", "GND", "40PIN_GPIO2", "40PIN_GPIO6", "3V3", "40PIN_GPIO7", "SPI0_MOSI", "GND", // pins 11–20
  "SPI0_MISO", "40PIN_GPIO8", "SPI0_CLK", "SPI0_CS0", "GND", "SPI0_CS1", "I2C4_SDA", "I2C4_SCL", "40PIN_GPIO3", "GND", // pins 21–30
  "40PIN_GPIO4", "GPIO_CAM_5", "GPIO_CAM_4", "GND", "PCM0_FSYNC", "40PIN_GPIO9", "40PIN_GPIO5", "PCM0_DATA0", "GND", "PCM0_DATA1", // pins 31–40
];

// "The RDK S100 40-pin hardware supports two LPWM channels" and "Pins
// supporting PWM: 32 and 33" (PWM page).
const PWM = new Set([32, 33]);

// The SW6 DIP switch has two levers, and each one decides which pins are
// connected. The lever's position is a setting; the pins it leaves unconnected
// are "reserved", labelled "(pin N, off)" (rulings R9 and R12), and wiring to
// them is warned about.
//
// The "40PIN" lever. "I2C5 and UART2 interface pins are multiplexed on the
// 40-Pin header … which can be switched via the SW6 DIP switch": "1 | Pins 3
// and 5 on 40-Pin are active, for I2C5" and "0 | Pins 8 and 10 on 40-Pin are
// active, for UART2" (hardware introduction, Function Selection SW6); the
// switch photo says "Slide left to connect I2C5, Slide right to connect UART2,
// 40pin internal switching" (I2C and UART pages). The pin list shows one pair
// of chip pins: pins 3 and 8 are both GPIO_PERI[16], pins 5 and 10 both
// GPIO_PERI[15]. The lever only routes those chip pins; the device tree picks
// whether they run as I2C5 or UART2. As shipped it is on I2C5: "By default,
// the RDX S100 enables I2C5 (physical pins 3 and 5)" (I2C page), while UART2
// "is disabled by default" and "After toggling the DIP switch, you also need
// to modify the device tree file" (UART page).
//
// The "PCM0" lever. "The 40-Pin (J24) and M.2 KEY E connector (J17) share the
// PCM0 interface, which can be switched via the SW6 DIP switch", "PCM0 | PCM0
// used for M.2 E Key | PCM0 used for 40PIN" (hardware introduction); the
// photo says "Slide left PCM0 to connect WiFi module, Slide right PCM0 to
// connect 40pin". The pin list's J17 sheet carries PCM0_BCLK, FSYNC, DATA0
// and DATA1, which are header pins 12, 35, 38 and 40. Pin 7 (PCM0_MCLK) has
// no J17 counterpart, so as far as the documents show it isn't behind the
// lever and stays a GPIO. As shipped it is taken to be on the Wi-Fi slot
// (inferred): "For PCM0, if you do not need the Bluetooth audio function of
// the Wi-Fi module, you can default to switching the DIP switch to the right"
// (hardware introduction), and the switch photo shows both levers on the left.
type Sw = "i2c" | "uart";
type Pcm = "wifi" | "header";
type Levers = { sw: Sw; pcm: Pcm };
// Header pin → the lever position that connects it.
const SWITCHED: Record<number, Partial<Levers>> = {
  3: { sw: "i2c" },
  5: { sw: "i2c" },
  8: { sw: "uart" },
  10: { sw: "uart" },
  12: { pcm: "header" },
  35: { pcm: "header" },
  38: { pcm: "header" },
  40: { pcm: "header" },
};

function connected(n: number, levers: Levers): boolean {
  const need = SWITCHED[n];
  if (!need) return true;
  return (
    (need.sw === undefined || need.sw === levers.sw) &&
    (need.pcm === undefined || need.pcm === levers.pcm)
  );
}

function caps(n: number): Capability[] {
  const c: Capability[] = ["out"];
  if (PWM.has(n)) c.push("pwm");
  // "By default, the RDX S100 enables I2C5 (physical pins 3 and 5) and I2C4
  // (physical pins 27 and 28) on the 40-pin header" (I2C page). I2C4 is
  // shared with the board's M.2 Key M slot, RTC (0x32) and fan controller
  // (0x2F) (hardware introduction).
  if (n === 3 || n === 27) c.push("i2c-sda");
  if (n === 5 || n === 28) c.push("i2c-scl");
  // "The RDK S100 supports UART2 on the 40-pin header … The physical pin
  // numbers are 8 and 10" (UART page), with the switch on UART2.
  if (n === 8) c.push("uart-tx");
  if (n === 10) c.push("uart-rx");
  // "The RDK S100 exposes the SPI0 bus on physical pins 19, 21, 23, 24, 26 of
  // the 40PIN header, supporting two chip selects" (SPI page). The pin list
  // names each line ("19 | SPI0_MOSI_3V3 | SPI interface | … SPI0_MOSI", "21
  // | SPI0_MISO_3V3 | SPI interface | … SPI0_MISO", "23 | SPI0_CLK_3V3 | SPI
  // interface | … SPI0_CLK"), as the pinout does ("SPI0 MOSI Signal", "SPI0
  // MISO Signal", "SPI0 CLk Signal"); 24 and 26 are its chip selects,
  // ordinary outputs here. SW6 doesn't switch these pins (rulings R150).
  if (n === 19) c.push("spi-mosi");
  if (n === 21) c.push("spi-miso");
  if (n === 23) c.push("spi-sck");
  return c;
}

// Odd pins on the left, even pins on the right, pin 1 at the top, as on the
// pinout table.
function header(levers: Levers): PinDef[] {
  return headerPins({
    names: HEADER,
    // The board runs only from its DC input, so the header's 5V and 3V3 are
    // outputs of rails it makes itself.
    power: {
      "5V": {
        kind: "power-out",
        volts: VOLTS_5V,
        maxCurrentMa: BUDGET_5V,
        drawsFrom: FROM_DC,
      },
      "3V3": {
        kind: "power-out",
        volts: VOLTS_3V3,
        maxCurrentMa: BUDGET_3V3,
        drawsFrom: FROM_DC,
      },
    },
    // SW6 switches only signal pins. A pin it leaves unconnected is reserved;
    // the warning on it says why.
    io: (n, name) =>
      connected(n, levers)
        ? { kind: "io", caps: caps(n), logic: LOGIC, tolerant5V: false }
        : { kind: "reserved", label: `${name} (pin ${n}, off)` },
  });
}

// MCU header pin → its "Signal Name" in the pin list's "J22 MCU 16-PIN"
// sheet, less the "_3V3" suffix, or a power/ground name. These pins belong to
// the S100's real-time MCU domain (Cortex-R52+, programmed with the MCU SDK),
// not to Linux.
// prettier-ignore
const MCU_HEADER: string[] = [
  "3V3", "5V", "GND", "GND", "I2C9_SDA", "GND", "I2C9_SCL", "SPI3_MISO", // pins 1–8
  "GPIO_MCU_37", "SPI3_MOSI", "GPIO_MCU_36", "SPI3_SCLK", "UART5_TXD", "SPI3_CSN0", "UART5_RXD", "SPI3_CSN1", // pins 9–16
];

function mcuCaps(n: number): Capability[] {
  const c: Capability[] = ["out"];
  // "pwm6 | Mainboard MCU expansion Header" and "pwm7 | Mainboard MCU
  // expansion Header" (MCU PWM page); the pin list gives pin 9
  // (GPIO_MCU_37) "PWM7_IO" and pin 11 (GPIO_MCU_36) "PWM6_IO".
  if (n === 9 || n === 11) c.push("pwm");
  // I2C9 on pins 5 and 7, "configured with equivalent 3.2K pull-up resistors
  // on the motherboard" (hardware introduction); MCU1, the MCU core left for
  // users, runs "i2c8, i2c9" (MCU basic information).
  if (n === 5) c.push("i2c-sda");
  if (n === 7) c.push("i2c-scl");
  // "The S100 development board exposes Uart5 for user development and
  // learning. The PIN is located at the MCU Expansion Header(J22)" (MCU UART
  // page): pin 13 UART5_TXD, pin 15 UART5_RXD.
  if (n === 13) c.push("uart-tx");
  if (n === 15) c.push("uart-rx");
  // SPI3, for the MCU: the pin list's J22 sheet gives "8 | SPI3_MISO_3V3 | SPI
  // interface | 3.3V | SPI3_MISO", "10 | SPI3_MOSI_3V3 | SPI interface | 3.3V |
  // SPI3_MOSI" and "12 | SPI3_SCLK_3V3 | SPI interface | 3.3V | SPI3_SCLK";
  // the MCU SPI page tests it there ("Take SPI3 as an example, short the MISO
  // and MOSI pins of SPI3"). Pins 14 and 16 are its chip selects (rulings
  // R150).
  if (n === 10) c.push("spi-mosi");
  if (n === 8) c.push("spi-miso");
  if (n === 12) c.push("spi-sck");
  return c;
}

// Odd pins on the left, even on the right, as on the pin list. Group "mcu"
// sorts the whole header after the 40-pin one on each side (the box orders
// pins by group), so the two headers read as two blocks, and the labels'
// "(MCU N)" tells them apart.
const MCU_PINS = headerPins({
  names: MCU_HEADER,
  idPrefix: "mcu",
  labelPrefix: "MCU",
  group: "mcu",
  power: {
    "5V": {
      kind: "power-out",
      volts: VOLTS_MCU_5V,
      maxCurrentMa: BUDGET_MCU_5V,
      drawsFrom: FROM_DC,
    },
    "3V3": {
      kind: "power-out",
      volts: VOLTS_MCU_3V3,
      maxCurrentMa: BUDGET_MCU_3V3,
      drawsFrom: FROM_DC,
    },
  },
  io: (n) => ({
    kind: "io",
    caps: mcuCaps(n),
    logic: MCU_LOGIC,
    tolerant5V: false,
  }),
});

// The DC jack (J1, "DC-044B-D025") as a pin pair on top, "DC+" and "DC−" to
// fit the top edge's 20 px label columns. Designs saved before the jack was a
// port wire a supply to these pins, so they stay, with the same ids. The
// USB-C (J16) "is only used for flashing and debugging" (hardware
// introduction); its VBUS only feeds the debug chips (pin list, "J16
// Type-C"), so it isn't a power input or a port.
function dcPins(): PinDef[] {
  return [
    {
      id: "dc-in",
      label: "DC+",
      kind: "power-in",
      group: "power",
      side: "top",
      minInVolts: VIN_MIN,
      maxInVolts: VIN_MAX,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      powersPart: true,
    },
    {
      id: "dc-gnd",
      label: "DC−",
      kind: "ground",
      group: "power",
      side: "top",
    },
  ];
}

// The same jack as a port, so a supply's lead plugs into it. "You can use an
// adapter with an inner diameter of 2.5mm and an outer diameter of 6mm to
// power the S100 system" (hardware introduction, DC Jack J1; Waveshare's
// listing says the same). The datasheet's spec table says only "5.5mm DC
// Power Jack". The connector itself settles it: J1 is G-Switch DC-044B-D025
// (hardware introduction, Connector Models), and its listing (LCSC C3001296)
// gives "Inside Contact Diameter 2.5mm, Outside Contact Diameter 6mm". So
// 6.0 × 2.5 mm is used. Its lines are tied
// to DC+ and DC−. An empty jack's lines carry nothing (nets.ts), so a design
// that wires a supply to DC+ and DC− is unchanged.
const JACK: PortDef = { id: "jack", label: "DC jack", type: "dc-6025" };
// "Display | 1 x HDMI Type-A port, up to 2560x1440@60Hz" and "HDMI Interface
// (J21)" (HW_INTRO). No power line (R201).
const HDMI: PortDef = { id: "hdmi", label: "HDMI", type: "hdmi", video: "out" };
const JACK_PINS: PinDef[] = [
  portLine(JACK.id, "vplus", `${JACK.label} +`, "power-in", {
    minInVolts: VIN_MIN,
    maxInVolts: VIN_MAX,
    drawMa: BOARD_DRAW,
    typicalMa: BOARD_TYPICAL,
    powersPart: true,
  }),
  portLine(JACK.id, "gnd", `${JACK.label} −`, "ground"),
];

// The camera expansion connector (J25), "a 100-pin expansion interface"
// (hardware introduction, Camera Expansion Connector J25; Connector Models:
// Amphenol 10165431-310000LF). It carries "Power signals: VDD_PERI_3V3,
// VDD_PERI_12V, VDDIO_TOP_1V8" and "The maximum supply current for the 3.3V
// power supply is 1700mA, and the maximum supply current for the 12V power
// supply is 800mA"; the three rails are off in light and deep sleep. The
// RDK S100 Camera Expansion Board is the only part that plugs in, mounted
// straight on it. Its 3.3 V and 12 V are outputs with those budgets.
// VDDIO_TOP_1V8 ("The maximum supply current for VDDIO_TOP_1V8 is 50mA, only
// for low-power applications such as level shifting") feeds only the camera
// board's level shifters, so it isn't a line. The camera board's own document
// caps the 12 V it passes on to its GMSL cameras at 700 mA, below these
// 800 mA (rdk-s100-camera-board.ts).
const J25: PortDef = {
  id: "j25",
  label: "Camera connector (J25)",
  type: "s100-camera-b2b",
};
const J25_PINS: PinDef[] = [
  portLine(J25.id, "3v3", "J25 3V3", "power-out", {
    volts: { value: 3.3, source: HW_INTRO },
    maxCurrentMa: { value: 1700, source: HW_INTRO },
    drawsFrom: FROM_DC,
  }),
  portLine(J25.id, "12v", "J25 12V", "power-out", {
    volts: { value: 12, source: HW_INTRO },
    maxCurrentMa: { value: 800, source: HW_INTRO },
    drawsFrom: FROM_DC,
  }),
  portLine(J25.id, "gnd", "J25 GND", "ground"),
];

export const rdkS100: PartDef = {
  id: "rdk-s100",
  name: "RDK S100",
  category: "Boards",
  description:
    "D-Robotics RDK S100 developer kit (S100 chip; the 80 TOPS, 12GB board, or the S100P with 24GB, which has the same headers) with its 40-pin main header, its 16-pin MCU header (pins of the real-time MCU domain), its 12–20 V DC input, a 6.0 × 2.5 mm DC jack, its camera expansion connector (J25), which takes the RDK S100 Camera Expansion Board, and its HDMI port (J21). All header signals are 3.3 V and not 5 V tolerant. The price is the 80 TOPS kit with its power supply, the 12 V Power Supply.",
  keywords: [
    "d-robotics",
    "rdk",
    "rdk s100",
    "horizon",
    "s100",
    "s100p",
    "mcu",
    "cortex-r52",
    "real-time",
    "gpio",
    "computer",
    "board",
  ],
  priceUsd: 600, // Waveshare, RDK S100 (80 TOPS) kit, $599.99 (see PRICE)
  priceCny: estimatedCny(600, "RDK S100 80TOPS 开发套件"),
  buy: searchBuy("RDK S100 80TOPS 开发套件"),
  sources: [
    HW_INTRO,
    FAQ,
    PIN_DOC,
    PWM_DOC,
    UART_DOC,
    I2C_DOC,
    SPI_DOC,
    MCU_INFO,
    MCU_UART,
    MCU_PWM,
    MCU_SPI,
    PINOUT,
    PINLIST,
    PINLIST_EN,
    DATASHEET,
    SIP_POWER,
    PRICE,
    JACK_PART,
  ],
  settings: [
    {
      id: "sw",
      label: "40PIN switch (SW6)",
      type: "choice",
      default: "i2c",
      options: [
        { value: "i2c", label: "I2C5 on pins 3 and 5" },
        { value: "uart", label: "UART2 on pins 8 and 10" },
      ],
      help: "The 40PIN position of the SW6 DIP switch. Left (as shipped) connects I2C5 to pins 3 and 5; right connects UART2 to pins 8 and 10, which also needs UART2 turned on in the device tree. The other pair is then not connected.",
    },
    {
      id: "pcm",
      label: "PCM0 switch (SW6)",
      type: "choice",
      default: "wifi",
      options: [
        { value: "wifi", label: "M.2 E Key (Wi-Fi module)" },
        { value: "header", label: "40PIN (pins 12, 35, 38, 40)" },
      ],
      help: "The PCM0 position of the SW6 DIP switch. Left (taken as shipped) gives PCM0 to the Wi-Fi module's Bluetooth audio; right connects it to header pins 12, 35, 38 and 40, which are otherwise not connected.",
    },
    {
      id: "supply",
      label: "Powered by its own supply",
      type: "boolean",
      default: true,
      help: "On when the RDK S100 runs from its own 12–20 V DC adapter that isn't in this design. Turn off when a supply in this design feeds its DC jack, or its DC+ and DC− pins.",
    },
  ],
  // Each tie starts with a main header pin, or DC+: warnings name a tie by
  // its first pin. The 40-pin and 16-pin headers' power pins are separate
  // rails with their own budgets, so they aren't tied to each other, nor to
  // J25's. The jack's lines are tied to DC+ and DC−.
  ties: [
    [
      "pin6",
      "pin9",
      "pin14",
      "pin20",
      "pin25",
      "pin30",
      "pin34",
      "pin39",
      "mcu3",
      "mcu4",
      "mcu6",
      "dc-gnd",
      "jack-gnd",
      "j25-gnd",
    ],
    ["pin2", "pin4"],
    ["pin1", "pin17"],
    ["dc-in", "jack-vplus"],
  ],
  pins: (s: SettingValues) => [
    ...header({
      sw: s.sw === "uart" ? "uart" : "i2c",
      pcm: s.pcm === "header" ? "header" : "wifi",
    }),
    ...MCU_PINS,
    ...dcPins(),
    ...JACK_PINS,
    ...J25_PINS,
  ],
  ports: [JACK, J25, HDMI],
  poweredBySetting: "supply",
};
