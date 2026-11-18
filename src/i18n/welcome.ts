// The overview page's words (welcome.html, src/welcome/), in both languages.
// The counts it states are read from the app: the number of parts from the
// catalog, and the number of checks is held to the rule list by a test.

import type { Lang } from "./lang";

export type WelcomeCard = { title: string; text: string };

export interface WelcomeMessages {
  docTitle: string;
  pageLabel: string;
  skip: string;
  openEditor: string;
  readGuide: string;
  partsLink: string;
  langSwitch: string;
  title: string;
  lede: string;
  fine: string;
  shotAlt: string;
  shotCaption: string;
  checks: { title: string; lede: string; cards: WelcomeCard[] };
  route: { title: string; steps(parts: number): WelcomeCard[] };
  limits: { title: string; items: string[] };
  close: string;
}

const en: WelcomeMessages = {
  docTitle: "Vizio: wire the robot on screen first",
  pageLabel: "Overview",
  skip: "Skip to the overview",
  openEditor: "Open the editor",
  readGuide: "Read the guide",
  partsLink: "Parts reference",
  langSwitch: "中文",
  title: "Wire the robot on screen before you wire it on the bench.",
  lede: "Vizio is a wiring planner for hobby robot makers. Pick real boards and parts, connect their real pins and cables, and get plain-language warnings when something would go wrong.",
  fine: "Free, with no account. It runs entirely in your browser, on a phone too.",
  shotAlt:
    "Vizio showing the obstacle-avoiding car example: an Arduino Uno wired to an ultrasonic sensor, an L298N motor driver, two gear motors and a battery pack, with its pin table below",
  shotCaption: "The obstacle-avoiding car example. The badge reads “No problems” because every check passes.",
  checks: {
    title: "Twelve live checks",
    lede: "Each warning says what is wrong, why it matters and how to fix it. Warnings never block you from wiring or saving.",
    cards: [
      { title: "Voltage mismatch", text: "A 5 V signal into a pin that only takes 3.3 V." },
      { title: "Missing common ground", text: "Parts that exchange signals but share no ground." },
      { title: "Too much current", text: "More current than a board pin can give." },
      { title: "Motor on a board pin", text: "A motor wired straight to a pin, with no driver between them." },
    ],
  },
  route: {
    title: "From parts to a plan",
    steps: (parts) => [
      { title: "Pick a board and parts", text: `${parts} parts with real pinouts, from an Arduino Uno to an RDK S100.` },
      { title: "Wire real pins", text: "Connect pin to pin, and join sockets such as camera, USB and power with a cable." },
      { title: "Read the warnings", text: "The badge on the diagram counts problems and things to finish as you wire." },
      { title: "Take it to the bench", text: "A pin table, a parts list, pin setup code and a share link." },
    ],
  },
  limits: {
    title: "What it does not do",
    items: [
      "The checks catch common mistakes. They are not a safety guarantee.",
      "Prices in the parts list are approximate.",
      "Designs are stored in this browser. Export a backup of anything you need to keep.",
    ],
  },
  close: "Start with a board, an example or a tutorial.",
};

const zh: WelcomeMessages = {
  docTitle: "Vizio：先在屏幕上接线",
  pageLabel: "概览",
  skip: "跳到概览",
  openEditor: "打开编辑器",
  readGuide: "阅读使用指南",
  partsLink: "零件参考",
  langSwitch: "English",
  title: "先在屏幕上接好线，再到工作台上动手。",
  lede: "Vizio 是给机器人爱好者用的接线规划工具。选择真实的开发板和零件，连接它们真实的引脚和线缆，哪里会出问题，它会用大白话提醒你。",
  fine: "免费，无需账号。完全在浏览器里运行，手机上也能用。",
  shotAlt: "Vizio 中的避障小车示例：Arduino Uno 连接超声波传感器、L298N 电机驱动板、两个减速电机和电池盒，下方是引脚表",
  shotCaption: "避障小车示例。徽标显示“没有问题”，因为所有检查都通过了。",
  checks: {
    title: "十二项实时检查",
    lede: "每条警告都会说明哪里不对、为什么要紧、怎么改。警告不会阻止你接线或保存。",
    cards: [
      { title: "电压不匹配", text: "5 V 信号接到了只能承受 3.3 V 的引脚。" },
      { title: "没有共地", text: "零件之间有信号往来，却没有接到同一个地。" },
      { title: "电流过大", text: "取用的电流超过了开发板引脚的供给能力。" },
      { title: "电机直接接引脚", text: "电机直接接在引脚上，中间没有驱动板。" },
    ],
  },
  route: {
    title: "从零件到方案",
    steps: (parts) => [
      { title: "选择开发板和零件", text: `${parts} 种零件，引脚都是真实的，从 Arduino Uno 到 RDK S100。` },
      { title: "连接真实引脚", text: "引脚对引脚连接；摄像头、USB、电源这类接口用线缆相连。" },
      { title: "阅读警告", text: "接线时，图上的徽标会统计问题和待完成的事项。" },
      { title: "带到工作台", text: "引脚表、零件清单、引脚初始化代码和分享链接。" },
    ],
  },
  limits: {
    title: "它不做什么",
    items: ["这些检查能发现常见错误，但不是安全保证。", "零件清单里的价格是大致价格。", "设计保存在当前浏览器里。需要留存的内容请导出备份。"],
  },
  close: "从一块开发板、一个示例或一个教程开始。",
};

export const WELCOME: Record<Lang, WelcomeMessages> = { en, zh };
