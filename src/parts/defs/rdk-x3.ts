import { headerPins } from "../headers";
import { portLine } from "../ports";
import type { Capability, Figure, PartDef, PinDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// D-Robotics' own documentation. The resource centre
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK X3 readers to the
// rdk_x_doc site, which is built from these source files; that is where the
// quotes below were read. Quotes marked "X3 scope" come from the page's
// RDK X3 block (the pages show different text per board).
const DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const HW_INTRO = `${DOCS}/01_Quick_start/hardware_introduction/rdk_x3.md`;
const PIN_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/40pin_define.md`;
const PWM_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/pwm.md`;
const I2C_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/i2c.md`;
const UART_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/uart.md`;
const SPI_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/spi.md`;
const ACCESSORIES = `${DOCS}/07_Advanced_development/01_hardware_development/rdk_x3/accessory.md`;
const FAQ = `${DOCS}/08_FAQ/01_hardware_and_system.md`;
const PINCTRL_DOC = `${DOCS}/07_Advanced_development/02_linux_development/driver_development/driver_pinctrl_dev.md`;
// The "RDK X3 40Pin Pinout Diagram" on the 40-pin page (X3 scope): pin names
// ("CVM Function Name"), BCM numbers and chip pin numbers. The hardware
// introduction shows the same table (rdkx3_40pin_en.png).
const PINOUT =
  "https://rdk-doc.oss-cn-beijing.aliyuncs.com/doc/img/03_Basic_Application/01_40pin_user_sample/image/40pin_user_sample/image-20220828203147852.png";
// The board's public I/O schematic, its specification sheet and the camera
// adapter's sheet (all linked from the download page), and the chip's pin
// register workbook (linked from the pinctrl page).
const SCHEMATIC =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x3/RDK_X3_2.0_IO_Schematics.pdf";
const SPEC =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3.pdf";
const CAMERA_ADAPTER =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3/RDK%20X3%20Camera%20Adapter.pdf";
const PIN_REG =
  "https://archive.d-robotics.cc/downloads/en/datasheets/PL-2500-3-X3%20PIN%20SW%20Reg-V1.2.xls";
// D-Robotics publishes no price. Waveshare, which the X3 accessory list uses
// for its recommended power supply, sells the 2GB board alone (SKU 28550,
// Part No. "RDK X3 2GB", "2GB,the RDK X3 board only") at $44.99. The spec
// sheet lists "RDK X3 2G" as a part number.
const PRICE = "https://www.waveshare.com/rdk-x3.htm?sku=28550";

// "The RDK X3 development board provides a 40-pin header interface with IO
// signals using a 3.3V logic level design" (hardware introduction, X3 scope),
// and "the maximum withstand voltage is 3.46V" (40-pin page), so not 5 V
// tolerant.
const LOGIC: Figure = { value: 3.3, source: PIN_DOC };

// Estimate. No D-Robotics page gives a per-pin current limit. "Each pin on X3
// supports configuring the maximum output current" (pinctrl page), and the pin
// register workbook gives each pin's reset "PIN Driving selector (typical
// value)". Reading the header pins by their chip pin numbers (the pinout's
// "X3 Pin Number" column), the reset values run from 3 mA (the I2S pins:
// 7, 12, 35, 38 and 40, "0000: 3mA") to 24 mA. The lowest is used for every
// pin, as on the RDK X5.
const IO_MAX: Figure = { value: 3, source: PIN_REG, estimate: true };

// The 5V pins: the 40-pin page's pinout prints them VDD_5V, and the schematic
// puts header pins 2 and 4 on VDD_5V_IN. The board "requires the use of a
// power adapter supporting 5V/3A" (hardware introduction, X3 scope); the spec
// sheet gives "Power Input 5V/3A DC".
const VOLTS_5V: Figure = { value: 5, source: HW_INTRO };
// Estimate. No input range is given; we accept 5 V ± 5 %.
const RAIL_5V_MIN_IN: Figure = {
  value: 4.75,
  source: HW_INTRO,
  estimate: true,
};
const RAIL_5V_MAX_IN: Figure = {
  value: 5.25,
  source: HW_INTRO,
  estimate: true,
};

// "For the 40PIN interface on the RDK, the 3.3V output supports a maximum of
// 800mA, and the 5V output supports a maximum of 500mA" (40-pin page, written
// for all RDK boards). The hardware introduction's power table for the X3 alone
// gives "40Pin Interface | 1A @ 3.3V/1A @ 5V", as the most "a single
// interface" can give, less when several are in use; the schematic's 1 A
// polyfuse on the header's 3.3 V (F4, "1A_PTC") matches it. The two pages
// disagree; the lower figures are used, so warnings come early rather than
// late. The budgets are the same whether or not the board is on USB, so the
// pins don't depend on settings.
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
// Adapter: "requires the use of a power adapter supporting 5V/3A" (hardware
// introduction, X3 scope; the spec sheet: "Power Input 5V/3A DC"), 3,000 mA.
// The FAQ also gives a minimum, "At least 5V DC 2A", but the RDK X5 has no
// such figure, so the recommended rating is used for both boards.
// Budget: the header's 5V, 500 mA (40-pin page, RAIL_5V_BUDGET above):
//   3,000 − 500 = 2,500 mA for the board itself.
const BOARD_DRAW: Figure = { value: 2500, source: HW_INTRO, estimate: true };

// Estimate. No page for the RDK X3 prints a typical draw (the X5 Module's
// typical-scenario workbook has no X3 equivalent), so the worst-case estimate
// above is used as the typical: it errs high, which is the safe side for a
// runtime (rulings R60).
const BOARD_TYPICAL: Figure = { value: 2500, source: HW_INTRO, estimate: true };

// The 5V header pins (VDD_5V_IN) and the USB-C VBUS are both ways in to the
// board's 5 V (see portLines for why they are not tied). Loads on the 5V
// pins are listed under VBUS so that a USB-fed X3 still counts them, and the
// 3V3 header pins and the camera socket's 3V3 (VDD_3V3, made on the board)
// can come from either way in. The docs name no switching regulator, so the
// pass-through is linear, which reads high (rulings R60).
const FROM_VBUS = { pins: ["usb-vbus"], converter: "linear" as const };
const FROM_5V = {
  pins: ["pin2", "pin4", "usb-vbus"],
  converter: "linear" as const,
};

// The camera socket's two 3.3 V pins (21 and 23) are on VDD_3V3 (schematic).
const VOLTS_3V3_CAM: Figure = { value: 3.3, source: SCHEMATIC };
// Estimate. No D-Robotics page gives a budget for the camera socket. The
// hardware introduction's power table (X3 scope) gives "DSI Interface | 500mA
// @ 3.3V", a ribbon socket the X3 doesn't have ("This interface is not
// available"); the same 500 mA is assumed for the camera socket, as on the
// RDK X5.
const CAM_3V3_BUDGET: Figure = {
  value: 500,
  source: HW_INTRO,
  estimate: true,
};

// Header pin → the name D-Robotics prints for it (the pinout's "CVM Function
// Name" column), or a power/ground name for VDD_3V3, VDD_5V and GND. The
// schematic's header (J23) agrees: pins 2 and 4 on VDD_5V_IN, pins 1 and 17
// on VDD_3V3 through F4, and grounds at 6, 9, 14, 20, 25, 30, 34 and 39. The
// SPI page calls the bus on pins 19, 21, 23 and 24 "SPI2"; the pinout prints
// SPI1, which is what the labels show.
// prettier-ignore
const HEADER: string[] = [
  "3V3", "5V", "I2C0_SDA", "5V", "I2C0_SCL", "GND", "I2S0_MCLK", "UART_TXD", "GND", "UART_RXD", // pins 1–10
  "GPIO17", "I2S0_BCLK", "GPIO27", "GND", "GPIO22", "GPIO23", "3V3", "GPIO24", "SPI1_MOSI", "GND", // pins 11–20
  "SPI1_MISO", "GPIO25", "SPI1_SCLK", "SPI1_CSN", "GND", "GPIO7", "I2C3_SDA", "I2C3_SCL", "GPIO5", "GND", // pins 21–30
  "GPIO6", "PWM4", "PWM0", "GND", "I2S0_LRCK", "GPIO16", "GPIO26", "I2S1_SDIO", "GND", "I2S0_SDIO", // pins 31–40
];

// "RDK X3 supports 2 PWM channels, corresponding to pins 33 and 32 on the
// 40-pin header" (PWM page, X3 scope); the pinout prints them PWM0 and PWM4.
const PWM = new Set([32, 33]);

function caps(n: number): Capability[] {
  const c: Capability[] = ["out"];
  if (PWM.has(n)) c.push("pwm");
  // "By default, RDK X3 enables I2C0 on pin 40, with physical pin numbers 3
  // and 5" (I2C page, X3 scope). Pins 27 and 28 are printed I2C3_SDA/SCL, but
  // I2C3 isn't on by default, so they're left out (as the RDK X5 leaves out
  // PWM pins that are off by default).
  if (n === 3) c.push("i2c-sda");
  if (n === 5) c.push("i2c-scl");
  // "RDK X3 enables UART3 by default on the 40-pin connector, with physical
  // pin numbers 8 and 10" (UART page, X3 scope).
  if (n === 8) c.push("uart-tx");
  if (n === 10) c.push("uart-rx");
  // "The RDK X3 exposes the SPI2 bus of the Sunrise X3M chip on physical pins
  // 19, 21, 23, 24 of the 40-pin header, supporting one chip select" (SPI
  // page, X3 scope); the pinout prints it SPI1 and names each line: pin 19
  // "SPI1_MOSI … SPI1 MOSI Signal", pin 21 "SPI1_MISO … SPI1 MISO Signal",
  // pin 23 "SPI1_SCLK … SPI1 CLK Signal"; pin 24 is its chip select, an
  // ordinary output here. It is on as shipped: "The 40PIN pins will have
  // dedicated functions such as UART, SPI, I2C, and I2S enabled by default"
  // (40-pin page) (rulings R150).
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

// The "USB Type C power interface" (interface 1) and the "MIPI CSI camera
// interface" (interface 2), which has no silkscreen name in the board photo.
// The socket is a 24-pin FPC connector: "J34 | AFC01-S24FCA-00 | JUSHUO |
// MIPI CSI Connector" (hardware introduction, X3 scope), "FPC05_24P" (J706)
// in the 2.0 schematic. D-Robotics' X3 accessory list sells a "15pin to 24pin
// adapter" for Raspberry Pi–style cameras, and its camera adapter sheet shows
// a 24PIN and a 15PIN side. In the schematic the socket's pins are: 1 SDA,
// 2 SCL, 3, 6, 9, 11 and 20 ground, 4 standby, 5 reset, 7/8 clock lane,
// 10 MCLK, 12–19 four data lanes, 21 and 23 VDD_3V3, 22/24 a second clock
// lane (HOST2), and both mounting pads (25, 26) ground.
const PORTS: PortDef[] = [
  { id: "usb", label: "USB-C power", type: "usb-c" },
  { id: "cam", label: "MIPI CSI", type: "csi-24" },
  // "one HDMI display interface (Interface 9), supporting a maximum
  // resolution of 1080p" (HW_INTRO); the schematic's "HDMI_19plug type A".
  // No power line (R201).
  { id: "hdmi", label: "HDMI", type: "hdmi", video: "out" },
];

// The ports' power and ground lines, after the header so its pins keep their
// order. The schematic's "USB Type-C Power In 5V3A" block puts the VBUS pins
// on USB_5V, and the header's 5V pins are on VDD_5V_IN; the public schematic
// is the I/O page only and doesn't show what lies between them. The FAQ says
// only that "some versions of RDK X3 … can be powered via the 5V pin on the
// 40-pin GPIO". With no document showing one rail, VBUS is a separate input
// that powers the board (power-in, powersPart), with the 5V pins' input
// figures, and is not tied to them (unlike the RDK X5 and Pi 5). The camera
// socket's 3.3 V is VDD_3V3 before the header's fuse, so it is not tied to
// the header's 3V3 pins.
function portLines(): PinDef[] {
  const [usb, cam] = PORTS;
  return [
    portLine(usb.id, "vbus", "USB-C VBUS", "power-in", {
      minInVolts: RAIL_5V_MIN_IN,
      maxInVolts: RAIL_5V_MAX_IN,
      drawMa: BOARD_DRAW,
      typicalMa: BOARD_TYPICAL,
      powersPart: true,
    }),
    portLine(usb.id, "gnd", "USB-C GND", "ground"),
    portLine(cam.id, "3v3", `${cam.label} 3V3`, "power-out", {
      volts: VOLTS_3V3_CAM,
      maxCurrentMa: CAM_3V3_BUDGET,
      drawsFrom: FROM_5V,
    }),
    portLine(cam.id, "gnd", `${cam.label} GND`, "ground"),
  ];
}

export const rdkX3: PartDef = {
  id: "rdk-x3",
  name: "RDK X3",
  category: "Boards",
  description:
    "D-Robotics RDK X3 development board (2.0 hardware, Sunrise 3 chip; 2GB or 4GB) with its 40-pin header, its USB-C power port (5 V, 3 A adapter), its 24-pin MIPI CSI camera socket and its HDMI port. Its GPIO pins are 3.3 V and not 5 V tolerant. The price is the 2GB board.",
  keywords: [
    "d-robotics",
    "rdk",
    "rdk x3",
    "horizon",
    "x3",
    "sunrise",
    "sunrise 3",
    "gpio",
    "computer",
    "board",
  ],
  priceUsd: 45, // Waveshare, 2GB board only, $44.99 (see PRICE)
  priceCny: estimatedCny(45, "RDK X3 旭日X3派 2GB 开发板"),
  buy: searchBuy("RDK X3 旭日X3派 2GB 开发板"),
  sources: [
    HW_INTRO,
    PIN_DOC,
    PWM_DOC,
    I2C_DOC,
    UART_DOC,
    SPI_DOC,
    ACCESSORIES,
    FAQ,
    PINCTRL_DOC,
    PINOUT,
    SCHEMATIC,
    SPEC,
    CAMERA_ADAPTER,
    PIN_REG,
    PRICE,
  ],
  settings: [
    {
      id: "usb",
      label: "Powered by USB",
      type: "boolean",
      default: true,
      help: "On when the RDK X3 runs from its USB-C power supply. Turn off when it is powered through the 5V header pins.",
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
      "cam-gnd",
    ],
    ["pin2", "pin4"],
    ["pin1", "pin17"],
  ],
  pins: [...HEADER_PINS, ...portLines()],
  ports: PORTS,
  poweredBySetting: "usb",
};
