// Designs the companion's tests share: the two Linux examples, and a Pi 5
// with an HC-SR04 (Echo through a level shifter) and an MPU-6050 on I²C 1.

import { runChecks } from "../../src/checks";
import { builder } from "../../src/checks/testing";
import type { Design } from "../../src/design/types";
import { pi5Lidar } from "../../src/examples/pi5Lidar";
import { rdkX5Vision } from "../../src/examples/rdkX5Vision";
import { simModel } from "../../src/sim/model";
import { labBoard } from "./boards";

export const boardOf = (d: Design, type: string) => d.parts.find((p) => p.type === type)!;

export function built(d: Design, type: string) {
  const board = boardOf(d, type);
  return { design: d, board, sim: simModel(d, runChecks(d), board.id), lab: labBoard(d, board)! };
}

export const lidarExample = () => built(pi5Lidar(), "raspberry-pi-5");
export const x5Example = () => built(rdkX5Vision(), "rdk-x5");

/** A Pi 5 (or a Pi 4: the same header) ranging with an HC-SR04 (Trig GPIO23 pin 16, Echo GPIO24 pin 18 through a BSS138) and an MPU-6050 on GPIO2/3. */
export function piSonar(type: "raspberry-pi-5" | "raspberry-pi-4" = "raspberry-pi-5"): Design {
  const b = builder();
  const pi = b.add(type);
  const sonar = b.add("hc-sr04");
  const shifter = b.add("level-shifter-bss138");
  const imu = b.add("mpu6050-gy521");
  b.wire([sonar, "vcc"], [pi, "pin2"]); // 5V
  b.wire([sonar, "gnd"], [pi, "pin6"]);
  b.wire([sonar, "trig"], [pi, "pin16"]); // GPIO23
  b.wire([sonar, "echo"], [shifter, "hv1"]);
  b.wire([shifter, "lv1"], [pi, "pin18"]); // GPIO24
  b.wire([shifter, "lv"], [pi, "pin1"]); // 3V3
  b.wire([shifter, "hv"], [pi, "pin4"]); // 5V
  b.wire([shifter, "gnd1"], [pi, "pin9"]);
  b.wire([imu, "vcc"], [pi, "pin17"]); // 3V3
  b.wire([imu, "gnd"], [pi, "pin14"]);
  b.wire([imu, "sda"], [pi, "pin3"]); // GPIO2
  b.wire([imu, "scl"], [pi, "pin5"]); // GPIO3
  return { ...b.design, name: "Sonar test" };
}

/**
 * An Uno with an HC-SR04 (Trig D11, Echo D12), a TCRT5000 (AO on A0, DO on
 * D2) and an MPU-6050 on A4/A5 (SDA/SCL), for the AVR runner.
 */
export function unoBench(): Design {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const sonar = b.add("hc-sr04");
  const line = b.add("tcrt5000");
  const imu = b.add("mpu6050-gy521");
  b.wire([sonar, "vcc"], [uno, "5v"]);
  b.wire([sonar, "gnd"], [uno, "gnd1"]);
  b.wire([sonar, "trig"], [uno, "d11"]);
  b.wire([sonar, "echo"], [uno, "d12"]);
  b.wire([line, "vcc"], [uno, "5v"]);
  b.wire([line, "gnd"], [uno, "gnd2"]);
  b.wire([line, "ao"], [uno, "a0"]);
  b.wire([line, "do"], [uno, "d2"]);
  b.wire([imu, "vcc"], [uno, "5v"]);
  b.wire([imu, "gnd"], [uno, "gnd3"]);
  b.wire([imu, "sda"], [uno, "a4"]);
  b.wire([imu, "scl"], [uno, "a5"]);
  return { ...b.design, name: "Uno bench" };
}

/** A Nano with a TCRT5000's AO on A6 (an ADC-only pin) and DO on D4. */
export function nanoBench(): Design {
  const b = builder();
  const nano = b.add("arduino-nano");
  const line = b.add("tcrt5000");
  b.wire([line, "vcc"], [nano, "5v"]);
  b.wire([line, "gnd"], [nano, "gnd1"]);
  b.wire([line, "ao"], [nano, "a6"]);
  b.wire([line, "do"], [nano, "d4"]);
  return { ...b.design, name: "Nano bench" };
}

/**
 * A Mega 2560 bench (R177), on pins only the Mega has: an HC-05 on Serial1
 * (its TXD on D19, the board's RX1; D18, TX1, to its RXD through a BSS138
 * channel), an MPU-6050 on D20/D21 (SDA/SCL), an HC-SR04 (Trig D22, Echo
 * D23), a TCRT5000 (AO on A8, DO on D3) and a relay on D42.
 */
export function megaBench(): Design {
  const b = builder();
  const mega = b.add("arduino-mega-2560-r3");
  const bt = b.add("hc05-bluetooth");
  const shifter = b.add("level-shifter-bss138");
  const imu = b.add("mpu6050-gy521");
  const sonar = b.add("hc-sr04");
  const line = b.add("tcrt5000");
  const relay = b.add("relay-module-5v-1ch");
  b.wire([bt, "vcc"], [mega, "5v"]);
  b.wire([bt, "gnd"], [mega, "gnd1"]);
  b.wire([bt, "txd"], [mega, "d19"]);
  b.wire([mega, "d18"], [shifter, "hv1"]);
  b.wire([shifter, "lv1"], [bt, "rxd"]);
  b.wire([shifter, "lv"], [mega, "3v3"]);
  b.wire([shifter, "hv"], [mega, "5v"]);
  b.wire([shifter, "gnd1"], [mega, "gnd2"]);
  b.wire([imu, "vcc"], [mega, "5v"]);
  b.wire([imu, "gnd"], [mega, "gnd3"]);
  b.wire([imu, "sda"], [mega, "d20"]);
  b.wire([imu, "scl"], [mega, "d21"]);
  b.wire([sonar, "vcc"], [mega, "5v-x1"]);
  b.wire([sonar, "gnd"], [mega, "gnd4"]);
  b.wire([sonar, "trig"], [mega, "d22"]);
  b.wire([sonar, "echo"], [mega, "d23"]);
  b.wire([line, "vcc"], [mega, "5v-x2"]);
  b.wire([line, "gnd"], [mega, "gnd5"]);
  b.wire([line, "ao"], [mega, "a8"]);
  b.wire([line, "do"], [mega, "d3"]);
  b.wire([relay, "vcc"], [mega, "5v-x1"]);
  b.wire([relay, "gnd"], [mega, "gnd4"]);
  b.wire([relay, "in"], [mega, "d42"]);
  return { ...b.design, name: "Mega bench" };
}

/** The design and SimBoard of an Uno, Nano or Mega fixture (the AVR boards have no Linux header). */
export function builtAvr(d: Design, type: "arduino-uno-r3" | "arduino-nano" | "arduino-mega-2560-r3") {
  const board = boardOf(d, type);
  return { design: d, board, sim: simModel(d, runChecks(d), board.id) };
}

/**
 * A Pico 2 bench: a relay on GP15 (pin 20), an MPU-6050 on I2C0's default
 * pins GP4/GP5 (pins 6/7), an HC-SR04 (Trig GP16 pin 21, Echo through a
 * BSS138 to GP17 pin 22) and an HC-05 on UART0 (GP0 TX pin 1 → RXD, TXD →
 * GP1 RX pin 2). The relay and sonar on VBUS (pin 40), the HC-05 on VSYS
 * (pin 39), 3.3 V parts on 3V3(OUT) (pin 36).
 */
export function picoBench(): Design {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const relay = b.add("relay-module-5v-1ch");
  const imu = b.add("mpu6050-gy521");
  const sonar = b.add("hc-sr04");
  const shifter = b.add("level-shifter-bss138");
  const bt = b.add("hc05-bluetooth");
  b.wire([relay, "vcc"], [pico, "pin40"]);
  b.wire([relay, "gnd"], [pico, "pin18"]);
  b.wire([relay, "in"], [pico, "pin20"]); // GP15
  b.wire([imu, "vcc"], [pico, "pin36"]);
  b.wire([imu, "gnd"], [pico, "pin3"]);
  b.wire([imu, "sda"], [pico, "pin6"]); // GP4
  b.wire([imu, "scl"], [pico, "pin7"]); // GP5
  b.wire([sonar, "vcc"], [pico, "pin40"]);
  b.wire([sonar, "gnd"], [pico, "pin23"]);
  b.wire([sonar, "trig"], [pico, "pin21"]); // GP16
  b.wire([sonar, "echo"], [shifter, "hv1"]);
  b.wire([shifter, "lv1"], [pico, "pin22"]); // GP17
  b.wire([shifter, "lv"], [pico, "pin36"]);
  b.wire([shifter, "hv"], [pico, "pin40"]);
  b.wire([shifter, "gnd1"], [pico, "pin28"]);
  b.wire([bt, "vcc"], [pico, "pin39"]); // VSYS: VBUS's budget is the relay's and the sonar's
  b.wire([bt, "gnd"], [pico, "pin38"]);
  b.wire([bt, "rxd"], [pico, "pin1"]); // GP0, UART0 TX
  b.wire([bt, "txd"], [pico, "pin2"]); // GP1, UART0 RX
  return { ...b.design, name: "Pico bench" };
}

/** An Uno with a relay on D7, for a blink. */
export function unoRelay(): Design {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const relay = b.add("relay-module-5v-1ch");
  b.wire([relay, "vcc"], [uno, "5v"]);
  b.wire([relay, "gnd"], [uno, "gnd1"]);
  b.wire([relay, "in"], [uno, "d7"]);
  return { ...b.design, name: "Uno relay" };
}

/** An ESP32 DevKitC with a relay on GPIO2 (LED_BUILTIN, for a blink) and an SSD1306 on GPIO21/22 (Wire's default pins). */
export function esp32Bench(): Design {
  const b = builder();
  const esp = b.add("esp32-devkitc");
  const relay = b.add("relay-module-5v-1ch");
  const oled = b.add("ssd1306-oled-i2c");
  b.wire([relay, "vcc"], [esp, "5v"]);
  b.wire([relay, "gnd"], [esp, "gnd1"]);
  b.wire([relay, "in"], [esp, "gpio2"]);
  b.wire([oled, "vcc"], [esp, "3v3"]);
  b.wire([oled, "gnd"], [esp, "gnd2"]);
  b.wire([oled, "sda"], [esp, "gpio21"]);
  b.wire([oled, "scl"], [esp, "gpio22"]);
  return { ...b.design, name: "ESP32 bench" };
}

/**
 * An ESP32-C3-DevKitM-1 with an LED on GPIO3 and an SSD1306 on GPIO8/9 (Wire's
 * default pins on the C3). An LED, not the other benches' relay: the relay
 * module draws more than this board's 5V pin gives.
 */
export function c3Bench(): Design {
  const b = builder();
  const esp = b.add("esp32-c3-devkitm-1");
  const led = b.add("led-5mm");
  const oled = b.add("ssd1306-oled-i2c");
  b.wire([led, "anode"], [esp, "gpio3"]);
  b.wire([led, "cathode"], [esp, "gnd1"]);
  b.wire([oled, "vcc"], [esp, "3v3_1"]);
  b.wire([oled, "gnd"], [esp, "gnd2"]);
  b.wire([oled, "sda"], [esp, "gpio8"]);
  b.wire([oled, "scl"], [esp, "gpio9"]);
  return { ...b.design, name: "C3 bench" };
}

/** A Pico W with an LED on GP15 (pin 20) and an MPU-6050 on I2C0's default pins GP4/GP5 (pins 6/7). */
export function picoWBench(): Design {
  const b = builder();
  const pico = b.add("pi-pico-w");
  const led = b.add("led-5mm");
  const imu = b.add("mpu6050-gy521");
  b.wire([led, "anode"], [pico, "pin20"]); // GP15
  b.wire([led, "cathode"], [pico, "pin18"]);
  b.wire([imu, "vcc"], [pico, "pin36"]);
  b.wire([imu, "gnd"], [pico, "pin3"]);
  b.wire([imu, "sda"], [pico, "pin6"]); // GP4
  b.wire([imu, "scl"], [pico, "pin7"]); // GP5
  return { ...b.design, name: "Pico W bench" };
}

/** An ESP32 DevKitC with an HC-SR04 (Trig GPIO5, Echo GPIO18 through a BSS138). */
export function esp32Sonar(): Design {
  const b = builder();
  const esp = b.add("esp32-devkitc");
  const sonar = b.add("hc-sr04");
  const shifter = b.add("level-shifter-bss138");
  b.wire([sonar, "vcc"], [esp, "5v"]);
  b.wire([sonar, "gnd"], [esp, "gnd1"]);
  b.wire([sonar, "trig"], [esp, "gpio5"]);
  b.wire([sonar, "echo"], [shifter, "hv1"]);
  b.wire([shifter, "lv1"], [esp, "gpio18"]);
  b.wire([shifter, "lv"], [esp, "3v3"]);
  b.wire([shifter, "hv"], [esp, "5v"]);
  b.wire([shifter, "gnd1"], [esp, "gnd2"]);
  return { ...b.design, name: "ESP32 sonar" };
}

/** An ESP32 DevKitC with an MPU-6050 on GPIO21/22 (Wire's default pins). */
export function esp32Imu(): Design {
  const b = builder();
  const esp = b.add("esp32-devkitc");
  const imu = b.add("mpu6050-gy521");
  b.wire([imu, "vcc"], [esp, "3v3"]);
  b.wire([imu, "gnd"], [esp, "gnd1"]);
  b.wire([imu, "sda"], [esp, "gpio21"]);
  b.wire([imu, "scl"], [esp, "gpio22"]);
  return { ...b.design, name: "ESP32 IMU" };
}

/** An ESP32-S3 DevKitC-1 on its own (the S3's session and MOTD). */
export function esp32S3Bare(): Design {
  const b = builder();
  b.add("esp32-s3-devkitc-1");
  return { ...b.design, name: "ESP32-S3" };
}

/** A Pi 5 on a 2S LiPo through an LM2596 (5 V) into its 5V pin, with an HC-05 on UART0 (pins 8/10). */
export function piBattery(): Design {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const pack = b.add("lipo-2s");
  const buck = b.add("lm2596");
  const bt = b.add("hc05-bluetooth");
  b.wire([pack, "plus"], [buck, "in_plus"]);
  b.wire([pack, "minus"], [buck, "in_minus"]);
  b.wire([buck, "out_plus"], [pi, "pin2"]);
  b.wire([buck, "out_minus"], [pi, "pin6"]);
  b.wire([bt, "vcc"], [pi, "pin4"]);
  b.wire([bt, "gnd"], [pi, "pin14"]);
  b.wire([bt, "rxd"], [pi, "pin8"]); // GPIO14, TX
  b.wire([bt, "txd"], [pi, "pin10"]); // GPIO15, RX
  return { ...b.design, name: "Battery Pi" };
}

export const picoExample = () => built(picoBench(), "pi-pico-2");
export const esp32Example = () => built(esp32Imu(), "esp32-devkitc");
export const esp32SonarExample = () => built(esp32Sonar(), "esp32-devkitc");

/**
 * An Uno with an HC-05 on SoftwareSerial pins, or on D0/D1 (`uart`): its TXD
 * straight to the board's RX (3.3 V reads high on the Uno), the board's TX to
 * its RXD (not 5 V tolerant) through a BSS138 channel, as a maker would.
 */
export function unoBluetooth(pins: "soft" | "uart" = "soft"): Design {
  const [rx, tx] = pins === "soft" ? ["d2", "d3"] : ["d0", "d1"];
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const bt = b.add("hc05-bluetooth");
  const shifter = b.add("level-shifter-bss138");
  b.wire([bt, "vcc"], [uno, "5v"]);
  b.wire([bt, "gnd"], [uno, "gnd1"]);
  b.wire([bt, "txd"], [uno, rx]);
  b.wire([uno, tx], [shifter, "hv1"]);
  b.wire([shifter, "lv1"], [bt, "rxd"]);
  b.wire([shifter, "lv"], [uno, "3v3"]);
  b.wire([shifter, "hv"], [uno, "5v"]);
  b.wire([shifter, "gnd1"], [uno, "gnd2"]);
  return { ...b.design, name: `Uno Bluetooth (${pins})` };
}

/**
 * An Uno with the bus servo adapter's header on D10 (its RX, the board's RX)
 * and D11 (its TX, the board's TX), one STS3215 (ID 1) on a 2S LiPo. The
 * checks flag both pins (no hardware UART there), so a test builds its
 * SimBoard without warnings to reach the runner's own refusal.
 */
export function unoServoBus(): Design {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const bus = b.add("bus-servo-adapter");
  const servo = b.add("sts3215", { id: 1 });
  const lipo = b.add("lipo-2s");
  b.wire([uno, "d11"], [bus, "tx"]);
  b.wire([uno, "d10"], [bus, "rx"]);
  b.wire([uno, "gnd1"], [bus, "gnd"]);
  b.wire([lipo, "plus"], [bus, "dc-plus"]);
  b.wire([lipo, "minus"], [bus, "dc-minus"]);
  b.cable([bus, "servo1"], [servo, "bus1"]);
  return { ...b.design, name: "Uno servo bus" };
}
