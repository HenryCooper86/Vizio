import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { parseDesign } from "../design/schema";
import { partsList } from "../tables/partsList";
import { pinTable } from "../tables/pinTable";
import { partBox } from "../ui/layout";
import { obstacleCar } from "./obstacleCar";

describe("obstacleCar", () => {
  it("has no warnings and no todos", () => {
    expect(runChecks(obstacleCar())).toEqual([]);
  });

  it("is named and uses fresh ids each call", () => {
    const a = obstacleCar();
    const b = obstacleCar();
    expect(a.name).toBe("Obstacle-avoiding car");
    expect(a.id).not.toBe(b.id);
    expect(a.parts[0].id).not.toBe(b.parts[0].id);
  });

  it("round-trips through parseDesign", () => {
    const d = obstacleCar();
    expect(parseDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it("lists two named motors", () => {
    const d = obstacleCar();
    expect(partsList(d).rows.find((r) => r.type === "tt-gear-motor")?.qty).toBe(2);
    const names = d.parts.filter((p) => p.type === "tt-gear-motor").map((p) => p.name);
    expect(names).toEqual(["Left motor", "Right motor"]);
  });

  it("has a pin table of at least 12 rows", () => {
    expect(pinTable(obstacleCar()).length).toBeGreaterThanOrEqual(12);
  });

  it("places parts without overlapping", () => {
    const d = obstacleCar();
    const size = (p: (typeof d.parts)[number]) => {
      const box = partBox(p);
      return { w: box.width, h: box.height };
    };
    for (const a of d.parts) {
      for (const b of d.parts) {
        if (a.id >= b.id) continue;
        const sa = size(a);
        const sb = size(b);
        const apart =
          a.x + sa.w + 60 <= b.x || b.x + sb.w + 60 <= a.x ||
          a.y + sa.h + 60 <= b.y || b.y + sb.h + 60 <= a.y;
        expect(apart, `${a.name} vs ${b.name}`).toBe(true);
      }
    }
  });
});
