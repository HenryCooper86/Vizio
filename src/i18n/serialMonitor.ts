// The Serial Monitor in the console: every line of prose the console sketch
// prints, in English and Chinese. The sketch (src/sim/arduinoSketch.ts) and
// the shell that stands in for it (src/sim/arduinoShell.ts) both build their
// lines from these, so the two cannot drift apart. Device names (distance,
// servo1, motor_a ...) and command words (read, watch, stop, help, on, off)
// are protocol: they stay as typed in both languages. Every argument is a
// string; numbers arrive already formatted.

import type { Lang } from "./lang";
import { zhGap } from "./lang";

export interface SerialMonitorMessages {
  /** What the sketch prints at start. */
  banner(design: string, board: string): string[];
  /** The help text; `names` is the comma-joined device names, empty for none. */
  help(names: string): string[];
  unknownCommand(line: string): string;
  noDevice(name: string): string;
  notReadable(name: string): string;
  notSettable(name: string): string;
  /** A device on the bus that did not answer. */
  noAnswer(name: string): string;
  cameraPicture(name: string, size: string): string;
  cameraNotJpeg(name: string, size: string): string;
  cameraNoSpi(name: string): string;
  cameraNoSensor(name: string): string;
  cameraNoFrame(name: string): string;
  cameraEmpty(name: string): string;
  nothingToRead: string;
  badValue(name: string, hint: string): string;
  hintServo: string;
  hintMotor: string;
  hintSteps(max: string): string;
  hintRelay: string;
  hintText: string;
  hintPin: string;
  hintBusServo: string;
  hintMatrix: string;
  hintTm1637: string;
  hintDigits8: string;
  hintAlpha: string;
  hintEpaper: string;
  hintScreen: string;
  hintClock: string;
  hintLed: string;
  hintBuzzer: string;
  /** `max` is the strip's last LED number (its LED count minus 1). */
  hintPixels(max: string): string;
  // Readings.
  distance(name: string, cm: string): string;
  outOfRange(name: string): string;
  buttonPressed(name: string): string;
  buttonReleased(name: string): string;
  lineDark(name: string, volts: string): string;
  lineLight(name: string, volts: string): string;
  imu(name: string, ax: string, ay: string, az: string, gx: string, gy: string, gz: string, t: string): string;
  climate(name: string, celsius: string, humidity: string, hpa: string): string;
  lidar(name: string, count: string, a0: string, a1: string, d0: string, d1: string): string;
  lidarNone(name: string): string;
  rangeMm(name: string, mm: string): string;
  lux(name: string, lux: string): string;
  /** A BNO085 read: yaw, pitch and roll in degrees. */
  orientation(name: string, yaw: string, pitch: string, roll: string): string;
  /** A DS3231 read: the date and time it holds, "YYYY-MM-DD HH:MM:SS". */
  clock(name: string, text: string): string;
  /** A DS3231 set: the date and time just written. */
  clockSet(name: string, text: string): string;
  motionYes(name: string): string;
  motionNo(name: string): string;
  dht(name: string, celsius: string, humidity: string): string;
  dhtChecksum(name: string): string;
  /** `line` is one NMEA sentence, as the module sent it. */
  gpsLine(name: string, line: string): string;
  gpsNone(name: string): string;
  joystick(name: string, x: string, y: string): string;
  joystickPressed(name: string, x: string, y: string): string;
  joystickReleased(name: string, x: string, y: string): string;
  potValue(name: string, value: string): string;
  encoder(name: string, position: string): string;
  encoderPressed(name: string, position: string): string;
  encoderReleased(name: string, position: string): string;
  /** A driven motor's encoder: the cycles of A and B counted since the sketch started (forward is positive). */
  motorCount(name: string, count: string): string;
  pinValue(name: string, value: string): string;
  /** A bus servo's position, read back. */
  busServoAt(name: string, id: string, pos: string): string;
  /** A line the Bluetooth module received from the phone. */
  btReceived(name: string, text: string): string;
  // Confirmations.
  servo(name: string, deg: string): string;
  motorForward(name: string, pct: string): string;
  motorReverse(name: string, pct: string): string;
  /** A bridge with no speed pin wired: direction only. */
  motorForwardFull(name: string): string;
  motorReverseFull(name: string): string;
  motorStopped(name: string): string;
  stepper(name: string, steps: string): string;
  stepLimit(name: string, max: string): string;
  relayOn(name: string): string;
  relayOff(name: string): string;
  oledShown(name: string): string;
  epaperRefreshing(name: string): string;
  epaperBusy(name: string): string;
  epaperReady(name: string): string;
  ledOn(name: string): string;
  ledOff(name: string): string;
  ledDim(name: string, pct: string): string;
  buzzerSound(name: string, hz: string): string;
  buzzerOff(name: string): string;
  pixelsAll(name: string, r: string, g: string, b: string): string;
  pixelsOne(name: string, n: string, r: string, g: string, b: string): string;
  pixelsOff(name: string): string;
  busServoMoved(name: string, id: string, pos: string): string;
  busNoAnswer(name: string, id: string): string;
  /** SoftwareSerial (Uno, Nano) cannot reach the bus servo's baud rate. */
  busServoSlow(name: string): string;
  btSent(name: string, text: string): string;
  watching(name: string, ms: string): string;
  watchStopped: string;
  watchNone: string;
  watchUsage: string;
  // Notes the shell adds after a reading or a command; the sketch cannot print them. They start with an info sign.
  /** The device is in the design but the console does not simulate it; `why` says why. */
  notSimulated(name: string, why: string): string;
  /** A pin<N> read with no simulated device on the pin. */
  nothingDrives(name: string): string;
  whyNoModel: string;
  whyUnpowered: string;
  whyUsbOnly: string;
  /** A servo on the outputs of a PWM driver (a PCA9685) that isn't ready: the driver's warning, or null when it has no power. */
  whyViaDriver(driver: string, what: string | null): string;
  /** The module is not listening at the sketch's baud rate (it is in AT mode). */
  btBaud(name: string, baud: string): string;
  /** Extra help lines for the devices that need them. */
  helpBusServo: string;
  helpBluetooth: string;
  /** Printed once at start when the sketch was built without the Adafruit NeoPixel library. */
  pixelsMissing: string;
  helpLed: string;
  helpBuzzer: string;
  helpPixels: string;
  helpClock: string;
  helpScreen: string;
  /** Comments in the sketch. */
  comments: {
    protocol: string;
    servo: string;
    relay: string;
    lidarSlow: string;
    standby: string;
    /** The DRV8833's SLP, pulled low on the board. */
    sleep: string;
    /** The DRV8833 has no speed pin: PWM goes on the input for the direction. */
    twoInput: string;
    stepper: string;
    imuWake: string;
    climate: string;
    climateCompensate: string;
    /** The BH1750 in plain Wire code. */
    lux: string;
    /** The BNO085 in plain Wire code: SHTP packets in, a quaternion out, turned into yaw, pitch and roll. */
    orientation: string;
    /** The DS3231 read in plain Wire code. */
    clock: string;
    /** The DS3231 set in plain Wire code. */
    clockSet: string;
    /** The VL53L0X's single-shot range in plain Wire code, and what a real sensor needs besides. */
    tof: string;
    /** The DHT22's start pulse, the 40 timed bits and the two-second rule. */
    dht: string;
    /** The NEO-6M's sentences: skip to the next $ and read one line. */
    gps: string;
    /** analogRead's range on an Uno or Nano (10 bits) and on an ESP32 (12 bits). */
    analogAvr: string;
    analogEsp: string;
    /** A switch that only pulls its pin to ground needs the internal pull-up. */
    switchPullup: string;
    /** The encoder's polling decoder: the table of steps and four steps to a detent. */
    encoder: string;
    esp32Servo: string;
    oledRows: string;
    lcdPort: string;
    lcdNibble: string;
    lcdBegin: string;
    lcdRows: string;
    matrixSend: string;
    matrixBegin: string;
    matrixRows: string;
    tmFont: string;
    tmBits: string;
    digitsCodeB: string;
    alphaFont: string;
    alphaRam: string;
    epaperSpi: string;
    epaperInit: string;
    epaperWait: string;
    busServo: string;
    busServoSlow: string;
    btReceive: string;
    /** The PCA9685's wake-up in setup(): asleep to set 50 Hz, then awake. */
    servoDriver: string;
    /** How a servo's angle becomes the PCA9685 channel's counts. */
    servoDriverPulse: string;
    /** analogWrite's 0-255 and the percentage the console takes. */
    led: string;
    /** What tone() makes, and that noTone() stops it. */
    buzzer: string;
    /** The NeoPixel library to install, and the strip's colour order and speed. */
    pixels: string;
    /** LED numbers start at 0 and show() sends the colours. */
    pixelsShow: string;
    /** How the command line becomes up to four whole numbers. */
    parseNumbers: string;
    screenColour: string;
    screenSpi: string;
    cameraSpi: string;
    /** Above the stand-in strip class used when the NeoPixel library is missing. */
    pixelsMissing: string;
  };
}

const en: SerialMonitorMessages = {
  banner: (design, board) => [`Vizio console: ${design}`, `Board: ${board}. Serial at 115200.`, "Type help for the commands."],
  help: (names) => [
    "Commands:",
    "  read              read every sensor",
    "  read <name>       read one device",
    "  <name> <value>    set an output: servo1 90, motor_a 200, stepper 200, relay on, oled hello",
    "  watch <name> [ms] print a reading every ms (default 500)",
    "  stop              stop watching",
    "  help              this list",
    names ? `Devices: ${names}` : "Devices: none wired yet",
  ],
  unknownCommand: (line) => `unknown command: ${line}. Type help.`,
  noDevice: (name) => `no device named ${name}.`,
  notReadable: (name) => `${name}: nothing to read, it is an output.`,
  notSettable: (name) => `${name}: cannot be set, it only gives readings.`,
  noAnswer: (name) => `${name}: no answer`,
  cameraPicture: (name, size) => `${name}: picture taken, ${size} bytes, a JPEG (it starts FF D8 and ends FF D9)`,
  cameraNotJpeg: (name, size) => `${name}: ${size} bytes came back, but they are not a JPEG`,
  cameraNoSpi: (name) => `${name}: no answer on SPI: the test register did not echo; check CS, MOSI, MISO, SCK and GND`,
  cameraNoSensor: (name) => `${name}: no OV2640 answered on I2C; check SDA, SCL and power`,
  cameraNoFrame: (name) => `${name}: the capture never finished; the sensor sends nothing until it is set up`,
  cameraEmpty: (name) => `${name}: the capture finished but the FIFO is empty`,
  nothingToRead: "nothing to read",
  badValue: (name, hint) => `${name}: ${hint}`,
  hintServo: "give an angle from 0 to 180",
  hintMotor: "give a speed from -255 to 255",
  hintSteps: (max) => `give a number of steps, - for the other way (at most ${max})`,
  hintRelay: "say on or off",
  hintText: "give some text to show",
  hintPin: "give 0 or 1",
  hintBusServo: "give an ID and a position from 0 to 4095, or only an ID to read where it is",
  hintMatrix: "say on or off, or give 16 hex digits: two for each row, top row first",
  hintTm1637: "give up to 4 characters to show: digits, letters, - and a space; a . after one lights its point",
  hintDigits8: "give up to 8 characters to show: digits, - E H L P and a space; a . after one lights its point",
  hintAlpha: "give up to 4 characters to show: letters, digits and symbols; a . after one lights its point",
  hintEpaper: "say white, black, stripes or box",
  hintScreen: "give a colour (black, white, red, green, blue, yellow, cyan, magenta, or 4 hex digits of RGB565), text and the words to show, or rect x y w h and a colour",
  hintClock: "give a date and time as YYYY-MM-DD HH:MM:SS between 2000 and 2099, for example 2026-11-23 14:05:09",
  hintLed: "say on, off, or a brightness from 0 to 100",
  hintBuzzer: "give a frequency from 31 to 20000 Hz, or say off",
  hintPixels: (max) => `say off, or red green blue from 0 to 255 for every LED, or an LED number from 0 to ${max} first for one LED`,
  distance: (name, cm) => `${name}: ${cm} cm`,
  outOfRange: (name) => `${name}: out of range`,
  buttonPressed: (name) => `${name}: pressed`,
  buttonReleased: (name) => `${name}: released`,
  lineDark: (name, v) => `${name}: dark ${v} V`,
  lineLight: (name, v) => `${name}: light ${v} V`,
  imu: (name, ax, ay, az, gx, gy, gz, t) =>
    `${name}: ax ${ax} g ay ${ay} g az ${az} g gx ${gx} dps gy ${gy} dps gz ${gz} dps t ${t} C`,
  climate: (name, c, h, p) => `${name}: ${c} C, humidity ${h} %, pressure ${p} hPa`,
  lidar: (name, count, a0, a1, d0, d1) => `${name}: ${count} points, ${a0}-${a1} deg, ${d0}-${d1} mm`,
  lidarNone: (name) => `${name}: no data`,
  rangeMm: (name, mm) => `${name}: ${mm} mm`,
  lux: (name, lux) => `${name}: ${lux} lx`,
  orientation: (name, yaw, pitch, roll) => `${name}: yaw ${yaw} deg, pitch ${pitch} deg, roll ${roll} deg`,
  clock: (name, text) => `${name}: ${text}`,
  clockSet: (name, text) => `${name}: set to ${text}`,
  motionYes: (name) => `${name}: detected`,
  motionNo: (name) => `${name}: none`,
  dht: (name, c, h) => `${name}: ${c} C, humidity ${h} %`,
  dhtChecksum: (name) => `${name}: checksum error`,
  gpsLine: (name, line) => `${name}: ${line}`,
  gpsNone: (name) => `${name}: no data`,
  joystick: (name, x, y) => `${name}: x ${x}, y ${y}`,
  joystickPressed: (name, x, y) => `${name}: x ${x}, y ${y}, pressed`,
  joystickReleased: (name, x, y) => `${name}: x ${x}, y ${y}, released`,
  potValue: (name, v) => `${name}: ${v}`,
  encoder: (name, pos) => `${name}: position ${pos}`,
  encoderPressed: (name, pos) => `${name}: position ${pos}, pressed`,
  encoderReleased: (name, pos) => `${name}: position ${pos}, released`,
  motorCount: (name, n) => `${name}: count ${n}`,
  pinValue: (name, v) => `${name}: ${v}`,
  busServoAt: (name, id, pos) => `${name}: ID ${id} is at ${pos}`,
  btReceived: (name, text) => `${name}: received "${text}"`,
  servo: (name, deg) => `${name}: ${deg} deg`,
  motorForward: (name, pct) => `${name}: forward ${pct}%`,
  motorReverse: (name, pct) => `${name}: reverse ${pct}%`,
  motorForwardFull: (name) => `${name}: forward`,
  motorReverseFull: (name) => `${name}: reverse`,
  motorStopped: (name) => `${name}: stopped`,
  stepper: (name, steps) => `${name}: ${steps} steps`,
  stepLimit: (name, max) => `${name}: too many steps, at most ${max}`,
  relayOn: (name) => `${name}: on`,
  relayOff: (name) => `${name}: off`,
  oledShown: (name) => `${name}: shown`,
  epaperRefreshing: (name) => `${name}: refreshing, BUSY stays high for about 2 s`,
  epaperBusy: (name) => `${name}: BUSY is high, the panel is refreshing`,
  epaperReady: (name) => `${name}: BUSY is low, ready`,
  ledOn: (name) => `${name}: on`,
  ledOff: (name) => `${name}: off`,
  ledDim: (name, pct) => `${name}: ${pct}%`,
  buzzerSound: (name, hz) => `${name}: ${hz} Hz`,
  buzzerOff: (name) => `${name}: off`,
  pixelsAll: (name, r, g, b) => `${name}: all LEDs set to ${r} ${g} ${b}`,
  pixelsOne: (name, n, r, g, b) => `${name}: LED ${n} set to ${r} ${g} ${b}`,
  pixelsOff: (name) => `${name}: off`,
  busServoMoved: (name, id, pos) => `${name}: ID ${id} to ${pos}`,
  busNoAnswer: (name, id) => `${name}: no servo answered at ID ${id}`,
  busServoSlow: (name) => `${name}: SoftwareSerial cannot run at 1000000 baud; use a board with a spare hardware serial port`,
  btSent: (name, text) => `${name}: sent "${text}"`,
  watching: (name, ms) => `watching ${name} every ${ms} ms`,
  watchStopped: "stopped watching",
  watchNone: "not watching anything",
  watchUsage: "watch <name> [ms], with ms from 50 to 60000",
  notSimulated: (name, why) => `\u2139 note: ${name} isn't simulated: ${why}`,
  nothingDrives: (name) => `\u2139 note: nothing drives ${name}; the board reads its pull`,
  whyNoModel: "no simulation for this part yet",
  whyUnpowered: "it has no power",
  whyUsbOnly: "its jumper is on B, so only a computer's USB reaches it",
  whyViaDriver: (driver, what) => `it is driven through ${driver}, ${what ? `and ${what.replace(/\.$/, "")}` : "which has no power"}`,
  btBaud: (name, baud) => `\u2139 note: ${name} is not listening at 9600 baud (it talks at ${baud}, which is AT mode while EN is high)`,
  helpBusServo: "  servo <id> <pos>  turn a bus servo to 0-4095 (servo <id> reads where it is)",
  helpBluetooth: "  bt <text>         send a line through the Bluetooth module; lines from the phone print as they arrive",
  pixelsMissing: "The Adafruit NeoPixel library is not installed, so the LED strip is not driven. Install it from the Library Manager.",
  helpLed: "  led1 on|off|40    light an LED, switch it off, or dim it to a percentage",
  helpBuzzer: "  buzzer1 2000      sound a buzzer at a frequency in Hz (buzzer1 off silences it)",
  helpPixels: "  pixels1 255 0 0   colour every LED of a strip; pixels1 3 0 0 255 does LED 3 only; pixels1 off clears it",
  helpClock: "  setclock 2026-11-23 14:05:09   set the DS3231 clock (24-hour time); read clock shows it",
  helpScreen: "  screen blue   fill a colour screen; screen text Hello writes a line at the top; screen rect 10 10 50 30 red draws a box",
  comments: {
    protocol: "One command per line, as the Serial Monitor sends it. Type help to see them.",
    servo: "1000 to 2000 microseconds is 0 to 180 degrees",
    relay: "Most relay modules are active LOW: LOW switches the relay on",
    lidarSlow: "SoftwareSerial may be too slow for this baud rate: use a hardware serial port if you can",
    standby: "STBY must be HIGH for the driver to run",
    sleep: "SLP must be HIGH for the driver to run (the board pulls it low)",
    twoInput: "No speed pin: PWM goes on the input for the direction, the other input stays LOW",
    stepper: "EN is active LOW; each STEP pulse is one step, DIR picks the way",
    imuWake: "wake the MPU-6050 from sleep",
    climate: "BME280: read its calibration, then take one forced measurement (humidity, temperature and pressure x1) and read the 8 data bytes. The address is 0x77, or 0x76 with SDO wired to GND",
    climateCompensate: "the compensation formulas in double precision from the BME280 data sheet (Bosch, section 8.1)",
    clock: "DS3231 at 0x68: set the register pointer to 00h, read 7 bytes (seconds, minutes, hours, weekday, date, month, year), all BCD. Bit 6 of the hours register says 12-hour mode (bit 5 is then PM, otherwise it is the 20-hour bit), and bit 7 of the month register is the century",
    clockSet: "DS3231 at 0x68: write register 00h and the seven bytes after it in one go (BCD, 24-hour mode, the weekday as 1 to 7). Writing the seconds register restarts the second",
    orientation: "BNO085 at 0x4A (0x4B with DI high), speaking SHTP: send a Set Feature packet on channel 2 for the rotation vector (0x05), then read the 4-byte header, learn the length, and read the packet again at that length (skip a base timestamp record, 0xFB, if one comes first). The report holds a quaternion as four Q14 numbers; yaw, pitch and roll are worked out from it. A library such as Adafruit_BNO08x does all of this and more",
    lux: "BH1750 at 0x23 (0x5C with ADDR at 0.7 x VCC or more): send 0x10 (continuous H-resolution mode, which also powers it on), wait 180 ms, read two bytes, high first. Lux is the 16-bit count divided by 1.2 (ROHM data sheet)",
    tof: "VL53L0X at 0x29: start one measurement (register 0x00), wait for the interrupt status (0x13), read the distance in mm from 0x1E and 0x1F, then clear the interrupt (0x0B). A real sensor needs the long initialisation sequence from a library (Adafruit_VL53L0X or Pololu's VL53L0X) for accurate results",
    dht: "DHT22: pull the data line low for at least 1 ms, let go, then time the 40 bits it sends (a high longer than about 50 microseconds is a 1). The bytes are humidity x10, temperature x10 (the top bit is the sign) and a checksum. Read it no more than once every 2 seconds",
    gps: "NEO-6M: it sends NMEA sentences at 9600 baud once a second. Skip to the next $, then read one line",
    analogAvr: "analogRead gives 0 to 1023 on this board (10 bits, 5 V reference)",
    analogEsp: "analogRead gives 0 to 4095 on this board (12 bits, 3.3 V range)",
    switchPullup: "SW only pulls its line to ground when pressed, so the board's internal pull-up holds it high otherwise",
    encoder: "Quadrature decoder: the table gives -1, 0 or +1 for each change of the two pins, and four steps are one detent (clockwise is positive)",
    esp32Servo: "ESP32Servo by Kevin Harrington: install it from the Library Manager",
    oledRows: "16 characters a row, 4 rows, 16 pixels apart",
    lcdPort: "The I2C backpack is a port expander: bit 0 is RS, bit 2 is E, bit 3 the backlight, bits 4 to 7 the display's D4 to D7",
    lcdNibble: "The display takes four bits on each falling edge of E",
    lcdBegin: "HD44780 start-up: three times 8-bit mode, then 4-bit mode, 2 lines, display on, count up, clear",
    lcdRows: "16 characters a row, 2 rows: the first row starts at address 0x00, the second at 0x40",
    matrixSend: "MAX7219: 16 bits, the register first and then its value, taken when CS goes high",
    matrixBegin: "MAX7219 start-up: display test off, no decoding, all 8 rows, low brightness, clear, then leave shutdown",
    matrixRows: "Registers 1 to 8 are the rows, top first; two hex digits a row",
    tmFont: "Segments of ASCII 32 to 95 (bit 0 is segment a, bit 6 g, bit 7 the point), from Adafruit's LED Backpack library's seven-segment font",
    tmBits: "TM1637: not I2C. A frame starts when DIO falls while CLK is high and ends when DIO rises while CLK is high; each byte goes low bit first, then a ninth clock for the chip's ACK",
    digitsCodeB: "Code B decoding for all 8 digits: the low four bits pick 0-9, -, E, H, L, P or blank, bit 7 is the point; digit 1 is the rightmost",
    alphaFont: "Segments of ASCII 32 to 95 as 14-segment words (bit 14 is the point), from Adafruit's LED Backpack library's alphanumeric font",
    alphaRam: "HT16K33 at 0x70: 0x21 oscillator on, 0x81 display on, 0xEF full brightness; RAM address 0 takes four 16-bit words, low byte first",
    epaperSpi: "SSD1680 over software SPI, mode 0 (CLK idles low, most significant bit first); DC low sends a command, DC high sends data",
    epaperInit: "Hardware reset, SW reset, 250 gate lines, data entry mode 3, the RAM window, the picture into the BW RAM (0 is black), then display update 0xF7 and master activation",
    epaperWait: "BUSY is high while the chip works: do not send anything until it is low",
    busServo: "SCServo by Feetech: install it from the Library Manager. WritePosEx(id, position, speed, acceleration); 4096 steps are one turn",
    busServoSlow: "SoftwareSerial cannot reach 1000000 baud: use a board with a spare hardware serial port",
    btReceive: "lines the phone sends arrive here, one per line",
    servoDriver: "PCA9685 at 0x40: put it to sleep to set 50 Hz (PRE_SCALE 121 = round(25 MHz / (4096 x 50 Hz)) - 1, written only while asleep), then wake it with register auto-increment on",
    servoDriverPulse: "1000 to 2000 microseconds is 0 to 180 degrees; one count is 122 / 25 = 4.88 microseconds, so the pulse ends at count us * 25 / 122, rounded",
    led: "analogWrite takes 0 to 255; the console's percentage is scaled to that and rounded",
    buzzer: "tone() makes a 50 % square wave at the frequency (31 Hz is the lowest an Uno can make); noTone() stops it",
    pixels: "Adafruit NeoPixel by Adafruit: install it from the Library Manager. NEO_GRB + NEO_KHZ800 is the order and speed of WS2812B strips",
    pixelsShow: "LED numbers start at 0; nothing lights until show() sends the colours to the strip",
    pixelsMissing: "Adafruit NeoPixel is not installed: this stand-in lets the sketch compile, and the strip is not driven. Install the library from the Library Manager",
    parseNumbers: "split the words on spaces; -1 when one is not a whole number or there are more than max",
    screenColour: "A colour word as RGB565: one of the names, or four hex digits; -1 for anything else",
    screenSpi: "Start the board's SPI port for the colour screen: SCK and MOSI carry its bytes",
    cameraSpi: "Start the board's SPI port for the camera: MOSI sends its commands, MISO brings the picture back",
  },
};

const zh: SerialMonitorMessages = {
  banner: (design, board) => [`Vizio 控制台：${design}`, `主板：${board}，串口 115200。`, "输入 help 查看命令。"],
  help: (names) => [
    "命令：",
    "  read              读取所有传感器",
    "  read <name>       读取一个设备",
    "  <name> <value>    设置输出：servo1 90、motor_a 200、stepper 200、relay on、oled hello",
    "  watch <name> [ms] 每隔 ms 毫秒输出一次读数（默认 500）",
    "  stop              停止监视",
    "  help              显示本列表",
    names ? `设备：${names}` : "设备：还没有连接任何设备",
  ],
  unknownCommand: (line) => `未知命令：${line}。输入 help 查看命令。`,
  noDevice: (name) => `没有名为 ${name} 的设备。`,
  notReadable: (name) => `${name}：没有可读取的内容，它是输出。`,
  notSettable: (name) => `${name}：不能设置，它只提供读数。`,
  noAnswer: (name) => `${name}：没有应答`,
  cameraPicture: (name, size) => `${name}：已拍摄，${size} 字节，是 JPEG（以 FF D8 开头，以 FF D9 结尾）`,
  cameraNotJpeg: (name, size) => `${name}：读回了 ${size} 字节，但不是 JPEG`,
  cameraNoSpi: (name) => `${name}：SPI 上没有应答：测试寄存器没有回显；请检查 CS、MOSI、MISO、SCK 和 GND`,
  cameraNoSensor: (name) => `${name}：I2C 上没有 OV2640 应答；请检查 SDA、SCL 和电源`,
  cameraNoFrame: (name) => `${name}：拍摄一直没有完成；传感器在设置好之前不会输出图像`,
  cameraEmpty: (name) => `${name}：拍摄已完成，但 FIFO 是空的`,
  nothingToRead: "没有可读取的内容",
  badValue: (name, hint) => `${name}：${hint}`,
  hintServo: "请给出 0 到 180 的角度",
  hintMotor: "请给出 -255 到 255 的速度",
  hintSteps: (max) => `请给出步数，负数为反方向（最多 ${max}）`,
  hintRelay: "请输入 on 或 off",
  hintText: "请给出要显示的文字",
  hintPin: "请给出 0 或 1",
  hintBusServo: "请给出 ID 和 0 到 4095 的位置，或只给 ID 来读取当前位置",
  hintMatrix: "请输入 on 或 off；或给出 16 个十六进制数字：每行两个，从最上面一行开始",
  hintTm1637: "请给出最多 4 个要显示的字符：数字、字母、- 和空格；字符后面的 . 会点亮它的小数点",
  hintDigits8: "请给出最多 8 个要显示的字符：数字、- E H L P 和空格；字符后面的 . 会点亮它的小数点",
  hintAlpha: "请给出最多 4 个要显示的字符：字母、数字和符号；字符后面的 . 会点亮它的小数点",
  hintEpaper: "请输入 white、black、stripes 或 box",
  hintScreen: "请给出一种颜色（black、white、red、green、blue、yellow、cyan、magenta，或 4 位十六进制的 RGB565 值）；或 text 加要显示的文字；或 rect x y w h 加一种颜色",
  hintClock: "请按 YYYY-MM-DD HH:MM:SS 给出 2000 到 2099 年之间的日期和时间，例如 2026-11-23 14:05:09",
  hintLed: "请输入 on、off，或 0 到 100 的亮度",
  hintBuzzer: "请给出 31 到 20000 Hz 的频率，或输入 off",
  hintPixels: (max) => `请输入 off；或给出 0 到 255 的红、绿、蓝三个值，让所有灯珠同色；或先给出 0 到 ${max} 的灯珠编号，只设置那一颗`,
  distance: (name, cm) => `${name}: ${cm} 厘米`,
  outOfRange: (name) => `${name}: 超出范围`,
  buttonPressed: (name) => `${name}: 按下`,
  buttonReleased: (name) => `${name}: 松开`,
  lineDark: (name, v) => `${name}: 深色 ${v} V`,
  lineLight: (name, v) => `${name}: 浅色 ${v} V`,
  imu: (name, ax, ay, az, gx, gy, gz, t) =>
    `${name}: ax ${ax} g ay ${ay} g az ${az} g gx ${gx} 度/秒 gy ${gy} 度/秒 gz ${gz} 度/秒 温度 ${t} °C`,
  climate: (name, c, h, p) => `${name}: 温度 ${c} °C，湿度 ${h}%，气压 ${p} hPa`,
  lidar: (name, count, a0, a1, d0, d1) => `${name}: ${count} 个点，${a0}-${a1} 度，${d0}-${d1} 毫米`,
  lidarNone: (name) => `${name}: 没有数据`,
  rangeMm: (name, mm) => `${name}: ${mm} 毫米`,
  lux: (name, lux) => `${name}: ${lux} lx`,
  orientation: (name, yaw, pitch, roll) => `${name}: 偏航 ${yaw} 度，俯仰 ${pitch} 度，横滚 ${roll} 度`,
  clock: (name, text) => `${name}: ${text}`,
  clockSet: (name, text) => `${name}: 已设为 ${text}`,
  motionYes: (name) => `${name}: 检测到活动`,
  motionNo: (name) => `${name}: 没有检测到`,
  dht: (name, c, h) => `${name}: 温度 ${c} °C，湿度 ${h}%`,
  dhtChecksum: (name) => `${name}: 校验错误`,
  gpsLine: (name, line) => `${name}: ${line}`,
  gpsNone: (name) => `${name}: 没有数据`,
  joystick: (name, x, y) => `${name}: x ${x}，y ${y}`,
  joystickPressed: (name, x, y) => `${name}: x ${x}，y ${y}，按下`,
  joystickReleased: (name, x, y) => `${name}: x ${x}，y ${y}，松开`,
  potValue: (name, v) => `${name}: ${v}`,
  encoder: (name, pos) => `${name}: 位置 ${pos}`,
  encoderPressed: (name, pos) => `${name}: 位置 ${pos}，按下`,
  encoderReleased: (name, pos) => `${name}: 位置 ${pos}，松开`,
  motorCount: (name, n) => `${name}: 计数 ${n}`,
  pinValue: (name, v) => `${name}: ${v}`,
  busServoAt: (name, id, pos) => `${name}: ID ${id} 在 ${pos}`,
  btReceived: (name, text) => `${name}: 收到“${text}”`,
  servo: (name, deg) => `${name}: ${deg} 度`,
  motorForward: (name, pct) => `${name}: 正转 ${pct}%`,
  motorReverse: (name, pct) => `${name}: 反转 ${pct}%`,
  motorForwardFull: (name) => `${name}: 正转`,
  motorReverseFull: (name) => `${name}: 反转`,
  motorStopped: (name) => `${name}: 已停止`,
  stepper: (name, steps) => `${name}: ${steps} 步`,
  stepLimit: (name, max) => `${name}：步数太多，最多 ${max} 步`,
  relayOn: (name) => `${name}: 吸合`,
  relayOff: (name) => `${name}: 未吸合`,
  oledShown: (name) => `${name}: 已显示`,
  epaperRefreshing: (name) => `${name}: 正在刷新，BUSY 会保持高电平约 2 秒`,
  epaperBusy: (name) => `${name}: BUSY 为高电平，屏幕正在刷新`,
  epaperReady: (name) => `${name}: BUSY 为低电平，已就绪`,
  ledOn: (name) => `${name}: 亮`,
  ledOff: (name) => `${name}: 灭`,
  ledDim: (name, pct) => `${name}: 亮度 ${pct}%`,
  buzzerSound: (name, hz) => `${name}: ${hz} Hz`,
  buzzerOff: (name) => `${name}: 已静音`,
  pixelsAll: (name, r, g, b) => `${name}: 所有灯珠已设为 ${r} ${g} ${b}`,
  pixelsOne: (name, n, r, g, b) => `${name}: 第 ${n} 号灯珠已设为 ${r} ${g} ${b}`,
  pixelsOff: (name) => `${name}: 已全部熄灭`,
  busServoMoved: (name, id, pos) => `${name}: ID ${id} 转到 ${pos}`,
  busNoAnswer: (name, id) => `${name}：ID ${id} 没有舵机应答`,
  busServoSlow: (name) => `${name}：SoftwareSerial 跑不到 1000000 波特率；请用有空闲硬件串口的主板`,
  btSent: (name, text) => `${name}: 已发送“${text}”`,
  watching: (name, ms) => `正在监视 ${name}，每 ${ms} 毫秒一次`,
  watchStopped: "已停止监视",
  watchNone: "没有在监视任何设备",
  watchUsage: "watch <name> [ms]，ms 取 50 到 60000",
  notSimulated: (name, why) => `\u2139 注意：${name} 没有被模拟：${why}`,
  nothingDrives: (name) => `\u2139 注意：没有任何东西驱动 ${name}；主板读到的是它的上拉或下拉电平`,
  whyNoModel: "这个零件还没有模拟",
  whyUnpowered: "它没有供电",
  whyUsbOnly: "它的跳线帽在 B，只有电脑的 USB 能控制它",
  whyViaDriver: (driver, what) => `它经过${zhGap("过", driver[0] ?? "")}${driver}${zhGap(driver.slice(-1), "驱")}驱动，${what ? what.replace(/。$/, "") : "而它没有供电"}`,
  btBaud: (name, baud) => `\u2139 注意：${name} 没有在 9600 波特率监听（它现在是 ${baud}，EN 为高电平时就是 AT 模式）`,
  helpBusServo: "  servo <id> <pos>  把总线舵机转到 0-4095（servo <id> 读取当前位置）",
  helpBluetooth: "  bt <text>         通过蓝牙模块发送一行；手机发来的行会在到达时打印",
  pixelsMissing: "没有安装 Adafruit NeoPixel 库，所以灯带不会被驱动。请在库管理器中安装它。",
  helpLed: "  led1 on|off|40    点亮 LED、熄灭它，或调到某个百分比的亮度",
  helpBuzzer: "  buzzer1 2000      让蜂鸣器按某个频率（Hz）发声（buzzer1 off 让它静音）",
  helpPixels: "  pixels1 255 0 0   让灯带上所有灯珠同色；pixels1 3 0 0 255 只设置 3 号灯珠；pixels1 off 全部熄灭",
  helpClock: "  setclock 2026-11-23 14:05:09   设置 DS3231 的时钟（24 小时制）；read clock 显示当前时间",
  helpScreen: "  screen blue   把彩色屏幕涂成一种颜色；screen text Hello 在最上面写一行字；screen rect 10 10 50 30 red 画一个方块",
  comments: {
    protocol: "每行一条命令，由串口监视器发来。输入 help 查看命令。",
    servo: "1000 到 2000 微秒对应 0 到 180 度",
    relay: "多数继电器模块低电平有效：LOW 时继电器吸合",
    lidarSlow: "SoftwareSerial 的速度可能跟不上这个波特率：能用硬件串口就用硬件串口",
    standby: "STBY 必须为 HIGH，驱动板才会工作",
    sleep: "SLP 必须为 HIGH，驱动板才会工作（板上把它拉低了）",
    twoInput: "没有调速引脚：PWM 加在对应方向的输入上，另一个输入保持 LOW",
    stepper: "EN 低电平有效；每个 STEP 脉冲走一步，DIR 决定方向",
    imuWake: "唤醒 MPU-6050（它上电时处于睡眠）",
    climate: "BME280：先读出校准参数，再做一次强制测量（湿度、温度、气压都是 1 倍过采样），然后读 8 个数据字节。地址是 0x77，SDO 接 GND 时是 0x76",
    climateCompensate: "BME280 数据手册（Bosch，8.1 节）里的双精度补偿公式",
    clock: "DS3231 地址 0x68：先把寄存器指针设为 00h，再读 7 个字节（秒、分、时、星期、日、月、年），全是 BCD 码。时寄存器的第 6 位表示 12 小时制（此时第 5 位是下午标志，否则是 20 小时位），月寄存器的第 7 位是世纪位",
    clockSet: "DS3231 地址 0x68：一次写入寄存器 00h 以及后面的 7 个字节（BCD 码，24 小时制，星期取 1 到 7）。写入秒寄存器会让秒重新开始计时",
    orientation: "BNO085 地址 0x4A（DI 为高电平时是 0x4B），使用 SHTP 协议：先在通道 2 上发送一个 Set Feature 数据包打开旋转矢量（0x05），再读 4 字节包头得到长度，然后按这个长度重新读取整个数据包（如果前面有一条基准时间戳记录 0xFB，就跳过它）。报告里是四个 Q14 数表示的四元数，偏航、俯仰和横滚由它算出。Adafruit_BNO08x 这样的库会做这一切，而且做得更多",
    lux: "BH1750 地址 0x23（ADDR 电压达到 0.7 × VCC 或更高时为 0x5C）：发送 0x10（连续高分辨率模式，同时开机），等 180 毫秒，读两个字节，高字节在前。光照度（lux）等于 16 位计数值除以 1.2（ROHM 数据手册）",
    tof: "VL53L0X 地址 0x29：先启动一次测量（寄存器 0x00），等中断状态（0x13）置位，再从 0x1E 和 0x1F 读出以毫米为单位的距离，最后清除中断（0x0B）。真正的传感器还需要库（Adafruit_VL53L0X 或 Pololu 的 VL53L0X）里那一长串初始化步骤，读数才准确",
    dht: "DHT22：先把数据线拉低至少 1 毫秒，再松开，然后计时它发来的 40 位数据（高电平超过约 50 微秒就是 1）。这几个字节依次是湿度 ×10、温度 ×10（最高位是符号）和校验和。两次读取之间至少隔 2 秒",
    gps: "NEO-6M：它以 9600 波特率每秒发送一次 NMEA 语句。先跳到下一个 $，再读一行",
    analogAvr: "在这块主板上 analogRead 的结果是 0 到 1023（10 位，5 V 参考电压）",
    analogEsp: "在这块主板上 analogRead 的结果是 0 到 4095（12 位，3.3 V 量程）",
    switchPullup: "SW 只在按下时把线拉到 GND，所以其余时候要靠主板的内部上拉把它拉高",
    encoder: "正交解码：表里给出两个引脚每次变化对应的 -1、0 或 +1，四步算一格（顺时针为正）",
    esp32Servo: "ESP32Servo（作者 Kevin Harrington）：请在库管理器中安装",
    oledRows: "每行 16 个字符，共 4 行，行距 16 像素",
    lcdPort: "I2C 转接板是一个端口扩展芯片：第 0 位是 RS，第 2 位是 E，第 3 位是背光，第 4 到 7 位是显示屏的 D4 到 D7",
    lcdNibble: "显示屏在 E 的每个下降沿读取四位数据",
    lcdBegin: "HD44780 的上电初始化：先发三次 8 位模式，再切到 4 位模式，两行显示，打开显示，地址递增，清屏",
    lcdRows: "每行 16 个字符，共 2 行：第一行从地址 0x00 开始，第二行从 0x40 开始",
    matrixSend: "MAX7219：共 16 位，先发寄存器地址再发数值，在 CS 变高时生效",
    matrixBegin: "MAX7219 的上电初始化：关闭显示测试，不译码，扫描全部 8 行，低亮度，清屏，然后退出关断模式",
    matrixRows: "寄存器 1 到 8 对应各行，从最上面一行开始；每行两个十六进制数字",
    tmFont: "ASCII 32 到 95 的段码（第 0 位是 a 段，第 6 位是 g 段，第 7 位是小数点），取自 Adafruit LED Backpack 库的七段字库",
    tmBits: "TM1637：不是 I2C。CLK 为高时 DIO 变低表示一帧开始，CLK 为高时 DIO 变高表示一帧结束；每个字节先发低位，之后再来第 9 个时钟，用于芯片的 ACK",
    digitsCodeB: "8 位全部用 Code B 译码：低 4 位选 0-9、-、E、H、L、P 或空白，第 7 位是小数点；第 1 位是最右边那位",
    alphaFont: "ASCII 32 到 95 的 14 段字码（第 14 位是小数点），取自 Adafruit LED Backpack 库的字母数字字库",
    alphaRam: "HT16K33，地址 0x70：0x21 打开振荡器，0x81 打开显示，0xEF 最大亮度；RAM 地址 0 起写入四个 16 位字，低字节在前",
    epaperSpi: "SSD1680，软件 SPI，模式 0（CLK 空闲为低，先发最高位）；DC 为低发命令，DC 为高发数据",
    epaperInit: "硬件复位、软件复位、250 行栅极、数据输入模式 3、RAM 窗口，把画面写入 BW RAM（0 为黑），再设显示更新 0xF7 并执行主激活",
    epaperWait: "芯片工作时 BUSY 为高电平：在它变低之前不要发送任何东西",
    busServo: "SCServo（作者 Feetech）：请在库管理器中安装。WritePosEx(id, position, speed, acceleration)；4096 步为一圈",
    busServoSlow: "SoftwareSerial 跑不到 1000000 波特率：请用有空闲硬件串口的主板",
    btReceive: "手机发来的内容会到这里，每行一条",
    servoDriver: "PCA9685 地址 0x40：先让芯片睡眠，设为 50 Hz（预分频值 121，只有睡眠时才能写入），再唤醒它，并打开寄存器地址自动递增",
    servoDriverPulse: "1000 到 2000 微秒对应 0 到 180 度；每个计数是 122 / 25 = 4.88 微秒，所以脉冲在第 us × 25 / 122 个计数处结束（四舍五入）",
    led: "analogWrite 取 0 到 255；控制台里的百分数会换算成这个范围并四舍五入",
    buzzer: "tone() 在这个频率上产生 50% 占空比的方波（Uno 能产生的最低频率是 31 Hz）；noTone() 让它停止",
    pixels: "Adafruit NeoPixel（作者 Adafruit）：请在库管理器中安装。NEO_GRB + NEO_KHZ800 是 WS2812B 灯带的颜色顺序和速度",
    pixelsShow: "灯珠编号从 0 开始；调用 show() 把颜色发给灯带之后才会亮",
    pixelsMissing: "没有安装 Adafruit NeoPixel 库：这个替身类只让草图能编译，灯带不会被驱动。请在库管理器中安装该库",
    parseNumbers: "按空格拆开各个词；有一个词不是整数，或者多于 max 个时返回 -1",
    screenColour: "把颜色词换成 RGB565 值：可以是颜色名，也可以是 4 位十六进制数；其他内容返回 -1",
    screenSpi: "启动开发板的 SPI 端口给彩色屏幕用：字节经 SCK 和 MOSI 送出",
    cameraSpi: "启动开发板的 SPI 端口给摄像头用：MOSI 送出命令，MISO 带回图像",
  },
};

export const SERIAL_MONITOR: Record<Lang, SerialMonitorMessages> = { en, zh };
