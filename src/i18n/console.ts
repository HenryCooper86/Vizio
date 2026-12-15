// The console panel's own words: its chrome (title, board select, device
// strip, scene knobs, code view, input) in both languages. What the
// simulated board prints is worded by the shells' modules
// (serialMonitor.ts, pyRepl.ts). Part names come in as parameters.

import type { LabErrorCode, LabFamily } from "../sim/lab/protocol";
import type { Lang } from "./lang";
import { zhGap } from "./lang";

export interface ConsoleMessages {
  title: string;
  close: string;
  /** The summary of the board and parts column on a narrow screen. */
  sideSummary: string;
  board: string;
  noBoard: string;
  /** The honesty line under the title. */
  simulated: string;
  /** A board the console has no shell for (the RDK boards). */
  notYet(board: string): string;
  devices: string;
  noDevices: string;
  /** The live pin readout (R165): its heading, and each pin's state. */
  pins: {
    title: string;
    high: string;
    low: string;
    pwm(percent: string, hz: string): string;
    input(level: "high" | "low" | null): string;
    analog(volts: string): string;
    bus: Record<"i2c-sda" | "i2c-scl" | "uart" | "spi", string>;
  };
  status: {
    simulated: string;
    notReady(what: string): string;
    noModel: string;
    /** The bus servo adapter with its jumper on B: only a computer's USB reaches the bus. */
    usbOnly: string;
    unpowered: string;
    /** A simulated part whose signal crosses a level shifter, or comes from a PWM driver's output (a PCA9685's). */
    through(shifter: string): string;
    /** A part behind a shifter (or a PWM driver) that isn't ready: its warning, or that it has no power. */
    viaShifter(shifter: string, what: string | null): string;
    /** An HDMI display (R201): simulated, but its picture stands in for the board's own. */
    picture: string;
  };
  knob: {
    distance: string;
    pressed: string;
    dark: string;
    pitch: string;
    yaw: string;
    roll: string;
    temperature: string;
    humidity: string;
    pressure: string;
    illuminance: string;
    charge: string;
    light: string;
    load: string;
    paired: string;
    message: string;
    motion: string;
    fix: string;
    latitude: string;
    longitude: string;
    stickX: string;
    stickY: string;
    turn: string;
    moisture: string;
    obstacle: string;
    position: string;
  };
  unit: { cm: string; mm: string; deg: string; degC: string; hPa: string; lx: string; detents: string; "%": string };
  showCode: string;
  hideCode: string;
  copyCode: string;
  copied: string;
  code(filename: string): string;
  output: string;
  input: string;
  send: string;
  clear: string;
  restart: string;
  /** The hint under the input: history keys. */
  inputHint: string;

  // ---- Real MicroPython (the Pico 2)
  /** The switch between the real MicroPython and the scripted REPL. */
  modeLabel: string;
  real: string;
  scripted: string;
  /** The log's line while the real MicroPython loads. */
  loading: string;
  /** The real MicroPython couldn't start: the scripted REPL runs instead. */
  realFailed: string;
  /** Under the port's own banner. */
  realNote: string;
  realPreRan(filename: string): string;
  realPreRunFailed(filename: string, error: string): string;
  /** The hint under the input in the real REPL. */
  realHint: string;
  /** The hint under the input while a program or a line runs. */
  running: string;
  /** Under the device list while something runs: the knobs wait. */
  knobsWait: string;
  program: string;
  run: string;
  stop: string;
  stopped: string;
  /** Comments of the example program in the editor. */
  example: { loop: string; count: string; oled: string; servoDriver: string };
  /** Vizio Lab: the companion container that gives a Linux board a real shell. */
  lab: {
    modeLabel: string;
    lab: string;
    scripted: string;
    looking: string;
    /** The design has a part the maker made: the Lab is never sent it (rulings R151). */
    ownParts: string;
    /** The family's human name (see `families`) in "Vizio Lab for X isn't running on this computer." */
    notRunning(family: string): string;
    /** The human name of each lab family. */
    families: Record<LabFamily, string>;
    command: string;
    copy: string;
    copied: string;
    hint: string;
    connected(version: string): string;
    connectedAs(version: string, user: string, host: string): string;
    /** The running companion is an older image than this site's: `running` and `current` are versions. */
    outdated(running: string, current: string): string;
    updated: string;
    exited: string;
    terminal: string;
    refused: string;
    /** One sentence per error code the companion can answer with; its own message is only detail. */
    errors: Record<LabErrorCode, string>;
  };
}

const en: ConsoleMessages = {
  title: "Console",
  close: "Close",
  sideSummary: "Board and parts",
  board: "Board",
  noBoard: "Add a board to open a console.",
  simulated: "Simulated. Readings are made up to show what the code does; they are not measurements.",
  notYet: (board) => `The console doesn't simulate ${board} yet.`,
  devices: "Devices",
  noDevices: "Nothing is wired to this board's pins yet.",
  pins: {
    title: "Pins",
    high: "high",
    low: "low",
    pwm: (percent, hz) => `PWM ${percent} %, ${hz} Hz`,
    input: (level) => (level === null ? "input, nothing holds it" : `input, reads ${level}`),
    analog: (volts) => `analog input, ${volts} V`,
    bus: { "i2c-sda": "I²C SDA", "i2c-scl": "I²C SCL", uart: "serial", spi: "SPI" },
  },
  status: {
    simulated: "Simulated",
    notReady: (what) => `Not simulated: ${what}`,
    noModel: "No simulation for this part yet.",
    usbOnly: "Not simulated: with the jumper on B only a computer's USB reaches the servos, not this board.",
    unpowered: "Not simulated: it has no power.",
    through: (shifter) => `Simulated, through ${shifter}`,
    viaShifter: (shifter, what) => `Not simulated: reached through ${shifter}, ${what ? `and ${what.replace(/\.$/, "")}` : "which has no power"}.`,
    picture: "Simulated: a test picture with the text vizio.hdmi.show() sends, not the board's desktop",
  },
  knob: {
    distance: "Distance",
    pressed: "Pressed",
    dark: "Dark surface",
    pitch: "Pitch",
    yaw: "Yaw",
    roll: "Roll",
    temperature: "Temperature",
    humidity: "Humidity",
    pressure: "Pressure",
    illuminance: "Light level",
    charge: "Charge",
    light: "Light",
    load: "Load on the horn",
    paired: "Phone paired",
    message: "Message from the phone",
    motion: "Motion",
    fix: "Satellite fix",
    latitude: "Latitude",
    longitude: "Longitude",
    stickX: "Stick left-right",
    stickY: "Stick up-down",
    turn: "Knob turned",
    moisture: "Soil moisture",
    obstacle: "Obstacle in range",
    position: "Knob position",
  },
  unit: { cm: "cm", mm: "mm", deg: "°", degC: "°C", hPa: "hPa", lx: "lx", detents: "clicks", "%": "%" },
  showCode: "Show code",
  hideCode: "Hide code",
  copyCode: "Copy",
  copied: "Copied",
  code: (filename) => `The program the simulated board runs: ${filename}`,
  output: "Console output",
  input: "Console input",
  send: "Send",
  clear: "Clear",
  restart: "Restart",
  inputHint: "Enter runs a line. ↑ and ↓ recall earlier lines.",
  modeLabel: "Python",
  real: "Real MicroPython",
  scripted: "Scripted",
  loading: "Loading MicroPython (about 0.8 MB)…",
  realFailed: "Real MicroPython couldn't start in this browser, so the scripted console runs instead.",
  realNote: "Real MicroPython, running in your browser. The board's pins and the parts wired to them are simulated by Vizio.",
  realPreRan: (filename) => `Ran ${filename} first, so its names are ready.`,
  realPreRunFailed: (filename, error) => `${filename} stopped with an error before its names were ready: ${error}`,
  realHint: "Enter runs a line. A line ending in : starts a block; an empty line ends it. ↑ and ↓ recall earlier lines.",
  running: "Running. Stop ends it.",
  knobsWait: "While something runs, changes here reach the board when it ends.",
  program: "Program",
  run: "Run",
  stop: "Stop",
  stopped: "Stopped. The board restarted.",
  example: {
    loop: "Example: print what the wired parts read, every 0.5 s. Stop ends it.",
    count: "Example: count to 3, half a second apart.",
    oled: "Show two lines on the display",
    servoDriver: "Centre the servos on the servo driver's outputs (channel, angle)",
  },
  lab: {
    modeLabel: "Shell",
    lab: "Lab",
    scripted: "Scripted",
    looking: "Looking for Vizio Lab…",
    ownParts: "Vizio Lab can't run a design with your own parts yet. The scripted console below still works.",
    notRunning: (family) => `Vizio Lab for ${family} isn't running on this computer.`,
    families: { linux: "the Linux boards", avr: "the Arduino Uno, Nano and Mega", esp32: "the ESP32 boards", pico: "the Pico boards" },
    command: "Command to start Vizio Lab",
    copy: "Copy",
    copied: "Copied",
    hint: "Needs Docker Desktop or OrbStack. Chrome may ask to allow access to the local network: allow it. Safari may not allow the connection from this site; npm run dev works there. The scripted console runs meanwhile.",
    connected: (version) => `Connected to Vizio Lab ${version}`,
    connectedAs: (version, user, host) => `Connected to Vizio Lab ${version} · ${user}@${host}`,
    outdated: (running, current) => `This Vizio Lab is version ${running}. Version ${current} is out, with fixes. Stop this one, then start the new one with the command below.`,
    updated: "Board updated from the design",
    exited: "The shell ended.",
    terminal: "Vizio Lab terminal",
    refused: "Vizio Lab refused the connection.",
    errors: {
      protocol: "This page and Vizio Lab speak different versions. Update the Vizio Lab image, or reload this page.",
      "too-large": "The design is too large for Vizio Lab.",
      "bad-design": "Vizio Lab couldn't read this design.",
      "not-a-board": "Vizio Lab didn't find that board in the design.",
      "unsupported-board": "Vizio Lab doesn't run this board yet.",
      busy: "Vizio Lab is busy with other tabs. This page tries again every few seconds.",
      "wrong-family": "The Vizio Lab running on this port is for other boards. Start the one for this board with the command below.",
      internal: "Vizio Lab hit an internal error.",
    },
  },
};

const zh: ConsoleMessages = {
  title: "控制台",
  close: "关闭",
  sideSummary: "主板和元件",
  board: "主板",
  noBoard: "添加一块主板后即可打开控制台。",
  simulated: "这是模拟。读数是为了展示代码的行为而生成的，不是真实测量值。",
  notYet: (board) => `控制台暂时不能模拟${zhGap("拟", board[0] ?? "")}${board}。`,
  devices: "设备",
  noDevices: "这块主板的引脚上还没有接任何元件。",
  pins: {
    title: "引脚",
    high: "高电平",
    low: "低电平",
    pwm: (percent, hz) => `PWM ${percent}%，${hz} Hz`,
    input: (level) => (level === null ? "输入，没有接到固定电平" : `输入，读到${level === "high" ? "高电平" : "低电平"}`),
    analog: (volts) => `模拟输入，${volts} V`,
    bus: { "i2c-sda": "I²C SDA", "i2c-scl": "I²C SCL", uart: "串口", spi: "SPI" },
  },
  status: {
    simulated: "模拟中",
    notReady: (what) => `未模拟：${what}`,
    noModel: "这个元件暂时没有模拟。",
    usbOnly: "未模拟：跳线帽在 B 时只有电脑的 USB 能控制舵机，这块主板不行。",
    unpowered: "未模拟：没有供电。",
    through: (shifter) => `模拟中，经过${zhGap("过", shifter[0] ?? "")}${shifter}`,
    viaShifter: (shifter, what) => `未模拟：经过${zhGap("过", shifter[0] ?? "")}${shifter}${zhGap(shifter.slice(-1), "连")}连接，${what ? what.replace(/。$/, "") : "它没有供电"}。`,
    picture: "模拟中：显示测试画面和 vizio.hdmi.show() 发送的文字，不是主板的桌面",
  },
  knob: {
    distance: "距离",
    pressed: "按下",
    dark: "深色表面",
    pitch: "俯仰",
    yaw: "偏航",
    roll: "横滚",
    temperature: "温度",
    humidity: "湿度",
    pressure: "气压",
    illuminance: "光照度",
    charge: "电量",
    light: "光照",
    load: "舵机负载",
    paired: "手机已配对",
    message: "手机发来的消息",
    motion: "有人活动",
    fix: "卫星定位",
    latitude: "纬度",
    longitude: "经度",
    stickX: "摇杆左右",
    stickY: "摇杆上下",
    turn: "旋钮转过的角度",
    moisture: "土壤湿度",
    obstacle: "范围内有障碍物",
    position: "旋钮位置",
  },
  unit: { cm: "cm", mm: "mm", deg: "°", degC: "°C", hPa: "hPa", lx: "lx", detents: "格", "%": "%" },
  showCode: "显示代码",
  hideCode: "隐藏代码",
  copyCode: "复制",
  copied: "已复制",
  code: (filename) => `模拟主板运行的程序：${filename}`,
  output: "控制台输出",
  input: "控制台输入",
  send: "发送",
  clear: "清空",
  restart: "重新开始",
  inputHint: "按 Enter 运行一行。↑ 和 ↓ 调出之前输入的行。",
  modeLabel: "Python",
  real: "真实 MicroPython",
  scripted: "脚本模拟",
  loading: "正在加载 MicroPython（约 0.8 MB）…",
  realFailed: "真实 MicroPython 无法在这个浏览器中启动，已改用脚本模拟控制台。",
  realNote: "这是真实的 MicroPython，在你的浏览器中运行。主板的引脚和连接在上面的元件由 Vizio 模拟。",
  realPreRan: (filename) => `已先运行 ${filename}，其中的名称可以直接使用。`,
  realPreRunFailed: (filename, error) => `${filename} 运行出错，其中的名称未能全部定义：${error}`,
  realHint: "按 Enter 运行一行。以 : 结尾的行开始一个代码块，空行结束它。↑ 和 ↓ 调出之前输入的行。",
  running: "正在运行。按“停止”结束。",
  knobsWait: "运行期间，这里的改动要等运行结束后才传到主板。",
  program: "程序",
  run: "运行",
  stop: "停止",
  stopped: "已停止。主板已复位。",
  example: {
    loop: "示例：每 0.5 秒打印一次已连接元件的读数。按“停止”结束。",
    count: "示例：数到 3，每次间隔半秒。",
    oled: "在显示屏上显示两行文字",
    servoDriver: "把舵机驱动板输出上的舵机转到中间（通道，角度）",
  },
  lab: {
    modeLabel: "终端",
    lab: "Lab",
    scripted: "脚本模拟",
    looking: "正在寻找 Vizio Lab…",
    ownParts: "Vizio Lab 还不能运行含有自制元件的设计。下面的脚本控制台仍可使用。",
    notRunning: (family) => `这台电脑上没有运行适用于${family}的 Vizio Lab。`,
    families: { linux: "Linux 主板", avr: "Arduino Uno、Nano 和 Mega", esp32: "ESP32 主板", pico: "Pico 主板" },
    command: "启动 Vizio Lab 的命令",
    copy: "复制",
    copied: "已复制",
    hint: "需要 Docker Desktop 或 OrbStack。Chrome 可能会询问是否允许访问本地网络，请选择允许。Safari 可能不允许从本站连接，可改用 npm run dev。在此期间脚本模拟控制台照常运行。",
    connected: (version) => `已连接到 Vizio Lab ${version}`,
    connectedAs: (version, user, host) => `已连接到 Vizio Lab ${version} · ${user}@${host}`,
    outdated: (running, current) => `正在运行的 Vizio Lab 是 ${running} 版，带有修复的 ${current} 版已经发布。请先停止它，再用下面的命令启动新版。`,
    updated: "已按设计更新主板",
    exited: "终端已结束。",
    terminal: "Vizio Lab 终端",
    refused: "Vizio Lab 拒绝了连接。",
    errors: {
      protocol: "本页面与 Vizio Lab 的版本不一致。请更新 Vizio Lab 镜像，或重新加载本页面。",
      "too-large": "这个设计太大，Vizio Lab 无法处理。",
      "bad-design": "Vizio Lab 无法读取这个设计。",
      "not-a-board": "Vizio Lab 在设计中找不到这块主板。",
      "unsupported-board": "Vizio Lab 暂时不支持这块主板。",
      busy: "Vizio Lab 正在被其他标签页占用。本页面每隔几秒会重试。",
      "wrong-family": "这个端口上运行的 Vizio Lab 适用于其他主板。请用下面的命令启动适合这块主板的那个。",
      internal: "Vizio Lab 内部出错。",
    },
  },
};

export const CONSOLE: Record<Lang, ConsoleMessages> = { en, zh };
