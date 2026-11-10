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

/** A Pi 5 ranging with an HC-SR04 (Trig GPIO23 pin 16, Echo GPIO24 pin 18 through a BSS138) and an MPU-6050 on GPIO2/3. */
export function piSonar(): Design {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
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

/** The design and SimBoard of an Uno or Nano fixture (the AVR boards have no Linux header). */
export function builtAvr(d: Design, type: "arduino-uno-r3" | "arduino-nano") {
  const board = boardOf(d, type);
  return { design: d, board, sim: simModel(d, runChecks(d), board.id) };
}
