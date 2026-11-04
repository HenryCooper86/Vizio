// The Export menu: downloads and the printable summary. Works in read-only mode.

import { Download } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Design } from "../design/types";
import { partsListCsv, pinTableCsv } from "../export/csv";
import { diagramSvg } from "../export/diagramSvg";
import { designJson } from "../export/json";
import { diagramPng } from "../export/png";
import { summaryHtml } from "../export/summary";

export type ExportNotice = { kind: "info" | "error"; text: string };

export function slugOf(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[^\x00-\x7f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return s || "vizio-design";
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const text = (s: string, type: string) => new Blob([s], { type: `${type};charset=utf-8` });

type Props = { design: Design; onNotice(n: ExportNotice): void };

export function ExportMenu({ design, onNotice }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const slug = slugOf(design.name);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const items: { label: string; run(): void | Promise<void> }[] = [
    { label: "Parts list (CSV)", run: () => downloadBlob(text(partsListCsv(design), "text/csv"), `${slug}-parts.csv`) },
    { label: "Pin table (CSV)", run: () => downloadBlob(text(pinTableCsv(design), "text/csv"), `${slug}-pins.csv`) },
    {
      label: "Diagram (PNG)",
      run: async () => {
        try {
          downloadBlob(await diagramPng(design), `${slug}-diagram.png`);
        } catch (e) {
          onNotice({ kind: "error", text: e instanceof Error ? e.message : "Couldn't make the PNG." });
        }
      },
    },
    { label: "Diagram (SVG)", run: () => downloadBlob(text(diagramSvg(design), "image/svg+xml"), `${slug}-diagram.svg`) },
    {
      label: "Printable summary",
      run: () => {
        const blob = text(summaryHtml(design), "text/html");
        const url = URL.createObjectURL(blob);
        const w = window.open(url, "_blank");
        if (w) {
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } else {
          URL.revokeObjectURL(url);
          downloadBlob(blob, `${slug}-summary.html`);
          onNotice({ kind: "info", text: "Summary downloaded — open it and print to save as PDF." });
        }
      },
    },
    { label: "Design backup (JSON)", run: () => downloadBlob(text(designJson(design), "application/json"), `${slug}.vizio.json`) },
  ];

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault(); // handled: the diagram leaves a waiting wire alone
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    const els = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    const move = (n: number) => {
      e.preventDefault();
      els[(n + els.length) % els.length]?.focus();
    };
    if (e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowUp") move(i < 0 ? els.length - 1 : i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(els.length - 1);
  };

  return (
    <div className="export-menu" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className="icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Download aria-hidden size={16} />
        <span>Export</span>
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label="Export" className="export-list">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close(true);
                void it.run();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
