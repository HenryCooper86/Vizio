// The "Open a Wokwi project" dialog's words (src/ui/WokwiDialog.tsx) and its
// report, in both languages (R184). "Wokwi" is another project's name and is
// used only to say what a file is. Part names, Wokwi part ids and types, and
// pin references ("uno:13") are shown as written.

import type { NoteCode, WireLeftOutReason } from "../import/wokwi";
import type { LeftOutReason } from "../import/wokwiMap";
import type { Lang } from "./lang";

export interface WokwiMessages {
  /** The Designs dialog's button, and this dialog's title. */
  title: string;
  close: string;
  intro: string;
  fileButton: string;
  pasteLabel: string;
  open: string;
  /** Nothing chosen or pasted yet. */
  empty: string;
  readFailed: string;
  /** The name of the design an import makes. */
  designName: string;
  openAnyway: string;
  opened(parts: number, wires: number): string;
  broughtIn: string;
  brought(id: string, wokwiType: string, name: string): string;
  folded: string;
  foldedLine(resistor: string, led: string, ohms: string | undefined): string;
  leftOut: string;
  leftOutLine(id: string, wokwiType: string, reason: string): string;
  leftOutReason(reason: LeftOutReason, size: string | undefined): string;
  wires: string;
  wireLine(a: string, b: string, reason: string): string;
  wireReason(reason: WireLeftOutReason, part: string | undefined): string;
  notes: string;
  noteLine(id: string, note: string): string;
  note(code: NoteCode): string;
  /** The one closing line. */
  closing: string;
  done: string;
}

const en: WokwiMessages = {
  title: "Open a Wokwi project",
  close: "Close",
  intro:
    "Pick the diagram.json file of a Wokwi project, or paste its text. Vizio opens it as a new design, so its twelve checks can say whether the wiring would work on a real bench. Wokwi runs the code; Vizio does not. The file is read here in your browser and goes nowhere.",
  fileButton: "Choose diagram.json",
  pasteLabel: "Or paste the diagram.json text",
  open: "Open as a new design",
  empty: "Choose a file or paste some text first.",
  readFailed: "Couldn't read that file.",
  designName: "Wokwi project",
  openAnyway: "Open anyway",
  opened: (parts, wires) => `Opened as a new design: ${parts} ${parts === 1 ? "part" : "parts"} and ${wires} ${wires === 1 ? "wire" : "wires"}.`,
  broughtIn: "Brought in",
  brought: (id, type, name) => `${id} (${type}) is now ${name}`,
  folded: "Resistors folded into LEDs",
  foldedLine: (resistor, led, ohms) =>
    `${resistor}${ohms ? ` (${ohms} Ω)` : ""} is part of ${led} now: Vizio's LED has a 330 Ω resistor built in, so it is not drawn on its own.`,
  leftOut: "Parts left out",
  leftOutLine: (id, type, reason) => `${id} (${type}): ${reason}`,
  leftOutReason: (reason, size) => {
    switch (reason) {
      case "no-counterpart":
        return "Vizio has no part like it.";
      case "breadboard":
        return "Vizio has no breadboard. Everything wired through it is left out; wire the parts to each other directly.";
      case "resistor":
        return "Vizio has no resistor of its own, and joining its two ends would wire one side straight to the other. Only a resistor in series with an LED is folded into it.";
      case "esp32":
        return "Wokwi's documentation gives no pin list for its ESP32 boards, so Vizio can't be sure which pin is which.";
      case "other-pico":
        return "Of Wokwi's Picos, Vizio opens only the Pico 2. This one is either a board Vizio does not have or one Wokwi's documentation gives no pin list for, so its pins are not assumed.";
      case "lcd-parallel":
        return 'This is the 16-pin LCD 1602. Vizio has the one with the I²C backpack; set "pins" to "i2c" in Wokwi to open it.';
      case "stepper-size":
        return `Vizio's stepper is a NEMA 17; this one is size ${size ?? "23"}.`;
      case "matrix-chain":
        return "Vizio's matrix is a single 8x8 unit; this is a chain of several.";
      case "strip-length":
        return "Vizio's strip has 1 to 60 LEDs.";
    }
  },
  wires: "Wires left out",
  wireLine: (a, b, reason) => `${a} to ${b}: ${reason}`,
  wireReason: (reason, part) => {
    switch (reason) {
      case "part-left-out":
        return `${part} was left out.`;
      case "no-such-part":
        return `the project has no part ${part}.`;
      case "no-such-pin":
        return `Vizio's part for ${part} has no such pin.`;
      case "same-pin":
        return "both ends are the same pin.";
      case "unreadable":
        return "it is not written as part:pin.";
    }
  },
  notes: "Good to know",
  noteLine: (id, note) => `${id}: ${note}`,
  note: (code) => {
    switch (code) {
      case "servo-sg90":
        return "Wokwi's servo is a standard micro servo; it is shown as an SG90.";
      case "button-12mm":
        return "Wokwi's button is the 12 mm size; it is shown as Vizio's 6 mm button, which has the same four legs.";
      case "single-pixel":
        return "A single NeoPixel is shown as a WS2812B strip of one LED.";
      case "led-bare":
        return "This LED has no resistor in series. Vizio's LED has one built in, so check yours has one too.";
    }
  },
  closing: "The warnings panel now says what a real bench would.",
  done: "Done",
};

const zh: WokwiMessages = {
  title: "打开 Wokwi 项目",
  close: "关闭",
  intro:
    "选择 Wokwi 项目的 diagram.json 文件，或粘贴它的文本。Vizio 会把它作为新设计打开，让十二项检查告诉你这样接线在真实的工作台上行不行。运行代码的是 Wokwi，不是 Vizio。文件只在你的浏览器里读取，不会发送到任何地方。",
  fileButton: "选择 diagram.json",
  pasteLabel: "或粘贴 diagram.json 的文本",
  open: "作为新设计打开",
  empty: "请先选择文件或粘贴文本。",
  readFailed: "无法读取这个文件。",
  designName: "Wokwi 项目",
  openAnyway: "仍然打开",
  opened: (parts, wires) => `已作为新设计打开：${parts} 个元件和 ${wires} 条导线。`,
  broughtIn: "已带入",
  brought: (id, type, name) => `${id}（${type}）现在是 ${name}`,
  folded: "并入 LED 的电阻",
  foldedLine: (resistor, led, ohms) =>
    `${resistor}${ohms ? `（${ohms} Ω）` : ""}现在是 ${led} 的一部分：Vizio 的 LED 内置 330 Ω 电阻，所以不再单独画出。`,
  leftOut: "未带入的元件",
  leftOutLine: (id, type, reason) => `${id}（${type}）：${reason}`,
  leftOutReason: (reason, size) => {
    switch (reason) {
      case "no-counterpart":
        return "Vizio 没有与它对应的元件。";
      case "breadboard":
        return "Vizio 没有面包板。经过它连接的导线都未带入，请把元件直接相互连接。";
      case "resistor":
        return "Vizio 没有单独的电阻，把它的两端并起来会把一侧直接接到另一侧。只有与 LED 串联的电阻会并入 LED。";
      case "esp32":
        return "Wokwi 的文档没有给出它的 ESP32 主板的引脚列表，所以 Vizio 无法确定每个引脚是哪一个。";
      case "other-pico":
        return "Wokwi 的几种 Pico 里，Vizio 只能打开 Pico 2。这一块要么是 Vizio 没有的主板，要么 Wokwi 的文档没有给出它的引脚列表，所以不假定它的引脚。";
      case "lcd-parallel":
        return "这是 16 针的 LCD 1602。Vizio 只有带 I²C 转接板的那种；在 Wokwi 里把 “pins” 设为 “i2c” 即可打开。";
      case "stepper-size":
        return `Vizio 的步进电机是 NEMA 17，而这个是 ${size ?? "23"} 号。`;
      case "matrix-chain":
        return "Vizio 的点阵是单个 8x8 模块，而这是由多个模块串成的。";
      case "strip-length":
        return "Vizio 的灯带有 1 到 60 颗 LED。";
    }
  },
  wires: "未带入的导线",
  wireLine: (a, b, reason) => `${a} 到 ${b}：${reason}`,
  wireReason: (reason, part) => {
    switch (reason) {
      case "part-left-out":
        return `${part} 未带入。`;
      case "no-such-part":
        return `项目里没有元件 ${part}。`;
      case "no-such-pin":
        return `Vizio 中对应 ${part} 的元件没有这个引脚。`;
      case "same-pin":
        return "两端是同一个引脚。";
      case "unreadable":
        return "写法不是 元件:引脚。";
    }
  },
  notes: "请留意",
  noteLine: (id, note) => `${id}：${note}`,
  note: (code) => {
    switch (code) {
      case "servo-sg90":
        return "Wokwi 的舵机是标准微型舵机，这里按 SG90 显示。";
      case "button-12mm":
        return "Wokwi 的按钮是 12 mm 的，这里按 Vizio 的 6 mm 按钮显示，它们同样有四个引脚。";
      case "single-pixel":
        return "单个 NeoPixel 按只有一颗 LED 的 WS2812B 灯带显示。";
      case "led-bare":
        return "这个 LED 没有串联电阻。Vizio 的 LED 内置了电阻，请确认你的也有。";
    }
  },
  closing: "警告面板现在会告诉你真实工作台上会发生什么。",
  done: "完成",
};

export const WOKWI: Record<Lang, WokwiMessages> = { en, zh };
