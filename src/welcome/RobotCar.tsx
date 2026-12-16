// The overview's first picture: the obstacle-avoiding car from above, drawn by
// the Picture view's own code, with its battery lead loose. A visitor plugs it
// in (drags the plug, or presses a pin's name). The badge and the warning are
// what runChecks says about that wiring, in the app's own words, and the car
// drives only when the checks find nothing. Left alone, it shows both once.
// The wheels, the smoke and the ground are this page's; the wiring is the app's.

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { runChecks } from "../checks";
import { wireFlow } from "../checks/flow";
import type { Design } from "../design/types";
import { useLang, useUi } from "../i18n/LangProvider";
import { WELCOME } from "../i18n/welcome";
import type { Lang } from "../i18n/lang";
import { mix } from "../picture/finishes";
import { PX_PER_MM, pictureModel, type Dir, type PicPart, type Picture, type Point } from "../picture/model";
import { PictureLayers } from "../picture/PictureSvg";
import { paletteFor, type Palette } from "../ui/palette";
import { pathOf } from "../ui/routing";
import { useTheme } from "../ui/ThemeProvider";
import { SOCKETS, demoCar, turned, type Heading, type Socket } from "./demo";

const K = PX_PER_MM;
/** How near a dropped plug must be to a pin or its name, in millimetres. */
const REACH = 24;
const PRINTED: Record<Socket, string> = { "5v": "5V", vin: "VIN" };

/** The drawing's window, the chassis's corners and the resting plug, in the car's millimetres facing right. */
const VIEW = { x: -22, y: -138, w: 426, h: 276 };
const CHASSIS: [number, number][] = [[-14, -108], [206, -108], [396, -42], [396, 30], [264, 112], [-14, 112]];
const REST: Point = { x: 134, y: 78 };
/** How far inside the window's edge the plug stops. */
const PLUG_MARGIN = 10;
/** A wheel, seen from above, and how far out along each motor's shaft it sits: the right motor's pin list lies beside its shaft. */
const WHEEL = { long: 66, wide: 25, fore: 21, out: [-36, 49] };
/** The third wheel: the two driven ones are at the back, so a free caster carries the nose. It hangs
 *  from `pivot` under the deck and trails it; `slot` is the hole in the deck it is seen through, ahead
 *  of the sensor, where no wire or pin list crosses it. */
const CASTER = { long: 34, wide: 17, at: { x: 361, y: -6 }, pivot: { x: 381, y: -6 }, slot: { x: 341, y: -21, w: 47, h: 30 } };

const step = (p: Point, d: Dir, by: number): Point => ({ x: p.x + d[0] * by, y: p.y + d[1] * by });
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** A closed outline with its corners rounded. */
const rounded = (corners: Point[], r: number): string =>
  corners
    .map((c, i) => {
      const [from, to] = [corners.at(i - 1)!, corners[(i + 1) % corners.length]];
      const [k, l] = [r / gap(c, from), r / gap(c, to)];
      const p = { x: c.x + (from.x - c.x) * k, y: c.y + (from.y - c.y) * k }, q = { x: c.x + (to.x - c.x) * l, y: c.y + (to.y - c.y) * l };
      return `${i ? "L" : "M"}${p.x} ${p.y}Q${c.x} ${c.y} ${q.x} ${q.y}`;
    })
    .join("") + "Z";
const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);

/** The parts and every wire but the loose one: drawn once, and not again while the plug moves. */
const Still = memo(function Still(p: { picture: Picture; design: Design; lang: Lang; palette: Palette }) {
  return <PictureLayers picture={p.picture} design={p.design} lang={p.lang} palette={p.palette} paper={p.palette.canvas} />;
});

function Wheel({ at, upright, side, long = WHEEL.long, wide = WHEEL.wide }: { at: Point; upright: boolean; side: string; long?: number; wide?: number }) {
  const treads = Array.from({ length: Math.ceil(long / 6) + 2 }, (_, i) => -long / 2 - 6 + i * 6);
  const tyre = { x: -long / 2, y: -wide / 2, width: long, height: wide };
  return (
    <g transform={`translate(${at.x} ${at.y})${upright ? " rotate(-90)" : ""}`} data-wheel={side}>
      <clipPath id={`welcome-tyre-${side}`}>
        <rect {...tyre} rx={wide * 0.28} />
      </clipPath>
      <g clipPath={`url(#welcome-tyre-${side})`}>
        <rect className="car-tyre" {...tyre} />
        <g className="car-treads">
          {treads.map((x) => (
            <path key={x} d={`M${x} ${-wide / 2}l3 ${wide / 2}l-3 ${wide / 2}`} />
          ))}
        </g>
        <rect className="car-tyre-shade" {...tyre} strokeWidth={wide / 5} />
      </g>
    </g>
  );
}

/** The caster: its fork runs back from the pivot, over the wheel's hub on both sides. */
function Caster({ heading }: { heading: Heading }) {
  const { at, pivot, long, wide } = CASTER;
  const p = turned(pivot, heading), side = wide / 2 + 2;
  const fork = `M${at.x} ${at.y - side}L${at.x + long / 4} ${at.y - side}L${pivot.x} ${pivot.y}L${at.x + long / 4} ${at.y + side}L${at.x} ${at.y + side}`;
  return (
    <g>
      <Wheel at={turned(at, heading)} upright={heading === "up"} side="caster" long={long} wide={wide} />
      <path className="car-fork" d={fork} transform={heading === "up" ? "rotate(-90)" : undefined} />
      <circle className="car-pivot" cx={p.x} cy={p.y} r={5} />
    </g>
  );
}

export default function RobotCar({ moving, heading, onDrive }: { moving: boolean; heading: Heading; onDrive(on: boolean): void }) {
  const { lang } = useLang();
  const t = WELCOME[lang].car;
  const ui = useUi();
  const palette = paletteFor(useTheme().theme);
  const car = useMemo(() => demoCar(lang, heading), [lang, heading]);
  const picture = useMemo(() => pictureModel(car.loose, lang), [car, lang]);

  // Where the lead starts and the two pins it can go to, from the picture itself.
  const spots = useMemo(() => {
    const board = picture.parts.find((p) => p.id === car.board)!;
    const pad = picture.parts.find((p) => p.id === car.pack)!.list!.pads.find((p) => p.pin === "plus")!;
    const out: Dir = board.pins.find((p) => p.pin === "vin")!.out;
    // Along the row of pins: each name sits to its own side, so a finger can tell them apart.
    const along: Dir = heading === "right" ? [1, 0] : [0, -1];
    const pins = Object.fromEntries(
      SOCKETS.map((id, i) => {
        const at = board.pins.find((p) => p.pin === id)!.at;
        return [id, { at, name: step(step(at, out, 37), along, i ? 24 : -10) }];
      }),
    ) as Record<Socket, { at: Point; name: Point }>;
    return { start: pad.at, leave: [pad.right ? 1 : -1, 0] as Dir, out, pins };
  }, [picture, car, heading]);

  const rest = turned(REST, heading);
  const [socket, setSocket] = useState<Socket | null>(moving ? null : "vin");
  const [loose, setLoose] = useState<Point>(rest);
  const [held, setHeld] = useState(false);
  // The page shows both pins once by itself; the first touch ends that for good.
  const [showing, setShowing] = useState(moving);
  const svg = useRef<SVGSVGElement>(null);
  const restKey = `${rest.x} ${rest.y}`;
  useEffect(() => setLoose(rest), [restKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const spotsRef = useRef(spots);
  spotsRef.current = spots;
  useEffect(() => {
    if (!showing) return;
    if (!moving) {
      setShowing(false);
      setSocket("vin");
      return;
    }
    let timer = 0, frame = 0, live = true;
    const wait = (ms: number) => new Promise<void>((r) => (timer = window.setTimeout(r, ms)));
    const glide = (from: Point, to: Point, ms: number) =>
      new Promise<void>((done) => {
        const began = performance.now();
        const tick = (now: number) => {
          const k = Math.min(1, (now - began) / ms), e = ease(k);
          setLoose({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
          if (k < 1) frame = requestAnimationFrame(tick);
          else done();
        };
        frame = requestAnimationFrame(tick);
      });
    void (async () => {
      const { pins, out } = spotsRef.current;
      const from = turned(REST, heading);
      setSocket(null);
      setLoose(from);
      await wait(900);
      await glide(from, pins["5v"].at, 900);
      if (!live) return;
      setSocket("5v");
      await wait(4200);
      if (!live) return;
      setLoose(pins["5v"].at);
      setSocket(null);
      const back = step(pins["5v"].at, out, 26);
      await glide(pins["5v"].at, back, 380);
      await glide(back, pins.vin.at, 520);
      if (!live) return;
      setSocket("vin");
      setShowing(false);
    })();
    return () => {
      live = false;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [showing, moving, heading]);

  const design = socket ? car.plugged[socket] : car.loose;
  const warnings = useMemo(() => runChecks(design, lang), [design, lang]);
  const problems = warnings.filter((w) => w.severity === "problem");
  const todos = warnings.length - problems.length;
  const runs = socket !== null && warnings.length === 0;
  useEffect(() => onDrive(runs), [runs, onDrive]);
  const marked = new Set(problems.flatMap((w) => w.parts));
  const flows = useMemo(() => (runs ? wireFlow(design) : null), [runs, design]);

  const end = socket ? spots.pins[socket].at : loose;
  const bend = Math.max(22, gap(spots.start, end) * 0.36);
  const [a, b] = [step(spots.start, spots.leave, bend), step(end, spots.out, socket ? bend : bend * 0.5)];
  const lead = `M${spots.start.x} ${spots.start.y}C${a.x} ${a.y} ${b.x} ${b.y} ${end.x} ${end.y}`;

  const view = heading === "right" ? VIEW : { x: VIEW.y, y: -(VIEW.x + VIEW.w), w: VIEW.h, h: VIEW.w };
  // The plug never leaves the drawing: let go under the page's words, it could not be picked up again.
  const toCar = (e: { clientX: number; clientY: number }): Point | null => {
    const m = svg.current?.getScreenCTM?.();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const within = (at: number, from: number, size: number) => Math.min(Math.max(at, from + PLUG_MARGIN), from + size - PLUG_MARGIN);
    return { x: within(p.x, view.x, view.w), y: within(p.y, view.y, view.h) };
  };
  const near = (p: Point): Socket | null => {
    const by = SOCKETS.map((id) => ({ id, d: Math.min(gap(p, spots.pins[id].at), gap(p, spots.pins[id].name)) })).sort((x, y) => x.d - y.d)[0];
    return by.d <= REACH ? by.id : null;
  };
  const take = (e: PointerEvent<SVGGElement>) => {
    const p = toCar(e);
    if (!p) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setShowing(false);
    setHeld(true);
    setLoose(p);
    setSocket(null);
  };
  const move = (e: PointerEvent<SVGGElement>) => {
    const p = held && toCar(e);
    if (p) setLoose(p);
  };
  const drop = () => {
    if (!held) return;
    setHeld(false);
    setSocket(near(loose));
  };
  const choose = (id: Socket) => {
    setShowing(false);
    setSocket(id);
  };
  const onKey = (e: KeyboardEvent, id: Socket) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    choose(id);
  };

  const target = held ? near(loose) : null;
  const outline = (corners: [number, number][], r: number) => rounded(corners.map(([x, y]) => turned({ x, y }, heading)), r);
  const { x: sx, y: sy, w: sw, h: sh } = CASTER.slot;
  const deck = outline(CHASSIS, 24) + outline([[sx, sy], [sx + sw, sy], [sx + sw, sy + sh], [sx, sy + sh]], 9);
  const partOf = (id: string): PicPart => picture.parts.find((p) => p.id === id)!;
  // Each wheel with the axle that carries it out from its motor's shaft.
  const wheels = car.motors.map((id, i) => {
    const c = partOf(id).centre;
    const along = (out: number): Point => (heading === "right" ? { x: c.x + WHEEL.fore, y: c.y + out } : { x: c.x + out, y: c.y - WHEEL.fore });
    return { at: along(WHEEL.out[i]), from: along(0) };
  });
  const board = partOf(car.board).centre;
  const eyes = partOf(car.sensor).centre;
  const state = problems.length ? "is-problem" : todos ? "is-todo" : "is-calm";
  const red = palette.wire.power.color;

  return (
    <div className={`car${runs ? " is-driving" : ""}${problems.length ? " is-hurt" : ""}${held ? " is-held" : ""}`} data-car={socket ?? "loose"} data-showing={showing ? "" : undefined}>
      <svg ref={svg} className="car-view" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="group" aria-label={t.label}>
        <g className="car-body">
          <Caster heading={heading} />
          <path className="car-chassis" d={deck} />
          {wheels.map(({ at, from }, i) => (
            <g key={i}>
              <path className="car-axle" d={`M${from.x} ${from.y}L${at.x} ${at.y}`} />
              <Wheel at={at} upright={heading === "up"} side={i ? "right" : "left"} />
            </g>
          ))}
          <g className="car-ping" transform={`translate(${eyes.x} ${eyes.y})${heading === "up" ? " rotate(-90)" : ""}`} aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <path key={i} d="M14 -17A26 26 0 0 1 14 17" style={{ animationDelay: `${i * 0.4}s` }} />
            ))}
          </g>
          <g aria-hidden="true">
            <Still picture={picture} design={car.loose} lang={lang} palette={palette} />
          </g>
          {[...marked].map((id) => {
            const r = partOf(id).body;
            return <rect key={id} className="car-mark" x={r.x - 2.5} y={r.y - 2.5} width={r.w + 5} height={r.h + 5} rx={4} />;
          })}
          {flows &&
            picture.wires.map((w) => {
              const flow = flows.get(w.id);
              return flow ? <path key={w.id} className={`car-flow is-${flow}`} transform={`scale(${1 / K})`} d={pathOf(w.points.map((p) => ({ x: p.x * K, y: p.y * K })), 9)} /> : null;
            })}

          {/* The two pins' names, pulled out of the row so they can be read and pressed. The button
              is the name alone, so its middle is where a press lands on it. */}
          <g className="car-leaders" aria-hidden="true">
            {SOCKETS.map((id) => {
              const { at, name } = spots.pins[id];
              return (
                <g key={id}>
                  <path className="car-socket-line" d={`M${at.x} ${at.y}L${name.x} ${name.y}`} />
                  <circle className="car-socket-pin" cx={at.x} cy={at.y} r={1.9} />
                </g>
              );
            })}
          </g>
          {SOCKETS.map((id) => {
            const { name } = spots.pins[id];
            const on = socket === id;
            return (
              <g
                key={id}
                className={`car-socket${on ? " is-on" : ""}${target === id ? " is-near" : ""}`}
                data-socket={id}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                aria-label={t.plugInto(PRINTED[id])}
                onClick={() => choose(id)}
                onKeyDown={(e) => onKey(e, id)}
              >
                <rect x={name.x - 13} y={name.y - 8} width={26} height={16} rx={5} />
                <text x={name.x} y={name.y + 3.1}>{PRINTED[id]}</text>
              </g>
            );
          })}

          <g className="car-lead" aria-hidden="true">
            {problems.length > 0 && <path className="car-lead-warn" d={lead} />}
            <path d={lead} stroke="#000000" strokeOpacity={0.16} strokeWidth={1.2} transform="translate(0.6 0.9)" />
            <path d={lead} stroke={mix(red, "#000000", 0.42)} strokeWidth={1.7} />
            <path d={lead} stroke={red} strokeWidth={1.25} />
            {runs && <path className="car-flow is-forward" transform={`scale(${1 / K})`} d={lead.replace(/-?[\d.]+(?:e-?\d+)?/g, (n) => String(Number(n) * K))} />}
          </g>
          <g className="car-plug" transform={`translate(${end.x} ${end.y})`} onPointerDown={take} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} data-plug="" aria-hidden="true">
            <circle className="car-plug-hit" r={13} />
            <circle className="car-plug-ring" r={7} />
            <rect className="car-plug-end" x={-2.6} y={-2.6} width={5.2} height={5.2} rx={1.2} />
            <circle r={1.3} fill={red} />
          </g>

          <g className="car-smoke" transform={`translate(${board.x} ${board.y})`} aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <circle key={i} cx={(i % 3) * 13 - 15} cy={(i % 2) * 8 - 4} r={8 + (i % 3) * 3} style={{ animationDelay: `${i * 0.28}s` }} />
            ))}
          </g>
        </g>
      </svg>
      <div className="car-says" aria-live={showing ? "off" : "polite"} data-readout="">
        <span className={`warn-badge ${state}`} data-badge="">{ui.warnings.badge(problems.length, todos)}</span>
        {problems.length > 0 ? (
          problems.map((w) => (
            <p key={w.id} className="car-warning" data-rule={w.rule}>
              <strong>{w.what}</strong> {w.fix}
            </p>
          ))
        ) : (
          <p className="car-hint">{showing ? "" : runs ? t.tryWrong : t.drag}</p>
        )}
      </div>
    </div>
  );
}
