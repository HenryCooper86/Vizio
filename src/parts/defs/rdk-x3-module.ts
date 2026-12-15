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
// (developer.d-robotics.cc/rdk_doc_center/en) sends RDK X3 readers to the
// rdk_x_doc site, which is built from these source files; that is where the
// quotes below were read. The hardware introduction shows different text per
// board; quotes from it here are from its "RDK X3 Module" blocks. The I2C,
// UART and PWM pages scope their RDK X3 text to "RDK-X3", which the site's
// DocScope component reads as the whole RDK X3 series, the Module included.
const DOCS =
  "https://github.com/D-Robotics/rdk_x_doc/blob/main/i18n/en/docusaurus-plugin-content-docs/current";
const HW_INTRO = `${DOCS}/01_Quick_start/hardware_introduction/rdk_x3.md`;
const MODULE_DIR = `${DOCS}/07_Advanced_development/01_hardware_development/rdk_x3_module`;
const IFACE_DOC = `${MODULE_DIR}/interface.md`;
const HW_DOCS = `${MODULE_DIR}/hardware.md`;
const ACCESSORIES = `${MODULE_DIR}/accessory.md`;
const PIN_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/40pin_define.md`;
const PWM_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/pwm.md`;
const I2C_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/i2c.md`;
const UART_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/uart.md`;
const SPI_DOC = `${DOCS}/03_Basic_Application/01_40pin_user_sample/spi.md`;
const PINCTRL_DOC = `${DOCS}/07_Advanced_development/02_linux_development/driver_development/driver_pinctrl_dev.md`;
// The "X3 CM 40Pin Pinout Diagram" on the interface page (the 40-pin page's
// RDK X3 Module block shows the same image under another name): pin names
// ("CVM Function Name"), BCM numbers and chip pin numbers.
const PINOUT =
  "https://rdk-doc.oss-cn-beijing.aliyuncs.com/doc/img/07_Advanced_development/01_hardware_development/rdk_x3_module/image/rdk_x3_module/image-40pin-header.png";
// From the hardware documents page: the carrier board's product brief (its
// connector pin tables), the module's product brief, and the reference
// design, whose RDK_X3_Module_Carrier_Board_1_b_Schematics.pdf is the
// carrier's schematic and RDK_X3_Module_Carrier_Board_1_b_BOM.xlsx its parts
// list.
const CARRIER_BRIEF =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x3_module/RDK_X3_Module_Carrier_Board_Product_Brief.pdf";
const MODULE_BRIEF =
  "https://archive.d-robotics.cc/downloads/hardware/rdk_x3_module/RDK_X3_Module_Product_Brief.pdf";
const REF_DESIGN =
  "https://archive.d-robotics.cc/downloads/en/hardware/rdk_x3_module/Reference_Design.zip";
// The Sunrise 3 chip's pin register workbook (linked from the pinctrl page).
const PIN_REG =
  "https://archive.d-robotics.cc/downloads/en/datasheets/PL-2500-3-X3%20PIN%20SW%20Reg-V1.2.xls";
// D-Robotics publishes no price. Waveshare, which D-Robotics' X3 Module parts
// list (ACCESSORIES) uses for its 12V/2A power supply, sells the module and
// the carrier separately: the cheapest module in stock, "RDK X3 MD 102032"
// (SKU 24839, with wireless, 2GB, 32GB eMMC), at $99.99, and the "RDK X3 MD
// Carrier Board" (SKU 25640; "the RDK X3 Module is NOT included") at $37.99.
const PRICE_MODULE = "https://www.waveshare.com/rdk-x3-md.htm?sku=24839";
const PRICE_CARRIER = "https://www.waveshare.com/rdk-x3-md-carrier-board.htm";

// "The RDK X3 Module carrier board provides a set of 40-pin header interfaces
// (Interface 9), and the interface voltage level is determined by the IO level
// switching header (Interface 14), supporting both 1.8V and 3.3V modes", and
// "By default, the RDK X3 Module core module firmware and carrier board
// voltage configuration are set to 3.3V" (hardware introduction, interface
// page). The module brief gives each header GPIO as "typically a 3.3V signal,
// but can be a 1.8V signal by connecting GPIO_VREF to 1.8V". "The maximum
// withstand voltage is 3.46V" (40-pin page), so not 5 V tolerant either way.
const LOGIC: Record<string, Figure> = {
  "3.3": { value: 3.3, source: IFACE_DOC },
  "1.8": { value: 1.8, source: IFACE_DOC },
};

// Estimate. No D-Robotics page gives a per-pin current limit. The module
// carries the same Sunrise 3 chip as the RDK X3, and the pinout's "X3 Pin
// Number" column gives the same chip pins for each header pin. The chip's pin
// register workbook gives each pin's reset "PIN Driving selector (typical
// value)"; the lowest among the header pins is 3 mA (the I2S pins: 7, 12, 35,
// 38 and 40), which is used for every pin, as on the RDK X3.
const IO_MAX: Figure = { value: 3, source: PIN_REG, estimate: true };

// The header's power pins. The carrier brief's 40-pin table gives pin 1 and
// 17 "VDD3V3 | 电源 3.3V 输出" (3.3 V power output) and pins 2 and 4 "VDD5V |
// 电源 5V 输出" (5 V power output). Budgets: "For the 40PIN interface on the
// RDK, the 3.3V output supports a maximum of 800mA, and the 5V output
// supports a maximum of 500mA" (40-pin page, for all RDK boards); the
// hardware introduction's power table for the X3 Module gives "40Pin
// Interface | 1A @ 3.3V/1A @ 5V" (the most "a single interface" can give).
// The two disagree; the lower pair is used (ruling R7), as on the RDK X3. The
// schematic's 1 A polyfuse on the header's 3.3 V (F4, "1A_PTC") matches the
// higher one.
const VOLTS_5V: Figure = { value: 5, source: CARRIER_BRIEF };
const BUDGET_5V: Figure = { value: 500, source: PIN_DOC };
const VOLTS_3V3: Figure = { value: 3.3, source: CARRIER_BRIEF };
const BUDGET_3V3: Figure = { value: 800, source: PIN_DOC };

// The DC input. "The RDK X3 Module carrier board is powered via the DC
// interface, and it is recommended to use the recommended 12V/2A adapter"
// (hardware introduction); the carrier brief's power interface table gives
// "1 | 12V | 电源输入 | 12V / 2A 输入" (power input, 12 V / 2 A input) and
// "2 | GND". No input range is published. The carrier brief, the schematic,
// its parts list, the interface page and the FAQ give only 12 V; the "RDK X3
// MD" sheet ("Power Input 5V/3A DC") and the module design guide give only
// the module's own 5 V input. The schematic's "12V PLUG_IN 2.5A" page feeds
// three buck converters each marked "3A continuous current/4V-24V", but that
// is the converters' range, not the board's.
// Estimate: 12 V ± 5 %, as the RDK X3 takes 5 V ± 5 %.
const VIN_MIN: Figure = { value: 11.4, source: CARRIER_BRIEF, estimate: true };
const VIN_MAX: Figure = { value: 12.6, source: CARRIER_BRIEF, estimate: true };
// Estimate. No page gives the board's own current. The carrier's rated input
// ("12V / 2A 输入") is taken as what the module and carrier may draw: about
// 2,000 mA at 12 V.
const BOARD_DRAW: Figure = {
  value: 2000,
  source: CARRIER_BRIEF,
  estimate: true,
};

// The core module's own 5 V input, which the header's 5V pins reach only
// through jumper U112 (see header()). The module brief gives its pins "+5V
// (Input) 4.75V-5.25V. Main power input" and the module "电源输入： 5V/3A DC"
// (power input 5V/3A DC). Estimate: the rated 3 A is taken as what the module
// and carrier may draw through the header, about 3,000 mA, as the 12 V input's
// rating is taken for the DC input.
// This is not the RDK X3's and X5's method (the adapter D-Robotics recommends,
// less the header's 5V budget, since loads on those pins are counted on the
// same net). The 3 A here is the core module's own input rating, not an
// adapter's for the whole board, so nothing says it covers the header's loads
// and none is taken out. It errs high, as the DC input's figure does: a 5 V
// supply on the header may be warned about a little early.
const U112_MIN: Figure = { value: 4.75, source: MODULE_BRIEF };
const U112_MAX: Figure = { value: 5.25, source: MODULE_BRIEF };
const U112_DRAW: Figure = { value: 3000, source: MODULE_BRIEF, estimate: true };

// Estimates. No page for the RDK X3 Module or its carrier prints a typical
// draw (the X5 Module's typical-scenario workbook has no X3 equivalent), so
// each worst-case estimate above is used as its own typical: it errs high,
// the safe side for a runtime (rulings R60).
const BOARD_TYPICAL: Figure = {
  value: 2000,
  source: CARRIER_BRIEF,
  estimate: true,
};
const U112_TYPICAL: Figure = {
  value: 3000,
  source: MODULE_BRIEF,
  estimate: true,
};

// Estimate. The carrier makes its 5 V and 3.3 V from the 12 V jack: the
// schematic's "12V PLUG_IN 2.5A" page "feeds three buck converters each
// marked '3A continuous current/4V-24V'" (quoted above). No page prints their
// efficiency, so 0.8 is taken, below the 0.85-0.95 usual for a small buck, so
// the 12 V current reads high (rulings R60).
const BUCK_FROM_12V = {
  pins: ["dc-12v"],
  converter: "switching" as const,
  efficiency: {
    value: 0.8,
    source: CARRIER_BRIEF,
    estimate: true,
  } satisfies Figure,
};

// The camera sockets' 3.3 V, from the carrier brief's pin tables: CAM0 and
// CAM2 pin 15 "VDD3V3 | 电源 3.3V 输出 | 供电电流 300mA" (supply current
// 300 mA); CAM1 pins 21 and 23 "VDD3V3 | 电源 3.3V 输出 | 摄像头供电，最大
// 500mA" (camera power, at most 500 mA).
const VOLTS_3V3_CAM: Figure = { value: 3.3, source: CARRIER_BRIEF };
const CAM_15_BUDGET: Figure = { value: 300, source: CARRIER_BRIEF };
const CAM_24_BUDGET: Figure = { value: 500, source: CARRIER_BRIEF };

// Header pin → the name D-Robotics prints for it (the "X3 CM 40Pin Pinout
// Diagram"'s "CVM Function Name" column), or a power/ground name for
// VDD_3V3, VDD_5V and GND. The carrier's schematic (J23, "Compatible
// Raspberry 40P") agrees: pins 2 and 4 on VDD_5V_INTER, pins 1 and 17 on
// VDD_3V3 through F4, grounds at 6, 9, 14, 20, 25, 30, 34 and 39, and the
// signals on the BCM GPIOs the pinout gives. The carrier brief's table lists
// the same pins by their BCM names.
// prettier-ignore
const HEADER: string[] = [
  "3V3", "5V", "I2C0_SDA", "5V", "I2C0_SCL", "GND", "I2S0_MCLK", "UART_TXD", "GND", "UART_RXD", // pins 1–10
  "GPIO17", "I2S0_BCLK", "GPIO27", "GND", "GPIO22", "GPIO23", "3V3", "GPIO24", "SPI1_MOSI", "GND", // pins 11–20
  "SPI1_MISO", "GPIO25", "SPI1_SCLK", "SPI1_CSN", "GND", "GPIO7", "I2C3_SDA", "I2C3_SCL", "GPIO5", "GND", // pins 21–30
  "GPIO6", "PWM4", "PWM0", "GND", "I2S0_LRCK", "GPIO16", "GPIO26", "I2S1_SDIO", "GND", "I2S0_SDIO", // pins 31–40
];

// "RDK X3 supports 2 PWM channels, corresponding to pins 33 and 32 on the
// 40-pin header" (PWM page, RDK X3 series); the pinout prints them PWM0 and
// PWM4.
const PWM = new Set([32, 33]);

function caps(n: number): Capability[] {
  const c: Capability[] = ["out"];
  if (PWM.has(n)) c.push("pwm");
  // "By default, RDK X3 enables I2C0 on pin 40, with physical pin numbers 3
  // and 5" (I2C page, RDK X3 series). I2C3 (pins 27 and 28) isn't on by
  // default, so it is left out, as on the RDK X3.
  if (n === 3) c.push("i2c-sda");
  if (n === 5) c.push("i2c-scl");
  // "RDK X3 enables UART3 by default on the 40-pin connector, with physical
  // pin numbers 8 and 10" (UART page, RDK X3 series).
  if (n === 8) c.push("uart-tx");
  if (n === 10) c.push("uart-rx");
  // "The RDK X3 exposes the SPI2 bus of the Sunrise X3M chip on physical pins
  // 19, 21, 23, 24 of the 40-pin header" (SPI page, RDK X3 series); the "X3
  // CM 40Pin Pinout Diagram" prints it SPI1 and names each line: pin 19
  // "SPI1_MOSI … SPI1 MOSI Signal", pin 21 "SPI1_MISO … SPI1 MISO Signal",
  // pin 23 "SPI1_SCLK … SPI1 CLK Signal"; pin 24 is its chip select, an
  // ordinary output here. It is on as shipped: "The 40PIN pins will have
  // dedicated functions such as UART, SPI, I2C, and I2S enabled by default"
  // (40-pin page). The diagram's "Another Function" columns also list SPI2
  // on pins 11, 13, 27 and 28; it isn't on by default, so it is left out, as
  // I2C3 is (rulings R150).
  if (n === 19) c.push("spi-mosi");
  if (n === 21) c.push("spi-miso");
  if (n === 23) c.push("spi-sck");
  return c;
}

// Odd pins on the left, even pins on the right, pin 1 at the top, as on the
// pinout table.
function header(logic: Figure, u112: boolean): PinDef[] {
  return headerPins({
    names: HEADER,
    power: {
      // The header's 5V is VDD_5V_INTER, the 5 V the carrier makes from its
      // 12 V input for its own peripherals. The core module's 5 V (VDD_5V)
      // joins it only through jumper U112 (a 2-pin header, "CON_2P_2.54"):
      // "Do not connect U112 by default. When using external 5V power with
      // the 40-pin connector, please connect U112 with a jumper cap. When
      // reverting to using 12VDC power, please disconnect the jumper cap from
      // U112" (schematic). So by default these pins are an output, and
      // feeding them doesn't power the module. With U112 fitted they are a
      // rail, as on the RDK X3: an output while the 12 V adapter powers the
      // board, otherwise the module's 5 V input.
      "5V": u112
        ? {
            kind: "power-rail",
            volts: VOLTS_5V,
            maxCurrentMa: BUDGET_5V,
            minInVolts: U112_MIN,
            maxInVolts: U112_MAX,
            drawMa: U112_DRAW,
            typicalMa: U112_TYPICAL,
            drawsFrom: BUCK_FROM_12V,
            powersPart: true,
          }
        : {
            kind: "power-out",
            volts: VOLTS_5V,
            maxCurrentMa: BUDGET_5V,
            drawsFrom: BUCK_FROM_12V,
          },
      "3V3": {
        kind: "power-out",
        volts: VOLTS_3V3,
        maxCurrentMa: BUDGET_3V3,
        drawsFrom: BUCK_FROM_12V,
      },
    },
    io: (n) => ({
      kind: "io",
      caps: caps(n),
      logic,
      tolerant5V: false,
      maxCurrentMa: IO_MAX,
    }),
  });
}

// The DC jack (interface 1, "DC-470-2-1GP" J31 in the schematic) as a pin
// pair on top, after the header so its pins keep their order. The parts list
// gives J31 as GANGYUAN "DC-470-2.1GP", "贴片电源12V电源插座，内芯2.1mm直径"
// (surface-mount 12 V power socket, 2.1 mm centre pin), and D-Robotics' parts
// list (ACCESSORIES) recommends Waveshare's "ORD-PSU-12V2A-5.5-2.1-US", a
// 5.5 × 2.1 mm plug. The catalog's 12 V Power Supply has a 6.0 × 2.5 mm plug,
// which doesn't fit it, so the jack isn't a port. "DC+" and "DC−" are short
// enough for the top edge's 20 px label columns.
function dcPins(): PinDef[] {
  return [
    {
      id: "dc-12v",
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

// "CAM 0/2 (Interfaces 16/17), using 15-pin FFC connectors, can directly
// connect to various camera modules such as Raspberry Pi's OV5647, IMX219,
// IMX477", and "CAM 1 (Interface 11), using a 24-pin FFC connector, supports
// various camera modules such as F37, GC4663, IMX415" (hardware
// introduction). The connector table there lists CAM1 (J27) as a 15-pin part
// (AFA07-S15FCA-00), but the schematic draws J27 as "FPC05_24P" and the
// carrier brief gives it 24 pins, so it is a 24-pin socket. The brief's
// CAM0/CAM2 pinout (1 GND, 2/3 data 0, 4 GND, 5/6 data 1, 7 GND, 8/9 clock,
// 10 GND, 11 camera GPIO, 12 NC, 13/14 I²C, 15 3.3 V) is the Raspberry Pi
// 15-pin layout. In the schematic, CAM0 (U100), CAM1 (J27) and CAM2 (U101)
// all take their 3.3 V from VDD_3V3, ahead of the header's fuse, and their
// shells (EPAD) go to ground.
const PORTS: PortDef[] = [
  { id: "cam0", label: "CAM0", type: "csi-15" },
  { id: "cam1", label: "CAM1", type: "csi-24" },
  { id: "cam2", label: "CAM2", type: "csi-15" },
  // The carrier's "HDMI 接口（座子 2）" with its 19-pin table (CARRIER_BRIEF),
  // drawn as an "HDMI_19plug type A" in the carrier's schematic (REF_DESIGN).
  // Its pin 18 is "HDMI 5V POWER" with no figure, so it carries no power
  // line here (R201).
  { id: "hdmi", label: "HDMI", type: "hdmi", video: "out" },
];

// The sockets' power and ground lines, last. The three 3.3 V lines are one
// rail (VDD_3V3), but the carrier brief gives each socket its own figure, so
// they aren't tied and each socket is checked against its own.
function portLines(): PinDef[] {
  const [cam0, cam1, cam2] = PORTS;
  const cam = (port: PortDef, budget: Figure) => [
    portLine(port.id, "3v3", `${port.label} 3V3`, "power-out", {
      volts: VOLTS_3V3_CAM,
      maxCurrentMa: budget,
      drawsFrom: BUCK_FROM_12V,
    }),
    portLine(port.id, "gnd", `${port.label} GND`, "ground"),
  ];
  return [
    ...cam(cam0, CAM_15_BUDGET),
    ...cam(cam1, CAM_24_BUDGET),
    ...cam(cam2, CAM_15_BUDGET),
  ];
}

export const rdkX3Module: PartDef = {
  id: "rdk-x3-module",
  name: "RDK X3 Module",
  category: "Boards",
  description:
    "D-Robotics RDK X3 Module (Sunrise 3 chip) on its official carrier board, the RDK X3 MD Carrier Board, with the carrier's 40-pin header, its 12 V DC input (12 V, 2 A adapter), its three camera sockets: CAM0 and CAM2 (15-pin) and CAM1 (24-pin), and its HDMI port. The header's GPIO pins are 3.3 V by default, or 1.8 V with the level jumper and the 1.8 V boot firmware, and are not 5 V tolerant. The price is the 2GB, 32GB eMMC wireless module (RDK X3 MD 102032) with the carrier.",
  keywords: [
    "d-robotics",
    "rdk",
    "rdk x3 module",
    "rdk x3 md",
    "horizon",
    "x3",
    "module",
    "carrier",
    "carrier board",
    "sunrise",
    "sunrise 3",
    "gpio",
    "computer",
    "board",
  ],
  // Waveshare: the module ($99.99) plus the carrier board ($37.99), $137.98
  // (see PRICE_MODULE and PRICE_CARRIER).
  priceUsd: 138,
  priceCny: estimatedCny(138, "RDK X3 Module 2GB 核心模组"),
  buy: searchBuy("RDK X3 Module 2GB 核心模组"),
  sources: [
    HW_INTRO,
    IFACE_DOC,
    HW_DOCS,
    ACCESSORIES,
    PIN_DOC,
    PWM_DOC,
    I2C_DOC,
    UART_DOC,
    SPI_DOC,
    PINCTRL_DOC,
    PINOUT,
    CARRIER_BRIEF,
    MODULE_BRIEF,
    REF_DESIGN,
    PIN_REG,
    PRICE_MODULE,
    PRICE_CARRIER,
  ],
  settings: [
    {
      id: "io",
      label: "Header logic level",
      type: "choice",
      default: "3.3",
      options: [
        { value: "3.3", label: "3.3 V" },
        { value: "1.8", label: "1.8 V" },
      ],
      help: "The carrier's IO level selection header sets the 40-pin header's signals to 3.3 V (as shipped) or 1.8 V. 1.8 V needs the 1.8 V boot firmware and the jumper on VREF and 1.8V.",
    },
    {
      id: "supply",
      label: "Powered by its own supply",
      type: "boolean",
      default: true,
      help: "On when the carrier board runs from its own 12 V DC adapter. Turn off when a supply in this design feeds its DC+ and DC− pins.",
    },
    {
      id: "u112",
      label: "U112 jumper fitted",
      type: "boolean",
      default: false,
      help: "On when a jumper cap is on U112, so the 40-pin header's 5V pins can power the board from a 5 V supply. Take the jumper off before using the 12 V adapter.",
      // "When reverting to using 12VDC power, please disconnect the jumper
      // cap from U112" (schematic, quoted in header()).
      offWithOwnSupply: true,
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
      "dc-gnd",
      "cam0-gnd",
      "cam1-gnd",
      "cam2-gnd",
    ],
    ["pin2", "pin4"],
    ["pin1", "pin17"],
  ],
  pins: (s: SettingValues) => [
    ...header(LOGIC[String(s.io)] ?? LOGIC["3.3"], s.u112 === true),
    ...dcPins(),
    ...portLines(),
  ],
  ports: PORTS,
  poweredBySetting: "supply",
};
