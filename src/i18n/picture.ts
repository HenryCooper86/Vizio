// The Picture view of a design (R182, R186), its breadboard (R187) and its exports, in both languages.

import type { Lang } from "./lang";

export type ArtWork = { work: string; by: string; licence: string };

export interface PictureMessages {
  /** The toggle beside the diagram's view controls (the More menu in a narrow window), and its tooltip. */
  toggle: string;
  toggleTitle: string;
  /** The canvas's heading while the picture shows, in place of "Wiring diagram". */
  heading: string;
  /** The view's accessible name: what it shows, for someone who cannot see it. */
  label(parts: number, wires: number): string;
  /** The heading of a part's pin list, which is not on the part. */
  list: string;
  /** A long list's button: how many more pins there are, and folding them away again; then both for a screen reader. */
  more(n: number): string;
  fewer: string;
  moreOf(part: string, n: number): string;
  fewerOf(part: string): string;
  /** The picture's own tools, with their tooltips. */
  tools: string;
  turn: string;
  turnTitle: string;
  tidy: string;
  tidyTitle: string;
  /** The line under the picture that is always there: with pins on lists, and with none. */
  short: string;
  shortReal: string;
  /** A part Vizio has no drawing of: written on its plain card. */
  noDrawing: string;
  /** Nothing to draw. */
  empty: string;
  /** The view's note, a sentence at a time: what is drawn where. */
  note: {
    /** Always: how the parts are drawn. */
    scale: string;
    /** Some wire ends on a part's own pins. */
    real: string;
    /** Some wire ends on a pin list. */
    list: string;
    /** Some wire is drawn: what the colours mean. */
    wires: string;
    /** Some part drawn as a plain card. */
    cards: string;
  };
  /** The makers' board artwork drawn in the picture: their credit (CC BY-SA). */
  artCredit(works: ArtWork[]): string;
  /** The Export menu's two items. */
  exportSvg: string;
  exportPng: string;
  /** The breadboard (R187): the switch between the two drawings, with tooltips. */
  views: string;
  viewParts: string;
  viewPartsTitle: string;
  viewBread: string;
  viewBreadTitle: string;
  headingBread: string;
  labelBread(parts: number, wires: number, plugged: number): string;
  /** The line under the breadboard. */
  shortBread: string;
  /** Over the breadboard: strips that join pins the design keeps apart; wire ends with no hole. */
  joins(n: number): string;
  joinOf(strip: string, pins: string[]): string;
  crowded(n: number): string;
  breadNote: {
    board: string;
    plug: string;
    jumpers: string;
    joins: string;
    crowded: string;
  };
  exportBreadSvg: string;
  exportBreadPng: string;
  /** The live picture (R214): the picture's own Run and Stop, with tooltips; and while the console runs it from its tab. */
  run: string;
  runTitle: string;
  stop: string;
  stopTitle: string;
  running: string;
  runningTitle: string;
  /** What each control on a part does when pressed, named for a screen reader and a tooltip. A board button's printed label is passed in. */
  control: {
    button: string;
    lever: string;
    stick: string;
    knob: string;
    encoder: string;
    reset(label: string): string;
    onboard(label: string): string;
    /** A reset button on a board the console isn't running. */
    otherBoard(label: string): string;
    /** The name of a button printed with no name of its own (the HC-05's key button). */
    unnamed: string;
    /** A potentiometer's turn for a screen reader, per cent of its travel. */
    turnText(percent: number): string;
    /** A rotary encoder's place for a screen reader, in detents from where the console started it. */
    detentText(detents: number): string;
  };
  /** Added to a control's name while the board isn't running. */
  starts: string;
  /** Added when the part isn't simulated: the console's own reason. */
  notSimulated(why: string): string;
  /** The keys a control answers, in its tooltip. */
  keys: string;
  /** Two of the above as sentences one after the other. */
  then(a: string, b: string): string;
}

const en: PictureMessages = {
  toggle: "Picture",
  toggleTitle: "See and edit the design as the real parts and their wires",
  heading: "Picture of the real parts",
  label: (parts, wires) => `Picture of the design: ${parts} ${parts === 1 ? "part" : "parts"} and ${wires} ${wires === 1 ? "wire" : "wires"}, drawn as the real parts`,
  list: "Pin list",
  more: (n) => `+ ${n} more`,
  fewer: "Show fewer",
  moreOf: (part, n) => `${part}: show ${n} more pins`,
  fewerOf: (part) => `${part}: show only the pins in use`,
  tools: "Picture tools",
  turn: "Turn 90°",
  turnTitle: "Turn the selected part a quarter turn (R)",
  tidy: "Tidy up",
  tidyTitle: "Let Vizio lay the picture out again. The diagram stays as it is.",
  short: "A dashed pin list is not on the part: match its names to the labels printed on the part itself. About this picture",
  shortReal: "Every wire here ends on the part's own pin. About this picture",
  noDrawing: "No drawing of this part",
  empty: "Nothing to draw yet. Add parts to the design to see them here.",
  note: {
    scale: "Each part is drawn from above at one scale, from its maker's drawings; places on the smaller modules are partly estimates.",
    real: "A wire ends on the part's own pin where Vizio knows which pin is where, from the maker's board file or datasheet.",
    list: "A dashed “Pin list” is not on the part: it holds the pins Vizio can't place on the part, by name. Find each one by its printed label on the part itself.",
    wires: "Power is red and ground is dark. Every other net takes the next jumper colour, only so you can follow it; use any colours you like.",
    cards: "A plain card stands for a part Vizio has no drawing of.",
  },
  artCredit: (works) => `Board artwork (traces, pads and silkscreen) from the makers' own layout files: ${works.map((w) => `${w.work} by ${w.by}, ${w.licence}`).join("; ")}.`,
  exportSvg: "Picture (SVG)",
  exportPng: "Picture (PNG)",
  views: "Draw the parts",
  viewParts: "Parts",
  viewPartsTitle: "The real parts, laid out as you like",
  viewBread: "Breadboard",
  viewBreadTitle: "The parts on a breadboard, with a jumper for each wire",
  headingBread: "On a breadboard",
  labelBread: (parts, wires, plugged) =>
    `The design on a breadboard: ${plugged} of ${parts} ${parts === 1 ? "part" : "parts"} plugged in, ${wires} ${wires === 1 ? "wire" : "wires"}`,
  shortBread: "A strip of five holes joins whatever is in it. Parts whose pin order no document gives lie beside the board. About this breadboard",
  joins: (n) => `The breadboard joins pins your design keeps apart, in ${n} ${n === 1 ? "strip" : "strips"}. Move a part so each of its pins has a strip of its own.`,
  joinOf: (strip, pins) => `Strip ${strip} joins ${pins.join(", ")}`,
  crowded: (n) => `${n} wire ${n === 1 ? "end has" : "ends have"} no free hole left in ${n === 1 ? "its strip" : "their strips"}.`,
  breadNote: {
    board: "A common 830-point breadboard: the five holes a–e of each column are joined, and so are f–j; the gap in the middle keeps them apart. Its size and rails are a look, not a figure.",
    plug: "Only a part whose pin order its makers' documents give goes into the holes. Every other part lies beside the board, with its pins on its list.",
    jumpers: "Each wire of the design is one jumper, from a free hole of the pin's strip. Run power and ground along the rails if you like.",
    joins: "A red strip joins pins your design keeps apart: on the real board that is a short.",
    crowded: "A dashed red ring is a pin with no free hole left in its strip: its part covers them, or other wires took them. Wire it from under the board, or use a second breadboard.",
  },
  exportBreadSvg: "Breadboard (SVG)",
  exportBreadPng: "Breadboard (PNG)",
  run: "Run",
  runTitle: "Run the simulated board here: its screens light, its parts move, and its buttons and knobs answer",
  stop: "Stop",
  stopTitle: "Stop the simulated board",
  running: "Running",
  runningTitle: "The console is running the simulated board",
  control: {
    button: "Push button: hold it down to press it",
    lever: "Limit switch: hold the lever down to press it",
    stick: "Joystick: drag the cap to push it, click to press it",
    knob: "Potentiometer: drag round it or turn the wheel to turn the shaft",
    encoder: "Rotary encoder: drag round it or turn the wheel to turn it a detent at a time, click to press it",
    reset: (label) => `${label}: restarts the program`,
    onboard: (label) => `${label}: it presses, and does nothing else in the simulation`,
    otherBoard: (label) => `${label}: this is not the board the console runs, so it only presses`,
    unnamed: "The module's button",
    turnText: (percent) => `${percent} % turned`,
    detentText: (detents) => (Math.abs(detents) === 1 ? `${detents} detent` : `${detents} detents`),
  },
  starts: "Pressing it starts the simulated board.",
  notSimulated: (why) => `Not simulated: ${why}`,
  keys: "Space or Enter presses; Page Up and Page Down turn.",
  then: (a, b) => `${/[.!?]$/.test(a) ? a : `${a}.`} ${b}`,
};

const zh: PictureMessages = {
  toggle: "实物图",
  toggleTitle: "用真实元件和导线的实物图查看并编辑设计",
  heading: "真实元件实物图",
  label: (parts, wires) => `设计的实物图：${parts} 个元件、${wires} 条导线，按真实元件绘制`,
  list: "引脚列表",
  more: (n) => `还有 ${n} 个`,
  fewer: "收起",
  moreOf: (part, n) => `${part}：再显示 ${n} 个引脚`,
  fewerOf: (part) => `${part}：只显示用到的引脚`,
  tools: "实物图工具",
  turn: "旋转 90°",
  turnTitle: "把选中的元件旋转四分之一圈（R）",
  tidy: "整理",
  tidyTitle: "让 Vizio 重新排布实物图。接线图保持不变。",
  short: "虚线框的引脚列表不在元件上：请按名称对照元件上印的标签。关于这张图",
  shortReal: "这里的每条导线都接在元件自己的引脚上。关于这张图",
  noDrawing: "没有这个元件的图样",
  empty: "还没有可画的内容。在设计里添加元件后，它们会显示在这里。",
  note: {
    scale: "每个元件都按厂家的图纸、以同一比例从上方绘制；较小模块上的位置有一部分是估算。",
    real: "Vizio 从厂家的电路板文件或数据手册知道引脚位置的地方，导线就接在元件自己的引脚上。",
    list: "虚线框的“引脚列表”不在元件上：Vizio 无法在元件上定位的引脚按名称列在这里。请按元件上印的标签找到每个引脚。",
    wires: "电源线是红色，地线是深色。其他每个网络依次使用一种跳线颜色，只是为了方便跟踪；实际接线用什么颜色都可以。",
    cards: "Vizio 没有图样的元件，用一张简单的卡片代替。",
  },
  artCredit: (works) => `电路板图样（走线、焊盘和丝印）来自厂家自己的布局文件：${works.map((w) => `${w.by} 的 ${w.work}（${w.licence}）`).join("；")}。`,
  exportSvg: "实物图（SVG）",
  exportPng: "实物图（PNG）",
  views: "元件画法",
  viewParts: "元件",
  viewPartsTitle: "真实元件，按你的意思摆放",
  viewBread: "面包板",
  viewBreadTitle: "元件插在面包板上，每条导线一根跳线",
  headingBread: "面包板上",
  labelBread: (parts, wires, plugged) => `面包板上的设计：${parts} 个元件中有 ${plugged} 个插在板上，${wires} 条导线`,
  shortBread: "每五个孔一组的金属条把插在里面的东西连在一起。没有文档给出引脚顺序的元件放在板旁边。关于这块面包板",
  joins: (n) => `面包板在 ${n} 组孔里把设计中分开的引脚连在了一起。请移动元件，让它的每个引脚各占一组孔。`,
  joinOf: (strip, pins) => `${strip} 这组孔连在一起的有：${pins.join("、")}`,
  crowded: (n) => `有 ${n} 个导线端在它那组孔里没有空孔了。`,
  breadNote: {
    board: "常见的 830 孔面包板：每一列的 a–e 五个孔相连，f–j 也相连；中间的槽把两边隔开。它的尺寸和电源轨只是示意，不是数据。",
    plug: "只有厂家文档给出了引脚顺序的元件才插进孔里。其他元件放在板旁边，引脚在它的引脚列表里。",
    jumpers: "设计里的每条导线是一根跳线，从该引脚那组孔里的一个空孔接出。你也可以把电源和地接到电源轨上。",
    joins: "红色的一组孔把设计中分开的引脚连在了一起：在真实的板上这就是短路。",
    crowded: "红色虚线圈表示这个引脚那组孔里没有空孔了：被元件盖住了，或者被其他导线占了。可以从板子下面接线，或者再用一块面包板。",
  },
  exportBreadSvg: "面包板图（SVG）",
  exportBreadPng: "面包板图（PNG）",
  run: "运行",
  runTitle: "在这里运行模拟主板：屏幕会亮，元件会动，按钮和旋钮都能操作",
  stop: "停止",
  stopTitle: "停止模拟主板",
  running: "运行中",
  runningTitle: "控制台正在运行模拟主板",
  control: {
    button: "按钮：按住即可按下",
    lever: "限位开关：按住拨杆即可按下",
    stick: "摇杆：拖动摇杆帽来推动它，单击即可按下",
    knob: "电位器：绕着它拖动或滚动滚轮，来旋转转轴",
    encoder: "旋转编码器：绕着它拖动或滚动滚轮，每次转一格，单击即可按下",
    reset: (label) => `${label}：复位，让程序重新开始`,
    onboard: (label) => `${label}：可以按下，但在模拟中没有别的作用`,
    otherBoard: (label) => `${label}：控制台运行的不是这块主板，所以只能按下`,
    unnamed: "模块上的按键",
    turnText: (percent) => `已转动 ${percent} %`,
    detentText: (detents) => `${detents} 格`,
  },
  starts: "按下它会启动模拟主板。",
  notSimulated: (why) => `没有模拟：${why}`,
  keys: "空格键或回车键按下；向上翻页键和向下翻页键旋转。",
  then: (a, b) => `${/[。！？]$/.test(a) ? a : `${a}。`}${b}`,
};

export const PICTURE: Record<Lang, PictureMessages> = { en, zh };
