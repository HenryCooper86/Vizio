// The Picture view of a design (R182) and its exports, in both languages.

import type { Lang } from "./lang";

export type ArtWork = { work: string; by: string; licence: string };

export interface PictureMessages {
  /** The toggle beside the diagram's view controls (the More menu in a narrow window), and its tooltip. */
  toggle: string;
  toggleTitle: string;
  /** The view's accessible name: what it shows, for someone who cannot see it. */
  label(parts: number, wires: number): string;
  /** The heading of a part's terminal strip, which is not on the part. */
  strip: string;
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
    /** Some wire ends on a terminal strip. */
    strip: string;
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
  toggleTitle: "Show the design as a picture of the real parts and their wires (read-only)",
  label: (parts, wires) => `Picture of the design: ${parts} ${parts === 1 ? "part" : "parts"} and ${wires} ${wires === 1 ? "wire" : "wires"}, drawn as the real parts`,
  strip: "Wire ends",
  noDrawing: "No drawing of this part",
  empty: "Nothing to draw yet. Add parts to the design to see them here.",
  note: {
    scale: "Each part is drawn from above at one scale, from its maker's drawings; places on the smaller modules are partly estimates.",
    real: "A wire ends on the part's own pin where Vizio knows which pin is where, from the maker's board file or datasheet.",
    strip: "A dashed “Wire ends” strip is not on the part: its pads hold the wires whose pin Vizio can't place on the part, each named for its pin. Find that pin by its printed label on the part itself.",
    cards: "A plain card stands for a part Vizio has no drawing of.",
  },
  artCredit: (works) => `Board artwork (traces, pads and silkscreen) from the makers' own layout files: ${works.map((w) => `${w.work} by ${w.by}, ${w.licence}`).join("; ")}.`,
  exportSvg: "Picture (SVG)",
  exportPng: "Picture (PNG)",
};

const zh: PictureMessages = {
  toggle: "实物图",
  toggleTitle: "把设计显示为真实元件和导线的实物图（只读）",
  label: (parts, wires) => `设计的实物图：${parts} 个元件、${wires} 条导线，按真实元件绘制`,
  strip: "导线端点",
  noDrawing: "没有这个元件的图样",
  empty: "还没有可画的内容。在设计里添加元件后，它们会显示在这里。",
  note: {
    scale: "每个元件都按厂家的图纸、以同一比例从上方绘制；较小模块上的位置有一部分是估算。",
    real: "Vizio 从厂家的电路板文件或数据手册知道引脚位置的地方，导线就接在元件自己的引脚上。",
    strip: "虚线框的“导线端点”条不在元件上：Vizio 无法在元件上定位的引脚，其导线接在这里的焊盘上，每个焊盘都标着引脚名。请按元件上印的标签找到那个引脚。",
    cards: "Vizio 没有图样的元件，用一张简单的卡片代替。",
  },
  artCredit: (works) => `电路板图样（走线、焊盘和丝印）来自厂家自己的布局文件：${works.map((w) => `${w.by} 的 ${w.work}（${w.licence}）`).join("；")}。`,
  exportSvg: "实物图（SVG）",
  exportPng: "实物图（PNG）",
};

export const PICTURE: Record<Lang, PictureMessages> = { en, zh };
