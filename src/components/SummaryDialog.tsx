import { useState } from "react";
import { Copy, Download, FileSpreadsheet, FileText } from "lucide-react";
import type { Project } from "../model/types";
import { Dialog } from "./Dialog";
import {
  hostDisplayName,
  mountDefinition,
  resolveHost,
  portsOf,
} from "../assets/interactions";
import { assetDefinition } from "../assets/catalog";

/**
 * Component-and-wiring list derived from the document, copyable as Markdown
 * and downloadable for engineering discussion. It can never disagree with the
 * canvas because both read the same project.
 */
export function SummaryDialog({
  project,
  onClose,
  onError,
}: {
  project: Project;
  onClose: () => void;
  onError: (message: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const components = project.items.filter((i) => i.kind === "component");
  const hardwareCounts = new Map<string, number>();
  for (const item of components) {
    const key =
      item.asset === "custom" ? `custom:${item.customModelId}` : item.asset;
    hardwareCounts.set(key, (hardwareCounts.get(key) ?? 0) + 1);
  }
  const name = (id: string) => {
    const item = project.items.find((i) => i.id === id);
    return item?.kind === "component"
      ? item.label || assetDefinition(item.asset).name
      : id;
  };
  const portLabel = (
    asset: string,
    portId: string | undefined,
  ): string | null => {
    if (!portId) return null;
    const port = portsOf(asset).find((p) => p.id === portId);
    return port ? port.label : portId;
  };
  async function copy() {
    const { summaryMarkdown } = await import("../export/export");
    try {
      await navigator.clipboard.writeText(summaryMarkdown(project));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onError(
        "Copying is unavailable in this browser. Use the download instead.",
      );
    }
  }
  async function download() {
    try {
      const { downloadMarkdown } = await import("../export/export");
      downloadMarkdown(project);
    } catch (e) {
      onError(
        e instanceof Error ? e.message : "The download failed. Try again.",
      );
    }
  }
  async function downloadBom() {
    try {
      const { downloadBomCsv } = await import("../export/export");
      downloadBomCsv(project);
    } catch (e) {
      onError(
        e instanceof Error ? e.message : "The download failed. Try again.",
      );
    }
  }
  return (
    <Dialog title="Wiring summary" onClose={onClose}>
      <div className="summary-body">
        <p className="summary-intro">
          {components.length} components ({hardwareCounts.size} hardware type
          {hardwareCounts.size === 1 ? "" : "s"}) · {project.connections.length}{" "}
          connections. Illustrative — not an engineering design.
        </p>
        <div className="summary-section">
          <h3>
            <FileText size={14} /> Components
          </h3>
          <div
            className="summary-table-scroll"
            role="region"
            aria-label="Components table"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Component</th>
                  <th scope="col">Hardware</th>
                  <th scope="col">Mount</th>
                </tr>
              </thead>
              <tbody>
                {components.map((item) => {
                  const host = item.mount
                    ? resolveHost(project, item.mount.hostId)
                    : null;
                  const mount = host
                    ? mountDefinition(host, item.mount!.mountId)
                    : null;
                  const hardware = assetDefinition(item.asset);
                  const count =
                    item.asset === "custom"
                      ? hardwareCounts.get(`custom:${item.customModelId}`)
                      : hardwareCounts.get(item.asset);
                  return (
                    <tr key={item.id}>
                      <td>{item.label || hardware.name}</td>
                      <td>
                        {hardware.name}
                        {(count ?? 1) > 1 && (
                          <span
                            className="count-badge"
                            title="Units of this hardware"
                          >
                            ×{count}
                          </span>
                        )}
                      </td>
                      <td>
                        {item.mount && host
                          ? `${hostDisplayName(project, item.mount.hostId)} · ${mount?.label ?? item.mount.mountId}`
                          : "Free placement"}
                      </td>
                    </tr>
                  );
                })}
                {!components.length && (
                  <tr>
                    <td colSpan={3}>No components yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="summary-section">
          <h3>
            <FileText size={14} /> Connections
          </h3>
          <div
            className="summary-table-scroll"
            role="region"
            aria-label="Connections table"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">From</th>
                  <th scope="col">To</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Medium</th>
                  <th scope="col">Ports</th>
                </tr>
              </thead>
              <tbody>
                {project.connections.map((edge) => {
                  const source = project.items.find(
                    (i) => i.id === edge.source,
                  );
                  const target = project.items.find(
                    (i) => i.id === edge.target,
                  );
                  const ports = [
                    portLabel(
                      source?.kind === "component" ? source.asset : "",
                      edge.sourcePort,
                    ),
                    portLabel(
                      target?.kind === "component" ? target.asset : "",
                      edge.targetPort,
                    ),
                  ]
                    .filter(Boolean)
                    .join(" → ");
                  return (
                    <tr key={edge.id}>
                      <td>{name(edge.source)}</td>
                      <td>{name(edge.target)}</td>
                      <td>
                        <span className={`kind-chip kind-${edge.kind}`}>
                          {edge.kind}
                        </span>
                      </td>
                      <td>{edge.technology ?? "—"}</td>
                      <td>{ports || "—"}</td>
                    </tr>
                  );
                })}
                {!project.connections.length && (
                  <tr>
                    <td colSpan={5}>No connections yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="summary-actions">
          <button onClick={() => void copy()}>
            <Copy size={15} /> {copied ? "Copied" : "Copy as Markdown"}
          </button>
          <button onClick={() => void downloadBom()}>
            <FileSpreadsheet size={15} /> Download CSV
          </button>
          <button className="primary-button" onClick={() => void download()}>
            <Download size={15} /> Download .md
          </button>
        </div>
      </div>
    </Dialog>
  );
}
