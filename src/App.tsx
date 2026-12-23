import { lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { runChecks } from "./checks";
import { addPart, OWN_PARTS_LIMIT_MESSAGE, PARTS_LIMIT_MESSAGE, renameDesign, updateCustomPart } from "./design/commands";
import { NAME_MAX, type Design } from "./design/types";
import { describeError, type ErrorCode, type ErrorParams } from "./design/errors";
import { newDesign } from "./design/schema";
import { knownNotice } from "./ui/knownNotices";
import { errorText } from "./i18n/errors";
import type { Lang } from "./i18n/lang";
import { useLang, useUi } from "./i18n/LangProvider";
import { DEFAULT_DESIGN_NAME } from "./i18n/names";
import { PICTURE } from "./i18n/picture";
import { UI } from "./i18n/ui";
import { EXAMPLES } from "./examples";
import { obstacleCar } from "./examples/obstacleCar";
import { getPart } from "./parts/catalog";
import { CUSTOM_LIBRARY_MAX, newCustomPartId, parseCustomPart, type CustomPartSpec } from "./parts/custom";
import { PARTS_FILE_MAX_CHARS, PARTS_FILE_NAME, partsFileText, readPartsFile } from "./parts/partsFile";
import { COMMUNITY } from "./i18n/community";
import { PART_CARD } from "./i18n/partCard";
import { downloadBlob } from "./ui/ExportMenu";
import { browserSerial } from "./serial/session";
import { customPartSpec, libraryCustomParts, setLibraryCustomParts } from "./parts/customRegistry";
import { CUSTOM_PARTS_KEY } from "./storage/customParts";
import { defaultSettings } from "./parts/types";
import { LEGACY_LINK_MESSAGE, classifyFragment, decodeShare, encodeShare } from "./share/share";
import { decodeChallenge } from "./challenges/link";
import { storeFor, type Store } from "./storage/store";
import { DesignsDialog } from "./ui/DesignsDialog";
import { ExamplesDialog } from "./ui/ExamplesDialog";
import { CustomPartDialog } from "./ui/CustomPartDialog";
import { CustomPartsContext, type CustomPartActions } from "./ui/customPartsContext";
import { ShareBanner } from "./ui/ShareBanner";
import { BottomPanel } from "./ui/BottomPanel";
import { boardLanguage } from "./export/pinSetupModel";
import type { SimVisual } from "./sim/types";
import type { ConsoleControls } from "./sim/consoleControls";
import type { RobotExample } from "./sim3d/Sim3DPanel";
import { Diagram, type DiagramControls, type ZoomSource } from "./ui/Diagram";
import { partBox } from "./ui/layout";
import { Library } from "./ui/Library";
import { CircuitBoard } from "lucide-react";
import { ViewControls } from "./ui/ViewControls";
import { NARROW, useMedia } from "./ui/useMedia";
import { TopBar } from "./ui/TopBar";
import { readOnlyReason } from "./ui/readOnlyReason";
import { useLastPointerType } from "./ui/inputMode";
import { useCurrency } from "./ui/useCurrency";
import { useShop } from "./ui/useShop";
import { useFlow } from "./ui/useFlow";
import { TutorialCard } from "./ui/TutorialCard";
import { TutorialsDialog } from "./ui/TutorialsDialog";
import { StartPanel } from "./ui/StartPanel";
import { openNewDesign } from "./ui/openNewDesign";
import { TUTORIALS } from "./tutorial/defs";
import { readTutorial, runningTutorial } from "./tutorial/memory";
import { useTutorial } from "./tutorial/useTutorial";
import { WarningsPanel } from "./ui/WarningsPanel";
import { PresentBar, type LinkResult } from "./present/PresentBar";
import { presentBase, presentRequested, withoutPresent } from "./present/link";
import { presentStops } from "./present/stops";
import { RecordDialog } from "./record/RecordDialog";
import type { RecorderEnv } from "./record/recorder";
import { useRecorder } from "./record/useRecorder";
import { RecordButton, StageTools } from "./ui/StageTools";
import { useFullscreen } from "./ui/useFullscreen";
import { useStoredFlag } from "./ui/useStoredFlag";
import { WarningsHiddenContext } from "./challenges/hiding";
import { useChallenge } from "./challenges/useChallenge";
import { SHARED_ID } from "./challenges/ids";
import type { SharedChallenge } from "./challenges/memory";
import { CHALLENGE_LEAD } from "./i18n/challengesLead";
import { Loaded } from "./ui/Loaded";
import { OPEN_ANYWAY, isTypingTarget, modalOpen, refusalCode, refusalMessage, useDesign, type LoadResult, type StoreLike } from "./ui/useDesign";
import type { AssistantRequest } from "./assistant/AssistantPanel";
import type { Warning } from "./checks";

// The assistant's code is its own chunk, fetched when the panel is first opened.
const AssistantPanel = lazy(() => import("./assistant/AssistantPanel"));
const ConsolePanel = lazy(() => import("./sim/ConsolePanel"));
// The 3D tab: its chunk, and three.js, MuJoCo and the arm model behind it, load on its first open.
const Sim3DPanel = lazy(() => import("./sim3d/Sim3DPanel"));
// "Find the fault": the list and the card load when a challenge is first opened or resumed.
const ChallengesDialog = lazy(() => import("./challenges/ChallengesDialog"));
const ChallengeCard = lazy(() => import("./challenges/ChallengeCard"));
const ShareChallengeDialog = lazy(() => import("./challenges/ShareChallengeDialog"));
// The Picture view (R182, R186), the design drawn and edited as its real parts: loaded on its first use.
const PictureView = lazy(() => import("./picture/PictureView"));

// Roughly half a part box, so a new part lands centered on the view.
const DROP_OFFSET = { x: 80, y: 40 };
const GAP = 24; // clear space kept around a new part
const STEP = 40; // how far each try moves outwards
const TRIES = 20; // rings of tries before giving up and overlapping

/** The box a part of `type` would occupy at (x, y). */
function boxAt(type: string, x: number, y: number) {
  const def = getPart(type);
  const settings = def ? defaultSettings(def) : {};
  const { width, height } = partBox({ id: "", type, name: "", x, y, settings });
  return { x, y, width, height };
}

/** Where a new part goes: the middle of the view, or the nearest spot clear of the parts already there. */
function dropPoint(d: Design, type: string, center: { x: number; y: number }) {
  const start = {
    x: Math.round((center.x - DROP_OFFSET.x) / 10) * 10,
    y: Math.round((center.y - DROP_OFFSET.y) / 10) * 10,
  };
  const boxes = d.parts.map((p) => ({ x: p.x, y: p.y, ...partBox(p) }));
  const clear = (x: number, y: number) => {
    const b = boxAt(type, x, y);
    return !boxes.some(
      (o) => b.x < o.x + o.width + GAP && b.x + b.width + GAP > o.x && b.y < o.y + o.height + GAP && b.y + b.height + GAP > o.y,
    );
  };
  if (clear(start.x, start.y)) return start;
  // Walk outwards in rings; within a ring, prefer the nearest spot.
  for (let r = 1; r <= TRIES; r++) {
    const ring: { x: number; y: number }[] = [];
    for (let dx = -r; dx <= r; dx++)
      for (let dy = -r; dy <= r; dy++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push({ x: start.x + dx * STEP, y: start.y + dy * STEP });
    ring.sort((a, b) => Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y));
    const spot = ring.find((p) => clear(p.x, p.y));
    if (spot) return spot;
  }
  return start;
}

/** The two pins a new own part's form starts with (customPartForm's newDraft). */
const BLANK_PINS = [
  { id: "p1", label: "VCC", kind: "power-in", required: true },
  { id: "p2", label: "GND", kind: "ground", required: true },
];

/** A notice, with an optional button for the one thing it offers (besides Dismiss). */
type Notice = {
  kind: "info" | "error";
  text: string;
  /** Localizes `text` (and `params` fill it in). */
  code?: ErrorCode;
  params?: ErrorParams;
  action?: { label: string; code?: ErrorCode; run(): void };
};
const SHARE_FAILED = "Couldn't make a share link. Try again, or export a JSON backup to send instead.";

function NoticeBar({ notice, onDismiss }: { notice: Notice; onDismiss(): void }) {
  const { lang } = useLang();
  const t = useUi().notice;
  return (
    <div className={`notice notice-${notice.kind}`} role={notice.kind === "error" ? "alert" : undefined}>
      <p>{errorText(lang, notice.code, notice.params, notice.text)}</p>
      {notice.action && (
        <button type="button" className="icon-btn" onClick={notice.action.run}>
          {errorText(lang, notice.action.code, undefined, notice.action.label)}
        </button>
      )}
      <button type="button" className="icon-btn" onClick={onDismiss}>
        {t.dismiss}
      </button>
    </div>
  );
}
type Props = {
  initial?: Design;
  store?: StoreLike;
  getHash?: () => string;
  clearHash?: () => void;
  /** Puts a link back in the address without opening it again (no hashchange). */
  setHash?: (hash: string) => void;
  /** What the recorder asks the browser for (R174); a test stands in for it. */
  recorderEnv?: RecorderEnv;
};

const defaultGetHash = () => window.location.hash;
const defaultClearHash = () => window.history.replaceState(null, "", window.location.pathname + window.location.search);
const defaultSetHash = (hash: string) =>
  window.history.replaceState(null, "", window.location.pathname + window.location.search + hash);

/** "<name> (copy)" (in Chinese "<name>（副本）"), shortened to fit the name limit. */
const copyName = (name: string, lang: Lang) => {
  const suffix = UI[lang].copySuffix;
  return `${name.slice(0, NAME_MAX - suffix.length).trim()}${suffix}`;
};

/** A new design holding `d`'s parts and wires, named "<name> (copy)" in the current language. */
function asCopy(d: Design, lang: Lang): Design {
  const now = new Date().toISOString();
  return { ...d, id: crypto.randomUUID(), name: copyName(d.name, lang), createdAt: now, updatedAt: now };
}

/** Reads the design to show on startup; writes nothing (the initializer may run twice). */
function pickSaved(s: Store, lang: Lang): Design {
  const id = s.lastOpenedId();
  return (id ? s.loadDesign(id) : null) ?? obstacleCar(lang);
}

/** Makes sure the design shown on startup is stored and marked as last opened. */
function persistOpened(s: Store, d: Design) {
  if (!s.loadDesign(d.id)) s.saveDesign(d);
  s.setLastOpened(d.id);
}

/** Hand focus to a top-bar button, or to More on a phone, where that button lives in the menu. */
function focusTopBar(button: "help" | "assistant") {
  (
    document.querySelector<HTMLElement>(`button[data-${button}-btn]`) ??
    document.querySelector<HTMLElement>("button[data-more-btn]")
  )?.focus();
}
/** The card unmounts under the focused button. */
const focusTutorialButton = () => focusTopBar("help");
/** The panel hides under the focused button. */
const focusAssistantButton = () => focusTopBar("assistant");

export default function App({
  initial,
  store,
  getHash = defaultGetHash,
  clearHash = defaultClearHash,
  setHash = defaultSetHash,
  recorderEnv,
}: Props = {}) {
  // Every read and write goes through the injected store; what it leaves out is this device's.
  const { lang } = useLang();
  const ui = useUi();
  const langRef = useRef(lang);
  langRef.current = lang;
  const storeAll = useMemo<Store>(() => ({ ...storeFor(), ...store }), [store]);
  const storeRef = useRef(storeAll);
  storeRef.current = storeAll;
  // The maker's own parts on this device, there before the first render (the
  // open design's own copies come with it, through useDesign).
  useState(() => setLibraryCustomParts(storeAll.listCustomParts(), { quiet: true }));
  const [boot] = useState(() => {
    const noTour = { offer: false, resume: false };
    if (initial) return { design: initial, fragment: { kind: "none" } as ReturnType<typeof classifyFragment>, ...noTour };
    const fragment = classifyFragment(getHash());
    // A shared design waits for async decoding; show a blank read-only placeholder meanwhile.
    const design = fragment.kind === "design" ? newDesign(DEFAULT_DESIGN_NAME[lang]) : pickSaved(storeAll, lang);
    // The tutorial offer is decided here, before startup writes anything; this reads only.
    const tour = fragment.kind === "design" || fragment.kind === "challenge" ? null : readTutorial();
    const resume =
      !!tour && tour.running !== undefined && tour.running === design.id && TUTORIALS.some((t) => t.id === runningTutorial(tour));
    return { design, fragment, offer: !!tour && !resume && !tour.answer, resume };
  });
  // The merged store, so saving checks the same copy the app reads (A84).
  const d = useDesign(boot.design, { store: storeAll, readOnly: boot.fragment.kind === "design" });
  // True once a shared design has decoded and is showing; the placeholder before it gets no banner.
  const [shared, setShared] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(
    boot.fragment.kind === "legacy" ? { kind: "info", text: LEGACY_LINK_MESSAGE, code: "link-legacy" } : null,
  );
  const [designsOpen, setDesignsOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [tutorialsOpen, setTutorialsOpen] = useState(false);
  const [challengesOpen, setChallengesOpen] = useState(false);
  const [challengesLoaded, setChallengesLoaded] = useState(false);
  const [challengeFocus, setChallengeFocus] = useState(0);
  const [shareChallengeOpen, setShareChallengeOpen] = useState(false);
  // The assistant panel mounts on first open and then stays for the session, hidden
  // while closed, so its thread and key survive closing; another design archives the thread (see useAssistant).
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantLoaded, setAssistantLoaded] = useState(false);
  // A message a warning's row raised ("Ask the assistant", or "Fix" with the warning as its target):
  // the panel sends it, or holds it in its box until it is set up.
  const [assistantRequest, setAssistantRequest] = useState<AssistantRequest | null>(null);
  // A request is running: the design holds still (the workspace is inert) so the reply stays one undo step (R213).
  const [assistantBusy, setAssistantBusy] = useState(false);
  // What the assistant's last change touched, shown only while the design is the one it was shown on.
  const [assistantMarks, setAssistantMarks] = useState<{ design: Design; parts: string[]; wires: string[] } | null>(null);
  // The console lives in the bottom panel's Console tab: mounted on first open and kept while another
  // tab shows. It is "open" while that tab is selected and the panel expanded; its simulated devices'
  // visuals reach the diagram then.
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [realBoardOpen, setRealBoardOpen] = useState(false);
  const [consoleRequest, setConsoleRequest] = useState(0);
  const [consoleLoaded, setConsoleLoaded] = useState(false);
  const [consoleBeside, setConsoleBeside] = useState(false);
  const [consoleFocus, setConsoleFocus] = useState(0);
  // The pin setup dialog asked for the real-board monitor on this board (a Pico's starter program can go on it from there).
  const [realBoardRequest, setRealBoardRequest] = useState<{ boardId: string; n: number } | null>(null);
  const [simVisuals, setSimVisuals] = useState<ReadonlyMap<string, SimVisual> | null>(null);
  // The 3D tab follows the console's visuals, so the console runs while either tab shows.
  const [sim3dActive, setSim3dActive] = useState(false);
  const [sim3dLoaded, setSim3dLoaded] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const designsBtn = useRef<HTMLButtonElement>(null);
  const partsBtn = useRef<HTMLButtonElement>(null);
  const diagram = useRef<DiagramControls>(null);
  // The Picture view in the diagram's place: view state only, never remembered.
  const [picture, setPicture] = useState(false);
  // The Picture view's own run (R214): the console lives, hidden, while it shows the parts working; and the
  // console's hands, which the picture's controls press with. Leaving the picture ends its run.
  const [pictureRunning, setPictureRunning] = useState(false);
  const [consoleControls, setConsoleControls] = useState<ConsoleControls | null>(null);
  useEffect(() => {
    if (!picture) setPictureRunning(false);
  }, [picture]);
  // Every design load (another design, a shared link, the other tab's
  // version) drops a wire waiting for its second tap.
  const load: typeof d.load = (design, o) => {
    const r = d.load(design, o);
    if (r.ok) diagram.current?.cancelPending();
    return r;
  };
  const loadRef = useRef(load);
  loadRef.current = load;
  const rebaseRef = useRef(d.rebase);
  rebaseRef.current = d.rebase;
  // After a conflict with another tab, this tab's edits live only in memory. If
  // something else is about to replace them (another design, a pasted link),
  // keep them as a copy first, so the status text's promise holds. False when
  // the copy couldn't be saved: then nothing may replace them.
  const rescueRef = useRef((): boolean => true);
  rescueRef.current = () => {
    if (!d.conflict || d.history.past.length === 0) return true;
    const copy = asCopy(d.design, langRef.current);
    const r = storeAll.saveDesign(copy);
    if (r.ok)
      setNotice({
        kind: "info",
        text: `Your edits to "${d.design.name}" were kept as "${copy.name}".`,
        code: "edits-kept",
        params: { from: d.design.name, to: copy.name },
      });
    return r.ok;
  };

  const persisted = useRef(false);
  useEffect(() => {
    if (persisted.current) return;
    persisted.current = true;
    if (!initial && boot.fragment.kind !== "design") {
      persistOpened(storeRef.current, boot.design);
      rebaseRef.current();
    }
  }, [boot, initial]);

  // Opening a shared link: at startup, and when one is pasted into this tab
  // (hashchange). Only the latest request counts.
  const request = useRef(0);
  const flushRef = useRef(d.flush);
  flushRef.current = d.flush;
  const hashRef = useRef({ getHash, clearHash, setHash });
  hashRef.current = { getHash, clearHash, setHash };
  const openShared = useRef((payload: string, atStartup: boolean) => {
    const token = ++request.current;
    decodeShare(payload).then(
      (design) => {
        if (token !== request.current) return;
        setNotice(null);
        const showShared = () => {
          setShared(true);
          setShareLink(null); // the old design's link bar and "Link copied" don't belong on the new one
        };
        const r: LoadResult = rescueRef.current() // may set a notice of its own
          ? loadRef.current(design, { readOnly: true })
          : { ok: false, reason: "unsaved" };
        if (!r.ok) {
          // The open design's edits exist nowhere else: they stay, and the link
          // isn't opened unless the maker says to drop them.
          const link = hashRef.current.getHash();
          hashRef.current.clearHash();
          setNotice({
            kind: "error",
            text: refusalMessage(r.reason),
            code: refusalCode(r.reason),
            action: {
              label: OPEN_ANYWAY,
              code: "open-anyway",
              run: () => {
                setNotice(null);
                // Another open since (a design, another link) makes this stale.
                if (token !== request.current) return;
                loadRef.current(design, { readOnly: true, discardPending: true });
                showShared();
                // The shared view keeps its link, as one opened straight away does.
                hashRef.current.setHash(link);
              },
            },
          });
          return;
        }
        showShared();
      },
      (e: unknown) => {
        if (token !== request.current) return;
        hashRef.current.clearHash();
        setNotice({ kind: "error", ...describeError(e, { text: "This link can't be opened.", code: "link-unopenable" }) });
        // At startup there's only the blank placeholder to replace.
        if (!atStartup) return;
        setShared(false);
        const fallback = pickSaved(storeRef.current, langRef.current);
        persistOpened(storeRef.current, fallback);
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

  // A teacher's challenge link: a fresh editable copy of its design, a run with the warnings hidden. The pieces
  // that live below (the challenge state, openDesign) are reached through refs set further down.
  const startSharedRef = useRef<(design: string, shared: SharedChallenge) => boolean>(() => false);
  const abandonRef = useRef<(design: string) => void>(() => undefined);
  const openDesignRef = useRef<(design: Design, discardPending?: boolean, rescue?: boolean) => LoadResult>(() => ({ ok: false, reason: "unsaved" }));
  const openChallenge = useRef((payload: string) => {
    const token = ++request.current;
    decodeChallenge(payload).then(
      (link) => {
        if (token !== request.current) return;
        setNotice(null);
        const now = new Date().toISOString();
        const copy: Design = { ...link.design, id: crypto.randomUUID(), name: link.title, createdAt: now, updatedAt: now };
        const shared: SharedChallenge = { title: link.title, ...(link.hint ? { hint: link.hint } : {}), types: copy.parts.map((x) => x.type) };
        const begin = (discard: boolean) => {
          const saved = storeRef.current.saveDesign(copy);
          if (!saved.ok) return setNotice({ kind: "error", text: saved.message, code: saved.code });
          // The design is a challenge before it opens, so its first render already hides the warnings.
          if (!startSharedRef.current(copy.id, shared)) {
            storeRef.current.deleteDesign(copy.id);
            return setNotice({ kind: "error", text: CHALLENGE_LEAD[langRef.current].noStorage });
          }
          const r = openDesignRef.current(copy, discard, !discard);
          if (r.ok) return setChallengeFocus((n) => n + 1);
          storeRef.current.deleteDesign(copy.id);
          abandonRef.current(copy.id);
          hashRef.current.clearHash();
          setNotice({
            kind: "error",
            text: refusalMessage(r.reason),
            code: refusalCode(r.reason),
            action: {
              label: OPEN_ANYWAY,
              code: "open-anyway",
              run: () => {
                setNotice(null);
                if (token === request.current) begin(true);
              },
            },
          });
        };
        begin(false);
      },
      (e: unknown) => {
        if (token !== request.current) return;
        hashRef.current.clearHash();
        setNotice({ kind: "error", ...describeError(e, { text: "This link can't be opened.", code: "link-unopenable" }) });
      },
    );
  });
  useEffect(() => {
    if (boot.fragment.kind !== "challenge") return;
    openChallenge.current(boot.fragment.payload);
    return () => {
      request.current++;
    };
  }, [boot]);

  useEffect(() => {
    const onHash = () => {
      const fragment = classifyFragment(hashRef.current.getHash());
      if (fragment.kind === "legacy") setNotice({ kind: "info", text: LEGACY_LINK_MESSAGE, code: "link-legacy" });
      if (fragment.kind === "challenge") {
        flushRef.current();
        openChallenge.current(fragment.payload);
        return;
      }
      if (fragment.kind !== "design") return;
      flushRef.current();
      openShared.current(fragment.payload, false);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  /** Opens `design`, unless the open design's edits would be lost: then it stays open (see LoadResult). */
  const openDesign = (design: Design, discardPending = false, rescue = true): LoadResult => {
    if (rescue && !rescueRef.current()) return { ok: false, reason: "unsaved" };
    const r = load(design, { readOnly: false, discardPending });
    if (!r.ok) return r;
    // Leaving a shared view: drop its link so a reload doesn't reopen it.
    if (classifyFragment(getHash()).kind !== "none") clearHash();
    request.current++;
    // A refused link's "Open anyway" is stale now (the only notice with a button).
    setNotice((n) => (n?.action ? null : n));
    setShared(false);
    setShareLink(null); // the link bar was for the design being left
    storeAll.setLastOpened(design.id);
    return r;
  };

  /** The 3D tab's shortcut to the example with a whole arm; anything in the way goes to the gallery, which says why. */
  const openArmExample = (example: RobotExample) => {
    const made = EXAMPLES.find((x) => x.id === example)!.build(langRef.current);
    if (!storeAll.saveDesign(made).ok) return setExamplesOpen(true);
    // The button that was pressed is gone with the old design: the caret goes to the console beside the arm.
    if (openDesign(made).ok) return setConsoleFocus((n) => n + 1);
    storeAll.deleteDesign(made.id);
    setExamplesOpen(true);
  };

  const makeCopy = () => {
    const now = new Date().toISOString();
    const copy: Design = { ...d.design, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    const r = storeAll.saveDesign(copy);
    if (!r.ok) {
      setNotice({ kind: "error", text: r.message, code: r.code });
      return;
    }
    clearHash();
    openDesign(copy);
  };

  // After a conflict with another tab: take the stored version, dropping this
  // tab's edits (the maker confirmed), or save this tab's version as a new design.
  const loadTheirs = () => {
    const stored = storeAll.loadDesign(d.design.id);
    if (!stored) {
      setNotice({ kind: "error", text: "Couldn't open the other tab's version.", code: "other-tab-unopenable" });
      return;
    }
    openDesign(stored, true, false);
  };

  const keepMineAsCopy = () => {
    const copy = asCopy(d.design, langRef.current);
    const r = storeAll.saveDesign(copy);
    if (!r.ok) {
      setNotice({ kind: "error", text: r.message, code: r.code });
      return;
    }
    openDesign(copy, true, false);
  };

  const share = async () => {
    let link: string;
    try {
      link = await encodeShare(d.design, window.location.origin + window.location.pathname);
    } catch {
      setShareLink(null);
      setNotice({ kind: "error", text: SHARE_FAILED, code: "share-failed" });
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(link);
      setShareLink(null);
      setNotice({ kind: "info", text: "Link copied", code: "link-copied" });
    } catch {
      setShareLink(link);
    }
  };

  const [drawer, setDrawer] = useState(false);
  /** Close the parts drawer; focus goes back to the Parts button that opened it. */
  const closeDrawer = () => {
    if (!drawer) return;
    setDrawer(false);
    partsBtn.current?.focus();
  };
  const warnings = useMemo(() => runChecks(d.design, lang), [d.design, lang]);
  // The challenge this design is, if any (kept on this device, never in the design). While one runs, the
  // warnings are hidden where the app would volunteer them (each place asks WarningsHiddenContext) and the
  // assistant waits; the console keeps its checks but not their words, so a part that won't run is named
  // there without its reason, as on a bench.
  const ch = useChallenge(d.design.id, d.readOnly);
  const consoleWarnings = useMemo(
    () => (ch.hiding ? warnings.map((w) => ({ ...w, what: CHALLENGE_LEAD[lang].reasonHidden, why: "", fix: "" })) : warnings),
    [ch.hiding, warnings, lang],
  );
  startSharedRef.current = ch.startShared;
  abandonRef.current = ch.abandon;
  openDesignRef.current = openDesign;
  // "Share as a challenge" is offered for a design with something wrong in it (the fault), that is the maker's
  // own to edit and is not itself a challenge being run.
  const canShareChallenge = !d.readOnly && !ch.run && !ch.solved && warnings.length > 0;
  const openChallenges = () => {
    cancelPending();
    setChallengesLoaded(true);
    setChallengesOpen(true);
  };
  // The Console tab (and the top-bar button) exist while a board is placed.
  const hasBoard = useMemo(() => d.design.parts.some((p) => boardLanguage(p.type) !== null), [d.design]);
  // A board taken away ends the picture's run with it.
  useEffect(() => {
    if (!hasBoard) setPictureRunning(false);
  }, [hasBoard]);
  // The console runs while its tab or the 3D tab shows, or the picture runs it.
  const consoleLive = consoleOpen || sim3dActive || (picture && pictureRunning);
  // The 3D bench's hands (R215): the console runs while the tab shows, so its start only makes sure the console is loaded.
  const bench3dRun = useMemo(() => ({ running: consoleLive, console: consoleControls, start: () => setConsoleLoaded(true) }), [consoleLive, consoleControls]);
  // `wires` holds wire and cable ids alike, as warnings do.
  const [buildConnection, setBuildConnection] = useState<string | null>(null);
  const [warningHighlight, setHighlight] = useState<{ parts: string[]; wires: string[] } | null>(null);
  // The servos the 3D view's Robot is pointing at (a joint that just moved, a row under the pointer, R193) light up like a warning's parts.
  const [sim3dParts, setSim3dParts] = useState<string[]>([]);
  const highlight = useMemo(() => {
    // A warning pointed at wins; else what the assistant changed, while the design is still the one it changed.
    const base = warningHighlight ?? (assistantMarks && assistantMarks.design === d.design ? { parts: assistantMarks.parts, wires: assistantMarks.wires } : null);
    return sim3dParts.length ? { parts: [...(base?.parts ?? []), ...sim3dParts], wires: base?.wires ?? [] } : base;
  }, [warningHighlight, sim3dParts, assistantMarks, d.design]);
  const center = useRef({ x: 400, y: 300 });
  // The zoom level and what changed it: the top bar says it, but not the fit
  // a design opens with, and wheel steps once they settle (A65).
  const narrow = useMedia(NARROW);
  const [zoom, setZoom] = useState<{ value: number; source: ZoomSource }>({ value: 1, source: "load" });
  // Counts the maker's own pans and zooms: the tutorial card stops framing a step's pins after one.
  const [userMoves, setUserMoves] = useState(0);
  const userMove = useCallback(() => setUserMoves((n) => n + 1), []);

  const [currency, setCurrency] = useCurrency();
  const [shop, setShop] = useShop();
  const [showFlow, setShowFlow] = useFlow();
  // At wide widths the library is a sidebar and the Parts button is not displayed.
  const [partsHidden, setPartsHidden] = useState(false);
  // The sidebar can be hidden to give the diagram the room (R174): remembered
  // on this device, and only a wide window's choice (a narrow one has the drawer).
  const [libraryHidden, setLibraryHidden] = useStoredFlag("library-hidden");
  const libraryCollapsed = libraryHidden && !narrow;
  useLayoutEffect(() => {
    const check = () => {
      const el = partsBtn.current;
      setPartsHidden(!!el && getComputedStyle(el).display === "none");
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [libraryCollapsed]);
  const libraryShown = drawer || partsHidden;
  // The Parts button: brings a hidden sidebar back with its search box ready, or opens the drawer.
  const [searchFocus, setSearchFocus] = useState(0);
  const openLibrary = () => {
    if (libraryCollapsed) {
      setLibraryHidden(false);
      setSearchFocus((n) => n + 1);
    } else setDrawer(true);
  };
  useEffect(() => {
    if (searchFocus > 0) document.querySelector<HTMLInputElement>(".library-search")?.focus();
  }, [searchFocus]);
  const hideLibrary = () => {
    setLibraryHidden(true);
    // The button that hid it is gone: focus goes to the one that brings it back.
    requestAnimationFrame(() => partsBtn.current?.focus());
  };
  const lastPointer = useLastPointerType();
  // Full screen, the presentation view and the recorder (R174).
  const fullscreen = useFullscreen();
  const recorder = useRecorder(recorderEnv);
  const [recordOpen, setRecordOpen] = useState(false);
  const [presenting, setPresenting] = useState(() => presentRequested(window.location.search));
  const [presentStep, setPresentStep] = useState(0);
  const [pointer, setPointer] = useStoredFlag("present-pointer");
  // The Picture view's breadboard (R187); the same key as PictureView's BREAD_FLAG, which loads lazily.
  const [breadboard, setBreadboard] = useStoredFlag("picture-breadboard");
  const stops = useMemo(() => presentStops(d.design), [d.design]);
  // Presenting took the page full screen: leaving full screen (Esc does) ends the presentation with it.
  const presentedFullscreen = useRef(false);
  const startPresenting = () => {
    cancelPending();
    setDrawer(false);
    setPresentStep(0);
    d.select(null);
    setPresenting(true);
    if (fullscreen.supported && !document.fullscreenElement)
      void fullscreen.enter().then((ok) => {
        presentedFullscreen.current = ok;
      });
  };
  const stopPresenting = useCallback(() => {
    setPresenting(false);
    if (presentedFullscreen.current) void fullscreen.exit();
    presentedFullscreen.current = false;
    // A presentation link's parameter goes, so a reload opens the ordinary view.
    if (presentRequested(window.location.search))
      window.history.replaceState(null, "", window.location.pathname + withoutPresent(window.location.search) + window.location.hash);
  }, [fullscreen]);
  useEffect(() => {
    // Asked of the page itself, not of state that may be a render behind the request's answer.
    if (presenting && presentedFullscreen.current && !document.fullscreenElement) stopPresenting();
  }, [presenting, fullscreen.active, stopPresenting]);
  const goToStop = (index: number) => {
    const stop = stops[index];
    if (!stop) return;
    setPresentStep(index);
    d.select(stop.kind === "part" ? { kind: "part", id: stop.id } : null);
    diagram.current?.focusPart(stop.kind === "part" ? stop.id : null);
  };
  // The view's room changes as the chrome goes, with full screen and with the
  // window: while presenting, the stop is framed again whenever it does. When
  // the presentation ends, the whole design is fitted to the room that is back.
  const stepRef = useRef({ presentStep, stops });
  stepRef.current = { presentStep, stops };
  const wasPresenting = useRef(false);
  useEffect(() => {
    if (!presenting) {
      if (!wasPresenting.current) return;
      wasPresenting.current = false;
      const frame = requestAnimationFrame(() => diagram.current?.fit());
      return () => cancelAnimationFrame(frame);
    }
    wasPresenting.current = true;
    const el = document.querySelector(".diagram");
    if (!el || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const stop = stepRef.current.stops[stepRef.current.presentStep];
        diagram.current?.focusPart(stop?.kind === "part" ? stop.id : null);
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [presenting]);
  const copyPresentLink = async (): Promise<LinkResult> => {
    let link: string;
    try {
      link = await encodeShare(d.design, presentBase(window.location.origin, window.location.pathname));
    } catch {
      return { copied: false, link: null };
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(link);
      return { copied: true };
    } catch {
      return { copied: false, link };
    }
  };
  // Record: the clock and Stop while one runs, else the dialog. A finished video opens the dialog again.
  const recordMs = recorder.state.kind === "recording" ? recorder.state.ms : null;
  const record = recorder.supported
    ? {
        ms: recordMs,
        start: () => {
          cancelPending();
          setRecordOpen(true);
        },
        stop: recorder.stop,
      }
    : undefined;
  const recorderKind = recorder.state.kind;
  useEffect(() => {
    if (recorderKind === "done") setRecordOpen(true);
  }, [recorderKind]);
  const stage = {
    onPresent: startPresenting,
    fullscreen,
    record,
    picture: { on: picture, set: setPicture },
  };
  const tour = useTutorial({
    libraryShown,
    touch: lastPointer === "touch",
    boot,
    design: d.design,
    warnings,
    readOnly: d.readOnly,
    startDesign: (name) => openNewDesign(storeAll, name, (x) => openDesign(x)),
    designNames: () => storeAll.listDesigns().map((s) => s.name),
  });
  // A wire waiting for its second tap is dropped by anything that changes the
  // design under it or covers the diagram, so a later tap never finishes it.
  const cancelPending = () => diagram.current?.cancelPending();

  // ---- The assistant (R213) ----
  const openAssistant = useCallback(() => {
    diagram.current?.cancelPending();
    setAssistantLoaded(true);
    setAssistantOpen(true);
  }, []);
  // A warning's "Ask the assistant" and "Fix": the panel opens and sends (a Fix with the warning as its target).
  const askAssistant = (w: Warning, fix: boolean) => {
    openAssistant();
    const words = UI[langRef.current].warnings;
    setAssistantRequest((x) => ({ text: fix ? words.fixPrompt(w.what) : words.askPrompt(w.what), targets: fix ? [w] : undefined, n: (x?.n ?? 0) + 1 }));
  };
  // A: the panel opens and closes, when no field has the keys, no dialog is open and nothing is presented.
  const assistantKey = useRef({ presenting, open: assistantOpen });
  assistantKey.current = { presenting, open: assistantOpen };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "a" && e.key !== "A") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return;
      if (isTypingTarget(e.target) || modalOpen() || assistantKey.current.presenting) return;
      e.preventDefault();
      if (assistantKey.current.open) {
        setAssistantOpen(false);
        if (document.activeElement?.closest(".assistant-panel")) focusAssistantButton();
      } else openAssistant();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openAssistant]);
  // While a request runs the top bar's controls are inert too (all but the Assistant button), and the
  // keys that edit from anywhere (undo, redo, delete, the picture's turn and nudge) do nothing.
  useEffect(() => {
    if (!assistantBusy) return;
    const held = [...document.querySelectorAll<HTMLElement>(".topbar button, .topbar input, .topbar select")].filter((el) => !el.matches("[data-assistant-btn]") && !el.hasAttribute("inert"));
    for (const el of held) el.setAttribute("inert", "");
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.(".assistant-panel, dialog")) return;
      const k = e.key.toLowerCase();
      const edits = ((e.metaKey || e.ctrlKey) && (k === "z" || k === "y")) || k === "delete" || k === "backspace" || (!e.metaKey && !e.ctrlKey && k === "r") || (e.shiftKey && k.startsWith("arrow"));
      if (!edits) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      for (const el of held) el.removeAttribute("inert");
      window.removeEventListener("keydown", onKey, true);
    };
  }, [assistantBusy]);

  useEffect(() => diagram.current?.cancelPending(), [d.design.id, d.readOnly]);
  const tourPins =
    tour.view.kind === "running" ? tour.view.state.targets.flatMap((t) => (t.kind === "pin" ? [t.ref] : [])) : undefined;

  // The form for the maker's own parts: open on a new part (spec null) or on one to edit.
  const [partForm, setPartForm] = useState<{ open: boolean; spec: CustomPartSpec | null; template?: CustomPartSpec | null; templateOf?: string }>({
    open: false,
    spec: null,
  });
  // Where focus goes back to when the form closes: the button that opened it, if it is still there.
  const partFormOpener = useRef<HTMLElement | null>(null);
  const partActions = useMemo<CustomPartActions | null>(
    () =>
      d.readOnly
        ? null
        : {
            make: (name) => {
              cancelPending();
              partFormOpener.current = document.activeElement as HTMLElement | null;
              const typed = name?.trim().slice(0, NAME_MAX).trim();
              // A typed name fills the form's name; the rest is the blank form's two pins.
              const template = typed ? parseCustomPart({ id: newCustomPartId(), name: typed, category: "Sensors", pins: BLANK_PINS }) : null;
              setPartForm({ open: true, spec: null, template });
            },
            makeFrom: (template, of) => {
              cancelPending();
              partFormOpener.current = document.activeElement as HTMLElement | null;
              setPartForm({ open: true, spec: null, template, templateOf: of });
            },
            exportParts: () => {
              const parts = libraryCustomParts();
              const t = PART_CARD[langRef.current].file;
              if (!parts.length) return setNotice({ kind: "info", text: t.nothing });
              downloadBlob(new Blob([partsFileText(parts)], { type: "application/json;charset=utf-8" }), PARTS_FILE_NAME);
              setNotice({ kind: "info", text: t.exported(parts.length) });
            },
            importParts: (file) => {
              const t = PART_CARD[langRef.current].file;
              if (file.size > PARTS_FILE_MAX_CHARS * 4) return setNotice({ kind: "error", text: t.tooBig });
              void file.text().then(
                (text) => {
                  const r = readPartsFile(text);
                  if (!r.ok) return setNotice({ kind: "error", text: r.why === "too-big" ? t.tooBig : t.notParts });
                  const store = storeRef.current;
                  const have = new Set(store.listCustomParts().map((x) => x.id));
                  let added = 0;
                  let replaced = 0;
                  let full = false;
                  for (const spec of r.parts) {
                    const res = store.saveCustomPart(spec);
                    if (res.ok) have.has(spec.id) ? replaced++ : added++;
                    else if (res.code === "part-library-full") full = true;
                    else return setNotice({ kind: "error", text: res.message, code: res.code, params: res.params });
                  }
                  setLibraryCustomParts(store.listCustomParts());
                  if (full && !added && !replaced) return setNotice({ kind: "error", text: t.full(CUSTOM_LIBRARY_MAX) });
                  const skipped = r.skipped + (r.parts.length - added - replaced);
                  setNotice({ kind: full ? "error" : "info", text: `${t.imported(added, replaced, skipped)}${full ? ` ${t.full(CUSTOM_LIBRARY_MAX)}` : ""}` });
                },
                () => setNotice({ kind: "error", text: t.notParts }),
              );
            },
            addShared: (spec) => {
              const store = storeRef.current;
              const res = store.saveCustomPart(spec);
              if (!res.ok) return setNotice({ kind: "error", text: res.message, code: res.code, params: res.params });
              setLibraryCustomParts(store.listCustomParts());
              setNotice({ kind: "info", text: COMMUNITY[langRef.current].added(spec.name) });
            },
            edit: (id) => {
              const spec = customPartSpec(id);
              if (!spec) return;
              cancelPending();
              partFormOpener.current = document.activeElement as HTMLElement | null;
              setPartForm({ open: true, spec });
            },
          },
    // cancelPending reads a ref; the actions only change with read-only.
    [d.readOnly],
  );
  // Another tab saved or deleted one of the maker's parts.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CUSTOM_PARTS_KEY || e.key === null) setLibraryCustomParts(storeRef.current.listCustomParts());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  /** Saves the part on this device, and into the open design when it places it (one undo step). */
  const saveOwnPart = (spec: CustomPartSpec) => {
    const r = storeAll.saveCustomPart(spec);
    if (!r.ok) return r;
    setLibraryCustomParts(storeAll.listCustomParts());
    if (!d.readOnly) {
      const next = updateCustomPart(d.design, spec);
      if (next !== d.design) {
        cancelPending();
        d.apply(next);
      }
    }
    return r;
  };
  const deleteOwnPart = (id: string) => {
    const r = storeAll.deleteCustomPart(id);
    if (r.ok) setLibraryCustomParts(storeAll.listCustomParts());
    return r;
  };

  // The canvas in the middle: the wiring diagram, or the Picture view (R186), which edits the same design.
  const canvas = {
    design: d.design,
    warnings,
    selection: d.selection,
    buildConnection,
    highlight,
    // Presenting: the design is shown, never changed by a stray drag.
    readOnly: d.readOnly || presenting,
    onSelect: d.select,
    onPreview: d.preview,
    onCommit: d.commit,
    onApply: d.apply,
    onNotice: (text: string) => setNotice({ kind: "info", text, ...knownNotice(text) }),
    onCenterChange: (p: { x: number; y: number }) => void (center.current = p),
    controls: diagram,
    onZoomChange: (value: number, source: ZoomSource) => setZoom({ value, source }),
    onUserMove: userMove,
    tourPins,
    showFlow,
    sim: simVisuals ?? undefined,
  };

  const viewControls = (
    <ViewControls
      compact={narrow}
      showFlow={showFlow}
      onShowFlow={setShowFlow}
      zoom={zoom.value}
      zoomSource={zoom.source}
      onZoomIn={() => {
        userMove();
        diagram.current?.zoomIn();
      }}
      onZoomOut={() => {
        userMove();
        diagram.current?.zoomOut();
      }}
      onZoomReset={() => {
        userMove();
        diagram.current?.resetZoom();
      }}
      onFit={() => {
        userMove();
        diagram.current?.fit();
      }}
    />
  );

  return (
    <CustomPartsContext.Provider value={partActions}>
    <WarningsHiddenContext.Provider value={ch.hiding}>
    <div
      className={`app${libraryCollapsed ? " library-collapsed" : ""}${presenting ? " is-presenting" : ""}${presenting && pointer ? " has-pointer" : ""}`}
      data-presenting={presenting ? "" : undefined}
      data-assistant-busy={assistantBusy ? "" : undefined}
    >
      <TopBar
        showFlow={showFlow}
        onShowFlow={setShowFlow}
        design={d.design}
        currency={currency}
        shop={shop}
        onNotice={(n) => setNotice({ ...n, ...knownNotice(n.text) })}
        name={d.design.name}
        readOnly={d.readOnly}
        onRename={(name) => d.apply(renameDesign(d.design, name))}
        canUndo={d.history.past.length > 0 && !d.readOnly}
        canRedo={d.history.future.length > 0 && !d.readOnly}
        onUndo={() => {
          cancelPending();
          d.undo();
        }}
        onRedo={() => {
          cancelPending();
          d.redo();
        }}
        saveState={d.saveState}
        saveMessage={d.saveMessage}
        saveCode={d.saveCode}
        conflict={d.conflict}
        onLoadTheirs={loadTheirs}
        onKeepCopy={keepMineAsCopy}
        onOpenLibrary={() => {
          cancelPending();
          openLibrary();
        }}
        libraryCollapsed={libraryCollapsed}
        stage={stage}
        partsRef={partsBtn}
        onOpenDesigns={() => {
          cancelPending();
          setDesignsOpen(true);
        }}
        onOpenExamples={() => {
          cancelPending();
          setExamplesOpen(true);
        }}
        onOpenExport={cancelPending}
        onShare={() => void share()}
        onShareChallenge={canShareChallenge ? () => setShareChallengeOpen(true) : undefined}
        onTutorial={() => {
          cancelPending();
          tour.refreshDone();
          setTutorialsOpen(true);
        }}
        onAssistant={() => {
          // The button toggles, as the A key does.
          if (assistantOpen) setAssistantOpen(false);
          else openAssistant();
        }}
        assistantOpen={assistantOpen}
        onConsole={!hasBoard ? undefined : () => {
          cancelPending();
          setConsoleLoaded(true);
          setConsoleRequest((n) => n + 1);
        }}
        onRealBoard={!hasBoard || !browserSerial() ? undefined : (boardId) => {
          cancelPending();
          setConsoleLoaded(true);
          setConsoleRequest((n) => n + 1);
          setRealBoardRequest((r) => ({ boardId, n: (r?.n ?? 0) + 1 }));
        }}
        consoleOpen={consoleOpen}
        designsRef={designsBtn}
        compactViewControls={viewControls}
      />
      {shared && <ShareBanner onCopy={makeCopy} />}
      {/* Always mounted, so an info notice put in it later is announced. Errors are alerts of their own. */}
      <div aria-live="polite" data-notices="">
        {notice?.kind === "info" && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
      </div>
      {notice?.kind === "error" && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
      {shareLink && (
        <div className="share-popover">
          <label>
            {ui.notice.copyThisLink}
            <input
              readOnly
              value={shareLink}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <button type="button" className="icon-btn" onClick={() => setShareLink(null)}>
            {ui.notice.close}
          </button>
        </div>
      )}
      <ExamplesDialog
        store={storeAll}
        open={examplesOpen}
        onOpenDesign={(x, discard, drop) => openDesign(x, discard || !!drop, !drop)}
        onClose={() => setExamplesOpen(false)}
      />
      <DesignsDialog
        store={storeAll}
        open={designsOpen}
        currentId={d.design.id}
        // Dropping the edits (the maker's explicit choice) also skips keeping a copy.
        onOpenDesign={(x, discard, drop) => openDesign(x, discard || !!drop, !drop)}
        onRenameCurrent={(name) => d.apply(renameDesign(d.design, name))}
        onDeletedCurrent={() => {
          const car = obstacleCar(lang);
          storeAll.saveDesign(car);
          openDesign(car, true);
        }}
        onNotice={(text, code) => setNotice({ kind: "error", text, code })}
        onClose={() => {
          setDesignsOpen(false);
          designsBtn.current?.focus();
        }}
      />
      <TutorialsDialog
        open={tutorialsOpen}
        current={tour.current}
        done={tour.done}
        onPick={tour.start}
        onChallenges={d.readOnly ? undefined : openChallenges}
        onClose={(picked) => {
          setTutorialsOpen(false);
          if (!picked) focusTutorialButton();
        }}
      />
      <div className="body" inert={assistantBusy}>
        <Library
          open={drawer}
          onClose={closeDrawer}
          collapsed={libraryCollapsed}
          onCollapse={hideLibrary}
          disabledReason={d.readOnly ? readOnlyReason(lang) : undefined}
          designParts={d.design.customParts}
          onAdd={(type) => {
            const r = addPart(d.design, type, dropPoint(d.design, type, center.current));
            if (r.partId) d.apply(r.design);
            else {
              const text = r.ownLimit ? OWN_PARTS_LIMIT_MESSAGE : PARTS_LIMIT_MESSAGE;
              setNotice({ kind: "info", text, ...knownNotice(text) });
            }
            closeDrawer();
          }}
        />
        {drawer && <div className="scrim" onClick={closeDrawer} aria-hidden />}
        <main className="main">
          {!narrow && (
            <div className="drawing-bar">
              <h2><CircuitBoard aria-hidden size={20} />{picture ? (breadboard ? PICTURE[lang].headingBread : PICTURE[lang].heading) : ui.diagram.region}</h2>
              <div className="drawing-tools">
                {viewControls}
                <StageTools {...stage} />
              </div>
            </div>
          )}
          <section className="diagram" aria-label={ui.diagram.region}>
            {picture ? (
              <Loaded>
                <PictureView
                  {...canvas}
                  breadboard={breadboard}
                  onBreadboard={setBreadboard}
                  run={hasBoard ? {
                    running: consoleLive,
                    // Stop is offered only while nothing else keeps the console running.
                    mine: pictureRunning && !consoleOpen && !sim3dActive,
                    console: consoleControls,
                    start: () => {
                      setConsoleLoaded(true);
                      setPictureRunning(true);
                    },
                    stop: () => setPictureRunning(false),
                  } : undefined}
                />
              </Loaded>
            ) : (
              <Diagram {...canvas} />
            )}
            {d.design.parts.length === 0 && !d.readOnly && !presenting && tour.view.kind === "off" && (
              <StartPanel
                onBoard={() => {
                  cancelPending();
                  // Where the library is always visible, the search box is the way in.
                  if (partsHidden) document.querySelector<HTMLInputElement>(".library-search")?.focus();
                  else openLibrary();
                }}
                onExample={() => {
                  cancelPending();
                  setExamplesOpen(true);
                }}
                onTutorial={() => {
                  cancelPending();
                  tour.refreshDone();
                  setTutorialsOpen(true);
                }}
                onChallenge={openChallenges}
              />
            )}
            <WarningsPanel
              warnings={warnings}
              cables={d.design.cables}
              onHighlight={setHighlight}
              onSelect={d.select}
              onAsk={(w) => askAssistant(w, false)}
              onFix={d.readOnly ? undefined : (w) => askAssistant(w, true)}
            />
          </section>
          <BottomPanel
            onBuildFocus={setBuildConnection}
            design={d.design}
            selection={d.selection}
            readOnly={d.readOnly}
            currency={currency}
            onCurrency={setCurrency}
            shop={shop}
            onShop={setShop}
            onSelect={d.select}
            onApply={d.apply}
            hasConsole={hasBoard}
            consoleRequest={consoleRequest}
            onConsoleActive={(active, beside) => {
              setConsoleOpen(active);
              setConsoleBeside(beside);
              if (active) setConsoleLoaded(true);
            }}
            consoleTall={realBoardOpen}
            hasSim3d={hasBoard}
            onSim3dActive={(active) => {
              setSim3dActive(active);
              if (active) {
                setSim3dLoaded(true);
                setConsoleLoaded(true);
              }
            }}
            sim3d={
              sim3dLoaded && (
                <Loaded>
                  <Sim3DPanel
                    design={d.design}
                    visuals={simVisuals}
                    lang={lang}
                    active={sim3dActive}
                    live={consoleOpen || sim3dActive}
                    onOpenArm={openArmExample}
                    selectedPart={d.selection?.kind === "part" ? d.selection.id : null}
                    onMarkParts={setSim3dParts}
                    // The bench's controls (R215) press with the console's hands; the console runs while the tab shows.
                    run={hasBoard ? bench3dRun : undefined}
                  />
                </Loaded>
              )
            }
            console={
              consoleLoaded && (
                <Loaded>
                  <ConsolePanel
                    design={d.design}
                    warnings={consoleWarnings}
                    lang={lang}
                    open={consoleOpen}
                    compact={consoleBeside}
                    focusRequest={consoleFocus}
                    realBoardRequest={realBoardRequest}
                    live={consoleLive}
                    preferredBoard={d.selection?.kind === "part" ? d.selection.id : null}
                    onVisuals={setSimVisuals}
                    onControls={setConsoleControls}
                    onRealBoard={setRealBoardOpen}
                    readOnly={d.readOnly}
                  />
                </Loaded>
              )
            }
          />
        </main>
      </div>
      {assistantLoaded && (
        <Loaded floating>
          <AssistantPanel
            design={d.design}
            lang={lang}
            open={assistantOpen}
            readOnly={d.readOnly}
            selected={d.selection?.kind === "part" ? d.selection.id : null}
            warnings={warnings}
            request={assistantRequest}
            onApply={(next) => {
              cancelPending();
              // A part the assistant placed may land out of view: show the whole design again.
              const placed = next.parts.some((p) => !d.design.parts.some((q) => q.id === p.id));
              d.apply(next);
              if (placed) requestAnimationFrame(() => diagram.current?.fit());
            }}
            onUndo={() => {
              cancelPending();
              d.undo();
            }}
            onHighlight={(h, on) => setAssistantMarks(h ? { design: on ?? d.design, ...h } : null)}
            onSaveOwnParts={(specs) => {
              // The names of the parts the library would not take, so the thread can say so.
              const lost = specs.filter((spec) => !storeAll.saveCustomPart(spec).ok).map((spec) => spec.name);
              setLibraryCustomParts(storeAll.listCustomParts());
              return lost;
            }}
            onBusy={setAssistantBusy}
            onClose={() => {
              setAssistantOpen(false);
              focusAssistantButton();
            }}
          />
        </Loaded>
      )}
      {shareChallengeOpen && (
        <Loaded floating>
          <ShareChallengeDialog open design={d.design} onClose={() => setShareChallengeOpen(false)} />
        </Loaded>
      )}
      {challengesLoaded && (
        <Loaded floating>
          <ChallengesDialog
            store={storeAll}
            open={challengesOpen}
            current={ch.run && ch.run.id !== SHARED_ID ? ch.run.id : null}
            done={ch.done}
            onStart={(design, id) => {
              const ok = ch.start(design, id);
              if (ok) setChallengeFocus((n) => n + 1);
              return ok;
            }}
            onAbandon={ch.abandon}
            onOpenDesign={(x, discard, drop) => openDesign(x, discard || !!drop, !drop)}
            onClose={() => setChallengesOpen(false)}
          />
        </Loaded>
      )}
      {(ch.run || ch.solved) && (
        <Loaded floating>
          <ChallengeCard
            run={ch.run}
            solved={ch.solved}
            design={d.design}
            warnings={warnings}
            assistantOpen={assistantOpen}
            focusToken={challengeFocus}
            onHint={ch.hint}
            onSolve={ch.solve}
            onStop={ch.stop}
            onDismiss={ch.dismiss}
            onMore={openChallenges}
          />
        </Loaded>
      )}
      <TutorialCard
        view={tour.view}
        assistantOpen={assistantOpen}
        onStart={() => tour.start()}
        onNoThanks={tour.noThanks}
        onSkip={() => {
          tour.skip();
          focusTutorialButton();
        }}
        onNext={tour.next}
        onFinish={() => {
          tour.finish();
          focusTutorialButton();
        }}
        drawerOpen={drawer}
        libraryShown={libraryShown}
        onFit={() => diagram.current?.fit()}
        onFrame={(dx, dy, factor, about) => diagram.current?.frame(dx, dy, factor, about)}
        zoom={zoom.value}
        userMoves={userMoves}
      />
      {presenting && (
        <PresentBar
          designName={d.design.name}
          stops={stops}
          index={Math.min(presentStep, stops.length - 1)}
          onStep={goToStop}
          showFlow={showFlow}
          onShowFlow={setShowFlow}
          onFit={() => diagram.current?.focusPart(null)}
          pointer={pointer}
          onPointer={setPointer}
          fullscreen={fullscreen}
          record={record}
          onCopyLink={copyPresentLink}
          onExit={stopPresenting}
        />
      )}
      {/* A narrow window has no zoom bar to carry the running recording's clock. */}
      {narrow && record && record.ms !== null && <RecordButton record={record} pill />}
      <RecordDialog
        open={recordOpen}
        recorder={recorder}
        designName={d.design.name}
        onBegin={({ mic, present }) => {
          void recorder.start({ mic }).then((ok) => {
            if (!ok) return;
            setRecordOpen(false);
            if (present && !presenting) startPresenting();
          });
        }}
        onClose={() => setRecordOpen(false)}
      />
      <CustomPartDialog
        open={partForm.open}
        spec={partForm.spec}
        template={partForm.template}
        templateOf={partForm.templateOf}
        inLibrary={!!partForm.spec && libraryCustomParts().some((x) => x.id === partForm.spec!.id)}
        usedInDesign={!!partForm.spec && d.design.parts.some((p) => p.type === partForm.spec!.id)}
        onSave={saveOwnPart}
        onDelete={deleteOwnPart}
        onClose={() => {
          setPartForm((f) => ({ ...f, open: false }));
          const back = partFormOpener.current;
          partFormOpener.current = null;
          if (back?.isConnected) back.focus();
        }}
      />
    </div>
    </WarningsHiddenContext.Provider>
    </CustomPartsContext.Provider>
  );
}
