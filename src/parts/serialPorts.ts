// The serial port each pin belongs to, for boards whose header has more than
// one (rulings R163). A part's TX and RX must sit on one port's pair: rule 8
// says so when they don't, the pin setup export names each port's device and
// the line that turns it on, and the scripted console opens a port by its
// device name. Keyed by the board's own pin ids.

/**
 * One board pin's serial port: its number, which line the pin is, the name a
 * maker knows the port by ("UART2", "Serial1"), and on a Linux board its
 * device and the overlay that turns it on (a microcontroller's port has
 * neither).
 */
export type SerialPortPin = { port: number; line: "tx" | "rx"; name: string; device?: string; overlay?: string };
/** A Linux board's port: one with a device node. */
export type LinuxSerialPortPin = SerialPortPin & { device: string; overlay: string };

const pi5 = (port: number, line: "tx" | "rx"): LinuxSerialPortPin => ({ port, line, name: `UART${port}`, device: `/dev/ttyAMA${port}`, overlay: `uart${port}-pi5` });

// RP1 peripherals, the GPIO function table (https://datasheets.raspberrypi.com/rp1/rp1-peripherals.pdf):
// GPIO14 "UART0_TX", GPIO15 "UART0_RX", GPIO4 "UART2_TX", GPIO5 "UART2_RX",
// GPIO8 "UART3_TX", GPIO9 "UART3_RX", GPIO12 "UART4_TX", GPIO13 "UART4_RX".
// Header pins from the GPIO doc's pin table (GPIO14 is pin 8, GPIO15 pin 10,
// GPIO4 pin 7, GPIO5 pin 29, GPIO8 pin 24, GPIO9 pin 21, GPIO12 pin 32,
// GPIO13 pin 33); catalog.test.ts holds these ids to the pins' own labels.
// Overlay README (https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm/boot/dts/overlays/README):
// "uart0-pi5 … Enable uart 0 on GPIOs 14-15. Pi 5 only", and the same for
// uart2-pi5 (GPIOs 4-5), uart3-pi5 (8-9) and uart4-pi5 (12-13).
// The Pi 5 device tree (https://github.com/raspberrypi/linux/blob/rpi-6.12.y/arch/arm64/boot/dts/broadcom/bcm2712-rpi-5-b.dts):
// aliases "serial0 = &uart0;", "serial2 = &uart2;", "serial3 = &uart3;",
// "serial4 = &uart4;", which the kernel names /dev/ttyAMA0, 2, 3 and 4.

// The Pi 4 (BCM2711). Its datasheet's Table 5 (https://datasheets.raspberrypi.com/rpi4/raspberry-pi-4-datasheet.pdf):
// GPIO14 ALT0 "TXD0", GPIO15 ALT0 "RXD0"; ALT4 "TXD3"/"RXD3" on GPIO4/5, "TXD4"/"RXD4" on GPIO8/9,
// "TXD5"/"RXD5" on GPIO12/13. The same header pins as the Pi 5's, but other port numbers.
// Overlay README: "uart3 … Enable uart 3 on GPIOs 4-7. BCM2711 only.", "uart4 … GPIOs 8-11",
// "uart5 … GPIOs 12-15"; "midi-uart3 … Configures UART3 (ttyAMA3)", and the same for UART4
// (ttyAMA4) and UART5 (ttyAMA5). UART2 (GPIO0/1, the ID EEPROM pins) is left out.
// The header's own port: on a Pi 4 the Bluetooth chip holds UART0 and GPIO14/15 carry the
// mini UART ("midi-uart1 … UART1 (ttyS0)") until "disable-bt … On Pis prior to Pi 5 this
// restores UART0/ttyAMA0 over GPIOs 14 & 15", which is the line given here (rulings R176).
const pi4 = (port: number, line: "tx" | "rx"): LinuxSerialPortPin => ({ port, line, name: `UART${port}`, device: `/dev/ttyAMA${port}`, overlay: port === 0 ? "disable-bt" : `uart${port}` });

// The Mega 2560's four hardware serial ports, by the names a sketch uses:
// "Serial: 0 (RX) and 1 (TX); Serial 1: 19 (RX) and 18 (TX); Serial 2: 17 (RX)
// and 16 (TX); Serial 3: 15 (RX) and 14 (TX)" (the Mega's store page, quoted
// in its part file). `Serial` is also the USB port's, which the Serial Monitor
// uses (rulings R177).
const mega = (port: number, line: "tx" | "rx"): SerialPortPin => ({ port, line, name: port === 0 ? "Serial" : `Serial${port}` });

const SERIAL_PORTS: Record<string, Record<string, SerialPortPin>> = {
  "arduino-mega-2560-r3": {
    d1: mega(0, "tx"),
    d0: mega(0, "rx"),
    d18: mega(1, "tx"),
    d19: mega(1, "rx"),
    d16: mega(2, "tx"),
    d17: mega(2, "rx"),
    d14: mega(3, "tx"),
    d15: mega(3, "rx"),
  },
  "raspberry-pi-4": {
    pin8: pi4(0, "tx"),
    pin10: pi4(0, "rx"),
    pin7: pi4(3, "tx"),
    pin29: pi4(3, "rx"),
    pin24: pi4(4, "tx"),
    pin21: pi4(4, "rx"),
    pin32: pi4(5, "tx"),
    pin33: pi4(5, "rx"),
  },
  "raspberry-pi-5": {
    pin8: pi5(0, "tx"),
    pin10: pi5(0, "rx"),
    pin7: pi5(2, "tx"),
    pin29: pi5(2, "rx"),
    pin24: pi5(3, "tx"),
    pin21: pi5(3, "rx"),
    pin32: pi5(4, "tx"),
    pin33: pi5(4, "rx"),
  },
};

/** The serial port a board pin (by its pin id) belongs to, or null where the board has one port or the pin none. */
export function serialPortOf(partType: string, pinId: string): SerialPortPin | null {
  const board = Object.hasOwn(SERIAL_PORTS, partType) ? SERIAL_PORTS[partType] : null;
  return board && Object.hasOwn(board, pinId) ? { ...board[pinId] } : null;
}

/** The pin id of a port's TX or RX line on a board, or null. */
export function serialPortPin(partType: string, port: number, line: "tx" | "rx"): string | null {
  const board = Object.hasOwn(SERIAL_PORTS, partType) ? SERIAL_PORTS[partType] : {};
  return Object.keys(board).find((id) => board[id].port === port && board[id].line === line) ?? null;
}

/** A Linux board's port for a pin: the one with a device node and an overlay, or null. */
export function linuxSerialPortOf(partType: string, pinId: string): LinuxSerialPortPin | null {
  const at = serialPortOf(partType, pinId);
  return at && at.device !== undefined && at.overlay !== undefined ? { ...at, device: at.device, overlay: at.overlay } : null;
}

/**
 * The board pins a sketch can receive serial data on through SoftwareSerial,
 * where that is not every pin. The Mega 2560: the Arduino core's own pin file
 * (https://github.com/arduino/ArduinoCore-avr/blob/master/variants/mega/pins_arduino.h):
 * "A majority of the pins are NOT PCINTs, SO BE WARNED (i.e. you cannot use
 * them as receive pins) … Only pins available for RECEIVE (TRANSMIT can be on
 * any pin): … Pins: 10, 11, 12, 13, 50, 51, 52, 53, 62, 63, 64, 65, 66, 67,
 * 68, 69" (62–69 are A8–A15). Null: any pin can (the Uno, the Nano).
 */
const SOFT_SERIAL_RX: Record<string, readonly string[]> = {
  "arduino-mega-2560-r3": ["d10", "d11", "d12", "d13", "d50", "d51", "d52", "d53", "a8", "a9", "a10", "a11", "a12", "a13", "a14", "a15"],
};
export const softSerialRxPins = (partType: string): readonly string[] | null =>
  Object.hasOwn(SOFT_SERIAL_RX, partType) ? SOFT_SERIAL_RX[partType] : null;

/**
 * How many hardware serial ports an ESP32 board's sketch has for parts: the
 * chip's UARTs less UART0, which each board's USB-to-UART bridge holds for
 * the Serial Monitor. "Three UART interfaces" (ESP32 datasheet,
 * https://documentation.espressif.com/esp32_datasheet_en.pdf, and ESP32-S3
 * datasheet, https://documentation.espressif.com/esp32-s3_datasheet_en.pdf);
 * "Two UARTs" (ESP32-C3 datasheet,
 * https://www.espressif.com/sites/default/files/documentation/esp32-c3_datasheet_en.pdf).
 * Null: the board's sketch has no such limit to check here (the Uno, Nano
 * and Mega use SoftwareSerial for more; the Python boards open ports by pin).
 */
const SPARE_SERIAL_PORTS: Record<string, number> = {
  "esp32-devkitc": 2,
  "esp32-s3-devkitc-1": 2,
  "esp32-c3-devkitm-1": 1,
};
export const spareSerialPorts = (partType: string): number | null =>
  Object.hasOwn(SPARE_SERIAL_PORTS, partType) ? SPARE_SERIAL_PORTS[partType] : null;

/**
 * The serial pins a board's own USB chip holds, on boards that have other pins
 * for a part's serial: suggested after every other (rulings R185). On the
 * ESP32 boards the bridge's output drives the RX pin, so a part's TX there is
 * two outputs on one wire (each board's schematic, quoted in its part file);
 * on the Mega they are `Serial`, the Serial Monitor's. The Uno and the Nano
 * are not listed: D0 and D1 are the only hardware serial they have, and a
 * part that talks faster than SoftwareSerial can has nowhere else to go.
 */
const USB_SERIAL: Record<string, readonly string[]> = {
  "esp32-devkitc": ["gpio1", "gpio3"],
  "esp32-s3-devkitc-1": ["gpio43", "gpio44"],
  "esp32-c3-devkitm-1": ["gpio20", "gpio21"],
  "arduino-mega-2560-r3": ["d0", "d1"],
};

export const usbSerialPins = (partType: string): readonly string[] => (Object.hasOwn(USB_SERIAL, partType) ? USB_SERIAL[partType] : []);

/**
 * The pin a sketch arrives on, on the two boards whose only hardware serial
 * port is also the USB one: a part wired to it talks over the upload, so its
 * wire comes off while a sketch uploads.
 */
export const uploadPin = (partType: string): string | null => (partType === "arduino-uno-r3" || partType === "arduino-nano" ? "d0" : null);

/** Every board pin id with a serial port, for tests. */
export const serialPortPins = (partType: string): string[] => Object.keys(Object.hasOwn(SERIAL_PORTS, partType) ? SERIAL_PORTS[partType] : {});
