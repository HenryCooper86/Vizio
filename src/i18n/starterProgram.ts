// The starter program's words: its comments, what it prints, and why a part
// is left out, in both languages. The code around them (src/program/) is the
// same in either. In a printed line, {0}, {1}… are where a reading goes; the
// part's own name comes before it. Text a display shows is plain ASCII and
// lives with the code.

import type { Lang } from "./lang";
import { cn } from "./checks/shared";
import { SCREEN_NOTES } from "./screens";
import type { ScreenNotes } from "../sim/devices/screenCode";
import type { ArducamNotes } from "../sim/devices/arducamCode";
import { ARDUCAM_NOTES } from "./arducam";

export interface StarterMessages {
  // ---- header
  madeBy: string;
  checkPins: string;
  movesOnce: string;
  serialMonitor: string;
  /** The Uno's, Nano's or Mega's D0 is wired: the USB port's own receive line, so an upload fails while a part drives it. */
  uploadD0: string;
  install: string;
  /** One library and how to get it. */
  library(name: string, how: string): string;
  libraryManager: string;
  mip(name: string): string;
  copyFile(name: string, from: string): string;
  pip(name: string): string;
  /** Newer Raspberry Pi OS refuses a plain pip install. */
  pipRefuses: string;
  notIncluded: string;
  leftPart(name: string, reason: string): string;
  // ---- why a part is left out
  reasons: {
    problem: string;
    pins(pins: string[]): string;
    noAnalog: string;
    notAnalogPin: string;
    dhtTiming: string;
    servoPwm: string;
    servoPwmPin: string;
    pixelsPin(pin: string): string;
    spiPins: string;
    cameraSpi: string;
    sharpRam: string;
    sharpCs: string;
    tofLibrary: string;
    i2cPins: string;
    secondBus: string;
    sameAddress(other: string): string;
    heldOff(other: string): string;
    sharedPin(other: string): string;
    consolePins: string;
    serialPin: string;
    serialBusy: string;
    serialFast: string;
    switchSide: string;
    shifterIdle: string;
    motorIdle: string;
    usbOnly: string;
    noBusServo: string;
    regulator: string;
    radio: string;
    lidar: string;
    camera: string;
    hdmi: string;
    otherBoard: string;
    ownPart: string;
    unknown: string;
  };
  // ---- comments
  i2cFixed(sda: string, scl: string): string;
  i2cTimeout: string;
  i2cBusLook(controller: string): string;
  spiBusLook: string;
  spiClosed: string;
  i2cClosed: string;
  portClosed(name: string): string;
  serialOverlay(overlay: string, device: string): string;
  serialLook(device: string): string;
  hold: Record<"address" | "enable" | "dataMode" | "fullStep", string>;
  stopFirst: string;
  relayOff: string;
  turnCount: string;
  nothingRepeats: string;
  nothingRepeatsPython: string;
  everySecond: string;
  everyTwoSeconds: string;
  waitPolls: string;
  pulsePin: string;
  pulseCount: string;
  steps: string;
  distance: string;
  /** The same for gpiozero's DistanceSensor, which pings by itself. */
  distanceSensor: string;
  firstPing: string;
  externalPull: string;
  analogTop(max: number): string;
  trimmer: string;
  dht: string;
  dhtWait: string;
  readRegisters: string;
  answers: string;
  imuWake: string;
  imu: string;
  climate: string;
  climateMaths: string;
  lux: string;
  fuel: string;
  pd: string;
  orientation: string;
  tof: string;
  clock: string;
  gps: string;
  gpsOnly: string;
  listen: string;
  bluetooth: string;
  busServoRead: string;
  busServoPacket: string;
  servo: string;
  servoPulse: string;
  servoDriver: string;
  servoChannel: string;
  motor: string;
  motorPins: string;
  standby: string;
  stepper: string;
  stepperCurrent: string;
  relay: string;
  led: string;
  buzzer: string;
  pixels: string;
  pixelsSpi: string;
  oled(address: string): string;
  /** `other`: the address to try when nothing shows, for a display at the usual one. */
  lcd(address: string, other: string | null): string;
  lcdPort: string;
  lcdNibble: string;
  lcdStart: string;
  matrix: string;
  tmBits: string;
  tmFont: string;
  digitsCodeB: string;
  alpha(address: string): string;
  alphaFont: string;
  alphaRam: string;
  epaperOnce: string;
  epaperSpi: string;
  epaperInit: string;
  epaperWait: string;
  /** The colour screen's own comments, shared with the console (src/i18n/screens.ts). */
  screenNotes: ScreenNotes;
  screen: string;
  screenSpi: string;
  /** The Arducam camera (R203): its code comments (shared with the console), what its function says, its SPI start, what it prints. */
  cameraNotes: ArducamNotes;
  camera: string;
  cameraSpi: string;
  /** The screen's CS is on a chip select the Linux SPI driver holds (CE0, CE1). */
  screenCe(ce: number): string;
  quadrature: string;
  pollEncoder: string;
  pressSwitch: string;
  // ---- printed
  /** A part's name in front of what it says. */
  lead(name: string): string;
  hello(design: string): string;
  keepClear: string;
  stopped: string;
  noAnswer: string;
  noEcho: string;
  cm: string;
  state: Record<"pressed" | "released" | "dark" | "light" | "obstacle" | "clear" | "motion" | "still" | "low" | "high", string>;
  analog(max: number): string;
  joystickX: string;
  joystickY: string;
  position: string;
  encoder: string;
  dhtReading: string;
  dhtFailed: string;
  imuReading: string;
  climateReading: string;
  luxReading: string;
  cameraReading: string;
  fuelReading: string;
  pdReading: string;
  pdNone: string;
  orientationReading: string;
  tofReading: string;
  tofNothing: string;
  clockUnset: string;
  gpsNone: string;
  btSent: string;
  btNothing: string;
  btHeard: string;
  busServoAt(id: number): string;
  busServoNone(id: number): string;
  servoMoves: string;
  channelMoves(channel: number): string;
  motorForward: string;
  motorBack: string;
  motorCount: string;
  stepsForward: string;
  stepsBack: string;
  relayOn: string;
  relayOffNow: string;
  beep: string;
  /** A motor named by the driver's outputs it is on. */
  onOutputs(driver: string, outputs: string, motor: string | null): string;
}

const en: StarterMessages = {
  madeBy: "Starter program, made by Vizio from your wiring: a first test of each part, and a starting point for your own code.",
  checkPins: "Check each pin below against your board before you connect the power.",
  movesOnce: "Anything that moves does so once, slowly, at the start: keep your fingers clear, and lift a robot's wheels off the table.",
  serialMonitor: "Open the Serial Monitor at 115200 baud to see what it prints.",
  uploadD0: "Uploading uses D0: take the wire off D0 while you upload this sketch, then put it back.",
  install: "Install first:",
  library: (name, how) => `${name}: ${how}`,
  libraryManager: "Arduino IDE, Tools > Manage Libraries",
  mip: (name) => `with the board plugged in: mpremote mip install ${name} (or Thonny, Tools > Manage packages)`,
  copyFile: (name, from) => `copy ${name} to the board from ${from}`,
  pip: (name) => `pip install ${name}`,
  pipRefuses: "If pip refuses, make an environment first: python3 -m venv --system-site-packages ~/env, then source ~/env/bin/activate",
  notIncluded: "Wired to this board but not in this program:",
  leftPart: (name, reason) => `${name}: ${reason}`,
  reasons: {
    problem: "the design has a problem with it to fix first (see the warnings in Vizio)",
    pins: (pins) => `${pins.join(" and ")} ${pins.length === 1 ? "has" : "have"} no wire this program can use yet`,
    noAnalog: "it gives an analog voltage, and this board has no analog inputs",
    notAnalogPin: "it gives an analog voltage, and its wire isn't on an analog input",
    dhtTiming: "its signal has to be timed to a few microseconds, which Python on this board can't do reliably",
    servoPwm: "a servo needs a 50 Hz signal, and this board's PWM starts at 48 kHz",
    servoPwmPin: "a servo needs a hardware PWM pin: header pin 32 or 33 on this board",
    pixelsPin: (pin) => `this board can only send the LEDs' data from its SPI MOSI pin (${pin})`,
    spiPins: "the program sends the screen's bytes from the board's SPI port: wire SCK and MOSI to the board's SPI pins",
    cameraSpi: "the program talks to the camera over the board's SPI port: wire SCK, MOSI and MISO to the board's SPI pins",
    sharpRam: "the screen is write-only, so the program keeps its whole picture, 3,024 bytes, which is more RAM than this board has",
    sharpCs: "this screen's chip select is active HIGH, and the board's SPI driver holds GPIO8 and GPIO7 as active-LOW chip selects: wire CS to another pin",
    tofLibrary: "it needs a long start-up only its own library does, and we know of no library for this board",
    i2cPins: "its SDA and SCL aren't on a pair of I2C pins this program can open",
    secondBus: "it is on a second I2C bus, and this program opens only one",
    sameAddress: (other) => `it has the same I2C address as ${other}, so the board can't tell them apart`,
    heldOff: (other) => `it starts at the same I2C address as ${other}: a program has to wake them one at a time and give each a new address, which this one doesn't do`,
    sharedPin: (other) => `it shares a pin with ${other}, which this program uses`,
    consolePins: "it is on the pins this program prints through",
    serialPin: "it talks over a serial port, and its pins aren't a serial port this program can open",
    serialBusy: "this board has no serial port left for it",
    serialFast: "it talks at 1,000,000 baud, too fast for this board without a spare hardware serial port",
    switchSide: "its other leg doesn't go to GND, so its level can't be told",
    shifterIdle: "no part this program uses goes through it",
    motorIdle: "no driver in this program turns it",
    usbOnly: "its jumper is on B, so only a computer's USB reaches the servos",
    noBusServo: "no bus servo is plugged into it yet",
    regulator: "it only changes a voltage, so the program has nothing to ask it",
    radio: "a radio needs a second radio to talk to; start with the RF24 library's own examples",
    lidar: "it streams packets at 230400 baud, which need their own parser; start with the maker's example",
    camera: "a camera needs the board's own camera software",
    hdmi: "an HDMI display shows the board's desktop or console, with nothing for this program to drive",
    otherBoard: "two boards need a program each, written to talk to each other",
    ownPart: "it is a part you made, and Vizio doesn't know how to talk to it",
    unknown: "this program doesn't know how to use it yet",
  },
  i2cFixed: (sda, scl) => `I2C: SDA is ${sda} and SCL is ${scl}`,
  i2cTimeout: "Give up on an I2C part that stops answering, instead of waiting forever",
  i2cBusLook: (controller) => `the bus number of the board's ${controller} controller; run ls /dev/i2c* to check it`,
  spiBusLook: "the N of /dev/spidevN.0; run ls /dev/spidev* to check it (SPI has to be turned on first)",
  spiClosed: "the SPI port didn't open: turn SPI on, then check SPI_BUS with ls /dev/spidev*",
  i2cClosed: "The I2C bus didn't open: turn I2C on, then check I2C_BUS with ls /dev/i2c*",
  portClosed: (name) => `The serial port didn't open: turn it on first, and check ${name} near the top of this program`,
  serialOverlay: (overlay, device) => `To turn this port on, add dtoverlay=${overlay} to /boot/firmware/config.txt and restart; it is then ${device}`,
  serialLook: (device) => `The header's serial port is ${device} on this board; run ls /dev/tty* to check it`,
  hold: {
    address: "This pin picks the part's I2C address: hold it still",
    enable: "This pin turns the part on",
    dataMode: "LOW keeps the module passing data, instead of taking setup commands",
    fullStep: "LOW on the microstep pins means full steps",
  },
  stopFirst: "Everything that can move starts stopped",
  relayOff: "Most relay modules are active LOW: HIGH is off",
  turnCount: "Counts the times round the loop",
  nothingRepeats: "Nothing to repeat: everything ran once at the start. Press the board's reset button to run it again",
  nothingRepeatsPython: "Nothing to repeat: everything ran once. Run the program again to see it again",
  everySecond: "About once a second",
  everyTwoSeconds: "Every 2 seconds: the DHT22 can't be read more often",
  waitPolls: "Wait, and keep watching the encoder meanwhile",
  pulsePin: "Run a pin at part power for a short time: on for `percent` of each short period, off for the rest",
  pulseCount: "Run a pin at part power for a short time, and count the motor's encoder meanwhile (forward counts one way, back the other)",
  steps: "One step for each pulse, slowly enough for any stepper to follow",
  distanceSensor: "The sensor is pinged many times a second on its own; this is its latest echo. 0 means none has come back yet, and 4 m is as far as it sees",
  firstPing: "Time for the first ping",
  distance: "A short pulse on Trig sends a ping; Echo stays high until it comes back. Sound takes about 58 us to go 1 cm and back",
  externalPull: "No internal resistor here: this switch needs a 10 k resistor holding its pin at the released level",
  analogTop: (max) => `An analog reading goes from 0 to ${max}`,
  trimmer: "If it never changes, turn the small trimmer on the module",
  dht: "Wake the DHT22 with 2 ms of LOW; it then sends 40 bits, and a HIGH longer than about 50 us is a 1",
  dhtWait: "The DHT22 sometimes misses a reading: that is normal, the next one usually works",
  readRegisters: "Read bytes from an I2C part, starting at one of its registers; false when it doesn't answer",
  answers: "Whether a part answers at this I2C address",
  imuWake: "The MPU-6050 starts asleep: wake it",
  imu: "Acceleration (16384 counts is 1 g), temperature, and turn rate (131 counts is 1 degree a second)",
  climate: "The BME280 is at 0x77, or 0x76 with SDO on GND. Read its calibration, take one measurement, then work out the values",
  climateMaths: "The formulas from Bosch's BME280 data sheet (section 8.1)",
  orientation: "The BNO085 is at 0x4A, or 0x4B with DI held high, and speaks SHTP: send a Set Feature packet for the rotation vector, read the packet header, then the packet again at the length it gives. The report holds a quaternion as four Q14 numbers; yaw, pitch and roll are worked out from it",
  fuel: "The MAX17048 is at 0x36. Read VCELL and SOC together from register 0x02: volts are VCELL times 78.125 microvolts, percent is SOC divided by 256",
  pd: "The HUSB238 is at 0x08. PD_STATUS0 (register 0x00) holds the voltage code in its high four bits and the current code in its low four",
  lux: "The BH1750 is at 0x23, or 0x5C with ADDR held high. Start measuring, wait for the first result; lux is the count divided by 1.2",
  tof: "One measurement, in millimetres",
  clock: "The DS3231 keeps the time in seven registers, two decimal digits to a byte; bit 7 of register 0x0F says its clock stopped",
  gps: "The NEO-6M sends its position as lines of text. The fields stay empty until it sees satellites: give it a few minutes near a window",
  gpsOnly: "Only listens: nothing is sent to the GPS, so both pins are the same one",
  listen: "Only one SoftwareSerial port can listen at a time",
  bluetooth: "Pair a phone with the module (the code is usually 1234 or 0000) and open a Bluetooth terminal app to see these lines",
  busServoRead: "Only asks each servo where it is (0 to 4095 is one turn). It doesn't move them: try that one servo at a time",
  busServoPacket: "Ask for 2 bytes from address 56, the present position",
  servo: "A 1 to 2 ms pulse is this servo's 0 to 180 degrees; it stays between 60 and 120 here",
  servoPulse: "1000 to 2000 microseconds is 0 to 180 degrees",
  servoDriver: "The PCA9685 makes the servo signals itself: set it to 50 Hz",
  servoChannel: "No servo is on its outputs yet: plug one into channel 0 to see it move",
  motor: "Forward, then back, at part power",
  motorPins: "One input high and the other low turns the motor; swapping them turns it back",
  standby: "The driver sleeps while this pin is LOW",
  stepper: "50 steps each way: about a quarter turn in full steps",
  stepperCurrent: "Set the driver's current limit with its trimmer before you connect the motor",
  relay: "Most relay modules are active LOW: LOW switches the relay on. If yours works the other way round, swap the two levels",
  led: "on and off in turn",
  buzzer: "A passive buzzer needs a tone; it is loudest near 2 kHz",
  pixels: "One dim LED runs along the strip",
  pixelsSpi: "The strip's data goes out of the SPI pin: each bit is sent as three SPI bits (1 is 110, 0 is 100)",
  oled: (address) => `The display is at I2C address ${address}`,
  lcd: (address, other) => `The display is at I2C address ${address}. If nothing shows, ${other ? `try ${other}, and ` : ""}turn the trimmer on its back`,
  lcdPort: "The board on the display's back is an 8-bit port: RS, E, the backlight and four data lines",
  lcdNibble: "The display takes four bits each time E falls",
  lcdStart: "The display's own start-up sequence",
  matrix: "The MAX7219 takes a register number and a value, and keeps them when CS goes high",
  tmBits: "TM1637: not I2C. A frame starts when DIO falls while CLK is high and ends when DIO rises while CLK is high; each byte goes low bit first, then a ninth clock for the chip's ACK",
  tmFont: "Segments of ASCII 32 to 95 (bit 0 is segment a, bit 6 g, bit 7 the point), from Adafruit's LED Backpack library's seven-segment font",
  digitsCodeB: "Code B decoding for all 8 digits: the low four bits pick 0-9, -, E, H, L, P or blank, bit 7 is the point; digit 1 is the rightmost",
  alpha: (address) => (address === "0x70" ? "The backpack is at I2C address 0x70; the jumpers A0 to A2 add 1, 2 and 4 to it" : `The backpack is at I2C address ${address}, which its jumpers A0 to A2 set`),
  alphaFont: "Segments of ASCII 32 to 95 as 14-segment words (bit 14 is the point), from Adafruit's LED Backpack library's alphanumeric font",
  alphaRam: "HT16K33: 0x21 oscillator on, 0x81 display on, 0xEF full brightness; RAM address 0 takes four 16-bit words, low byte first",
  epaperOnce: "The picture is drawn once: a refresh takes about 2 seconds, the panel keeps the picture with no power, and refreshing it again and again wears it",
  epaperSpi: "SSD1680 over software SPI, mode 0 (CLK idles low, most significant bit first); DC low sends a command, DC high sends data",
  epaperInit: "Hardware reset, SW reset, 250 gate lines, data entry mode 3, the RAM window, the picture into the BW RAM (0 is black), then display update 0xF7 and master activation",
  epaperWait: "BUSY is high while the chip works: do not send anything until it is low",
  screenNotes: SCREEN_NOTES.en,
  screen: "The screen was filled and said Hello! at the start; each turn writes its number under that",
  screenSpi: "Start the board's SPI port: SCK and MOSI carry the screen's bytes",
  cameraNotes: ARDUCAM_NOTES.en,
  camera: "Take a picture: SPI talks to the camera chip and brings the picture back, I2C sets the sensor up. Only its size is printed here, the bytes are yours to use",
  cameraSpi: "Start the board's SPI port for the camera: MOSI sends its commands, MISO brings the picture back",
  screenCe: (ce) => `CS is on CE${ce}, which the SPI driver holds and sets for each transfer itself`,
  quadrature: "The encoder's two pins change in turn; this table says which way for each change. Four changes are one click",
  pollEncoder: "Look at the encoder's pins and count",
  pressSwitch: "Pressing the knob joins SW to GND",
  lead: (name) => `${name}:`,
  hello: (design) => `${design}: starter program`,
  keepClear: "Things will move in 3 seconds: keep clear",
  stopped: "Stopped",
  noAnswer: "no answer: check its wires and its power",
  noEcho: "no echo: nothing in range, or check Trig and Echo",
  cm: "{0} cm",
  state: {
    pressed: "pressed",
    released: "not pressed",
    dark: "dark",
    light: "light",
    obstacle: "something is close",
    clear: "nothing close",
    motion: "movement",
    still: "no movement",
    low: "LOW",
    high: "HIGH",
  },
  analog: (max) => `{0} of ${max}`,
  joystickX: "x {0}",
  joystickY: "y {0}",
  position: "position {0}",
  encoder: "position {0}",
  dhtReading: "{0} C, humidity {1} %",
  dhtFailed: "reading failed: if it keeps failing, check its wires",
  imuReading: "acceleration {0} {1} {2} g, turning {3} {4} {5} deg/s",
  climateReading: "{0} C, humidity {1} %, pressure {2} hPa",
  luxReading: "{0} lx",
  cameraReading: "picture taken, {0} bytes, a JPEG",
  fuelReading: "{0} V, {1} %",
  pdReading: "{0} V, up to {1} A",
  pdNone: "no charger is attached",
  orientationReading: "yaw {0} deg, pitch {1} deg, roll {2} deg",
  tofReading: "{0} mm",
  tofNothing: "nothing in range",
  clockUnset: "the clock was never set, or its battery ran out",
  gpsNone: "nothing received: check TXD and its power",
  btSent: "sent a line",
  btNothing: "nothing received yet",
  btHeard: "received {0}",
  busServoAt: (id) => `ID ${id} is at {0}`,
  busServoNone: (id) => `no servo answered at ID ${id}`,
  servoMoves: "moving to 60, 120, then 90 degrees",
  channelMoves: (channel) => `channel ${channel} moving to 60, 120, then 90 degrees`,
  motorForward: "forward",
  motorBack: "back",
  motorCount: "encoder counted {0}",
  stepsForward: "50 steps one way",
  stepsBack: "50 steps back",
  relayOn: "on",
  relayOffNow: "off",
  beep: "beep",
  onOutputs: (driver, outputs, motor) => (motor ? `${motor} (${driver} ${outputs})` : `${driver} ${outputs}`),
};

const zh: StarterMessages = {
  madeBy: "入门程序，由 Vizio 根据你的接线生成：逐个试一试每个元件，也是你自己写代码的起点。",
  checkPins: "接通电源之前，请对照你的主板检查下面的每个引脚。",
  movesOnce: "会动的东西只在开始时慢慢动一次：手指请离开；如果是小车，请先把轮子架空。",
  serialMonitor: "打开串口监视器，波特率选 115200，就能看到它打印的内容。",
  uploadD0: "上传程序要用到 D0：上传这个程序时请先拔下 D0 上的导线，上传完再接回去。",
  install: "请先安装：",
  library: (name, how) => `${name}：${how}`,
  libraryManager: "Arduino IDE，工具 > 管理库",
  mip: (name) => `插上主板后运行 mpremote mip install ${name}（或在 Thonny 里用 工具 > 管理包）`,
  copyFile: (name, from) => `把 ${name} 从 ${from} 复制到主板上`,
  pip: (name) => `pip install ${name}`,
  pipRefuses: "如果 pip 拒绝安装，先建一个虚拟环境：python3 -m venv --system-site-packages ~/env，再运行 source ~/env/bin/activate",
  notIncluded: "已连接到这块主板，但没有放进这个程序的元件：",
  leftPart: (name, reason) => `${name}：${reason}`,
  reasons: {
    problem: "设计里有关于它的问题要先解决（见 Vizio 里的警告）",
    pins: (pins) => cn`${pins.join("、")}还没有这个程序能用的导线`,
    noAnalog: "它输出模拟电压，而这块主板没有模拟输入",
    notAnalogPin: "它输出模拟电压，而它的导线没有接在模拟输入上",
    dhtTiming: "它的信号要精确到几微秒来计时，这块主板上的 Python 做不到稳定可靠",
    servoPwm: "舵机需要 50 Hz 的信号，而这块主板的 PWM 最低是 48 kHz",
    servoPwmPin: "舵机需要硬件 PWM 引脚：在这块主板上是排针的 32 号或 33 号引脚",
    pixelsPin: (pin) => `这块主板只能从 SPI MOSI 引脚（${pin}）发送灯带的数据`,
    spiPins: "程序从开发板的 SPI 端口发送屏幕的数据：请把 SCK 和 MOSI 接到开发板的 SPI 引脚上",
    cameraSpi: "程序通过开发板的 SPI 端口与摄像头通信：请把 SCK、MOSI 和 MISO 接到开发板的 SPI 引脚上",
    sharpRam: "这块屏幕只能写入、不能读回，所以程序要把整幅图像（3,024 字节）存在内存里，比这块主板的内存还大",
    sharpCs: "这块屏幕的片选是高电平有效，而主板的 SPI 驱动把 GPIO8 和 GPIO7 当作低电平有效的片选：请把 CS 接到别的引脚",
    tofLibrary: "它需要一长串只有专用库才会做的初始化，而我们还没有找到适用于这块主板的库",
    i2cPins: "它的 SDA 和 SCL 没有接在这个程序能打开的一对 I2C 引脚上",
    secondBus: "它在第二条 I2C 总线上，而这个程序只打开一条",
    sameAddress: (other) => cn`它和${other}的 I2C 地址相同，主板分不清它们`,
    heldOff: (other) => cn`它启动时的 I2C 地址和${other}相同：程序要逐个唤醒它们，并给每个分配新地址，这个程序没有这样做`,
    sharedPin: (other) => cn`它和${other}共用一个引脚，而那个引脚已被这个程序使用`,
    consolePins: "它接在这个程序用来打印的引脚上",
    serialPin: "它用串口通信，而它的引脚不是这个程序能打开的串口",
    serialBusy: "这块主板没有空闲的串口给它用",
    serialFast: "它以 1000000 波特率通信，这块主板没有空闲的硬件串口，跟不上这个速度",
    switchSide: "它的另一只脚没有接到 GND，所以无法判断电平的含义",
    shifterIdle: "这个程序用到的元件都不经过它",
    motorIdle: "这个程序里没有驱动板带动它",
    usbOnly: "它的跳线帽在 B，只有电脑的 USB 能控制舵机",
    noBusServo: "还没有总线舵机插在它上面",
    regulator: "它只改变电压，程序没有什么可以问它的",
    radio: "无线模块要有另一个无线模块才能通信；可以先从 RF24 库自带的示例开始",
    lidar: "它以 230400 波特率连续发送数据包，需要专门的解析程序；可以先从厂家的示例开始",
    camera: "摄像头需要主板自己的摄像头软件",
    hdmi: "HDMI 显示屏显示主板的桌面或控制台，这个程序没有要控制它的地方",
    otherBoard: "两块主板各需要一个程序，并且要约定好怎么互相通信",
    ownPart: "它是你的自制元件，Vizio 不知道怎么和它通信",
    unknown: "这个程序还不会使用它",
  },
  i2cFixed: (sda, scl) => `I2C：SDA 是 ${sda}，SCL 是 ${scl}`,
  i2cTimeout: "如果某个 I2C 元件不再应答，就放弃，不会一直等下去",
  i2cBusLook: (controller) => `主板 ${controller} 控制器的总线编号；运行 ls /dev/i2c* 核对`,
  spiBusLook: "/dev/spidevN.0 里的 N；运行 ls /dev/spidev* 核对（要先打开 SPI）",
  spiClosed: "SPI 端口没有打开：先启用 SPI，再用 ls /dev/spidev* 核对 SPI_BUS",
  i2cClosed: "I2C 总线没有打开：先启用 I2C，再用 ls /dev/i2c* 核对 I2C_BUS",
  portClosed: (name) => `串口没有打开：请先启用它，并核对程序开头附近的 ${name}`,
  serialOverlay: (overlay, device) => `要打开这个串口，请在 /boot/firmware/config.txt 里加上 dtoverlay=${overlay}，然后重启；它就是 ${device}`,
  serialLook: (device) => `这块主板排针上的串口是 ${device}；运行 ls /dev/tty* 核对`,
  hold: {
    address: "这个引脚决定元件的 I2C 地址：让它保持不变",
    enable: "这个引脚让元件开始工作",
    dataMode: "LOW 让模块传输数据，而不是接收设置命令",
    fullStep: "细分引脚为 LOW 时是整步",
  },
  stopFirst: "所有会动的东西一开始都是停止的",
  relayOff: "多数继电器模块低电平有效：HIGH 是未吸合",
  turnCount: "记录循环了多少次",
  nothingRepeats: "没有需要重复的内容：一切都在开始时运行过一次。按主板的复位键可以再运行一次",
  nothingRepeatsPython: "没有需要重复的内容：一切都运行过一次。想再看一次就再运行一遍程序",
  everySecond: "大约每秒一次",
  everyTwoSeconds: "每 2 秒一次：DHT22 不能读得更频繁",
  waitPolls: "等待，同时继续留意编码器",
  pulsePin: "让一个引脚短时间以部分功率输出：在每个很短的周期里，有百分之 `percent` 的时间打开，其余时间关闭",
  pulseCount: "让一个引脚短时间以部分功率输出，同时给电机的编码器计数（正转往一个方向数，反转往另一个方向数）",
  steps: "每个脉冲走一步，速度很慢，任何步进电机都跟得上",
  distanceSensor: "传感器会自动每秒测量很多次，这里读的是最近一次回波。0 表示还没有收到回波，最远能测 4 米",
  firstPing: "等第一次测量完成",
  distance: "在 Trig 上发一个短脉冲就会发出超声波；Echo 保持高电平直到回波返回。声音来回 1 厘米大约要 58 微秒",
  externalPull: "这里没有内部电阻：这个开关需要一个 10 k 电阻，让引脚在松开时保持确定的电平",
  analogTop: (max) => `模拟读数从 0 到 ${max}`,
  trimmer: "如果读数一直不变，请调一调模块上的小电位器",
  dht: "先用 2 毫秒的 LOW 唤醒 DHT22，然后它会发来 40 位数据，HIGH 超过约 50 微秒就是 1",
  dhtWait: "DHT22 偶尔会漏掉一次读数：这很正常，下一次通常就好了",
  readRegisters: "从 I2C 元件的某个寄存器开始读若干字节；没有应答时返回 false",
  answers: "这个 I2C 地址上有没有元件应答",
  imuWake: "MPU-6050 上电时处于睡眠：唤醒它",
  imu: "加速度（16384 为 1 g）、温度和转动速度（131 为每秒 1 度）",
  climate: "BME280 的地址是 0x77，SDO 接 GND 时是 0x76。先读校准参数，测量一次，再算出数值",
  climateMaths: "Bosch 的 BME280 数据手册（8.1 节）里的公式",
  orientation: "BNO085 的地址是 0x4A，DI 为高电平时是 0x4B，使用 SHTP 协议：先发送一个打开旋转矢量的 Set Feature 数据包，读数据包头，再按它给出的长度重新读取整个数据包。报告里是四个 Q14 数表示的四元数，偏航、俯仰和横滚由它算出",
  fuel: "MAX17048 的地址是 0x36。从寄存器 0x02 一次读出 VCELL 和 SOC：电压等于 VCELL 乘以 78.125 微伏，电量百分比等于 SOC 除以 256",
  pd: "HUSB238 的地址是 0x08。PD_STATUS0（寄存器 0x00）的高四位是电压代码，低四位是电流代码",
  lux: "BH1750 的地址是 0x23，ADDR 为高电平时是 0x5C。开始测量，等第一个结果；光照度等于计数值除以 1.2",
  tof: "测量一次，单位是毫米",
  clock: "DS3231 用七个寄存器保存时间，每个字节存两位十进制数；寄存器 0x0F 的第 7 位表示时钟停过",
  gps: "NEO-6M 用一行行文字发送位置。收到卫星信号之前这些字段是空的：请把它放在窗边等几分钟",
  gpsOnly: "只接收：不向 GPS 发送任何内容，所以两个引脚写成同一个",
  listen: "同一时间只有一个 SoftwareSerial 串口能接收",
  bluetooth: "用手机和模块配对（配对码通常是 1234 或 0000），再打开蓝牙终端应用，就能看到这些文字",
  busServoRead: "只询问每个舵机现在的位置（0 到 4095 是一圈），不会转动它们：要转动时请一次只试一个舵机",
  busServoPacket: "从地址 56（当前位置）读 2 个字节",
  servo: "1 到 2 毫秒的脉冲对应这个舵机的 0 到 180 度；这里只在 60 到 120 度之间转动",
  servoPulse: "1000 到 2000 微秒对应 0 到 180 度",
  servoDriver: "PCA9685 自己产生舵机信号：把它设为 50 Hz",
  servoChannel: "它的输出上还没有舵机：把一个舵机插到通道 0 就能看到它转动",
  motor: "以部分功率先正转，再反转",
  motorPins: "一个输入为高、另一个为低，电机就会转；两个对调就反转",
  standby: "这个引脚为 LOW 时驱动板处于睡眠",
  stepper: "每个方向走 50 步：整步时大约是四分之一圈",
  stepperCurrent: "连接电机之前，请先用驱动板上的小电位器设好限流",
  relay: "多数继电器模块低电平有效：LOW 时继电器吸合。如果你的模块相反，把这两个电平对调",
  led: "轮流点亮和熄灭",
  buzzer: "无源蜂鸣器需要一定频率的信号，2 kHz 附近声音最大",
  pixels: "一颗不太亮的灯珠沿着灯带移动",
  pixelsSpi: "灯带的数据从 SPI 引脚发出：每一位用三个 SPI 位表示（1 是 110，0 是 100）",
  oled: (address) => `显示屏的 I2C 地址是 ${address}`,
  lcd: (address, other) => `显示屏的 I2C 地址是 ${address}。如果没有显示，${other ? `试试 ${other}，并` : ""}调一调背面的小电位器`,
  lcdPort: "显示屏背面的小板是一个 8 位端口：RS、E、背光和四条数据线",
  lcdNibble: "显示屏在 E 的每个下降沿读取四位数据",
  lcdStart: "显示屏自己的上电初始化步骤",
  matrix: "MAX7219 接收一个寄存器编号和一个数值，在 CS 变高时生效",
  tmBits: "TM1637：不是 I2C。CLK 为高时 DIO 变低表示一帧开始，CLK 为高时 DIO 变高表示一帧结束；每个字节先发低位，之后再来第 9 个时钟，用于芯片的 ACK",
  tmFont: "ASCII 32 到 95 的段码（第 0 位是 a 段，第 6 位是 g 段，第 7 位是小数点），取自 Adafruit LED Backpack 库的七段字库",
  digitsCodeB: "8 位全部用 Code B 译码：低 4 位选 0-9、-、E、H、L、P 或空白，第 7 位是小数点；第 1 位是最右边那位",
  alpha: (address) => (address === "0x70" ? "背板的 I2C 地址是 0x70；A0 到 A2 跳线分别给它加 1、2、4" : `背板的 I2C 地址是 ${address}，由 A0 到 A2 跳线决定`),
  alphaFont: "ASCII 32 到 95 的 14 段字码（第 14 位是小数点），取自 Adafruit LED Backpack 库的字母数字字库",
  alphaRam: "HT16K33：0x21 打开振荡器，0x81 打开显示，0xEF 最大亮度；RAM 地址 0 起写入四个 16 位字，低字节在前",
  epaperOnce: "画面只画一次：刷新一次约需 2 秒，屏幕断电后仍保留画面，而且反复刷新会损耗它",
  epaperSpi: "SSD1680，软件 SPI，模式 0（CLK 空闲为低，先发最高位）；DC 为低发命令，DC 为高发数据",
  epaperInit: "硬件复位、软件复位、250 行栅极、数据输入模式 3、RAM 窗口，把画面写入 BW RAM（0 为黑），再设显示更新 0xF7 并执行主激活",
  epaperWait: "芯片工作时 BUSY 为高电平：在它变低之前不要发送任何东西",
  screenNotes: SCREEN_NOTES.zh,
  screen: "开始时屏幕已涂满颜色并显示 Hello!；每一轮在下面写出轮次编号",
  screenSpi: "启动开发板的 SPI 端口：屏幕的数据经 SCK 和 MOSI 送出",
  cameraNotes: ARDUCAM_NOTES.zh,
  camera: "拍一张照片：SPI 与摄像头芯片通信并把图像取回，I2C 用来设置传感器。这里只打印图像的大小，图像的字节留给你自己使用",
  cameraSpi: "启动开发板的 SPI 端口给摄像头用：MOSI 送出命令，MISO 带回图像",
  screenCe: (ce) => `CS 接在 CE${ce} 上，这个引脚由 SPI 驱动占用，每次传输时由它自己设置`,
  quadrature: "编码器的两个引脚轮流变化；这个表给出每次变化对应的方向。四次变化是一格",
  pollEncoder: "查看编码器的引脚并计数",
  pressSwitch: "按下旋钮时 SW 会连到 GND",
  lead: (name) => `${name}：`,
  hello: (design) => `${design}：入门程序`,
  keepClear: "3 秒后会有东西动起来：请离远一点",
  stopped: "已停止",
  noAnswer: "没有应答：请检查它的导线和供电",
  noEcho: "没有回波：范围内没有物体，或请检查 Trig 和 Echo",
  cm: "{0} 厘米",
  state: {
    pressed: "按下",
    released: "没有按下",
    dark: "深色",
    light: "浅色",
    obstacle: "前面有东西",
    clear: "前面没有东西",
    motion: "有活动",
    still: "没有活动",
    low: "低电平",
    high: "高电平",
  },
  analog: (max) => `{0}（最大 ${max}）`,
  joystickX: "x {0}",
  joystickY: "y {0}",
  position: "位置 {0}",
  encoder: "位置 {0}",
  dhtReading: "{0} °C，湿度 {1} %",
  dhtFailed: "这次没有读到：如果一直这样，请检查它的导线",
  imuReading: "加速度 {0} {1} {2} g，转动 {3} {4} {5} 度/秒",
  climateReading: "{0} °C，湿度 {1} %，气压 {2} hPa",
  luxReading: "{0} lx",
  cameraReading: "已拍摄，{0} 字节，是 JPEG",
  fuelReading: "{0} V，{1} %",
  pdReading: "{0} V，最大 {1} A",
  pdNone: "没有接充电器",
  orientationReading: "偏航 {0} 度，俯仰 {1} 度，横滚 {2} 度",
  tofReading: "{0} 毫米",
  tofNothing: "范围内没有物体",
  clockUnset: "时钟还没有设置过，或者电池用完了",
  gpsNone: "没有收到数据：请检查 TXD 和它的供电",
  btSent: "已发送一行",
  btNothing: "还没有收到内容",
  btHeard: "收到 {0}",
  busServoAt: (id) => `ID ${id} 在 {0}`,
  busServoNone: (id) => `ID ${id} 没有舵机应答`,
  servoMoves: "依次转到 60、120、90 度",
  channelMoves: (channel) => `通道 ${channel} 依次转到 60、120、90 度`,
  motorForward: "正转",
  motorBack: "反转",
  motorCount: "编码器计数 {0}",
  stepsForward: "往一个方向走 50 步",
  stepsBack: "往回走 50 步",
  relayOn: "吸合",
  relayOffNow: "未吸合",
  beep: "响一声",
  onOutputs: (driver, outputs, motor) => (motor ? `${motor}（${driver} ${outputs}）` : `${driver} ${outputs}`),
};

export const STARTER: Record<Lang, StarterMessages> = { en, zh };
