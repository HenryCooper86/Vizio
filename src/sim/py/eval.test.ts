import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Interp, PyError, PyRefusal, cls, fn, instance, int, module, str, NONE } from "./eval";

function make() {
  const calls: unknown[] = [];
  const Thing = cls("Thing", (a, k) => {
    calls.push([a, k]);
    return instance("Thing", { hi: () => str("hello") }, { size: { get: () => int(3), set: (v) => void calls.push(v) } });
  });
  const interp = new Interp({ stuff: module("stuff", { Thing, noop: fn("noop", () => NONE) }) });
  return { interp, calls };
}
const out = (src: string, i = make().interp) => i.run(src);

describe("literals and repr", () => {
  it.each([
    ["1", "1"],
    ["-4", "-4"],
    ["1.5", "1.5"],
    ["42.0", "42.0"],
    ["0.1 + 0.2", "0.30000000000000004"],
    ["1e-5", "1e-05"],
    ["1e16", "1e+16"],
    ["123456789.0", "123456789.0"],
    ["0.0001", "0.0001"],
    ["'hi'", "'hi'"],
    ['"it\'s"', '"it\'s"'],
    ["'a\\nb'", "'a\\nb'"],
    ["True", "True"],
    ["False", "False"],
    ["[1, 'a', 2.5, True, None]", "[1, 'a', 2.5, True, None]"],
    ["(1, 2)", "(1, 2)"],
    ["(1,)", "(1,)"],
    ["0x3B", "59"],
    ["b'\\x00\\x01A'", "b'\\x00\\x01A'"],
    ["bytes([1, 255])", "b'\\x01\\xff'"],
    ["len([1, 2, 3])", "3"],
  ])("%s prints %s", (src, want) => {
    expect(out(src)).toEqual([want]);
  });

  it("prints nothing for None and for statements", () => {
    expect(out("None")).toEqual([]);
    expect(out("x = 3  # a comment")).toEqual([]);
    expect(out("")).toEqual([]);
    expect(out("# only a comment")).toEqual([]);
  });
});

describe("arithmetic", () => {
  it.each([
    ["7 // 2", "3"],
    ["-7 // 2", "-4"],
    ["-7 % 3", "2"],
    ["7 / 2", "3.5"],
    ["6 / 3", "2.0"],
    ["2 + 3 * 4", "14"],
    ["(2 + 3) * 4", "20"],
    ["1.5 * 2", "3.0"],
    ["'a' + 'b'", "'ab'"],
    ["1 < 2", "True"],
    ["1 == 1.0", "True"],
    ["'a' != 'b'", "True"],
    ["1 < 2 < 3", "True"],
    ["3 <= 2", "False"],
    ["round(2436 / 58, 1)", "42.0"],
    ["round(2.5)", "2"],
    ["[1, 2, 3][-1]", "3"],
  ])("%s prints %s", (src, want) => {
    expect(out(src)).toEqual([want]);
  });

  it("keeps variables between lines and unpacks", () => {
    const i = make().interp;
    i.run("a, b = 1, 2");
    i.run("c = a + b");
    expect(i.run("c")).toEqual(["3"]);
    expect(i.run("print(a, b, 'x', 1.0)")).toEqual(["1 2 x 1.0"]);
  });
});

describe("errors print one Python line", () => {
  const err = (src: string) => {
    try {
      out(src);
    } catch (e) {
      if (e instanceof PyError) return `${e.pyType}: ${e.message}`;
      throw e;
    }
    return "no error";
  };
  it("names, attributes, types", () => {
    expect(err("x")).toBe("NameError: name 'x' is not defined");
    const i = make().interp;
    i.run("from stuff import Thing");
    i.run("t = Thing()");
    expect(() => i.run("t.foo")).toThrow("'Thing' object has no attribute 'foo'");
    expect(() => i.run("t.foo = 1")).toThrow("'Thing' object has no attribute 'foo'");
    expect(() => i.run("1 + 'a'")).toThrow("unsupported operand type(s) for +: 'int' and 'str'");
    expect(() => i.run("1 / 0")).toThrow("division by zero");
    expect(() => i.run("5()")).toThrow("'int' object isn't callable");
    expect(() => i.run("import nothing")).toThrow("no module named 'nothing'");
    expect(() => i.run("[1][3]")).toThrow("list index out of range");
    expect(() => i.run("1 +")).toThrow("invalid syntax");
    expect(() => i.run("'abc")).toThrow("unterminated string literal");
    expect(() => i.run("noop(1)")).toThrow("name 'noop' is not defined");
  });
  it("types carry the Python name", () => {
    try {
      out("1 +");
    } catch (e) {
      expect((e as PyError).pyType).toBe("SyntaxError");
    }
  });
});

describe("host objects", () => {
  it("imports, calls with keywords, reads and sets properties", () => {
    const { interp, calls } = make();
    interp.run("from stuff import Thing");
    interp.run("t = Thing(1, 'a', k=2.5)");
    expect(calls[0]).toEqual([[int(1), str("a")], { k: { k: "float", v: 2.5 } }]);
    expect(interp.run("t.hi()")).toEqual(["'hello'"]);
    expect(interp.run("t.size")).toEqual(["3"]);
    interp.run("t.size = 9");
    expect(calls[1]).toEqual(int(9));
    expect(interp.run("Thing")).toEqual(["<class 'Thing'>"]);
    expect(interp.run("t")).toEqual(["<Thing object>"]);
    interp.run("import stuff");
    expect(interp.run("stuff.noop()")).toEqual([]);
    expect(interp.run("dir()")).toEqual(["['Thing', 'stuff', 't']"]);
    expect(interp.run("dir(t)")).toEqual(["['hi', 'size']"]);
  });
});

describe("what it refuses", () => {
  it.each([
    "def f():",
    "for i in range(3):",
    "if x:",
    "while True:",
    "class A:",
    "x = [i for i in y]",
    "lambda: 1",
    "x += 1",
    "2 ** 3",
    "a = 1; b = 2",
    "x = f'{a}'",
    "try:",
    "return 1",
    "1 and 2",
    "x = {1: 2}",
  ])("%s", (src) => {
    expect(() => make().interp.run(src)).toThrow(PyRefusal);
  });
});

describe("no JavaScript evaluation", () => {
  it("never uses eval or Function in the sources", () => {
    for (const f of ["py/tokens", "py/parse", "py/eval", "py/micropython", "py/gpiozero", "py/common", "pyRepl"]) {
      const text = readFileSync(`src/sim/${f}.ts`, "utf8").replace(/\/\/.*$/gm, "");
      expect(text, f).not.toMatch(/new Function|\bFunction\(|(^|[^.\w])eval\s*\(/);
    }
  });
  it("treats JavaScript-looking text as plain Python errors", () => {
    const i = make().interp;
    expect(() => i.run("globalThis")).toThrow("name 'globalThis' is not defined");
    expect(() => i.run("constructor.constructor('return 1')()")).toThrow("name 'constructor' is not defined");
    expect(() => i.run("__proto__")).toThrow("name '__proto__' is not defined");
    i.run("from stuff import Thing");
    expect(() => i.run("Thing.constructor")).toThrow("has no attribute 'constructor'");
    expect(() => i.run("import toString")).toThrow("no module named 'toString'");
  });
});

describe("2026-11-11 audit: arithmetic and comparisons as Python has them", () => {
  it.each([
    ["1 // 0.1", "9.0"],
    ["1 % 0.1", "0.09999999999999995"],
    ["-7.5 // 2", "-4.0"],
    ["-7.5 % 2", "0.5"],
    ["7.5 % -2", "-0.5"],
    ["-7 % 3", "2"],
    ["7 // -2", "-4"],
    ["1e300 * 1e300 <= 1e300 * 1e300", "True"],
    ["1e300 * 1e300 > 1.0", "True"],
    ["float('inf') > 1e308", "True"],
    ["float('-inf') < 0", "True"],
    ["float('nan') == float('nan')", "False"],
    ["float(' 2.5 ')", "2.5"],
    ["float('1e3')", "1000.0"],
    ["(1,) == [1]", "False"],
    ["(1, 2) == (1, 2)", "True"],
    ["[1, 2] == [1, 2]", "True"],
  ])("%s prints %s", (src, want) => {
    expect(out(src)).toEqual([want]);
  });

  it("float() refuses what Python refuses", () => {
    expect(() => out("float('0x10')")).toThrow(PyError);
    expect(() => out("float('')")).toThrow(PyError);
    expect(() => out("float('Infinityx')")).toThrow(PyError);
  });

  it("keeps what a line printed before it raised", () => {
    const { interp } = make();
    expect(() => interp.run("[print('hi'), nope]")).toThrow(PyError);
    expect(interp.printed).toEqual(["hi"]);
  });

  it("import a.b binds the package, and from a import b finds the module", () => {
    const sub = module("pkg.sub", { answer: int(42) });
    const a = new Interp({ "pkg.sub": sub });
    a.run("import pkg.sub");
    expect(a.run("pkg.sub.answer")).toEqual(["42"]);
    const b = new Interp({ "pkg.sub": sub });
    b.run("from pkg import sub");
    expect(b.run("sub.answer")).toEqual(["42"]);
    const c = new Interp({ "pkg.sub": sub });
    c.run("import pkg.sub as s");
    expect(c.run("s.answer")).toEqual(["42"]);
    expect(() => new Interp({ "pkg.sub": sub }).run("from pkg import other")).toThrow(PyError);
  });
});
