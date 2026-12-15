// Test helper: finds English words left in text that should be Chinese.
// Part names, pin labels, units and a few standard acronyms stay as printed,
// so they are allowed. A pin label is allowed as Chinese shows it
// (pinLabelText): its printed part, with Vizio's own notes in Chinese, so a
// raw "GP0 (pin 1)" left in Chinese text is caught. Port type labels ("USB-C port") and cable type names
// ("22-pin camera ribbon") are descriptions with Chinese of their own, so
// they are not.

import { allParts } from "../parts/catalog";
import { defaultSettings, resolvePins, type PartDef, type SettingValues } from "../parts/types";
import { pinLabelText } from "./partText";

// Short standard tokens that may stand alone (anything under 3 letters is never flagged).
const FIXED = new Set([
  "mAh", "kHz", "MHz", "GHz", "hPa",
  "USB", "CSV", "PNG", "SVG", "JSON", "HTML", "GND", "Vizio", "PWM", "I2C", "SPI", "UART",
  "GPIO", "MIPI", "CSI", "GMSL", "PoE", "RDK", "LiPo", "NiMH", "HDMI", "LVDS",
]);

const WORD = /[A-Za-z]+/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The pin settings worth checking: the defaults and each single setting changed. */
export function settingVariants(part: PartDef): SettingValues[] {
  const base = defaultSettings(part);
  const out: SettingValues[] = [base];
  for (const s of part.settings ?? []) {
    if (s.type === "boolean") out.push({ ...base, [s.id]: !s.default });
    else if (s.type === "choice") for (const o of s.options) out.push({ ...base, [s.id]: o.value });
    else out.push({ ...base, [s.id]: s.min }, { ...base, [s.id]: s.max });
  }
  return out;
}

let fromData: string[] | null = null;
/** Every catalog phrase that stays as printed (pin labels as Chinese shows them), longest first. */
function protectedPhrases(): string[] {
  if (fromData) return fromData;
  const set = new Set<string>();
  for (const part of allParts()) {
    set.add(part.name);
    for (const v of settingVariants(part)) for (const pin of resolvePins(part, v)) set.add(pinLabelText("zh", pin.label));
  }
  fromData = [...set].filter((x) => x.trim()).sort((x, y) => y.length - x.length);
  return fromData;
}

/** Remove each phrase wherever it stands as a whole phrase (Chinese, spaces and punctuation are boundaries). */
function strip(text: string, phrases: string[]): string {
  for (const ph of phrases) {
    text = text.replace(new RegExp(`(?<![A-Za-z0-9])${escape(ph)}(?![A-Za-z0-9])`, "g"), " ");
  }
  return text;
}

/** ASCII words of 3+ letters in `text` that are not allowed, in order of appearance. */
export function strayEnglish(text: string, extra: string[] = []): string[] {
  const phrases = [...new Set([...protectedPhrases(), ...extra])].sort((x, y) => y.length - x.length);
  const left = strip(text, phrases);
  return (left.match(WORD) ?? []).filter((w) => w.length >= 3 && !FIXED.has(w) && !extra.includes(w));
}

// Brand, product, chip and standard names that stay as printed inside the
// Chinese text (the spec allows brand names). Whole phrases, so an
// untranslated word that happens to be in a product name is still caught.
export const PART_TEXT_NAMES = [
  // makers and brands
  "D-Robotics", "Espressif", "Tower Pro", "Feetech", "Waveshare", "SparkFun", "Adafruit", "Sony",
  "SmartSens", "Arducam", "ArduChip", "Mini 2MP Plus", "Yahboom", "Seeed", "LDROBOT", "Raspberry Pi",
  // boards, modules, chips and their versions
  "Arduino Mega 2560 Rev3", "ATmega2560", "SoftwareSerial", "Serial1", "Serial2", "Serial3", "Serial", "ESP32-C3-DevKitM-1", "ESP32-C3-MINI-1", "RISC-V", "CAMERA", "dtoverlay=disable-bt",
  "Arduino Uno Rev3", "ATmega328P", "ESP32-DevKitC V4", "DevKitC-32E", "ESP32-WROOM-32E", "WROOM-32",
  "ESP32-S3-WROOM-1-N16R8", "PSRAM", "RP2350", "Pico 2 W", "Nano 3.x", "SKU", "Sunrise 3", "Sunrise 5",
  "RDK X3 MD Carrier Board", "RDK X3 MD", "eMMC", "S100P", "TOPS", "MCU", "M.2 E Key", "ST3215 Servo",
  "ST-3215-C018", "IMX708", "IMX219", "GC4663", "SC230AI", "GS130W", "RDK X5 Camera Module",
  "Yahboom RDK MIPI HD Camera Module", "X3 Pi CSI Adapter", "BOB-12009", "BSS138", "MOSFET", "LM393",
  "LM2596S", "MAX96712", "ES1XC1Y", "Seeed Mini-Fakra 4-in-1 Cable", "STS3215", "TB6612FNG", "TCRT5000",
  "MPU-6050", "MAX17048", "MAX", "SEL", "HUSB238", "HUSB", "Hynetek", "Type", "BNO085", "BNO", "Pico", "DOF", "SHTP", "JST", "JST-PH", "TP4056", "RPROG", "MT3608", "Bosch", "BME280", "BH1750", "GY-302", "DS3231", "CR1220", "RTC", "Maxim", "ROHM", "AZ-Delivery", "ADDR", "Vin", "NXP", "PCA9685", "PWM/servo", "DRV8833", "DRV8825", "PCF8574AT", "PCF8574", "HD44780", "MAX7219", "Grove", "Code B", "VHi", "Vi2c", "STEMMA QT", "SSD1680", "SK6812", "Power 5V DC", "Ground", "Data IN", "Data Out", "CLK", "DFRobot", "Gravity", "SEN0193", "PH2.0", "KY-018", "KY-032", "MG90S", "6LR61", "PP3", "N20", "SLP", "VL53L0X", "HC-SR501", "DHT22", "AM2302", "NEO-6M", "u-blox", "GPS", "KY-023", "KY-040", "TxD", "RxD", "VRx", "VRy", "SHDN", "GPIO", "WS2812B", "NeoPixel", "RGB", "DIN", "KY-006", "LEDs", "LED", "tone()", "Python", "nRF24L01+", "ILI9341", "SSD1351", "microSD", "SSD1331", "SHARP", "Sharp", "LS013B7DH05", "EXTCOMIN", "VCOM", "OCS", "SDCS", "MISO", "MOSI", "VCC", "Memory LCD", "EMD", "EIN", "DISP", "DI",
  // the 3D view's arm model and physics engine
  "SO-ARM100", "The Robot Studio", "MuJoCo Menagerie", "MuJoCo",
  // The second 3D robot and its licence (R158): product and licence names.
  "Comau N-220-27", "N-220-27", "Comau", "SimReady", "CC BY 4.0",
  "SO-101", "Low-Cost Robot Arm", "Alexander Koch", "Unitree Go2", "Unitree Robotics", "Unitree", "Go2", "Apache-2.0", "BSD-3-Clause",
  // The SimReady robots (R168): product and company names, as their makers write them.
  "Franka FR3", "FR3 v2.1", "Franka Robotics GmbH", "Franka", "FR3", "FANUC CRX-10iA", "CRX-10iA", "FANUC Corporation", "FANUC", "CRX",
  "Comau S18 1.7", "S18 1.7", "Menlo Asimov 1", "Menlo Research", "Asimov 1", "Menlo",
  // R172: DEEP Robotics' quadrupeds, the FR3 Duo, more CRX sizes and AgiBot's G2.
  "DEEP Robotics Lite3", "DEEP Robotics X30", "DEEP Robotics M20", "DEEP Robotics", "DeepRoboticsLab", "Lite3", "X30", "M20", "BSD 3-Clause",
  "Franka FR3 Duo", "FR3 Duo", "FANUC CRX-5iA", "FANUC CRX-20iA/L", "CRX-5iA", "CRX-20iA/L", "AgiBot G2", "AgiBot", "omnipicker", "G2",
  // The makers' board artwork (R170): each work's name, its maker and its licence, as published.
  "Arduino UNO R3", "Arduino Nano", "Arduino", "Adafruit 16-Channel PWM/Servo Driver PCB", "Adafruit BME280 Breakout PCB", "Adafruit Industries",
  "Logic Level Converter", "SparkFun Motor Driver TB6612FNG", "SparkFun Electronics", "CC BY-SA 4.0", "CC BY-SA 3.0",
  // the example projects' blurbs name boards and parts as printed
  "Arduino Uno R3", "Arduino Uno", "Arduino Nano", "ESP32 DevKitC", "Raspberry Pi Pico 2", "Raspberry Pi 5", "RDK X5",
  "RDK X3", "Camera Module 3", "LD19", "HC-SR04", "L298N", "NEMA 17", "OLED", "UART", "Echo",
  "SSD1306 OLED", "SSD1306", "SSD1315", "ssd1306", "ssd1315", "sh1106", "MicroPython", "SH1106", "SH110X", "DisplayModule", "DM-OLED13-637", "U8g2", "luma.oled", "MX1.25", "SoftwareSerial", "Songle SRD-05VDC-SL-C", "HC-05",
  "NEMA", "Pololu", "A4988", "ESP32",
  // connectors, standards and silkscreen as printed
  "micro-USB", "Mini-B", "Micro HDMI", "micro OLED",
  // the HDMI micro OLED kit (R201): its maker, products and panel as printed
  "DisplayModule", "DM-OLEDC070-661", "DM-ADTTR-028-1", "ECX335SN-6", "CAM/DISP", "mini-FAKRA", "mini-Fakra", "Mini-Fakra", "FAKRA", "GMSL2", "ZH1.5", "DTOF",
  "IEEE", "RGB", "FPS", "VREF", "40PIN", "24PIN", "15PIN", "UART ~ SERVO", "USB ~ SERVO",
  "CAM0", "CAM1", "CAM2", "PCM0", "VSYS", "VBUS",
  // the to-do fix's slot for the pin list
  "{pins}",
  // code the maker types
  "INPUT_PULLUP", "INPUT_PULLDOWN", "Pin.PULL_UP", "gpiozero 的 Button", "pull_up=False",
  // the 3D view's commands, as the shells accept them
  "import vizio", "vizio.bus_servo(1).move(3000)", "servo 1 3000",
  // silkscreen labels quoted in text
  "STATE", "RXD", "TXD", "VCC", "COM", "Uno", "Mega",
];
