// The device models, by part type. A part type missing here has no
// simulation yet; the console says so.

import type { DeviceFactory } from "../types";
import { a4988 } from "./a4988";
import { arducam } from "./arducam";
import { bme280 } from "./bme280";
import { bh1750 } from "./bh1750";
import { max17048 } from "./max17048";
import { husb238 } from "./husb238";
import { ds3231 } from "./ds3231";
import { busServoAdapter } from "./busServoAdapter";
import { buzzer } from "./buzzer";
import { camera } from "./camera";
import { dht22 } from "./dht22";
import { drv8825 } from "./drv8825";
import { gpsNeo6m } from "./gpsNeo6m";
import { hc05 } from "./hc05";
import { hcSr04 } from "./hcSr04";
import { hdmiDisplay } from "./hdmiDisplay";
import { irObstacle } from "./irObstacle";
import { joystick } from "./joystick";
import { drv8833, l298n, tb6612fng } from "./hBridge";
import { ld19 } from "./ld19";
import { led } from "./led";
import { levelShifter } from "./levelShifter";
import { mpu6050 } from "./mpu6050";
import { bno085 } from "./bno085";
import { n20EncoderMotor } from "./n20EncoderMotor";
import { nema17 } from "./nema17";
import { pca9685 } from "./pca9685";
import { photoresistor } from "./photoresistor";
import { pirHcSr501 } from "./pir";
import { potentiometer } from "./potentiometer";
import { power } from "./power";
import { lcd1602 } from "./lcd1602";
import { limitSwitch } from "./limitSwitch";
import { max7219, max7219Digits } from "./max7219";
import { epaper } from "./epaper";
import { ht16k33 } from "./ht16k33";
import { tm1637 } from "./tm1637";
import { spiScreen } from "./spiScreen";
import { sharpScreen } from "./sharpScreen";
import { pushButton } from "./pushButton";
import { relay } from "./relay";
import { rotaryEncoder } from "./rotaryEncoder";
import { servo } from "./servo";
import { soilMoisture } from "./soilMoisture";
import { sts3215 } from "./sts3215";
import { ssd1306 } from "./ssd1306";
import { tcrt5000 } from "./tcrt5000";
import { ttMotor } from "./ttMotor";
import { vl53l0x } from "./vl53l0x";
import { ws2812b } from "./ws2812b";

export const DEVICE_FACTORIES: Readonly<Record<string, DeviceFactory>> = Object.freeze({
  "hc-sr04": hcSr04,
  "arducam-mini-2mp-plus": arducam,
  "lcd-1602-i2c": lcd1602,
  "max7219-matrix": max7219,
  "max7219-digits": max7219Digits,
  "tm1637-display": tm1637,
  "ht16k33-alphanumeric": ht16k33,
  "epaper-2in13-v4": epaper,
  // An HDMI display on a cable from the board's HDMI port (R201).
  "micro-oled-hdmi-kit": hdmiDisplay,
  "st7735r-tft-128x160": spiScreen("st7735r-tft-128x160"),
  "st7789-tft-240x240": spiScreen("st7789-tft-240x240"),
  "gc9a01-tft-round": spiScreen("gc9a01-tft-round"),
  "ili9341-tft-touch": spiScreen("ili9341-tft-touch"),
  "ssd1351-oled-128x128": spiScreen("ssd1351-oled-128x128"),
  "ssd1331-oled-96x64": spiScreen("ssd1331-oled-96x64"),
  "sharp-memory-lcd-144x168": sharpScreen,
  "push-button-6mm": pushButton,
  "limit-switch": limitSwitch,
  tcrt5000,
  sg90: servo,
  mg90s: servo,
  mg996r: servo,
  l298n,
  tb6612fng,
  drv8833,
  "n20-encoder-motor": n20EncoderMotor,
  "tt-gear-motor": ttMotor,
  a4988,
  drv8825,
  "nema17-stepper": nema17,
  pca9685,
  "relay-module-5v-1ch": relay,
  "ssd1306-oled-i2c": ssd1306,
  "ssd1306-oled-128x32-i2c": ssd1306,
  "sh1106-oled-i2c": ssd1306,
  "waveshare-oled-049-i2c": ssd1306,
  "mpu6050-gy521": mpu6050,
  bno085,
  bme280,
  bh1750,
  "max17048-fuel-gauge": max17048,
  ds3231,
  vl53l0x,
  "pir-hc-sr501": pirHcSr501,
  "ir-obstacle-ky032": irObstacle,
  "photoresistor-ky018": photoresistor,
  "soil-moisture-capacitive": soilMoisture,
  dht22,
  "gps-neo6m": gpsNeo6m,
  "joystick-ky023": joystick,
  "potentiometer-10k": potentiometer,
  "rotary-encoder-ky040": rotaryEncoder,
  "led-5mm": led,
  "buzzer-ky006": buzzer,
  "ws2812b-strip": ws2812b,
  "neopixel-ring-16": ws2812b,
  "ld19-lidar": ld19,
  "level-shifter-bss138": levelShifter,
  "bus-servo-adapter": busServoAdapter,
  sts3215,
  "hc05-bluetooth": hc05,
  // The cameras: one factory, the frame from the def's `camera` field.
  "pi-camera-module-3": camera,
  "realsense-d457": camera,
  "rdk-stereo-camera": camera,
  "rdk-x5-camera-rs800w": camera,
  "rdk-x3-camera-rs400w": camera,
  "rdk-x3-camera-rs800w": camera,
  "yahboom-imx219-camera": camera,
  "rdk-s100-camera-board": camera,
  // The power parts: one factory.
  "lipo-1s": power,
  "lipo-2s": power,
  "lipo-3s": power,
  "battery-9v": power,
  "aa-pack-4": power,
  "aa-pack-6": power,
  lm2596: power,
  "tp4056-module": power,
  mt3608: power,
  "pololu-s9v11f5": power,
  "pololu-s9v11f3s5": power,
  "husb238-pd": husb238,
  "dc-power-supply-12v": power,
  "power-supply-12v-5a": power,
  "rdk-x5-poe-module": power,
  "rdk-x5-power-adapter": power,
  "rdk-x3-camera-adapter": power,
});

/** The factory for a part type, or null when it has no model yet. */
export function deviceFactory(type: string): DeviceFactory | null {
  return Object.hasOwn(DEVICE_FACTORIES, type) ? DEVICE_FACTORIES[type] : null;
}
