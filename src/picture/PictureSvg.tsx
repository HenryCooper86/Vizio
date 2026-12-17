// The Picture view's drawing (R182, R186): the parts from above at one scale,
// lit from the top left, the jumper wires round them, the cables, and each
// part's pin list. Pure, like the diagram's PartBox: the editor draws it in the
// theme's palette with `screen` set, which marks everything a maker can press
// with the canvas's data attributes (src/ui/surface.ts) and draws what is
// selected, pointed at or wrong; the exports render it with
// renderToStaticMarkup in LIGHT on white, without any of that. The parts' own
// colours never change (finishes.ts).

import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PICTURE, type PictureMessages } from "../i18n/picture";
import { UI } from "../i18n/ui";
import { cableShape } from "../ui/CableView";
import { textWidth } from "../ui/layout";
import type { Palette } from "../ui/palette";
import { FONT } from "../ui/PartBox";
import { portColor } from "../ui/partLook";
import { pathOf } from "../ui/routing";
import type { Drawing } from "../ui/surface";
import type { End } from "../ui/touchTargets";
import { LiveMarks, midpoint } from "../ui/WireView";
import { INK, mix } from "./finishes";
import { jumperColor } from "./nets";
import { BreadboardBase, BreadboardMarks } from "./BreadboardBase";
import { controlsOf, controlState, movingOf, type Held, type PartControl } from "./controls";
import { liveKey } from "./liveLook";
import { LiveDefs, PartLive } from "./PartLive";
import { PartPicture } from "./PartPicture";
import type { Hands } from "./useHands";
import { PX_PER_MM, SIZES, type PicPad, type PicPart, type PicPin, type Picture, type PicWire, type Point, type Rect } from "./model";

const r2 = (v: number) => Math.round(v * 100) / 100;
const K = PX_PER_MM;

/** What the editor adds to the drawing. `active`: the parts whose every pin is named. */
export type ScreenState = Drawing & {
  active: ReadonlySet<string>;
  hover: { part: string; pin: string } | null;
  onMore(part: string): void;
  /** The live picture's hands (R214): the parts' controls, and the console's visuals drawn on the parts. */
  hands?: Hands | null;
};

type Props = {
  picture: Picture;
  design: Design;
  lang: Lang;
  palette: Palette;
  /** What shows through holes and behind everything. */
  paper: string;
  screen?: ScreenState;
};

const box = (r: Rect) => ({ x: r2(r.x), y: r2(r.y), width: r2(r.w), height: r2(r.h) });
const grown = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });

/** The colour a wire is drawn in: power's and ground's own, and a jumper colour for each signal net. */
export function wireColor(w: PicWire, palette: Palette): string {
  return jumperColor(w, palette);
}

const NO_CONTROLS: readonly PartControl[] = [];
const NOTHING_HELD: ReadonlyMap<string, Held> = new Map();

/** A part under the wires: its shadow, itself, and its pin list's panel. */
function PartUnder({ p, lang, palette, paper, screen }: { p: PicPart; lang: Lang; palette: Palette; paper: string; screen?: ScreenState }) {
  const t = PICTURE[lang];
  const on = screen?.selection?.kind === "part" && screen.selection.id === p.id;
  const warn = screen?.warnParts.has(p.id), hi = screen?.hiParts.has(p.id);
  const [w, h] = p.size;
  const frame = `translate(${r2(p.centre.x)} ${r2(p.centre.y)})${p.turn ? ` rotate(${p.turn * 90})` : ""} translate(${r2(-w / 2 - p.frame[0])} ${r2(-h / 2 + p.frame[1])}) scale(1 -1)`;
  // The live picture (R214): the console's visual on the part, and its controls; never in an export.
  const hands = screen?.hands;
  const v = hands ? screen.sim?.get(p.id) : undefined;
  const controls = hands && p.shape ? controlsOf(p.type, p.shape) : NO_CONTROLS;
  const held = hands?.held.get(p.id) ?? NOTHING_HELD;
  const live = !!hands && !!p.shape && (v !== undefined || held.size > 0);
  const moving = live ? movingOf(p.type, p.shape) : undefined;
  return (
    <g data-picture-part={p.id} data-part={screen ? p.id : undefined} data-selected={on ? "true" : undefined} data-warning={warn ? "true" : undefined}>
      {(hi || on || warn) && (
        <rect {...box(grown(p.body, 1.6))} rx={2.4} fill="none" stroke={on || hi ? palette.accent : palette.warning} strokeWidth={on ? 0.6 : 1.4} strokeOpacity={on ? 1 : 0.5} />
      )}
      {p.shape ? (
        <>
          <g transform={frame}>
            <PartPicture shape={p.shape} art={p.art} paper={paper} turn={p.turn} skip={moving?.length ? moving : undefined} />
            {live && <PartLive part={p} v={v} vkey={liveKey(v)} hkey={JSON.stringify([...held])} controls={controls} held={held} paper={paper} />}
          </g>
        </>
      ) : (
        <g data-picture-card="">
          <rect {...box(p.body)} rx={2} fill={palette.partFill} stroke={palette.partBorder} strokeWidth={0.4} />
          <text x={r2(p.centre.x)} y={r2(p.centre.y + 0.7)} fontSize={2} textAnchor="middle" fill={palette.sub}>
            {t.noDrawing}
          </text>
        </g>
      )}
      {screen && <rect {...box(p.body)} fill="transparent" />}
      {hands && controls.length > 0 && (
        <g transform={frame} data-picture-controls="">
          {controls.map((c) => (
            <ControlHit key={c.id} c={c} title={hands.title(p, c)} tip={t.then(hands.title(p, c), t.keys)} state={controlState(c.kind, v, held.get(c.id))} t={t} palette={palette} />
          ))}
        </g>
      )}
      {p.list && (
        <g data-picture-list="">
          <rect {...box(p.list.rect)} rx={1.4} fill={palette.labelPill} stroke={palette.sub} strokeWidth={0.25} strokeDasharray="1.3 0.8" />
          <text x={r2(p.list.headAt.x)} y={r2(p.list.headAt.y)} fontSize={SIZES.listHead} fontWeight={600} fill={palette.sub}>
            {t.list}
          </text>
        </g>
      )}
    </g>
  );
}

/** A control on a part (R214): what the canvas hands a press, a drag, the wheel or a key on to. */
function ControlHit({ c, title, tip, state, t, palette }: { c: PartControl; title: string; tip: string; state: Required<Held>; t: PictureMessages; palette: Palette }) {
  const shape = (props: { fill: string; stroke?: string; strokeWidth?: number; className?: string }) =>
    c.hit.kind === "circle" ? <circle cx={r2(c.hit.x)} cy={r2(c.hit.y)} r={r2(c.hit.r)} {...props} /> : <rect x={r2(c.hit.x)} y={r2(c.hit.y)} width={r2(c.hit.w)} height={r2(c.hit.d)} rx={0.4} {...props} />;
  // What turns is a slider to a screen reader, with its value; what presses is a button, pressed or not.
  const aria =
    c.kind === "knob"
      ? { role: "slider", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": state.turn, "aria-valuetext": t.control.turnText(state.turn) }
      : c.kind === "encoder"
        ? { role: "slider", "aria-valuenow": state.position, "aria-valuetext": t.control.detentText(state.position) }
        : { role: "button", "aria-pressed": state.pressed };
  return (
    <g data-control={c.kind} data-control-id={c.id} className={`pic-control pic-control-${c.kind}`} tabIndex={0} aria-label={title} {...aria}>
      <title>{tip}</title>
      {shape({ fill: "transparent" })}
      {shape({ fill: "none", stroke: palette.accent, strokeWidth: 0.4, className: "pic-control-ring" })}
    </g>
  );
}

const refOf = (e: End) => `${e.kind}:${e.ref.part}:${e.kind === "pin" ? e.ref.pin : e.ref.port}`;

/** The screen's marks on a pin or a pad, and what makes it one to press. */
function endMarks(p: PicPart, kind: "pin" | "port", id: string, text: string, at: Point, first: boolean, palette: Palette, s: ScreenState) {
  const me = `${kind}:${p.id}:${id}`;
  const pending = !!s.pending && refOf(s.pending) === me;
  const target = !!s.dropTarget && refOf(s.dropTarget) === me;
  const ui = UI[s.lang];
  return {
    props: {
      [kind === "pin" ? "data-pin" : "data-port"]: `${p.id}:${id}`,
      "data-pending": pending ? "true" : undefined,
      "data-target": target ? "true" : undefined,
      role: "button",
      tabIndex: kind === "port" ? 0 : s.tabStops[p.id] ? (s.tabStops[p.id] === id ? 0 : -1) : first ? 0 : -1,
      "aria-label": kind === "port" ? ui.diagram.port(text) : ui.pin.name(p.name, text),
      "aria-pressed": pending ? true : undefined,
    },
    // Touch finds a pin by its first circle, a port by its pill (touchTargets.ts).
    marks: (
      <>
        <circle className="pin-ring" cx={r2(at.x)} cy={r2(at.y)} r={1.7} strokeWidth={0.5}
          fill={target ? palette.accent : "none"} fillOpacity={target ? 0.3 : undefined}
          stroke={pending || target ? palette.accent : "none"} strokeDasharray={pending ? "0.6 0.5" : undefined} />
        <circle cx={r2(at.x)} cy={r2(at.y)} r={1.27} fill="transparent" />
      </>
    ),
  };
}

function PinMark({ p, pin, first, palette, screen }: { p: PicPart; pin: PicPin; first: boolean; palette: Palette; screen?: ScreenState }) {
  const named = pin.wired || !!screen?.active.has(p.id);
  if (!screen && !named) return null;
  const end = screen && endMarks(p, "pin", pin.pin, pin.text, pin.at, first, palette, screen);
  const { label, labelDir } = pin;
  return (
    <g data-reserved={pin.reserved ? "true" : undefined} {...end?.props}>
      {end?.marks}
      {named && !pin.wired && <circle cx={r2(pin.at.x)} cy={r2(pin.at.y)} r={0.62} fill="none" stroke={pin.reserved ? palette.muted : "#ffffff"} strokeWidth={0.28} />}
      {named && (
        <g opacity={pin.wired ? undefined : pin.reserved ? 0.55 : 0.88}>
          <rect {...box(label)} rx={0.5} fill={palette.labelPill} stroke={palette.partBorder} strokeWidth={0.12} />
          <text
            transform={`translate(${r2(label.x + label.w / 2)} ${r2(label.y + label.h / 2)})${labelDir[0] === 0 ? " rotate(-90)" : ""}`}
            y={r2(SIZES.label * 0.35)}
            fontSize={SIZES.label}
            fontWeight={pin.wired ? 600 : undefined}
            textAnchor="middle"
            fill={pin.wired ? palette.labelText : palette.sub}
          >
            {pin.text}
          </text>
        </g>
      )}
    </g>
  );
}

function PadMark({ p, pad, first, palette, screen }: { p: PicPart; pad: PicPad; first: boolean; palette: Palette; screen?: ScreenState }) {
  const end = screen && endMarks(p, pad.kind, pad.pin, pad.text, pad.at, first, palette, screen);
  const s = SIZES.pad;
  const color = pad.portType ? portColor(pad.portType, palette) : pad.reserved ? palette.muted : palette.pin;
  return (
    <g data-reserved={pad.reserved ? "true" : undefined} {...end?.props}>
      {screen && <rect {...box(pad.row)} fill="transparent" />}
      {pad.kind === "port" ? (
        <rect className="port-pill" x={r2(pad.at.x - s / 2)} y={r2(pad.at.y - s * 0.4)} width={s} height={r2(s * 0.8)} rx={r2(s * 0.4)} fill={palette.partFill} stroke={color} strokeWidth={0.35} />
      ) : (
        !pad.wired && <circle cx={r2(pad.at.x)} cy={r2(pad.at.y)} r={r2(s * 0.36)} fill={palette.partFill} stroke={color} strokeWidth={0.3} />
      )}
      {end?.marks}
      <text
        x={r2(pad.textAt.x)}
        y={r2(pad.textAt.y)}
        fontSize={SIZES.listText}
        fontWeight={pad.wired ? 600 : undefined}
        textAnchor={pad.right ? "end" : "start"}
        fill={pad.reserved ? palette.reservedText : pad.wired ? palette.text : palette.sub}
      >
        {pad.text}
      </text>
    </g>
  );
}

/** A part over the wires: its name plate, and its pins and pads, so a wire never covers what it goes to. */
function PartOver({ p, lang, palette, screen }: { p: PicPart; lang: Lang; palette: Palette; screen?: ScreenState }) {
  const t = PICTURE[lang];
  const on = screen?.selection?.kind === "part" && screen.selection.id === p.id;
  const warn = screen?.warnParts.has(p.id);
  const firstPin = p.pins[0]?.pin ?? p.list?.pads.find((x) => x.kind === "pin")?.pin;
  // A name keeps near one size on screen, so it can be read from far off and is no banner close up; it grows from
  // its foot, and never into its neighbour's.
  const most = Math.max(1, Math.min(2, (Math.max(p.block.w, p.plate.w) + SIZES.gap * 0.8) / p.plate.w));
  const k = screen ? Math.min(most, Math.max(0.5, 0.95 / screen.zoom)) : 1;
  const foot = { x: p.plate.x + p.plate.w / 2, y: p.plate.y + p.plate.h };
  const { plate, list } = p;
  return (
    <g data-part={screen ? p.id : undefined}>
      <g data-picture-name="" transform={k !== 1 ? `translate(${r2(foot.x)} ${r2(foot.y)}) scale(${r2(k)}) translate(${r2(-foot.x)} ${r2(-foot.y)})` : undefined}>
        {p.nameText !== p.name && <title>{p.name}</title>}
        <rect {...box(plate)} rx={r2(plate.h / 2)} fill={on ? palette.accent : palette.partFill} stroke={on ? palette.accent : warn ? palette.warning : palette.partBorder} strokeWidth={warn ? 0.6 : 0.25} />
        <text x={r2(foot.x)} y={r2(plate.y + plate.h / 2 + SIZES.name * 0.35)} fontSize={SIZES.name} fontWeight={600} textAnchor="middle" fill={on ? palette.partFill : palette.text}>
          {p.nameText}
        </text>
        {warn ? (
          <g transform={`translate(${r2(plate.x + plate.w - 1.6)} ${r2(plate.y - 1.6)})`}>
            <path d="M2 0L4 3.6H0Z" fill={palette.warning} stroke={palette.partFill} strokeWidth={0.3} strokeLinejoin="round" />
            <text x={2} y={3.1} fontSize={2.4} fontWeight={700} textAnchor="middle" fill={palette.onWarning}>!</text>
          </g>
        ) : (
          screen?.ready.has(p.id) && <circle data-picture-ready="" cx={r2(plate.x + plate.w - 1)} cy={r2(plate.y + 0.6)} r={1} fill={palette.glow.green} stroke={palette.partFill} strokeWidth={0.35} />
        )}
        {screen && (
          <rect data-part-select="" className="part-select" role="button" tabIndex={0} aria-label={UI[lang].diagram.selectPart(p.name)} {...box(plate)} rx={r2(plate.h / 2)} fill="transparent" stroke="none" />
        )}
      </g>
      {p.pins.map((pin) => (
        <PinMark key={pin.pin} p={p} pin={pin} first={pin.pin === firstPin} palette={palette} screen={screen} />
      ))}
      {list?.pads.map((pad) => (
        <PadMark key={`${pad.kind}:${pad.pin}`} p={p} pad={pad} first={pad.kind === "pin" && pad.pin === firstPin} palette={palette} screen={screen} />
      ))}
      {list?.more && (
        <g
          data-picture-more={p.id}
          {...(screen && {
            role: "button",
            tabIndex: 0,
            "aria-expanded": list.more.open,
            "aria-label": list.more.open ? t.fewerOf(p.name) : t.moreOf(p.name, list.more.count),
            onPointerDown: (e: PointerEvent) => e.stopPropagation(),
            onClick: () => screen.onMore(p.id),
            onKeyDown: (e: KeyboardEvent) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              e.stopPropagation();
              screen.onMore(p.id);
            },
          })}
        >
          <rect {...box({ ...list.more.rect, h: list.more.rect.h - 0.4 })} rx={1.2} fill={palette.partFill} stroke={palette.partBorder} strokeWidth={0.2} />
          <text x={r2(list.more.rect.x + list.more.rect.w / 2)} y={r2(list.more.rect.y + 2.1)} fontSize={SIZES.listHead} textAnchor="middle" fill={screen ? palette.accent : palette.sub}>
            {list.more.open ? t.fewer : t.more(list.more.count)}
          </text>
        </g>
      )}
    </g>
  );
}

/** One line between two ends, drawn in pixels so the diagram's live and flow marks fit it. */
function Line({ points, color, width, wide, screen, id, children }: {
  points: Point[]; color: string; width: number; wide: number; id: string; screen?: ScreenState; children?: ReactNode;
}) {
  const d = pathOf(points.map((p) => ({ x: p.x * K, y: p.y * K })), wide);
  const sel = screen?.selection;
  const on = (sel?.kind === "wire" || sel?.kind === "cable") && sel.id === id;
  const hi = screen?.hiWires.has(id), warn = screen?.warnWires.has(id);
  const live = screen?.live?.get(id), flow = screen?.flows?.get(id);
  const mid = flow ? midpoint(points.map((p) => ({ x: p.x * K, y: p.y * K }))) : null;
  const common = { d, fill: "none", strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <g transform={`scale(${1 / K})`}>
      {warn && <path {...common} stroke={screen!.palette.warning} strokeOpacity={0.55} strokeWidth={width + 6} />}
      {(on || hi) && <path {...common} stroke={screen!.palette.accent} strokeOpacity={0.45} strokeWidth={width + 6} />}
      {live && <LiveMarks d={d} live={live} color={color} palette={screen!.palette} behind />}
      <path {...common} transform="translate(1.4 2)" stroke="#000000" strokeOpacity={0.16} strokeWidth={width + 0.6} />
      <path {...common} stroke={mix(color, "#000000", 0.42)} strokeWidth={width + 1.2} />
      <path {...common} data-line="" stroke={color} strokeWidth={width} />
      <path {...common} transform="translate(-0.4 -0.5)" stroke="#ffffff" strokeOpacity={0.38} strokeWidth={width * 0.26} />
      {live && <LiveMarks d={d} live={live} color={color} palette={screen!.palette} behind={false} />}
      {flow && (
        <path {...common} data-flow={flow} className={`wire-flow wire-flow-${flow}`} stroke="#ffffff" strokeOpacity={0.85} strokeWidth={width * 0.55} pointerEvents="none" />
      )}
      {flow && mid && (
        <path d="M -5 -4.5 L 5 0 L -5 4.5 Z" data-flow-arrow="" className="wire-flow-arrow" fill={color} stroke={screen!.palette.halo} strokeWidth={1} strokeLinejoin="round" pointerEvents="none"
          transform={`translate(${mid.x} ${mid.y}) rotate(${mid.angle + (flow === "backward" ? 180 : 0)})`} />
      )}
      {children}
      {screen && <path d={d} data-hit="" fill="none" stroke="transparent" strokeWidth={11} pointerEvents="stroke" />}
    </g>
  );
}

/** The picture's layers, in the picture's millimetres: wrap them in an <svg> (an export) or a moving <g> (the screen). */
export function PictureLayers({ picture, design, lang, palette, paper, screen }: Props) {
  const sel = screen?.selection;
  // One wire picked: the others step back, so it can be followed from end to end.
  const picked = sel?.kind === "wire" || sel?.kind === "cable" ? sel.id : null;
  const dim = (id: string) => (picked && picked !== id && !screen?.hiWires.has(id) ? 0.3 : undefined);
  const named = screen && namedPin(picture, screen);
  return (
    <g fontFamily={FONT}>
      {screen?.hands && <LiveDefs />}
      {picture.breadboard && <BreadboardBase />}
      <g data-layer="parts">
        {picture.parts.map((p) => (
          <PartUnder key={p.id} p={p} lang={lang} palette={palette} paper={paper} screen={screen} />
        ))}
      </g>
      <g data-layer="cables">
        {picture.cables.map((c) => {
          const shape = cableShape(design, c.cable, lang, palette);
          if (!shape) return null;
          return (
            <g key={c.id} data-picture-cable={c.id} data-cable={screen ? c.id : undefined} opacity={dim(c.id)}
              {...(screen && { role: "button", tabIndex: 0, "aria-label": shape.ariaLabel })}>
              <Line id={c.id} points={c.points} color={shape.color} width={7} wide={16} screen={screen} />
            </g>
          );
        })}
      </g>
      <g data-layer="wires">
        {picture.wires.map((w) => {
          const color = wireColor(w, palette);
          // Two pins in one strip of the breadboard: the strip joins them, so there is no jumper to draw (R187).
          if (w.strip)
            return (
              <g key={w.id} data-picture-wire={w.id} data-wire={screen ? w.id : undefined} data-wire-type={w.type} data-strip="" data-selected={picked === w.id ? "true" : undefined} opacity={dim(w.id)}>
                <line x1={r2(w.a.at.x)} y1={r2(w.a.at.y)} x2={r2(w.b.at.x)} y2={r2(w.b.at.y)} stroke={color} strokeWidth={0.5} strokeDasharray="0.9 0.7" strokeLinecap="round" />
                {screen && <line data-hit="" x1={r2(w.a.at.x)} y1={r2(w.a.at.y)} x2={r2(w.b.at.x)} y2={r2(w.b.at.y)} stroke="transparent" strokeWidth={2.4} />}
              </g>
            );
          return (
            <g key={w.id} data-picture-wire={w.id} data-wire={screen ? w.id : undefined} data-wire-type={w.type} data-selected={picked === w.id ? "true" : undefined} opacity={dim(w.id)}>
              <Line id={w.id} points={w.points} color={color} width={3.2} wide={9} screen={screen}>
                {[w.a, w.b].map((e, i) =>
                  e.onList ? (
                    <circle key={i} cx={r2(e.at.x * K)} cy={r2(e.at.y * K)} r={3} fill={color} stroke={mix(color, "#000000", 0.42)} strokeWidth={0.8} />
                  ) : (
                    // A jumper's black end, seen from above.
                    <g key={i}>
                      <rect x={r2(e.at.x * K - 4)} y={r2(e.at.y * K - 4)} width={8} height={8} rx={1.4} fill={INK.housing} stroke="#ffffff" strokeOpacity={0.3} strokeWidth={0.5} />
                      <circle cx={r2(e.at.x * K)} cy={r2(e.at.y * K)} r={2} fill={color} />
                    </g>
                  ),
                )}
              </Line>
            </g>
          );
        })}
      </g>
      <g data-layer="pins">
        {picture.parts.map((p) => (
          <PartOver key={p.id} p={p} lang={lang} palette={palette} screen={screen} />
        ))}
      </g>
      <g data-layer="cable-labels" pointerEvents="none" aria-hidden={screen ? true : undefined}>
        {picture.cables.map((c) => {
          const shape = cableShape(design, c.cable, lang, palette);
          if (!shape) return null;
          const w = textWidth(shape.name, 2.3) + 3.4;
          return (
            <g key={c.id} opacity={dim(c.id)}>
              <rect x={r2(c.mid.x - w / 2)} y={r2(c.mid.y - 2.1)} width={r2(w)} height={4.2} rx={2.1} fill={palette.labelPill} stroke={shape.color} strokeWidth={0.3} />
              <text x={r2(c.mid.x)} y={r2(c.mid.y + 0.8)} fontSize={2.3} textAnchor="middle" fill={palette.labelText}>
                {shape.name}
              </text>
            </g>
          );
        })}
      </g>
      {picture.breadboard && <BreadboardMarks bread={picture.breadboard} parts={picture.parts} />}
      {named && <NameTag {...named} palette={palette} zoom={screen.zoom} />}
    </g>
  );
}

/** The pin the pointer is on, or a drag would land on: its name, and where it is. */
function namedPin(picture: Picture, s: ScreenState): { text: string; at: Point } | null {
  const drop = s.dropTarget;
  const ref = drop ? { part: drop.ref.part, pin: drop.kind === "pin" ? drop.ref.pin : drop.ref.port } : s.hover;
  const p = ref && picture.parts.find((x) => x.id === ref.part);
  // A list's pads say their names already.
  const pin = p?.pins.find((x) => x.pin === ref!.pin);
  return pin ? { text: pin.text, at: pin.at } : null;
}

/** A pin's name at the size of the app's own text, whatever the zoom. */
function NameTag({ text, at, palette, zoom }: { text: string; at: Point; palette: Palette; zoom: number }) {
  const w = textWidth(text, 13, true) + 16;
  return (
    <g data-picture-tag="" pointerEvents="none" aria-hidden="true" transform={`translate(${r2(at.x)} ${r2(at.y)}) scale(${1 / (K * zoom)})`}>
      <path d="M-5 -15L0 -9L5 -15Z" fill={palette.text} />
      <rect x={-w / 2} y={-38} width={w} height={24} rx={5} fill={palette.text} />
      <text y={-21.5} fontSize={13} fontWeight={600} textAnchor="middle" fill={palette.partFill}>
        {text}
      </text>
    </g>
  );
}

/** The picture as a whole <svg> document, with optional lines of text under it (the exports' note). */
export function PictureSvg(props: Omit<Props, "screen"> & { note?: string[]; label?: string }) {
  const { picture, note = [] } = props;
  const lineH = 3.6;
  const noteH = note.length ? note.length * lineH + 4 : 0;
  const { x, y } = picture.bounds;
  const w = Math.max(picture.bounds.w, 60);
  const h = Math.max(picture.bounds.h, 30) + noteH;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${r2(x)} ${r2(y)} ${r2(w)} ${r2(h)}`}
      width={Math.ceil(w * K)}
      height={Math.ceil(h * K)}
      fontFamily={FONT}
      role={props.label ? "img" : undefined}
      aria-label={props.label}
    >
      <rect x={r2(x)} y={r2(y)} width={r2(w)} height={r2(h)} fill={props.paper} />
      <PictureLayers {...props} />
      {note.map((line, i) => (
        <text key={i} x={r2(x + SIZES.margin)} y={r2(y + h - noteH + (i + 0.8) * lineH)} fontSize={2.5} fill={props.palette.sub}>
          {line}
        </text>
      ))}
    </svg>
  );
}
