import { renderToStaticMarkup } from "react-dom/server";
import type { Project } from "../model/types";
import { assetDefinition } from "../assets/catalog";
import {
  hostDisplayName,
  mountDefinition,
  resolveHost,
} from "../assets/interactions";
import { contentBounds } from "../editor/geometry";
import { Scene } from "../canvas/Scene";
export function projectSvg(project: Project): string {
  const b = contentBounds(project);
  return renderToStaticMarkup(
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={b.width}
      height={b.height}
      viewBox={`${b.x} ${b.y} ${b.width} ${b.height}`}
    >
      <rect x={b.x} y={b.y} width={b.width} height={b.height} fill="#FFFFFF" />
      <Scene project={project} idPrefix="export" />
    </svg>,
  );
}

/** Inline studio images so SVG/PNG exports work offline and on another machine. */
export async function portableProjectSvg(project: Project): Promise<string> {
  const markup = projectSvg(project);
  if (!markup.includes("<image")) return markup;
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  const cache = new Map<string, Promise<string>>();
  await Promise.all(
    [...doc.querySelectorAll("image[href]")].map(async (node) => {
      const href = node.getAttribute("href")!;
      if (href.startsWith("data:")) return;
      if (!cache.has(href))
        cache.set(
          href,
          (async () => {
            const response = await fetch(href);
            if (!response.ok)
              throw Error(
                "The model artwork could not be loaded. Please retry the export.",
              );
            const blob = await response.blob();
            return new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () =>
                reject(Error("Could not embed the model artwork."));
              reader.readAsDataURL(blob);
            });
          })(),
        );
      node.setAttribute("href", await cache.get(href)!);
    }),
  );
  return new XMLSerializer().serializeToString(doc);
}
export function safeFilename(name: string) {
  return (
    name
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "vizio-concept"
  );
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function downloadSvg(project: Project) {
  downloadBlob(
    new Blob([await portableProjectSvg(project)], {
      type: "image/svg+xml;charset=utf-8",
    }),
    `${safeFilename(project.name)}.svg`,
  );
}
export function downloadJson(project: Project) {
  downloadBlob(
    new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }),
    `${safeFilename(project.name)}.json`,
  );
}
export function pngDimensions(width: number, height: number) {
  const scale = Math.min(
    2400 / Math.max(width, height),
    4096 / width,
    4096 / height,
    Math.sqrt(16000000 / (width * height)),
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
export async function pngBlob(project: Project): Promise<Blob> {
  const b = contentBounds(project),
    size = pngDimensions(b.width, b.height),
    url = URL.createObjectURL(
      new Blob([await portableProjectSvg(project)], {
        type: "image/svg+xml;charset=utf-8",
      }),
    );
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(Error("Could not render the image. Try an SVG export."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context)
      throw Error(
        "Image export is unavailable in this browser. Use SVG instead.",
      );
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(Error("Could not create the PNG. Use SVG instead.")),
        "image/png",
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function downloadPng(project: Project) {
  downloadBlob(await pngBlob(project), `${safeFilename(project.name)}.png`);
}
export function summaryMarkdown(project: Project): string {
  const components = project.items.filter((i) => i.kind === "component");
  const name = (id: string) => {
    const item = project.items.find((i) => i.id === id);
    return item?.kind === "component"
      ? item.label || assetDefinition(item.asset).name
      : id;
  };
  const counts = new Map<string, number>();
  for (const item of components) {
    const key = item.asset === "custom" ? `custom:${item.customModelId}` : item.asset;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const lines: string[] = [
    `# ${project.name}`,
    "",
    "Vizio wiring summary. Illustrative — not an engineering design.",
    "",
    "## Components",
    "",
    "| Component | Hardware | Mount |",
    "| --- | --- | --- |",
  ];
  for (const item of components) {
    let mount = "Free placement";
    if (item.mount) {
      const host = resolveHost(project, item.mount.hostId);
      const definition = host
        ? mountDefinition(host.asset, item.mount.mountId)
        : null;
      mount = host
        ? `${hostDisplayName(project, item.mount.hostId)} · ${definition?.label ?? item.mount.mountId}`
        : "Unresolved";
    }
    const key = item.asset === "custom" ? `custom:${item.customModelId}` : item.asset;
    const units = counts.get(key) ?? 1;
    lines.push(
      `| ${item.label || assetDefinition(item.asset).name} | ${assetDefinition(item.asset).name}${units > 1 ? ` ×${units}` : ""} | ${mount} |`,
    );
  }
  lines.push(
    "",
    "## Connections",
    "",
    "| From | To | Kind | Medium | Label |",
    "| --- | --- | --- | --- | --- |",
  );
  if (!project.connections.length) lines.push("| — | — | — | — | — |");
  for (const edge of project.connections)
    lines.push(
      `| ${name(edge.source)} | ${name(edge.target)} | ${edge.kind} | ${edge.technology ?? "—"} | ${edge.label || "—"} |`,
    );
  return `${lines.join("\n")}\n`;
}
export function downloadMarkdown(project: Project) {
  downloadBlob(
    new Blob([summaryMarkdown(project)], { type: "text/markdown;charset=utf-8" }),
    `${safeFilename(project.name)}-wiring.md`,
  );
}
