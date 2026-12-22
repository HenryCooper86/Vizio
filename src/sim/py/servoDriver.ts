// The `servo_driver(channel, angle)` helper's native twin, shared by the
// three scripted Pythons: a servo on a PCA9685's output, by channel. Its
// source is `servoDriverPython` (devices/pca9685Math.ts), which each binding
// wraps in its own I2C API.

import { PCA9685_ADDRESS, SERVO_DRIVER_RANGE, writeServoChannel } from "../devices/pca9685Math";
import type { Device, SimBoard } from "../types";
import { NONE, PyError, asInt, asNum, fn, parseArgs, type PyValue } from "./eval";

/**
 * The native `servo_driver(channel, angle)`: the helper source's steps
 * (`writeServoChannel`, the source being `servoDriverPython`) on the chip at
 * `first` (or the call's own `address`) that `find` reaches, or `missing()` raised when none answers.
 */
export function servoDriverNative(board: SimBoard, find: (address: number) => Device["i2c"] | null | undefined, missing: () => PyError, first = PCA9685_ADDRESS): PyValue {
  return fn("servo_driver", (a, k) => {
    const [chv, anglev, at] = parseArgs("servo_driver", a, k, ["channel", "angle", "address"], 2);
    const channel = asInt(chv, "channel");
    const angle = asNum(anglev, "angle");
    if (channel < 0 || channel > 15 || angle < 0 || angle > 180) throw new PyError("ValueError", SERVO_DRIVER_RANGE);
    const i2c = find(at ? asInt(at, "address") : first);
    if (!i2c) throw missing();
    writeServoChannel(
      { write: (bytes) => i2c.write(bytes, board.now()), read: (reg) => i2c.read(1, reg, board.now())[0] ?? 0 },
      channel,
      angle,
      (ms) => board.tick(ms),
    );
    return NONE;
  });
}
