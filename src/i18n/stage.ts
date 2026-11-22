// The workspace's view modes (rulings R174), in both languages: hiding the
// parts library, full screen, the presentation view and the tab recorder.

import type { Lang } from "./lang";

export interface StageMessages {
  /** The group of the three buttons beside the zoom controls. */
  tools: string;
  library: {
    /** The button in the library's title row. */
    hide: string;
    /** The Parts button's tooltip while the library is hidden. */
    show: string;
  };
  /** The guide's and the parts reference's "On this page" list (a wide window). */
  pageNav: {
    hide: string;
    show: string;
  };
  fullscreen: {
    enter: string;
    exit: string;
  };
  present: {
    /** The button that starts it, and its tooltip. */
    start: string;
    startTitle: string;
    /** The floating bar's accessible name. */
    region: string;
    exit: string;
    exitTitle: string;
    previous: string;
    next: string;
    /** The first stop: the whole design, nothing picked. */
    overview: string;
    /** A part's stop: its place among the parts, and its name. */
    step(n: number, total: number, name: string): string;
    /** The place alone, as the bar shows it. */
    count(n: number, total: number): string;
    pointer: string;
    pointerTitle: string;
    copyLink: string;
    copyLinkTitle: string;
    linkCopied: string;
    /** Shown in a field when the clipboard can't be written. */
    linkManual: string;
    /** Said once as the view opens. */
    started: string;
    ended: string;
    /** The keys, under the bar for the first seconds. */
    hint: string;
  };
  record: {
    start: string;
    startTitle: string;
    title: string;
    intro: string;
    privacy: string;
    mic: string;
    withPresent: string;
    begin: string;
    cancel: string;
    limit(minutes: number): string;
    unsupported: string;
    asking: string;
    /** The running clock's name for screen readers, and the button that ends it. */
    recording(time: string): string;
    stop: string;
    stopTitle: string;
    /** The browser's request was closed or refused. */
    denied: string;
    micDenied: string;
    failed: string;
    doneTitle: string;
    details(time: string, size: string): string;
    save: string;
    share: string;
    shareFailed: string;
    again: string;
    discard: string;
    /** Said when the recording has stopped and its dialog opens. */
    stopped: string;
  };
}

const en: StageMessages = {
  tools: "View modes",
  library: {
    hide: "Hide the parts library",
    show: "Show the parts library",
  },
  pageNav: {
    hide: "Hide this list",
    show: "Show the list of sections",
  },
  fullscreen: {
    enter: "Full screen",
    exit: "Leave full screen",
  },
  present: {
    start: "Present",
    startTitle: "Show only the diagram, for a talk, a class or a screen share",
    region: "Presentation",
    exit: "End",
    exitTitle: "End the presentation (Esc)",
    previous: "Previous part",
    next: "Next part",
    overview: "Whole design",
    step: (n, total, name) => `Part ${n} of ${total}: ${name}`,
    count: (n, total) => `${n} / ${total}`,
    pointer: "Pointer",
    pointerTitle: "A bright pointer that follows the mouse and rings where you click",
    copyLink: "Copy presentation link",
    copyLinkTitle: "Copy a link that opens this design straight in the presentation view",
    linkCopied: "Presentation link copied",
    linkManual: "Copy this presentation link:",
    started: "Presentation view. The design can't be changed here.",
    ended: "Presentation ended.",
    hint: "← → step through the parts · Esc ends",
  },
  record: {
    start: "Record",
    startTitle: "Record this tab as a video",
    title: "Record a video",
    intro:
      "Vizio records this tab while you work in it: the diagram, the console, the 3D view. Your browser asks what to share next; choose this tab.",
    privacy: "The video is made in this browser and stays here until you save or share it. Nothing is uploaded.",
    mic: "Record my microphone too",
    withPresent: "Start in the presentation view",
    begin: "Start recording",
    cancel: "Cancel",
    limit: (minutes) => `A recording stops by itself after ${minutes} minutes.`,
    unsupported: "This browser can't record its own tab. Chrome, Edge or Firefox on a computer can.",
    asking: "Waiting for your browser…",
    recording: (time) => `Recording, ${time}`,
    stop: "Stop",
    stopTitle: "Stop recording",
    denied: "Nothing was recorded: the browser's request was closed or refused.",
    micDenied: "The microphone couldn't be used, so this video has no voice.",
    failed: "This browser couldn't make the recording.",
    doneTitle: "Your recording",
    details: (time, size) => `${time} · ${size}`,
    save: "Save video",
    share: "Share…",
    shareFailed: "The video couldn't be shared from here. Save it and send the file instead.",
    again: "Record again",
    discard: "Discard",
    stopped: "Recording stopped.",
  },
};

const zh: StageMessages = {
  tools: "视图模式",
  library: {
    hide: "隐藏元件库",
    show: "显示元件库",
  },
  pageNav: {
    hide: "隐藏这个列表",
    show: "显示章节列表",
  },
  fullscreen: {
    enter: "全屏",
    exit: "退出全屏",
  },
  present: {
    start: "演示",
    startTitle: "只显示接线图，适合讲解、上课或共享屏幕",
    region: "演示",
    exit: "结束",
    exitTitle: "结束演示（按退出键）",
    previous: "上一个元件",
    next: "下一个元件",
    overview: "整个设计",
    step: (n, total, name) => `第 ${n} 个元件，共 ${total} 个：${name}`,
    count: (n, total) => `${n} / ${total}`,
    pointer: "指示光标",
    pointerTitle: "一个跟随鼠标的醒目光点，点击处会出现光圈",
    copyLink: "复制演示链接",
    copyLinkTitle: "复制一个链接，打开后直接以演示视图显示这个设计",
    linkCopied: "演示链接已复制",
    linkManual: "请复制这个演示链接：",
    started: "演示视图。在这里不能修改设计。",
    ended: "演示已结束。",
    hint: "← → 逐个查看元件 · 按退出键结束",
  },
  record: {
    start: "录制",
    startTitle: "把这个标签页录制成视频",
    title: "录制视频",
    intro: "Vizio 会在你操作时录制这个标签页：接线图、控制台和 3D 视图。接下来浏览器会询问要共享的内容，请选择这个标签页。",
    privacy: "视频在这个浏览器里生成，在你保存或分享之前只留在这里，不会上传任何内容。",
    mic: "同时录制我的麦克风",
    withPresent: "以演示视图开始",
    begin: "开始录制",
    cancel: "取消",
    limit: (minutes) => `录制满 ${minutes} 分钟会自动停止。`,
    unsupported: "这个浏览器无法录制自己的标签页。电脑上的 Chrome、Edge 或 Firefox 可以。",
    asking: "正在等待浏览器…",
    recording: (time) => `正在录制，${time}`,
    stop: "停止",
    stopTitle: "停止录制",
    denied: "没有录到内容：浏览器的请求被关闭或拒绝了。",
    micDenied: "无法使用麦克风，所以这段视频没有人声。",
    failed: "这个浏览器无法完成录制。",
    doneTitle: "你的录像",
    details: (time, size) => `${time} · ${size}`,
    save: "保存视频",
    share: "分享…",
    shareFailed: "无法从这里分享视频。请先保存，再发送文件。",
    again: "重新录制",
    discard: "丢弃",
    stopped: "录制已停止。",
  },
};

export const STAGE: Record<Lang, StageMessages> = { en, zh };
