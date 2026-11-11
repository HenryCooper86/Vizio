// The Program editor's first text: the board's pin setup code with its
// "your code here" line replaced by a short example for the wired parts,
// using the helpers in vizio.py (./shims.ts). Comments follow the language,
// as the pin setup code's do; code and printed labels are ASCII.

import type { SetupPin } from "../../export/pinSetupModel";
import { CONSOLE } from "../../i18n/console";
import type { Lang } from "../../i18n/lang";
import type { SimBoard, SimDevice } from "../types";

const pinOf = (d: SimDevice, devicePin: string): SetupPin | undefined => d.pins.find((p) => p.devicePin === devicePin)?.boardPin;
const wired = (board: SimBoard, type: string) => board.devices.filter((d) => d.part.type === type && d.pins.length > 0);

/** An input's read: the setup code's pin object when it made one, else a Pin. */
const readOf = (p: SetupPin) =>
  p.mode ? `${p.name.toLowerCase()}.value()` : `Pin(${p.name}, Pin.IN).value()`;

export function exampleProgram(board: SimBoard, setupCode: string, lang: Lang): string {
  const m = CONSOLE[lang].example;
  const hasI2c = /^i2c = I2C\(/m.test(setupCode);
  const imports = new Set<string>();
  const reads: string[] = []; // print lines in the loop
  const before: string[] = [];

  wired(board, "push-button-6mm").forEach((d, i) => {
    const p = d.pins[0]?.boardPin;
    if (p) reads.push(`print("button${i ? i + 1 : ""}", ${readOf(p)})`);
  });
  wired(board, "tcrt5000").forEach((d, i) => {
    const p = pinOf(d, "do");
    if (p) reads.push(`print("line${i ? i + 1 : ""}", ${readOf(p)})`);
  });
  wired(board, "hc-sr04").forEach((d, i) => {
    const trig = pinOf(d, "trig");
    const echo = pinOf(d, "echo");
    if (!trig || !echo) return;
    imports.add("distance_cm");
    reads.push(`print("distance_cm${i ? i + 1 : ""}", distance_cm(Pin(${trig.name}), Pin(${echo.name})))`);
  });
  if (hasI2c && wired(board, "mpu6050-gy521").length) {
    imports.add("imu_accel");
    reads.push(`print("accel", imu_accel(i2c))`);
  }
  if (hasI2c && wired(board, "bme280").length) {
    imports.add("climate");
    reads.push(`print("climate", climate(i2c))`);
  }
  if (hasI2c && wired(board, "ssd1306-oled-i2c").length) {
    imports.add("oled_text");
    before.push(`# ${m.oled}`, `oled_text(i2c, "Hello", "from Vizio")`, "");
  }
  if (hasI2c && wired(board, "pca9685").length) {
    const channels = [...new Set(board.devices.flatMap((d) => d.driven ?? []).map((x) => Number(x.output.slice(3))))].sort((a, b) => a - b);
    if (channels.length) {
      imports.add("servo_driver");
      before.push(`# ${m.servoDriver}`, ...channels.map((c) => `servo_driver(i2c, ${c}, 90)`), "");
    }
  }
  const lidar = wired(board, "ld19-lidar")[0];
  const tx = lidar && pinOf(lidar, "tx");
  if (tx) {
    imports.add("lidar_points");
    reads.push(`print("lidar", lidar_points(${tx.name}, 3))`);
  }

  const body: string[] = ["import time"];
  if (imports.size) body.push(`from vizio import ${[...imports].join(", ")}`);
  body.push("");
  if (reads.length) {
    body.unshift(`# ${m.loop}`);
    body.push(...before, "while True:", ...reads.map((r) => `    ${r}`), "    time.sleep(0.5)");
  } else {
    body.unshift(`# ${m.count}`);
    body.push(...before, "for i in range(1, 4):", "    print(i)", "    time.sleep(0.5)");
  }

  // The setup code ends with its "your code here" comment: the example takes its place.
  const lines = setupCode.replace(/\n+$/, "").split("\n");
  if (lines.length && lines[lines.length - 1].startsWith("# ")) lines.pop();
  return [...lines, ...body].join("\n") + "\n";
}
