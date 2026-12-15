// The console's starter program player (src/sim/autoplay.ts, R192): its
// control, and the notes it adds to the log, in both languages. What the
// board prints for each line is the shells' own text (serialMonitor.ts,
// pyRepl.ts). Part names and reasons come in as parameters.

import type { Lang } from "./lang";

export interface AutoplayMessages {
  /** The control while the program is not running. */
  run: string;
  /** The control while it runs. */
  stop: string;
  /** Beside the control while it runs. */
  running: string;
  /** The same, on the real MicroPython, which runs the program whole. */
  runningReal: string;
  /** The first note: every line after it is typed by the player. */
  intro(design: string): string;
  /** The first note on the real MicroPython, which runs the starter program itself. */
  introReal(filename: string): string;
  /** Before the first thing that moves. */
  keepClear(seconds: number): string;
  /** A part the player can't use, with its reason. */
  left(part: string, why: string): string;
  /** Why: the shell has no line that drives or reads it. */
  noCommand: string;
  /** Why: the part needs a train of pulses, which a line at a time can't make on this board. */
  noLoops: string;
  /** After Stop. */
  stopped: string;
  /** After the maker typed a line of their own. */
  tookOver: string;
  /** After the board was built again (an edit, Restart): the player waits to be started. */
  rebuilt: string;
}

const en: AutoplayMessages = {
  run: "Run the starter program",
  stop: "Stop the starter program",
  running: "The starter program is running: each line is typed for you.",
  runningReal: "The starter program is running on the real MicroPython.",
  intro: (design) => `Running the starter program for ${design}: each line below is typed for you, as you could type it yourself. Type anything, or press Stop, to take over.`,
  introReal: (filename) => `Running the starter program (${filename}) on the real MicroPython. Press Stop to take over.`,
  keepClear: (seconds) => `Things will move in ${seconds} seconds: keep clear.`,
  left: (part, why) => `Left out: ${part}: ${why}`,
  noCommand: "this console has no command that drives or reads it",
  noLoops: "it needs a train of pulses, which this console can't make one line at a time on this board",
  stopped: "The starter program stopped. Outputs are back at rest.",
  tookOver: "You took over: the starter program stopped.",
  rebuilt: "The board started over, so the starter program stopped. Press Run the starter program to start it again.",
};

const zh: AutoplayMessages = {
  run: "运行入门程序",
  stop: "停止入门程序",
  running: "入门程序正在运行：每一行都替你输入。",
  runningReal: "入门程序正在真实的 MicroPython 上运行。",
  intro: (design) => `正在为 ${design} 运行入门程序：下面每一行都是替你输入的，你自己也可以这样输入。输入任何内容，或按“停止”，即可接手。`,
  introReal: (filename) => `正在真实 MicroPython 上运行入门程序（${filename}）。按“停止”即可接手。`,
  keepClear: (seconds) => `${seconds} 秒后会有东西动起来：请离远一点。`,
  left: (part, why) => `未包含 ${part}：${why}`,
  noCommand: "这个控制台没有能驱动或读取它的命令",
  noLoops: "它需要一串脉冲，而在这块主板上，这个控制台一次只运行一行，做不到",
  stopped: "入门程序已停止。各输出已回到静止状态。",
  tookOver: "你已接手：入门程序已停止。",
  rebuilt: "主板已重新开始，入门程序因此停止。按“运行入门程序”可再次启动。",
};

export const AUTOPLAY: Record<Lang, AutoplayMessages> = { en, zh };
