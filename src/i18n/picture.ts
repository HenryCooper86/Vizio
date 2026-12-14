// The Picture view of a design (R182, R186) and its exports, in both languages.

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
};

export const PICTURE: Record<Lang, PictureMessages> = { en, zh };
