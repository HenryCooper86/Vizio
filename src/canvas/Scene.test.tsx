import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Scene, wrapText } from "./Scene";
import { VehicleArt } from "../assets/VehicleArt";
import { ComponentArt } from "../assets/ComponentArt";
import { VEHICLES, ASSETS } from "../assets/catalog";
import {
  createProject,
  createStarterProject,
  makeComponent,
  makeNote,
} from "../model/projects";
it("renders untrusted note content as plain SVG text", () => {
  const p = createProject();
  p.items = [
    { ...makeNote({ x: 0, y: 0 }), text: "<script>alert(1)</script>" },
  ];
  const markup = renderToStaticMarkup(
    <svg>
      <Scene project={p} idPrefix="test" />
    </svg>,
  );
  expect(markup).not.toContain("<script>");
  expect(markup).toContain("&lt;script&gt;");
  expect(markup).not.toContain("foreignObject");
});
it("wraps long words and preserves line breaks", () => {
  expect(wrapText("a".repeat(100), 25)).toHaveLength(4);
  expect(wrapText("One\n\nTwo", 25)).toEqual(["One", "", "Two"]);
});
it("renders parallel connections as separate smooth paths in exported scenes", () => {
  const p = createProject();
  p.vehicle = null;
  p.items = [
    {
      ...makeComponent("ecu", { x: 0, y: 0 }),
      id: "a",
      width: 100,
      height: 80,
    },
    {
      ...makeComponent("ivi", { x: 300, y: 150 }),
      id: "b",
      width: 100,
      height: 80,
    },
  ];
  p.connections = [
    {
      id: "data",
      source: "a",
      target: "b",
      kind: "data",
      sourcePort: "can",
      targetPort: "can",
      label: "",
      color: "#8499AB",
      arrow: true,
    },
    {
      id: "power",
      source: "a",
      target: "b",
      kind: "power",
      sourcePort: "power-in",
      targetPort: "power-in",
      label: "",
      color: "#8499AB",
      arrow: true,
    },
  ];
  const markup = renderToStaticMarkup(
    <svg>
      <Scene project={p} idPrefix="test" />
    </svg>,
  );
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  const paths = [...doc.querySelectorAll("path[marker-end]")].map((path) =>
    path.getAttribute("d"),
  );
  expect(paths).toHaveLength(2);
  expect(paths.every((path) => path?.includes("C"))).toBe(true);
  expect(paths[0]).not.toBe(paths[1]);
});
it.each(VEHICLES)(
  "renders both standalone views of $name in every style",
  ({ id }) => {
    for (const style of ["realistic", "cad", "stylized"] as const) {
      for (const view of ["top", "side"] as const) {
        const markup = renderToStaticMarkup(
          <svg>
            <VehicleArt asset={id} view={view} color="#CCD7E1" style={style} />
          </svg>,
        );
        const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
        expect(doc.querySelector("parsererror")).toBeNull();
        if (style === "realistic" && (id === "car" || id === "suv")) {
          const art = doc.querySelector(
            `[data-rendered-asset="${id}-${view}"]`,
          );
          expect(
            art?.querySelector(":scope > image")?.getAttribute("href"),
          ).toContain(`/${id}-${view}.png`);
          expect(
            art?.querySelector("mask image")?.getAttribute("href"),
          ).toContain(`/${id}-${view}-mask.png`);
          expect(art?.querySelector("image[filter][mask]")).not.toBeNull();
        } else {
          expect(
            doc.querySelector("path, rect, circle, polygon, ellipse"),
          ).not.toBeNull();
          expect(doc.querySelector("image")).toBeNull();
        }
      }
    }
  },
);
it.each(ASSETS)("renders standalone $name art in every style", ({ id }) => {
  for (const style of ["realistic", "cad", "stylized"] as const) {
    const markup = renderToStaticMarkup(
      <svg>
        <ComponentArt asset={id} color="#246BCE" style={style} />
      </svg>,
    );
    const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    if (
      style === "realistic" &&
      ["motorcyclehelmet", "bicyclehelmet", "rdkx5"].includes(id)
    ) {
      const art = doc.querySelector(`[data-rendered-asset="${id}"]`);
      expect(
        art?.querySelector(":scope > image")?.getAttribute("href"),
      ).toContain(`/${id}.png`);
      expect(art?.querySelector("mask image")?.getAttribute("href")).toContain(
        `/${id}-mask.png`,
      );
      expect(art?.querySelector("image[filter][mask]")).not.toBeNull();
    } else {
      expect(doc.querySelector("path, rect, circle, polygon")).not.toBeNull();
      expect(doc.querySelector("image")).toBeNull();
    }
  }
});
it("uses unique SVG IDs and excludes editor chrome", () => {
  const s = renderToStaticMarkup(
    <svg>
      <Scene project={createStarterProject()} idPrefix="test" />
    </svg>,
  );
  const ids = [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  expect(new Set(ids).size).toBe(ids.length);
  expect(s).not.toContain("data-selection");
});
it("styles connections by hardware kind with medium labels", () => {
  const p = createProject();
  const a = makeComponent("camera", { x: 0, y: 0 }),
    b = makeComponent("ecu", { x: 220, y: 0 });
  p.vehicle = null;
  p.items = [a, b];
  const edge = (
    id: string,
    kind: "power" | "data" | "control" | "wireless" | "mechanical",
    technology?: string,
  ) => ({
    id,
    source: a.id,
    target: b.id,
    kind,
    ...(technology ? { technology } : {}),
    label: "",
    arrow: true,
    color: "#8499AB",
  });
  p.connections = [
    edge("pw", "power", "12 V DC"),
    edge("da", "data", "CAN"),
    edge("ct", "control"),
    edge("wl", "wireless", "Wi-Fi"),
    edge("mc", "mechanical"),
  ];
  const markup = renderToStaticMarkup(
    <svg>
      <Scene project={p} idPrefix="kinds" />
    </svg>,
  );
  expect(markup).toContain('stroke="#E48937"');
  expect(markup).toContain("12 V DC");
  expect(markup).toContain('stroke-dasharray="7 5"');
  expect(markup).toContain('stroke-dasharray="2 4"');
  expect(markup).toContain("CAN");
  expect(markup).toContain("Wi-Fi");
  // Hardware links share smooth routes; mechanical links retain double lines.
  expect(markup).toMatch(/d="M[^"]*C[^"]*"/);
  expect(markup).toContain('opacity=".75"');
  // Legacy-free rendering keeps kind styling out of editor chrome.
  expect(markup).not.toContain("data-selection");
});
