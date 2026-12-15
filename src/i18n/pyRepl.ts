// The Python consoles' own words (the MicroPython REPL on the Pico 2, the
// gpiozero REPL on the Pi 5). Python's error messages and the API names stay
// English: they are Python's, and code is ASCII in both languages.

import type { Lang } from "./lang";

export interface PyReplMessages {
  /** The line printed for syntax the console doesn't run; `understood` is the API list. */
  refusal(understood: string): string;
  /** `help()`: what the console is, what it understands, and the names the setup code defined. */
  helpIntro: string;
  helpUnderstands(understood: string): string;
  helpNames(names: string[]): string;
  helpNoNames: string;
  helpHelpers(names: string[]): string;
  /** Second banner line. */
  simulated: string;
  /** Third banner line: the setup code ran first. */
  preRan(filename: string): string;
  /** A line of the setup code failed (should not happen). */
  preRanFailed(line: string): string;
  /** `help()`: the `vizio.*` shortcuts (names like "vizio.battery()"). */
  helpVizio(names: string[]): string;
  // The `vizio.*` shortcuts and the serial ports. Error texts follow Python's `Type: message` shape.
  /** No bus servo adapter / HC-05 is wired to the board. */
  noAdapter: string;
  noBluetooth: string;
  /** No NEO-6M GPS module is wired to the board / it sent nothing within the wait. */
  noGps: string;
  gpsSilent: string;
  /** A wired part the console isn't simulating right now; `name` is the part's name. */
  notLive(name: string): string;
  /** The adapter's jumper is on B. */
  busUsbOnly: string;
  /** The part's serial pins aren't both wired to the board. */
  serialNotWired(name: string): string;
  busNoAnswer(id: string): string;
  busBadPosition: string;
  busBadSpeed: string;
  /** A bluetooth AT command that got no reply. */
  btNoAt: string;
  cameraNone: string;
  /** The `vizio.camera.capture()` line; `objectPx` is the object's width in pixels, `cm` its distance or null. */
  cameraFrame(width: string, height: string, counter: string, objectPx: string, cm: string | null, light: string): string;
  batteryNone: string;
  railNone(name: string): string;
  /** No HDMI display on a cable from this board's HDMI port (R201). */
  hdmiNone: string;
  /** `vizio.hdmi.show()`: the picture's size and how many lines it shows now. */
  hdmiShown(width: string, height: string, lines: number): string;
}

const en: PyReplMessages = {
  refusal: (u) => `Vizio's console doesn't run this line. It understands: ${u}`,
  helpIntro:
    "Vizio's console runs a small part of Python: assignments, calls, print, numbers, text, True, False, None and lists. It has no def, if, for or while.",
  helpUnderstands: (u) => `It understands: ${u}`,
  helpNames: (names) => `Names from the setup code: ${names.join(", ")}`,
  helpNoNames: "The setup code defined no names.",
  helpHelpers: (names) => `Vizio helper functions: ${names.join(", ")}`,
  simulated: "Simulated by Vizio: readings are made up to show what the code does; they are not measurements.",
  preRan: (f) => `ran ${f}`,
  preRanFailed: (line) => `The setup code stopped at: ${line}`,
  helpVizio: (names) => `Vizio shortcuts (simulated; real code talks to the part's UART): ${names.join(", ")}`,
  noAdapter: "No Bus Servo Adapter is wired to this board.",
  noBluetooth: "No HC-05 Bluetooth module is wired to this board.",
  noGps: "No NEO-6M GPS module is wired to this board.",
  gpsSilent: "The GPS sent nothing. Check its TxD wire.",
  notLive: (name) => `${name} is not live in the simulation (an unfinished warning or no power).`,
  busUsbOnly: "The Bus Servo Adapter's jumper is on B: only a computer's USB reaches the bus, not this board's pins.",
  serialNotWired: (name) => `${name}'s TX and RX are not both wired to the board.`,
  busNoAnswer: (id) => `No servo answered at ID ${id}.`,
  busBadPosition: "A servo position is 0 to 4095.",
  busBadSpeed: "A servo speed is 0 to 3400 steps per second (0 is full speed).",
  btNoAt: "The HC-05 did not answer. Raise its EN pin to enter AT mode.",
  cameraNone: "No camera is wired to this board.",
  cameraFrame: (w, h, n, px, cm, light) =>
    `${w}\u00d7${h} frame ${n}: object ${px} px wide${cm === null ? "" : ` at ${cm} cm`}, light ${light} %`,
  batteryNone: "No battery is listed for this board.",
  railNone: (name) => (name ? `No power part named "${name}" is listed for this board.` : "No power part is listed for this board."),
  hdmiNone: "No HDMI display is cabled to this board's HDMI port.",
  hdmiShown: (w, h, n) =>
    `HDMI display ${w}\u00d7${h}: ${n === 1 ? "1 line" : `${n} lines`} over a test picture. Simulated: a real one shows what the board draws, its desktop or console.`,
};

const zh: PyReplMessages = {
  refusal: (u) => `Vizio 的控制台不运行这一行。它能理解：${u}`,
  helpIntro: "Vizio 的控制台只运行一小部分 Python：赋值、调用、print、数字、文本、True、False、None 和列表。不支持 def、if、for 和 while。",
  helpUnderstands: (u) => `它能理解：${u}`,
  helpNames: (names) => `设置代码里的名称：${names.join("、")}`,
  helpNoNames: "设置代码没有定义任何名称。",
  helpHelpers: (names) => `Vizio 辅助函数：${names.join("、")}`,
  simulated: "由 Vizio 模拟：读数是编造的，只用来演示代码的效果，并非实测。",
  preRan: (f) => `已运行 ${f}`,
  preRanFailed: (line) => `设置代码在这一行停止：${line}`,
  helpVizio: (names) => `Vizio 快捷函数（模拟；真实代码要通过部件的 UART 通信）：${names.join("、")}`,
  noAdapter: "没有总线舵机转接板接到这块板子。",
  noBluetooth: "没有 HC-05 蓝牙模块接到这块板子。",
  noGps: "没有 NEO-6M GPS 模块接到这块板子。",
  gpsSilent: "GPS 没有发出任何数据。请检查它的 TxD 导线。",
  notLive: (name) => `${name}在模拟中没有运行（有未处理的警告，或没有供电）。`,
  busUsbOnly: "总线舵机转接板的跳线帽在 B 档：只有电脑的 USB 能连到总线，板子的引脚连不到。",
  serialNotWired: (name) => `${name}的 TX 和 RX 没有都接到板子上。`,
  busNoAnswer: (id) => `ID ${id} 没有舵机应答。`,
  busBadPosition: "舵机位置的范围是 0 到 4095。",
  busBadSpeed: "舵机速度的范围是每秒 0 到 3400 步（0 表示全速）。",
  btNoAt: "HC-05 没有应答。把它的 EN 引脚拉高以进入 AT 模式。",
  cameraNone: "没有摄像头接到这块板子。",
  cameraFrame: (w, h, n, px, cm, light) =>
    `${w}\u00d7${h} 第 ${n} 帧：物体宽 ${px} 像素${cm === null ? "" : `，距离 ${cm} 厘米`}，光照 ${light} %`,
  batteryNone: "这块板子没有列出电池。",
  railNone: (name) => (name ? `这块板子没有列出名为“${name}”的供电部件。` : "这块板子没有列出供电部件。"),
  hdmiNone: "这块板子的 HDMI 接口上没有用线缆接 HDMI 显示屏。",
  hdmiShown: (w, h, n) => `HDMI 显示屏 ${w}\u00d7${h}：在测试画面上显示 ${n} 行文字。这是模拟：真实的显示屏显示主板画出的内容，即它的桌面或控制台。`,
};

export const PY_REPL: Record<Lang, PyReplMessages> = { en, zh };
