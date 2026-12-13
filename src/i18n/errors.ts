// Chinese text for every coded error and notice. English stays with the code
// that raises it; this gives the Chinese. Values from the error (such as an
// unknown part type) come in as params and are never retyped.

import type { ErrorCode, ErrorParams } from "../design/errors";
import type { Lang } from "./lang";

type Msg = (p: ErrorParams) => string;

// Typed by ErrorCode, so a new code without Chinese fails to compile.
const ZH: Record<ErrorCode, Msg> = {
  "save-failed": () => "无法保存到这台设备。请导出 JSON 备份来保留你的作品。",
  "design-damaged": () => "这个设计文件已损坏，或来自更新版本的 Vizio。",
  "unknown-part": (p) => `这个设计用到了 Vizio 不认识的元件：${p.type}。`,
  "link-unreadable": () => "这个链接已损坏。",
  "link-too-long": () => "这个链接太长，无法打开。",
  "link-no-support": () => "这个浏览器无法打开这个链接。",
  "link-unopenable": () => "无法打开这个链接。",
  "link-legacy": () => "这个链接由已不再提供的旧版 Vizio 生成。",
  "link-design-damaged": () => "这个链接里的设计 Vizio 无法读取：这个设计文件已损坏，或来自更新版本的 Vizio。",
  "link-unknown-part": (p) => `这个链接里的设计 Vizio 无法读取：这个设计用到了 Vizio 不认识的元件：${p.type}。`,
  "import-load-failed": () => "无法加载导入功能。请检查网络连接后重试。",
  "chunk-load-failed": () => "无法加载这个导出功能。请检查网络连接后重试。",
  "share-failed": () => "无法生成分享链接。请重试，或导出 JSON 备份来发送。",
  "other-tab-unopenable": () => "无法打开另一个标签页里的版本。",
  "design-unopenable": () => "无法打开这个设计。",
  "not-vizio": () => "这个文件不是 Vizio 设计。",
  "not-vizio-damaged": () => "这个文件不是 Vizio 设计。这个设计文件已损坏，或来自更新版本的 Vizio。",
  "not-vizio-unknown-part": (p) => `这个文件不是 Vizio 设计。这个设计用到了 Vizio 不认识的元件：${p.type}。`,
  "price-usd": () => "请输入 $0 到 $10,000 之间的价格。",
  "price-cny": () => "请输入 ¥0 到 ¥100,000 之间的价格。",
  "changed-in-other-tab": () => "这个设计已在另一个标签页中被修改。你在这里的修改会保留到关闭这个标签页为止。",
  "deleted-in-other-tab": () => "这个设计已在另一个标签页中被删除。",
  "open-refused-unsaved": () => "你在这里的修改无法保存。请导出 JSON 备份来保留它们，或删除不需要的设计腾出空间，然后再试。",
  "open-refused-conflict": () => "这个设计已在另一个标签页中被修改，所以它仍然打开着。再试一次，你在这里的修改就会保存为副本。",
  "limit-parts": (p) => `这个设计已达到 ${p.max} 个元件的上限。`,
  "limit-wires": (p) => `这个设计已达到 ${p.max} 条导线的上限。`,
  "limit-cables": (p) => `这个设计已达到 ${p.max} 条线缆的上限。`,
  "limit-own-parts": (p) => `这个设计已达到 ${p.max} 种自制元件的上限。`,
  "part-save-failed": () => "无法把你的元件保存到这台设备。存储空间可能已满，或这个浏览器关闭了存储。",
  "part-library-full": (p) => `你已有 ${p.max} 个自制元件，这是这台设备能保存的上限。请删除一个不用的元件来腾出空间。`,
  "summary-downloaded": () => "摘要已下载——打开后打印即可存为 PDF。",
  "embed-copied": () => "嵌入代码已复制。把它粘贴到你网页的 HTML 里。",
  "embed-downloaded": () => "这个浏览器无法复制，嵌入代码已下载为文件。",
  "wokwi-too-large": (p) => `这个文件太大，无法打开（超过 ${p.kb} kB）。`,
  "wokwi-not-json": () => "这不是 Wokwi 项目文件：它不是有效的 JSON。",
  "wokwi-not-diagram": () => "这不是 Wokwi 的 diagram.json：里面没有元件列表，或元件的写法与 Wokwi 不同。",
  "wokwi-too-big": (p) => `这个项目超出了 Vizio 能打开的大小（最多 ${p.parts} 个元件和 ${p.connections} 条连线）。`,
  "wokwi-limit-parts": (p) => `这个项目的元件多于一个设计能容纳的 ${p.max} 个。`,
  "wokwi-limit-wires": (p) => `这个项目的导线多于一个设计能容纳的 ${p.max} 条。`,
  "wokwi-nothing": () => "这个项目里没有 Vizio 有的元件，所以没有可打开的内容。",
  "open-anyway": () => "仍然打开（放弃我的修改）",
  "link-copied": () => "链接已复制",
  "png-failed": () => "无法生成 PNG 图片。请改用 SVG 导出。",
  "edits-kept": (p) => `你在“${p.from}”中的修改已保留为“${p.to}”。`,
};

/**
 * The message for `code` in `lang`; English, no code, or a code this build
 * doesn't know shows `fallback` (the English text).
 */
export function errorText(
  lang: Lang,
  code: ErrorCode | (string & {}) | undefined,
  params: ErrorParams | undefined,
  fallback: string,
): string {
  const msg = lang === "zh" && code ? (ZH as Record<string, Msg | undefined>)[code] : undefined;
  return msg ? msg(params ?? {}) : fallback;
}

/** Every code that has Chinese (for the coverage test). */
export const ZH_CODES = Object.keys(ZH) as ErrorCode[];
