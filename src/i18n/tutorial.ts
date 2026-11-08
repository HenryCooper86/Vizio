// The tutorial's step copy, per language. English is moved verbatim from
// src/tutorial/steps.ts. Part names and pin labels come in as parameters,
// never retyped; the buttons the Chinese copy names are read from the Chinese
// interface's own labels, so the two can't drift apart.

import { cn } from "./checks/shared";
import type { TutorialId } from "../tutorial/defs";
import type { Lang } from "./lang";
import { UI } from "./ui";

export interface TutorialMessages {
  /** A wire that went to the wrong pin; `from` and `to` are pin labels. */
  wrongWire(from: string, to: string): string;
  boardTitle: string;
  /** The parts drawer is closed: open Parts first. */
  boardBody(board: string): string;
  /** The parts library is on screen. */
  boardBodyLibrary(board: string): string;
  sensorTitle: string;
  sensorBody(sensor: string): string;
  sensorBodyLibrary(sensor: string): string;
  powerTitle: string;
  powerBody(sensor: string, vcc: string, board: string, v5: string): string;
  powerBodyTouch(sensor: string, vcc: string, board: string, v5: string): string;
  signalsTitle: string;
  signalsBody(trig: string, d9: string, echo: string, d10: string): string;
  signalsBodyTouch(trig: string, d9: string, echo: string, d10: string): string;
  groundTitle: string;
  /** A warning quoted in a step: its what, then its fix. */
  quote(what: string, fix: string): string;
  /** The sensor's GND is open but no warning says so yet. */
  gndMissing(sensor: string, gnd: string): string;
  /** `found`: a quoted warning, or gndMissing. */
  noticed(found: string): string;
  /** GND is wired but another warning is left; `found` is it, quoted. */
  oneMore(found: string): string;
  /** Another warning is left but none is given. */
  noticedPlain: string;
  pinsTitle: string;
  pinsBody: string;
  doneTitle: string;
  doneBody: string;
  /** The docked card on a short phone: the button that opens and closes the step's text. */
  showStep: string;
  hideStep: string;
}

const EVERY_WARNING = "Every warning says what's wrong, why, and how to fix it. Do the fix.";

const en: TutorialMessages = {
  wrongWire: (from, to) =>
    `That wire went from ${from} to ${to}, which is not the pin this step needs. Select it and press Delete, or use Undo.`,
  boardTitle: "Add the board",
  boardBody: (board) => `Open Parts and add an ${board}.`,
  boardBodyLibrary: (board) => `Add an ${board} from the parts library.`,
  sensorTitle: "Add the sensor",
  sensorBody: (sensor) => `Open Parts again and add the ${sensor}. It measures distance with sound.`,
  sensorBodyLibrary: (sensor) => `Add the ${sensor} from the parts library. It measures distance with sound.`,
  powerTitle: "First wire",
  powerBody: (sensor, vcc, board, v5) =>
    `Wire the ${sensor}'s ${vcc} to the ${board}'s ${v5}: drag from one pin to the other. (Keyboard: focus a pin, press Enter, then the other pin.)`,
  powerBodyTouch: (sensor, vcc, board, v5) => `Tap the ${sensor}'s ${vcc}, then the ${board}'s ${v5}.`,
  signalsTitle: "Signal wires",
  signalsBody: (trig, d9, echo, d10) => `Wire ${trig} to ${d9} and ${echo} to ${d10}.`,
  signalsBodyTouch: (trig, d9, echo, d10) => `Tap ${trig}, then ${d9}. Then tap ${echo}, then ${d10}.`,
  groundTitle: "Read the warning",
  quote: (what, fix) => `${what} ${fix}`,
  gndMissing: (sensor, gnd) => `The ${sensor}'s ${gnd} isn't wired to a ground pin.`,
  noticed: (found) => `Vizio noticed something: ${found} ${EVERY_WARNING}`,
  oneMore: (found) => `One more thing to sort out: ${found} ${EVERY_WARNING}`,
  noticedPlain: `Vizio noticed something. ${EVERY_WARNING}`,
  pinsTitle: "The pin table",
  pinsBody: "No warnings. The Pin table is your wiring as a list to follow at the bench.",
  doneTitle: "That's it",
  doneBody: "Next: Export a parts list, Share a read-only link, or open the example car from Designs.",
  showStep: "Show step",
  hideStep: "Hide step",
};

// Button names as the Chinese interface shows them, in quotes.
const q = (label: string) => `“${label}”`;
const BTN = {
  parts: q(UI.zh.topBar.parts),
  undo: q(UI.zh.topBar.undo),
  export: q(UI.zh.exportMenu.export),
  share: q(UI.zh.topBar.share),
  designs: q(UI.zh.topBar.designs),
  pinTable: UI.zh.panel.pinTable,
};
const EVERY_WARNING_ZH = "每条警告都会说明哪里不对、为什么，以及怎么解决。照着解决方法做吧。";

const zh: TutorialMessages = {
  wrongWire: (from, to) =>
    cn`这条导线从${from}连到了${to}，不是这一步需要的引脚。选中它后按删除键，或使用${BTN.undo}。`,
  boardTitle: "添加主板",
  boardBody: (board) => cn`打开${BTN.parts}，添加一块${board}。`,
  boardBodyLibrary: (board) => cn`从元件库添加一块${board}。`,
  sensorTitle: "添加传感器",
  sensorBody: (sensor) => cn`再次打开${BTN.parts}，添加${sensor}。它用声波测量距离。`,
  sensorBodyLibrary: (sensor) => cn`从元件库添加${sensor}。它用声波测量距离。`,
  powerTitle: "第一条导线",
  powerBody: (sensor, vcc, board, v5) =>
    cn`把${sensor}的${vcc}连接到${board}的${v5}：从一个引脚拖到另一个引脚。（使用键盘：聚焦一个引脚，按回车键，再选另一个引脚。）`,
  powerBodyTouch: (sensor, vcc, board, v5) => cn`先点按${sensor}的${vcc}，再点按${board}的${v5}。`,
  signalsTitle: "信号导线",
  signalsBody: (trig, d9, echo, d10) => cn`把${trig}连接到${d9}，把${echo}连接到${d10}。`,
  signalsBodyTouch: (trig, d9, echo, d10) => cn`先点按${trig}，再点按${d9}。然后点按${echo}，再点按${d10}。`,
  groundTitle: "阅读警告",
  // A Chinese sentence ends in 。, so the fix follows with no space.
  quote: (what, fix) => `${what}${fix}`,
  gndMissing: (sensor, gnd) => cn`${sensor}的${gnd}还没有连接到 GND（地）引脚。`,
  noticed: (found) => `Vizio 注意到一件事：${found}${EVERY_WARNING_ZH}`,
  oneMore: (found) => `还有一件事要处理：${found}${EVERY_WARNING_ZH}`,
  noticedPlain: `Vizio 注意到一件事。${EVERY_WARNING_ZH}`,
  pinsTitle: BTN.pinTable,
  pinsBody: `没有警告了。${BTN.pinTable}把你的接线列成一张清单，方便你在工作台上照着连接。`,
  doneTitle: "完成了",
  doneBody: `接下来：用${BTN.export}导出元件清单，用${BTN.share}生成只读链接，或在${BTN.designs}里打开示例小车。`,
  showStep: "展开步骤",
  hideStep: "收起步骤",
};

export const tutorialMessages: Record<Lang, TutorialMessages> = { en, zh };

const LIST_TEXT: Record<Lang, Record<TutorialId, { title: string; oneLine: string }>> = {
  en: {
    "first-wiring": { title: "First wiring", oneLine: "Place a board and a sensor, wire them, and read a warning." },
    "drive-motor": { title: "Drive a motor", oneLine: "Run a DC motor from a motor driver, with a battery and a board." },
    "battery-board": { title: "Power a board from a battery", oneLine: "Feed a board from a battery pack, with USB power off." },
    servo: { title: "Move a servo", oneLine: "Give a servo its own power and a signal pin that can drive it." },
    "i2c-sensor": { title: "Read an I²C sensor", oneLine: "Wire a two-wire sensor to the board's data and clock pins." },
  },
  zh: {
    "first-wiring": { title: "第一次接线", oneLine: "放置主板和传感器，连接它们，并读懂一条警告。" },
    "drive-motor": { title: "驱动电机", oneLine: "用驱动板、电池和主板让一台直流电机转起来。" },
    "battery-board": { title: "用电池给主板供电", oneLine: "用电池组给主板供电，并关掉 USB 供电。" },
    servo: { title: "控制舵机", oneLine: "给舵机单独供电，并接到能驱动它的信号引脚。" },
    "i2c-sensor": { title: "读取 I²C 传感器", oneLine: "把双线传感器连接到主板的数据和时钟引脚。" },
  },
};

/** A tutorial's title and one-liner in the Tutorials list. */
export function tutorialListText(lang: Lang, id: TutorialId): { title: string; oneLine: string } {
  return LIST_TEXT[lang][id];
}
