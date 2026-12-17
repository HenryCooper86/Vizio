// The bench in 3D (R165), lazy-loaded by the 3D tab's Bench choice: the
// design's parts on a desk, lit and moved by the console, and a printable case
// for one of its boards. three.js loads with this chunk; manifold-3d's wasm
// only when a case is first made. Its parts work as the Picture view's do
// (R215): screens show what the code puts there and buttons, knobs and the
// joystick answer the pointer and the keys, through the same hands
// (src/picture/useHands.ts). The root carries the state for tests:
// `data-bench` (ready, no-webgl), `data-lit` (what is lit), `data-screens`
// (what each screen shows), `data-pressed` (what is pressed) and `data-case`
// (off, making, ready, failed).

import wasmUrl from "manifold-3d/manifold.wasm?url";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Design } from "../design/types";
import { exportFilename } from "./files";
import { BENCH } from "../i18n/bench";
import type { Lang } from "../i18n/lang";
import { BODIES, bodyOf } from "../parts/bodies";
import { PCB_ART } from "../parts/shapeData/pcbArt";
import { getPart } from "../parts/catalog";
import type { SimVisual } from "../sim/types";
import { webglAvailable } from "../sim3d/stage";
import { downloadBlob } from "../ui/ExportMenu";
import { glowColor } from "../ui/glow";
import { paletteFor } from "../ui/palette";
import { useTheme } from "../ui/ThemeProvider";
import { BenchStage, type BenchColors, type BenchPlace, type BenchViewName } from "./benchStage";
import { loadPlaces, savePlaces } from "./places";
import type { ShapeLook } from "./shapeMesh";
import type { BenchItem } from "./layout";
import { caseSolids, loadManifold, type CaseSolids } from "./caseMesh";
import { DEFAULT_CASE, WIRE_ROOM_MAX, PRINT, planCase, type CaseOptions } from "./enclosure";
import { benchLayout, enclosable, ledCount } from "./layout";
import { litNow } from "./lit";
import { wireFlow } from "../checks/flow";
import { PICTURE } from "../i18n/picture";
import { jumperColor } from "../picture/nets";
import { liveWires } from "../sim/liveWires";
import { cableShape } from "../ui/CableView";
import { useStoredFlag } from "../ui/useStoredFlag";
import { benchWires, plateLabels, wireLook, type WireLook } from "./wires";
import { binaryStl } from "./stl";
import { benchControls, controlStates, pressedNow, screensNow } from "./hands";
import type { PartControl } from "../picture/controls";
import { useHands, type HandPart, type Run } from "../picture/useHands";

type Props = {
  design: Design;
  /** The console's visuals (the boards' pins among them); null while it isn't running. */
  visuals: ReadonlyMap<string, SimVisual> | null;
  /** The 3D tab is showing: draw. */
  active: boolean;
  lang: Lang;
  /** The console's hands (R215): whether it runs, and its scene knobs and reset; absent without a board, when the controls only move on screen. */
  run?: Run;
};

const token = (el: Element, name: string, fallback: string) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;
const mm = (n: number) => (Math.round(n * 10) / 10).toString();
/** Whether any of a part's drawn sizes is an estimate (or it has no shape: a stand-in). */
const estimatedShape = (i: BenchItem) => !i.shape || i.shape.size.estimate === true || i.shape.features.some((f) => f.estimate === true);

/** Whether the maker asks for less motion: then the wires' patterns stand still (R194). */
const motionQuery = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null);
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => motionQuery()?.matches ?? false);
  useEffect(() => {
    const q = motionQuery();
    if (!q?.addEventListener) return;
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

export default function BenchView({ design, visuals, active, lang, run }: Props) {
  const m = BENCH[lang];
  const { theme } = useTheme();
  const root = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const stage = useRef<BenchStage | null>(null);
  const [webgl] = useState(webglAvailable);
  const [stageReady, setStageReady] = useState(false);
  const items = useMemo(() => benchLayout(design), [design]);
  const lit = useMemo(() => litNow(items, visuals), [items, visuals]);
  // The jumper wires (R194): where each runs, and what each carries while the console runs.
  const wires = useMemo(() => benchWires(design, items), [design, items]);
  const [showWires, setShowWires] = useStoredFlag("bench-wires", true);
  const reduced = useReducedMotion();
  // The hands on the parts (R215): the Picture view's, given points already in each part's own frame.
  const handParts = useMemo(() => ({ parts: items.map((i): HandPart => ({ id: i.part.id, type: i.part.type, shape: i.shape, turn: 0 })) }), [items]);
  const { hands, onControl } = useHands(design.id, handParts, lang, visuals ?? undefined, run);
  const states = useMemo(() => controlStates(items, visuals, hands.held), [items, visuals, hands.held]);
  const screens = useMemo(() => screensNow(items, visuals), [items, visuals]);
  const [over, setOver] = useState<{ part: string; control: PartControl } | null>(null);
  const overTitle = useMemo(() => {
    const p = over && handParts.parts.find((x) => x.id === over.part);
    const t = PICTURE[lang];
    return p && over ? t.then(hands.title(p, over.control), t.keys) : undefined;
  }, [over, handParts, hands, lang]);
  const looks = useMemo(() => {
    const out = new Map<string, WireLook>();
    if (!visuals) return out;
    const flows = wireFlow(design);
    for (const [id, live] of liveWires(design, visuals)) {
      const look = wireLook(live, live.flow ?? flows.get(id), reduced);
      if (look.pattern !== "none") out.set(id, look);
    }
    return out;
  }, [design, visuals, reduced]);

  // The case: which board, the options, and the solids made from them.
  const boards = useMemo(() => enclosable(design), [design]);
  const [chosen, setChosen] = useState<string | null>(null);
  const boardPart = boards.find((b) => b.id === chosen) ?? boards[0] ?? null;
  const body = boardPart ? bodyOf(boardPart.type) : null;
  const leds = ledCount(design);
  const [options, setOptions] = useState<CaseOptions>(DEFAULT_CASE);
  const [useLeds, setUseLeds] = useState(true);
  const [showCase, setShowCase] = useState(false);
  const [lift, setLift] = useState(true);
  const plan = useMemo(() => (body ? planCase(body, { ...options, ledHoles: useLeds ? leds : 0 }) : null), [body, options, useLeds, leds]);
  const [solids, setSolids] = useState<{ plan: typeof plan; solids: CaseSolids } | null>(null);
  const [caseState, setCaseState] = useState<"off" | "making" | "ready" | "failed">("off");
  const [attempt, setAttempt] = useState(0);
  const [wanted, setWanted] = useState(false);
  const current = solids && solids.plan === plan ? solids.solids : null;
  const ids = { board: useId(), room: useId() };

  // The stage: made once, freed on unmount.
  useEffect(() => {
    if (!webgl || !holder.current) return;
    let s: BenchStage;
    try {
      s = new BenchStage(holder.current);
    } catch {
      return;
    }
    stage.current = s;
    setStageReady(true);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => s.resize()) : null;
    ro?.observe(holder.current);
    return () => {
      ro?.disconnect();
      s.dispose();
      stage.current = null;
      setStageReady(false);
    };
  }, [webgl]);

  useEffect(() => {
    const el = root.current;
    if (!el || !stage.current) return;
    const colors: BenchColors = {
      background: token(el, "--panel-2", "#f4f6f8"),
      desk: token(el, "--panel", "#ffffff"),
      grid: token(el, "--line", "#d3d9de"),
      ink: token(el, "--text", "#1b2430"),
    };
    stage.current.setColors(colors);
  }, [theme, stageReady]);

  // The parts: rebuilt when the design changes while the tab shows (a drag in the diagram changes it
  // every frame), and when it shows again; the view is fitted the first time only.
  const fitted = useRef(false);
  // Bumped by each build: the case and the live state are put back on the new parts.
  const [built, setBuilt] = useState(0);
  // The look and the view (R169), and the part picked by a click.
  const [look, setLook] = useState<ShapeLook>("real");
  const [view, setView] = useState<BenchViewName>("3d");
  const [picked, setPicked] = useState<string | null>(null);
  // Where the maker put the parts by hand (R173), kept per design on this device.
  const partIds = useMemo(() => design.parts.map((p) => p.id), [design.parts]);
  const [places, setPlaces] = useState<Map<string, BenchPlace>>(() => loadPlaces(design.id, partIds));
  const placesFor = useRef(design.id);
  if (placesFor.current !== design.id) {
    // Another design: its own arrangement.
    placesFor.current = design.id;
    setPlaces(loadPlaces(design.id, partIds));
  }
  const placesRef = useRef(places);
  placesRef.current = places;
  /** Bumped to build the parts again from the places (Tidy up, another design). */
  const [arranged, setArranged] = useState(0);
  const tidy = () => {
    setPlaces(new Map());
    savePlaces(design.id, new Map());
    setArranged((n) => n + 1);
  };
  useEffect(() => setArranged((n) => n + 1), [design.id]);
  useEffect(() => {
    const s = stage.current;
    if (!s || !active) return;
    const palette = paletteFor(theme);
    s.setLook(look);
    s.setPlaces(placesRef.current);
    s.build(items, (item) => ({ color: glowColor(item.part.type, palette), label: item.part.name, pads: plateLabels(design, item, lang) }), PICTURE[lang].list);
    // Coloured as the Picture view colours them: power, ground, a jumper colour per signal net; a cable as its socket.
    const colors = new Map<string, string>();
    for (const w of wires) {
      const cable = w.net ? null : design.cables.find((c) => c.id === w.id);
      colors.set(w.id, w.net ? jumperColor(w.net, palette) : (cable && cableShape(design, cable, lang, palette)?.color) || palette.wire.ground.color);
    }
    s.setWires(wires, colors);
    setBuilt((n) => n + 1);
    if (!fitted.current) {
      s.resetView();
      fitted.current = true;
    }
  }, [items, wires, theme, stageReady, active, look, arranged, lang]);

  // The stage hands every press, drag and wheel turn on a control to the hands, the latest of them.
  const onControlNow = useRef(onControl);
  onControlNow.current = onControl;
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    s.onControl = (e) => onControlNow.current(e);
    s.onHover = setOver;
    return () => {
      s.onControl = null;
      s.onHover = null;
    };
  }, [stageReady]);

  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    s.onSelect = setPicked;
    s.onPlace = (id, at) => {
      // A move by hand: kept, without building the parts again (the stage already shows it).
      const next = new Map(placesRef.current);
      if (at.x === 0 && at.y === 0 && at.turn === 0) next.delete(id);
      else next.set(id, at);
      placesRef.current = next;
      setPlaces(next);
      savePlaces(design.id, next);
    };
    return () => {
      s.onSelect = null;
      s.onPlace = null;
    };
  }, [stageReady, design.id]);

  // Keys on the picked part's control (R215), as the Picture view's: Space or Enter holds it down while held, Page Up and Page Down turn it.
  const keyHeld = useRef<{ part: string; control: PartControl; key: string } | null>(null);
  const letGo = useCallback(() => {
    const k = keyHeld.current;
    keyHeld.current = null;
    if (k) onControlNow.current({ part: k.part, control: k.control.id, kind: k.control.kind, phase: "up", moved: false, key: true });
  }, []);
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && letGo();
    // The key is let go wherever focus went meanwhile (a Tab, a click elsewhere), as the diagram's are.
    const keyUp = (e: globalThis.KeyboardEvent) => keyHeld.current?.key === e.key && letGo();
    window.addEventListener("blur", letGo);
    window.addEventListener("keyup", keyUp);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("blur", letGo);
      window.removeEventListener("keyup", keyUp);
      document.removeEventListener("visibilitychange", hidden);
      letGo();
    };
  }, [letGo]);
  const controlKey = (e: KeyboardEvent<HTMLDivElement>, up: boolean): boolean => {
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    const press = e.key === " " || e.key === "Enter";
    if (up) {
      if (!press || !keyHeld.current) return false;
      letGo();
      return true;
    }
    const item = picked ? items.find((i) => i.part.id === picked) : null;
    const c = item ? benchControls(item)[0] : undefined;
    if (!item || !c) return false;
    const base = { part: item.part.id, control: c.id, kind: c.kind };
    if (press) {
      if (!e.repeat && !keyHeld.current) {
        keyHeld.current = { part: item.part.id, control: c, key: e.key };
        onControl({ ...base, phase: "down", x: 0, y: 0, key: true });
      }
      return true;
    }
    if (e.key === "PageUp" || e.key === "PageDown") {
      onControl({ ...base, phase: "turn", steps: e.key === "PageUp" ? 1 : -1, key: true });
      return true;
    }
    return false;
  };
  const onKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    if (controlKey(e, true)) e.preventDefault();
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const s = stage.current;
    if (!s) return;
    if (controlKey(e, false)) {
      e.preventDefault();
      return;
    }
    const step = Math.PI / 18;
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (arrow && e.shiftKey && s.picked) s.nudge(arrow[0] * 5, arrow[1] * 5);
    else if (arrow) s.orbit(-arrow[0] * step, -arrow[1] * step);
    else if (e.key === "+" || e.key === "=") s.zoom(0.8);
    else if (e.key === "-" || e.key === "_") s.zoom(1.25);
    else if ((e.key === "r" || e.key === "R") && s.picked) s.turn();
    else if ((e.key === "f" || e.key === "F") && s.picked) s.focus(s.picked);
    else if (e.key === "Escape" && s.picked) s.select(null);
    else return;
    e.preventDefault();
  };

  useEffect(() => {
    if (fitted.current) stage.current?.setView(view);
  }, [view, stageReady]);

  useEffect(() => {
    stage.current?.update(visuals);
  }, [visuals, built, current]);

  useEffect(() => {
    stage.current?.setHands(states);
  }, [states, built]);

  useEffect(() => {
    stage.current?.setReducedMotion(reduced);
  }, [reduced, stageReady]);

  useEffect(() => {
    stage.current?.setWireLooks(looks);
  }, [looks, built]);

  useEffect(() => {
    stage.current?.setWiresShown(showWires);
  }, [showWires, built]);

  useEffect(() => {
    stage.current?.setRunning(active);
  }, [active, stageReady]);

  // Make the solids when the case is shown or a file is asked for.
  useEffect(() => {
    if (!plan || !(showCase || wanted)) return;
    if (current) {
      setCaseState("ready");
      return;
    }
    let gone = false;
    setCaseState("making");
    loadManifold(wasmUrl)
      .then((wasm) => {
        if (gone) return;
        setSolids({ plan, solids: caseSolids(wasm, plan) });
        setCaseState("ready");
      })
      .catch(() => !gone && setCaseState("failed"));
    return () => {
      gone = true;
    };
  }, [plan, showCase, wanted, current, attempt]);

  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    if (showCase && current && plan && boardPart) s.setCase(current.display, { partId: boardPart.id, board: plan.board, floor: PRINT.floor }, lift);
    else s.setCase(null, null, false);
    s.update(visuals);
    // `lift` alone moves the lid (below), without rebuilding the case.
  }, [showCase, current, plan, boardPart, built]);

  useEffect(() => {
    stage.current?.setLift(lift);
  }, [lift]);

  // A file asked for before the solids were made is saved once they are.
  const pending = useRef<"base" | "lid" | "pipes" | null>(null);
  const write = (which: "base" | "lid" | "pipes", made: CaseSolids) => {
    const mesh = made.print[which];
    if (mesh && boardPart) downloadBlob(new Blob([binaryStl(mesh, `Vizio case ${which}`)], { type: "model/stl" }), exportFilename(design.name, boardPart.type, which));
  };
  const save = (which: "base" | "lid" | "pipes") => {
    if (current) return write(which, current);
    pending.current = which;
    setWanted(true);
  };
  useEffect(() => {
    if (current && pending.current) {
      write(pending.current, current);
      pending.current = null;
    }
  });

  const pickedItem = items.find((i) => i.part.id === picked) ?? null;
  // The makers whose board artwork is on the desk, once each.
  const artWorks = [...new Set(items.map((i) => i.part.type))].flatMap((t) => (PCB_ART[t] ? [PCB_ART[t]] : []));

  const set = <K extends keyof CaseOptions>(k: K, v: CaseOptions[K]) => setOptions((o) => ({ ...o, [k]: v }));
  const labelOf = (kind: "led" | "button" | "hole", id: string) =>
    kind === "led" ? body?.leds.find((l) => l.id === id)?.label ?? id : kind === "button" ? body?.buttons.find((b) => b.id === id)?.label ?? id : `${id.replace(",", ", ")} mm`;

  return (
    <div className="bench" ref={root} role="region" aria-label={m.region} data-bench={webgl ? "ready" : "no-webgl"} data-lit={lit.join(" ")} data-wires={showWires ? wires.length : 0} data-wires-live={[...looks].map(([id, l]) => `${id}:${l.pattern}`).sort().join(" ")} data-case={caseState} data-look={look} data-view={view} data-moved={places.size} data-screens={screens} data-pressed={pressedNow(states)}>
      <div className="sim3d-stage bench-stage">
        {webgl ? <div className="sim3d-canvas" ref={holder} role="application" aria-label={m.canvas} tabIndex={0} onKeyDown={onKey} onKeyUp={onKeyUp} title={overTitle} data-bench-over={over ? `${over.part}:${over.control.id}` : undefined} /> : <p className="sim3d-message">{m.noWebgl}</p>}
        {webgl && (
          <div className="sim3d-tools">
            <button type="button" className="icon-btn" onClick={() => stage.current?.resetView()}>
              {m.resetView}
            </button>
            <button type="button" className="icon-btn" aria-label={m.zoomOut} title={m.zoomOut} data-bench-zoom="out" onClick={() => stage.current?.zoom(1.25)}>
              −
            </button>
            <button type="button" className="icon-btn" aria-label={m.zoomIn} title={m.zoomIn} data-bench-zoom="in" onClick={() => stage.current?.zoom(0.8)}>
              +
            </button>
            {picked && (
              <>
                <button type="button" className="icon-btn" data-bench-focus="" onClick={() => stage.current?.focus(picked)}>
                  {m.focus}
                </button>
                <button type="button" className="icon-btn" data-bench-turn="" onClick={() => stage.current?.turn()}>
                  {m.turn}
                </button>
              </>
            )}
            {places.size > 0 && (
              <button type="button" className="icon-btn" data-bench-tidy="" onClick={tidy}>
                {m.tidy}
              </button>
            )}
            {wires.length > 0 && (
              <span className="bench-switch">
                <button type="button" aria-pressed={showWires} data-bench-wires-toggle="" onClick={() => setShowWires(!showWires)}>
                  {m.wires}
                </button>
              </span>
            )}
            <span className="bench-switch" role="group" aria-label={m.look}>
              {(["real", "cad"] as const).map((l) => (
                <button key={l} type="button" aria-pressed={look === l} data-bench-look={l} onClick={() => setLook(l)}>
                  {m.looks[l]}
                </button>
              ))}
            </span>
            <span className="bench-switch" role="group" aria-label={m.view}>
              {(["3d", "front", "top", "side"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} data-bench-view={v} onClick={() => setView(v)}>
                  {m.views[v]}
                </button>
              ))}
            </span>
          </div>
        )}
        {webgl && <p className="sim3d-hint">{m.hint}</p>}
      </div>
      <div className="sim3d-side bench-side">
        <p className="sim3d-note">{visuals ? m.live : m.idle}</p>
        <p className="sim3d-fine">{m.standIns}</p>
        {wires.length > 0 && showWires && (
          <p className="sim3d-fine" data-bench-wire-note="">
            {m.wiresNote(items.some((i) => i.plate))}
          </p>
        )}
        {artWorks.length > 0 && (
          <p className="sim3d-fine" data-bench-art-credit="">
            {m.artCredit(artWorks)}
          </p>
        )}
        {places.size > 0 && <p className="sim3d-fine">{m.moved(places.size)}</p>}
        <p className="sim3d-note" data-bench-picked={pickedItem?.part.id ?? ""}>
          {pickedItem ? m.picked(pickedItem.part.name, mm(pickedItem.size[0]), mm(pickedItem.size[1]), mm(pickedItem.size[2]), estimatedShape(pickedItem)) : m.pickHint}
        </p>
        {look === "cad" && (
          <table className="bench-dims" data-bench-dims="">
            <caption>{m.dimsTitle}</caption>
            <thead>
              <tr>
                <th scope="col">{m.dimsHead.part}</th>
                <th scope="col">{m.dimsHead.size}</th>
                <th scope="col">{m.dimsHead.from}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.part.id} className={i.part.id === picked ? "is-picked" : undefined}>
                  <th scope="row">
                    <button type="button" className="bench-dims-pick" onClick={() => stage.current?.select(i.part.id)}>
                      {i.part.name}
                    </button>
                  </th>
                  <td>{`${mm(i.size[0])} × ${mm(i.size[1])} × ${mm(i.size[2])}`}</td>
                  <td>{!i.shape ? m.from.standIn : estimatedShape(i) ? m.from.someEstimated : m.from.documents}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <section className="bench-case" aria-labelledby={`${ids.board}-title`}>
          <h3 id={`${ids.board}-title`}>{m.caseTitle}</h3>
          {!boardPart || !plan ? (
            <p className="sim3d-note">{m.noBody(Object.keys(BODIES).map((id) => getPart(id)?.name ?? id).join(", "))}</p>
          ) : (
            <>
              {boards.length > 1 && (
                <p className="bench-row">
                  <label htmlFor={ids.board}>{m.board}</label>
                  <select id={ids.board} value={boardPart.id} onChange={(e) => setChosen(e.target.value)}>
                    {boards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </p>
              )}
              <label className="bench-check">
                <input type="checkbox" checked={showCase} onChange={(e) => setShowCase(e.target.checked)} data-bench-show-case="" /> {m.showCase}
              </label>
              {showCase && (
                <label className="bench-check">
                  <input type="checkbox" checked={lift} onChange={(e) => setLift(e.target.checked)} /> {m.liftLid}
                </label>
              )}
              <p className="bench-row">
                <label htmlFor={ids.room}>{m.wireRoom}</label>
                <input id={ids.room} type="range" min={0} max={WIRE_ROOM_MAX} step={1} value={options.wireRoom} onChange={(e) => set("wireRoom", Number(e.target.value))} />
                <span className="bench-value">{options.wireRoom} mm</span>
              </p>
              {body!.leds.length > 0 && (
                <label className="bench-check">
                  <input type="checkbox" checked={options.lightPipes} onChange={(e) => set("lightPipes", e.target.checked)} /> {m.lightPipes}
                </label>
              )}
              {body!.buttons.length > 0 && (
                <label className="bench-check">
                  <input type="checkbox" checked={options.buttonHoles} onChange={(e) => set("buttonHoles", e.target.checked)} /> {m.buttonHoles}
                </label>
              )}
              <label className="bench-check">
                <input type="checkbox" checked={options.cableSlot} onChange={(e) => set("cableSlot", e.target.checked)} /> {m.cableSlot}
              </label>
              {leds > 0 && (
                <label className="bench-check">
                  <input type="checkbox" checked={useLeds} onChange={(e) => setUseLeds(e.target.checked)} /> {m.ledHoles(leds)}
                </label>
              )}
              <p className="sim3d-note" data-bench-size="">
                {m.outside(mm(plan.outer.length), mm(plan.outer.width), mm(plan.outer.height + PRINT.lid))}
              </p>
              <p className="bench-downloads">
                <button type="button" className="icon-btn" onClick={() => save("base")} data-bench-download="base">
                  {m.download.base}
                </button>
                <button type="button" className="icon-btn" onClick={() => save("lid")} data-bench-download="lid">
                  {m.download.lid}
                </button>
                {plan.pipes.length > 0 && (
                  <button type="button" className="icon-btn" onClick={() => save("pipes")} data-bench-download="pipes">
                    {m.download.pipes}
                  </button>
                )}
              </p>
              {caseState === "making" && (
                <p className="sim3d-status" role="status">
                  {m.making}
                </p>
              )}
              {caseState === "failed" && (
                <p className="sim3d-status" role="alert">
                  {m.failed}{" "}
                  <button type="button" className="icon-btn" onClick={() => setAttempt((n) => n + 1)}>
                    {m.retry}
                  </button>
                </p>
              )}
              {plan.leftOut.length > 0 && (
                <ul className="bench-left-out">
                  {plan.leftOut.map((l) => (
                    <li key={`${l.kind}-${l.id}`}>{m.leftOut({ kind: l.kind, label: labelOf(l.kind, l.id), why: l.why })}</li>
                  ))}
                </ul>
              )}
              {plan.ledsLeftOut > 0 && <p className="sim3d-note">{m.ledsLeftOut(plan.ledsLeftOut)}</p>}
              <p className="sim3d-fine">{m.estimates}</p>
              <p className="sim3d-fine">{m.printNote}</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
