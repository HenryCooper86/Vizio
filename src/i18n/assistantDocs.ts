// The words for the assistant's attached documents (src/assistant/documents):
// every issue and partial-reading code, and the picker. File names and the
// library's own messages come in as parameters and are never translated.

import type { DocIssueCode, DocParams, DocWarning, DocWarningCode } from "../assistant/documents/limits";
import type { Lang } from "./lang";

export interface AssistantDocsMessages {
  title: string;
  addFiles: string;
  addFolder: string;
  clear: string;
  cancel: string;
  cancelling: string;
  dropHint: string;
  /** Under the list: how long files live and when they leave the tab. */
  privacy: string;
  summary(selected: number, total: number, used: number, max: number): string;
  none: string;
  reading(name: string, index: number, total: number): string;
  ready(n: number): string;
  cancelledKept: string;
  failed: string;
  preview: string;
  closePreview: string;
  remove: string;
  selectLabel(name: string): string;
  previewTitle(name: string): string;
  characters(used: number, total: number): string;
  notSelected(total: number): string;
  partial: string;
  skipped(n: number): string;
  issue: Record<DocIssueCode, string>;
  warning: Record<DocWarningCode, string>;
  fileInputLabel: string;
  folderInputLabel: string;
}

const EN: AssistantDocsMessages = {
  title: "Documents",
  addFiles: "Add files",
  addFolder: "Add folder",
  clear: "Clear files",
  cancel: "Cancel",
  cancelling: "Cancelling…",
  dropHint: "or drop files here: text, Markdown, PDF, Word (.docx)",
  privacy: "Files stay in this tab and are sent to your provider only when you press Send.",
  summary: (selected, total, used, max) => `${selected} of ${total} selected · ${used.toLocaleString("en-US")} of ${max.toLocaleString("en-US")} characters of room`,
  none: "No files yet.",
  reading: (name, index, total) => `Reading ${name} (${index} of ${total})`,
  ready: (n) => (n === 1 ? "1 document ready." : `${n} documents ready.`),
  cancelledKept: "Import cancelled. Files already read were kept.",
  failed: "Could not read the files.",
  preview: "Preview",
  closePreview: "Close preview",
  remove: "Remove",
  selectLabel: (name) => `Send ${name} with my messages`,
  previewTitle: (name) => `Preview: ${name}`,
  characters: (used, total) => `${used.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} characters`,
  notSelected: (total) => `${total.toLocaleString("en-US")} characters · not selected`,
  partial: "partial",
  skipped: (n) => (n === 1 ? "1 file was skipped or stopped:" : `${n} files were skipped or stopped:`),
  issue: {
    "bad-name": "The file's name or path is not valid.",
    "hidden-path": "Hidden, private and dependency folders are skipped.",
    credential: "Files that look like keys or credentials are skipped.",
    unsupported: "This format is not supported. Export it as text, Markdown, PDF or Word (.docx); old .doc files are not supported.",
    "size-unavailable": "The file's size is not available.",
    "too-big": "The file is over 10 MiB.",
    "collection-full": "At most 20 documents can be attached.",
    "collection-too-big": "The documents together would pass 40 MiB.",
    "size-changed": "The file changed while it was being read.",
    duplicate: "Already attached; skipped.",
    "not-utf8": "Not valid UTF-8 text. Save it as UTF-8 and try again.",
    binary: "This looks like binary data, not text.",
    empty: "No readable text was found.",
    "image-only-pdf": "No readable text in this PDF. Scanned or image-only PDFs need OCR, which is not supported.",
    "password-pdf": "Password-protected PDFs are not supported. Export an unlocked copy.",
    "corrupt-pdf": "This PDF is damaged or not a valid PDF.",
    "pdf-reader-failed": "The PDF reader could not start. Try a recent browser, or export the file as text.",
    "docx-unreadable": "This Word file could not be read. It may be damaged, encrypted or in an unsupported form.",
    "docx-reader-failed": "The Word reader failed. The file may be damaged or unsupported.",
    timeout: "Reading took too long. Try a smaller file.",
    cancelled: "Import cancelled.",
    reload: "Vizio was updated while this page was open. Reload the page to continue.",
    "context-too-big": "The attached documents are too many or their names too long to send.",
    folder: "To add a folder, use Add folder.",
    unreadable: "The file could not be read.",
  },
  warning: {
    "partial-chars": "Only the first 100,000 characters were kept.",
    "partial-pages": "Only the first 100 pages were read.",
    "partial-chars-pdf": "Reading stopped at 100,000 characters.",
    "docx-message": "Note from the reader: {text}",
  },
  fileInputLabel: "Choose files to attach",
  folderInputLabel: "Choose a folder to attach",
};

const ZH: AssistantDocsMessages = {
  title: "文档",
  addFiles: "添加文件",
  addFolder: "添加文件夹",
  clear: "清除文件",
  cancel: "取消",
  cancelling: "正在取消…",
  dropHint: "或把文件拖到这里：文本、Markdown、PDF、Word（.docx）",
  privacy: "文件只留在此标签页中，只有在你按下发送时才会发给你的服务商。",
  summary: (selected, total, used, max) => `已选 ${selected} / ${total} 个 · 可用 ${used.toLocaleString("en-US")} / ${max.toLocaleString("en-US")} 个字符`,
  none: "还没有文件。",
  reading: (name, index, total) => `正在读取 ${name}（第 ${index} 个，共 ${total} 个）`,
  ready: (n) => `已准备好 ${n} 份文档。`,
  cancelledKept: "已取消导入，已读取的文件已保留。",
  failed: "无法读取这些文件。",
  preview: "预览",
  closePreview: "关闭预览",
  remove: "删除",
  selectLabel: (name) => `随消息发送 ${name}`,
  previewTitle: (name) => `预览：${name}`,
  characters: (used, total) => `${used.toLocaleString("en-US")} / ${total.toLocaleString("en-US")} 个字符`,
  notSelected: (total) => `${total.toLocaleString("en-US")} 个字符 · 未选择`,
  partial: "部分",
  skipped: (n) => `有 ${n} 个文件被跳过或中断：`,
  issue: {
    "bad-name": "文件名或路径无效。",
    "hidden-path": "隐藏、私有和依赖文件夹会被跳过。",
    credential: "看起来像密钥或凭据的文件会被跳过。",
    unsupported: "不支持这种格式。请导出为文本、Markdown、PDF 或 Word（.docx）；不支持旧的 .doc 文件。",
    "size-unavailable": "无法得知文件大小。",
    "too-big": "文件超过 10 MiB。",
    "collection-full": "最多只能附加 20 份文档。",
    "collection-too-big": "文档加起来会超过 40 MiB。",
    "size-changed": "读取时文件发生了变化。",
    duplicate: "已经附加过，已跳过。",
    "not-utf8": "不是有效的 UTF-8 文本。请另存为 UTF-8 后重试。",
    binary: "这看起来是二进制数据，不是文本。",
    empty: "没有找到可读的文本。",
    "image-only-pdf": "这个 PDF 中没有可读的文本。扫描版或纯图片 PDF 需要 OCR，暂不支持。",
    "password-pdf": "不支持有密码保护的 PDF。请导出一份未加密的副本。",
    "corrupt-pdf": "这个 PDF 已损坏，或不是有效的 PDF。",
    "pdf-reader-failed": "PDF 读取器无法启动。请使用较新的浏览器，或把文件导出为文本。",
    "docx-unreadable": "无法读取这个 Word 文件。它可能已损坏、已加密或格式不受支持。",
    "docx-reader-failed": "Word 读取器出错。文件可能已损坏或不受支持。",
    timeout: "读取时间太长。请试试更小的文件。",
    cancelled: "已取消导入。",
    reload: "打开此页面期间 Vizio 已更新。请刷新页面后继续。",
    "context-too-big": "附加的文档太多，或名称太长，无法发送。",
    folder: "要添加文件夹，请使用“添加文件夹”。",
    unreadable: "无法读取这个文件。",
  },
  warning: {
    "partial-chars": "只保留了前 100,000 个字符。",
    "partial-pages": "只读取了前 100 页。",
    "partial-chars-pdf": "读取在 100,000 个字符处停止。",
    "docx-message": "读取器的提示：{text}",
  },
  fileInputLabel: "选择要附加的文件",
  folderInputLabel: "选择要附加的文件夹",
};

export const ASSISTANT_DOCS: Record<Lang, AssistantDocsMessages> = { en: EN, zh: ZH };

const fill = (text: string, params?: DocParams): string => text.replace(/\{(\w+)\}/g, (m, k: string) => (params && k in params ? String(params[k]) : m));

/** The words for an issue's code. */
export function issueText(lang: Lang, code: DocIssueCode, params?: DocParams): string {
  return fill(ASSISTANT_DOCS[lang].issue[code], params);
}

/** The words for a partial-reading warning. */
export function warningText(lang: Lang, w: DocWarning): string {
  return fill(ASSISTANT_DOCS[lang].warning[w.code], w.params);
}
