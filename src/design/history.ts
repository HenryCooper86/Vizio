import type { Design } from "./types";

export type History = { past: Design[]; present: Design; future: Design[] };

export const createHistory = (design: Design): History => ({
  past: [],
  present: design,
  future: [],
});

export function record(h: History, d: Design): History {
  return d === h.present
    ? h
    : { past: [...h.past, h.present].slice(-100), present: d, future: [] };
}

export function undo(h: History): History {
  if (!h.past.length) return h;
  return {
    past: h.past.slice(0, -1),
    present: h.past.at(-1)!,
    future: [h.present, ...h.future],
  };
}

export function redo(h: History): History {
  if (!h.future.length) return h;
  return {
    past: [...h.past, h.present].slice(-100),
    present: h.future[0],
    future: h.future.slice(1),
  };
}
