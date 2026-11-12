// The colours a maker may give a part: a closed list of names, never a free
// colour value, so a design from anywhere can only pick a colour both themes
// already draw readably (src/ui/palette.ts holds each name's light and dark
// values). Used by a placed part's own colour and by an own part's default
// (rulings R153).

export const PART_ACCENTS = ["blue", "cyan", "teal", "green", "lime", "amber", "orange", "red", "pink", "violet", "slate"] as const;
export type PartAccent = (typeof PART_ACCENTS)[number];

export const isPartAccent = (v: unknown): v is PartAccent => typeof v === "string" && (PART_ACCENTS as readonly string[]).includes(v);
