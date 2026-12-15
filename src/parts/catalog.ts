import { a4988 } from "./defs/a4988";
import { battery9v } from "./defs/battery-9v";
import { drv8825 } from "./defs/drv8825";
import { irObstacleKy032 } from "./defs/ir-obstacle-ky032";
import { lipo3s } from "./defs/lipo-3s";
import { lipo1s } from "./defs/lipo-1s";
import { bno085 } from "./defs/bno085";
import { tp4056Module } from "./defs/tp4056-module";
import { mt3608 } from "./defs/mt3608";
import { pololuS9v11f5 } from "./defs/pololu-s9v11f5";
import { pololuS9v11f3s5 } from "./defs/pololu-s9v11f3s5";
import { max17048FuelGauge } from "./defs/max17048-fuel-gauge";
import { husb238Pd } from "./defs/husb238-pd";
import { neopixelRing16 } from "./defs/neopixel-ring-16";
import { mg90s } from "./defs/mg90s";
import { photoresistorKy018 } from "./defs/photoresistor-ky018";
import { soilMoistureCapacitive } from "./defs/soil-moisture-capacitive";
import { pca9685 } from "./defs/pca9685";
import { drv8833 } from "./defs/drv8833";
import { n20EncoderMotor } from "./defs/n20-encoder-motor";
import { aaPack4 } from "./defs/aa-pack-4";
import { aaPack6 } from "./defs/aa-pack-6";
import { arduinoNano } from "./defs/arduino-nano";
import { arduinoUno } from "./defs/arduino-uno";
import { busServoAdapter } from "./defs/bus-servo-adapter";
import { dcPowerSupply12v } from "./defs/dc-power-supply-12v";
import { powerSupply12v5a } from "./defs/power-supply-12v-5a";
import { esp32DevkitC } from "./defs/esp32-devkitc";
import { esp32S3DevkitC1 } from "./defs/esp32-s3-devkitc-1";
import { hcSr04 } from "./defs/hc-sr04";
import { hc05Bluetooth } from "./defs/hc05-bluetooth";
import { nrf24l01 } from "./defs/nrf24l01";
import { l298n } from "./defs/l298n";
import { ld19Lidar } from "./defs/ld19-lidar";
import { levelShifterBss138 } from "./defs/level-shifter-bss138";
import { lipo2s } from "./defs/lipo-2s";
import { lm2596 } from "./defs/lm2596";
import { mg996r } from "./defs/mg996r";
import { mpu6050Gy521 } from "./defs/mpu6050-gy521";
import { bme280 } from "./defs/bme280";
import { bh1750 } from "./defs/bh1750";
import { vl53l0x } from "./defs/vl53l0x";
import { pirHcSr501 } from "./defs/pir-hc-sr501";
import { dht22 } from "./defs/dht22";
import { gpsNeo6m } from "./defs/gps-neo6m";
import { joystickKy023 } from "./defs/joystick-ky023";
import { potentiometer10k } from "./defs/potentiometer-10k";
import { rotaryEncoderKy040 } from "./defs/rotary-encoder-ky040";
import { nema17Stepper } from "./defs/nema17-stepper";
import { piPico2 } from "./defs/pi-pico-2";
import { piCameraModule3 } from "./defs/pi-camera-module-3";
import { lcd1602I2c } from "./defs/lcd-1602-i2c";
import { ds3231 } from "./defs/ds3231";
import { limitSwitch } from "./defs/limit-switch";
import { max7219Matrix } from "./defs/max7219-matrix";
import { max7219Digits } from "./defs/max7219-digits";
import { tm1637Display } from "./defs/tm1637-display";
import { ht16k33Alphanumeric } from "./defs/ht16k33-alphanumeric";
import { epaper2in13V4 } from "./defs/epaper-2in13-v4";
import { arducamMini2mpPlus } from "./defs/arducam-mini-2mp-plus";
import { microOledHdmiKit } from "./defs/micro-oled-hdmi-kit";
import { st7735rTft128x160 } from "./defs/st7735r-tft-128x160";
import { st7789Tft240x240 } from "./defs/st7789-tft-240x240";
import { gc9a01TftRound } from "./defs/gc9a01-tft-round";
import { ili9341TftTouch } from "./defs/ili9341-tft-touch";
import { ssd1351Oled128x128 } from "./defs/ssd1351-oled-128x128";
import { ssd1331Oled96x64 } from "./defs/ssd1331-oled-96x64";
import { sharpMemoryLcd144x168 } from "./defs/sharp-memory-lcd-144x168";
import { pushButton6mm } from "./defs/push-button-6mm";
import { raspberryPi5 } from "./defs/raspberry-pi-5";
import { realsenseD457 } from "./defs/realsense-d457";
import { rdkS100 } from "./defs/rdk-s100";
import { rdkS100CameraBoard } from "./defs/rdk-s100-camera-board";
import { rdkStereoCamera } from "./defs/rdk-stereo-camera";
import { rdkX3 } from "./defs/rdk-x3";
import { rdkX3CameraAdapter } from "./defs/rdk-x3-camera-adapter";
import { rdkX3CameraRs400w } from "./defs/rdk-x3-camera-rs400w";
import { rdkX3CameraRs800w } from "./defs/rdk-x3-camera-rs800w";
import { rdkX3Module } from "./defs/rdk-x3-module";
import { rdkX5 } from "./defs/rdk-x5";
import { rdkX5CameraRs800w } from "./defs/rdk-x5-camera-rs800w";
import { rdkX5PoeModule } from "./defs/rdk-x5-poe-module";
import { rdkX5PowerAdapter } from "./defs/rdk-x5-power-adapter";
import { relayModule5v1ch } from "./defs/relay-module-5v-1ch";
import { ws2812bStrip } from "./defs/ws2812b-strip";
import { led5mm } from "./defs/led-5mm";
import { buzzerKy006 } from "./defs/buzzer-ky006";
import { sg90 } from "./defs/sg90";
import { ssd1306OledI2c } from "./defs/ssd1306-oled-i2c";
import { ssd1306Oled128x32I2c } from "./defs/ssd1306-oled-128x32-i2c";
import { sh1106OledI2c } from "./defs/sh1106-oled-i2c";
import { waveshareOled049I2c } from "./defs/waveshare-oled-049-i2c";
import { sts3215 } from "./defs/sts3215";
import { tb6612fng } from "./defs/tb6612fng";
import { tcrt5000 } from "./defs/tcrt5000";
import { ttGearMotor } from "./defs/tt-gear-motor";
import { yahboomImx219Camera } from "./defs/yahboom-imx219-camera";
import { arduinoMega2560 } from "./defs/arduino-mega-2560";
import { raspberryPi4 } from "./defs/raspberry-pi-4";
import { piPicoW } from "./defs/pi-pico-w";
import { esp32C3DevkitM1 } from "./defs/esp32-c3-devkitm-1";
import type { Lang } from "../i18n/lang";
import { categoryLabel, partText } from "../i18n/partText";
import { customPart, registeredCustomParts } from "./customRegistry";
import type { PartDef } from "./types";

// In library order: boards, motors, drivers, sensors, power, helpers.
export const CATALOG: PartDef[] = [
  arduinoUno,
  esp32DevkitC,
  raspberryPi5,
  rdkX5,
  rdkX3,
  rdkX3Module,
  rdkS100,
  piPico2,
  esp32S3DevkitC1,
  arduinoNano,
  arduinoMega2560,
  raspberryPi4,
  piPicoW,
  esp32C3DevkitM1,
  ttGearMotor,
  sg90,
  mg90s,
  mg996r,
  sts3215,
  nema17Stepper,
  n20EncoderMotor,
  l298n,
  tb6612fng,
  drv8833,
  a4988,
  drv8825,
  pca9685,
  busServoAdapter,
  hcSr04,
  tcrt5000,
  mpu6050Gy521,
  bno085,
  bme280,
  bh1750,
  max17048FuelGauge,
  vl53l0x,
  pirHcSr501,
  dht22,
  gpsNeo6m,
  irObstacleKy032,
  photoresistorKy018,
  soilMoistureCapacitive,
  piCameraModule3,
  rdkX5CameraRs800w,
  rdkX3CameraRs400w,
  rdkX3CameraRs800w,
  rdkStereoCamera,
  yahboomImx219Camera,
  arducamMini2mpPlus,
  realsenseD457,
  ld19Lidar,
  ssd1306OledI2c,
  ssd1306Oled128x32I2c,
  sh1106OledI2c,
  waveshareOled049I2c,
  st7735rTft128x160,
  st7789Tft240x240,
  gc9a01TftRound,
  ili9341TftTouch,
  ssd1351Oled128x128,
  ssd1331Oled96x64,
  sharpMemoryLcd144x168,
  microOledHdmiKit,
  lcd1602I2c,
  epaper2in13V4,
  tm1637Display,
  max7219Digits,
  ht16k33Alphanumeric,
  max7219Matrix,
  neopixelRing16,
  aaPack4,
  aaPack6,
  battery9v,
  lipo1s,
  lipo2s,
  lipo3s,
  lm2596,
  tp4056Module,
  mt3608,
  pololuS9v11f5,
  pololuS9v11f3s5,
  husb238Pd,
  rdkX5PowerAdapter,
  rdkX5PoeModule,
  dcPowerSupply12v,
  powerSupply12v5a,
  levelShifterBss138,
  rdkX3CameraAdapter,
  rdkS100CameraBoard,
  pushButton6mm,
  limitSwitch,
  ds3231,
  hc05Bluetooth,
  nrf24l01,
  relayModule5v1ch,
  ws2812bStrip,
  led5mm,
  buzzerKy006,
  joystickKy023,
  potentiometer10k,
  rotaryEncoderKy040,
];

// Test-only: extra parts that getPart finds before the catalog. Production
// never sets it. Only getPart and allParts see these parts; searchParts,
// partsList (src/tables) and batteriesFor (src/checks/rules/shared.ts) read
// CATALOG alone (partsList adds the design's own parts after it).
let testParts: PartDef[] | null = null;
export function setTestParts(parts: PartDef[] | null): void {
  testParts = parts;
}

/**
 * The part with this id: a test part, a catalog part, or else one of the
 * maker's own parts (customRegistry.ts), which only answers ids of the
 * `custom-<uuid>` form and so can never shadow a catalog part.
 */
export function getPart(id: string): PartDef | undefined {
  return testParts?.find((p) => p.id === id) ?? CATALOG.find((p) => p.id === id) ?? customPart(id);
}

/** Every part getPart can find: the test override parts, the catalog, then the maker's own parts. */
export function allParts(): PartDef[] {
  return [...(testParts ?? []), ...CATALOG, ...registeredCustomParts()];
}

/**
 * Parts whose name or a keyword contains every word of the query, ignoring
 * case. In Chinese the part's Chinese description and category count too, so
 * 舵机 finds the servos.
 */
export function searchParts(query: string, lang: Lang = "en"): PartDef[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return CATALOG.filter((part) => {
    const zh = lang === "zh" ? [partText("zh", part.id).description, categoryLabel("zh", part.category)] : [];
    const haystack = [part.name, ...part.keywords, ...zh].map((s) => s.toLowerCase());
    return words.every((w) => haystack.some((h) => h.includes(w)));
  });
}
