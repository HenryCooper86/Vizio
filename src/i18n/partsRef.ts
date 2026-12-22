// The parts reference's words (parts.html, src/guide/PartsRef.tsx), in both
// languages. Everything about a part itself (its name, description, pin
// labels, settings, socket names, figures and sources) comes from the catalog
// and its text modules; only the page's own frame is here. Pin kinds and the
// capabilities of a board pin are worded by the app's own messages (UI.pin),
// so a pin reads the same here as on its card.

import type { PageChrome } from "../guide/PageShell";
import { joinList } from "./checks/shared";
import { listZh, type Lang } from "./lang";

/** The kinds of number a pin's figures column can show. */
export type FigureKey =
  | "logic"
  | "maxSignal"
  | "readsHigh"
  | "supplies"
  | "suppliesMax"
  | "supplyLimit"
  | "pinLimit"
  | "channelLimit"
  | "motorRated"
  | "draw"
  | "drawPeak"
  | "drawTypical"
  | "efficiency"
  | "usable"
  | "lineLimit";

export interface PartsRefMessages extends PageChrome {
  /** The page's title in the browser tab. */
  docTitle: string;
  /** The header's page label. */
  pageLabel: string;
  /** The link to the user guide, in the header and the footer. */
  guideLink: string;
  title: string;
  lede: string;
  /** Where the figures come from, and what an estimate is. */
  provenance: string;
  /** That Vizio links to the documents and does not host them. */
  hosting: string;
  search: {
    placeholder: string;
    /** "58 parts", or "3 of 58 parts" while searching. */
    count(shown: number, total: number): string;
    clear: string;
  };
  /** "5 parts" in a category's heading. */
  partsInCategory(n: number): string;
  /** A rough price line: dollars, and yuan where the catalog has them. */
  price(usd: number, cny: { value: number; estimate: boolean } | undefined): string;
  priceNote: string;
  boardPhotos: string;
  pins: {
    heading: string;
    caption(part: string): string;
    pin: string;
    figures: string;
    show(n: number): string;
    /** A line inside a socket, in the pin's description. */
    inSocket(socket: string): string;
    /** A pin whose catalog entry gives no number. */
    noFigures: string;
  };
  figure: Record<FigureKey, string>;
  /** "Accepts 3–5 V", "accepts from 3 V", "accepts up to 5 V": the value part. */
  accepts: { label: string; range(min: string, max: string): string; from(min: string): string; upTo(max: string): string };
  /** "0.7 × its logic level". */
  ofLevel(fraction: string): string;
  estimate: string;
  sockets: {
    heading: string;
    required: string;
    worksWith(boards: string[]): string;
    madeFor(boards: string[]): string;
  };
  camera: { label: string; frames(w: string, h: string, fps: string): string; depth: string };
  settings: {
    heading: string;
    default(value: string): string;
    options(values: string[]): string;
    range(min: string, max: string, unit: string): string;
    /** Between the parts of a setting's value line. */
    sep: string;
    on: string;
    off: string;
    /** For a part whose pins change with its settings. */
    pinsNote: string;
  };
  sources: { heading: string; ref(n: number): string; opens: string };
}

const en: PartsRefMessages = {
  boardPhotos: "D-Robotics board photos",
  docTitle: "Parts reference",
  pageLabel: "Parts reference",
  guideLink: "User guide",
  skip: "Skip to the parts",
  onThisPage: "On this page",
  navLabel: "Part categories",
  backToTop: "Back to top",
  openEditor: "Open editor",
  langSwitch: "中文",
  title: "Parts reference",
  lede: "Every board, sensor and part in Vizio's library: what each pin is, the numbers Vizio checks your wiring against, and the datasheets and guides they came from.",
  provenance:
    "Each figure comes from a document its maker published, such as a datasheet, a hardware guide or a pinout page. The figure carries a numbered link, [1], [2] and so on, to that document, and the part's sources are listed under it. Where no document gives a number, Vizio uses a careful estimate and marks it “about” and “(estimate)”. A pin with no figure has none in the catalog. The pins shown are for each part's default settings. Links go to the makers' own sites and may have moved since they were checked. Parts you make yourself in the editor are not listed here: their figures are the ones you entered.",
  hosting: "Vizio links to these documents and does not host or copy them; they belong to their makers.",
  search: {
    placeholder: "Search by name or keyword",
    count: (shown, total) => (shown === total ? `${total} parts` : `${shown} of ${total} parts`),
    clear: "Show all parts",
  },
  partsInCategory: (n) => `${n} ${n === 1 ? "part" : "parts"}`,
  price: (usd, cny) => `About $${usd}${cny ? ` · ¥${cny.value}${cny.estimate ? " (estimate)" : ""}` : ""}`,
  priceNote: "A rough price, to compare parts; not a quote.",
  pins: {
    heading: "Pins",
    caption: (part) => `Pins of ${part}`,
    pin: "Pin",
    figures: "Figures",
    show: (n) => `Show the ${n} pins`,
    inSocket: (socket) => `a line of the ${socket} socket`,
    noFigures: "no figures",
  },
  figure: {
    logic: "Logic level",
    maxSignal: "Signal up to",
    readsHigh: "Reads as high from",
    supplies: "Supplies",
    suppliesMax: "Up to",
    supplyLimit: "Can give up to",
    pinLimit: "Limit per pin",
    channelLimit: "Limit per channel",
    motorRated: "Rated up to",
    draw: "Draws",
    drawPeak: "Draws at most",
    drawTypical: "Draws, typical",
    efficiency: "Converter efficiency",
    usable: "Usable share of capacity",
    lineLimit: "Limit for this socket's line",
  },
  accepts: {
    label: "Accepts",
    range: (min, max) => `${min}–${max}`,
    from: (min) => `from ${min}`,
    upTo: (max) => `up to ${max}`,
  },
  ofLevel: (f) => `${f} × its logic level`,
  estimate: "(estimate)",
  sockets: {
    heading: "Sockets",
    required: "needed for the part to work",
    worksWith: (boards) => `documented for ${joinList(boards)}`,
    madeFor: (boards) => `sold or documented for ${joinList(boards)}`,
  },
  camera: {
    label: "Camera frames",
    frames: (w, h, fps) => `${w} × ${h}, ${fps} frames per second`,
    depth: "also measures distance",
  },
  settings: {
    heading: "Settings",
    default: (v) => `default: ${v}`,
    options: (values) => `one of ${joinList(values, "or")}`,
    range: (min, max, unit) => `${min} to ${max}${unit ? ` ${unit}` : ""}`,
    sep: "; ",
    on: "on",
    off: "off",
    pinsNote: "The pins shown are for the default settings; changing a setting in the editor changes them.",
  },
  sources: { heading: "Sources", ref: (n) => `Source ${n}, opens in a new tab`, opens: " (opens in a new tab)" },
};

const zh: PartsRefMessages = {
  boardPhotos: "地瓜机器人开发板实物图",
  docTitle: "元件资料库",
  pageLabel: "元件资料",
  guideLink: "使用指南",
  skip: "跳到元件列表",
  onThisPage: "本页内容",
  navLabel: "元件分类",
  backToTop: "回到顶部",
  openEditor: "打开编辑器",
  langSwitch: "EN",
  title: "元件资料库",
  lede: "Vizio 元件库里的每块主板、传感器和元件：每个引脚是什么，Vizio 用来检查你接线的数据，以及这些数据来自哪些数据手册和指南。",
  provenance:
    "每项数据都来自厂商发布的文件，如数据手册、硬件指南或引脚图页面。数据旁边有带编号的链接，如 [1]、[2]，指向对应的文件，元件的全部资料来源列在它的条目下方。没有任何文件给出数值时，Vizio 会用谨慎的估算，并标注“约”和“（估算）”。没有数据的引脚，在元件目录里就没有数据。引脚按每个元件的默认设置显示。链接指向厂商自己的网站，自检查之后可能已经变动。你在编辑器里自制的元件不在这里列出：它们的数值就是你填写的数值。",
  hosting: "Vizio 只提供这些文件的链接，不托管也不复制它们；它们归各自的厂商所有。",
  search: {
    placeholder: "按名称或关键词搜索",
    count: (shown, total) => (shown === total ? `共 ${total} 个元件` : `${total} 个元件中的 ${shown} 个`),
    clear: "显示全部元件",
  },
  partsInCategory: (n) => `${n} 个元件`,
  price: (usd, cny) => `${cny ? `约 ¥${cny.value}${cny.estimate ? "（估算）" : ""} · ` : ""}约 $${usd}`,
  priceNote: "粗略价格，用来比较元件，不是报价。",
  pins: {
    heading: "引脚",
    caption: (part) => `${part} 的引脚`,
    pin: "引脚",
    figures: "数据",
    show: (n) => `显示全部 ${n} 个引脚`,
    inSocket: (socket) => `${socket} 接口的一条线路`,
    noFigures: "无数据",
  },
  figure: {
    logic: "逻辑电平",
    maxSignal: "信号最高",
    readsHigh: "读作高电平的下限",
    supplies: "输出",
    suppliesMax: "最高",
    supplyLimit: "最多可提供",
    pinLimit: "每个引脚限流",
    channelLimit: "每个通道限流",
    motorRated: "额定电压最高",
    draw: "耗电",
    drawPeak: "最大耗电",
    drawTypical: "典型耗电",
    efficiency: "转换效率",
    usable: "可用容量比例",
    lineLimit: "该接口线路限流",
  },
  accepts: {
    label: "可接入",
    range: (min, max) => `${min}–${max}`,
    from: (min) => `${min} 起`,
    upTo: (max) => `最高 ${max}`,
  },
  ofLevel: (f) => `其逻辑电平的 ${f} 倍`,
  estimate: "（估算）",
  sockets: {
    heading: "接口",
    required: "元件工作所必需",
    worksWith: (boards) => `资料中适用于${listZh(boards)}`,
    madeFor: (boards) => `为${listZh(boards)}销售或提供资料`,
  },
  camera: {
    label: "摄像头画面",
    frames: (w, h, fps) => `${w} × ${h}，每秒 ${fps} 帧`,
    depth: "同时测量距离",
  },
  settings: {
    heading: "设置",
    default: (v) => `默认：${v}`,
    options: (values) => `可选：${listZh(values, "或")}`,
    range: (min, max, unit) => `${min} 到 ${max}${unit ? ` ${unit}` : ""}`,
    sep: "；",
    on: "开",
    off: "关",
    pinsNote: "显示的引脚是默认设置下的；在编辑器里改变设置，引脚会随之变化。",
  },
  sources: { heading: "资料来源", ref: (n) => `资料来源 ${n}，在新标签页打开`, opens: "（在新标签页打开）" },
};

export const PARTS_REF: Record<Lang, PartsRefMessages> = { en, zh };
