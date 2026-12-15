import { headerPins } from "../headers";
import { portLine } from "../ports";
import type { Capability, Figure, PartDef, PinDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Raspberry Pi's own documentation. The pages on raspberrypi.com are built from
// these source files, which is where the quotes below were read.
const GPIO_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/gpio-on-raspberry-pi.adoc";
const POWER_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/power-supplies.adoc";
// The Pi 5's I/O chip, with its pin function table.
const RP1 = "https://datasheets.raspberrypi.com/rp1/rp1-peripherals.pdf";
const UART_OVERLAYS =
  "https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm/boot/dts/overlays/README";
const BRIEF =
  "https://datasheets.raspberrypi.com/rpi5/raspberry-pi-5-product-brief.pdf";
// Price history: the 4GB board launched at $60, then rose with memory costs
// to $70 (December 2025), $85 (February 2026) and, with "$25" more on 4GB
// Raspberry Pi 4 and 5 boards from 1 April 2026, $110 — the 4GB price in the
// April 2026 product brief. The October 2026 rise changed only 2GB boards.
const PRICES =
  "https://www.raspberrypi.com/news/a-new-3gb-raspberry-pi-4-for-83-75-and-more-memory-driven-price-increases/";
// The camera sockets: "On Raspberry Pi 5, the two camera and display
// connectors … are labelled CAM/DISP0 and CAM/DISP1" and "Raspberry Pi 5 …
// use[s] the mini, 22-pin connector" (install page). The launch post's board
// photo is captioned "labelled CAM/DISP 0 and CAM/DISP 1", and lists "2 ×
// 4-lane MIPI camera/display transceivers".
const CAMERA_INSTALL =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/install.adoc";
const LAUNCH = "https://www.raspberrypi.com/news/introducing-raspberry-pi-5/";
// The 22-pin connector, "used on … flagship models since Raspberry Pi 5":
// pins 1, 4, 7, 10, 13, 16 and 19 are "GND", pin 22 is "3V3 | 3.3 V Supply |
// Output" (pinout page).
const CAMERA_PINOUT =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/pinouts.adoc";
const CAMERA_INTRO =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/intro.adoc";
const SETUP =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/getting-started/setting-up.adoc";
// The SPI page: the buses, their header pins and how to turn them on.
const SPI_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/spi-bus-on-raspberry-pi.adoc";

// "Raspberry Pi GPIO pins operate at 3.3 V and aren't 5 V tolerant" (GPIO doc).
const LOGIC: Figure = { value: 3.3, source: GPIO_DOC };

// "An individual GPIO pin can supply up to 16 mA to an attached device, and
// all GPIO pins combined can supply a maximum total current of 50 mA" (GPIO doc).
const IO_MAX: Figure = { value: 16, source: GPIO_DOC };

// The 5V pins: "Provides 5 V power output to peripherals, or accepts 5 V power
// input to power a Raspberry Pi" (GPIO doc).
const VOLTS_5V: Figure = { value: 5, source: GPIO_DOC };

// Estimate. No Raspberry Pi document gives a budget for the 5V pins; they sit
// on the board's 5 V input, before the PMIC ("anything else connected directly
// to 5V … bypasses the PMIC", power doc). Assume a common 3 A USB-C supply
// rather than the official 5 A one. The power doc gives the Pi 5 "800mA"
// typical bare-board current and limits USB devices to "600mA if using a 3A
// power supply":
//   3,000 − 800 − 600 = 1,600 mA,
// less about 600 mA because the board draws well above "typical" under CPU
// load: about 1,000 mA. When the Pi is fed through these pins instead, the
// loads share that external supply directly; the same figure is kept.
const RAIL_5V_BUDGET: Figure = {
  value: 1000,
  source: POWER_DOC,
  estimate: true,
};

// Estimate. "All models require a 5.1V supply", and the board flags
// under-voltage when "the supply voltage drops below 4.63 V (±5%)" (power doc).
// We accept 5 V ± 5 % on the pins.
const RAIL_5V_MIN_IN: Figure = {
  value: 4.75,
  source: POWER_DOC,
  estimate: true,
};
const RAIL_5V_MAX_IN: Figure = {
  value: 5.25,
  source: POWER_DOC,
  estimate: true,
};

// Estimate. The board's own draw when it is fed through the 5V pins. The power
// doc recommends the official 5 V / 5 A supply and gives "800mA" as the Pi 5's
// typical bare-board active current. That is printed, but it is a typical
// figure, not a worst case (CPU load draws well above it), so it is marked as
// an estimate and used as a cautious lower bound.
const BOARD_DRAW: Figure = { value: 800, source: POWER_DOC, estimate: true };

// "Raspberry Pi 5 | 5.0A | 1.6A (600mA if using a 3A power supply) | 800mA",
// the last column being "Typical bare-board active current consumption"
// (power doc, "Typical power requirements"). Printed, so it is not an
// estimate here, though BOARD_DRAW above is (it is used as a worst case).
// It is the board powered up with no USB devices attached; its idle is
// lower, but only the 4B's idle ("Idle | Avg … 0.6" A) is printed (rulings
// R59).
const BOARD_TYPICAL: Figure = { value: 800, source: POWER_DOC };

// The 5V header pins "sit on" the USB-C VBUS (below), so the USB-C power
// port feeds them straight through. The 3V3 header pins and the camera
// sockets' 3V3 come from the PMIC off the same 5 V (power doc: "bypasses the
// PMIC"); the doc names a PMIC, not a switching regulator, so the pass-through
// is linear, which reads high (rulings R59). The USB-C VBUS is where the
// board is fed from outside, so it has no `drawsFrom` (rulings R56).
const FROM_VBUS = { pins: ["usb-vbus"], converter: "linear" as const };
const FROM_5V = {
  pins: ["pin2", "pin4", "usb-vbus"],
  converter: "linear" as const,
};

// "Transmits power as output to attached peripherals at 3.3 V" (GPIO doc).
const VOLTS_3V3: Figure = { value: 3.3, source: GPIO_DOC };
// Camera socket pin 22: "3V3 | 3.3 V Supply | Output" (pinout page).
const VOLTS_3V3_CAM: Figure = { value: 3.3, source: CAMERA_PINOUT };
// Estimate. No Raspberry Pi document gives a 3V3 budget for the Pi 5, and the
// docs only say the power pins are for "compatible, low-current peripherals".
// We use 50 mA for both 3V3 pins together, the figure the docs give for all
// GPIO pins combined and the long-standing advice for the 3.3 V pin.
const BUDGET_3V3: Figure = { value: 50, source: GPIO_DOC, estimate: true };

// Estimate. No Raspberry Pi document gives a current budget for pin 22 (3V3)
// of the camera sockets. The power doc's table of "typical current draw" for
// official accessories gives "Camera Module | 250 mA", and "Raspberry Pi
// Camera Modules are compatible with all Raspberry Pi computers with Camera
// Serial Interface (CSI) connectors" (CAMERA_INTRO), so each
// socket can give at least that. 250 mA per socket is assumed.
const CAM_3V3_BUDGET: Figure = {
  value: 250,
  source: POWER_DOC,
  estimate: true,
};

// Header pin → GPIO number (GPIO doc pin table), or a power/ground name.
// prettier-ignore
const HEADER: (number | "3V3" | "5V" | "GND")[] = [
  "3V3", "5V", 2, "5V", 3, "GND", 4, 14, "GND", 15, // pins 1–10
  17, 18, 27, "GND", 22, 23, "3V3", 24, 10, "GND", // pins 11–20
  9, 25, 11, 8, "GND", 7, 0, 1, 5, "GND", // pins 21–30
  6, 12, 13, "GND", 19, 16, 26, 20, "GND", 21, // pins 31–40
];

// Hardware PWM: the RP1 pin table puts PWM0 channels on GPIO12, 13, 18 and 19
// ("12 PWM0[0]", "13 PWM0[1]", "18 … PWM0[2]", "19 … PWM0[3]"). GPIO14/15
// can carry channels 2/3 too, but they are the UART pins, so they're left out.
const PWM = new Set([12, 13, 18, 19]);

function caps(n: number): Capability[] {
  const c: Capability[] = ["out"];
  if (PWM.has(n)) c.push("pwm");
  if (n === 2) c.push("i2c-sda"); // "GP2 … Serial Data Line (SDA)"
  if (n === 3) c.push("i2c-scl"); // "GP3 … Serial Clock Line (SCL)"
  if (n === 14) c.push("uart-tx"); // "GP14 … Transmit Data (TXD)"
  if (n === 15) c.push("uart-rx"); // "GP15 … Receive Data (RXD)"
  // SPI0 (rulings R150). The GPIO doc's pin table: pin 19 "GP10 … MOSI; sends
  // data from your Raspberry Pi to a SPI device", pin 21 "GP9 … MISO;
  // receives data from a SPI device", pin 23 "GP11 … Serial clock (SCLK);
  // provides a clock signal for SPI". The SPI page's SPI0 table says the same
  // ("MOSI | 19 | GPIO10 | SPI0_MOSI", "MISO | 21 | GPIO09 | SPI0_MISO", "SCLK
  // | 23 | GPIO11 | SPI0_SCLK"), and on the Pi 5 "SPI functionality is
  // provided by the RP1 I/O controller" (RP1's table: "9 SPI0_SIO[1]", "10
  // SPI0_SIO[0]", "11 SPI0_SCLK"). It must be turned on: "SPI0 is disabled by
  // default. To enable it, use raspi-config, or ensure the line
  // `dtparam=spi=on` is not commented out" (SPI page). Its chip selects (CE0
  // GPIO8, CE1 GPIO7) are ordinary outputs here, as on every board. SPI1
  // (GPIO20/19/21) needs its own overlay ("To enable SPI1 … dtoverlay=spi1-1cs")
  // and is left out: a bus is marked per line, so marking both would let
  // SPI0's MOSI pass beside SPI1's SCK.
  if (n === 10) c.push("spi-mosi");
  if (n === 9) c.push("spi-miso");
  if (n === 11) c.push("spi-sck");
  return c;
}

// Three more serial ports (rulings R163). RP1's pin table gives GPIO4
// "UART2_TX", GPIO5 "UART2_RX", GPIO8 "UART3_TX", GPIO9 "UART3_RX", GPIO12
// "UART4_TX" and GPIO13 "UART4_RX". Each must be turned on with its overlay:
// "uart2-pi5 … Enable uart 2 on GPIOs 4-5. Pi 5 only", "uart3-pi5 … GPIOs
// 8-9", "uart4-pi5 … GPIOs 12-13" (UART_OVERLAYS). They are `routable`, not
// `caps`: a serial part on them raises no warning, but they stay ordinary
// pins for every suggestion (GPIO12 and 13 are still offered for PWM), and a
// fix for a serial part names GPIO14/15, the port that needs no overlay,
// first. UART1 is on GPIO0/1, the reserved ID EEPROM pins, so it is left out.
// Which port a pin belongs to is in serialPorts.ts, from which rule 8 says
// when a part's TX and RX sit on two different ports.
function routable(n: number): Capability[] | undefined {
  if (n === 4 || n === 8 || n === 12) return ["uart-tx"];
  if (n === 5 || n === 9 || n === 13) return ["uart-rx"];
  return undefined;
}

// Odd pins are the inner row (left), even pins the outer row (right), with
// pin 1 at the top, like the docs' pinout diagram turned upright.
// The budgets are the same whether or not the Pi is on USB, so the pins don't
// depend on settings.
const HEADER_PINS = headerPins({
  names: HEADER.map((what) =>
    typeof what === "number" ? `GPIO${what}` : what,
  ),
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
  io: (n) => {
    const gpio = HEADER[n - 1];
    // Only the GPIO pins reach here, so this is a GPIO number.
    if (typeof gpio !== "number")
      throw new Error(`header pin ${n} is not a GPIO`);
    // "GPIO pins 0 and 1 … are reserved for special-purpose use" (the HAT ID
    // EEPROM, GPIO doc).
    if (gpio === 0 || gpio === 1) return { kind: "reserved" };
    const more = routable(gpio);
    return {
      kind: "io",
      caps: caps(gpio),
      ...(more ? { routable: more } : {}),
      logic: LOGIC,
      tolerant5V: false,
      maxCurrentMa: IO_MAX,
    };
  },
});

// The USB-C power port ("Raspberry Pi 4, Raspberry Pi 400, and Raspberry Pi 5
// use a USB-C connector", power doc; "plug the power supply into the USB-C …
// power port", SETUP) and the two camera sockets.
const PORTS: PortDef[] = [
  { id: "usb", label: "USB-C power", type: "usb-c" },
  { id: "cam0", label: "CAM/DISP 0", type: "csi-22" },
  { id: "cam1", label: "CAM/DISP 1", type: "csi-22" },
  // "Two micro-HDMI ports for dual display support", and "plug your primary
  // monitor into the port marked HDMI0" (SETUP); "Dual 4Kp60 HDMI® display
  // output" (BRIEF). They carry no power line (R201).
  { id: "hdmi0", label: "HDMI0", type: "micro-hdmi", video: "out" },
  { id: "hdmi1", label: "HDMI1", type: "micro-hdmi", video: "out" },
];

// The ports' power and ground lines, after the header so its pins keep their
// order. VBUS is the board's 5 V input: the 5V header pins sit on it ("anything
// else connected directly to 5V … bypasses the PMIC", power doc), so it has
// the 5V pins' figures and is tied to them. No document says how the camera
// sockets' 3V3 relates to the header's 3V3, so each socket keeps its own
// budget and isn't tied to anything.
function portLines(): PinDef[] {
  const [usb, cam0, cam1] = PORTS;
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
    ...camLines(cam0),
    ...camLines(cam1),
  ];
}

export const raspberryPi5: PartDef = {
  id: "raspberry-pi-5",
  name: "Raspberry Pi 5",
  category: "Boards",
  description:
    "Raspberry Pi 5 (any memory size) with its 40-pin GPIO header, its USB-C power port, its two 22-pin camera/display sockets (CAM/DISP 0 and 1) and its two micro-HDMI ports (HDMI0 and HDMI1). Its GPIO pins are 3.3 V and not 5 V tolerant.",
  keywords: [
    "raspberry",
    "pi",
    "rpi",
    "raspberry pi 5",
    "pi5",
    "rp1",
    "gpio",
    "computer",
    "board",
  ],
  priceUsd: 110, // 4GB list price (product brief, April 2026; see PRICES)
  priceCny: estimatedCny(110, "树莓派5 4GB 开发板"),
  buy: searchBuy("树莓派5 4GB 开发板"),
  sources: [
    GPIO_DOC,
    POWER_DOC,
    UART_OVERLAYS,
    RP1,
    BRIEF,
    PRICES,
    CAMERA_INSTALL,
    LAUNCH,
    CAMERA_PINOUT,
    CAMERA_INTRO,
    SETUP,
    SPI_DOC,
  ],
  settings: [
    {
      id: "usb",
      label: "Powered by USB",
      type: "boolean",
      default: true,
      help: "On when the Pi runs from its USB-C power supply. Turn off when it is powered through the 5V header pins.",
    },
  ],
  // Each tie starts with a header pin: warnings name a tie by its first pin.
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
      "cam0-gnd",
      "cam1-gnd",
    ],
    ["pin2", "pin4", "usb-vbus"],
    ["pin1", "pin17"],
  ],
  pins: [...HEADER_PINS, ...portLines()],
  ports: PORTS,
  poweredBySetting: "usb",
};
