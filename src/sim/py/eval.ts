// The evaluator for the console's Python subset. Values are a small tagged
// union; host objects (a Pin, a module) are JS objects implementing
// `PyObject`. Nothing is evaluated as JavaScript: no eval, no Function.

import { parseLine, type Expr, type Stmt } from "./parse";
import { roundHalfEven, roundTo } from "./common";
import { PyError, PyRefusal } from "./tokens";

export { PyError, PyRefusal };

export type PyValue =
  | { k: "none" }
  | { k: "bool"; v: boolean }
  | { k: "int"; v: number }
  | { k: "float"; v: number }
  | { k: "str"; v: string }
  | { k: "bytes"; v: number[] }
  | { k: "list"; v: PyValue[]; tuple?: boolean }
  | { k: "obj"; o: PyObject };

export interface PyObject {
  readonly kind: "cls" | "inst" | "fn" | "mod";
  readonly typeName: string;
  getAttr(name: string): PyValue | undefined;
  setAttr?(name: string, v: PyValue): void;
  call?(args: PyValue[], kwargs: Record<string, PyValue>): PyValue;
  /** `len(obj)`, `obj[i]` and `obj[i] = v` for a host object that is a sequence (a NeoPixel strip). */
  length?(): number;
  getItem?(index: number): PyValue;
  setItem?(index: number, v: PyValue): void;
  attrs?(): string[];
  repr?(): string;
}

/** What a board language contributes: modules to import, ready-made names, and its real-Python helper source. */
export type Bindings = {
  modules: Record<string, PyValue>;
  /** Names that exist without an import (the Vizio helper functions, run natively). */
  natives: Record<string, PyValue>;
  /** Real Python source for the helpers, shown in "Show code". */
  helperSource: string;
};

// ---- value constructors

export const NONE: PyValue = { k: "none" };
export const int = (v: number): PyValue => {
  // Ints are JS numbers here, so a result past 2^53 would print wrong digits: refuse instead.
  if (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER)
    throw new PyError("OverflowError", "int too large for Vizio's console");
  return { k: "int", v: Math.trunc(v) };
};
export const float = (v: number): PyValue => ({ k: "float", v });
export const bool = (v: boolean): PyValue => ({ k: "bool", v });
export const str = (v: string): PyValue => ({ k: "str", v });
export const list = (v: PyValue[], tuple = false): PyValue => ({ k: "list", v, tuple });
export const bytes = (v: number[]): PyValue => ({ k: "bytes", v });
export const obj = (o: PyObject): PyValue => ({ k: "obj", o });

type Impl = (args: PyValue[], kwargs: Record<string, PyValue>) => PyValue;

export function fn(name: string, impl: Impl): PyValue {
  return obj({ kind: "fn", typeName: "function", getAttr: () => undefined, call: impl, repr: () => `<function ${name}>` });
}

export function cls(name: string, ctor: Impl, statics: Record<string, PyValue> = {}): PyValue {
  return obj({
    kind: "cls",
    typeName: "type",
    getAttr: (n) => (Object.hasOwn(statics, n) ? statics[n] : undefined),
    call: ctor,
    attrs: () => Object.keys(statics),
    repr: () => `<class '${name}'>`,
  });
}

export function module(name: string, members: Record<string, PyValue>): PyValue {
  return obj({
    kind: "mod",
    typeName: "module",
    getAttr: (n) => (Object.hasOwn(members, n) ? members[n] : undefined),
    attrs: () => Object.keys(members),
    repr: () => `<module '${name}'>`,
  });
}

export type Prop = { get(): PyValue; set?(v: PyValue): void };
export function instance(
  typeName: string,
  methods: Record<string, Impl>,
  props: Record<string, Prop> = {},
  call?: Impl,
  seq?: { length(): number; getItem(index: number): PyValue; setItem(index: number, v: PyValue): void },
): PyValue {
  const cache: Record<string, PyValue> = {};
  return obj({
    kind: "inst",
    typeName,
    getAttr(n) {
      if (Object.hasOwn(props, n)) return props[n].get();
      if (Object.hasOwn(methods, n)) return (cache[n] ??= fn(`${typeName}.${n}`, methods[n]));
      return undefined;
    },
    setAttr(n, v) {
      if (Object.hasOwn(props, n) && props[n].set) props[n].set(v);
      else throw new PyError("AttributeError", `'${typeName}' object has no attribute '${n}'`);
    },
    call,
    ...(seq ? { length: seq.length, getItem: seq.getItem, setItem: seq.setItem } : {}),
    attrs: () => [...Object.keys(methods), ...Object.keys(props)],
  });
}

// ---- argument helpers

export function typeOf(v: PyValue): string {
  switch (v.k) {
    case "none": return "NoneType";
    case "bool": return "bool";
    case "int": return "int";
    case "float": return "float";
    case "str": return "str";
    case "bytes": return "bytes";
    case "list": return v.tuple ? "tuple" : "list";
    case "obj": return v.o.typeName;
  }
}

/** Match positional and keyword arguments to `names`; unmatched slots are undefined. */
export function parseArgs(
  name: string,
  args: PyValue[],
  kwargs: Record<string, PyValue>,
  names: string[],
  required = 0,
): (PyValue | undefined)[] {
  if (args.length > names.length)
    throw new PyError("TypeError", `${name}() takes ${names.length} positional arguments but ${args.length} were given`);
  const out: (PyValue | undefined)[] = names.map((_, i) => args[i]);
  for (const [k, v] of Object.entries(kwargs)) {
    const idx = names.indexOf(k);
    if (idx < 0) throw new PyError("TypeError", `${name}() got an unexpected keyword argument '${k}'`);
    if (out[idx] !== undefined) throw new PyError("TypeError", `${name}() got multiple values for argument '${k}'`);
    out[idx] = v;
  }
  for (let i = 0; i < required; i++)
    if (out[i] === undefined) throw new PyError("TypeError", `${name}() missing required argument '${names[i]}'`);
  return out;
}

export function asInt(v: PyValue | undefined, name: string): number {
  if (v && (v.k === "int" || v.k === "bool")) return v.k === "bool" ? Number(v.v) : v.v;
  if (v && v.k === "float") throw new PyError("TypeError", `'float' object cannot be interpreted as an integer`);
  throw new PyError("TypeError", `${name}: an integer is required, not ${v ? typeOf(v) : "nothing"}`);
}

export function asNum(v: PyValue | undefined, name: string): number {
  if (v && (v.k === "int" || v.k === "float")) return v.v;
  if (v && v.k === "bool") return Number(v.v);
  throw new PyError("TypeError", `${name}: a number is required, not ${v ? typeOf(v) : "nothing"}`);
}

export function asStr(v: PyValue | undefined, name: string): string {
  if (v && v.k === "str") return v.v;
  throw new PyError("TypeError", `${name}: a string is required, not ${v ? typeOf(v) : "nothing"}`);
}

export function asBool(v: PyValue): boolean {
  switch (v.k) {
    case "none": return false;
    case "bool": return v.v;
    case "int":
    case "float": return v.v !== 0;
    case "str": return v.v.length > 0;
    case "bytes":
    case "list": return v.v.length > 0;
    case "obj": return true;
  }
}

/** A bytes value, or a list of ints 0..255. */
export function asByteList(v: PyValue | undefined, name: string): number[] {
  if (v && v.k === "bytes") return v.v;
  if (v && v.k === "list") return v.v.map((x) => asInt(x, name) & 0xff);
  throw new PyError("TypeError", `${name}: a bytes-like object is required, not ${v ? typeOf(v) : "nothing"}`);
}

// ---- repr

export function fmtFloat(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [m, e] = Math.abs(x).toExponential().split("e");
  const exp = parseInt(e, 10);
  const digits = m.replace(".", "");
  const sign = x < 0 ? "-" : "";
  if (exp >= -4 && exp < 16) {
    if (exp >= 0) {
      const whole = digits.padEnd(exp + 1, "0").slice(0, exp + 1);
      return `${sign}${whole}.${digits.slice(exp + 1) || "0"}`;
    }
    return `${sign}0.${"0".repeat(-exp - 1)}${digits}`;
  }
  const mant = digits[0] + (digits.length > 1 ? `.${digits.slice(1)}` : "");
  return `${sign}${mant}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
}

function reprStr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const c of s) {
    if (c === q || c === "\\") out += "\\" + c;
    else if (c === "\n") out += "\\n";
    else if (c === "\r") out += "\\r";
    else if (c === "\t") out += "\\t";
    else if (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) out += "\\x" + c.charCodeAt(0).toString(16).padStart(2, "0");
    else out += c;
  }
  return out + q;
}

function reprBytes(b: number[]): string {
  const q = "'";
  let out = "b" + q;
  for (const n of b) {
    const c = String.fromCharCode(n);
    if (c === q || c === "\\") out += "\\" + c;
    else if (n === 10) out += "\\n";
    else if (n === 13) out += "\\r";
    else if (n === 9) out += "\\t";
    else if (n < 32 || n >= 127) out += "\\x" + n.toString(16).padStart(2, "0");
    else out += c;
  }
  return out + q;
}

export function repr(v: PyValue): string {
  switch (v.k) {
    case "none": return "None";
    case "bool": return v.v ? "True" : "False";
    case "int": return String(v.v);
    case "float": return fmtFloat(v.v);
    case "str": return reprStr(v.v);
    case "bytes": return reprBytes(v.v);
    case "list": {
      const items = v.v.map(repr);
      return v.tuple ? `(${items.join(", ")}${items.length === 1 ? "," : ""})` : `[${items.join(", ")}]`;
    }
    case "obj": {
      if (v.o.repr) return v.o.repr();
      return `<${v.o.typeName} object>`;
    }
  }
}

export const toText = (v: PyValue): string => (v.k === "str" ? v.v : repr(v));

// ---- arithmetic

const isNum = (v: PyValue): v is Extract<PyValue, { k: "int" | "float" | "bool" }> =>
  v.k === "int" || v.k === "float" || v.k === "bool";
const numOf = (v: PyValue): number => (v.k === "bool" ? Number(v.v) : (v as { v: number }).v);
const isIntLike = (v: PyValue): boolean => v.k === "int" || v.k === "bool";

function arith(op: string, l: PyValue, r: PyValue): PyValue {
  if (op === "+" && l.k === "str" && r.k === "str") return str(l.v + r.v);
  if (op === "+" && l.k === "list" && r.k === "list" && !!l.tuple === !!r.tuple) return list([...l.v, ...r.v], l.tuple);
  if (op === "+" && l.k === "bytes" && r.k === "bytes") return bytes([...l.v, ...r.v]);
  if (!isNum(l) || !isNum(r))
    throw new PyError("TypeError", `unsupported operand type(s) for ${op}: '${typeOf(l)}' and '${typeOf(r)}'`);
  const a = numOf(l);
  const b = numOf(r);
  const ints = isIntLike(l) && isIntLike(r);
  switch (op) {
    case "+": return ints ? int(a + b) : float(a + b);
    case "-": return ints ? int(a - b) : float(a - b);
    case "*": return ints ? int(a * b) : float(a * b);
    case "/":
      if (b === 0) throw new PyError("ZeroDivisionError", "division by zero");
      return float(a / b);
    case "//":
      if (b === 0) throw new PyError("ZeroDivisionError", ints ? "integer division or modulo by zero" : "float floor division by zero");
      return ints ? int(Math.floor(a / b)) : float(floatDivmod(a, b)[0]);
    case "%": {
      if (b === 0) throw new PyError("ZeroDivisionError", ints ? "integer division or modulo by zero" : "float modulo");
      return ints ? int(a - Math.floor(a / b) * b) : float(floatDivmod(a, b)[1]);
    }
  }
  throw new PyError("SyntaxError", "invalid syntax");
}

/** CPython's float_divmod: the remainder first (exact), then the quotient from it, so 1 // 0.1 is 9.0. */
function floatDivmod(a: number, b: number): [number, number] {
  let mod = a % b;
  let div = (a - mod) / b;
  if (mod !== 0) {
    if (b < 0 !== mod < 0) {
      mod += b;
      div -= 1;
    }
  } else mod = b < 0 ? -0 : 0;
  let floor: number;
  if (div !== 0) {
    floor = Math.floor(div);
    if (div - floor > 0.5) floor += 1;
  } else floor = a / b < 0 ? -0 : 0;
  return [floor, mod];
}

function equal(l: PyValue, r: PyValue): boolean {
  if (isNum(l) && isNum(r)) return numOf(l) === numOf(r);
  if (l.k !== r.k) return false;
  switch (l.k) {
    case "none": return true;
    case "str": return l.v === (r as typeof l).v;
    case "bytes":
    case "list": {
      const rv = (r as typeof l).v as unknown[];
      if (l.k === "list" && !!l.tuple !== !!(r as typeof l).tuple) return false; // (1,) != [1]
      return l.v.length === rv.length && (l.v as unknown[]).every((x, i) => (l.k === "bytes" ? x === rv[i] : equal(x as PyValue, rv[i] as PyValue)));
    }
    case "obj": return l.o === (r as typeof l).o;
    default: return false;
  }
}

function compare(op: string, l: PyValue, r: PyValue): boolean {
  if (op === "==") return equal(l, r);
  if (op === "!=") return !equal(l, r);
  let c: number;
  if (isNum(l) && isNum(r)) {
    // Compared directly: a difference is NaN between two infinities.
    const a = numOf(l), b = numOf(r);
    return op === "<" ? a < b : op === ">" ? a > b : op === "<=" ? a <= b : a >= b;
  } else if (l.k === "str" && r.k === "str") c = l.v < r.v ? -1 : l.v > r.v ? 1 : 0;
  else throw new PyError("TypeError", `'${op}' not supported between instances of '${typeOf(l)}' and '${typeOf(r)}'`);
  return op === "<" ? c < 0 : op === ">" ? c > 0 : op === "<=" ? c <= 0 : c >= 0;
}

// ---- the interpreter

export class Interp {
  readonly globals = new Map<string, PyValue>();
  readonly builtins = new Map<string, PyValue>();
  private out: string[] = [];
  /** Every name the user's code may import. */
  constructor(private readonly modules: Record<string, PyValue>) {
    this.installBuiltins();
  }

  defineBuiltin(name: string, v: PyValue): void {
    this.builtins.set(name, v);
  }
  print(text: string): void {
    this.out.push(...text.split("\n"));
  }
  /** The names defined by the user's code or an import, in definition order. */
  globalNames(): string[] {
    return [...this.globals.keys()].filter((n) => !n.startsWith("_"));
  }

  /** Run one line. Returns what it printed; throws `PyError` or `PyRefusal`. */
  run(line: string): string[] {
    this.out = [];
    const stmt = parseLine(line);
    if (stmt) this.exec(stmt);
    return this.out;
  }

  /** What the last line printed, also when it then raised. */
  get printed(): string[] {
    return this.out;
  }

  private installBuiltins(): void {
    const b = (name: string, impl: Impl) => this.builtins.set(name, fn(name, impl));
    b("print", (args, kw) => {
      for (const k of Object.keys(kw)) if (k !== "sep" && k !== "end") throw new PyError("TypeError", `print() got an unexpected keyword argument '${k}'`);
      const sep = kw.sep && kw.sep.k === "str" ? kw.sep.v : " ";
      this.print(args.map(toText).join(sep));
      return NONE;
    });
    b("len", (args) => {
      const [v] = parseArgs("len", args, {}, ["obj"], 1);
      if (v!.k === "str" || v!.k === "bytes" || v!.k === "list") return int(v!.v.length);
      if (v!.k === "obj" && v!.o.length) return int(v!.o.length());
      throw new PyError("TypeError", `object of type '${typeOf(v!)}' has no len()`);
    });
    b("bytes", (args) => {
      if (args.length === 0) return bytes([]);
      const a = args[0];
      if (a.k === "int") {
        if (a.v < 0) throw new PyError("ValueError", "negative count");
        if (a.v > 4096) throw new PyError("MemoryError", "");
        return bytes(new Array<number>(a.v).fill(0));
      }
      if (a.k === "list" || a.k === "bytes") {
        const items = a.k === "bytes" ? a.v : a.v.map((x) => asInt(x, "bytes"));
        for (const n of items) if (n < 0 || n > 255) throw new PyError("ValueError", "bytes must be in range(0, 256)");
        return bytes([...items]);
      }
      throw new PyError("TypeError", `can't convert '${typeOf(a)}' object to bytes`);
    });
    b("round", (args, kw) => {
      const [x, nd] = parseArgs("round", args, kw, ["number", "ndigits"], 1);
      const n = asNum(x, "round");
      if (nd === undefined || nd.k === "none") return int(roundHalfEven(n));
      const d = asInt(nd, "round");
      const r = roundTo(n, d);
      return x!.k === "float" ? float(r) : int(r);
    });
    b("abs", (args) => {
      const [x] = parseArgs("abs", args, {}, ["x"], 1);
      return isIntLike(x!) ? int(Math.abs(numOf(x!))) : float(Math.abs(asNum(x, "abs")));
    });
    b("int", (args) => {
      const [x] = parseArgs("int", args, {}, ["x"]);
      if (x === undefined) return int(0);
      if (x.k === "str") {
        if (!/^\s*[+-]?\d+\s*$/.test(x.v)) throw new PyError("ValueError", `invalid literal for int() with base 10: ${reprStr(x.v)}`);
        return int(parseInt(x.v, 10));
      }
      const n = asNum(x, "int");
      if (Number.isNaN(n)) throw new PyError("ValueError", "cannot convert float NaN to integer");
      if (!Number.isFinite(n)) throw new PyError("OverflowError", "cannot convert float infinity to integer");
      return int(n);
    });
    b("float", (args) => {
      const [x] = parseArgs("float", args, {}, ["x"]);
      if (x === undefined) return float(0);
      if (x.k === "str") {
        // Python's own forms only: Number() would take "0x10" and refuse "inf".
        const t = x.v.trim().replace(/_(?=\d)/g, "");
        const special = /^([+-]?)(inf|infinity|nan)$/i.exec(t);
        if (special) return float(special[2].toLowerCase() === "nan" ? NaN : special[1] === "-" ? -Infinity : Infinity);
        if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) throw new PyError("ValueError", `could not convert string to float: ${reprStr(x.v)}`);
        return float(Number(t));
      }
      return float(asNum(x, "float"));
    });
    b("str", (args) => {
      const [x] = parseArgs("str", args, {}, ["x"]);
      return str(x === undefined ? "" : toText(x));
    });
    b("hex", (args) => {
      const n = asInt(args[0], "hex");
      return str(n < 0 ? `-0x${(-n).toString(16)}` : `0x${n.toString(16)}`);
    });
    const extreme = (name: string, pick: (a: number, b: number) => boolean) =>
      b(name, (args) => {
        const items = args.length === 1 && args[0].k === "list" ? args[0].v : args;
        if (items.length === 0) throw new PyError("ValueError", `${name}() arg is an empty sequence`);
        let best = items[0];
        for (const x of items.slice(1)) if (pick(asNum(x, name), asNum(best, name))) best = x;
        return best;
      });
    extreme("min", (a, c) => a < c);
    extreme("max", (a, c) => a > c);
    b("dir", (args) => {
      if (args.length === 0) return list([...this.globals.keys()].sort().map(str));
      const a = args[0];
      if (a.k === "obj" && a.o.attrs) return list(a.o.attrs().sort().map(str));
      return list([]);
    });
  }

  private lookup(id: string): PyValue {
    const v = this.globals.get(id) ?? this.builtins.get(id);
    if (!v) throw new PyError("NameError", `name '${id}' is not defined`);
    return v;
  }

  private exec(s: Stmt): void {
    switch (s.k) {
      case "pass":
        return;
      case "import":
        for (const m of s.mods) {
          const mod = Object.hasOwn(this.modules, m.name) ? this.modules[m.name] : undefined;
          if (!mod) throw new PyError("ImportError", `no module named '${m.name}'`);
          // `import Hobot.GPIO` binds the package, with the module as its member.
          const [pkg, ...rest] = m.name.split(".");
          this.globals.set(m.as ?? pkg, m.as || !rest.length ? mod : module(pkg, { [rest.join(".")]: mod }));
        }
        return;
      case "from": {
        let mod = Object.hasOwn(this.modules, s.mod) ? this.modules[s.mod] : undefined;
        if (!mod && s.names !== "*") {
          // `from Hobot import GPIO`: the package of the modules named "Hobot.<name>".
          const members: Record<string, PyValue> = {};
          for (const n of s.names) if (Object.hasOwn(this.modules, `${s.mod}.${n.name}`)) members[n.name] = this.modules[`${s.mod}.${n.name}`];
          if (Object.keys(members).length) mod = module(s.mod, members);
        }
        if (!mod || mod.k !== "obj") throw new PyError("ImportError", `no module named '${s.mod}'`);
        const names = s.names === "*" ? (mod.o.attrs?.() ?? []).map((n) => ({ name: n, as: undefined })) : s.names;
        for (const n of names) {
          const v = mod.o.getAttr(n.name);
          if (v === undefined) throw new PyError("ImportError", `can't import name ${n.name}`);
          this.globals.set(n.as ?? n.name, v);
        }
        return;
      }
      case "expr": {
        const v = this.evaluate(s.e);
        if (v.k !== "none") this.print(repr(v));
        return;
      }
      case "assign": {
        const v = this.evaluate(s.value);
        for (const t of s.targets) this.assign(t, v);
        return;
      }
    }
  }

  private assign(t: Expr, v: PyValue): void {
    switch (t.k) {
      case "name":
        this.globals.set(t.id, v);
        return;
      case "attr": {
        const o = this.evaluate(t.obj);
        if (o.k === "obj" && o.o.setAttr) o.o.setAttr(t.name, v);
        else throw new PyError("AttributeError", `'${typeOf(o)}' object has no attribute '${t.name}'`);
        return;
      }
      case "tuple": {
        if (v.k !== "list" && v.k !== "bytes") throw new PyError("TypeError", `cannot unpack non-iterable ${typeOf(v)} object`);
        const items: PyValue[] = v.k === "bytes" ? v.v.map(int) : v.v;
        if (items.length !== t.items.length)
          throw new PyError("ValueError", items.length > t.items.length ? `too many values to unpack (expected ${t.items.length})` : `need more than ${items.length} values to unpack`);
        t.items.forEach((x, i) => this.assign(x, items[i]));
        return;
      }
      case "index": {
        const o = this.evaluate(t.obj);
        const i = this.evaluate(t.idx);
        if (o.k === "list" && !o.tuple) {
          const n = asInt(i, "index");
          const at = n < 0 ? n + o.v.length : n;
          if (at < 0 || at >= o.v.length) throw new PyError("IndexError", "list assignment index out of range");
          o.v[at] = v;
          return;
        }
        if (o.k === "obj" && o.o.setItem) {
          o.o.setItem(asInt(i, "index"), v);
          return;
        }
        throw new PyError("TypeError", `'${typeOf(o)}' object does not support item assignment`);
      }
      default:
        throw new PyError("SyntaxError", "invalid syntax");
    }
  }

  private evaluate(e: Expr): PyValue {
    switch (e.k) {
      case "num": return e.float ? float(e.v) : int(e.v);
      case "str": return str(e.v);
      case "bytes": return bytes(e.v);
      case "const": return e.v === null ? NONE : bool(e.v);
      case "name": return this.lookup(e.id);
      case "list": return list(e.items.map((x) => this.evaluate(x)));
      case "tuple": return list(e.items.map((x) => this.evaluate(x)), true);
      case "neg": {
        const v = this.evaluate(e.e);
        if (!isNum(v)) throw new PyError("TypeError", `bad operand type for unary -: '${typeOf(v)}'`);
        return isIntLike(v) ? int(-numOf(v)) : float(-numOf(v));
      }
      case "pos": {
        const v = this.evaluate(e.e);
        if (!isNum(v)) throw new PyError("TypeError", `bad operand type for unary +: '${typeOf(v)}'`);
        return v.k === "bool" ? int(numOf(v)) : v;
      }
      case "bin": return arith(e.op, this.evaluate(e.l), this.evaluate(e.r));
      case "cmp": {
        let left = this.evaluate(e.operands[0]);
        for (let i = 0; i < e.ops.length; i++) {
          const right = this.evaluate(e.operands[i + 1]);
          if (!compare(e.ops[i], left, right)) return bool(false);
          left = right;
        }
        return bool(true);
      }
      case "attr": {
        const o = this.evaluate(e.obj);
        const v = o.k === "obj" ? o.o.getAttr(e.name) : undefined;
        if (v === undefined) throw new PyError("AttributeError", `'${typeOf(o)}' object has no attribute '${e.name}'`);
        return v;
      }
      case "index": {
        const o = this.evaluate(e.obj);
        const n = asInt(this.evaluate(e.idx), "index");
        if (o.k === "obj" && o.o.getItem) return o.o.getItem(n);
        if (o.k === "list" || o.k === "bytes" || o.k === "str") {
          const len = o.v.length;
          const at = n < 0 ? n + len : n;
          if (at < 0 || at >= len) throw new PyError("IndexError", `${typeOf(o)} index out of range`);
          if (o.k === "list") return o.v[at];
          if (o.k === "bytes") return int(o.v[at]);
          return str(o.v[at]);
        }
        throw new PyError("TypeError", `'${typeOf(o)}' object isn't subscriptable`);
      }
      case "call": {
        const f = this.evaluate(e.fn);
        const args = e.args.map((x) => this.evaluate(x));
        const kwargs: Record<string, PyValue> = Object.create(null);
        for (const [k, x] of e.kwargs) {
          if (Object.hasOwn(kwargs, k)) throw new PyError("SyntaxError", "keyword argument repeated");
          kwargs[k] = this.evaluate(x);
        }
        if (f.k !== "obj" || !f.o.call) throw new PyError("TypeError", `'${typeOf(f)}' object isn't callable`);
        return f.o.call(args, kwargs);
      }
    }
  }
}
