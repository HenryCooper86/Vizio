// Every example design is one the companion takes: the lab bundles the site's
// catalog, design schema and simulator, so a part added to an example and left
// out of the lab's copy would turn the example away in Lab mode (ruling R208).
import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../../src/examples";
import { labFamilyOf } from "../../src/sim/lab/protocol";
import { buildBoard } from "./session";

describe("the companion takes every example", () => {
  for (const ex of EXAMPLES) {
    it(ex.id, () => {
      const design = ex.build("en");
      const board = design.parts.find((p) => p.type === ex.board);
      expect(board, `${ex.id} has its board`).toBeDefined();
      const family = labFamilyOf(ex.board);
      expect(family, `${ex.board} has a lab family`).not.toBeNull();
      const built = buildBoard(
        { type: "design", design, warnings: [], boardId: board!.id, lang: "en", cols: 80, rows: 24 },
        family!,
      );
      expect(built.board.id).toBe(board!.id);
      expect(built.lab.type).toBe(ex.board);
    });
  }
});
