// Test helpers for the KiCad export: an s-expression reader (for the
// schematic Vizio writes and the netlist kicad-cli writes) and the
// connectivity a schematic's labels make, read back from the file alone.

export type SExpr = string | { q: string } | SExpr[];

/** Reads one s-expression. Throws on anything unbalanced or unterminated. */
export function parseSexpr(text: string): SExpr[] {
  let i = 0;
  const skip = () => {
    while (i < text.length && /\s/.test(text[i])) i++;
  };
  const read = (): SExpr => {
    skip();
    const c = text[i];
    if (c === undefined) throw new Error("unexpected end");
    if (c === "(") {
      i++;
      const out: SExpr[] = [];
      for (;;) {
        skip();
        if (i >= text.length) throw new Error("unclosed list");
        if (text[i] === ")") {
          i++;
          return out;
        }
        out.push(read());
      }
    }
    if (c === ")") throw new Error(`stray ) at ${i}`);
    if (c === '"') {
      i++;
      let s = "";
      for (;;) {
        if (i >= text.length) throw new Error("unterminated string");
        const ch = text[i++];
        if (ch === '"') return { q: s };
        if (ch === "\n") throw new Error("raw line break in a string");
        if (ch === "\\") {
          const e = text[i++];
          s += e === "n" ? "\n" : e === "t" ? "\t" : e === "r" ? "\r" : e;
        } else s += ch;
      }
    }
    let atom = "";
    while (i < text.length && !/[\s()"]/.test(text[i])) atom += text[i++];
    return atom;
  };
  const root = read();
  skip();
  if (i !== text.length) throw new Error(`text after the expression at ${i}`);
  if (!Array.isArray(root)) throw new Error("not a list");
  return root;
}

export const str = (x: SExpr | undefined): string => (x === undefined ? "" : typeof x === "string" ? x : Array.isArray(x) ? "" : x.q);
export const head = (x: SExpr): string => (Array.isArray(x) ? str(x[0]) : "");
/** The child lists of `x` with this head. */
export const kids = (x: SExpr[], h: string): SExpr[][] => x.filter((k): k is SExpr[] => Array.isArray(k) && head(k) === h);
export const kid = (x: SExpr[], h: string): SExpr[] | undefined => kids(x, h)[0];

/** Every list anywhere under `x` with this head. */
export function deep(x: SExpr[], h: string, out: SExpr[][] = []): SExpr[][] {
  for (const k of x)
    if (Array.isArray(k)) {
      if (head(k) === h) out.push(k);
      deep(k, h, out);
    }
  return out;
}

const key = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;

export type SheetPin = { ref: string; part: string; pin: string; x: number; y: number };

/** Every placed pin's connectable end, from the file's own symbols (rotation 0 only, as Vizio writes them). */
export function sheetPins(sch: SExpr[]): SheetPin[] {
  const libs = new Map<string, { pin: string; x: number; y: number }[]>();
  for (const sym of kids(kid(sch, "lib_symbols") ?? [], "symbol")) {
    const pins = deep(sym, "pin").map((p) => {
      const a = kid(p, "at")!;
      return { pin: str(kid(p, "number")![1]), x: Number(a[1]), y: Number(a[2]) };
    });
    libs.set(str(sym[1]), pins);
  }
  const out: SheetPin[] = [];
  for (const s of kids(sch, "symbol")) {
    const lib = str(kid(s, "lib_id")![1]);
    const a = kid(s, "at")!;
    const props = new Map(kids(s, "property").map((p) => [str(p[1]), str(p[2])]));
    for (const p of libs.get(lib) ?? [])
      out.push({
        ref: props.get("Reference")!,
        part: props.get("Vizio id") ?? "",
        pin: p.pin,
        x: Number(a[1]) + p.x,
        y: Number(a[2]) - p.y,
      });
  }
  return out;
}

/**
 * The nets the file's labels make: pins under a label of one name, as sorted
 * "REF:pin" lists, by label name. Throws when a label touches no pin or two
 * pins share an end.
 */
export function labelNets(sch: SExpr[]): Map<string, string[]> {
  const at = new Map<string, SheetPin>();
  for (const p of sheetPins(sch)) {
    const k = key(p.x, p.y);
    if (at.has(k)) throw new Error(`two pins at ${k}: ${at.get(k)!.ref}:${at.get(k)!.pin} and ${p.ref}:${p.pin}`);
    at.set(k, p);
  }
  const nets = new Map<string, string[]>();
  for (const l of kids(sch, "label")) {
    const a = kid(l, "at")!;
    const p = at.get(key(Number(a[1]), Number(a[2])));
    if (!p) throw new Error(`label ${str(l[1])} touches no pin`);
    const list = nets.get(str(l[1])) ?? [];
    list.push(`${p.ref}:${p.pin}`);
    nets.set(str(l[1]), list);
  }
  for (const l of nets.values()) l.sort();
  return nets;
}

/** The nets of a KiCad netlist (kicadsexpr), as sorted "REF:pin" lists by net name, leaving out KiCad's unconnected pins. */
export function netlistNets(text: string): Map<string, string[]> {
  const root = parseSexpr(text);
  const out = new Map<string, string[]>();
  for (const net of kids(kid(root, "nets") ?? [], "net")) {
    const name = str(kid(net, "name")?.[1]);
    if (name.startsWith("unconnected-")) continue;
    const pins = kids(net, "node").map((n) => `${str(kid(n, "ref")![1])}:${str(kid(n, "pin")![1])}`);
    out.set(name.replace(/^\//, ""), pins.sort());
  }
  return out;
}
