import { headerPins } from "../headers";
import { portLine } from "../ports";
import type { Capability, Figure, PartDef, PinDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// D-Robotics' own documentation. The resource centre
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK X5 readers to the
// rdk_x_doc site, which is built from these source files; that is where the
// quotes below were read. The older rdk_doc repository says the same.
const DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const HW_INTRO = `${DOCS}/01_Quick_start/hardware_introduction/rdk_x5.md`;
const PIN_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/40pin_define.md`;
const PWM_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/pwm.md`;
const I2C_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/i2c.md`;
const UART_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/uart.md`;
const SPI_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/spi.md`;
const POE_DOC = `${DOCS}/07_Advanced_development/01_hardware_development/rdk_x5/POE.md`;
const PINCTRL_DOC = `${DOCS}/07_Advanced_development/02_linux_development/driver_development_x5/driver_pinctrl_dev.md`;
// The "RDK X5 & RDK X5 Module" pinout image on the 40-pin page ("X5 MD 40Pin
// Function Mapping Table"): pin names, BCM numbers and alternate functions.
const PINOUT =
  "https://rdk-doc.oss-cn-beijing.aliyuncs.com/doc/img/03_Basic_Application/01_40pin_user_sample/image/40pin_user_sample/image-20251021194124.png";
// The board's public I/O schematic (linked from the hardware documentation
// page), the product manual, and the chip's pin register workbook (linked
// from the pinctrl page).
const SCHEMATIC =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x5/RDK_X5_IO_CONN_PUBLIC_V1.1.pdf";
const MANUAL =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x5/RDX%20X5.pdf";
const PIN_REG =
  "https://archive.d-robotics.cc/downloads/datasheets/X5%20PIN%20SW%20Reg-V1.1.xlsx";
// D-Robotics publishes no price. Waveshare, which D-Robotics' X5 accessory
// list uses for its recommended power supply, sells the 4GB board alone
// (SKU 28741, "RDK X5 4GB") at $138.99.
const PRICE = "https://www.waveshare.com/rdk-x5.htm?sku=28741";

// "The 40PIN interface on the RDK provides GPIOs with 3.3V logic signals, and
// the maximum withstand voltage is 3.46V" (40-pin page), so not 5 V tolerant.
const LOGIC: Figure = { value: 3.3, source: PIN_DOC };

// Estimate. No D-Robotics page gives a per-pin current limit. "Each pin on the
// X5 chip supports configuring the maximum output current" (pinctrl page), and
// the pin register workbook's "Description for GPIO App." sheet gives the
// typical current for each drive-strength setting. The header pins' reset
// setting is 0b0011 (UART1, UART2, UART7, I2C0, I2S1 data) or 0b0110 (SPI1,
// MCLK), and 0b0011 is "IOL … 9.4 mA" (low-level output current at
// VOL = 0.125 × VDDIO). The lower one is used for every pin.
const IO_MAX: Figure = { value: 9.4, source: PIN_REG, estimate: true };

// The 5V pins. "For the RDK X5, the required DC power is 5V (MAX 5.2V)", fed
// "to the 5V pin on the RDK X5's 40-pin header" (PoE page), and the USB-C
// input "requires a 5V/5A power adapter" (hardware introduction). The
// product manual's spec table says the same: "5V / 5A DC input via Type-C
// connector", and "Provides 5V and 3.3V output for external components".
const VOLTS_5V: Figure = { value: 5, source: HW_INTRO };
const RAIL_5V_MAX_IN: Figure = { value: 5.2, source: POE_DOC };
// Estimate. No minimum is given; we accept down to 5 V − 5 %.
const RAIL_5V_MIN_IN: Figure = {
  value: 4.75,
  source: HW_INTRO,
  estimate: true,
};

// "For the 40PIN interface on the RDK, the 3.3V output supports a maximum of
// 800mA, and the 5V output supports a maximum of 500mA. Under the above
// maximum output currents, the input adapter for the RDK must support a
// minimum load capacity of 25W" (40-pin page, written for all RDK boards: it
// is in the page's "Hardware Usage Instructions", outside its per-board
// blocks). The hardware introduction's power table for the X5 alone (X5
// scope) gives "40Pin Interface | 1A @ 3.3V/1A @ 5V" as the most "a single
// interface" can give, less when several are in use. The two pages disagree;
// the lower figures are used, so warnings come early rather than late. The
// budgets are the same whether or not the board is on USB, so the pins don't
// depend on settings.
const RAIL_5V_BUDGET: Figure = { value: 500, source: PIN_DOC };
const VOLTS_3V3: Figure = { value: 3.3, source: PIN_DOC };
const BUDGET_3V3: Figure = { value: 800, source: PIN_DOC };

// Estimate. No D-Robotics page gives the board's own current. Both RDK boards
// use one method: the maker's recommended adapter, less only the header's 5V
// budget. Loads on the 5V pins share the feed's net and are counted on it, so
// taking their budget out avoids counting them twice. The 3.3 V budgets are
// not taken out: Vizio doesn't count 3.3 V loads against the board's input,
// so they stay in the board's own draw. So do the outputs Vizio doesn't model
// (USB, and on the X5 CAN and DSI), so the figure errs high.
// Adapter: "It requires a **5V/5A** power adapter" (hardware introduction,
// X5 scope; the product manual: "5V / 5A DC input via Type-C connector"),
// 5,000 mA.
// Budget: the header's 5V, 500 mA (40-pin page, RAIL_5V_BUDGET above):
//   5,000 − 500 = 4,500 mA for the board itself.
const BOARD_DRAW: Figure = { value: 4500, source: HW_INTRO, estimate: true };

// D-Robotics' "RDK X5 Module Typical Scenario Power Consumption V1P0"
// workbook, linked from the RDK download page on archive.d-robotics.cc.
const MODULE_POWER =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x5_module/RDK%20X5%20Module%20Typical%20Scenario%20Power%20Consumption%20V1P0.xlsx";

// Estimate. No page for the RDK X5 board prints a typical draw. The workbook
// above is official but covers the X5 Module (104032, 4GB), not this board:
// its number is not a figure for the RDK X5 itself. It gives "Normal | Power@5V | 5.7W", measured with all
// eight CPU cores and the BPU at 80 % load, memory at full bandwidth and two
// 1080p30 cameras running. That is far heavier than a program with nothing
// wired, so it errs high; nothing lower is printed. At 5 V:
//   5.7 W / 5 V = 1,140 mA (rulings R60).
const BOARD_TYPICAL: Figure = {
  value: 1140,
  source: MODULE_POWER,
  estimate: true,
};

// The 5V header pins are tied to the USB-C VBUS (below), which feeds them.
// The 3V3 header pins and the camera sockets' VDD_CAM_3V3 are made on the
// board from that 5 V; the docs name a PMIC but no switching regulator, so
// the pass-through is linear, which reads high (rulings R60). The USB-C VBUS
// is where the board is fed from outside, so it has no `drawsFrom`
// (rulings R56).
const FROM_VBUS = { pins: ["usb-vbus"], converter: "linear" as const };
const FROM_5V = {
  pins: ["pin2", "pin4", "usb-vbus"],
  converter: "linear" as const,
};

// Camera socket pin 22 is VDD_CAM_3V3 on both sockets (schematic).
const VOLTS_3V3_CAM: Figure = { value: 3.3, source: SCHEMATIC };
// Estimate. No D-Robotics page gives a budget for the camera sockets' 3.3 V.
// The hardware introduction's power table gives the board's other 22-pin
// ribbon socket, the LCD (MIPI DSI) one, "500mA @ 3.3V"; the same is assumed
// for the two camera sockets together, which share one VDD_CAM_3V3 rail.
const CAM_3V3_BUDGET: Figure = {
  value: 500,
  source: HW_INTRO,
  estimate: true,
};

// Header pin → the name D-Robotics prints for it (the pinout's "CVM Func"
// column), or a power/ground name. The schematic's header (J9) agrees: pins 2
// and 4 on DCIN_USBC_40PIN_5V, pins 1 and 17 on VDD_3V3, and grounds at 6, 9,
// 14, 20, 25, 30, 34 and 39.
// prettier-ignore
const HEADER: string[] = [
  "3V3", "5V", "I2C5_SDA", "5V", "I2C5_SCL", "GND", "I2S1_MCLK", "UART_TXD", "GND", "UART_RXD", // pins 1–10
  "GPIO17", "I2S1_BCLK", "GPIO27", "GND", "GPIO22", "GPIO23", "3V3", "GPIO24", "SPI1_MOSI", "GND", // pins 11–20
  "SPI1_MISO", "GPIO25", "SPI1_SCLK", "SPI1_CSN1", "GND", "SPI1_CSN0", "I2C0_SDA", "I2C0_SCL", "GPIO5", "GND", // pins 21–30
  "GPIO6", "PWM6", "PWM7", "GND", "I2S1_LRCK", "GPIO16", "GPIO26", "I2S1_SDIN", "GND", "I2S1_SDOUT", // pins 31–40
];

// "RDK X5 supports four PWM groups, with two output channels per group"
// (PWM page): LSIO_PWM_OUT0–7 on pins 29, 31, 37, 18, 28, 27, 32 and 33.
// The PWM page lists OUT3 as "24", but the pinout and the schematic
// ("LSIO_SPI2_MOSI_PWM3" on pin 18) put it on pin 18, which is BCM GPIO24;
// pin 24 is SPI1_CSN1 with no PWM. Pins 27 and 28 can carry OUT4/5 too, but
// they are the I2C0 pins, so they're left out (as the Pi 5 leaves out its
// UART pins). "By default, PWM3 is enabled" (pins 32 and 33); the others are
// turned on in srpi-config.
const PWM = new Set([18, 29, 31, 32, 33, 37]);

function caps(n: number): Capability[] {
  const c: Capability[] = ["out"];
  if (PWM.has(n)) c.push("pwm");
  // "By default, RDK X5 enables I2C5 (physical pin numbers 3 and 5) and I2C0
  // (physical pin numbers 27 and 28)" (I2C page).
  if (n === 3 || n === 27) c.push("i2c-sda");
  if (n === 5 || n === 28) c.push("i2c-scl");
  // "RDK X5 enables UART1 by default on the 40pin connector, using physical
  // pins 8 and 10" (UART page).
  if (n === 8) c.push("uart-tx");
  if (n === 10) c.push("uart-rx");
  // "The RDK X5 exposes the chip SPI1 bus on the 40-pin header at physical
  // pins 19, 21, 23, 24, 26, supporting two chip selects" (SPI page), and the
  // pinout names each line: pin 19 "SPI1_MOSI … SPI1 MOSI Signal", pin 21
  // "SPI1_MISO … SPI1 MISO Signal", pin 23 "SPI1_SCLK … SPI1 SCLK Signal";
  // 24 and 26 are its chip selects (SSN1, SSN0), ordinary outputs here. It is
  // on as shipped: "The 40PIN pins will have dedicated functions such as UART,
  // SPI, I2C, and I2S enabled by default" (40-pin page). SPI2's alternate pins
  // (18, 37, 29) share the PWM pins ("spi2 | pwm0", 40-pin page) and are left
  // out (rulings R150).
  if (n === 19) c.push("spi-mosi");
  if (n === 21) c.push("spi-miso");
  if (n === 23) c.push("spi-sck");
  return c;
}

// Odd pins on the left, even pins on the right, pin 1 at the top, as on the
// pinout table.
const HEADER_PINS = headerPins({
  names: HEADER,
  power: {
    "5V": {
      kind: "power-rail",
      volts: VOLTS_5V,
      maxCurrentMa: RAIL_5V_BUDGET,
      minInVolts: RAIL_5V_MIN_IN,
      maxInVolts: RAIL_5V_MAX_IN,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      drawsFrom: FROM_VBUS,
      powersPart: true,
    },
    "3V3": {
      kind: "power-out",
      volts: VOLTS_3V3,
      maxCurrentMa: BUDGET_3V3,
      drawsFrom: FROM_5V,
    },
  },
  io: (n) => ({
    kind: "io",
    caps: caps(n),
    logic: LOGIC,
    tolerant5V: false,
    maxCurrentMa: IO_MAX,
  }),
});

// The USB-C power input ("Power Interface (USB Type C)", interface 1) and the
// "Dual MIPI Camera Ports" (interface 5), silkscreened CAM1 and CAM2 on the
// hardware introduction's board photo. "The camera module is connected to the
// development board via a 22-pin same-direction flexible cable", and the
// schematic's 22-pin sockets (J14, J15) have the same ground pins (1, 4, 7,
// 10, 13, 16, 19) and 3.3 V pin (22) as the Raspberry Pi 5's.
//
// The PoE header, for the RDK X5 PoE Module. The "Gigabit Ethernet Port with
// PoE" (interface 6): "The RJ45 connector on the RDK X5 has an integrated
// transformer that outputs AC power", and next to the Ethernet port is "a
// 4-pin header for AC power output", which "users should connect … to an
// external third-party PoE Hat" (PoE page). In the
// schematic it is J23, "HEADER_2X2P": pin 1 POE_AC1, pin 2 POE_AC0, pin 3
// POE_AC3 and pin 4 POE_AC2, wired straight to the RJ45's VCC1–VCC4 pins.
// Those carry the Ethernet pairs' PoE voltage before the module rectifies it,
// and only from a PoE switch; none of Vizio's line kinds describes that, so
// the port has no lines (the module is the power source, see
// rdk-x5-poe-module.ts). It comes last, so the other ports keep their places.
const PORTS: PortDef[] = [
  { id: "usb", label: "USB-C power", type: "usb-c" },
  { id: "cam1", label: "CAM1", type: "csi-22" },
  { id: "cam2", label: "CAM2", type: "csi-22" },
  { id: "poe", label: "PoE", type: "poe-header" },
  // "HDMI Display Interface", "a maximum resolution of 1080p" (HW_INTRO); the
  // schematic's "HDMI Type-A" receptacle. No power line (R201).
  { id: "hdmi", label: "HDMI", type: "hdmi", video: "out" },
];

// The ports' power and ground lines, after the header so its pins keep their
// order. In the schematic, the USB-C VBUS pins and header pins 2 and 4 are
// all on one net, DCIN_USBC_40PIN_5V, with nothing between them, so VBUS is
// a power-rail with the 5V pins' figures and tied to them (as on the Pi 5),
// not a separate power-in. Both camera sockets' pin 22 is VDD_CAM_3V3, a
// separate rail from the header's VDD_3V3, so the two are tied to each other
// only.
function portLines(): PinDef[] {
  const [usb, cam1, cam2] = PORTS;
  const camLines = (cam: PortDef) => [
    portLine(cam.id, "3v3", `${cam.label} 3V3`, "power-out", {
      volts: VOLTS_3V3_CAM,
      maxCurrentMa: CAM_3V3_BUDGET,
      drawsFrom: FROM_5V,
    }),
    portLine(cam.id, "gnd", `${cam.label} GND`, "ground"),
  ];
  return [
    portLine(usb.id, "vbus", "USB-C VBUS", "power-rail", {
      volts: VOLTS_5V,
      maxCurrentMa: RAIL_5V_BUDGET,
      minInVolts: RAIL_5V_MIN_IN,
      maxInVolts: RAIL_5V_MAX_IN,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      powersPart: true,
    }),
    portLine(usb.id, "gnd", "USB-C GND", "ground"),
    ...camLines(cam1),
    ...camLines(cam2),
  ];
}

export const rdkX5: PartDef = {
  id: "rdk-x5",
  name: "RDK X5",
  category: "Boards",
  description:
    "D-Robotics RDK X5 development board (Sunrise 5 chip; 4GB or 8GB) with its 40-pin header, its USB-C power port (5 V, 5 A adapter), its two 22-pin MIPI camera sockets (CAM1 and CAM2), its 4-pin PoE header and its HDMI port. Its GPIO pins are 3.3 V and not 5 V tolerant. The price is the 4GB board.",
  keywords: [
    "d-robotics",
    "rdk",
    "rdk x5",
    "horizon",
    "x5",
    "sunrise",
    "sunrise 5",
    "gpio",
    "computer",
    "board",
  ],
  priceUsd: 139, // Waveshare, 4GB board only, $138.99 (see PRICE)
  priceCny: estimatedCny(139, "RDK X5 旭日X5 4GB 开发板"),
  buy: searchBuy("RDK X5 旭日X5 4GB 开发板"),
  sources: [
    HW_INTRO,
    PIN_DOC,
    PWM_DOC,
    I2C_DOC,
    UART_DOC,
    SPI_DOC,
    POE_DOC,
    PINCTRL_DOC,
    PINOUT,
    SCHEMATIC,
    MANUAL,
    PIN_REG,
    MODULE_POWER,
    PRICE,
  ],
  settings: [
    {
      id: "usb",
      label: "Powered by USB",
      type: "boolean",
      default: true,
      help: "On when the RDK X5 runs from its USB-C power supply. Turn off when it is powered through the 5V header pins.",
    },
  ],
  // Each header tie starts with a header pin: warnings name a tie by its
  // first pin.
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
      "usb-gnd",
      "cam1-gnd",
      "cam2-gnd",
    ],
    ["pin2", "pin4", "usb-vbus"],
    ["pin1", "pin17"],
    ["cam1-3v3", "cam2-3v3"],
  ],
  pins: [...HEADER_PINS, ...portLines()],
  ports: PORTS,
  poweredBySetting: "usb",
};
