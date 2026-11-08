// A safe renderer for model text: a small subset built as React elements.
// Nothing here is HTML; links and images stay plain text.

import type { ReactNode } from "react";

type Block =
  | { t: "p"; text: string }
  | { t: "code"; text: string }
  | { t: "ul" | "ol"; items: string[] };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ t: "p", text: para.join("\n") });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) {
      flush();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i]!)) body.push(lines[i++]!);
      out.push({ t: "code", text: body.join("\n") });
      continue;
    }
    const b = BULLET.exec(line);
    const n = b ? null : NUMBER.exec(line);
    if (b || n) {
      flush();
      const t = b ? "ul" : "ol";
      const last = out[out.length - 1];
      const m = (b ?? n)![1]!;
      if (last && last.t === t) last.items.push(m);
      else out.push({ t, items: [m] });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    para.push(line);
  }
  flush();
  return out;
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  let k = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] !== undefined ? <strong key={k++}>{m[1]}</strong> : <code key={k++}>{m[2]}</code>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Answer({ text }: { text: string }) {
  return (
    <div className="answer">
      {parseBlocks(text).map((b, i) => {
        if (b.t === "p") return <p key={i}>{inline(b.text)}</p>;
        if (b.t === "code")
          return (
            <pre key={i}>
              <code>{b.text}</code>
            </pre>
          );
        const Tag = b.t;
        return (
          <Tag key={i}>
            {b.items.map((it, j) => (
              <li key={j}>{inline(it)}</li>
            ))}
          </Tag>
        );
      })}
    </div>
  );
}
