import { arduinoUno } from "./defs/arduino-uno";
import type { PartDef } from "./types";

export const CATALOG: PartDef[] = [arduinoUno];

export function getPart(id: string): PartDef | undefined {
  return CATALOG.find((p) => p.id === id);
}

/** Parts whose name or a keyword contains every word of the query, ignoring case. */
export function searchParts(query: string): PartDef[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return CATALOG.filter((part) => {
    const haystack = [part.name, ...part.keywords].map((s) => s.toLowerCase());
    return words.every((w) => haystack.some((h) => h.includes(w)));
  });
}
