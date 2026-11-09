// The device models, by part type. A part type missing here has no
// simulation yet; the console says so.

import type { DeviceFactory } from "../types";
import { a4988 } from "./a4988";
import { hcSr04 } from "./hcSr04";
import { l298n, tb6612fng } from "./hBridge";
import { ld19 } from "./ld19";
import { levelShifter } from "./levelShifter";
import { mpu6050 } from "./mpu6050";
import { nema17 } from "./nema17";
import { pushButton } from "./pushButton";
import { relay } from "./relay";
import { servo } from "./servo";
import { ssd1306 } from "./ssd1306";
import { tcrt5000 } from "./tcrt5000";
import { ttMotor } from "./ttMotor";

export const DEVICE_FACTORIES: Readonly<Record<string, DeviceFactory>> = Object.freeze({
  "hc-sr04": hcSr04,
  "push-button-6mm": pushButton,
  tcrt5000,
  sg90: servo,
  mg996r: servo,
  l298n,
  tb6612fng,
  "tt-gear-motor": ttMotor,
  a4988,
  "nema17-stepper": nema17,
  "relay-module-5v-1ch": relay,
  "ssd1306-oled-i2c": ssd1306,
  "mpu6050-gy521": mpu6050,
  "ld19-lidar": ld19,
  "level-shifter-bss138": levelShifter,
});

/** The factory for a part type, or null when it has no model yet. */
export function deviceFactory(type: string): DeviceFactory | null {
  return Object.hasOwn(DEVICE_FACTORIES, type) ? DEVICE_FACTORIES[type] : null;
}
