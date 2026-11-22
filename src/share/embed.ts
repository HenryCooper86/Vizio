// The embed view's address and the HTML that frames it. A share link carries
// the whole design after the #; the embed view (embed.html, src/embed/) is a
// read-only picture of the same link, made to sit in another site's page.

import { SHARE_PREFIX } from "./share";

/** The embed view's page, beside the editor. */
export const EMBED_PAGE = "embed.html";

/** The embed view of a share link: the same fragment, on embed.html beside the editor. */
export function embedUrl(shareLink: string): string {
  const link = new URL(shareLink);
  if (!link.hash.startsWith(SHARE_PREFIX)) throw new Error("not a share link");
  const embed = new URL(EMBED_PAGE, link);
  embed.hash = link.hash;
  return embed.href;
}

const escapeAttr = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** An iframe for a page's HTML. `title` (the design's name) is what a screen reader calls the frame. */
export function embedCode(shareLink: string, title: string): string {
  return `<iframe src="${escapeAttr(embedUrl(shareLink))}" title="${escapeAttr(title)}" width="100%" height="480" style="border:1px solid #b4bcd6;border-radius:12px" loading="lazy"></iframe>`;
}
