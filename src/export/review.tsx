import { robotPoseSummary } from "../robotics/state";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import type { Project } from "../model/types";
import type { ConceptBrief } from "../model/review";
import { emptyReview } from "../model/review";
import { assetDefinition, vehicleDefinition } from "../assets/catalog";
import { modelMeta } from "../assets/modelStore";
import { mountDefinition, resolveHost, PORTS } from "../assets/interactions";
import { runChecks, DEFAULT_MIPI_MAX } from "../editor/checks";
import {
  downloadBlob,
  safeFilename,
  portableProjectSvg,
  projectSvg,
} from "./export";

export const BRIEF_FIELDS: [keyof ConceptBrief, string][] = [
  ["targetUser", "Target user"],
  ["problem", "Problem"],
  ["outcome", "Intended outcome"],
  ["scenario", "Operating scenario"],
  ["constraints", "Constraints"],
  ["reviewQuestion", "Engineering review question"],
];
type Entry = { heading: string; details: [string, string][] };
type Section = { title: string; entries: Entry[] };
const specified = (text: string | undefined) =>
  text?.trim() ? text : "Not specified";
export function reviewSections(project: Project): Section[] {
  const review = project.review ?? emptyReview();
  const items = [
    ...(project.vehicle ? [project.vehicle] : []),
    ...project.items,
  ];
  const byId = new Map(items.map((i) => [i.id, i]));
  const itemName = (id: string) =>
    byId.get(id)?.label || byId.get(id)?.kind || `Unresolved item (${id})`;
  const edgeName = (id: string) => {
    const c = project.connections.find((c) => c.id === id);
    return c
      ? `${itemName(c.source)} → ${itemName(c.target)}${c.label ? ` (${c.label})` : ""}`
      : `Unresolved connection (${id})`;
  };
  const list = (ids: string[], label: (id: string) => string) =>
    ids.length ? ids.map(label).join("; ") : "None linked";
  const links = (r: {
    itemIds: string[];
    connectionIds: string[];
  }): [string, string][] => [
    ["Linked items", list(r.itemIds, itemName)],
    ["Linked connections", list(r.connectionIds, edgeName)],
  ];
  const findings = runChecks(project);
  const portName = (itemId: string, id: string | undefined) => {
    const item = byId.get(itemId);
    return id
      ? ((item?.kind === "component"
          ? PORTS[item.asset]?.find((p) => p.id === id)?.label
          : undefined) ?? id)
      : "Not specified";
  };
  return [
    {
      title: "Concept brief",
      entries: BRIEF_FIELDS.map(([key, label]) => ({
        heading: label,
        details: [["", specified(review.brief[key])]],
      })),
    },
    {
      title: "Requirements and verification plans",
      entries: review.requirements.length
        ? review.requirements.map((r, n) => ({
            heading: `Requirement ${n + 1}: ${specified(r.text)}`,
            details: [
              ["Verification plan", specified(r.verification)],
              ...links(r),
              ...(!r.itemIds.length && !r.connectionIds.length
                ? [
                    [
                      "Allocation",
                      "Unallocated: no hardware or connection linked.",
                    ] as [string, string],
                  ]
                : []),
            ],
          }))
        : [{ heading: "No requirements recorded", details: [] }],
    },
    {
      title: "Assumptions and evidence",
      entries: review.assumptions.length
        ? review.assumptions.map((a, n) => ({
            heading: `Assumption ${n + 1}: ${specified(a.text)}`,
            details: [
              ["Evidence status", a.status],
              ["Evidence / source", specified(a.evidence)],
              ...links(a),
              [
                "Linked requirements",
                list(
                  a.requirementIds,
                  (id) =>
                    review.requirements.find((r) => r.id === id)?.text ??
                    `Unresolved requirement (${id})`,
                ),
              ],
            ],
          }))
        : [{ heading: "No assumptions recorded", details: [] }],
    },
    {
      title: "Components and mounting",
      entries: items
        .filter((i) => i.kind !== "note")
        .map((i) => {
          const definition =
            i.kind === "vehicle"
              ? vehicleDefinition(i.asset)
              : assetDefinition(i.asset);
          const uploaded =
            i.asset === "custom" ? modelMeta(i.customModelId) : null;
          const host =
            i.kind === "component" && i.mount
              ? resolveHost(project, i.mount.hostId)
              : null;
          const mount =
            host && i.kind === "component" && i.mount
              ? mountDefinition(host, i.mount.mountId)
              : null;
          return {
            heading: itemName(i.id),
            details: [
              ["Hardware", uploaded?.name ?? definition.name],
              ...(i.kind === "component" && i.articulation
                ? [
                    [
                      "Pose",
                      robotPoseSummary(i)
                        .map(
                          (c) =>
                            `${c.label}: ${Number(c.value.toFixed(1))}${c.unit === "deg" ? "°" : " mm"}`,
                        )
                        .join("; "),
                    ] as [string, string],
                  ]
                : []),
              [
                "Mount",
                host
                  ? `${itemName(host.id)} · ${mount?.label ?? "Unresolved mount"}`
                  : "Free placement",
              ],
              ...(i.kind === "component" && assetDefinition(i.asset).sourceUrl
                ? [
                    [
                      "Product reference",
                      assetDefinition(i.asset).sourceUrl!,
                    ] as [string, string],
                  ]
                : []),
            ],
          };
        }),
    },
    {
      title: "Connections",
      entries: project.connections.length
        ? project.connections.map((c) => ({
            heading: edgeName(c.id),
            details: [
              ["Kind", c.kind],
              ["Medium", specified(c.technology)],
              ["Source port", portName(c.source, c.sourcePort)],
              ["Target port", portName(c.target, c.targetPort)],
            ],
          }))
        : [{ heading: "No connections recorded", details: [] }],
    },
    {
      title: "Prototype checks",
      entries: [
        {
          heading: "Advisory settings",
          details: [
            [
              "Disabled packs",
              project.advisories?.disabledPacks?.join(", ") || "None",
            ],
            [
              "MIPI distance threshold",
              `${project.advisories?.mipiMaxLength ?? DEFAULT_MIPI_MAX} m (illustrative straight-line 3D separation)`,
            ],
          ],
        },
        ...(findings.length
          ? findings.map((f) => ({
              heading: `${f.severity}: ${f.message}`,
              details: [
                ...(f.itemId
                  ? [["Item", itemName(f.itemId)] as [string, string]]
                  : []),
                ...(f.connectionId
                  ? [
                      ["Connection", edgeName(f.connectionId)] as [
                        string,
                        string,
                      ],
                    ]
                  : []),
              ],
            }))
          : [{ heading: "No findings in enabled packs", details: [] }]),
      ],
    },
  ];
}
/** Encode raw HTML and Markdown control syntax in user-provided report text. */
const markdown = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\\`*_\[\]#|]/g, "\\$&");
export function reviewMarkdown(project: Project): string {
  const lines = [
    `# ${markdown(project.name)} — engineering review`,
    "",
    `Concept: ${markdown(project.id)}`,
    `Last edited: ${project.updatedAt}`,
    "",
    "Illustrative concept. Vizio does not certify engineering designs. Evidence statuses and verification plans are user declarations.",
    "",
  ];
  for (const section of reviewSections(project)) {
    lines.push(`## ${section.title}`, "");
    for (const entry of section.entries) {
      lines.push(`### ${markdown(entry.heading)}`, "");
      for (const [label, value] of entry.details)
        lines.push(`${label ? `${label}: ` : ""}${markdown(value)}`, "");
    }
  }
  return lines.join("\n");
}
export function ReviewReportContent({
  project,
  svg,
  drawing,
}: {
  project: Project;
  svg?: string;
  drawing?: ReactNode;
}) {
  return (
    <article className="review-report">
      <h1>{project.name}</h1>
      <p className="report-subtitle">Engineering review</p>
      <p>
        Concept: {project.id}
        <br />
        Last edited: {project.updatedAt}
      </p>
      <p className="report-boundary">
        Illustrative concept. Vizio does not certify engineering designs.
        Evidence statuses and verification plans are user declarations.
      </p>
      {(svg || drawing) && (
        <figure>
          {drawing ?? (
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg!)}`}
              alt="2D concept layout"
            />
          )}
          <figcaption>
            2D concept layout. Placement and geometry are illustrative.
          </figcaption>
        </figure>
      )}
      {reviewSections(project).map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.entries.map((entry, n) => (
            <div className="report-entry" key={n}>
              <h3>{entry.heading}</h3>
              <dl>
                {entry.details.map(([label, value], n) => (
                  <div key={n}>
                    {label && <dt>{label}</dt>}
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </section>
      ))}
    </article>
  );
}
export const REPORT_CSS = `body{margin:0;background:#f3f6f8;color:#263746;font:15px/1.55 system-ui,sans-serif}.review-report{max-width:900px;margin:24px auto;background:white;padding:36px}h1{font-size:30px;margin:0}h2{color:#246bce;font-size:20px;border-bottom:1px solid #ccd7e1;padding-bottom:8px;margin-top:30px}h3{font-size:16px;margin:0 0 8px}.report-subtitle{color:#617583;font-size:18px;margin-top:4px}.report-entry{margin:20px 0;break-inside:avoid}.report-boundary{padding:12px;background:#f3f6f8}dl{margin:0}dl>div{margin:8px 0}dt{font-weight:600}dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}figure{margin:24px 0}img{display:block;max-width:100%;max-height:600px;margin:auto}figcaption{color:#617583;font-size:13px}@media print{body{background:white}.review-report{margin:0;padding:0;max-width:none}}@media(max-width:600px){.review-report{margin:0;padding:20px}}`;
export function reviewHtml(
  project: Project,
  svg = projectSvg(project),
): string {
  return `<!doctype html>${renderToStaticMarkup(
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <meta
          httpEquiv="Content-Security-Policy"
          content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"
        />
        <title>{project.name} — engineering review</title>
        <style>{REPORT_CSS}</style>
      </head>
      <body>
        <ReviewReportContent project={project} svg={svg} />
      </body>
    </html>,
  )}`;
}
export async function downloadReviewHtml(project: Project) {
  const svg = await portableProjectSvg(project);
  downloadBlob(
    new Blob([reviewHtml(project, svg)], { type: "text/html;charset=utf-8" }),
    `${safeFilename(project.name)}-review.html`,
  );
}
export function downloadReviewMarkdown(project: Project) {
  downloadBlob(
    new Blob([reviewMarkdown(project)], {
      type: "text/markdown;charset=utf-8",
    }),
    `${safeFilename(project.name)}-review.md`,
  );
}
