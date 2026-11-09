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
  },
  knob: { distance: "距离", pressed: "按住", dark: "深色表面", pitch: "俯仰", roll: "横滚" },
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
};

export const CONSOLE: Record<Lang, ConsoleMessages> = { en, zh };
