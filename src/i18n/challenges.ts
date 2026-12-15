// "Find the fault": the twelve robots' titles and briefs, the check names
// the first hint gives, and the words of the list and the card. A brief
// describes the robot and never names the fault. Part names and check names
// come in as parameters; Chinese never goes through the English grammar
// helpers (terms per GLOSSARY.md).

import type { RuleId } from "../checks/types";
import type { ChallengeId } from "../challenges/ids";
import type { Lang } from "./lang";

export interface ChallengeMessages {
  challenges: Record<ChallengeId, { title: string; brief: string }>;
  /** The check's name, as the user guide has it (a test holds the two together). */
  checks: Record<RuleId, string>;
  dialog: {
    title: string;
    close: string;
    lead: string;
    list: string;
    /** The button that starts one: its accessible name. */
    start(title: string): string;
    /** On the entry of the challenge the open design is. */
    running: string;
    /** On a finished challenge's entry: with how many hints. */
    done(hints: number): string;
    /** The count of challenges done. */
    progress(done: number, total: number): string;
    /** This browser would not keep what a challenge needs to remember. */
    noStorage: string;
  };
  card: {
    region: string;
    step(n: number, total: number): string;
    fault: string;
    /** The button for the first, then the second hint. */
    hintOne: string;
    hintTwo: string;
    /** The first hint: the check that finds it. */
    checkIs(name: string): string;
    /** Over the app's own warning, the second hint. */
    warningIs: string;
    fixLabel: string;
    check: string;
    /** After a check with something still wrong. */
    notYet: string;
    /** After a check with the faults gone but parts gone too; `names` are the part names. */
    missing(names: string[]): string;
    solved: string;
    hintsUsed(n: number): string;
    next: string;
    finish: string;
    stop: string;
    close: string;
    showText: string;
    hideText: string;
    /** Over the title of a challenge that came from a link. */
    shared: string;
    /** The button for the second hint of such a challenge. */
    hintMore: string;
    /** The first hint: what its author wrote. */
    authorHint(text: string): string;
    /** The second hint: the part(s) the first warning is about; `names` are part names. */
    partsAre(names: string[]): string;
    /** The same when the warning names no part. */
    partsNone: string;
  };
  /** The dialog that turns the open design into a challenge link. */
  share: {
    title: string;
    close: string;
    lead: string;
    titleLabel: string;
    hintLabel: string;
    hintNote: string;
    make: string;
    /** After the link is copied. */
    copied: string;
    /** When the browser would not copy it: over the box the link is in. */
    copyThis: string;
    /** What the link holds and what it hides. */
    holds: string;
    failed: string;
    tooLong: string;
  };
}

const en: ChallengeMessages = {
  challenges: {
    ping: { title: "Ping", brief: "An Uno that measures distance with an ultrasonic sensor." },
    "double-echo": { title: "Front and back", brief: "An Uno with an ultrasonic sensor at the front and another at the back." },
    "two-motors": { title: "Two gear motors", brief: "An Uno turns two gear motors through a motor driver, all on a battery pack." },
    "bump-button": { title: "Bump button", brief: "An Uno that sounds a buzzer when a push button is pressed." },
    "separate-batteries": { title: "Own battery", brief: "An Uno on USB tells a motor driver, which has its own battery pack, which way to turn two motors." },
    "nine-volts": { title: "Battery sonar", brief: "An Uno that runs from a 9 V battery pack and reads a distance sensor." },
    "bumper-switch": { title: "Bumper", brief: "An Uno that reads a limit switch fitted as a bumper." },
    "small-flight-battery": { title: "Pocket car", brief: "A two-motor car that runs from a small 2S LiPo." },
    "full-speed": { title: "Speed control", brief: "An Uno that should set two motors' speeds with PWM through an L298N." },
    "esp-motor-driver": { title: "ESP32 car", brief: "An ESP32 that drives two motors through a TB6612FNG, from a LiPo." },
    gripper: { title: "Gripper", brief: "An Uno that opens and closes a gripper with one servo." },
    "camera-cable": { title: "Eyes for the X3", brief: "A Raspberry Pi camera on an RDK X3 board." },
  },
  checks: {
    "motor-on-pin": "Motor on a pin",
    "voltage-mismatch": "Signal voltage",
    "power-wrong-place": "Power in the wrong place",
    "too-much-current": "Too much current",
    "missing-ground": "Missing ground",
    "outputs-fighting": "Outputs fighting",
    unfinished: "Unfinished part",
    "pin-capability": "Wrong kind of pin",
    "plug-fit": "Plug doesn't fit",
    "short-runtime": "Short battery life",
    "switch-same-side": "Switch wired on one side",
    "switch-short": "Switch would short",
  },
  dialog: {
    title: "Find the fault",
    close: "Close challenges",
    lead: "Each robot is wired with one fault. Warnings stay hidden while you look. Find it, fix it, then check your wiring.",
    list: "Challenges, easiest first",
    start: (title) => `Start ${title}`,
    running: "In progress",
    done: (hints) => (hints === 0 ? "Done, no hints" : `Done, ${hints} ${hints === 1 ? "hint" : "hints"}`),
    progress: (done, total) => `${done} of ${total} done`,
    noStorage: "This browser will not let Vizio keep a challenge, so it cannot start one.",
  },
  card: {
    region: "Challenge",
    step: (n, total) => `Challenge ${n} of ${total}`,
    fault: "This robot has one fault. Find it and fix it.",
    hintOne: "Hint",
    hintTwo: "Show the warning",
    checkIs: (name) => `The check that catches it is “${name}”.`,
    warningIs: "The app's own warning:",
    fixLabel: "Fix: ",
    check: "Check my wiring",
    notYet: "Not fixed yet. Something is still wrong.",
    missing: (names) => `Not fixed yet. A part the robot started with is gone: ${names.join(", ")}. Put it back.`,
    solved: "Fixed. This robot has no fault left.",
    hintsUsed: (n) => (n === 0 ? "No hints used." : `${n} ${n === 1 ? "hint" : "hints"} used.`),
    next: "More challenges",
    finish: "Done",
    stop: "Stop the challenge",
    close: "Close the challenge card",
    showText: "Show the challenge",
    hideText: "Hide the challenge",
    shared: "A challenge from a link",
    hintMore: "Another hint",
    authorHint: (text) => `Hint from its author: ${text}`,
    partsAre: (names) => `The first warning is about: ${names.join(", ")}.`,
    partsNone: "The first warning is not about one part, but about the wiring as a whole.",
  },
  share: {
    title: "Share as a challenge",
    close: "Close",
    lead: "Turn this design into a “Find the fault” challenge. Whoever opens the link gets their own copy to mend.",
    titleLabel: "Title",
    hintLabel: "Hint (optional)",
    hintNote: "Shown when they ask for a hint.",
    make: "Copy the challenge link",
    copied: "Link copied.",
    copyThis: "Copy this link",
    holds: "The link holds the whole design, with its warnings, and the warnings stay hidden for whoever opens it until they ask for them.",
    failed: "The link could not be made.",
    tooLong: "This design is too big to share as a link.",
  },
};

const zh: ChallengeMessages = {
  challenges: {
    ping: { title: "测距", brief: "一块 Uno 用超声波传感器测量距离。" },
    "double-echo": { title: "前后各一", brief: "一块 Uno，前面装一个超声波传感器，后面再装一个。" },
    "two-motors": { title: "两台减速电机", brief: "一块 Uno 通过电机驱动板转动两台减速电机，全部由一个电池盒供电。" },
    "bump-button": { title: "碰撞按钮", brief: "按下按钮时，Uno 让蜂鸣器响起来。" },
    "separate-batteries": { title: "自带电池", brief: "用 USB 供电的 Uno 告诉一块自带电池盒的电机驱动板，让两台电机往哪个方向转。" },
    "nine-volts": { title: "电池测距", brief: "一块由 9 V 电池盒供电的 Uno，读取一个距离传感器。" },
    "bumper-switch": { title: "保险杠", brief: "一块 Uno 读取装作保险杠的限位开关。" },
    "small-flight-battery": { title: "迷你小车", brief: "一辆双电机小车，用一块小容量的 2S 锂电池供电。" },
    "full-speed": { title: "调速", brief: "一块 Uno 应该通过 L298N 用 PWM 调节两台电机的速度。" },
    "esp-motor-driver": { title: "ESP32 小车", brief: "一块 ESP32 通过 TB6612FNG 驱动两台电机，由锂电池供电。" },
    gripper: { title: "夹爪", brief: "一块 Uno 用一个舵机张开和合上夹爪。" },
    "camera-cable": { title: "给 X3 装眼睛", brief: "一个树莓派摄像头接在 RDK X3 主板上。" },
  },
  checks: {
    "motor-on-pin": "电机接在引脚上",
    "voltage-mismatch": "信号电压",
    "power-wrong-place": "电源接错地方",
    "too-much-current": "电流过大",
    "missing-ground": "缺少共地",
    "outputs-fighting": "输出互相冲突",
    unfinished: "元件未接完",
    "pin-capability": "引脚类型不对",
    "plug-fit": "插头不匹配",
    "short-runtime": "电池续航太短",
    "switch-same-side": "开关只接了一侧",
    "switch-short": "开关会造成短路",
  },
  dialog: {
    title: "找出故障",
    close: "关闭挑战",
    lead: "每个机器人都有一处接线故障。查找时警告会隐藏。找出故障、修好，再检查接线。",
    list: "挑战，由易到难",
    start: (title) => `开始“${title}”`,
    running: "进行中",
    done: (hints) => (hints === 0 ? "已完成，未用提示" : `已完成，用了 ${hints} 次提示`),
    progress: (done, total) => `已完成 ${done} / ${total}`,
    noStorage: "此浏览器不允许 Vizio 保存挑战，因此无法开始。",
  },
  card: {
    region: "挑战",
    step: (n, total) => `第 ${n} 个挑战，共 ${total} 个`,
    fault: "这个机器人有一处故障。找出来并修好。",
    hintOne: "提示",
    hintTwo: "显示警告",
    checkIs: (name) => `能发现它的检查是“${name}”。`,
    warningIs: "应用自己的警告：",
    fixLabel: "修复：",
    check: "检查我的接线",
    notYet: "还没修好。仍有问题。",
    missing: (names) => `还没修好。机器人原有的元件少了：${names.join("、")}。请放回去。`,
    solved: "已修好。这个机器人没有故障了。",
    hintsUsed: (n) => (n === 0 ? "没有用提示。" : `用了 ${n} 次提示。`),
    next: "更多挑战",
    finish: "完成",
    stop: "停止挑战",
    close: "关闭挑战卡片",
    showText: "显示挑战",
    hideText: "隐藏挑战",
    shared: "来自链接的挑战",
    hintMore: "再来一条提示",
    authorHint: (text) => `出题人的提示：${text}`,
    partsAre: (names) => `第一条警告涉及：${names.join("、")}。`,
    partsNone: "第一条警告不针对某个元件，而是针对整体接线。",
  },
  share: {
    title: "分享为挑战",
    close: "关闭",
    lead: "把这个设计变成一个“找出故障”挑战。打开链接的人会得到自己的副本来修。",
    titleLabel: "标题",
    hintLabel: "提示（可选）",
    hintNote: "对方要提示时显示。",
    make: "复制挑战链接",
    copied: "链接已复制。",
    copyThis: "请复制这个链接",
    holds: "链接包含整个设计及其警告；对方打开后，警告会一直隐藏，直到他们要求显示。",
    failed: "无法生成链接。",
    tooLong: "这个设计太大，无法分享为链接。",
  },
};

export const CHALLENGE_TEXT: Record<Lang, ChallengeMessages> = { en, zh };

export const challengeText = (lang: Lang): ChallengeMessages => CHALLENGE_TEXT[lang];
