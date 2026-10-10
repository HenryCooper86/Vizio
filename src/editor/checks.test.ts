import { describe, expect, it } from "vitest";
import { loadDisabledPacks, packOf, runChecks, saveDisabledPacks } from "./checks";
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

describe("medium and port sanity checks", () => {
  it("flags GMSL2 links that do not originate from a camera", () => {
    const p = createTemplate("helmet");
    const camera = byAsset(p, "microcamera");
    const imu = byAsset(p, "imu");
    const edge = {
      id: "g1",
      source: imu.id,
      target: camera.id,
      kind: "data" as const,
      technology: "GMSL2",
      label: "",
      arrow: true,
      color: "#000000",
    };
    p.connections = [edge];
    const findings = runChecks(p);
    expect(
      findings.some((f) => f.id === `gmsl:${edge.id}` && f.severity === "warning"),
    ).toBe(true);
    // The same link from the camera is fine.
    const flipped = { ...edge, source: camera.id, target: imu.id };
    p.connections = [flipped];
    expect(runChecks(p).some((f) => f.id === `gmsl:${edge.id}`)).toBe(false);
  });

  it("advises against long MIPI CSI-2 runs using 3D distance", () => {
    const p = createTemplate("helmet");
    const camera = byAsset(p, "microcamera");
    const imu = byAsset(p, "imu");
    imu.pose3d = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
    camera.pose3d = { x: 2.5, y: 0, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
    const edge = {
      id: "m1",
      source: camera.id,
      target: imu.id,
      kind: "data" as const,
      technology: "MIPI CSI-2",
      label: "",
      arrow: true,
      color: "#000000",
    };
    p.connections = [edge];
    expect(
      runChecks(p).some((f) => f.id === `mipi:${edge.id}` && f.message.includes("2.5")),
    ).toBe(true);
    camera.pose3d = { ...camera.pose3d, x: 0.4 };
    expect(runChecks(p).some((f) => f.id === `mipi:${edge.id}`)).toBe(false);
  });

  it("warns when two connections share one non-bus port", () => {
    const p = createTemplate("helmet");
    const battery = byAsset(p, "compactbattery");
    const camera = byAsset(p, "microcamera");
    const imu = byAsset(p, "imu");
    const power = (id: string, target: string, port?: string) => ({
      id,
      source: battery.id,
      target,
      kind: "power" as const,
      technology: "12 V DC",
      ...(port ? { targetPort: port } : {}),
      label: "",
      arrow: true,
      color: "#000000",
    });
    p.connections = [
      power("e1", camera.id, "power-in"),
      power("e2", camera.id, "power-in"),
    ];
    const findings = runChecks(p);
    expect(
      findings.some(
        (f) =>
          f.id === `port:${camera.id}:power-in` &&
          f.severity === "warning" &&
          f.message.includes("2 connections"),
      ),
    ).toBe(true);
    // Bus ports may fan out; distinct ports may hold one link each.
    expect(
      findings.some((f) => f.id.startsWith("port:") && f.itemId === imu.id),
    ).toBe(false);
  });
});

describe("power domain checks", () => {
  it("warns when one device mixes 12 V and 48 V feeds", () => {
    const p = createTemplate("helmet");
    const battery = byAsset(p, "compactbattery");
    const camera = byAsset(p, "microcamera");
    const feed = (id: string, medium: string) => ({
      id: `e-${id}-${medium}`,
      source: battery.id,
      target: camera.id,
      kind: "power" as const,
      technology: medium,
      label: "",
      arrow: true,
      color: "#000000",
    });
    p.connections = [feed("a", "12 V DC"), feed("b", "48 V DC")];
    const findings = runChecks(p);
    expect(
      findings.some(
        (f) =>
          f.id === `domain:${camera.id}` &&
          f.message.includes("12 V DC and 48 V DC"),
      ),
    ).toBe(true);
    // A single domain is fine even when the source is shared.
    p.connections = [feed("a", "12 V DC")];
    expect(runChecks(p).some((f) => f.id.startsWith("domain:"))).toBe(false);
  });

  it("notes idle power sources that feed nothing", () => {
    const p = createTemplate("helmet");
    // Remove every connection so the battery feeds nothing.
    p.connections = [];
    const battery = byAsset(p, "compactbattery");
    const findings = runChecks(p);
    expect(
      findings.some((f) => f.id === `source:${battery.id}` && f.severity === "info"),
    ).toBe(true);
  });
});

describe("advisory packs", () => {
  const memory = (): Storage =>
    ({
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => delete store[k],
      length: 0,
      clear: () => {},
      key: () => null,
    }) as unknown as Storage;
  let store: Record<string, string> = {};
  it("maps every finding id to a pack", () => {
    const p = createTemplate("helmet");
    const findings = runChecks(p);
    expect(findings.length).toBeGreaterThan(0);
    for (const finding of findings) expect(packOf(finding)).not.toBeNull();
  });

  it("persists disabled packs and tolerates corrupt storage", () => {
    const storage = memory();
    saveDisabledPacks(storage, new Set(["wiring", "bogus"]));
    expect([...loadDisabledPacks(storage)]).toEqual(["wiring"]);
    storage.setItem("vizio.checks.disabled", "{not json");
    expect(loadDisabledPacks(storage).size).toBe(0);
    expect(loadDisabledPacks(undefined).size).toBe(0);
  });
});
