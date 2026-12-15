// The Export menu: downloads and the printable summary. Works in read-only mode.

import { Braces, CircuitBoard, CodeXml, Flag, Download, FileImage, FileText, Frame, Image, List, QrCode, Spline, Table2, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { describeError, type ErrorCode, type ErrorParams } from "../design/errors";
import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import type { Shop } from "../parts/shops";
import { EMBED_COPIED, EMBED_DOWNLOADED, SUMMARY_DOWNLOADED } from "./knownNotices";
import { LOAD_FAIL, load } from "../export/loadFail";
import { slugOf } from "../export/slug";
import type { pinSetup as PinSetupFn } from "../export/pinSetup";
import type { starterProgram as StarterFn } from "../program/starterProgram";
import { PinSetupDialog } from "./PinSetupDialog";
import { useWarningsHidden } from "../challenges/hiding";
import { useLang, useUi } from "../i18n/LangProvider";
import { CHALLENGE_LEAD } from "../i18n/challengesLead";
import { PICTURE } from "../i18n/picture";
import { useMenuKeys } from "./useMenuKeys";
import { useStoredFlag } from "./useStoredFlag";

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
  /** Offers "Share as a challenge": left out when the design is not one that can be made into a challenge. */
  onShareChallenge?(): void;
  /** Show only the icon; the button keeps its name "Export" for screen readers. */
  iconOnly?: boolean;
  /** Opens the Console tab's real-board monitor on a board (the pin setup dialog offers it for a Pico's starter program). */
  onRealBoard?(boardId: string): void;
};

export function ExportMenu({ design, currency, shop = "jd", onNotice, onOpen, onShareChallenge, iconOnly, onRealBoard }: Props) {
  const [open, setOpen] = useState(false);
  // The pin setup dialog: its code loads on demand, like the other exports.
  const [setup, setSetup] = useState<{ make: typeof PinSetupFn; starter: typeof StarterFn } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const slug = slugOf(design.name);
  const ui = useUi();
  const t = ui.exportMenu;
  const hidden = useWarningsHidden();
  // Exports are written in the interface's language; file names stay English.
  const { lang } = useLang();
  // The diagram pictures end in Vizio's link and a QR code of the design (R179).
  const [credit, setCredit] = useStoredFlag("export-credit", true);
  const creditFor = async () => {
    if (!credit) return undefined;
    const { makeCredit } = await load(import("../export/credit"));
    return makeCredit(design, window.location.origin + window.location.pathname);
  };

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

  const items: { icon: LucideIcon; label: string; run(): void | Promise<void> }[] = [
    {
      icon: List,
      label: t.partsList,
      run: guarded(async () => {
        const { partsListCsv } = await load(import("../export/csv"));
        downloadBlob(text(partsListCsv(design, currency, lang, shop), "text/csv"), `${slug}-parts.csv`);
      }),
    },
    {
      icon: Table2,
      label: t.pinTable,
      run: guarded(async () => {
        const { pinTableCsv } = await load(import("../export/csv"));
        downloadBlob(text(pinTableCsv(design, lang), "text/csv"), `${slug}-pins.csv`);
      }),
    },
    {
      icon: FileImage,
      label: t.diagramPng,
      run: guarded(async () => {
        const { diagramPng } = await load(import("../export/png"));
        downloadBlob(await diagramPng(design, lang, undefined, await creditFor()), `${slug}-diagram.png`);
      }),
    },
    {
      icon: Spline,
      label: t.diagramSvg,
      run: guarded(async () => {
        const { diagramSvg } = await load(import("../export/diagramSvg"));
        downloadBlob(text(diagramSvg(design, lang, await creditFor()), "image/svg+xml"), `${slug}-diagram.svg`);
      }),
    },
    // The Picture view's two exports (R182), always light.
    {
      icon: Image,
      label: PICTURE[lang].exportPng,
      run: guarded(async () => {
        const { picturePng } = await load(import("../picture/export"));
        downloadBlob(await picturePng(design, lang), `${slug}-picture.png`);
      }),
    },
    {
      icon: Image,
      label: PICTURE[lang].exportSvg,
      run: guarded(async () => {
        const { pictureSvg } = await load(import("../picture/export"));
        downloadBlob(text(pictureSvg(design, lang), "image/svg+xml"), `${slug}-picture.svg`);
      }),
    },
    // The same on a breadboard (R187).
    {
      icon: Image,
      label: PICTURE[lang].exportBreadPng,
      run: guarded(async () => {
        const { picturePng } = await load(import("../picture/export"));
        downloadBlob(await picturePng(design, lang, 2, "breadboard"), `${slug}-breadboard.png`);
      }),
    },
    {
      icon: Image,
      label: PICTURE[lang].exportBreadSvg,
      run: guarded(async () => {
        const { pictureSvg } = await load(import("../picture/export"));
        downloadBlob(text(pictureSvg(design, lang, "breadboard"), "image/svg+xml"), `${slug}-breadboard.svg`);
      }),
    },
    // The design as a KiCad schematic, to go on to a circuit board.
    {
      icon: CircuitBoard,
      label: ui.kicadExport.menuItem,
      run: guarded(async () => {
        const { kicadSchematic } = await load(import("../export/kicad"));
        downloadBlob(text(kicadSchematic(design, lang), "application/x-kicad-schematic"), `${slug}.kicad_sch`);
      }),
    },
    {
      icon: FileText,
      label: t.summary,
      run: async () => {
        // Open the window now, inside the click, so popup blockers allow it.
        // The page is written into it once the code has loaded.
        const w = window.open("", "_blank");
        try {
          const { summaryHtml } = await load(import("../export/summary"));
          const html = hidden ? summaryHtml(design, currency, lang, shop, true) : summaryHtml(design, currency, lang, shop);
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
      icon: Braces,
      label: t.backup,
      run: guarded(async () => {
        const { designJson } = await load(import("../export/json"));
        downloadBlob(text(designJson(design), "application/json"), `${slug}.vizio.json`);
      }),
    },
    {
      // An iframe of the design's read-only embed view, for a blog post or a lesson page.
      icon: Frame,
      label: t.embed,
      run: guarded(async () => {
        const [{ encodeShare }, { embedCode }] = await load(Promise.all([import("../share/share"), import("../share/embed")]));
        const code = embedCode(await encodeShare(design, window.location.origin + window.location.pathname), design.name);
        try {
          if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
          await navigator.clipboard.writeText(code);
          onNotice({ kind: "info", text: EMBED_COPIED, code: "embed-copied" });
        } catch {
          downloadBlob(text(code, "text/html"), `${slug}-embed.html`);
          onNotice({ kind: "info", text: EMBED_DOWNLOADED, code: "embed-downloaded" });
        }
      }),
    },
    {
      icon: CodeXml,
      label: t.pinSetup,
      run: guarded(async () => {
        const [{ pinSetup }, { starterProgram }] = await load(Promise.all([import("../export/pinSetup"), import("../program/starterProgram")]));
        setSetup({ make: (d, board, l) => pinSetup(d, board, l, hidden), starter: starterProgram });
      }),
    },
    ...(onShareChallenge ? [{ icon: Flag, label: CHALLENGE_LEAD[lang].shareMenu, run: onShareChallenge }] : []),
  ];

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  const onKeyDown = useMenuKeys(root, '[role="menuitem"], [role="menuitemcheckbox"]', close, open);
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
              <it.icon aria-hidden size={16} />
              {it.label}
            </button>
          ))}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={credit}
            tabIndex={-1}
            className="export-switch"
            onClick={() => setCredit(!credit)}
          >
            <QrCode aria-hidden size={16} />
            {t.credit}
            <span className="export-switch-state" aria-hidden>{credit ? "✓" : ""}</span>
          </button>
        </div>
      )}
      {setup && (
        <PinSetupDialog
          open
          design={design}
          make={setup.make}
          // It names the parts a problem keeps out, which would give a running challenge away.
          starter={hidden ? undefined : setup.starter}
          onDownload={downloadBlob}
          onClose={() => {
            setSetup(null);
            button.current?.focus();
          }}
          onRealBoard={
            onRealBoard &&
            ((boardId) => {
              setSetup(null);
              onRealBoard(boardId);
            })
          }
        />
      )}
    </div>
  );
}
