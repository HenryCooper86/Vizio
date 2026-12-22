// What stands in the place of a piece of the page that didn't load or stopped
// working (src/ui/Loaded.tsx), in both languages.

import type { Lang } from "./lang";

export interface LoadedMessages {
  loading: string;
  /** One piece failed: the rest of the page still works. */
  piece: string;
  /** The whole page failed. */
  page: string;
  reload: string;
}

export const LOADED: Record<Lang, LoadedMessages> = {
  en: {
    loading: "Loading…",
    piece: "This part of Vizio didn't load or stopped working. The rest still works. Check your connection, then reload the page to try again.",
    page: "Vizio stopped working. Designs already saved in this browser are still there. Reload the page to carry on.",
    reload: "Reload the page",
  },
  zh: {
    loading: "正在加载…",
    piece: "这一部分没有加载成功，或者停止了工作。其他部分仍可使用。请检查网络连接，然后重新加载页面再试。",
    page: "页面停止了工作。已保存在此浏览器中的设计仍然保留。请重新加载页面以继续。",
    reload: "重新加载页面",
  },
};
