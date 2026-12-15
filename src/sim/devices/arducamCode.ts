// The Arducam Mini 2MP Plus's code (R203), written once for every place that
// prints it: the console sketch and the C++ starter program (`arducamCpp`),
// and the Python helpers, real MicroPython and the Python starter program
// (`arducamPython`). Each does exactly the steps of `arducamCapture`
// (arducamMath.ts), which the scripted shells run, so what the code would do is
// what the console does. The words of the comments are the caller's (i18n);
// the code is ASCII.

import { ARDUCAM_ERRORS, ARDUCAM_SENSOR_ADDRESS, ARDUCAM_TEST_VALUE, ARDUCHIP, CAPTURE_TIMEOUT_MS, OV2640, SENSOR_RESET_MS } from "./arducamMath";

/** The SPI clock the code asks for: under the camera's 8 MHz limit. */
export const ARDUCAM_SPI_HZ = 4_000_000;

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/** Comments the code carries, in the maker's language. */
export type ArducamNotes = { spi: string; reg: string; sensor: string; setup: string; tables: string; capture: string; burst: string };

/**
 * `camera_reg`, `camera_sensor` and `camera_capture()` (the JPEG as bytes), on top
 * of `camera_xfer(out)` (one SPI cycle with CS low: the bytes sent, the bytes
 * clocked back as a list of the same length), `camera_i2c_write(data)` and
 * `camera_i2c_read(n)`, which the caller's head defines. Needs `time` imported.
 */
export function arducamPython(notes: ArducamNotes, capture = "camera_capture"): string[] {
  const r = ARDUCHIP;
  return [
    `CAMERA_I2C = ${hex(ARDUCAM_SENSOR_ADDRESS)}  # the OV2640's address (0x60 to write, 0x61 to read)`,
    "",
    "def camera_reg(reg, value=None):",
    `    # ${notes.reg}`,
    "    if value is None:",
    "        return camera_xfer([reg & 0x7F, 0])[1]",
    "    camera_xfer([reg | 0x80, value])",
    "",
    "def camera_sensor(reg, value=None):",
    `    # ${notes.sensor}`,
    "    if value is None:",
    "        camera_i2c_write([reg])",
    "        return camera_i2c_read(1)[0]",
    "    camera_i2c_write([reg, value])",
    "",
    `def ${capture}():`,
    "    # One picture as JPEG bytes. Raises OSError when the wiring does not answer.",
    `    # ${notes.setup}`,
    `    camera_reg(${hex(r.test)}, ${hex(ARDUCAM_TEST_VALUE)})`,
    `    if camera_reg(${hex(r.test)}) != ${hex(ARDUCAM_TEST_VALUE)}:`,
    `        raise OSError('${ARDUCAM_ERRORS.spi}')`,
    `    camera_sensor(${hex(OV2640.bank)}, 0x01)`,
    `    if camera_sensor(${hex(OV2640.chipIdHigh)}) != ${hex(OV2640.pidHigh)} or camera_sensor(${hex(OV2640.chipIdLow)}) not in (0x41, ${hex(OV2640.pidLow)}):`,
    `        raise OSError('${ARDUCAM_ERRORS.sensor}')`,
    `    camera_sensor(${hex(OV2640.reset)}, ${hex(OV2640.resetValue)})  # reset the sensor`,
    `    time.sleep(${SENSOR_RESET_MS / 1000})`,
    `    # ${notes.tables}`,
    `    camera_sensor(${hex(OV2640.bank)}, 0x01)`,
    `    camera_sensor(${hex(OV2640.clock)}, 0x00)`,
    `    # ${notes.capture}`,
    `    camera_reg(${hex(r.fifo)}, ${hex(r.clear)})`,
    `    camera_reg(${hex(r.fifo)}, ${hex(r.clear)})`,
    `    camera_reg(${hex(r.fifo)}, ${hex(r.start)})`,
    "    waited = 0",
    `    while not camera_reg(${hex(r.trig)}) & ${hex(r.capDone)}:`,
    "        time.sleep(0.001)",
    "        waited += 1",
    `        if waited > ${CAPTURE_TIMEOUT_MS}:`,
    `            raise OSError('${ARDUCAM_ERRORS.timeout}')`,
    `    size = camera_reg(${hex(r.size1)}) | (camera_reg(${hex(r.size2)}) << 8) | ((camera_reg(${hex(r.size3)}) & 0x7F) << 16)`,
    `    # ${notes.burst}`,
    `    if size == 0:`,
    `        raise OSError('${ARDUCAM_ERRORS.empty}')`,
    `    data = camera_xfer([${hex(r.burst)}] + [0] * size)[1:]`,
    `    camera_reg(${hex(r.fifo)}, ${hex(r.clear)})`,
    "    return bytes(data)",
  ];
}

/** The setup lines for MicroPython's machine module on the Pico: SPI0 on its pins and an I2C, then the three functions the helpers use. */
export function arducamMachineHead(spi: { id: number; sck: string; mosi: string; miso: string }, cs: string, i2c: { id: number; scl: string; sda: string }, notes: ArducamNotes): string[] {
  return [
    `# ${notes.spi}`,
    `camera_spi = SPI(${spi.id}, baudrate=${ARDUCAM_SPI_HZ}, sck=Pin(${spi.sck}), mosi=Pin(${spi.mosi}), miso=Pin(${spi.miso}))`,
    `camera_cs = Pin(${cs}, Pin.OUT, value=1)`,
    `camera_i2c = I2C(${i2c.id}, scl=Pin(${i2c.scl}), sda=Pin(${i2c.sda}))`,
    "",
    "def camera_xfer(out):",
    "    back = bytearray(len(out))",
    "    camera_cs.value(0)",
    "    camera_spi.write_readinto(bytes(out), back)",
    "    camera_cs.value(1)",
    "    return back",
    "",
    "def camera_i2c_write(data):",
    "    camera_i2c.writeto(CAMERA_I2C, bytes(data))",
    "",
    "def camera_i2c_read(n):",
    "    return camera_i2c.readfrom(CAMERA_I2C, n)",
  ];
}

/** The same on a Linux board with spidev and smbus2: the chip select is the SPI driver's (CE0 or CE1, `cs` null) or two statements the caller gives that drive a pin low and high. `bus.i2c` is the bus number or the name of the constant that holds it. */
export function arducamLinuxHead(bus: { spi: number | string; ce: number | null; i2c: number | string }, notes: ArducamNotes, cs: { low: string; high: string } | null): string[] {
  return [
    `# ${notes.spi}`,
    "camera_spi = spidev.SpiDev()",
    `camera_spi.open(${bus.spi}, ${bus.ce ?? 0})`,
    `camera_spi.max_speed_hz = ${ARDUCAM_SPI_HZ}`,
    "camera_spi.mode = 0",
    `camera_bus = SMBus(${bus.i2c})`,
    "",
    "def camera_xfer(out):",
    ...(cs ? [`    ${cs.low}`] : []),
    "    back = camera_spi.xfer2(list(out))",
    ...(cs ? [`    ${cs.high}`] : []),
    "    return back",
    "",
    "def camera_i2c_write(data):",
    "    camera_bus.i2c_rdwr(i2c_msg.write(CAMERA_I2C, list(data)))",
    "",
    "def camera_i2c_read(n):",
    "    msg = i2c_msg.read(CAMERA_I2C, n)",
    "    camera_bus.i2c_rdwr(msg)",
    "    return list(msg)",
  ];
}

// ---- C++ ----------------------------------------------------------------------

/** The line that starts the board's SPI port: the fixed pins on an AVR, the wired ones through the ESP32's GPIO matrix. */
export function arducamSpiBeginCpp(boardType: string, sck: string, miso: string, mosi: string): string {
  return boardType.startsWith("esp32") ? `SPI.begin(${sck}, ${miso}, ${mosi});` : "SPI.begin();";
}

/**
 * The camera's functions for the sketch, named by `n`: `<n>_reg`, `<n>_sensor`
 * and `long <n>_capture(bool* jpeg)`, which gives the picture's size in bytes
 * (the bytes are read and counted, not kept: an Uno has 2 KB of RAM) and sets
 * `*jpeg` when they start FF D8 and end FF D9, or a negative number: -1 the SPI
 * did not echo, -2 no OV2640 on I2C, -3 the capture never finished, -4 an empty
 * FIFO. `cs` is the chip select pin's name; Wire and SPI are begun by the caller.
 */
export function arducamCpp(n: string, cs: string, notes: ArducamNotes): string[] {
  const r = ARDUCHIP;
  return [
    `// ${notes.reg}`,
    `uint8_t ${n}_reg(uint8_t reg) {`,
    `  digitalWrite(${cs}, LOW);`,
    `  SPI.transfer(reg & 0x7F);`,
    `  uint8_t value = SPI.transfer(0x00);`,
    `  digitalWrite(${cs}, HIGH);`,
    `  return value;`,
    `}`,
    ``,
    `void ${n}_write(uint8_t reg, uint8_t value) {`,
    `  digitalWrite(${cs}, LOW);`,
    `  SPI.transfer(reg | 0x80);`,
    `  SPI.transfer(value);`,
    `  digitalWrite(${cs}, HIGH);`,
    `}`,
    ``,
    `// ${notes.sensor}`,
    `void ${n}_sensor_write(uint8_t reg, uint8_t value) {`,
    `  Wire.beginTransmission(${hex(ARDUCAM_SENSOR_ADDRESS)});`,
    `  Wire.write(reg);`,
    `  Wire.write(value);`,
    `  Wire.endTransmission();`,
    `}`,
    ``,
    `uint8_t ${n}_sensor(uint8_t reg) {`,
    `  Wire.beginTransmission(${hex(ARDUCAM_SENSOR_ADDRESS)});`,
    `  Wire.write(reg);`,
    `  Wire.endTransmission();`,
    `  Wire.requestFrom((uint8_t)${hex(ARDUCAM_SENSOR_ADDRESS)}, (uint8_t)1);`,
    `  return Wire.read();`,
    `}`,
    ``,
    `long ${n}_capture(bool* jpeg) {`,
    `  // ${notes.setup}`,
    `  ${n}_write(${hex(r.test)}, ${hex(ARDUCAM_TEST_VALUE)});`,
    `  if (${n}_reg(${hex(r.test)}) != ${hex(ARDUCAM_TEST_VALUE)}) return -1;`,
    `  ${n}_sensor_write(${hex(OV2640.bank)}, 0x01);`,
    `  uint8_t low = ${n}_sensor(${hex(OV2640.chipIdLow)});`,
    `  if (${n}_sensor(${hex(OV2640.chipIdHigh)}) != ${hex(OV2640.pidHigh)} || (low != 0x41 && low != ${hex(OV2640.pidLow)})) return -2;`,
    `  ${n}_sensor_write(${hex(OV2640.reset)}, ${hex(OV2640.resetValue)});`,
    `  delay(${SENSOR_RESET_MS});`,
    `  // ${notes.tables}`,
    `  ${n}_sensor_write(${hex(OV2640.bank)}, 0x01);`,
    `  ${n}_sensor_write(${hex(OV2640.clock)}, 0x00);`,
    `  // ${notes.capture}`,
    `  ${n}_write(${hex(r.fifo)}, ${hex(r.clear)});`,
    `  ${n}_write(${hex(r.fifo)}, ${hex(r.clear)});`,
    `  ${n}_write(${hex(r.fifo)}, ${hex(r.start)});`,
    `  int waited = 0;`,
    `  while (!(${n}_reg(${hex(r.trig)}) & ${hex(r.capDone)})) {`,
    `    delay(1);`,
    `    if (++waited > ${CAPTURE_TIMEOUT_MS}) return -3;`,
    `  }`,
    `  long size = ${n}_reg(${hex(r.size1)}) | ((long)${n}_reg(${hex(r.size2)}) << 8) | ((long)(${n}_reg(${hex(r.size3)}) & 0x7F) << 16);`,
    `  if (size == 0) return -4;`,
    `  // ${notes.burst}`,
    `  digitalWrite(${cs}, LOW);`,
    `  SPI.transfer(${hex(r.burst)});`,
    `  uint8_t first = 0, second = 0, before = 0, last = 0;`,
    `  for (long i = 0; i < size; i++) {`,
    `    before = last;`,
    `    last = SPI.transfer(0x00);`,
    `    if (i == 0) first = last;`,
    `    if (i == 1) second = last;`,
    `  }`,
    `  digitalWrite(${cs}, HIGH);`,
    `  ${n}_write(${hex(r.fifo)}, ${hex(r.clear)});`,
    `  *jpeg = first == 0xFF && second == 0xD8 && before == 0xFF && last == 0xD9;`,
    `  return size;`,
    `}`,
  ];
}
