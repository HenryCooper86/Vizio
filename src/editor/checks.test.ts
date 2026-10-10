import { describe, expect, it } from "vitest";
import { runChecks } from "./checks";
import { applyCommand } from "./commands";
import { createTemplate } from "../model/templates";
import type { ComponentItem, Project } from "../model/types";

function byAsset(p: ReturnType<typeof createTemplate>, asset: string) {
  return p.items.find(
    (i): i is ComponentItem => i.kind === "component" && i.asset === asset,
  )!;
}

describe("prototype checks", () => {
  it("reports unpowered electronics and unconnected sensor outputs", () => {
    const p = createTemplate("helmet");
    const imu = byAsset(p, "imu");
    const camera = byAsset(p, "microcamera");
    const radar = byAsset(p, "compactradar");
    const findings = runChecks(p);
    expect(findings.some((f) => f.id === `power:${imu.id}` && f.severity === "warning")).toBe(true);
    expect(findings.some((f) => f.id === `output:${camera.id}` && f.severity === "info")).toBe(true);
    expect(findings.some((f) => f.id === `output:${radar.id}` && f.severity === "info")).toBe(true);
    // The battery powers the camera and radar; it has no power-in port.
    expect(findings.some((f) => f.itemId === byAsset(p, "compactbattery").id)).toBe(false);
  });

  it("clears findings once power and data are wired", () => {
    const p = createTemplate("helmet");
    const imu = byAsset(p, "imu");
    const camera = byAsset(p, "microcamera");
    const powered = applyCommand(p, {
      type: "connect",
      source: byAsset(p, "compactbattery").id,
      target: imu.id,
      kind: "power",
      technology: "12 V DC",
    });
    expect(runChecks(powered).some((f) => f.id === `power:${imu.id}`)).toBe(false);
    const wired = applyCommand(powered, {
      type: "connect",
      source: camera.id,
      target: imu.id,
      kind: "data",
      technology: "MIPI CSI-2",
    });
    expect(runChecks(wired).some((f) => f.id === `output:${camera.id}`)).toBe(false);
  });

  it("reports bindings that no longer resolve", () => {
    const p = createTemplate("helmet");
    const camera = byAsset(p, "microcamera");
    const broken = {
      ...structuredClone(p),
      items: p.items.map((i) =>
        i.id === camera.id && i.kind === "component"
          ? { ...i, mount: { hostId: i.mount!.hostId, mountId: "ghost" } }
          : i,
      ) as Project["items"],
    };
    expect(runChecks(broken).some((f) => f.id === `mount:${camera.id}` && f.severity === "warning")).toBe(true);
  });
});
