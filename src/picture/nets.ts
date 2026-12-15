// Which colour family each wire of a design is (R186): power and ground their
// own, and every net of signal wires (wires that meet at a pin) the next
// jumper colour, counted in the design's wire order. The Picture view and the
// bench's jumper wires (R194) both read it, so a wire is one colour in both.

import type { Design } from "../design/types";
import { wireType, type WireType } from "../tables/pinTable";
import type { Palette } from "../ui/palette";
import { JUMPER } from "./finishes";

/** A wire's kind and, for a signal, which net of signals it is, counted from 0 (0 for power and ground). */
export type WireNet = { type: WireType; net: number };

/** Every wire's kind and net, by wire id. */
export function wireNets(d: Design): Map<string, WireNet> {
  const boss = new Map<string, string>();
  const root = (k: string): string => {
    const up = boss.get(k) ?? k;
    return up === k ? k : root(up);
  };
  for (const w of d.wires) {
    const [a, b] = [root(`${w.a.part}\0${w.a.pin}`), root(`${w.b.part}\0${w.b.pin}`)];
    if (a !== b) boss.set(a, b);
  }
  const nets = new Map<string, number>();
  const out = new Map<string, WireNet>();
  for (const w of d.wires) {
    const type = wireType(d, w);
    const net = root(`${w.a.part}\0${w.a.pin}`);
    if (type === "signal" && !nets.has(net)) nets.set(net, nets.size);
    out.set(w.id, { type, net: nets.get(net) ?? 0 });
  }
  return out;
}

/** The colour a wire is drawn in: power's and ground's own, and a jumper colour for each signal net. */
export function jumperColor(w: WireNet, palette: Palette): string {
  return w.type === "signal" ? JUMPER[w.net % JUMPER.length] : palette.wire[w.type].color;
}
