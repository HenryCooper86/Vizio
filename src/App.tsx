import { useEffect, useMemo, useRef, useState } from "react";
import { runChecks } from "./checks";
import { addPart, PARTS_LIMIT_MESSAGE, renameDesign } from "./design/commands";
import { NAME_MAX, type Design } from "./design/types";
import { newDesign } from "./design/schema";
import { obstacleCar } from "./examples/obstacleCar";
import { LEGACY_LINK_MESSAGE, classifyFragment, decodeShare, encodeShare } from "./share/share";
import { lastOpenedId, loadDesign, saveDesign, setLastOpened } from "./storage/store";
import { DesignsDialog } from "./ui/DesignsDialog";
import { ShareBanner } from "./ui/ShareBanner";
import { BottomPanel } from "./ui/BottomPanel";
import { Diagram } from "./ui/Diagram";
import { Library } from "./ui/Library";
import { READ_ONLY_REASON, TopBar } from "./ui/TopBar";
import { WarningsPanel } from "./ui/WarningsPanel";
import { useDesign, type StoreLike } from "./ui/useDesign";

// Roughly half a part box, so a new part lands centered on the view.
const DROP_OFFSET = { x: 80, y: 40 };
const NUDGE = 20;

/** Where a new part goes: the middle of the view, nudged off any part already there. */
function dropPoint(d: Design, center: { x: number; y: number }) {
  let at = {
    x: Math.round((center.x - DROP_OFFSET.x) / 10) * 10,
    y: Math.round((center.y - DROP_OFFSET.y) / 10) * 10,
  };
  while (d.parts.some((p) => p.x === at.x && p.y === at.y)) at = { x: at.x + NUDGE, y: at.y + NUDGE };
  return at;
}

type Notice = { kind: "info" | "error"; text: string };
type Props = {
  initial?: Design;
  store?: StoreLike;
  getHash?: () => string;
  clearHash?: () => void;
};

const defaultGetHash = () => window.location.hash;
const defaultClearHash = () => window.history.replaceState(null, "", window.location.pathname + window.location.search);

const COPY_SUFFIX = " (copy)";
/** "<name> (copy)", shortened to fit the name limit. */
const copyName = (name: string) => `${name.slice(0, NAME_MAX - COPY_SUFFIX.length).trim()}${COPY_SUFFIX}`;

/** Reads the design to show on startup; writes nothing (the initializer may run twice). */
function pickSaved(): Design {
  const id = lastOpenedId();
  return (id ? loadDesign(id) : null) ?? obstacleCar();
}

/** Makes sure the design shown on startup is stored and marked as last opened. */
function persistOpened(d: Design) {
  if (!loadDesign(d.id)) saveDesign(d);
  setLastOpened(d.id);
}

export default function App({ initial, store, getHash = defaultGetHash, clearHash = defaultClearHash }: Props = {}) {
  const [boot] = useState(() => {
    if (initial) return { design: initial, fragment: { kind: "none" } as ReturnType<typeof classifyFragment> };
    const fragment = classifyFragment(getHash());
    // A shared design waits for async decoding; show a blank read-only placeholder meanwhile.
    const design = fragment.kind === "design" ? newDesign() : pickSaved();
    return { design, fragment };
  });
  const d = useDesign(boot.design, { store, readOnly: boot.fragment.kind === "design" });
  const [shared, setShared] = useState(boot.fragment.kind === "design");
  const [notice, setNotice] = useState<Notice | null>(
    boot.fragment.kind === "legacy" ? { kind: "info", text: LEGACY_LINK_MESSAGE } : null,
  );
  const [designsOpen, setDesignsOpen] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const designsBtn = useRef<HTMLButtonElement>(null);
  const loadRef = useRef(d.load);
  loadRef.current = d.load;
  const rebaseRef = useRef(d.rebase);
  rebaseRef.current = d.rebase;

  const persisted = useRef(false);
  useEffect(() => {
    if (persisted.current) return;
    persisted.current = true;
    if (!initial && boot.fragment.kind !== "design") {
      persistOpened(boot.design);
      rebaseRef.current();
    }
  }, [boot, initial]);

  // Opening a shared link: at startup, and when one is pasted into this tab
  // (hashchange). Only the latest request counts.
  const request = useRef(0);
  const flushRef = useRef(d.flush);
  flushRef.current = d.flush;
  const hashRef = useRef({ getHash, clearHash });
  hashRef.current = { getHash, clearHash };
  const openShared = useRef((payload: string, atStartup: boolean) => {
    const token = ++request.current;
    decodeShare(payload).then(
      (design) => {
        if (token !== request.current) return;
        setShared(true);
        setShareLink(null); // the old design's link bar and "Link copied" don't belong on the new one
        setNotice(null);
        loadRef.current(design, { readOnly: true });
      },
      (e: unknown) => {
        if (token !== request.current) return;
        hashRef.current.clearHash();
        setNotice({ kind: "error", text: e instanceof Error ? e.message : "This link can't be opened." });
        // At startup there's only the blank placeholder to replace.
        if (!atStartup) return;
        setShared(false);
        const fallback = pickSaved();
        persistOpened(fallback);
        loadRef.current(fallback, { readOnly: false });
      },
    );
  });

  useEffect(() => {
    if (boot.fragment.kind !== "design") return;
    openShared.current(boot.fragment.payload, true);
    return () => {
      request.current++;
    };
  }, [boot]);

  useEffect(() => {
    const onHash = () => {
      const fragment = classifyFragment(hashRef.current.getHash());
      if (fragment.kind === "legacy") setNotice({ kind: "info", text: LEGACY_LINK_MESSAGE });
      if (fragment.kind !== "design") return;
      flushRef.current();
      openShared.current(fragment.payload, false);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const openDesign = (design: Design, discardPending = false) => {
    // Leaving a shared view: drop its link so a reload doesn't reopen it.
    if (classifyFragment(getHash()).kind !== "none") clearHash();
    request.current++;
    setShared(false);
    setShareLink(null); // the link bar was for the design being left
    setLastOpened(design.id);
    d.load(design, { readOnly: false, discardPending });
  };

  const makeCopy = () => {
    const now = new Date().toISOString();
    const copy: Design = { ...d.design, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    const r = saveDesign(copy);
    if (!r.ok) {
      setNotice({ kind: "error", text: r.message });
      return;
    }
    clearHash();
    openDesign(copy);
  };

  // After a conflict with another tab: take the stored version, dropping this
  // tab's edits (the maker confirmed), or save this tab's version as a new design.
  const loadTheirs = () => {
    const stored = loadDesign(d.design.id);
    if (!stored) {
      setNotice({ kind: "error", text: "Couldn't open the other tab's version." });
      return;
    }
    openDesign(stored, true);
  };

  const keepMineAsCopy = () => {
    const now = new Date().toISOString();
    const copy: Design = {
      ...d.design,
      id: crypto.randomUUID(),
      name: copyName(d.design.name),
      createdAt: now,
      updatedAt: now,
    };
    const r = saveDesign(copy);
    if (!r.ok) {
      setNotice({ kind: "error", text: r.message });
      return;
    }
    openDesign(copy, true);
  };

  const share = async () => {
    const link = await encodeShare(d.design, window.location.origin + window.location.pathname);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(link);
      setShareLink(null);
      setNotice({ kind: "info", text: "Link copied" });
    } catch {
      setShareLink(link);
    }
  };

  const [drawer, setDrawer] = useState(false);
  const warnings = useMemo(() => runChecks(d.design), [d.design]);
  const [highlight, setHighlight] = useState<{ parts: string[]; wires: string[] } | null>(null);
  const center = useRef({ x: 400, y: 300 });

  return (
    <div className="app">
      <TopBar
        design={d.design}
        onNotice={setNotice}
        name={d.design.name}
        readOnly={d.readOnly}
        onRename={(name) => d.apply(renameDesign(d.design, name))}
        canUndo={d.history.past.length > 0 && !d.readOnly}
        canRedo={d.history.future.length > 0 && !d.readOnly}
        onUndo={d.undo}
        onRedo={d.redo}
        saveState={d.saveState}
        saveMessage={d.saveMessage}
        conflict={d.conflict}
        onLoadTheirs={loadTheirs}
        onKeepCopy={keepMineAsCopy}
        onOpenLibrary={() => setDrawer(true)}
        onOpenDesigns={() => setDesignsOpen(true)}
        onShare={() => void share()}
        designsRef={designsBtn}
      />
      {shared && <ShareBanner onCopy={makeCopy} />}
      {notice && (
        <div
          className={`notice notice-${notice.kind}`}
          role={notice.kind === "error" ? "alert" : undefined}
          aria-live={notice.kind === "error" ? undefined : "polite"}
        >
          <p>{notice.text}</p>
          <button type="button" className="icon-btn" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}
      {shareLink && (
        <div className="share-popover">
          <label>
            Copy this link
            <input
              readOnly
              value={shareLink}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <button type="button" className="icon-btn" onClick={() => setShareLink(null)}>
            Close
          </button>
        </div>
      )}
      <DesignsDialog
        open={designsOpen}
        currentId={d.design.id}
        onOpenDesign={(x, discard) => openDesign(x, discard)}
        onRenameCurrent={(name) => d.apply(renameDesign(d.design, name))}
        onDeletedCurrent={() => {
          const car = obstacleCar();
          saveDesign(car);
          openDesign(car, true);
        }}
        onNotice={(text) => setNotice({ kind: "error", text })}
        onClose={() => {
          setDesignsOpen(false);
          designsBtn.current?.focus();
        }}
      />
      <div className="body">
        <Library
          open={drawer}
          onClose={() => setDrawer(false)}
          disabledReason={d.readOnly ? READ_ONLY_REASON : undefined}
          onAdd={(type) => {
            const r = addPart(d.design, type, dropPoint(d.design, center.current));
            if (r.partId) d.apply(r.design);
            else setNotice({ kind: "info", text: PARTS_LIMIT_MESSAGE });
            setDrawer(false);
          }}
        />
        {drawer && <div className="scrim" onClick={() => setDrawer(false)} aria-hidden />}
        <main className="main">
          <section className="diagram" aria-label="Wiring diagram">
            <Diagram
              design={d.design}
              warnings={warnings}
              selection={d.selection}
              highlight={highlight}
              readOnly={d.readOnly}
              onSelect={d.select}
              onPreview={d.preview}
              onCommit={d.commit}
              onApply={d.apply}
              onNotice={(text) => setNotice({ kind: "info", text })}
              onCenterChange={(p) => (center.current = p)}
            />
            <WarningsPanel warnings={warnings} onHighlight={setHighlight} onSelect={d.select} />
          </section>
          <BottomPanel
            design={d.design}
            selection={d.selection}
            readOnly={d.readOnly}
            onSelect={d.select}
            onApply={d.apply}
          />
        </main>
      </div>
    </div>
  );
}
