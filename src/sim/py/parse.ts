// Parser for one line of the console's Python subset: an import, an
// assignment (names, attributes, unpacking) or an expression. Recursive
// descent; no def/if/for/while (those raise `PyRefusal`).

import { KEYWORDS, PyError, PyRefusal, tokenize, type Tok } from "./tokens";

export type Expr =
  | { k: "num"; v: number; float: boolean }
  | { k: "str"; v: string }
  | { k: "bytes"; v: number[] }
  | { k: "const"; v: boolean | null }
  | { k: "name"; id: string }
  | { k: "attr"; obj: Expr; name: string }
  | { k: "call"; fn: Expr; args: Expr[]; kwargs: [string, Expr][] }
  | { k: "index"; obj: Expr; idx: Expr }
  | { k: "neg"; e: Expr }
  | { k: "pos"; e: Expr }
  | { k: "bin"; op: string; l: Expr; r: Expr }
  | { k: "cmp"; ops: string[]; operands: Expr[] }
  | { k: "list"; items: Expr[] }
  | { k: "tuple"; items: Expr[] };

export type Stmt =
  | { k: "import"; mods: { name: string; as?: string }[] }
  | { k: "from"; mod: string; names: { name: string; as?: string }[] | "*" }
  | { k: "assign"; targets: Expr[]; value: Expr }
  | { k: "expr"; e: Expr }
  | { k: "pass" };

const syntax = (): never => {
  throw new PyError("SyntaxError", "invalid syntax");
};

class Parser {
  private i = 0;
  constructor(private readonly toks: Tok[]) {}
  private peek(): Tok {
    return this.toks[this.i];
  }
  private next(): Tok {
    return this.toks[this.i++];
  }
  private isOp(v: string): boolean {
    const t = this.peek();
    return t.t === "op" && t.v === v;
  }
  private eatOp(v: string): boolean {
    if (this.isOp(v)) {
      this.i++;
      return true;
    }
    return false;
  }
  private expectOp(v: string): void {
    if (!this.eatOp(v)) syntax();
  }
  private name(): string {
    const t = this.next();
    if (t.t !== "name" || KEYWORDS.has(t.v)) return syntax();
    return t.v;
  }
  private dotted(): string {
    let s = this.name();
    while (this.eatOp(".")) s += "." + this.name();
    return s;
  }
  private atEnd(): boolean {
    return this.peek().t === "end";
  }

  statement(): Stmt | null {
    if (this.atEnd()) return null;
    const first = this.peek();
    if (first.t === "name") {
      if (first.v === "import") {
        this.i++;
        const mods: { name: string; as?: string }[] = [];
        do {
          const name = this.dotted();
          let as: string | undefined;
          if (this.peek().t === "name" && (this.peek() as { v: string }).v === "as") {
            this.i++;
            as = this.name();
          }
          mods.push({ name, as });
        } while (this.eatOp(","));
        this.finish();
        return { k: "import", mods };
      }
      if (first.v === "from") {
        this.i++;
        const mod = this.dotted();
        const kw = this.next();
        if (kw.t !== "name" || kw.v !== "import") return syntax();
        if (this.eatOp("*")) {
          this.finish();
          return { k: "from", mod, names: "*" };
        }
        const names: { name: string; as?: string }[] = [];
        const paren = this.eatOp("(");
        do {
          if (paren && this.isOp(")")) break;
          const name = this.name();
          let as: string | undefined;
          if (this.peek().t === "name" && (this.peek() as { v: string }).v === "as") {
            this.i++;
            as = this.name();
          }
          names.push({ name, as });
        } while (this.eatOp(","));
        if (paren) this.expectOp(")");
        this.finish();
        return { k: "from", mod, names };
      }
      if (first.v === "pass") {
        this.i++;
        this.finish();
        return { k: "pass" };
      }
      if (KEYWORDS.has(first.v) && !["not", "lambda"].includes(first.v)) throw new PyRefusal();
      if (first.v === "not" || first.v === "lambda") throw new PyRefusal();
    }
    const exprs = this.exprList();
    if (this.eatOp("=")) {
      const targets: Expr[][] = [exprs];
      let value = this.exprList();
      while (this.eatOp("=")) {
        targets.push(value);
        value = this.exprList();
      }
      this.finish();
      const flat = targets.map((t) => this.target(t));
      return { k: "assign", targets: flat, value: this.join(value) };
    }
    this.finish();
    return { k: "expr", e: this.join(exprs) };
  }

  private join(items: Expr[]): Expr {
    return items.length === 1 ? items[0] : { k: "tuple", items };
  }
  private target(items: Expr[]): Expr {
    for (const it of items) if (it.k !== "name" && it.k !== "attr" && it.k !== "index") syntax();
    return this.join(items);
  }
  private finish(): void {
    if (this.isOp(";")) throw new PyRefusal();
    if (!this.atEnd()) {
      const t = this.peek();
      if (t.t === "name" && KEYWORDS.has(t.v)) throw new PyRefusal();
      syntax();
    }
  }

  /** Comma separated expressions (a bare tuple). */
  private exprList(): Expr[] {
    const items = [this.expr()];
    while (this.eatOp(",")) {
      if (this.atEnd() || this.isOp("=")) break;
      items.push(this.expr());
    }
    return items;
  }

  private expr(): Expr {
    return this.comparison();
  }

  private comparison(): Expr {
    const first = this.additive();
    const ops: string[] = [];
    const operands = [first];
    for (;;) {
      const t = this.peek();
      if (t.t === "op" && ["==", "!=", "<", ">", "<=", ">="].includes(t.v)) {
        this.i++;
        ops.push(t.v);
        operands.push(this.additive());
      } else if (t.t === "name" && ["in", "is", "and", "or", "not", "if", "else", "for"].includes(t.v)) {
        throw new PyRefusal();
      } else break;
    }
    return ops.length ? { k: "cmp", ops, operands } : first;
  }

  private additive(): Expr {
    let l = this.term();
    for (;;) {
      const t = this.peek();
      if (t.t === "op" && (t.v === "+" || t.v === "-")) {
        this.i++;
        l = { k: "bin", op: t.v, l, r: this.term() };
      } else return l;
    }
  }

  private term(): Expr {
    let l = this.unary();
    for (;;) {
      const t = this.peek();
      if (t.t === "op" && ["*", "/", "//", "%"].includes(t.v)) {
        this.i++;
        l = { k: "bin", op: t.v, l, r: this.unary() };
      } else return l;
    }
  }

  private unary(): Expr {
    if (this.eatOp("-")) return { k: "neg", e: this.unary() };
    if (this.eatOp("+")) return { k: "pos", e: this.unary() };
    return this.postfix();
  }

  private postfix(): Expr {
    let e = this.atom();
    for (;;) {
      if (this.eatOp(".")) {
        const t = this.next();
        if (t.t !== "name") return syntax();
        e = { k: "attr", obj: e, name: t.v };
      } else if (this.eatOp("(")) {
        const args: Expr[] = [];
        const kwargs: [string, Expr][] = [];
        while (!this.isOp(")")) {
          const t = this.peek();
          const after = this.toks[this.i + 1];
          if (t.t === "name" && after.t === "op" && after.v === "=" && !KEYWORDS.has(t.v)) {
            this.i += 2;
            kwargs.push([t.v, this.expr()]);
          } else {
            if (kwargs.length) throw new PyError("SyntaxError", "positional argument follows keyword argument");
            if (this.isOp("*")) throw new PyRefusal();
            args.push(this.expr());
          }
          if (!this.eatOp(",")) break;
        }
        this.expectOp(")");
        e = { k: "call", fn: e, args, kwargs };
      } else if (this.eatOp("[")) {
        const idx = this.expr();
        this.expectOp("]");
        e = { k: "index", obj: e, idx };
      } else return e;
    }
  }

  private atom(): Expr {
    const t = this.next();
    switch (t.t) {
      case "num":
        return { k: "num", v: t.v, float: t.float };
      case "str": {
        if (t.bytes) return { k: "bytes", v: [...t.v].map((c) => c.charCodeAt(0) & 0xff) };
        // adjacent string literals join
        let s = t.v;
        while (this.peek().t === "str" && !(this.peek() as { bytes: boolean }).bytes) s += (this.next() as { v: string }).v;
        return { k: "str", v: s };
      }
      case "name":
        if (t.v === "True") return { k: "const", v: true };
        if (t.v === "False") return { k: "const", v: false };
        if (t.v === "None") return { k: "const", v: null };
        if (KEYWORDS.has(t.v)) throw new PyRefusal();
        return { k: "name", id: t.v };
      case "op":
        if (t.v === "(") {
          if (this.eatOp(")")) return { k: "tuple", items: [] };
          const first = this.expr();
          if (this.eatOp(",")) {
            const items = [first];
            while (!this.isOp(")")) {
              items.push(this.expr());
              if (!this.eatOp(",")) break;
            }
            this.expectOp(")");
            return { k: "tuple", items };
          }
          this.expectOp(")");
          return first;
        }
        if (t.v === "[") {
          const items: Expr[] = [];
          while (!this.isOp("]")) {
            items.push(this.expr());
            if (!this.eatOp(",")) break;
          }
          if (this.peek().t === "name") throw new PyRefusal(); // a comprehension
          this.expectOp("]");
          return { k: "list", items };
        }
        return syntax();
      default:
        return syntax();
    }
  }
}

/** Parse one line; null for a blank or comment-only line. */
export function parseLine(src: string): Stmt | null {
  return new Parser(tokenize(src)).statement();
}
