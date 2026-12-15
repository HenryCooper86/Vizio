// The Program editor's first text: the board's pin setup code with its
// "your code here" line replaced by a short example for the wired parts,
// using the helpers in vizio.py (./shims.ts). Comments follow the language,
// as the pin setup code's do; code and printed labels are ASCII.

import { OLED_TYPES } from "../oledScreens";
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
  const extra = new Set<string>(); // plain imports for the examples above

  wired(board, "push-button-6mm").forEach((d, i) => {
    const p = d.pins[0]?.boardPin;
    if (p) reads.push(`print("button${i ? i + 1 : ""}", ${readOf(p)})`);
  });
  wired(board, "limit-switch").forEach((d, i) => {
    const p = d.pins[0]?.boardPin;
    if (p) reads.push(`print("switch${i ? i + 1 : ""}", ${readOf(p)})`);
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
  if (hasI2c && wired(board, "bno085").length) {
    imports.add("orientation");
    reads.push(`print("orientation", orientation(i2c))`);
  }
  if (hasI2c && wired(board, "bh1750").length) {
    imports.add("lux");
    reads.push(`print("lux", lux(i2c))`);
  }
  if (hasI2c && wired(board, "ds3231").length) {
    imports.add("rtc_time");
    reads.push(`print("clock", rtc_time(i2c))`);
  }
  if (hasI2c && wired(board, "vl53l0x").length) {
    imports.add("range_mm");
    reads.push(`print("range_mm", range_mm(i2c))`);
  }
  wired(board, "pir-hc-sr501").forEach((d, i) => {
    const p = pinOf(d, "out");
    if (p) reads.push(`print("motion${i ? i + 1 : ""}", ${readOf(p)})`);
  });
  wired(board, "dht22").forEach((d, i) => {
    const p = pinOf(d, "data");
    if (!p) return;
    const sensor = `dht_sensor${i ? i + 1 : ""}`;
    extra.add("import dht");
    before.push(`${sensor} = dht.DHT22(Pin(${p.name}))`, "");
    reads.push(`${sensor}.measure()`, `print("dht${i ? i + 1 : ""}", ${sensor}.temperature(), ${sensor}.humidity())`);
  });
  wired(board, "joystick-ky023").forEach((d, i) => {
    const x = pinOf(d, "vrx");
    const y = pinOf(d, "vry");
    if (!x || !y) return;
    extra.add("from machine import ADC");
    reads.push(`print("joystick${i ? i + 1 : ""}", ADC(${x.name}).read_u16(), ADC(${y.name}).read_u16())`);
    const sw = pinOf(d, "sw");
    if (sw) reads.push(`print("joystick${i ? i + 1 : ""} button", Pin(${sw.name}, Pin.IN, Pin.PULL_UP).value())`);
  });
  wired(board, "potentiometer-10k").forEach((d, i) => {
    const p = pinOf(d, "wiper");
    if (!p) return;
    extra.add("from machine import ADC");
    reads.push(`print("pot${i ? i + 1 : ""}", ADC(${p.name}).read_u16())`);
  });
  wired(board, "photoresistor-ky018").forEach((d, i) => {
    const p = pinOf(d, "s");
    if (!p) return;
    extra.add("from machine import ADC");
    reads.push(`print("light${i ? i + 1 : ""}", ADC(${p.name}).read_u16())`);
  });
  wired(board, "soil-moisture-capacitive").forEach((d, i) => {
    const p = pinOf(d, "aout");
    if (!p) return;
    extra.add("from machine import ADC");
    reads.push(`print("soil${i ? i + 1 : ""}", ADC(${p.name}).read_u16())`);
  });
  wired(board, "ir-obstacle-ky032").forEach((d, i) => {
    const p = pinOf(d, "s");
    if (p) reads.push(`print("obstacle${i ? i + 1 : ""}", ${readOf(p)})`);
  });
  wired(board, "rotary-encoder-ky040").forEach((d, i) => {
    const clk = pinOf(d, "clk");
    const dt = pinOf(d, "dt");
    if (clk && dt) reads.push(`print("encoder${i ? i + 1 : ""}", ${readOf(clk)}, ${readOf(dt)})`);
    const sw = pinOf(d, "sw");
    if (sw) reads.push(`print("encoder${i ? i + 1 : ""} button", Pin(${sw.name}, Pin.IN, Pin.PULL_UP).value())`);
  });
  const gpsPart = wired(board, "gps-neo6m")[0];
  const gpsRx = gpsPart && pinOf(gpsPart, "txd");
  // Pico UART RX pins: UART0 on GP1, 13, 17; UART1 on GP5, 9.
  const gpsUart = gpsRx ? ({ "1": 0, "13": 0, "17": 0, "5": 1, "9": 1 } as Record<string, number>)[gpsRx.number] : undefined;
  if (gpsRx && gpsUart !== undefined) {
    imports.add("gps");
    extra.add("from machine import UART");
    before.push(`gps.use(UART(${gpsUart}, 9600, rx=Pin(${gpsRx.name})))`, "");
    reads.push(`print("gps", gps.position())`);
  }
  if (hasI2c && OLED_TYPES.some((type) => wired(board, type).length)) {
    imports.add("oled_text");
    before.push(`# ${m.oled}`, `oled_text(i2c, "Hello", "from Vizio")`, "");
  }
  if (hasI2c && wired(board, "lcd-1602-i2c").length) {
    imports.add("lcd_text");
    before.push(`# ${m.oled}`, `lcd_text(i2c, "Hello", "from Vizio")`, "");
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
  body.push(...extra);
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
