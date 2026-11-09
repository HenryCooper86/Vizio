// Tokens for the console's tiny Python subset. A line the evaluator knows is
// valid Python but does not run (def, if, for, **, f-strings...) raises
// `PyRefusal`; a line that is not Python at all raises a `SyntaxError`.

export type Tok =
  | { t: "num"; v: number; float: boolean }
  | { t: "str"; v: string; bytes: boolean }
  | { t: "name"; v: string }
  | { t: "op"; v: string }
  | { t: "end" };

/** A Python error, printed as `Type: message`. */
export class PyError extends Error {
  constructor(
    public readonly pyType: string,
    message: string,
  ) {
    super(message);
  }
}

/** Valid Python that this console does not run. */
export class PyRefusal extends Error {}

export const KEYWORDS = new Set([
  "def", "class", "if", "elif", "else", "for", "while", "try", "except", "finally", "with", "return", "raise",
  "assert", "del", "global", "nonlocal", "lambda", "yield", "async", "await", "break", "continue",
  "and", "or", "not", "in", "is", "as",
]);

const TWO = new Set(["==", "!=", "<=", ">=", "//"]);
const ONE = new Set(["+", "-", "*", "/", "%", "<", ">", "=", "(", ")", "[", "]", ",", ".", ";"]);
// Operators and punctuation that are Python but not part of this subset.
const UNSUPPORTED = new Set([
  "**", "<<", ">>", "+=", "-=", "*=", "/=", "%=", "//=", "&=", "|=", "^=", "->", ":=", "&", "|", "^", "~", "@", "{", "}", ":",
]);

const ESC: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', "0": "\0" };

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = src.length;
  if (/^[ \t]/.test(src) && src.trim() !== "" && !src.trim().startsWith("#"))
    throw new PyError("IndentationError", "unexpected indent");
  while (i < n) {
    const ch = src[i];
    if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
      continue;
    }
    if (ch === "#") break;
    // string, maybe with a prefix
    const prefix = /^[A-Za-z]{1,2}(?=["'])/.exec(src.slice(i))?.[0];
    if (prefix !== undefined || ch === '"' || ch === "'") {
      const pre = (prefix ?? "").toLowerCase();
      if (pre && !["b", "r", "u", "br", "rb"].includes(pre)) throw new PyRefusal();
      i += prefix?.length ?? 0;
      const q = src[i];
      if (src.startsWith(q.repeat(3), i)) throw new PyRefusal();
      i++;
      let s = "";
      let closed = false;
      while (i < n) {
        const c = src[i];
        if (c === q) {
          closed = true;
          i++;
          break;
        }
        if (c === "\\" && !pre.includes("r")) {
          const d = src[i + 1];
          if (d === "x" && /^[0-9a-fA-F]{2}$/.test(src.slice(i + 2, i + 4))) {
            s += String.fromCharCode(parseInt(src.slice(i + 2, i + 4), 16));
            i += 4;
          } else if (d !== undefined && d in ESC) {
            s += ESC[d];
            i += 2;
          } else {
            s += c;
            i++;
          }
          continue;
        }
        s += c;
        i++;
      }
      if (!closed) throw new PyError("SyntaxError", "unterminated string literal");
      out.push({ t: "str", v: s, bytes: pre.includes("b") });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m =
        /^0[xX][0-9a-fA-F_]+/.exec(src.slice(i)) ??
        /^0[bB][01_]+/.exec(src.slice(i)) ??
        /^(?:[0-9][0-9_]*)?\.?[0-9_]*(?:[eE][+-]?[0-9]+)?/.exec(src.slice(i));
      const text = m![0];
      i += text.length;
      const clean = text.replace(/_/g, "");
      if (/^0[bB]/.test(clean)) out.push({ t: "num", v: parseInt(clean.slice(2), 2), float: false });
      else if (/^0[xX]/.test(clean)) out.push({ t: "num", v: parseInt(clean.slice(2), 16), float: false });
      else {
        const isFloat = /[.eE]/.test(clean);
        out.push({ t: "num", v: Number(clean), float: isFloat });
      }
      if (/[A-Za-z_]/.test(src[i] ?? "")) throw new PyError("SyntaxError", "invalid syntax");
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: "name", v: m[0] });
      i += m[0].length;
      continue;
    }
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (three === "//=" || three === "**=" || three === ">>=" || three === "<<=") throw new PyRefusal();
    if (UNSUPPORTED.has(two)) throw new PyRefusal();
    if (TWO.has(two)) {
      out.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if (UNSUPPORTED.has(ch)) throw new PyRefusal();
    if (ONE.has(ch)) {
      out.push({ t: "op", v: ch });
      i++;
      continue;
    }
    throw new PyError("SyntaxError", "invalid syntax");
  }
  out.push({ t: "end" });
  return out;
}
