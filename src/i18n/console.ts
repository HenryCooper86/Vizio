// The console panel's own words: its chrome (title, board select, device
// strip, scene knobs, code view, input) in both languages. What the
// simulated board prints is worded by the shells' modules
// (serialMonitor.ts, pyRepl.ts). Part names come in as parameters.

import type { Lang } from "./lang";
import { zhGap } from "./lang";

export interface ConsoleMessages {
  title: string;
  close: string;
  board: string;
  noBoard: string;
  /** The honesty line under the title. */
  simulated: string;
  /** A board the console has no shell for (the RDK boards). */
  notYet(board: string): string;
  devices: string;
  noDevices: string;
  status: {
    simulated: string;
    notReady(what: string): string;
    noModel: string;
    viaCable: string;
    unpowered: string;
    /** A simulated part whose signal crosses a level shifter. */
    through(shifter: string): string;
    /** A part behind a shifter that isn't ready: the shifter's warning, or that it has no power. */
    viaShifter(shifter: string, what: string | null): string;
  };
  knob: {
    distance: string;
    pressed: string;
    dark: string;
    pitch: string;
    roll: string;
  };
  unit: { cm: string; deg: string };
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
  example: { loop: string; count: string; oled: string };
}

const en: ConsoleMessages = {
  title: "Console",
  close: "Close",
  board: "Board",
  noBoard: "Add a board to open a console.",
  simulated: "Simulated. Readings are made up to show what the code does; they are not measurements.",
  notYet: (board) => `The console doesn't simulate ${board} yet.`,
  devices: "Devices",
  noDevices: "Nothing is wired to this board's pins yet.",
  status: {
    simulated: "Simulated",
    notReady: (what) => `Not simulated: ${what}`,
    noModel: "No simulation for this part yet.",
    viaCable: "Reached through a cable: not simulated.",
    unpowered: "Not simulated: it has no power.",
    through: (shifter) => `Simulated, through ${shifter}`,
    viaShifter: (shifter, what) => `Not simulated: reached through ${shifter}, ${what ? `and ${what.replace(/\.$/, "")}` : "which has no power"}.`,
  },
  knob: { distance: "Distance", pressed: "Pressed", dark: "Dark surface", pitch: "Pitch", roll: "Roll" },
  unit: { cm: "cm", deg: "°" },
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
  },
};

const zh: ConsoleMessages = {
  title: "控制台",
  close: "关闭",
  board: "主板",
  noBoard: "添加一块主板后即可打开控制台。",
  simulated: "这是模拟。读数是为了展示代码的行为而生成的，不是真实测量值。",
  notYet: (board) => `控制台暂时不能模拟${zhGap("拟", board[0] ?? "")}${board}。`,
  devices: "设备",
  noDevices: "这块主板的引脚上还没有接任何元件。",
  status: {
    simulated: "模拟中",
    notReady: (what) => `未模拟：${what}`,
    noModel: "这个元件暂时没有模拟。",
    viaCable: "通过线缆连接：未模拟。",
    unpowered: "未模拟：没有供电。",
    through: (shifter) => `模拟中，经过${zhGap("过", shifter[0] ?? "")}${shifter}`,
    viaShifter: (shifter, what) => `未模拟：经过${zhGap("过", shifter[0] ?? "")}${shifter}${zhGap(shifter.slice(-1), "连")}连接，${what ? what.replace(/。$/, "") : "它没有供电"}。`,
  },
  knob: { distance: "距离", pressed: "按下", dark: "深色表面", pitch: "俯仰", roll: "横滚" },
  unit: { cm: "cm", deg: "°" },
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
  },
};

export const CONSOLE: Record<Lang, ConsoleMessages> = { en, zh };
