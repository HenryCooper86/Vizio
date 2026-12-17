// A running part in the Picture view (R214): what the console's visual shows on
// the part itself, in its shape's own frame (y up), drawn over the still
// picture (PartPicture.tsx) inside the same group: the screens lit in their
// own pixels, the LEDs glowing, a servo's horn at its angle, a motor's shaft
// turning, a control where the hand or the console left it. Screen only: the
// exports never draw it. Memoised by what the visual shows, so the console's
// many updates a second redraw only the parts that changed, and a colour
// screen's picture is made again only when its version moves.

import { memo, useId, useRef, type CSSProperties, type ReactElement, type ReactNode } from "react";
import type { Feature, PartShape } from "../parts/shapes";
import { HDMI_BARS, POINT_BIT, SEGMENT_LINES } from "../sim/displayLook";
import { bmpDataUrl, screenRgba, type ScreenVisual } from "../sim/screenPicture";
import type { SimVisual } from "../sim/types";
import { spinSeconds } from "../ui/glow";
import { controlState, DETENT_DEG, POT_TRAVEL, type Held, type PartControl } from "./controls";
import { FINISH, mix } from "./finishes";
import { digitsPerScreen, inkRuns, hornOf, hornTurn, LCD, lcdDots, litLeds, matrixLit, oledRuns, runsPath, screensOf, shaftOf, textRuns, type Run } from "./liveLook";
import type { PicPart } from "./model";
import { feature, shadowDir, standing } from "./PartPicture";

type Screen = Extract<Feature, { kind: "screen" }>;
type Cyl = Extract<Feature, { kind: "cylinder" }>;

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** The filters the live parts glow with, defined once in the picture (PictureSvg.tsx). */
export const GLOW = "pic-live-glow";
export const BLOOM = "pic-live-bloom";
export function LiveDefs() {
  return (
    <defs>
      {/* An LED's light round it, and a screen's lit pixels' haze, in millimetres. */}
      <filter id={GLOW} x="-150%" y="-150%" width="400%" height="400%">
        <feGaussianBlur stdDeviation={0.9} />
      </filter>
      <filter id={BLOOM} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation={0.22} />
      </filter>
    </defs>
  );
}

/** Upright inside a screen's rectangle: x right and y down from its top-left corner, as a screen's pixels count. */
const glassFrame = (f: Screen) => `translate(${r3(f.x)} ${r3(f.y + f.d)}) scale(1 -1)`;

/** The glass's faint sheen over whatever it shows, from its top-left corner. */
const Sheen = ({ w, d }: { w: number; d: number }) => (
  <path d={`M0 0H${r3(w * 0.62)}L${r3(w * 0.3)} ${r3(d)}H0Z`} fill="#ffffff" fillOpacity={0.06} />
);

/** Lit pixels, crisp over their own haze. */
function Lit({ d, colour, haze = 0.7 }: { d: string; colour: string; haze?: number }) {
  if (!d) return null;
  return (
    <>
      <path d={d} fill={colour} fillOpacity={haze} filter={`url(#${BLOOM})`} />
      <path d={d} fill={colour} />
    </>
  );
}

/** Every cell of a grid as one path of small squares: the panel's unlit pixels, or an LCD's dots. */
function gridPath(cols: number, rows: number, px: number, py: number, fill = 0.84): string {
  const runs: Run[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) runs.push([x, y, 1]);
  return runsPath(runs, px, py, fill);
}

/** A small I²C OLED: white pixels on black, each a square of the panel's own grid. */
function OledGlass({ f, v, type }: { f: Screen; v: Extract<SimVisual, { kind: "oled" }>; type: string }) {
  const { w, h, runs } = oledRuns(v.lines, type, v.columns, v.rows);
  const px = f.w / w, py = f.d / h;
  return (
    <g data-live-screen="oled" data-live-text={v.lines.join("\n")}>
      <rect width={r3(f.w)} height={r3(f.d)} fill="#030405" />
      {/* The panel's pixels as they are when dark: barely there, but a grid. */}
      <path d={gridPath(w, h, px, py)} fill="#ffffff" fillOpacity={0.035} />
      <Lit d={runsPath(runs, px, py)} colour="#eef8ff" />
      <Sheen w={f.w} d={f.d} />
    </g>
  );
}

/** The LCD 1602: its backlit yellow-green glass with 16 x 2 character cells of 5 x 8 dots. */
function LcdGlass({ f, lines }: { f: Screen; lines: string[] }) {
  const cw = f.w / LCD.columns, ch = f.d / LCD.rows;
  // Each cell's dots fill most of it, with the gap between characters the glass shows.
  const dot = Math.min((cw * 0.84) / LCD.dotsX, (ch * 0.86) / LCD.dotsY);
  const ox = (cw - dot * LCD.dotsX) / 2, oy = (ch - dot * LCD.dotsY) / 2;
  const sq = (c: number, r: number, x: number, y: number) => {
    const a = dot * 0.12;
    return `M${r3(c * cw + ox + x * dot + a)} ${r3(r * ch + oy + y * dot + a)}h${r3(dot - 2 * a)}v${r3(dot - 2 * a)}h${r3(2 * a - dot)}Z`;
  };
  let off = "";
  for (let r = 0; r < LCD.rows; r++) for (let c = 0; c < LCD.columns; c++) for (let y = 0; y < LCD.dotsY; y++) for (let x = 0; x < LCD.dotsX; x++) off += sq(c, r, x, y);
  const on = lcdDots(lines).map(([c, r, x, y]) => sq(c, r, x, y)).join("");
  return (
    <g data-live-screen="lcd" data-live-text={lines.join("\n")}>
      <rect width={r3(f.w)} height={r3(f.d)} fill="#a9cd3c" />
      <rect width={r3(f.w)} height={r3(f.d)} fill="#ffffff" fillOpacity={0.12} />
      <path d={off} fill="#1d2b06" fillOpacity={0.07} />
      {on && <path d={on} fill="#1a2806" fillOpacity={0.88} />}
      <Sheen w={f.w} d={f.d} />
    </g>
  );
}

/** The MAX7219's 8 x 8 red LEDs, a lit one glowing and a dark one its dull red epoxy. */
function MatrixGlass({ f, v }: { f: Screen; v: SimVisual }) {
  const lit = matrixLit(v);
  const p = f.w / 8, q = f.d / 8;
  const r = Math.min(p, q) * 0.36;
  const dot = (i: number) => `M${r3((i % 8) * p + p / 2 - r)} ${r3(Math.floor(i / 8) * q + q / 2)}a${r3(r)} ${r3(r)} 0 1 0 ${r3(2 * r)} 0a${r3(r)} ${r3(r)} 0 1 0 ${r3(-2 * r)} 0Z`;
  const on = lit.flatMap((l, i) => (l ? [dot(i)] : [])).join("");
  return (
    <g data-live-screen="matrix" data-live-lit={lit.filter(Boolean).length}>
      <rect width={r3(f.w)} height={r3(f.d)} fill="#0d0b0b" />
      <path d={lit.map((_, i) => dot(i)).join("")} fill="#3a1714" />
      {on && <path d={on} fill="#ff2a1a" fillOpacity={0.75} filter={`url(#${GLOW})`} />}
      {on && <path d={on} fill="#ff5a3c" />}
      <Sheen w={f.w} d={f.d} />
    </g>
  );
}

/** Segment digits across one glass: lit ones red at the display's brightness, the others faint, slanted as the real ones are. */
function DigitsGlass({ f, cells, segments, level }: { f: Screen; cells: number[]; segments: 7 | 14; level: number }) {
  const n = Math.max(1, cells.length);
  const pitch = f.w / n;
  const h = f.d * 0.7;
  const w = Math.min(pitch * 0.58, h * 0.52);
  const stroke = w * 0.16;
  const x0 = (pitch - w) / 2 - stroke, y0 = (f.d - h) / 2;
  const lines = (cell: number, want: boolean) =>
    SEGMENT_LINES[segments]
      .flatMap(([a, b, c, d], bit) => ((((cell >> bit) & 1) === 1 && level > 0) === want ? [`M${r3(a * w)} ${r3((b * h) / 2)}L${r3(c * w)} ${r3((d * h) / 2)}`] : []))
      .join("");
  const red = "#ff3524";
  return (
    <g data-live-screen="digits">
      <rect width={r3(f.w)} height={r3(f.d)} fill="#0c0a0a" />
      {cells.map((cell, i) => {
        const on = lines(cell, true);
        const dp = ((cell >> POINT_BIT[segments]) & 1) === 1 && level > 0;
        return (
          <g key={i} transform={`translate(${r3(x0 + i * pitch)} ${r3(y0)}) skewX(-8)`}>
            <path d={lines(cell, false)} stroke={red} strokeOpacity={0.08} strokeWidth={r3(stroke)} strokeLinecap="round" fill="none" />
            {on && (
              <>
                <path d={on} stroke={red} strokeOpacity={0.6 * level} strokeWidth={r3(stroke * 1.6)} strokeLinecap="round" fill="none" filter={`url(#${GLOW})`} />
                <path d={on} stroke={mix(red, "#ffffff", 0.25)} strokeOpacity={0.4 + 0.6 * level} strokeWidth={r3(stroke)} strokeLinecap="round" fill="none" />
              </>
            )}
            <circle cx={r3(w + stroke * 1.6)} cy={r3(h)} r={r3(stroke * 0.6)} fill={red} fillOpacity={dp ? 0.4 + 0.6 * level : 0.08} />
          </g>
        );
      })}
      <Sheen w={f.w} d={f.d} />
    </g>
  );
}

/** The e-paper: ink on paper, no light of its own; a refresh that changed the picture flashes it once, as the panel does. */
function PaperGlass({ f, v }: { f: Screen; v: Extract<SimVisual, { kind: "epaper" }> }) {
  const rows = Math.floor(v.ink.length / v.cols);
  const px = f.w / v.cols, py = f.d / rows;
  // Ink by quarter shades, a run for each stretch of one shade: a few paths for the whole panel.
  const shades = inkRuns(v.ink, v.cols);
  // The flash only follows a refresh seen here, not the count the panel had when the view came up.
  const first = useRef(v.refreshes);
  return (
    <g data-live-screen="epaper" data-live-refreshes={v.refreshes}>
      <rect width={r3(f.w)} height={r3(f.d)} fill="#e9e7de" />
      {[...shades].map(([q, runs]) => (
        <path key={q} d={runsPath(runs, px, py, 1.02)} fill="#1b1b1d" fillOpacity={q} />
      ))}
      {v.refreshes > first.current && <rect key={v.refreshes} className="pic-flash" width={r3(f.w)} height={r3(f.d)} fill="#111111" />}
    </g>
  );
}

const pictures = new WeakMap<Uint16Array, { key: string; url: string }>();
/** A colour screen's picture at the glass's own pixels, made again only when its version or light changes. */
function screenUrl(v: ScreenVisual, w: number, h: number): string {
  const turned = w !== h && (w > h) !== (v.width > v.height);
  const key = `${v.version}:${v.light}:${w}x${h}`;
  const had = pictures.get(v.pixels);
  if (had?.key === key) return had.url;
  const url = bmpDataUrl(screenRgba(v, w, h, turned), w, h);
  pictures.set(v.pixels, { key, url });
  return url;
}

/** A colour screen (R198): its memory as the glass shows it, lit by its backlight; a round one only inside its circle. */
function ColourGlass({ f, v }: { f: Screen; v: ScreenVisual }) {
  const clip = useId();
  const w = f.pixels?.w ?? v.width, h = f.pixels?.h ?? v.height;
  const round = f.pixels?.round ?? v.round;
  const url = v.light > 0 ? screenUrl(v, w, h) : null;
  return (
    <g data-live-screen="colour" data-live-version={v.version} data-live-light={Math.round(v.light * 100)}>
      {round && (
        <clipPath id={clip}>
          <ellipse cx={r3(f.w / 2)} cy={r3(f.d / 2)} rx={r3(f.w / 2)} ry={r3(f.d / 2)} />
        </clipPath>
      )}
      <g clipPath={round ? `url(#${clip})` : undefined}>
        {/* The backlight's spill round the glass's edge. */}
        {url && <rect x={-0.4} y={-0.4} width={r3(f.w + 0.8)} height={r3(f.d + 0.8)} fill="#cfe2ff" fillOpacity={0.18 * v.light} filter={`url(#${GLOW})`} />}
        <rect width={r3(f.w)} height={r3(f.d)} fill="#020203" />
        {url && <image href={url} width={r3(f.w)} height={r3(f.d)} preserveAspectRatio="none" style={{ imageRendering: "pixelated" }} />}
        <Sheen w={f.w} d={f.d} />
      </g>
    </g>
  );
}

/** The HDMI display (R201): the test picture's bars and the code's lines over them, never a board's desktop. */
function HdmiGlass({ f, v }: { f: Screen; v: Extract<SimVisual, { kind: "hdmi" }> }) {
  // The lines are 40 characters of 8 font dots across: a 320-dot-wide picture at the panel's shape.
  const W = 320, H = Math.round((W * f.d) / f.w);
  const px = f.w / W, py = f.d / H;
  const runs = v.lines.slice(0, 6).flatMap((line, i) => textRuns(line, 4, 6 + i * 11, 39));
  const bar = f.w / HDMI_BARS.length;
  return (
    <g data-live-screen="hdmi">
      <rect width={r3(f.w)} height={r3(f.d)} fill="#020203" />
      {HDMI_BARS.map((c, i) => (
        <rect key={c} x={r3(i * bar)} width={r3(bar + 0.01)} height={r3(f.d * 0.78)} fill={c} fillOpacity={runs.length ? 0.45 : 1} />
      ))}
      <Lit d={runsPath(runs, px, py, 1)} colour="#ffffff" haze={0.4} />
      <Sheen w={f.w} d={f.d} />
    </g>
  );
}

/** One glass of the part: what its visual puts there, or nothing (the still drawing's dark glass) while it has none. */
function glass(type: string, f: Screen, v: SimVisual, k: number, of: number): ReactNode {
  switch (v.kind) {
    case "oled":
      return type === "lcd-1602-i2c" ? <LcdGlass f={f} lines={v.lines} /> : <OledGlass f={f} v={v} type={type} />;
    case "matrix":
      return <MatrixGlass f={f} v={v} />;
    case "digits": {
      const cells = digitsPerScreen(v.cells, of)[k] ?? [];
      return <DigitsGlass f={f} cells={cells} segments={v.segments} level={v.level} />;
    }
    case "epaper":
      return <PaperGlass f={f} v={v} />;
    case "screen":
      return <ColourGlass f={f} v={v} />;
    case "hdmi":
      return <HdmiGlass f={f} v={v} />;
    default:
      return null;
  }
}

/** An LED's light: a soft glow round it, its body bright, a hot spot at its middle. */
function Glow({ x, y, size, round, colour, level }: { x: number; y: number; size: number; round: boolean; colour: string; level: number }) {
  const s = size / 2;
  return (
    <g data-live-led={colour}>
      <circle cx={r3(x)} cy={r3(y)} r={r3(Math.max(1.2, size * 1.5))} fill={colour} fillOpacity={0.75 * level} filter={`url(#${GLOW})`} />
      {round ? (
        <circle cx={r3(x)} cy={r3(y)} r={r3(s)} fill={mix(colour, "#ffffff", 0.35)} fillOpacity={0.5 + 0.5 * level} />
      ) : (
        <rect x={r3(x - s)} y={r3(y - s / 2)} width={r3(size)} height={r3(s)} fill={mix(colour, "#ffffff", 0.35)} fillOpacity={0.5 + 0.5 * level} />
      )}
      <circle cx={r3(x)} cy={r3(y)} r={r3(Math.min(s, s / 2 + 0.2) * 0.55)} fill="#ffffff" fillOpacity={0.85 * level} />
    </g>
  );
}

/** Features drawn as the still picture draws them, with their shadows: the moving ones, where they are now. */
function pieces(shape: PartShape, indices: readonly number[], paper: string, light: [number, number]): ReactElement[] {
  return indices.flatMap((i) => {
    const f = shape.features[i];
    const solid = standing(f);
    const far = solid ? Math.min(1.5, Math.max(0.25, solid.h * 0.09)) : 0;
    const out: ReactElement[] = [];
    if (solid) out.push(<path key={`s${i}`} d={solid.d} transform={`translate(${r3(light[0] * far)} ${r3(light[1] * far)})`} fill="#000000" fillOpacity={0.26} />);
    const el = feature(f, i, paper, light);
    if (el) out.push(el);
    return out;
  });
}

/** A lying shaft turning: a helix of light on it that runs along as it spins (still, at its angle, with reduced motion). */
function Shaft({ s, v }: { s: NonNullable<ReturnType<typeof shaftOf>>; v: SimVisual | undefined }) {
  const clip = useId();
  const speed = v?.kind === "motor" ? v.speed : 0;
  const angle = v?.kind === "stepper" ? v.angle : 0;
  const pitch = Math.max(1, s.r * 2.2);
  const along = s.axis === "x" ? s.w : s.d;
  // Lines across the shaft at a slant, a pitch apart, over a pitch more than its length so the run never shows an end.
  let d = "";
  for (let t = -pitch * 2; t < along + pitch * 2; t += pitch / 2)
    d += s.axis === "x" ? `M${r3(s.x + t)} ${r3(s.y)}l${r3(pitch * 0.45)} ${r3(s.d)}` : `M${r3(s.x)} ${r3(s.y + t)}l${r3(s.w)} ${r3(pitch * 0.45)}`;
  const still = (((angle % 360) + 360) % 360) / 360 * pitch;
  const turning = Math.abs(speed) > 0.01;
  const style = turning
    ? ({ animationDuration: `${spinSeconds(speed) / 3}s`, animationDirection: speed < 0 ? "reverse" : "normal", ["--roll" as string]: `${r3(pitch / 2)}px` } as CSSProperties)
    : undefined;
  return (
    <g data-live-shaft={turning ? "turning" : "still"}>
      <clipPath id={clip}>
        <rect x={r3(s.x)} y={r3(s.y)} width={r3(s.w)} height={r3(s.d)} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <g transform={s.axis === "x" ? `translate(${r3(still)} 0)` : `translate(0 ${r3(still)})`}>
          <g className={turning ? `pic-roll pic-roll-${s.axis}` : undefined} style={style}>
            <path d={d} stroke="#000000" strokeOpacity={0.22} strokeWidth={r3(pitch * 0.14)} fill="none" />
          </g>
        </g>
      </g>
    </g>
  );
}

type Props = {
  part: PicPart;
  v: SimVisual | undefined;
  /** What changes the drawing: the visual's key and the hands' state. Compared instead of the objects, which are new each update. */
  vkey: string;
  hkey: string;
  controls: readonly PartControl[];
  held: ReadonlyMap<string, Held>;
  paper: string;
};

/** The live layer of one part, in its shape's frame: under pointer events, which the part and its controls keep. */
export const PartLive = memo(
  function PartLive({ part, v, controls, held, paper }: Props) {
    const shape = part.shape!;
    const light = shadowDir(part.turn);
    const out: ReactNode[] = [];
    // Screens.
    if (v) {
      const screens = screensOf(shape);
      screens.forEach(({ f, i }, k) => {
        const g = glass(part.type, f, v, k, screens.length);
        if (g) out.push(<g key={`g${i}`} transform={glassFrame(f)}>{g}</g>);
      });
    }
    // Lights.
    for (const led of litLeds(part.type, shape, v)) out.push(<Glow key={`l${led.index}`} {...led} />);
    // A servo's horn at its angle; a bus servo, which has no horn in its drawing, a mark on its spline.
    const turn = hornTurn(v);
    const horn = hornOf(shape);
    if (horn && (turn !== null || horn.pieces.length)) {
      const deg = turn ?? 0;
      out.push(
        <g key="horn" data-live-horn={Math.round(deg)} transform={`rotate(${r3(deg)} ${r3(horn.x)} ${r3(horn.y)})`}>
          {horn.pieces.length ? pieces(shape, horn.pieces, paper, light) : (
            <path d={`M${r3(horn.x)} ${r3(horn.y)}h${r3(horn.r * 0.9)}`} stroke="#ffffff" strokeOpacity={0.85} strokeWidth={r3(horn.r * 0.3)} strokeLinecap="round" />
          )}
        </g>,
      );
    }
    // A motor's shaft.
    if (v?.kind === "motor" || v?.kind === "stepper") {
      const s = shaftOf(shape);
      if (s) out.push(<Shaft key="shaft" s={s} v={v} />);
    }
    // The controls, where the hand or the console has them.
    for (const c of controls) out.push(<ControlLook key={`c${c.id}`} c={c} shape={shape} state={controlState(c.kind, v, held.get(c.id))} paper={paper} light={light} />);
    return <g data-picture-live={part.id} pointerEvents="none">{out}</g>;
  },
  (a, b) => a.part === b.part && a.vkey === b.vkey && a.hkey === b.hkey && a.paper === b.paper && a.controls === b.controls,
);

/** A control drawn as it stands: a cap pressed in, a stick pushed over, a shaft's pointer at its turn. */
function ControlLook({ c, shape, state, paper, light }: { c: PartControl; shape: PartShape; state: ReturnType<typeof controlState>; paper: string; light: [number, number] }) {
  const f = shape.features;
  const cap = f.filter((x): x is Cyl => x.kind === "cylinder" && x.axis === "z").reduce<Cyl | undefined>((a, b) => (!a || b.z + b.h > a.z + a.h ? b : a), undefined);
  const pressed = state.pressed;
  switch (c.kind) {
    case "button": {
      if (!pressed || !cap) return null;
      const r = cap.diameter / 2;
      // The plunger sinks: its own shadow goes, its rim darkens, its face is smaller and in shade.
      return (
        <g data-live-pressed="">
          <circle cx={r3(cap.x)} cy={r3(cap.y)} r={r3(r + 0.25)} fill="#000000" fillOpacity={0.45} />
          <circle cx={r3(cap.x)} cy={r3(cap.y)} r={r3(r * 0.86)} fill={mix(FINISH.grey, "#000000", 0.28)} />
          <circle cx={r3(cap.x + light[0] * 0.15)} cy={r3(cap.y + light[1] * 0.15)} r={r3(r * 0.7)} fill={mix(FINISH.grey, "#000000", 0.15)} />
        </g>
      );
    }
    case "lever": {
      if (!pressed || c.hit.kind !== "box") return null;
      const { x, y, w, d } = c.hit;
      // Pushed down onto the case: in shade, and a little shorter seen from above.
      return <rect data-live-pressed="" x={r3(x + 0.6)} y={r3(y)} width={r3(w - 0.6)} height={r3(d)} rx={0.6} fill="#000000" fillOpacity={0.32} />;
    }
    case "stick": {
      const dome = f.find((x) => x.kind === "dome");
      const travel = dome && dome.kind === "dome" ? dome.diameter * 0.16 : 3;
      const dx = (state.stick.x / 100) * travel, dy = (state.stick.y / 100) * travel;
      return (
        <g data-live-stick={`${state.stick.x},${state.stick.y}`} transform={`translate(${r3(dx)} ${r3(dy)})`}>
          {pieces(shape, c.moving, paper, light)}
          {pressed && <circle data-live-pressed="" cx={r3(c.centre.x)} cy={r3(c.centre.y)} r={r3(c.hit.kind === "circle" ? c.hit.r : 3)} fill="#000000" fillOpacity={0.3} />}
        </g>
      );
    }
    case "knob": {
      if (!cap) return null;
      // The shaft's slot, from one end of its travel (150° anticlockwise of up) to the other: clockwise on the screen is negative here (y up).
      const deg = -((state.turn / 100) * POT_TRAVEL - POT_TRAVEL / 2);
      const r = cap.diameter / 2;
      return (
        <g data-live-knob={state.turn} transform={`rotate(${r3(deg)} ${r3(cap.x)} ${r3(cap.y)})`}>
          <path d={`M${r3(cap.x)} ${r3(cap.y - r * 0.92)}v${r3(r * 1.84)}`} stroke="#3a3d42" strokeWidth={r3(r * 0.24)} strokeLinecap="round" />
          <circle cx={r3(cap.x)} cy={r3(cap.y + r * 0.62)} r={r3(r * 0.16)} fill="#ffffff" />
        </g>
      );
    }
    case "encoder": {
      if (!cap) return null;
      const deg = -state.position * DETENT_DEG;
      return (
        <g data-live-encoder={state.position}>
          {pressed && <circle data-live-pressed="" cx={r3(cap.x)} cy={r3(cap.y)} r={r3(cap.diameter / 2 + 0.3)} fill="#000000" fillOpacity={0.35} />}
          <g transform={`rotate(${r3(deg)} ${r3(cap.x)} ${r3(cap.y)})`}>{pieces(shape, c.moving, paper, light)}</g>
        </g>
      );
    }
    case "reset":
    case "onboard": {
      if (!pressed || c.hit.kind !== "box") return null;
      const { x, y, w, d } = c.hit;
      const i = Math.min(w, d) * 0.18;
      return (
        <g data-live-pressed="">
          <rect x={r3(x)} y={r3(y)} width={r3(w)} height={r3(d)} rx={0.25} fill="#000000" fillOpacity={0.35} />
          <rect x={r3(x + i)} y={r3(y + i)} width={r3(w - 2 * i)} height={r3(d - 2 * i)} rx={0.2} fill="#000000" fillOpacity={0.25} />
        </g>
      );
    }
  }
}
