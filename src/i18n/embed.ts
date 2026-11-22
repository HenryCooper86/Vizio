// The embed view's words (embed.html, src/embed/), in both languages.

import type { Lang } from "./lang";

export interface EmbedMessages {
  docTitle: string;
  /** The link that opens the design in the editor, in a new tab. */
  open: string;
  loading: string;
  /** The frame's address has no design after the #. */
  none: string;
  /** The design could not be read from the address. */
  bad: string;
  /** What the picture shows, for someone who cannot see it. */
  diagramLabel(name: string): string;
  /** The fold that lists the warnings. */
  warnings: string;
}

const en: EmbedMessages = {
  docTitle: "Vizio design",
  open: "Open in Vizio",
  loading: "Opening the design…",
  none: "This frame shows a Vizio wiring design, but its address has no design in it. Copy the embed code again from Export in the editor.",
  bad: "This design could not be opened. The embed code may have been cut short: copy it again from Export in the editor.",
  diagramLabel: (name) => `Wiring diagram of ${name}`,
  warnings: "What the checks say",
};

const zh: EmbedMessages = {
  docTitle: "Vizio 设计",
  open: "在 Vizio 中打开",
  loading: "正在打开设计…",
  none: "这个框用来显示一份 Vizio 接线设计，但它的地址里没有设计。请在编辑器的“导出”里重新复制嵌入代码。",
  bad: "无法打开这份设计。嵌入代码可能被截断了：请在编辑器的“导出”里重新复制。",
  diagramLabel: (name) => `${name} 的接线图`,
  warnings: "检查结果",
};

export const EMBED: Record<Lang, EmbedMessages> = { en, zh };
