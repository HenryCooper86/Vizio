import type { Project } from "../model/types";
export type History = { past: Project[]; present: Project; future: Project[] };
export const createHistory = (project: Project): History => ({
  past: [],
  present: project,
  future: [],
});
export function record(h: History, p: Project): History {
  return p === h.present
    ? h
    : { past: [...h.past, h.present].slice(-100), present: p, future: [] };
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
