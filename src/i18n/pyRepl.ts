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
};

export const PY_REPL: Record<Lang, PyReplMessages> = { en, zh };
