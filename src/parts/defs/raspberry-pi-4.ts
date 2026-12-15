// Written from Raspberry Pi's documents for the Pi 4 Model B; a choice this
// project made where they leave one is marked "JUDGMENT" (rulings R176).
import { headerPins } from "../headers";
import { portLine } from "../ports";
import type { Capability, Figure, PartDef, PinDef, PortDef } from "../types";
import { estimatedCny, searchBuy } from "../shops";

// Raspberry Pi's own documentation. The pages on raspberrypi.com are built from
// these source files (same sources the Pi 5 definition cites).
const GPIO_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/gpio-on-raspberry-pi.adoc";
const POWER_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/power-supplies.adoc";
const PAD_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/gpio-pad-controls.adoc";
// The Pi 4's own datasheet (Release 1.1, March 2024): DC characteristics
// (Table 3), power requirement (4.1), alternate functions (Table 5), the
// pinout (Figure 3) and the camera/USB notes (5.2, 5.3).
// The getting-started page: the display outputs table (R201).
const SETUP =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/getting-started/setting-up.adoc";
const DATASHEET =
  "https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-datasheet.pdf";
const BRIEF =
  "https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-product-brief.pdf";
const MECHANICAL =
  "https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-mechanical-drawing.pdf";
// The same drawing as a DXF: the outline, holes and every part's outline in millimetres (R177).
const MECHANICAL_DXF =
  "https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-mechanical-drawing.dxf";
const SCHEMATIC =
  "https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-reduced-schematics.pdf";
// The Pi 4's chip, with its alternate function table (section 5.3).
const BCM2711 = "https://datasheets.raspberrypi.com/bcm2711/bcm2711-peripherals.pdf";
// Overlay README: "uart3 … Enable uart 3 on GPIOs 4-7. BCM2711 only." etc.
const UART_OVERLAYS =
  "https://raw.githubusercontent.com/raspberrypi/firmware/master/boot/overlays/README";
const CAMERA_INSTALL =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/install.adoc";
// The 15-pin connector, "used on flagship Raspberry Pi models prior to
// Raspberry Pi 5": pins 1, 4, 7 and 10 are "GND", pin 15 is "3V3 | 3.3 V
// Supply | Output" (pinout page).
const CAMERA_PINOUT =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/pinouts.adoc";
const CAMERA_INTRO =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/accessories/camera/intro.adoc";
const SPI_DOC =
  "https://github.com/raspberrypi/documentation/blob/master/documentation/asciidoc/computers/raspberry-pi/spi-bus-on-raspberry-pi.adoc";
// Price: the product brief (October 2026) lists "4GB $100".

// "Raspberry Pi GPIO pins operate at 3.3 V and aren't 5 V tolerant" (GPIO doc).
const LOGIC: Figure = { value: 3.3, source: GPIO_DOC };

// "An individual GPIO pin can supply up to 16 mA to an attached device, and
// all GPIO pins combined can supply a maximum total current of 50 mA" (GPIO doc).
// JUDGMENT: on the Pi 4 the pad's maximum drive strength is 16 mA in the
// datasheet's Table 3 ("c Maximum drive strength (16mA)") but 8 mA in the GPIO
// doc's BCM2711 table ("Maximum drive strength (8 mA)"; the pad page says
// "On 4-series devices, the current level is half the value shown"). The
// pad page also says "All the electronics of the pads are designed for
// 16 mA. This is a safe value under which you will not damage the device."
// 16 mA is kept, as the doc's per-pin statement and the Pi 5 value.
const IO_MAX: Figure = { value: 16, source: GPIO_DOC };

// The 5V pins: "Provides 5 V power output to peripherals, or accepts 5 V power
// input to power a Raspberry Pi" (GPIO doc). The reduced schematic joins the
// USB-C VBUS straight to the "5V" net that goes to header pins 2 and 4.
const VOLTS_5V: Figure = { value: 5, source: GPIO_DOC };

// Estimate. No Raspberry Pi document gives a budget for the 5V pins. The
// datasheet: "The Pi4B requires a good quality USB-C power supply capable of
// delivering 5V at 3A" (4.1); the power doc gives "Maximum total USB
// peripheral current draw | 1.2A" and "Stress | Max | … 1.25" A for the 4B:
//   3,000 − 1,250 (board under stress) − 1,200 (USB) = 550 mA.
// Those measurements exclude USB devices ("don't include power drawn by
// additional USB devices"), so this is a cautious figure, not a printed one.
const RAIL_5V_BUDGET: Figure = {
  value: 550,
  source: POWER_DOC,
  estimate: true,
};

// Estimate. "All models require a 5.1V supply", and the board flags
// under-voltage when "the supply voltage drops below 4.63 V (±5%)" (power doc).
// The datasheet's absolute maximum for "5V Input Voltage" is 6.0 V (Table 2).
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

// Estimate. The board's own worst-case draw when it is fed through the 5V
// pins: the power doc's Pi 4B "Stress | Max | 1.25" A (boot max 0.85,
// video playback max 0.85). Printed, but "All power measurements are
// approximate", so it is marked as an estimate.
const BOARD_DRAW: Figure = { value: 1250, source: POWER_DOC, estimate: true };

// "Raspberry Pi 4 Model B | 3.0A | 1.2A | 600mA", the last column being
// "Typical bare-board active current consumption" (power doc, "Typical power
// requirements"). Printed, so it is not an estimate.
const BOARD_TYPICAL: Figure = { value: 600, source: POWER_DOC };

// The 5V header pins are on the USB-C VBUS (schematic: J1 VBUS → "5V"), so the
// USB-C power port feeds them straight through. The 3V3 header pins come from
// the board's regulators off the same 5 V. JUDGMENT: no document names the
// 3V3 regulator type, so the pass-through is treated as linear, which reads
// high (the same choice as the Pi 5, rulings R59).
const FROM_VBUS = { pins: ["usb-vbus"], converter: "linear" as const };
const FROM_5V = {
  pins: ["pin2", "pin4", "usb-vbus"],
  converter: "linear" as const,
};

// "Transmits power as output to attached peripherals at 3.3 V" (GPIO doc).
const VOLTS_3V3: Figure = { value: 3.3, source: GPIO_DOC };
// Camera socket pin 15: "3V3 | 3.3 V Supply | Output" (pinout page).
const VOLTS_3V3_CAM: Figure = { value: 3.3, source: CAMERA_PINOUT };
// Estimate. No Raspberry Pi document gives a 3V3 budget for the Pi 4 (the pad
// page says only "The Raspberry Pi 3.3 V supply was designed with a maximum
// current of ~3mA per GPIO pin"), and the docs only say the power pins are
// for "compatible, low-current peripherals". We use 50 mA for both 3V3 pins
// together, the figure the docs give for all GPIO pins combined.
const BUDGET_3V3: Figure = { value: 50, source: GPIO_DOC, estimate: true };

// Estimate. No document gives a current budget for pin 15 (3V3) of the camera
// socket. The power doc's table gives "Camera Module | 250 mA" and "Raspberry
// Pi Camera Modules are compatible with all Raspberry Pi computers with
// Camera Serial Interface (CSI) connectors" (CAMERA_INTRO), so the socket
// can give at least that. 250 mA is assumed.
const CAM_3V3_BUDGET: Figure = {
  value: 250,
  source: POWER_DOC,
  estimate: true,
};

// Header pin → GPIO number (datasheet Figure 3, GPIO doc pin table), or a
// power/ground name. Identical to the Pi 5's.
// prettier-ignore
const HEADER: (number | "3V3" | "5V" | "GND")[] = [
  "3V3", "5V", 2, "5V", 3, "GND", 4, 14, "GND", 15, // pins 1–10
  17, 18, 27, "GND", 22, 23, "3V3", 24, 10, "GND", // pins 11–20
  9, 25, 11, 8, "GND", 7, 0, 1, 5, "GND", // pins 21–30
  6, 12, 13, "GND", 19, 16, 26, 20, "GND", 21, // pins 31–40
];

// Hardware PWM: the datasheet's Table 5 puts PWM0 on GPIO12 (ALT0 "PWM0") and
// GPIO13 (ALT0 "PWM1"), and on GPIO18 (ALT5 "PWM0") and GPIO19 (ALT5 "PWM1");
// the BCM2711 table names them "PWM0_0" and "PWM0_1" on both pairs. The two
// pairs share the same two channels. GPIO12/13 are also UART5's pins and
// GPIO18/19 are PCM, as on the Pi 5.
const PWM = new Set([12, 13, 18, 19]);

function caps(n: number): Capability[] {
  const c: Capability[] = ["out"];
  if (PWM.has(n)) c.push("pwm");
  if (n === 2) c.push("i2c-sda"); // Table 5: GPIO2 ALT0 "SDA1"
  if (n === 3) c.push("i2c-scl"); // Table 5: GPIO3 ALT0 "SCL1"
  // Table 5: GPIO14 ALT0 "TXD0", GPIO15 ALT0 "RXD0" (also ALT5 "TXD1"/"RXD1",
  // the mini UART the Pi 4's device tree puts on the header by default: the
  // Bluetooth chip holds UART0, and the firmware's overlay README says
  // "disable-bt … restores UART0/ttyAMA0 over GPIOs 14 & 15", which is the
  // overlay serialPorts.ts names for this port).
  if (n === 14) c.push("uart-tx");
  if (n === 15) c.push("uart-rx");
  // SPI0, as on the Pi 5: Table 5's ALT0 "SPI0 MOSI" GPIO10, "SPI0 MISO"
  // GPIO9, "SPI0 SCLK" GPIO11 (CE0 GPIO8, CE1 GPIO7, ordinary outputs here).
  // "SPI0 is disabled by default. To enable it, use raspi-config, or ensure
  // the line `dtparam=spi=on` is not commented out" (SPI doc). The Pi 4 also
  // has SPI3–SPI6 on GPIO0–3, 4–7, 12–15 and 18–21 (ALT3) and SPI1 on
  // GPIO16–21 (ALT4/5); like SPI1 on the Pi 5 they are left out, since a bus
  // is marked per line.
  if (n === 10) c.push("spi-mosi");
  if (n === 9) c.push("spi-miso");
  if (n === 11) c.push("spi-sck");
  return c;
}

// Three more serial ports on the header, BCM2711 only. The overlay README:
// "uart3 … Enable uart 3 on GPIOs 4-7", "uart4 … GPIOs 8-11", "uart5 …
// GPIOs 12-15", each "BCM2711 only"; the overlay sources put TX on GPIO4/8/12
// and RX on GPIO5/9/13 (uartN_pins "brcm,pins = <4 5 6 7>", and so on), and
// Table 5 agrees (ALT4 TXD3/RXD3 on GPIO4/5, TXD4/RXD4 on 8/9, TXD5/RXD5 on
// 12/13). UART2 is "GPIOs 0-3" (TX GPIO0, RX GPIO1), the reserved ID EEPROM
// pins, so it is left out, as the Pi 5's UART1 is. They are `routable`, not
// `caps`, for the reasons given in raspberry-pi-5.ts. The same GPIOs carry
// UART3 here as UART2 on the Pi 5 (GPIO4/5) and UART5 here as UART4 there
// (GPIO12/13), so serialPorts.ts needs its own table for this board.
function routable(n: number): Capability[] | undefined {
  if (n === 4 || n === 8 || n === 12) return ["uart-tx"];
  if (n === 5 || n === 9 || n === 13) return ["uart-rx"];
  return undefined;
}

// Odd pins are the inner row (left), even pins the outer row (right), with
// pin 1 at the top, like the Pi 5's. The budgets are the same whether or not
// the Pi is on USB, so the pins don't depend on settings.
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
    if (typeof gpio !== "number")
      throw new Error(`header pin ${n} is not a GPIO`);
    // "GPIO pins 0 and 1 … are reserved for special-purpose use" (the HAT ID
    // EEPROM, GPIO doc; datasheet Figure 3: "DO NOT USE these pins for
    // anything other than attaching an I2C ID EEPROM").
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
// use a USB-C connector", power doc; "The Pi4B requires a good quality USB-C
// power supply", datasheet 4.1) and the one camera socket, labelled CAMERA
// ("On Raspberry Pi 4, the camera connector is … labelled CAMERA", install
// page), a 15-pin one ("Raspberry Pi flagship models up to and including
// Raspberry Pi 4 use the standard, 15-pin connector", install page), so it
// takes the camera's own Standard–Standard cable.
const PORTS: PortDef[] = [
  { id: "usb", label: "USB-C power", type: "usb-c" },
  { id: "cam", label: "CAMERA (CSI)", type: "csi-15" },
  // "The Pi4B has 2x micro-HDMI ports" (DATASHEET, 5.4), "Two micro-HDMI
  // ports" and "the port marked HDMI0" for the primary monitor (SETUP). They
  // carry no power line (R201).
  { id: "hdmi0", label: "HDMI0", type: "micro-hdmi", video: "out" },
  { id: "hdmi1", label: "HDMI1", type: "micro-hdmi", video: "out" },
];

// The ports' power and ground lines, after the header so its pins keep their
// order. VBUS is the board's 5 V input, tied to the 5V pins. Like the Pi 5's
// sockets, the camera's 3V3 keeps its own budget and isn't tied to anything.
function portLines(): PinDef[] {
  const [usb, cam] = PORTS;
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
    portLine(cam.id, "3v3", `${cam.label} 3V3`, "power-out", {
      volts: VOLTS_3V3_CAM,
      maxCurrentMa: CAM_3V3_BUDGET,
      drawsFrom: FROM_5V,
    }),
    portLine(cam.id, "gnd", `${cam.label} GND`, "ground"),
  ];
}

export const raspberryPi4: PartDef = {
  id: "raspberry-pi-4",
  name: "Raspberry Pi 4 Model B",
  category: "Boards",
  description:
    "Raspberry Pi 4 Model B (any memory size) with its 40-pin GPIO header, its USB-C power port, its 15-pin camera socket (CAMERA) and its two micro-HDMI ports (HDMI0 and HDMI1). Its GPIO pins are 3.3 V and not 5 V tolerant. The Bluetooth chip holds the main serial port, so the pin setup code turns Bluetooth off (dtoverlay=disable-bt) to put that port on GPIO14 and GPIO15.",
  keywords: [
    "raspberry",
    "pi",
    "rpi",
    "raspberry pi 4",
    "pi4",
    "pi 4b",
    "bcm2711",
    "gpio",
    "computer",
    "board",
  ],
  priceUsd: 100, // 4GB list price (product brief, October 2026)
  priceCny: estimatedCny(100, "树莓派4B 4GB 开发板"),
  buy: searchBuy("树莓派4B 4GB 开发板"),
  sources: [
    GPIO_DOC,
    POWER_DOC,
    PAD_DOC,
    DATASHEET,
    SETUP,
    BRIEF,
    MECHANICAL,
    MECHANICAL_DXF,
    SCHEMATIC,
    BCM2711,
    UART_OVERLAYS,
    CAMERA_INSTALL,
    CAMERA_PINOUT,
    CAMERA_INTRO,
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
      "cam-gnd",
    ],
    ["pin2", "pin4", "usb-vbus"],
    ["pin1", "pin17"],
  ],
  pins: [...HEADER_PINS, ...portLines()],
  ports: PORTS,
  poweredBySetting: "usb",
};
