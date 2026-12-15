// The ready glow: a colour per part, drawn on screen only, with the card
// saying it in words.

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import { obstacleCar } from "../examples/obstacleCar";
import { diagramSvg } from "../export/diagramSvg";
import { summaryHtml } from "../export/summary";
import { LangProvider } from "../i18n/LangProvider";
import { CATALOG } from "../parts/catalog";
import { Diagram } from "./Diagram";
import { BEAT_S, glowColor, iconMotion, iconRun, spinSeconds } from "./glow";
import type { SimVisual } from "../sim/types";
import { readFileSync } from "node:fs";
import { DARK, LIGHT, STUDIO } from "./palette";
import { KIND_LOOK, partLook } from "./partLook";
import { ICON_NODES } from "./partIcons";
import { CUSTOM_CATEGORIES } from "../parts/custom";
import { resetCustomParts } from "../parts/customRegistry";
import { SENSOR_ID, sensor, useLibrary } from "../parts/customTesting";

function draw(design = obstacleCar(), lang: "en" | "zh" = "en", selection: Parameters<typeof Diagram>[0]["selection"] = null) {
  const warnings = runChecks(design, lang);
  const r = render(
    <LangProvider initial={lang}>
      <Diagram
        design={design}
        warnings={warnings}
        selection={selection}
        highlight={null}
        readOnly={false}
        onSelect={() => {}}
        onPreview={() => {}}
        onCommit={() => {}}
        onApply={() => {}}
      />
    </LangProvider>,
  );
  return { ...r, warnings };
}

describe("glowColor", () => {
  it("names only catalog parts and falls back to the kind colour", () => {
    const ids = new Set(CATALOG.map((p) => p.id));
    for (const p of CATALOG) expect(glowColor(p.id)).toMatch(/^#[0-9A-F]{6}$/i);
    expect(glowColor("hc-sr04")).not.toBe(KIND_LOOK.Sensors.color);
    expect(glowColor("l298n")).toBe(LIGHT.glow.lime);
    expect(glowColor("tt-gear-motor")).toBe(KIND_LOOK.Motors.color);
    expect(glowColor("sg90")).toBe(KIND_LOOK.Motors.color);
    expect(glowColor("arduino-uno-r3")).toBe(KIND_LOOK.Boards.color);
    expect(glowColor("no-such-part")).toBe(KIND_LOOK.Helpers.color);
    expect(ids.has("hc-sr04")).toBe(true);
  });

  it("is deep on the light canvas and bright on the dark one, each hue readable (≥ 3:1 light, ≥ 4.5:1 dark)", () => {
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const lum = (h: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    for (const hue of Object.keys(LIGHT.glow) as (keyof typeof LIGHT.glow)[]) {
      expect(contrast(LIGHT.glow[hue], LIGHT.canvas), `${hue} on light`).toBeGreaterThanOrEqual(3);
      expect(contrast(DARK.glow[hue], DARK.canvas), `${hue} on dark`).toBeGreaterThanOrEqual(4.5);
      expect(LIGHT.glow[hue]).not.toBe(DARK.glow[hue]);
    }
    expect(glowColor("hc-sr04", DARK)).toBe(DARK.glow.sky);
    expect(glowColor("hc-sr04")).toBe(LIGHT.glow.sky);
  });
});

describe("a ready part never looks wrong", () => {
  it("no catalog part glows in the red-to-orange range of the danger and warning colours, in either theme", () => {
    // Hue in degrees; greys (boards) have no hue to mistake.
    const hue = (hex: string): number | null => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      if (d < 0.2) return null;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    // The warning orange is at 28°, the danger red near 3°: keep clear of 340°..40°.
    expect(hue(LIGHT.warning)).toBeLessThan(40);
    for (const palette of [LIGHT, DARK])
      for (const p of CATALOG) {
        const h = hue(glowColor(p.id, palette));
        if (h === null) continue;
        expect(h > 40 && h < 340, `${p.id} glows at ${Math.round(h)}°`).toBe(true);
      }
    // The maker's own parts glow by their kind, whichever of the five it is (R151).
    for (const category of CUSTOM_CATEGORIES) {
      useLibrary({ ...sensor(), category });
      for (const palette of [LIGHT, DARK]) {
        const h = hue(glowColor(SENSOR_ID, palette));
        if (h === null) continue;
        expect(h > 40 && h < 340, `an own ${category} part glows at ${Math.round(h)}°`).toBe(true);
      }
    }
    resetCustomParts();
  });

  it("every own part has the one \"your part\" glyph, in its kind's colours", () => {
    useLibrary({ ...sensor(), category: "Motors" });
    const look = partLook(SENSOR_ID);
    expect(look.icon).toBe(ICON_NODES["part-own"]);
    expect(look.color).toBe(KIND_LOOK.Motors.color);
    resetCustomParts();
  });
});

describe("iconMotion and iconRun (R195)", () => {
  it("only a motor or LiDAR icon can turn; every other icon stays still", () => {
    expect(iconMotion("tt-gear-motor")).toBe("spin");
    expect(iconMotion("n20-encoder-motor")).toBe("spin");
    expect(iconMotion("ld19-lidar")).toBe("spin");
    // A stepper's console state is an angle, not a speed: its badge turns, its icon doesn't.
    expect(iconMotion("nema17-stepper")).toBeNull();
    for (const t of ["sg90", "sts3215", "hc-sr04", "ssd1306-oled-i2c", "arduino-uno-r3", "lipo-2s", "l298n", "push-button-6mm", "no-such-part"])
      expect(iconMotion(t), t).toBeNull();
    for (const p of CATALOG) expect([null, "spin"]).toContain(iconMotion(p.id));
  });

  it("runs only while the console has the part doing something", () => {
    expect(iconRun("tt-gear-motor", undefined)).toBeNull();
    expect(iconRun("tt-gear-motor", { kind: "motor", speed: 0 })).toBeNull();
    expect(iconRun("tt-gear-motor", { kind: "motor", speed: 0.02 })).toBeNull();
    expect(iconRun("tt-gear-motor", { kind: "motor", speed: 1 })).toEqual({ motion: "spin", seconds: BEAT_S, reverse: false });
    expect(iconRun("tt-gear-motor", { kind: "motor", speed: -0.5 })).toEqual({ motion: "spin", seconds: 3.2, reverse: true });
    expect(iconRun("ld19-lidar", { kind: "lidar", sweeping: true, angle: 0 })).toEqual({ motion: "spin", seconds: BEAT_S, reverse: false });
    expect(iconRun("ld19-lidar", { kind: "lidar", sweeping: false, angle: 0 })).toBeNull();
    // A part whose icon never turns, whatever its state.
    expect(iconRun("sg90", { kind: "servo", angle: 30 })).toBeNull();
  });

  it("turns in steps of a tenth of full speed, so a wavering speed never restarts the turn", () => {
    expect(spinSeconds(0.49)).toBe(spinSeconds(0.52));
    expect(spinSeconds(-0.49)).toBe(spinSeconds(0.5));
    expect(spinSeconds(1)).toBe(BEAT_S);
    expect(spinSeconds(0.06)).toBe(BEAT_S * 10);
    expect(spinSeconds(3)).toBe(BEAT_S);
  });

  it("is the same tempo as the stylesheet's beat", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(new RegExp(`\\.diagram-view \\{ --beat: ${BEAT_S}s; \\}`));
  });
});

describe("the glow on screen", () => {
  it("every ready part of the car glows in its colour; nothing else does", () => {
    const d = obstacleCar();
    const { container } = draw(d);
    const ready = readyParts(d, runChecks(d));
    for (const p of d.parts) {
      const el = container.querySelector(`[data-part="${p.id}"]`)!;
      expect(el.getAttribute("data-ready")).toBe(ready.has(p.id) ? "true" : null);
      const glow = el.querySelector(".part-glow");
      if (ready.has(p.id)) {
        expect(glow).not.toBeNull();
        expect(glow!.querySelector("rect")!.getAttribute("stroke")).toBe(glowColor(p.type, STUDIO));
        expect(glow!.getAttribute("pointer-events")).toBe("none");
      } else expect(glow).toBeNull();
    }
    expect(container.querySelectorAll("[data-ready]").length).toBe(d.parts.length);
  });

  it("a ready part's icon stays still while nothing runs; a motor's turns only while the console turns it (R195)", () => {
    const d = obstacleCar();
    expect(draw(d).container.querySelector("[data-icon-motion]")).toBeNull();
    const [left, right] = d.parts.filter((p) => p.type === "tt-gear-motor");
    const sim = new Map<string, SimVisual>([
      [left.id, { kind: "motor", speed: -1 }],
      [right.id, { kind: "motor", speed: 0 }],
    ]);
    const { container } = render(
      <Diagram design={d} warnings={runChecks(d)} selection={null} highlight={null} readOnly={false} sim={sim}
        onSelect={() => {}} onPreview={() => {}} onCommit={() => {}} onApply={() => {}} />,
    );
    const turning = container.querySelectorAll<SVGGElement>("[data-icon-motion]");
    expect(turning).toHaveLength(1);
    expect(turning[0].closest("[data-part]")!.getAttribute("data-part")).toBe(left.id);
    expect(turning[0].getAttribute("class")).toBe("part-icon-spin");
    expect(turning[0].style.animationDuration).toBe(`${BEAT_S}s`);
    expect(turning[0].style.animationDirection).toBe("reverse");
  });

  it("a part with a to-finish todo has no glow", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const sonar = b.add("hc-sr04");
    b.wire([sonar, "vcc"], [uno, "5v"]);
    b.wire([sonar, "gnd"], [uno, "gnd1"]);
    const { container } = draw(b.design);
    expect(container.querySelector(`[data-part="${sonar}"] .part-glow`)).toBeNull();
    expect(container.querySelector(`[data-part="${uno}"] .part-glow`)).not.toBeNull();
  });

  it("the card says a ready part is ready, in both languages", () => {
    const d = obstacleCar();
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!;
    const en = draw(d, "en", { kind: "part", id: uno.id });
    expect(en.getByText("Ready: powered, wired, nothing to fix.")).toBeInTheDocument();
    en.unmount();
    const zh = draw(d, "zh", { kind: "part", id: uno.id });
    expect(zh.getByText("已就绪：已供电、已连接，没有需要修改的地方。")).toBeInTheDocument();
  });

  it("a not-ready part's card has no ready line", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const sonar = b.add("hc-sr04");
    b.wire([sonar, "vcc"], [uno, "5v"]);
    const { container } = draw(b.design, "en", { kind: "part", id: uno });
    expect(container.querySelector(".card-ready")).toBeNull();
  });
});

describe("exports never glow", () => {
  it("the SVG export and the summary of the car carry no glow or ready mark", () => {
    const d = obstacleCar();
    for (const out of [diagramSvg(d), diagramSvg(d, "zh"), summaryHtml(d)]) {
      expect(out).not.toContain("part-glow");
      expect(out).not.toContain("data-ready");
      expect(out).not.toContain("part-icon-");
      expect(out).not.toContain("data-icon-motion");
    }
  });
});
