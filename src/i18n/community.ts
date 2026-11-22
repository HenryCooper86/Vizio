// The community parts dialog's words (src/ui/CommunityPartsDialog.tsx), in
// both languages. A part's own name, pin labels and credit are shown as written.

import type { Lang } from "./lang";

export interface CommunityMessages {
  /** The library's button, and the dialog's title. */
  title: string;
  close: string;
  /** Says plainly what these parts are and how far to trust their figures. */
  intro: string;
  /** No part has been shared yet. */
  empty: string;
  by(name: string): string;
  pins(labels: string[]): string;
  /** Before the numbered links to the documents a part's figures came from. */
  sources: string;
  /** A source link's accessible name. */
  source(n: number, part: string): string;
  add: string;
  /** In place of the button once the part is in the maker's own parts. */
  have: string;
  /** The notice after adding. */
  added(name: string): string;
  /** The link to the instructions for sharing a part. */
  contribute: string;
}

const en: CommunityMessages = {
  title: "Community parts",
  close: "Close",
  intro:
    "Parts other makers have described and shared. Each one's figures were entered by hand by the maker named, from the documents linked, and Vizio has not traced them the way it traces the built-in parts'. Adding one puts a copy in your parts, where you can check it and correct it.",
  empty: "No one has shared a part yet. Yours could be the first.",
  by: (name) => `Shared by ${name}`,
  pins: (labels) => `Pins: ${labels.join(", ")}`,
  sources: "Read from:",
  source: (n, part) => `Document ${n} for ${part}`,
  add: "Add to your parts",
  have: "In your parts",
  added: (name) => `${name} is in your parts now.`,
  contribute: "How to share a part of yours",
};

const zh: CommunityMessages = {
  title: "社区元件",
  close: "关闭",
  intro:
    "其他创客描述并分享的元件。每个元件的参数都是署名的创客根据所附文档手工填写的，Vizio 没有像核对内置元件那样逐项核对。添加后，你的元件里会多出一份副本，可以自己检查和修改。",
  empty: "还没有人分享元件。你的可以是第一个。",
  by: (name) => `分享者：${name}`,
  pins: (labels) => `引脚：${labels.join("、")}`,
  sources: "参数来源：",
  source: (n, part) => `${part} 的第 ${n} 份文档`,
  add: "添加到你的元件",
  have: "已在你的元件中",
  added: (name) => `“${name}”已添加到你的元件。`,
  contribute: "如何分享你自己的元件",
};

export const COMMUNITY: Record<Lang, CommunityMessages> = { en, zh };
