// Text for the links that open a GitHub issue (R185, src/feedback/links.ts).

import type { Lang } from "./lang";

export type FeedbackMessages = {
  /** In Help: the entry and its line. */
  title: string;
  line: string;
  /** On a part's card, its parts reference entry and its wiring guides. */
  wrongPart: string;
  /** The link's accessible name where many parts share a page. */
  wrongPartNamed(part: string): string;
  /** On a wiring guide that has no tested record: opens the tested-guide form. */
  builtIt: string;
};

const en: FeedbackMessages = {
  title: "Send feedback",
  line: "Report a bug, ask a question or suggest a part. Opens GitHub, where you need an account; your design is not sent.",
  wrongPart: "Report a wrong pin or figure",
  wrongPartNamed: (part) => `Report a wrong pin or figure: ${part} (opens GitHub)`,
  builtIt: "Built it? Tell us how it went",
};

const zh: FeedbackMessages = {
  title: "发送反馈",
  line: "报告问题、提问或建议新元件。会打开 GitHub（需要账号），不会发送你的设计。",
  wrongPart: "报告错误的引脚或数据",
  wrongPartNamed: (part) => `报告错误的引脚或数据：${part}（打开 GitHub）`,
  builtIt: "你接过它吗？告诉我们结果如何",
};

export const FEEDBACK: Record<Lang, FeedbackMessages> = { en, zh };
