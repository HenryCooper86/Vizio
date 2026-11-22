// The real board's serial monitor (src/serial/SerialMonitor.tsx), in both
// languages. What the board itself sends is shown as it comes.

import type { Lang } from "./lang";
import type { LineEnding } from "../serial/session";

export interface SerialMessages {
  /** The Console tab's button that opens the monitor, and the monitor's name. */
  open: string;
  /** The button that goes back to the simulated console. */
  back: string;
  title: string;
  /** What this is, and that the diagram still shows the simulation. */
  intro: string;
  /** In a browser without Web Serial. */
  unsupported: string;
  baud: string;
  connect: string;
  disconnect: string;
  connecting: string;
  connected(baud: number): string;
  /** The maker closed the browser's port list without choosing. */
  cancelled: string;
  /** The port could not be opened. */
  failed: string;
  /** The board went away while connected. */
  lost: string;
  output: string;
  /** Before anything has arrived. */
  waiting: string;
  dropped(lines: number): string;
  input: string;
  send: string;
  clear: string;
  ending: string;
  endings: Record<LineEnding, string>;
}

const en: SerialMessages = {
  open: "Real board",
  back: "Back to the simulator",
  title: "Real board over USB",
  intro:
    "Read what your own board prints and send it lines, over its USB cable. The diagram and the list beside this still show the simulation: nothing here changes them, and nothing the board says leaves this browser.",
  unsupported: "This browser can't reach a USB serial port. Chrome or Edge on a computer can.",
  baud: "Speed (baud)",
  connect: "Choose a board…",
  disconnect: "Disconnect",
  connecting: "Opening the port…",
  connected: (baud) => `Connected at ${baud} baud.`,
  cancelled: "No board was chosen.",
  failed: "The port couldn't be opened. If another program has it, such as the Arduino IDE's Serial Monitor, close that and try again.",
  lost: "The board went away. Plug it in and choose it again.",
  output: "What the board says",
  waiting: "Nothing from the board yet. If the sketch prints, check that the speed here matches its Serial.begin.",
  dropped: (lines) => `${lines} earlier lines have scrolled away.`,
  input: "A line to send to the board",
  send: "Send",
  clear: "Clear",
  ending: "Line ending",
  endings: { lf: "Newline", crlf: "Both NL and CR", cr: "Carriage return", none: "No line ending" },
};

const zh: SerialMessages = {
  open: "真实主板",
  back: "回到模拟器",
  title: "通过 USB 连接真实主板",
  intro: "通过 USB 线读取你自己的主板打印的内容，并向它发送文本行。接线图和旁边的列表仍然显示模拟结果：这里不会改变它们，主板发来的内容也不会离开这个浏览器。",
  unsupported: "这个浏览器无法访问 USB 串口。电脑上的 Chrome 或 Edge 可以。",
  baud: "速率（波特率）",
  connect: "选择主板…",
  disconnect: "断开",
  connecting: "正在打开串口…",
  connected: (baud) => `已连接，波特率 ${baud}。`,
  cancelled: "没有选择主板。",
  failed: "无法打开串口。如果有其他程序占用它，比如 Arduino IDE 的串口监视器，请先关闭再试。",
  lost: "主板断开了。请重新插上并再次选择。",
  output: "主板发来的内容",
  waiting: "主板还没有发来内容。如果程序有打印，请检查这里的速率是否和程序里 Serial.begin 的一致。",
  dropped: (lines) => `更早的 ${lines} 行已经滚动消失。`,
  input: "发送给主板的一行文本",
  send: "发送",
  clear: "清空",
  ending: "行结束符",
  endings: { lf: "换行", crlf: "回车加换行", cr: "回车", none: "无结束符" },
};

export const SERIAL: Record<Lang, SerialMessages> = { en, zh };
