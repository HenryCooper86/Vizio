// The few words of "Find the fault" that the first load needs: the entries in
// Help and on the start panel, the note that stands in for the warnings while
// a challenge runs, and what the console says in place of a warning's text.
// The rest (the twelve robots' titles, the card, the list) is in
// challenges.ts, which loads only when a challenge is opened.

import type { Lang } from "./lang";

export interface ChallengeLead {
  /** Help's heading over the list's entry, and the start panel's button. */
  heading: string;
  helpTitle: string;
  helpLine(count: number): string;
  startButton: string;
  /** In the warnings panel's place while a challenge hides the warnings. */
  hiddenNote: string;
  /** Finishes the console's "Not simulated: …" when the reason would be a warning. */
  reasonHidden: string;
  /** In the assistant's composer's place: it reads the checks, so it waits while they are hidden. */
  assistantOff: string;
  /** A challenge link would not open: this browser will not keep what a run needs to remember. */
  noStorage: string;
  /** The Export menu's entry that makes a challenge link from the open design. */
  shareMenu: string;
}

export const CHALLENGE_LEAD: Record<Lang, ChallengeLead> = {
  en: {
    heading: "Challenges",
    helpTitle: "Find the fault",
    helpLine: (n) => `${n} small robots, each wired with one fault. Find it and fix it.`,
    startButton: "Find the fault",
    hiddenNote: "Warnings are hidden for this challenge.",
    reasonHidden: "the challenge hides the reason",
    assistantOff: "The assistant reads the checks, so it waits while a challenge hides them. Take the second hint or stop the challenge to use it.",
    noStorage: "This browser will not let Vizio keep a challenge, so it cannot start one.",
    shareMenu: "Share as a challenge…",
  },
  zh: {
    heading: "挑战",
    helpTitle: "找出故障",
    helpLine: (n) => `${n} 个小机器人，每个都有一处接线故障。找出来并修好。`,
    startButton: "找出故障",
    hiddenNote: "本次挑战中，警告已隐藏。",
    reasonHidden: "挑战中不显示原因",
    assistantOff: "助手会读取检查结果，所以在挑战隐藏警告期间它会暂停。要使用它，请查看第二条提示或停止挑战。",
    noStorage: "此浏览器不允许 Vizio 保存挑战，因此无法开始。",
    shareMenu: "分享为挑战…",
  },
};
