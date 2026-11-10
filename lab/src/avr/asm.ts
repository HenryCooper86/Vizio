// A tiny AVR assembler for the runner's tests: the handful of instructions
// their hand-written programs use, encoded per the AVR Instruction Set
// Manual (Microchip DS40002198), with labels for branches. Not a general
// assembler; it exists so a test's program reads as instructions, not hex.

import { toHex } from "./hex";

type Fix = { at: number; label: string; kind: "rjmp" | "brne" };

export class Asm {
  private words: number[] = [];
  private labels = new Map<string, number>();
  private fixes: Fix[] = [];
  private n = 0;

  /** The current word address. */
  get pc(): number {
    return this.words.length;
  }

  label(name: string): this {
    if (this.labels.has(name)) throw new Error(`label ${name} twice`);
    this.labels.set(name, this.pc);
    return this;
  }
  /** A fresh label name. */
  fresh(): string {
    return `_${this.n++}`;
  }
  /** Pad with NOPs to a word address (an interrupt vector). */
  org(word: number): this {
    if (word < this.pc) throw new Error(`org ${word} is behind ${this.pc}`);
    while (this.pc < word) this.words.push(0);
    return this;
  }

  private w(...ws: number[]): this {
    for (const x of ws) this.words.push(x & 0xffff);
    return this;
  }
  private reg(r: number, lo = 0) {
    if (!Number.isInteger(r) || r < lo || r > 31)
      throw new Error(`r${r} not allowed here`);
    return r;
  }
  private io(a: number, max: number) {
    if (!Number.isInteger(a) || a < 0 || a > max)
      throw new Error(`I/O address ${a} out of range`);
    return a;
  }

  nop = () => this.w(0x0000);
  sei = () => this.w(0x9478);
  cli = () => this.w(0x94f8);
  reti = () => this.w(0x9518);
  ldi = (d: number, k: number) =>
    this.w(
      0xe000 | ((k & 0xf0) << 4) | ((this.reg(d, 16) - 16) << 4) | (k & 0x0f),
    );
  out = (a: number, r: number) =>
    this.w(
      0xb800 | ((this.io(a, 63) & 0x30) << 5) | (this.reg(r) << 4) | (a & 0x0f),
    );
  in = (d: number, a: number) =>
    this.w(
      0xb000 | ((this.io(a, 63) & 0x30) << 5) | (this.reg(d) << 4) | (a & 0x0f),
    );
  sts = (k: number, r: number) => this.w(0x9200 | (this.reg(r) << 4), k);
  lds = (d: number, k: number) => this.w(0x9000 | (this.reg(d) << 4), k);
  sbi = (a: number, b: number) =>
    this.w(0x9a00 | (this.io(a, 31) << 3) | (b & 7));
  cbi = (a: number, b: number) =>
    this.w(0x9800 | (this.io(a, 31) << 3) | (b & 7));
  sbis = (a: number, b: number) =>
    this.w(0x9b00 | (this.io(a, 31) << 3) | (b & 7));
  sbic = (a: number, b: number) =>
    this.w(0x9900 | (this.io(a, 31) << 3) | (b & 7));
  sbrs = (r: number, b: number) =>
    this.w(0xfe00 | (this.reg(r) << 4) | (b & 7));
  sbrc = (r: number, b: number) =>
    this.w(0xfc00 | (this.reg(r) << 4) | (b & 7));
  dec = (d: number) => this.w(0x940a | (this.reg(d) << 4));
  private word16 = (base: number, d: number, k: number) => {
    if (![24, 26, 28, 30].includes(d) || k < 0 || k > 63)
      throw new Error(`adiw/sbiw r${d}, ${k}`);
    return this.w(
      base | ((k & 0x30) << 2) | (((d - 24) / 2) << 4) | (k & 0x0f),
    );
  };
  adiw = (d: number, k: number) => this.word16(0x9600, d, k);
  sbiw = (d: number, k: number) => this.word16(0x9700, d, k);
  rjmp = (label: string) => {
    this.fixes.push({ at: this.pc, label, kind: "rjmp" });
    return this.w(0xc000);
  };
  brne = (label: string) => {
    this.fixes.push({ at: this.pc, label, kind: "brne" });
    return this.w(0xf401);
  };

  /** Spin until a bit of a data-space register is set (`lds`, `sbrs`, `rjmp`), using r16. */
  waitSet(addr: number, bit: number): this {
    const l = this.fresh();
    return this.label(l).lds(16, addr).sbrs(16, bit).rjmp(l);
  }
  /** Spin until a bit of a data-space register is clear, using r16. */
  waitClear(addr: number, bit: number): this {
    const l = this.fresh();
    return this.label(l).lds(16, addr).sbrc(16, bit).rjmp(l);
  }
  /** Write a constant to a data-space register through r16. */
  store(addr: number, value: number): this {
    return this.ldi(16, value).sts(addr, 16);
  }
  /** Stop here for good. */
  halt(): this {
    const l = this.fresh();
    return this.label(l).rjmp(l);
  }

  words16(): Uint16Array {
    const out = Uint16Array.from(this.words);
    for (const f of this.fixes) {
      const target = this.labels.get(f.label);
      if (target === undefined) throw new Error(`no label ${f.label}`);
      const k = target - (f.at + 1);
      if (f.kind === "rjmp") {
        if (k < -2048 || k > 2047)
          throw new Error(`rjmp to ${f.label} too far`);
        out[f.at] = 0xc000 | (k & 0x0fff);
      } else {
        if (k < -64 || k > 63) throw new Error(`brne to ${f.label} too far`);
        out[f.at] = 0xf401 | ((k & 0x7f) << 3);
      }
    }
    return out;
  }

  hex(): string {
    const w = this.words16();
    const bytes = new Uint8Array(w.length * 2);
    w.forEach((x, i) => {
      bytes[2 * i] = x & 0xff;
      bytes[2 * i + 1] = x >> 8;
    });
    return toHex(bytes);
  }
}
