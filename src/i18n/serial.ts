// The real board's serial monitor (src/serial/SerialMonitor.tsx), in both
// languages. What the board itself sends is shown as it comes.

import type { Lang } from "./lang";
import type { LineEnding } from "../serial/session";
import type { Stage } from "../serial/rawRepl";

/** Putting the starter program on a Pico (src/serial/rawRepl.ts). Board names, file names and the board's own text are passed in. */
export interface UploadMessages {
  /** The button. */
  put: string;
  /** What the button does, under it. */
  hint: string;
  /** Sends Ctrl-C, which stops a running MicroPython program. */
  stop: string;
  /** The progress line. */
  checking: string;
  writing(percent: number): string;
  saving: string;
  restarting: string;
  /** The program is main.py and has started; `backup` is the name the old main.py was kept as, or null when there was none. */
  done(backup: string | null): string;
  /** The board says it is another board than the design's. `machine` is what the board said, `design` the design's board. */
  otherBoard(machine: string, design: string): string;
  /** In place of `machine` when the board gave no name. */
  noName: string;
  writeAnyway: string;
  cancel: string;
  /** After Cancel. */
  cancelled: string;
  /** No raw REPL prompt came. */
  noAnswer: string;
  /** How to put MicroPython on the board, as steps. */
  install(board: string): string[];
  /** The link to MicroPython's download page. */
  download(board: string): string;
  /** A raw REPL answered, from another Python (`name` is what it called itself). */
  notMicroPython(name: string): string;
  /** Before the board's own traceback. */
  boardError: string;
  /** The connection ended part way. */
  lost: string;
  /** The board stopped answering part way. */
  stuck: string;
  /** After a board error: main.py was not changed. */
  untouched: string;
  /** What state the board is in after the connection ended or the board stopped answering at each stage. */
  state: Record<Exclude<Stage, "restart">, string>;
  /** At the restart, the program is already main.py. */
  saved(backup: string | null): string;
}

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
  upload: UploadMessages;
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
  upload: {
    put: "Put the starter program on the Pico",
    hint: "Writes this design's starter program (the one under Export, Pin setup code) onto the board as main.py and starts it. A main.py already on the board is kept under another name first.",
    stop: "Stop the program (Ctrl-C)",
    checking: "Looking for MicroPython on the board…",
    writing: (percent) => `Writing the program: ${percent}%`,
    saving: "Keeping any old main.py under another name and putting the program in its place…",
    restarting: "Restarting the board so main.py runs…",
    done: (backup) =>
      `The program is on the board as main.py and running: what it prints shows below. It runs each time the board starts. ${backup ? `Your old main.py is kept as ${backup}.` : "There was no main.py on the board before."}`,
    otherBoard: (machine, design) => `The board says it is "${machine}", but this design is for the ${design}. Their pins differ, so the program may drive the wrong ones. Write it anyway?`,
    noName: "a board with no name",
    writeAnyway: "Write it anyway",
    cancel: "Cancel",
    cancelled: "Nothing was written.",
    noAnswer: "No MicroPython answered on this port. The board may run something else, such as an Arduino sketch, or nothing yet. To put MicroPython on it:",
    install: (board) => [
      `Download the .uf2 file for the ${board} from MicroPython's page.`,
      "Unplug the board, hold its BOOTSEL button and plug it back in: it shows up on the computer as a drive.",
      "Drop the .uf2 file onto that drive. The board restarts running MicroPython; then choose it here again.",
    ],
    download: (board) => `MicroPython for the ${board}`,
    notMicroPython: (name) => `The board runs ${name || "another Python"}, not MicroPython, and the starter program is written for MicroPython. Nothing was written. To put MicroPython on it:`,
    boardError: "The board refused, with this error:",
    lost: "The connection ended part way.",
    stuck: "The board stopped answering part way.",
    untouched: "Your main.py is as it was.",
    state: {
      check: "Nothing on the board was changed.",
      write: "Your main.py is as it was. A part-written file, vizio-new-main.py, may be left on the board: it does nothing, and the next try replaces it.",
      swap: "It happened while main.py was being put in place: the board has either your old main.py, or the new program as main.py with the old one kept as main-before-vizio.py (or a numbered name). Look at the board's files before trying again.",
    },
    saved: (backup) => `The program is saved on the board as main.py${backup ? `, with your old one kept as ${backup}` : ""}, and runs the next time the board starts.`,
  },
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
  upload: {
    put: "把入门程序写到 Pico 上",
    hint: "把这个设计的入门程序（导出里“引脚设置代码”中的那个）作为 main.py 写到主板上并运行。主板上已有的 main.py 会先换个名字保留下来。",
    stop: "停止程序（Ctrl-C）",
    checking: "正在主板上查找 MicroPython…",
    writing: (percent) => `正在写入程序：${percent}%`,
    saving: "正在把原有的 main.py 换个名字保留下来，并把程序放到它的位置…",
    restarting: "正在重启主板，让 main.py 运行…",
    done: (backup) =>
      `程序已经作为 main.py 写到主板上并开始运行，它打印的内容显示在下面。主板每次启动都会运行它。${backup ? `你原来的 main.py 保留为 ${backup}。` : "主板上原来没有 main.py。"}`,
    otherBoard: (machine, design) => `主板说它是“${machine}”，但这个设计用的是 ${design}。两者的引脚不同，程序可能会驱动错误的引脚。仍然要写入吗？`,
    noName: "一块没有名字的主板",
    writeAnyway: "仍然写入",
    cancel: "取消",
    cancelled: "什么也没有写入。",
    noAnswer: "这个串口上没有 MicroPython 回应。主板可能在运行别的程序，比如 Arduino 程序，或者还什么都没有。给它装上 MicroPython 的方法：",
    install: (board) => [
      `从 MicroPython 的网页下载 ${board} 的 .uf2 文件。`,
      "拔下主板，按住它的 BOOTSEL 按键再插回去：电脑上会出现一个磁盘。",
      "把 .uf2 文件拖到这个磁盘里。主板会重启并运行 MicroPython，然后在这里再次选择它。",
    ],
    download: (board) => `${board} 的 MicroPython`,
    notMicroPython: (name) => `主板运行的是 ${name || "另一种 Python"}，不是 MicroPython，而入门程序是为 MicroPython 写的。什么也没有写入。给它装上 MicroPython 的方法：`,
    boardError: "主板拒绝了，报错如下：",
    lost: "连接在中途断开了。",
    stuck: "主板在中途停止了回应。",
    untouched: "你的 main.py 保持原样。",
    state: {
      check: "主板上什么也没有改变。",
      write: "你的 main.py 保持原样。主板上可能留下一个写了一半的文件 vizio-new-main.py：它不起任何作用，下次写入时会被替换。",
      swap: "这发生在把 main.py 放到位的时候：主板上要么是你原来的 main.py，要么新程序已是 main.py，原来的保留为 main-before-vizio.py（或带编号的名字）。再试之前请先查看主板上的文件。",
    },
    saved: (backup) => `程序已作为 main.py 保存在主板上${backup ? `，你原来的保留为 ${backup}` : ""}，主板下次启动时会运行它。`,
  },
};

export const SERIAL: Record<Lang, SerialMessages> = { en, zh };
