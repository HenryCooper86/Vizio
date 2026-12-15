// @vitest-environment node
// The KiCad export checked by KiCad itself: every example's schematic is
// written to a temporary folder and kicad-cli makes its netlist, which must
// join exactly the pins Vizio's nets join, under the names Vizio gave them;
// KiCad's electrical rules check must find no label off a pin, no net with
// two names and no labels that differ only in case. Skips itself where
// kicad-cli isn't installed (CI has none).

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildNets } from "../checks/nets";
import { EXAMPLES } from "../examples/index";
import { kicadPlan, kicadSchematic } from "./kicad";
import { netlistNets } from "./kicadTesting";

function hasKicad(): boolean {
  try {
    execFileSync("kicad-cli", ["version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

const HAS = hasKicad();
// ERC findings that would mean the file is drawn wrong, rather than a design
// KiCad would like more power flags or footprints for.
const DRAWN_WRONG = new Set([
  "label_dangling",
  "multiple_net_names",
  "similar_labels",
  "similar_label_and_power",
  "pin_to_pin",
  "net_not_bus_member",
  "bus_entry_needed",
  "endpoint_off_grid",
  "unannotated",
  "duplicate_reference",
  "isolated_pin_label",
  "four_way_junction",
  "label_multiple_wires",
  "unconnected_wire_endpoint",
  "wire_dangling",
]);

describe.skipIf(!HAS)("KiCad's own netlist of every example", () => {
  const dir = HAS ? mkdtempSync(join(tmpdir(), "vizio-kicad-")) : "";
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  for (const ex of EXAMPLES)
    it(`${ex.id}: KiCad joins exactly the pins Vizio joins`, () => {
      const d = ex.build("en");
      const sch = join(dir, `${ex.id}.kicad_sch`);
      writeFileSync(sch, kicadSchematic(d, "en", { date: "2026-12-15" }));
      const net = join(dir, `${ex.id}.net`);
      execFileSync("kicad-cli", ["sch", "export", "netlist", "--format", "kicadsexpr", "-o", net, sch], { stdio: "pipe" });
      const kicad = netlistNets(readFileSync(net, "utf8"));

      const plan = kicadPlan(d);
      const refOf = new Map(plan.symbols.map((s) => [s.part.id, s.ref]));
      const vizio = buildNets(d);
      expect(kicad.size).toBe(vizio.length);
      vizio.forEach((n, i) => {
        const name = plan.nets[i].name;
        expect(kicad.get(name), `${ex.id} ${name}`).toEqual(n.pins.map((p) => `${refOf.get(p.ref.part)}:${p.ref.pin}`).sort());
      });

      const erc = join(dir, `${ex.id}.erc.json`);
      execFileSync("kicad-cli", ["sch", "erc", "--format", "json", "--severity-all", "-o", erc, sch], { stdio: "pipe" });
      const report = JSON.parse(readFileSync(erc, "utf8")) as { sheets: { violations: { type: string; description: string }[] }[] };
      const wrong = report.sheets.flatMap((s) => s.violations).filter((v) => DRAWN_WRONG.has(v.type));
      expect(wrong, ex.id).toEqual([]);
    }, 30_000);
});
