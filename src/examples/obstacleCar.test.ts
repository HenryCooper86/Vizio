import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { parseDesign } from "../design/schema";
import { powerBudget } from "../tables/powerBudget";
import { partsList } from "../tables/partsList";
import { pinTable } from "../tables/pinTable";
import { partBox, pinPoint } from "../ui/layout";
import { obstacleCar } from "./obstacleCar";

describe("obstacleCar", () => {
  it("the example still has no warnings and identical pin positions", () => {
    const d = obstacleCar();
    expect(runChecks(d)).toEqual([]);
    const pins: Record<string, Pin[]> = {};
    for (const p of d.parts) {
      pins[p.name] = partBox(p).pins.map((q): Pin => {
        const at = pinPoint(d, { part: p.id, pin: q.pin })!;
        return [q.pin, q.side, at.x, at.y];
      });
    }
    expect(pins).toEqual(WANT_PINS);
  });

  it("the power budget has one supply with every part", () => {
    const d = obstacleCar();
    const blocks = powerBudget(d);
    expect(blocks).toHaveLength(1);
    const [b] = blocks;
    expect(b.supplies).toHaveLength(1);
    expect(d.parts.find((p) => p.id === b.supplies[0])?.type).toBe("aa-pack-6");
    const labels = b.loads.map((l) => l.label);
    expect(labels.some((l) => l.startsWith("Arduino Uno"))).toBe(true);
    expect(labels.filter((l) => l.includes("L298N") && !l.includes("via")).length).toBe(1);
    for (const m of ["Left motor", "Right motor"]) {
      const hits = labels.filter((l) => l.includes(m));
      expect(hits).toHaveLength(1);
      expect(hits[0]).toContain("via");
      expect(hits[0]).toContain("L298N");
    }
    const sonar = labels.filter((l) => l.includes("HC-SR04"));
    expect(sonar).toHaveLength(1);
    expect(sonar[0]).toMatch(/via .*Uno/);
    expect(sonar[0]).toMatch(/5V/i);
    expect(runChecks(d)).toEqual([]);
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

  it("has no yuan overrides saved", () => {
    expect("pricesCny" in obstacleCar()).toBe(false);
    expect(JSON.stringify(obstacleCar())).not.toContain("pricesCny");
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

type Pin = [string, string, number, number]; // id, side, x, y (on the canvas)

// Every pin of the example, by part name, as the design had it before parts
// had ports.
const WANT_PINS: Record<string, Pin[]> = {
  "6×AA battery pack": [
    ["plus", "right", 168, 346], ["minus", "right", 168, 366],
  ],
  "Arduino Uno R3": [
    ["aref", "top", 250, 240], ["gnd3", "top", 270, 240], ["d13", "top", 290, 240], ["d12", "top", 310, 240],
    ["d11", "top", 330, 240], ["d10", "top", 350, 240], ["d9", "top", 370, 240], ["d8", "top", 390, 240],
    ["d7", "top", 410, 240], ["d6", "top", 430, 240], ["d5", "top", 450, 240], ["d4", "top", 470, 240],
    ["d3", "top", 490, 240], ["d2", "top", 510, 240], ["d1", "top", 530, 240], ["d0", "top", 550, 240],
    ["ioref", "bottom", 250, 328], ["reset", "bottom", 270, 328], ["3v3", "bottom", 290, 328], ["5v", "bottom", 310, 328],
    ["gnd1", "bottom", 330, 328], ["gnd2", "bottom", 350, 328], ["vin", "bottom", 370, 328], ["a0", "bottom", 390, 328],
    ["a1", "bottom", 410, 328], ["a2", "bottom", 430, 328], ["a3", "bottom", 450, 328], ["a4", "bottom", 470, 328],
    ["a5", "bottom", 490, 328],
  ],
  "HC-SR04 ultrasonic sensor": [
    ["vcc", "bottom", 250, 56], ["trig", "bottom", 270, 56], ["echo", "bottom", 290, 56], ["gnd", "bottom", 310, 56],
  ],
  "L298N motor driver": [
    ["vs", "bottom", 630, 336], ["gnd", "bottom", 650, 336], ["5v", "bottom", 670, 336], ["ena", "bottom", 690, 336],
    ["in1", "bottom", 710, 336], ["in2", "bottom", 730, 336], ["in3", "bottom", 750, 336], ["in4", "bottom", 770, 336],
    ["enb", "bottom", 790, 336], ["out1", "left", 620, 286], ["out2", "left", 620, 306], ["out3", "right", 800, 286],
    ["out4", "right", 800, 306],
  ],
  "Left motor": [
    ["m1", "left", 880, 86], ["m2", "left", 880, 106],
  ],
  "Right motor": [
    ["m1", "left", 880, 346], ["m2", "left", 880, 366],
  ],
};
