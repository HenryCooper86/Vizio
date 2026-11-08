// The Export menu: downloads and the printable summary. Works in read-only mode.

import { Download } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { describeError, type ErrorCode, type ErrorParams } from "../design/errors";
import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import type { Shop } from "../parts/shops";
import { SUMMARY_DOWNLOADED } from "./knownNotices";
import { LOAD_FAIL, load } from "../export/loadFail";
import { slugOf } from "../export/slug";
import type { pinSetup as PinSetupFn } from "../export/pinSetup";
import { PinSetupDialog } from "./PinSetupDialog";
import { useLang, useUi } from "../i18n/LangProvider";

export type ExportNotice = { kind: "info" | "error"; text: string; code?: ErrorCode; params?: ErrorParams };

export { slugOf };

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

type Props = {
  design: Design;
  currency: Currency;
  shop?: Shop;
  onNotice(n: ExportNotice): void;
  /** The menu is opening. */
  onOpen?(): void;
  /** Show only the icon; the button keeps its name "Export" for screen readers. */
  iconOnly?: boolean;
};

export function ExportMenu({ design, currency, shop = "jd", onNotice, onOpen, iconOnly }: Props) {
  const [open, setOpen] = useState(false);
  // The pin setup dialog: its code loads on demand, like the other exports.
  const [setup, setSetup] = useState<{ make: typeof PinSetupFn } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const slug = slugOf(design.name);
  const t = useUi().exportMenu;
  // Exports are written in the interface's language; file names stay English.
  const { lang } = useLang();

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  // The export code loads on demand (it pulls in react-dom/server). A module
  // that fails to load shows a notice instead of doing nothing.
  const guarded = (fn: () => Promise<void>) => async () => {
    try {
      await fn();
    } catch (e) {
      onNotice({ kind: "error", ...describeError(e, { text: LOAD_FAIL, code: "chunk-load-failed" }) });
    }
  };

  const items: { label: string; run(): void | Promise<void> }[] = [
    {
      label: t.partsList,
      run: guarded(async () => {
        const { partsListCsv } = await load(import("../export/csv"));
        downloadBlob(text(partsListCsv(design, currency, lang, shop), "text/csv"), `${slug}-parts.csv`);
      }),
    },
    {
      label: t.pinTable,
      run: guarded(async () => {
        const { pinTableCsv } = await load(import("../export/csv"));
        downloadBlob(text(pinTableCsv(design, lang), "text/csv"), `${slug}-pins.csv`);
      }),
    },
    {
      label: t.diagramPng,
      run: guarded(async () => {
        const { diagramPng } = await load(import("../export/png"));
        downloadBlob(await diagramPng(design, lang), `${slug}-diagram.png`);
      }),
    },
    {
      label: t.diagramSvg,
      run: guarded(async () => {
        const { diagramSvg } = await load(import("../export/diagramSvg"));
        downloadBlob(text(diagramSvg(design, lang), "image/svg+xml"), `${slug}-diagram.svg`);
      }),
    },
    {
      label: t.summary,
      run: async () => {
        // Open the window now, inside the click, so popup blockers allow it.
        // The page is written into it once the code has loaded.
        const w = window.open("", "_blank");
        try {
          const { summaryHtml } = await load(import("../export/summary"));
          const html = summaryHtml(design, currency, lang, shop);
          if (w) {
            w.document.open();
            w.document.write(html);
            w.document.close();
          } else {
            downloadBlob(text(html, "text/html"), `${slug}-summary.html`);
            onNotice({ kind: "info", text: SUMMARY_DOWNLOADED });
          }
        } catch (e) {
          w?.close();
          onNotice({ kind: "error", ...describeError(e, { text: LOAD_FAIL, code: "chunk-load-failed" }) });
        }
      },
    },
    {
      label: t.backup,
      run: guarded(async () => {
        const { designJson } = await load(import("../export/json"));
        downloadBlob(text(designJson(design), "application/json"), `${slug}.vizio.json`);
      }),
    },
    {
      label: t.pinSetup,
      run: guarded(async () => {
        const { pinSetup } = await load(import("../export/pinSetup"));
        setSetup({ make: pinSetup });
      }),
    },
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
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            onOpen?.();
            setOpen(true);
          }
        }}
      >
        <Download aria-hidden size={16} />
        <span className={iconOnly ? "sr-only" : undefined}>{t.export}</span>
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={t.export} className="export-list">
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
      {setup && (
        <PinSetupDialog
          open
          design={design}
          make={setup.make}
          onDownload={downloadBlob}
          onClose={() => {
            setSetup(null);
            button.current?.focus();
          }}
        />
      )}
    </div>
  );
}
