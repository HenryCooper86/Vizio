import { expect, it } from "vitest";
import { createProject, makeComponent } from "../model/projects";
import type { Connection, Project } from "../model/types";
import { runChecks } from "./checks";

function fixture(): Project {
  const p = createProject();
  p.vehicle = null;
  p.items = [
    makeComponent("camera", { x: 0, y: 0 }),
    makeComponent("ecu", { x: 100, y: 0 }),
    makeComponent("battery", { x: 200, y: 0 }),
  ];
  return p;
}
function edge(
  p: Project,
  kind: "power" | "data",
  sourcePort: string,
  targetPort: string,
  technology: string,
): Connection {
  return {
    id: "review-link",
    source: p.items[0].id,
    target: p.items[1].id,
    kind,
    sourcePort,
    targetPort,
    technology,
    label: "",
    arrow: true,
    color: "#000000",
  };
}
it("reports input-to-input power wiring without treating either device as powered", () => {
  const p = fixture();
  p.connections = [edge(p, "power", "power-in", "power-in", "12 V DC")];
  const findings = runChecks(p);
  expect(
    findings.some(
      (f) =>
        f.connectionId === "review-link" &&
        f.id.startsWith("direction:") &&
        f.severity === "warning",
    ),
  ).toBe(true);
  for (const item of p.items.slice(0, 2))
    expect(findings.some((f) => f.id === `power:${item.id}`)).toBe(true);
});
it("reports HDMI on a CAN port and retains the unconnected-output finding", () => {
  const p = fixture();
  p.connections = [edge(p, "data", "video", "can", "HDMI")];
  const findings = runChecks(p);
  expect(
    findings.some(
      (f) =>
        f.connectionId === "review-link" &&
        f.id.startsWith("medium:") &&
        f.severity === "warning",
    ),
  ).toBe(true);
  expect(findings.some((f) => f.id === `output:${p.items[0].id}`)).toBe(true);
});
it("explicitly reports unknown medium compatibility for generic hardware", () => {
  const p = fixture();
  p.connections = [edge(p, "data", "video", "can", "CAN")];
  expect(
    runChecks(p).some(
      (f) =>
        f.connectionId === "review-link" &&
        f.id.startsWith("unknown:") &&
        f.severity === "info",
    ),
  ).toBe(true);
});
it("does not clear a sensor output when the only data link is incoming", () => {
  const p = fixture();
  p.connections = [
    {
      ...edge(p, "data", "can", "video", "CAN"),
      source: p.items[1].id,
      target: p.items[0].id,
    },
  ];
  expect(runChecks(p).some((f) => f.id === `output:${p.items[0].id}`)).toBe(
    true,
  );
});
it("does not confuse a source's outgoing power domains with received feeds", () => {
  const p = fixture();
  p.connections = p.items
    .slice(0, 2)
    .map((item, n) => ({
      ...edge(p, "power", "power-out", "power-in", n ? "48 V DC" : "12 V DC"),
      id: `feed-${n}`,
      source: p.items[2].id,
      target: item.id,
    }));
  expect(runChecks(p).some((f) => f.id === `domain:${p.items[2].id}`)).toBe(
    false,
  );
  expect(runChecks(p).some((f) => f.id === `power:${p.items[0].id}`)).toBe(
    false,
  );
});
