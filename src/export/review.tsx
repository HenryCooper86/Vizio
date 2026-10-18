import { assessInterface, INTERFACE_STATES } from "../model/interfaces";
import { evidenceFreshness } from "../model/evidence";
import { robotPoseSummary } from "../robotics/state";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import type { Project } from "../model/types";
import type { ConceptBrief } from "../model/review";
import type { PhysicalProfile } from "../model/prototyping";
import { resolvePhysicalProfile, isSupportedPhysicalMass } from "../model/physicalMaterials";
import { emptyReview } from "../model/review";
import { assetDefinition, vehicleDefinition } from "../assets/catalog";
import { modelMeta } from "../assets/modelStore";
import { mountDefinition, resolveHost, PORTS } from "../assets/interactions";
import { runChecks, DEFAULT_MIPI_MAX } from "../editor/checks";
import { BLOCK_SPECS } from "../behavior/model";
import {
  downloadBlob,
  safeFilename,
  portableProjectSvg,
  projectSvg,
} from "./export";
import { markdownText as markdown } from "./text";
import { calculateBudgets, fmtNumber, runtimeLabel } from "../budgets/budgets";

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
function physicalDetails(profile: PhysicalProfile | undefined): [string, string][] {
  const resolved = resolvePhysicalProfile(profile);
  const contact = (value: number | undefined, source: string) =>
    value === undefined
      ? "Unspecified; physics uses the disclosed simulation default"
      : `${value} (${source === "preset" ? "illustrative preset estimate" : "manual override"})`;
  const mass = resolved.massKg === undefined
    ? "Unknown; enter total mass or density and declared material volume"
    : `${resolved.massKg} (${resolved.massSource === "declared" ? "declared total" : "estimate: density × declared material volume"})`;
  return [
    ["Physical material preset", resolved.preset ? `${resolved.preset.label} v${resolved.preset.version} — illustrative modeling assumptions` : "None"],
    ["Total rigid-body mass (kg, including mounted components)", mass],
    ["Physics mass range", resolved.massKg === undefined ? "Unknown" : isSupportedPhysicalMass(resolved.massKg) ? "Within the solver's supported numeric range; not a validation of physical accuracy" : "Outside the supported numeric range; cannot be used for an unlocked Dynamic free root"],
    ["Density (kg/m³)", resolved.densityKgM3 === undefined ? "Unknown" : `${resolved.densityKgM3} (${resolved.densitySource === "preset" ? "illustrative preset estimate" : "manual override"})`],
    ["Declared total material volume (m³)", profile?.volumeM3 === undefined ? "Unknown; never inferred from model or collider bounds" : String(profile.volumeM3)],
    ["Friction coefficient", contact(resolved.friction, resolved.frictionSource)],
    ["Restitution", contact(resolved.restitution, resolved.restitutionSource)],
    ["Physical assumptions", "Manual total mass takes precedence. Density estimation assumes one uniform bulk material for the entire mounted rigid compound. Only the free root's profile governs that compound; locked members keep it fixed. Contact coefficients combine with the other surface; presets are not measurements, certifications or pair-specific data. This report executes no physical simulation."],
    ["Physical source / evidence", specified(profile?.source)],
  ];
}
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
  const budget = calculateBudgets(project);
  const behaviorModels = project.behavior?.models ?? [];
  const requirementTexts = new Map(
    review.requirements.map((r) => [r.id, r.text] as [string, string]),
  );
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
              ["Evidence freshness", evidenceFreshness(project, a)],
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
      title: "Interface declarations and assessment",
      entries: project.connections.length ? project.connections.map((connection) => {
        const assessment = assessInterface(project, connection);
        const details: [string, string][] = [
          ["Assessment", INTERFACE_STATES[assessment.state]],
          ["Conflicts", assessment.findings.join("; ") || "None declared"],
          ["Missing declarations", assessment.missing.join("; ") || "None"],
        ];
        for (const side of ["source", "target"] as const) {
          const endpoint = connection.declaration?.[side];
          details.push(
            [`${side} direction`, endpoint?.direction ?? "Unknown"],
            [`${side} voltage range (V)`, `${endpoint?.voltageMin ?? "Unknown"} – ${endpoint?.voltageMax ?? "Unknown"}`],
            [`${side} protocols`, endpoint?.protocols?.join(", ") || "Unknown"],
            [`${side} capacity (Mbps)`, String(endpoint?.bandwidthMbps ?? "Unknown")],
            [`${side} evidence source`, specified(endpoint?.source)],
          );
        }
        details.push(["Required bandwidth (Mbps)", String(connection.declaration?.demandMbps ?? "Unknown")]);
        return { heading: edgeName(connection.id), details };
      }) : [{ heading: "No interfaces recorded", details: [] }],
    },
    {
      title: "Revision-bound review comments",
      entries: review.comments?.length ? review.comments.map((comment) => ({
        heading: `${comment.resolved ? "Resolved" : "Open"} · ${comment.author}`,
        details: [
          ["Revision ID", comment.revisionId], ["Recorded", comment.createdAt],
          ["Comment", comment.text], ["Authority", "Local author declaration, not authenticated sign-off"],
        ],
      })) : [{ heading: "No revision comments recorded", details: [] }],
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
    {
      title: "System budgets from declared inputs",
      entries: [
        {
          heading: "Known totals and recording demand",
          details: [
            [
              "Mission duration",
              `${fmtNumber(budget.durationHours)} h${budget.durationAssumed ? " (assumed; not saved)" : ""}`,
            ],
            [
              "Known component draw",
              `${fmtNumber(budget.power.totalKnownDrawW)} W; omitted specifications are not zero`,
            ],
            [
              "Connected usable battery energy",
              budget.power.totalUsableWhOutOfRange
                ? "Outside the supported numeric range"
                : `${fmtNumber(budget.power.totalUsableWh)} Wh`,
            ],
            ["Limiting supplied-bus runtime", runtimeLabel(budget)],
            [
              "Known draw without a power source",
              `${fmtNumber(budget.power.unconnectedDrawW)} W`,
            ],
            [
              "Declared produced data",
              `${fmtNumber(budget.data.totalRateMbps)} Mbps`,
            ],
            [
              "Known recording volume",
              budget.storage.volumeOutOfRange
                ? "Outside the supported numeric range"
                : `${fmtNumber(budget.storage.volumeGB, 3)} decimal GB`,
            ],
            [
              "Declared storage",
              `${fmtNumber(budget.storage.totalStorageGB)} decimal GB; disconnected networks cannot share capacity`,
            ],
            [
              "Recording capacity",
              budget.storage.fits === false
                ? "At least one recording network exceeds its declared capacity"
                : budget.storage.volumeOutOfRange
                  ? "Unknown: recording volume is outside the supported numeric range"
                  : budget.storage.fits === null
                    ? "Unknown: no declared storage or incomplete recording inputs"
                    : "Known demand fits its recording networks",
            ],
            [
              "Producers without a recording path",
              budget.storage.unreachable
                .map(
                  (item) =>
                    `${item.label}: ${fmtNumber(item.dataRateMbps)} Mbps`,
                )
                .join("\n") || "None",
            ],
          ],
        },
        ...budget.power.buses.map((bus): Entry => ({
          heading: `Power bus: ${bus.memberLabels.join(", ")}`,
          details: [
            [
              "Known usable energy",
              bus.usableWhOutOfRange
                ? "Outside the supported numeric range"
                : `${fmtNumber(bus.usableWh)} Wh`,
            ],
            ["Known draw", `${fmtNumber(bus.drawW)} W`],
            [
              "Known-data runtime",
              bus.runtimeOutOfRange
                ? "Outside the supported numeric range"
                : bus.runtimeHours === null
                  ? "Not computable from known data"
                  : `${fmtNumber(bus.runtimeHours)} h; see uncertainty and ideal-bus assumptions`,
            ],
            [
              "Unknown draw",
              bus.unknownLoads.map((item) => item.label).join(", ") || "None",
            ],
            [
              "Unknown battery capacity",
              bus.unknownSources.map((item) => item.label).join(", ") || "None",
            ],
          ],
        })),
        ...budget.data.links.map((link): Entry => ({
          heading: `Data link: ${link.endpointLabels.join(" ↔ ")}`,
          details: [
            ["Known endpoint traffic", `${fmtNumber(link.loadMbps)} Mbps`],
            [
              "Declared capacity",
              link.capacityMbps === null
                ? "Unknown"
                : `${fmtNumber(link.capacityMbps)} Mbps (${link.capacityDeclaredBy === "one" ? "one-ended upper bound" : "both endpoints"})`,
            ],
            [
              "Known overload",
              link.oversubscribed
                ? "Yes"
                : "Not demonstrated; unknown specifications are not verified capacity",
            ],
            [
              "Known utilization",
              link.utilizationOutOfRange
                ? "Outside the supported numeric range"
                : link.utilization === null
                  ? "Unknown or zero capacity"
                  : `${fmtNumber(link.utilization * 100)}%`,
            ],
          ],
        })),
        ...budget.storage.islands
          .filter((island) => island.targets.length)
          .map((island): Entry => ({
            heading: `Recording network: ${island.memberLabels.join(", ")}`,
            details: [
              ["Known rate", `${fmtNumber(island.rateMbps)} Mbps`],
              [
                "Known recording volume",
                island.volumeOutOfRange
                  ? "Outside the supported numeric range"
                  : `${fmtNumber(island.volumeGB, 3)} decimal GB`,
              ],
              [
                "Reachable capacity",
                island.capacityGB === null
                  ? "Unknown"
                  : `${fmtNumber(island.capacityGB)} decimal GB`,
              ],
              [
                "Missing rates",
                island.unknownRateProducers
                  .map((item) => item.label)
                  .join(", ") || "None",
              ],
              [
                "Capacity check",
                island.fits === false
                  ? "Known demand exceeds declared capacity"
                  : island.volumeOutOfRange
                    ? "Unknown: volume outside the supported numeric range"
                    : island.fits === null
                      ? "Unknown"
                      : "Known demand fits",
              ],
            ],
          })),
        {
          heading: "Unknown inputs and assumptions",
          details: [
            [
              "Unknowns",
              budget.rows
                .filter((row) => row.unknownInputs.length)
                .map((row) => `${row.label}: ${row.unknownInputs.join(", ")}`)
                .join("\n") ||
                "No relevant missing inputs identified by the budget model",
            ],
            ["Assumptions", budget.assumptions.join("\n")],
          ],
        },
      ],
    },
    {
      title: "Declared hardware and physical profiles",
      entries: items
        .filter((item) => item.kind !== "note")
        .map((item): Entry => ({
          heading: item.label || item.asset,
          details: [
            [
              "Body behavior",
              item.physical?.body ??
                "Fixed obstacle by default; not a measured physical property",
            ],
            ...physicalDetails(item.physical),
            ...(item.kind === "component"
              ? ([
                  [
                    "Power draw (W)",
                    item.hardware?.powerW === undefined
                      ? "Unknown"
                      : String(item.hardware.powerW),
                  ],
                  [
                    "Battery energy (Wh)",
                    item.hardware?.batteryWh === undefined
                      ? "Unknown"
                      : String(item.hardware.batteryWh),
                  ],
                  [
                    "Usable battery (%)",
                    item.hardware?.usableBatteryPercent === undefined
                      ? "100% theoretical assumption, not measured usable capacity"
                      : String(item.hardware.usableBatteryPercent),
                  ],
                  [
                    "Produced data (Mbps)",
                    item.hardware?.dataRateMbps === undefined
                      ? "Unknown"
                      : String(item.hardware.dataRateMbps),
                  ],
                  [
                    "Data capacity (Mbps)",
                    item.hardware?.linkCapacityMbps === undefined
                      ? "Unknown"
                      : String(item.hardware.linkCapacityMbps),
                  ],
                  [
                    "Storage capacity (decimal GB)",
                    item.hardware?.storageGB === undefined
                      ? "Unknown"
                      : String(item.hardware.storageGB),
                  ],
                  [
                    "Hardware source / evidence",
                    specified(item.hardware?.source),
                  ],
                ] as [string, string][])
              : []),
          ],
        })),
    },
    {
      title: "Motion scenarios",
      entries: project.motion?.scenarios.length
        ? project.motion.scenarios.map((scenario) => ({
            heading: scenario.name,
            details: [
              ["Duration", `${scenario.duration} s`],
              [
                "Keyframes",
                scenario.keyframes
                  .map(
                    (frame) =>
                      `${frame.time} s — roots: ${Object.keys(frame.poses).map(itemName).join(", ") || "none"}; robot joints: ${Object.keys(frame.joints).map(itemName).join(", ") || "none"}`,
                  )
                  .join("\n") || "No keyframes",
              ],
              [
                "Boundary",
                "Sampled motion and approximate collision bounds are not continuous collision detection or a physical clearance certification.",
              ],
            ] as [string, string][],
          }))
        : [{ heading: "No motion scenarios authored", details: [] }],
    },
    {
      title: "Executable behavior models (authored specifications)",
      entries: [
        {
          heading: "Scope of this section",
          details: [
            [
              "Status",
              "Authored specifications only: model definitions, block parameters, solver settings, scenarios and check declarations as saved in the concept. No simulation was executed for this report and no check outcome is claimed here. Executed run results are exported separately as JSON or CSV from the Behavior dialog; this report has no access to the saved-run store.",
            ],
          ],
        },
        ...(behaviorModels.length
          ? behaviorModels.flatMap((model): Entry[] => {
              const blockName = (id: string) =>
                model.blocks.find((b) => b.id === id)?.name ??
                `Unresolved block (${id})`;
              const modelEntry: Entry = {
                heading: `${model.name} (${model.id})`,
                details: [
                  ["Description", specified(model.description)],
                  [
                    "Solver settings",
                    `${model.solver === "rk4" ? "Fixed-step RK4" : "Fixed-step Euler"}, step size ${model.stepSize} s, stop time ${model.stopTime} s`,
                  ],
                  [
                    "Blocks and parameters",
                    model.blocks
                      .map((block) => {
                        const spec = BLOCK_SPECS[block.kind];
                        const params = spec.parameters
                          .map((p) => `${p.label} = ${block.params[p.key]}`)
                          .join("; ");
                        return `${block.name} — ${spec.name}${block.unit ? `, unit "${block.unit}" (label only, not dimensional analysis)` : ""}${block.watch ? ", watched (logged in runs)" : ""}${params ? `: ${params}` : ""}`;
                      })
                      .join("\n") || "No blocks authored",
                  ],
                  [
                    "Connections",
                    model.wires
                      .map(
                        (wire) =>
                          `${blockName(wire.source)} → ${blockName(wire.target)} (${wire.input})`,
                      )
                      .join("\n") || "No wires authored",
                  ],
                  [
                    "Block equations",
                    [...new Set(model.blocks.map((block) => block.kind))]
                      .map(
                        (kind) =>
                          `${BLOCK_SPECS[kind].name}: ${BLOCK_SPECS[kind].help}`,
                      )
                      .join("\n") || "No blocks authored",
                  ],
                ],
              };
              const scenarioEntries = model.scenarios.map((scenario): Entry => ({
                heading: `Scenario ${scenario.name} — model ${model.name}`,
                details: [
                  [
                    "Parameter overrides",
                    scenario.overrides
                      .map((override) => {
                        const block = model.blocks.find(
                          (b) => b.id === override.blockId,
                        );
                        const label = block
                          ? (BLOCK_SPECS[block.kind].parameters.find(
                              (p) => p.key === override.param,
                            )?.label ?? override.param)
                          : `${override.param} (block removed; intent retained)`;
                        const target = override.blockId
                          ? blockName(override.blockId)
                          : "unassigned";
                        return `${target}: ${label} = ${override.value}`;
                      })
                      .join("\n") || "None",
                  ],
                  [
                    "Declared checks (not executed in this report)",
                    scenario.assertions
                      .map((assertion) => {
                        const target = assertion.blockId
                          ? blockName(assertion.blockId)
                          : "unassigned (block removed; intent retained)";
                        const requirement = assertion.requirementId
                          ? (requirementTexts.get(assertion.requirementId) ??
                            `Unresolved requirement (${assertion.requirementId})`)
                          : "none linked";
                        return `${assertion.name}: target ${target}; window ${assertion.start}–${assertion.end} s; inclusive range [${assertion.min}, ${assertion.max}]; requirement: ${requirement}`;
                      })
                      .join("\n") || "None declared",
                  ],
                ],
              }));
              return [modelEntry, ...scenarioEntries];
            })
          : [{ heading: "No behavior models authored", details: [] }]),
      ],
    },
  ];
}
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
