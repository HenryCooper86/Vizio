// The guide's light markup (src/i18n/guide.ts): [[name]] is a control or a
// message named as the app shows it, {{key}} a key to press. Everything else
// is plain text; nothing here is ever HTML.

import { Fragment } from "react";

const MARK = /\[\[(.+?)\]\]|\{\{(.+?)\}\}/g;

export function Rich({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(MARK)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(m[1] !== undefined ? <span className="guide-ui">{m[1]}</span> : <kbd>{m[2]}</kbd>);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return (
    <>
      {out.map((node, i) => (
        <Fragment key={i}>{node}</Fragment>
      ))}
    </>
  );
}
