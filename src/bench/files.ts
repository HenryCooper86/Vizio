// The case's file names (R165): the design's, the board's and the part's, as
// the other exports name theirs.

import { slugOf } from "../export/slug";

export function exportFilename(designName: string, boardType: string, which: "base" | "lid" | "pipes"): string {
  return `${slugOf(designName)}-${slugOf(boardType)}-case-${which === "pipes" ? "light-pipes" : which}.stl`;
}
