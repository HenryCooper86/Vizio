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
import { bmpDataUrl, screenRgba, type ScreenVisual } from "../sim/screenPicture";
import type { SimVisual } from "../sim/types";
import { spinSeconds } from "../ui/glow";
import { controlState, DETENT_DEG, POT_TRAVEL, type Held, type PartControl } from "./controls";
import { FINISH, mix } from "./finishes";
import { glassOf, type Glass, type GlassStep, type Haze } from "./glass";
import { hornOf, hornTurn, litLeds, screensOf, shaftOf } from "./liveLook";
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

const hazeOf = (h: Haze | undefined) => (h ? `url(#${h === "glow" ? GLOW : BLOOM})` : undefined);

const pictures = new WeakMap<Uint16Array, { key: string; url: string }>();
/** A colour screen's picture at the glass's own pixels, made again only when its version or light changes. */
function screenUrl(v: ScreenVisual, w: number, h: number, turned: boolean): string {
  const key = `${v.version}:${v.light}:${w}x${h}`;
  const had = pictures.get(v.pixels);
  if (had?.key === key) return had.url;
  const url = bmpDataUrl(screenRgba(v, w, h, turned), w, h);
  pictures.set(v.pixels, { key, url });
  return url;
}

/** One step of a glass's drawing (src/picture/glass.ts) as SVG. */
function stepSvg(s: GlassStep, i: number, g: Glass): ReactNode {
  switch (s.kind) {
    case "rect":
      return <rect key={i} x={s.x || undefined} y={s.y || undefined} width={r3(s.w)} height={r3(s.h)} fill={s.fill} fillOpacity={s.opacity} filter={hazeOf(s.haze)} />;
    case "path":
      return <path key={i} d={s.d} fill={s.fill} fillOpacity={s.opacity} filter={hazeOf(s.haze)} />;
    case "stroke":
      return <path key={i} d={s.d} stroke={s.stroke} strokeOpacity={s.opacity} strokeWidth={s.width} strokeLinecap="round" fill="none" filter={hazeOf(s.haze)} />;
    case "dot":
      return <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.fill} fillOpacity={s.opacity} />;
    case "picture":
      return <image key={i} href={screenUrl(s.v, s.w, s.h, s.turned)} width={r3(g.w)} height={r3(g.d)} preserveAspectRatio="none" style={{ imageRendering: "pixelated" }} />;
  }
}

/** A glass drawn: its steps, the glass's sheen over them, inside its circle when round. */
function GlassSvg({ g, refreshes }: { g: Glass; refreshes?: number }) {
  const clip = useId();
  // The e-paper's flash only follows a refresh seen here, not the count the panel had when the view came up.
  const first = useRef(refreshes);
  const body = (
    <>
      {g.steps.map((s, i) => stepSvg(s, i, g))}
      {g.kind !== "epaper" && <Sheen w={g.w} d={g.d} />}
    </>
  );
  return (
    <g {...g.data}>
      {g.round ? (
        <>
          <clipPath id={clip}>
            <ellipse cx={r3(g.w / 2)} cy={r3(g.d / 2)} rx={r3(g.w / 2)} ry={r3(g.d / 2)} />
          </clipPath>
          <g clipPath={`url(#${clip})`}>{body}</g>
        </>
      ) : (
        body
      )}
      {refreshes !== undefined && first.current !== undefined && refreshes > first.current && (
        <rect key={refreshes} className="pic-flash" width={r3(g.w)} height={r3(g.d)} fill="#111111" />
      )}
    </g>
  );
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
        const g = glassOf(part.type, f, v, k, screens.length);
        if (g) out.push(<g key={`g${i}`} transform={glassFrame(f)}><GlassSvg g={g} refreshes={v.kind === "epaper" ? v.refreshes : undefined} /></g>);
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
