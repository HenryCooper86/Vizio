// The words of the app's shell (top bar, menus, dialogs, banner, tutorial card,
// wire hint) in both languages. English is moved verbatim from the components;
// Chinese follows GLOSSARY.md. Numbers and names come in as parameters and are
// never retyped. Task 4 adds the workspace part to the same interface.

import type { Lang } from "./lang";
import { useLang } from "./LangProvider";

export interface UiMessages {
  topBar: {
    parts: string;
    designName: string;
    history: string;
    undo: string;
    undoTitle: string;
    redo: string;
    redoTitle: string;
    zoom: string;
    zoomOut: string;
    zoomIn: string;
    zoomLevel(percent: number): string;
    resetZoomTitle: string;
    fit: string;
    fitTitle: string;
    zoomNews(percent: number): string;
    designs: string;
    designsTitle: string;
    share: string;
    shareTitle: string;
    tutorial: string;
    startTutorial: string;
    /** Group label of the language switch; bilingual on purpose. */
    language: string;
    more: string;
    /** Save status: the short visible word, the words only screen readers hear after it, and the whole. */
    saved: string;
    savedSr: string;
    savedFull: string;
    saving: string;
    saveError: string;
    readOnlyReason: string;
  };
  conflict: {
    loadGroup: string;
    discardPrompt: string;
    discardAndLoad: string;
    cancel: string;
    load: string;
    keepCopy: string;
  };
  exportMenu: {
    export: string;
    partsList: string;
    pinTable: string;
    diagramPng: string;
    diagramSvg: string;
    summary: string;
    backup: string;
  };
  designs: {
    title: string;
    newName: string;
    openMark: string;
    open(name: string): string;
    rename(name: string): string;
    delete(name: string): string;
    openBtn: string;
    renameBtn: string;
    deleteBtn: string;
    confirmGroup: string;
    confirmDelete(name: string): string;
    cancel: string;
    newDesign: string;
    importJson: string;
    close: string;
  };
  banner: { viewing: string; makeCopy: string };
  notice: { dismiss: string; copyThisLink: string; close: string };
  /** The suffix of a copy's name, and how it is joined to the name. */
  copySuffix: string;
  tutorial: {
    region: string;
    close: string;
    offer: string;
    start: string;
    noThanks: string;
    step(n: number, total: number): string;
    next: string;
    finish: string;
    skip: string;
  };
  hint: {
    details: string;
    cancel: string;
    dismiss: string;
    cancelWire: string;
    cancelCable: string;
  };
}

const en: UiMessages = {
  topBar: {
    parts: "Parts",
    designName: "Design name",
    history: "History",
    undo: "Undo",
    undoTitle: "Undo (Ctrl/⌘ Z)",
    redo: "Redo",
    redoTitle: "Redo (Shift Ctrl/⌘ Z)",
    zoom: "Zoom",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    zoomLevel: (p) => `Zoom ${p}%, reset to 100%`,
    resetZoomTitle: "Reset zoom to 100%",
    fit: "Fit to content",
    fitTitle: "Fit the whole design",
    zoomNews: (p) => `Zoom ${p}%`,
    designs: "Designs",
    designsTitle: "Your designs",
    share: "Share",
    shareTitle: "Share a link",
    tutorial: "Tutorial",
    startTutorial: "Start the tutorial",
    language: "Language / 语言",
    more: "More",
    saved: "Saved",
    savedSr: " on this device",
    savedFull: "Saved on this device",
    saving: "Saving…",
    saveError: "Couldn't save",
    readOnlyReason: "Not saved — make your own copy to keep it.",
  },
  conflict: {
    loadGroup: "Load the other tab's version",
    discardPrompt: "Discard your edits here and load the other tab's version?",
    discardAndLoad: "Discard and load",
    cancel: "Cancel",
    load: "Load the other tab's version",
    keepCopy: "Keep mine as a copy",
  },
  exportMenu: {
    export: "Export",
    partsList: "Parts list (CSV)",
    pinTable: "Pin table (CSV)",
    diagramPng: "Diagram (PNG)",
    diagramSvg: "Diagram (SVG)",
    summary: "Printable summary",
    backup: "Design backup (JSON)",
  },
  designs: {
    title: "Designs",
    newName: "New name",
    openMark: " (open)",
    open: (n) => `Open ${n}`,
    rename: (n) => `Rename ${n}`,
    delete: (n) => `Delete ${n}`,
    openBtn: "Open",
    renameBtn: "Rename",
    deleteBtn: "Delete",
    confirmGroup: "Confirm delete",
    confirmDelete: (n) => `Delete "${n}"? This can't be undone.`,
    cancel: "Cancel",
    newDesign: "New design",
    importJson: "Import JSON",
    close: "Close",
  },
  banner: { viewing: "You're viewing a shared design.", makeCopy: "Make my own copy" },
  notice: { dismiss: "Dismiss", copyThisLink: "Copy this link", close: "Close" },
  copySuffix: " (copy)",
  tutorial: {
    region: "Tutorial",
    close: "Close",
    offer: "New to Vizio? Build your first wiring in about 2 minutes.",
    start: "Start",
    noThanks: "No thanks",
    step: (n, total) => `Step ${n} of ${total}`,
    next: "Next",
    finish: "Finish",
    skip: "Skip tutorial",
  },
  hint: {
    details: "Details",
    cancel: "Cancel",
    dismiss: "Dismiss",
    cancelWire: "Cancel wire",
    cancelCable: "Cancel cable",
  },
};

const zh: UiMessages = {
  topBar: {
    parts: "元件",
    designName: "设计名称",
    history: "历史",
    undo: "撤销",
    undoTitle: "撤销（Ctrl/⌘ Z）",
    redo: "重做",
    redoTitle: "重做（Shift Ctrl/⌘ Z）",
    zoom: "缩放",
    zoomOut: "缩小",
    zoomIn: "放大",
    zoomLevel: (p) => `缩放 ${p}%，点击重置为 100%`,
    resetZoomTitle: "将缩放重置为 100%",
    fit: "适应内容",
    fitTitle: "适应整个设计",
    zoomNews: (p) => `缩放 ${p}%`,
    designs: "设计",
    designsTitle: "你的设计",
    share: "分享",
    shareTitle: "分享链接",
    tutorial: "教程",
    startTutorial: "开始教程",
    language: "Language / 语言",
    more: "更多",
    saved: "已保存",
    savedSr: "到这台设备",
    savedFull: "已保存到这台设备",
    saving: "正在保存…",
    saveError: "无法保存",
    readOnlyReason: "未保存——请保存为你自己的副本来保留它。",
  },
  conflict: {
    loadGroup: "加载另一个标签页的版本",
    discardPrompt: "放弃你在这里的修改，并加载另一个标签页的版本吗？",
    discardAndLoad: "放弃并加载",
    cancel: "取消",
    load: "加载另一个标签页的版本",
    keepCopy: "把我的版本保存为副本",
  },
  exportMenu: {
    export: "导出",
    partsList: "元件清单 (CSV)",
    pinTable: "引脚表 (CSV)",
    diagramPng: "接线图 (PNG)",
    diagramSvg: "接线图 (SVG)",
    summary: "可打印摘要",
    backup: "设计备份 (JSON)",
  },
  designs: {
    title: "设计",
    newName: "新名称",
    openMark: "（已打开）",
    open: (n) => `打开 ${n}`,
    rename: (n) => `重命名 ${n}`,
    delete: (n) => `删除 ${n}`,
    openBtn: "打开",
    renameBtn: "重命名",
    deleteBtn: "删除",
    confirmGroup: "确认删除",
    confirmDelete: (n) => `删除“${n}”？此操作无法撤销。`,
    cancel: "取消",
    newDesign: "新建设计",
    importJson: "导入 JSON",
    close: "关闭",
  },
  banner: { viewing: "你正在查看分享的设计。", makeCopy: "保存为我自己的副本" },
  notice: { dismiss: "关闭", copyThisLink: "复制此链接", close: "关闭" },
  copySuffix: "（副本）",
  tutorial: {
    region: "教程",
    close: "关闭",
    offer: "初次使用 Vizio？大约 2 分钟，完成你的第一次接线。",
    start: "开始",
    noThanks: "不用了",
    step: (n, total) => `第 ${n} 步，共 ${total} 步`,
    next: "下一步",
    finish: "完成",
    skip: "跳过教程",
  },
  hint: {
    details: "详情",
    cancel: "取消",
    dismiss: "关闭",
    cancelWire: "取消连接导线",
    cancelCable: "取消连接线缆",
  },
};

export const UI: Record<Lang, UiMessages> = { en, zh };

/** The shell messages for the current language. */
export function useUi(): UiMessages {
  return UI[useLang().lang];
}
