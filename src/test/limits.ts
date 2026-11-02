// Test helpers: designs filled up to the part and wire caps, built directly
// (not through the commands, which refuse to go past the caps).

import { MAX_PARTS, MAX_WIRES } from "../design/types";
import type { Design, PlacedPart, Wire } from "../design/types";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";

/** `d` with SG90 servos added until it has `n` parts. */
export function withParts(d: Design, n = MAX_PARTS): Design {
  const def = getPart("sg90")!;
  const parts = [...d.parts];
  for (let i = 0; parts.length < n; i++) {
    parts.push({ id: `pad-${i}`, type: "sg90", name: `Pad servo ${i}`, x: 2000 + (i % 20) * 40, y: 2000 + Math.floor(i / 20) * 40, settings: defaultSettings(def) });
  }
  return { ...d, parts };
}

/** `d` with Uno-to-Uno wires (on extra Unos) added until it has `n` wires. */
export function withWires(d: Design, n = MAX_WIRES): Design {
  const def = getPart("arduino-uno-r3")!;
  const pins = resolvePins(def, defaultSettings(def)).map((p) => p.id);
  const parts: PlacedPart[] = [...d.parts];
  const wires: Wire[] = [...d.wires];
  const uno = (k: number): string => {
    const id = `pad-uno-${k}`;
    if (!parts.some((p) => p.id === id)) {
      parts.push({ id, type: def.id, name: `Pad Uno ${k}`, x: 2000 + k * 300, y: 2000, settings: defaultSettings(def) });
    }
    return id;
  };
  for (let k = 0; wires.length < n; k++) {
    const a = uno(k);
    const b = uno(k + 1);
    for (const pin of pins) {
      if (wires.length >= n) break;
      wires.push({ id: `pad-w-${wires.length}`, a: { part: a, pin }, b: { part: b, pin } });
    }
  }
  return { ...d, parts, wires };
}
