// One part drawn from above (R182), from its shape's features in its own frame
// and, for the six boards whose makers publish their layout, that board's
// artwork. Pure: plain SVG elements from data, so the exports can render it
// with renderToStaticMarkup. Colours are the fixed finishes of finishes.ts;
// only `paper` (what shows through a drilled hole) comes from the caller.

import { memo, type ReactElement } from "react";
import type { Feature, PartShape, PcbArt } from "../parts/shapes";
import { FINISH, INK, LED, edgeOf, isLight, mix } from "./finishes";

type Pcb = Extract<Feature, { kind: "pcb" }>;
type Chip = Extract<Feature, { kind: "chip" }>;
type Header = Extract<Feature, { kind: "header" }>;

const r2 = (v: number) => Math.round(v * 100) / 100;

/** How high a feature reaches, so taller things are drawn over lower ones. */
function topOf(f: Feature): number {
  switch (f.kind) {
    case "pcb":
      return f.t;
    case "plate":
    case "box":
    case "fins":
    case "chip":
    case "cylinder":
    case "dome":
      return f.z + (f.kind === "cylinder" && f.axis !== "z" ? f.diameter : f.h);
    case "header":
      return f.z + (f.style === "male-down" ? 0.2 : 8.5);
    case "screen":
      return f.z + 0.01;
    case "led":
      return f.z + 0.5;
    case "text":
      return f.z + 0.02;
  }
}

/** A feature's outline and how tall it stands over what it is on: what its shadow is made from. Null: too flat for one. */
export function standing(f: Feature): { d: string; h: number } | null {
  const rect = (x: number, y: number, w: number, d: number) => `M${r2(x)} ${r2(y)}h${r2(w)}v${r2(d)}h${r2(-w)}Z`;
  switch (f.kind) {
    case "box":
    case "fins":
      return f.h < 0.4 ? null : { d: rect(f.x, f.y, f.w, f.d), h: f.h };
    case "chip":
      return f.rot ? null : { d: rect(f.x, f.y, f.w, f.d), h: f.h };
    case "cylinder": {
      const r = f.diameter / 2;
      if (f.axis === "z") return { d: circle(f.x, f.y, r), h: f.h };
      return { d: f.axis === "x" ? rect(f.x, f.y - r, f.h, f.diameter) : rect(f.x - r, f.y, f.diameter, f.h), h: f.diameter };
    }
    case "dome":
      return { d: circle(f.x, f.y, f.diameter / 2), h: f.h };
    case "header": {
      if (f.style === "male-down") return null;
      const p = f.pitch, len = f.pins * p, across = f.rows * p;
      return { d: f.along === "x" ? rect(f.x - p / 2, f.y - p / 2, len, across) : rect(f.x - p / 2, f.y - p / 2, across, len), h: f.style === "female" ? 8.5 : 2.5 };
    }
    default:
      return null;
  }
}

/** The light's way over the picture, from the top left, in a part's own frame (y up) after its quarter turns. */
export function shadowDir(turn: number): [number, number] {
  return ([[0.6, -0.8], [0.8, 0.6], [-0.6, 0.8], [-0.8, -0.6]] as const)[turn % 4] as [number, number];
}

/** A block's lit and shaded edges, so a flat colour reads as a solid. */
function edges(x: number, y: number, w: number, d: number, [lx, ly]: [number, number], t = 0.28): ReactElement | null {
  if (Math.min(w, d) < 1.2) return null;
  const i = t / 2;
  const [l, r, b, u] = [x + i, x + w - i, y + i, y + d - i].map(r2);
  // The corner the light comes from, and the one opposite it.
  const lit = `M${lx > 0 ? l : r} ${ly > 0 ? u : b}V${ly > 0 ? b : u}H${lx > 0 ? r : l}`;
  const dark = `M${lx > 0 ? r : l} ${ly > 0 ? b : u}V${ly > 0 ? u : b}H${lx > 0 ? l : r}`;
  return (
    <>
      <path d={lit} fill="none" stroke="#ffffff" strokeOpacity={0.3} strokeWidth={t} />
      <path d={dark} fill="none" stroke="#000000" strokeOpacity={0.22} strokeWidth={t} />
    </>
  );
}

/** Text the right way up inside the frame's y-up group. */
function upright(x: number, y: number, deg = 0): string {
  return `translate(${r2(x)} ${r2(y)}) scale(1 -1)${deg ? ` rotate(${-deg})` : ""}`;
}

const circle = (x: number, y: number, r: number) => `M${r2(x - r)} ${r2(y)}a${r2(r)} ${r2(r)} 0 1 0 ${r2(2 * r)} 0a${r2(r)} ${r2(r)} 0 1 0 ${r2(-2 * r)} 0Z`;

function pcbShape(f: Pcb, paper: string): ReactElement {
  const fill = FINISH[f.finish];
  const outline = f.outline
    ? f.outline.map(([x, y], i) => `${i ? "L" : "M"}${r2(f.x + x)} ${r2(f.y + y)}`).join("") + "Z"
    : `M${f.x} ${f.y}h${f.w}v${f.d}h${-f.w}Z`;
  const holes = (f.holes ?? []).map(([x, y, dia]) => circle(f.x + x, f.y + y, dia / 2)).join("");
  const rings = (f.plated ?? []).map(([x, y, , pad]) => circle(f.x + x, f.y + y, pad / 2)).join("");
  const drills = (f.plated ?? []).map(([x, y, drill]) => circle(f.x + x, f.y + y, drill / 2)).join("");
  return (
    <g>
      <path d={outline} fill={fill} stroke={edgeOf(fill)} strokeWidth={0.2} strokeLinejoin="round" />
      {rings && <path d={rings} fill={INK.pin} />}
      {(holes || drills) && <path d={holes + drills} fill={paper} />}
    </g>
  );
}

/** The maker's top-side artwork over its board: copper under the mask, pads, drilled pads, silkscreen. */
function artwork(art: PcbArt, board: Pcb, paper: string): ReactElement {
  const byWidth = new Map<number, string>();
  for (let i = 0; i < art.traces.length; i += 5) {
    const w = r2(Math.max(0.1, art.traces[i + 4]));
    byWidth.set(w, (byWidth.get(w) ?? "") + `M${art.traces[i]} ${art.traces[i + 1]}L${art.traces[i + 2]} ${art.traces[i + 3]}`);
  }
  let pads = "";
  for (let i = 0; i < art.pads.length; i += 5) {
    const [x, y, dx, dy, deg] = art.pads.slice(i, i + 5);
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const pts = [[-dx / 2, -dy / 2], [dx / 2, -dy / 2], [dx / 2, dy / 2], [-dx / 2, dy / 2]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
    pads += pts.map(([px, py], j) => `${j ? "L" : "M"}${r2(px)} ${r2(py)}`).join("") + "Z";
  }
  let rings = "", drills = "";
  for (let i = 0; i < art.rings.length; i += 4) {
    const [x, y, outer, drill] = art.rings.slice(i, i + 4);
    rings += circle(x, y, outer / 2);
    drills += circle(x, y, drill / 2);
  }
  const silkByWidth = new Map<number, string>();
  for (let i = 0; i < art.silk.length; i += 5) {
    const w = r2(Math.max(0.08, art.silk[i + 4]));
    silkByWidth.set(w, (silkByWidth.get(w) ?? "") + `M${art.silk[i]} ${art.silk[i + 1]}L${art.silk[i + 2]} ${art.silk[i + 3]}`);
  }
  // A layout file also holds words beside the board, for the factory: they are not printed on it.
  const printed = art.texts.filter(([x, y]) => x >= board.x && x <= board.x + board.w && y >= board.y && y <= board.y + board.d);
  const copper = mix(FINISH[board.finish], "#ffffff", 0.2);
  return (
    <g data-art={art.work}>
      {[...byWidth].map(([w, d]) => (
        <path key={`t${w}`} d={d} stroke={copper} strokeWidth={w} strokeLinecap="round" fill="none" />
      ))}
      {pads && <path d={pads} fill={INK.tin} />}
      {rings && <path d={rings} fill={INK.tin} />}
      {drills && <path d={drills} fill={paper} />}
      {[...silkByWidth].map(([w, d]) => (
        <path key={`s${w}`} d={d} stroke={INK.silk} strokeWidth={w} strokeLinecap="round" fill="none" />
      ))}
      {printed.map(([x, y, h, deg, text], i) => (
        <text key={`x${i}`} transform={upright(x, y, deg)} fontSize={r2(h * 1.25)} fill={INK.silk}>
          {text}
        </text>
      ))}
    </g>
  );
}

function legs(f: Chip): string {
  const leg = f.package === "dip" ? 1.2 : f.package === "qfn" || f.package === "module" ? 0 : 0.7;
  if (!leg || f.pins < 2) return "";
  const long = f.w >= f.d;
  const sides = f.package === "qfp" ? 4 : 2;
  const per = Math.min(40, Math.max(1, Math.round(f.pins / sides)));
  let d = "";
  const along = (len: number, n: number, i: number) => ((i + 0.5) * len) / n;
  const tw = Math.min(0.5, (Math.max(f.w, f.d) / per) * 0.5);
  const twAcross = Math.min(0.5, (Math.min(f.w, f.d) / per) * 0.5);
  for (let i = 0; i < per; i++) {
    if (sides === 4 || long) {
      const x = f.x + along(f.w, per, i) - (sides === 4 ? twAcross : tw) / 2;
      const t = sides === 4 ? twAcross : tw;
      d += `M${r2(x)} ${r2(f.y - leg)}h${r2(t)}v${leg}h${r2(-t)}Z`;
      d += `M${r2(x)} ${r2(f.y + f.d)}h${r2(t)}v${leg}h${r2(-t)}Z`;
    }
    if (sides === 4 || !long) {
      const y = f.y + along(f.d, per, i) - tw / 2;
      d += `M${r2(f.x - leg)} ${r2(y)}h${leg}v${r2(tw)}h${-leg}Z`;
      d += `M${r2(f.x + f.w)} ${r2(y)}h${leg}v${r2(tw)}h${-leg}Z`;
    }
  }
  return d;
}

function headerShape(f: Header, i: number): ReactElement {
  const p = f.pitch;
  const len = (f.pins - 1) * p, across = (f.rows - 1) * p;
  const [w, d] = f.along === "x" ? [len + p, across + p] : [across + p, len + p];
  const x = f.x - p / 2, y = f.y - p / 2;
  const spots: [number, number][] = [];
  for (let r = 0; r < f.rows; r++)
    for (let c = 0; c < f.pins; c++) spots.push(f.along === "x" ? [f.x + c * p, f.y + r * p] : [f.x + r * p, f.y + c * p]);
  if (f.style === "male-down") {
    // Soldered from below: from above only the solder on its pads shows.
    return <path key={i} d={spots.map(([sx, sy]) => circle(sx, sy, 0.75)).join("")} fill={INK.tin} stroke={mix(INK.tin, "#000000", 0.35)} strokeWidth={0.12} />;
  }
  const housing = f.housing ? FINISH[f.housing] : INK.housing;
  const pin = 0.64;
  let ends = "";
  if (f.style === "male-right") {
    // The pins bend over and run off sideways.
    for (const [sx, sy] of spots)
      ends += f.along === "x" ? `M${r2(sx - pin / 2)} ${r2(sy - 6)}h${pin}v6h${-pin}Z` : `M${r2(sx)} ${r2(sy - pin / 2)}h6v${pin}h-6Z`;
  }
  const tops =
    f.style === "female"
      ? spots.map(([sx, sy]) => `M${r2(sx - 0.45)} ${r2(sy - 0.45)}h0.9v0.9h-0.9Z`).join("")
      : spots.map(([sx, sy]) => `M${r2(sx - pin / 2)} ${r2(sy - pin / 2)}h${pin}v${pin}h${-pin}Z`).join("");
  return (
    <g key={i}>
      {ends && <path d={ends} fill={INK.pin} />}
      <rect x={r2(x)} y={r2(y)} width={r2(w)} height={r2(d)} rx={0.3} fill={housing} stroke={mix(housing, "#ffffff", 0.18)} strokeWidth={0.12} />
      <path d={tops} fill={f.style === "female" ? "#08090b" : INK.pin} />
    </g>
  );
}

function label(text: string, cx: number, cy: number, w: number, d: number, fill: string): ReactElement | null {
  const size = Math.min(2.2, d * 0.42, w / Math.max(1, text.length * 0.62));
  if (size < 0.7) return null;
  return (
    <text transform={upright(cx, cy - size * 0.35)} fontSize={r2(size)} textAnchor="middle" fill={isLight(fill) ? INK.dark : "#eceef2"}>
      {text}
    </text>
  );
}

/** One feature in its part's frame; the live layer (PartLive.tsx) draws a moving one with it too. */
export function feature(f: Feature, i: number, paper: string, light: [number, number]): ReactElement | null {
  switch (f.kind) {
    case "pcb":
      return <g key={i}>{pcbShape(f, paper)}</g>;
    case "plate": {
      const d = f.outline.map(([x, y], j) => `${j ? "L" : "M"}${r2(x)} ${r2(y)}`).join("") + "Z";
      return <path key={i} d={d} fill={FINISH[f.finish]} stroke={edgeOf(FINISH[f.finish])} strokeWidth={0.15} />;
    }
    case "box": {
      const fill = FINISH[f.finish];
      const screws =
        f.terminals && f.terminals > 0
          ? Array.from({ length: f.terminals }, (_, k) => {
              const along = f.w >= f.d;
              const step = (along ? f.w : f.d) / f.terminals!;
              const cx = along ? f.x + step * (k + 0.5) : f.x + f.w / 2;
              const cy = along ? f.y + f.d / 2 : f.y + step * (k + 0.5);
              const r = Math.min(step, along ? f.d : f.w) * 0.3;
              return (
                <g key={k}>
                  <circle cx={r2(cx)} cy={r2(cy)} r={r2(r)} fill={FINISH.metal} stroke={edgeOf(FINISH.metal)} strokeWidth={0.12} />
                  <path d={`M${r2(cx - r * 0.7)} ${r2(cy)}h${r2(r * 1.4)}`} stroke={edgeOf(FINISH.metal)} strokeWidth={0.25} />
                </g>
              );
            })
          : null;
      return (
        <g key={i}>
          <rect x={r2(f.x)} y={r2(f.y)} width={r2(f.w)} height={r2(f.d)} rx={0.25} fill={fill} stroke={edgeOf(fill)} strokeWidth={0.15} />
          {edges(f.x, f.y, f.w, f.d, light)}
          {f.socket && <rect x={r2(f.x + f.w * 0.12)} y={r2(f.y + f.d * 0.12)} width={r2(f.w * 0.76)} height={r2(f.d * 0.76)} fill="none" stroke={edgeOf(fill)} strokeWidth={0.12} />}
          {screws}
          {f.label && !f.terminals && !f.socket ? label(f.label, f.x + f.w / 2, f.y + f.d / 2, f.w, f.d, fill) : null}
        </g>
      );
    }
    case "cylinder": {
      const fill = FINISH[f.finish];
      const r = f.diameter / 2;
      if (f.axis === "z") {
        const cap =
          f.cap === "grille" ? (
            <circle cx={r2(f.x)} cy={r2(f.y)} r={r2(r * 0.72)} fill={mix(fill, "#000000", 0.25)} stroke={mix(fill, "#ffffff", 0.3)} strokeWidth={0.2} strokeDasharray="0.5 0.4" />
          ) : f.cap === "vent" ? (
            <path d={`M${r2(f.x - r * 0.6)} ${r2(f.y)}h${r2(r * 1.2)}M${r2(f.x)} ${r2(f.y - r * 0.6)}v${r2(r * 1.2)}`} stroke={mix(fill, "#ffffff", 0.35)} strokeWidth={0.2} />
          ) : f.cap === "glass" ? (
            <circle cx={r2(f.x)} cy={r2(f.y)} r={r2(r * 0.7)} fill={mix(fill, "#ffffff", 0.45)} />
          ) : null;
        return (
          <g key={i}>
            <circle cx={r2(f.x)} cy={r2(f.y)} r={r2(r)} fill={fill} stroke={edgeOf(fill)} strokeWidth={0.15} />
            {cap}
          </g>
        );
      }
      const [x, y, w, d] = f.axis === "x" ? [f.x, f.y - r, f.h, f.diameter] : [f.x - r, f.y, f.diameter, f.h];
      // Round: light along the side the light is on, darker toward the other.
      const lit = f.axis === "x" ? -light[1] : -light[0];
      const band = (at: number, t: number) => {
        const c = 0.5 + Math.sign(lit) * at;
        return f.axis === "x" ? { d: `M${r2(x)} ${r2(y + d * c)}h${r2(w)}`, w: r2(d * t) } : { d: `M${r2(x + w * c)} ${r2(y)}v${r2(d)}`, w: r2(w * t) };
      };
      const [shade, soft, shine] = [band(-0.4, 0.2), band(0.2, 0.3), band(0.22, 0.1)];
      return (
        <g key={i}>
          <rect x={r2(x)} y={r2(y)} width={r2(w)} height={r2(d)} rx={r2(Math.min(w, d) * 0.15)} fill={fill} stroke={edgeOf(fill)} strokeWidth={0.15} />
          <path d={shade.d} stroke="#000000" strokeOpacity={0.2} strokeWidth={shade.w} />
          <path d={soft.d} stroke="#ffffff" strokeOpacity={0.14} strokeWidth={soft.w} />
          <path d={shine.d} stroke="#ffffff" strokeOpacity={0.35} strokeWidth={shine.w} />
        </g>
      );
    }
    case "dome": {
      const fill = FINISH[f.finish];
      const r = f.diameter / 2;
      return (
        <g key={i}>
          <circle cx={r2(f.x)} cy={r2(f.y)} r={r2(r)} fill={fill} stroke={edgeOf(fill)} strokeWidth={0.15} />
          <circle cx={r2(f.x - r * 0.25)} cy={r2(f.y + r * 0.25)} r={r2(r * 0.35)} fill={mix(fill, "#ffffff", 0.4)} />
          {f.faceted && <path d={`M${r2(f.x - r)} ${r2(f.y)}h${r2(2 * r)}M${r2(f.x)} ${r2(f.y - r)}v${r2(2 * r)}`} stroke={edgeOf(fill)} strokeWidth={0.1} />}
        </g>
      );
    }
    case "chip": {
      const body = f.package === "module" ? FINISH.metal : INK.body;
      const cx = f.x + f.w / 2, cy = f.y + f.d / 2;
      const leg = legs(f);
      return (
        <g key={i} transform={f.rot ? `rotate(${f.rot} ${r2(cx)} ${r2(cy)})` : undefined}>
          {leg && <path d={leg} fill={FINISH.metal} />}
          <rect x={r2(f.x)} y={r2(f.y)} width={r2(f.w)} height={r2(f.d)} rx={0.15} fill={body} stroke={edgeOf(body)} strokeWidth={0.12} />
          {f.rot ? null : edges(f.x, f.y, f.w, f.d, light, 0.2)}
          {f.label ? label(f.label, cx, cy, Math.max(f.w, f.d), Math.min(f.w, f.d), body) : null}
        </g>
      );
    }
    case "header":
      return headerShape(f, i);
    case "fins": {
      const fill = FINISH[f.finish];
      const step = f.d / Math.max(1, f.fins);
      let d = "";
      for (let k = 1; k < f.fins; k++) d += `M${r2(f.x)} ${r2(f.y + k * step)}h${r2(f.w)}`;
      return (
        <g key={i}>
          <rect x={r2(f.x)} y={r2(f.y)} width={r2(f.w)} height={r2(f.d)} fill={fill} stroke={edgeOf(fill)} strokeWidth={0.15} />
          <path d={d} stroke={mix(fill, "#ffffff", 0.3)} strokeWidth={0.25} />
          {edges(f.x, f.y, f.w, f.d, light)}
        </g>
      );
    }
    case "screen":
      return (
        <g key={i}>
          <rect x={r2(f.x)} y={r2(f.y)} width={r2(f.w)} height={r2(f.d)} fill={INK.screen} stroke={mix(INK.screen, "#ffffff", 0.25)} strokeWidth={0.15} />
          {/* The sheen of glass, a corner of it. */}
          <path d={`M${r2(f.x)} ${r2(f.y + f.d)}h${r2(f.w * 0.55)}L${r2(f.x + f.w * 0.2)} ${r2(f.y)}H${r2(f.x)}Z`} fill="#ffffff" fillOpacity={0.07} />
        </g>
      );
    case "led": {
      const c = LED[f.colour];
      return f.round ? (
        <circle key={i} cx={r2(f.x)} cy={r2(f.y)} r={r2(f.size / 2)} fill={c} stroke={edgeOf(c)} strokeWidth={0.12} />
      ) : (
        <rect key={i} x={r2(f.x - f.size / 2)} y={r2(f.y - f.size / 4)} width={r2(f.size)} height={r2(f.size / 2)} fill={c} stroke={edgeOf(c)} strokeWidth={0.1} />
      );
    }
    case "text": {
      const size = Math.min(3, f.w / Math.max(1, f.text.length * 0.6));
      return (
        <text key={i} transform={upright(f.x, f.y)} fontSize={r2(size)} fill={FINISH[f.finish]}>
          {f.text}
        </text>
      );
    }
  }
}

type Props = {
  shape: PartShape;
  art: PcbArt | null;
  /** The colour behind the picture, seen through holes. */
  paper: string;
  /** Quarter turns clockwise the caller gives the part: the light stays where it is. */
  turn?: number;
  /** Features left out, by index: the ones the live layer draws where the console has moved them (R214). Screen only. */
  skip?: readonly number[];
};

/**
 * The part's features in its own frame (y up): the caller places and flips the
 * group. Memoised: a board's artwork is thousands of lines, and dragging a part
 * must not draw them again.
 */
export const PartPicture = memo(function PartPicture({ shape, art, paper, turn = 0, skip }: Props) {
  const light = shadowDir(turn);
  const order = shape.features
    .map((f, i) => ({ f, i, top: topOf(f) }))
    .filter(({ i }) => !skip?.includes(i))
    .sort((a, b) => a.top - b.top || a.i - b.i);
  const pcb = shape.features.find((f): f is Pcb => f.kind === "pcb");
  const out: (ReactElement | null)[] = [];
  let drewArt = false;
  for (const { f, i } of order) {
    const solid = standing(f);
    if (solid) {
      const far = Math.min(1.5, Math.max(0.25, solid.h * 0.09));
      out.push(<path key={`s${i}`} d={solid.d} transform={`translate(${r2(light[0] * far)} ${r2(light[1] * far)})`} fill="#000000" fillOpacity={0.26} />);
    }
    // A board lies on the table: its own outline, twice, soft at the edge.
    if (f === pcb) {
      const d = f.outline ? f.outline.map(([x, y], j) => `${j ? "L" : "M"}${r2(f.x + x)} ${r2(f.y + y)}`).join("") + "Z" : `M${f.x} ${f.y}h${f.w}v${f.d}h${-f.w}Z`;
      for (const [far, dark] of [[1.5, 0.1], [0.8, 0.16]])
        out.push(<path key={`t${far}`} d={d} transform={`translate(${r2(light[0] * far)} ${r2(light[1] * far)})`} fill="#000000" fillOpacity={dark} stroke="#000000" strokeOpacity={dark / 2} strokeWidth={far} strokeLinejoin="round" />);
    }
    out.push(feature(f, i, paper, light));
    if (f === pcb && art && !drewArt) {
      out.push(<g key="art">{artwork(art, pcb, paper)}</g>);
      drewArt = true;
    }
    if (f === pcb && !drewArt) {
      // Parts placed off a mechanical drawing, and its printed legends.
      if (shape.surfaceMount)
        out.push(
          <path
            key="smd"
            d={shape.surfaceMount.parts
              .map((p) => {
                const a = (p.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
                return [[-p.w / 2, -p.d / 2], [p.w / 2, -p.d / 2], [p.w / 2, p.d / 2], [-p.w / 2, p.d / 2]]
                  .map(([u, v], j) => `${j ? "L" : "M"}${r2(p.x + u * c - v * s)} ${r2(p.y + u * s + v * c)}`)
                  .join("") + "Z";
              })
              .join("")}
            fill={FINISH.beige}
            opacity={0.85}
          />,
        );
      if (shape.legends)
        out.push(
          <g key="legends">
            {shape.legends.texts.map(([x, y, h, deg, text], k) => (
              <text key={k} transform={upright(x, y, deg)} fontSize={r2(h * 1.25)} fill={INK.silk}>
                {text}
              </text>
            ))}
          </g>,
        );
      drewArt = true;
    }
  }
  return <g>{out}</g>;
});
