// The console's view of the diagram: one small badge above each simulated
// part, drawn from its SimVisual (a servo horn at its angle, a spinning
// wheel, a relay contact, OLED text, a colour screen's picture, a LiDAR sweep, sonar rings, a pressed
// button cap, a tilted IMU bar). Screen only: Diagram renders it when the
// console is open, exports never do. Pointer-events off, aria-hidden: the
// console panel carries the same state in words.

import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import type { Design } from "../design/types";
import { cellsText } from "../sim/devices/digitsMath";
import { pixel } from "../sim/scene";
import type { CameraFrame, SimVisual } from "../sim/types";
import { BADGE_SAMPLES, screenBadge } from "../sim/screenPicture";
import { partBox } from "./layout";
import { LIGHT, type Palette } from "./palette";
import { BEAT_S, glowColor, spinSeconds } from "./glow";

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const W = 52; // the badge's width; the OLED's is wider
const H = 26;
const RISE = 10; // the gap between the badge and the part's top edge
const THUMB_W = 48; // the camera's thumbnail, in cells
const THUMB_H = 32;
const PIXELS_SHOWN = 16; // the most LEDs of a strip the badge draws
const PIXEL_PITCH = 6; // one LED square and its gap
const HDMI_LINES_SHOWN = 3; // the most of an HDMI display's lines the badge draws
// The test picture's bars, left to right: white, yellow, cyan, green, magenta, red, blue.
const HDMI_BARS = ["#C0C0C0", "#C0C000", "#00C0C0", "#00C000", "#C000C0", "#C00000", "#0000C0"];

type Props = { design: Design; visuals: ReadonlyMap<string, SimVisual>; palette?: Palette };

const fmt = (n: number, digits = 0) => n.toFixed(digits);

/**
 * The camera's thumbnail: the scene sampled at 48 x 32 (no per-pixel noise),
 * each row's equal neighbours merged into one rect so it stays a few dozen
 * shapes.
 */
function Thumbnail({ frame, x, y }: { frame: CameraFrame; x: number; y: number }) {
  const rects: ReactElement[] = [];
  for (let j = 0; j < THUMB_H; j++) {
    let start = 0;
    let run = "";
    for (let i = 0; i <= THUMB_W; i++) {
      const [r, g, b] = i < THUMB_W
        ? pixel(frame, Math.floor(((i + 0.5) / THUMB_W) * frame.width), Math.floor(((j + 0.5) / THUMB_H) * frame.height), false)
        : [0, 0, 0];
      // Colours are quantised to 8 levels a channel, which merges the sky's gradient into bands.
      // Rounded to the nearest level (0, 36, … 255), so white stays white and nothing darkens.
      const q = (c: number) => Math.round(Math.round((c / 255) * 7) * (255 / 7));
      const colour = i < THUMB_W ? `rgb(${q(r)},${q(g)},${q(b)})` : "";
      if (colour !== run) {
        if (run) rects.push(<rect key={`${j}-${start}`} x={x + start} y={y + j} width={i - start} height={1.02} fill={run} />);
        start = i;
        run = colour;
      }
    }
  }
  return <g data-sim-thumb="">{rects}</g>;
}

/**
 * The segments of one digit in a box 0..1 across and 0..2 down, as line
 * segments [x1, y1, x2, y2]: the seven (bit 0 a to bit 6 g) and the fourteen
 * of Adafruit's alphanumeric digits (bit 0 a to 5 f, 6 g1, 7 g2, 8 h, 9 j, 10 k,
 * 11 l, 12 m, 13 n).
 */
const SEGMENT_LINES: Record<7 | 14, [number, number, number, number][]> = {
  7: [[0.1, 0, 0.9, 0], [1, 0.1, 1, 0.9], [1, 1.1, 1, 1.9], [0.1, 2, 0.9, 2], [0, 1.1, 0, 1.9], [0, 0.1, 0, 0.9], [0.1, 1, 0.9, 1]],
  14: [
    [0.1, 0, 0.9, 0], [1, 0.1, 1, 0.9], [1, 1.1, 1, 1.9], [0.1, 2, 0.9, 2], [0, 1.1, 0, 1.9], [0, 0.1, 0, 0.9], [0.05, 1, 0.45, 1], [0.55, 1, 0.95, 1],
    [0.1, 0.1, 0.42, 0.9], [0.5, 0.1, 0.5, 0.9], [0.9, 0.1, 0.58, 0.9], [0.58, 1.1, 0.9, 1.9], [0.5, 1.1, 0.5, 1.9], [0.42, 1.1, 0.1, 1.9],
  ],
};

/** A segment display's digits, leftmost first, lit segments in the part's glow colour and unlit ones faint; the brightness is the lit ones' opacity. */
function Digits({ cells, segments, level, color }: { cells: number[]; segments: 7 | 14; level: number; color: string }) {
  const pitch = Math.min(12, 86 / Math.max(1, cells.length));
  const w = pitch * 0.62;
  const h = w * 1.7;
  const x0 = -(cells.length * pitch) / 2 + (pitch - w) / 2;
  const point = segments === 7 ? 7 : 14;
  return (
    <g data-sim-digits={cellsText(cells, segments)}>
      {cells.map((cell, i) => (
        <g key={i} transform={`translate(${x0 + i * pitch} ${-h / 2}) scale(${w} ${h / 2})`}>
          {SEGMENT_LINES[segments].map(([a, b, c, d], bit) => {
            const lit = ((cell >> bit) & 1) === 1 && level > 0;
            return <line key={bit} x1={a} y1={b} x2={c} y2={d} stroke={lit ? color : "#3A4354"} strokeOpacity={lit ? 0.35 + 0.65 * level : 0.5} strokeWidth={0.16} strokeLinecap="round" />;
          })}
          {((cell >> point) & 1) === 1 && level > 0 ? <circle cx={1.25} cy={2} r={0.14} fill={color} fillOpacity={0.35 + 0.65 * level} /> : null}
        </g>
      ))}
    </g>
  );
}

/** One badge's drawing, in badge-local coordinates: origin at the badge's centre. */
function Glyph({ v, color, C }: { v: SimVisual; color: string; C: Palette }) {
  const text = (s: string, x = 8) => (
    <text x={x} y={4} fontSize={10} fontFamily={MONO} fill={C.text} textAnchor="start">{s}</text>
  );
  switch (v.kind) {
    case "servo":
      return (
        <>
          <circle cx={-14} cy={0} r={9} fill="none" stroke={color} strokeWidth={1.5} />
          <g className="sim-turn" style={{ transform: `rotate(${v.angle - 90}deg)`, transformOrigin: "-14px 0px" } as CSSProperties}>
            <line x1={-14} y1={0} x2={-14} y2={-12} stroke={color} strokeWidth={2.5} strokeLinecap="round" />
          </g>
          <circle cx={-14} cy={0} r={1.6} fill={color} />
          {text(`${fmt(v.angle)}°`, -2)}
        </>
      );
    case "motor": {
      const speed = Math.abs(v.speed);
      // The same turn as the part's own icon (glow.ts), in steps of a tenth, so a wavering speed never restarts it.
      const style: CSSProperties | undefined = speed > 0.01
        ? { animationDuration: `${spinSeconds(v.speed)}s`, animationDirection: v.speed < 0 ? "reverse" : "normal", transformOrigin: "-14px 0px" }
        : undefined;
      return (
        <>
          <g className={speed > 0.01 ? "sim-spin" : undefined} style={style} data-sim-speed={fmt(v.speed, 2)}>
            <circle cx={-14} cy={0} r={9} fill="none" stroke={color} strokeWidth={1.5} />
            <line x1={-14} y1={-9} x2={-14} y2={9} stroke={color} strokeWidth={1.5} />
            <line x1={-23} y1={0} x2={-5} y2={0} stroke={color} strokeWidth={1.5} />
          </g>
          {text(speed > 0.01 ? `${v.speed < 0 ? "−" : ""}${fmt(speed * 100)}%` : "0%", -2)}
        </>
      );
    }
    case "stepper":
      return (
        <>
          <circle cx={-14} cy={0} r={9} fill="none" stroke={color} strokeWidth={1.5} />
          <g className="sim-turn" style={{ transform: `rotate(${v.angle}deg)`, transformOrigin: "-14px 0px" } as CSSProperties}>
            <circle cx={-14} cy={-6} r={2} fill={color} />
          </g>
          {text(`${fmt(((v.angle % 360) + 360) % 360)}°`, -2)}
        </>
      );
    case "relay":
      return (
        <>
          <line x1={-22} y1={4} x2={-14} y2={4} stroke={color} strokeWidth={2} strokeLinecap="round" />
          <line className="sim-turn" x1={-14} y1={4} x2={-5} y2={v.on ? 4 : -4} stroke={color} strokeWidth={2} strokeLinecap="round" />
          <line x1={-5} y1={4} x2={2} y2={4} stroke={color} strokeWidth={2} strokeLinecap="round" />
          <circle cx={14} cy={0} r={5} fill={v.on ? color : "none"} stroke={color} strokeWidth={1.5} />
        </>
      );
    case "oled":
      return (
        <>
          {/* A smaller screen (R197) draws its own size: 6 px a character, 8 px a row; the 128x64's 16 x 4 is the default. */}
          <rect x={-3 * (v.columns ?? 16)} y={-4 * (v.rows ?? 4) - 1} width={6 * (v.columns ?? 16)} height={8 * (v.rows ?? 4) + 2} rx={3} fill="#0B1220" stroke={color} strokeWidth={1} />
          {v.lines.slice(0, v.rows ?? 4).map((line, i) => (
            <text key={i} x={-3 * (v.columns ?? 16) + 4} y={-4 * (v.rows ?? 4) + 7 + i * 8} fontSize={6.5} fontFamily={MONO} fill="#CFE8FF">{line.slice(0, v.columns ?? 16)}</text>
          ))}
        </>
      );
    case "hdmi": {
      // An HDMI display (R201): colour bars standing in for the board's picture (a browser has none of it),
      // the lines the code sent over them, and the panel's size. Never the board's desktop.
      const shown = v.lines.slice(0, HDMI_LINES_SHOWN);
      return (
        <g data-sim-hdmi={`${v.width}x${v.height}`} data-sim-lines={v.lines.length}>
          <rect x={-48} y={-21} width={96} height={42} rx={3} fill="#0B1220" stroke={color} strokeWidth={1} />
          {HDMI_BARS.map((c, i) => (
            <rect key={c} x={-46 + i * (92 / HDMI_BARS.length)} y={-19} width={92 / HDMI_BARS.length} height={30} fill={c} fillOpacity={shown.length ? 0.35 : 0.8} />
          ))}
          {shown.map((line, i) => (
            <text key={i} x={-44} y={-11 + i * 8} fontSize={6.5} fontFamily={MONO} fill="#FFFFFF">{line.slice(0, 24)}</text>
          ))}
          <text x={0} y={18} fontSize={6} fontFamily={MONO} fill="#CFE8FF" textAnchor="middle">{`HDMI ${v.width}\u00d7${v.height}`}</text>
        </g>
      );
    }
    case "matrix":
      // The 8x8 LEDs as the driver holds them: a lit one red, a dark one a faint dot.
      return (
        <g data-sim-matrix={v.rows.map((r) => r.toString(16).padStart(2, "0")).join("")}>
          <rect x={-19} y={-19} width={38} height={38} rx={3} fill="#0B1220" stroke={color} strokeWidth={1} />
          {v.rows.slice(0, 8).flatMap((row, y) =>
            Array.from({ length: 8 }, (_, x) => {
              const lit = (row >> (7 - x)) & 1;
              return <circle key={`${x},${y}`} cx={-15.75 + x * 4.5} cy={-15.75 + y * 4.5} r={1.6} fill={lit ? "#FF3B30" : "#3A4354"} />;
            }),
          )}
        </g>
      );
    case "digits":
      return (
        <>
          <rect x={-48} y={-17} width={96} height={34} rx={3} fill="#0B1220" stroke={color} strokeWidth={1} />
          <Digits cells={v.cells} segments={v.segments} level={v.level} color={color} />
        </>
      );
    case "epaper": {
      // The picture as the panel holds it, black on paper white, turned on its side; a refresh in progress says so.
      const rows = Math.floor(v.ink.length / v.cols);
      return (
        <g data-sim-epaper={`${v.refreshes}${v.busy ? " busy" : ""}`}>
          <rect x={-52} y={-32} width={104} height={64} rx={3} fill="#0B1220" stroke={color} strokeWidth={1} />
          <rect x={-50} y={-30} width={v.cols * 2} height={rows * 2} fill="#F4F1E8" />
          {v.ink.map((level, i) =>
            level > 0 ? <rect key={i} x={-50 + (i % v.cols) * 2} y={-30 + Math.floor(i / v.cols) * 2} width={2} height={2} fill="#161616" fillOpacity={level} /> : null,
          )}
          <text x={-50} y={29} fontSize={7} fontFamily={MONO} fill="#CFE8FF">{v.busy ? "BUSY" : "ready"}</text>
        </g>
      );
    }
    case "screen": {
      // A colour screen's glass as its memory holds it (R198), sampled small and drawn at half size; dark while the backlight is off or the chip asleep.
      const { url, w, h } = screenBadge(v);
      const [dw, dh] = [w / 2, h / 2];
      return (
        <g data-sim-screen={`${v.width}x${v.height}`} data-sim-light={fmt(v.light * 100)} data-sim-version={v.version}>
          <rect x={-dw / 2 - 2} y={-dh / 2 - 2} width={dw + 4} height={dh + 4} rx={v.round ? dw / 2 + 2 : 3} fill="#0B1220" stroke={color} strokeWidth={1} />
          {v.light > 0 && <image href={url} x={-dw / 2} y={-dh / 2} width={dw} height={dh} preserveAspectRatio="none" style={{ imageRendering: "pixelated" }} />}
        </g>
      );
    }
    case "lidar":
      return (
        <>
          <circle cx={-14} cy={0} r={10} fill="none" stroke={color} strokeWidth={1} strokeDasharray="2 2" />
          <g className={v.sweeping ? "sim-sweep" : undefined} style={{ transformOrigin: "-14px 0px" } as CSSProperties}>
            <path d="M-14 0 L-14 -10 A10 10 0 0 1 -6.9 -7.1 Z" fill={color} fillOpacity={0.45} />
            <line x1={-14} y1={0} x2={-14} y2={-10} stroke={color} strokeWidth={1.5} />
          </g>
          <circle cx={-14} cy={0} r={1.5} fill={color} />
          {text(v.sweeping ? "10 Hz" : "—", -2)}
        </>
      );
    case "sonar":
      return (
        <>
          <circle cx={-18} cy={0} r={2} fill={color} />
          {v.pinging && (
            <>
              <path className="sim-ping" d="M-14 -6 A7 7 0 0 1 -14 6" fill="none" stroke={color} strokeWidth={1.5} style={{ transformOrigin: "-18px 0px" } as CSSProperties} />
              <path className="sim-ping sim-ping-late" d="M-14 -6 A7 7 0 0 1 -14 6" fill="none" stroke={color} strokeWidth={1.5} style={{ transformOrigin: "-18px 0px" } as CSSProperties} />
            </>
          )}
          {text(v.distanceCm === null ? "—" : `${fmt(v.distanceCm)} cm`, -6)}
        </>
      );
    case "button":
      return (
        <>
          <rect x={-22} y={2} width={18} height={6} rx={1.5} fill={C.partBorder} />
          <rect className="sim-turn" x={-19} y={v.pressed ? -1 : -6} width={12} height={7} rx={2} fill={v.pressed ? color : C.partFill} stroke={color} strokeWidth={1.5} />
          <circle cx={14} cy={0} r={5} fill={v.pressed ? color : "none"} stroke={color} strokeWidth={1.5} />
        </>
      );
    case "line":
      return (
        <>
          <rect x={-22} y={-8} width={16} height={16} rx={2} fill={v.dark ? "#1F2937" : "#F8FAFC"} stroke={color} strokeWidth={1.5} />
          <circle cx={-14} cy={0} r={2} fill={v.dark ? "#F8FAFC" : "#1F2937"} />
          <circle cx={14} cy={0} r={5} fill={v.dark ? color : "none"} stroke={color} strokeWidth={1.5} />
        </>
      );
    case "imu":
      return (
        <>
          <g className="sim-turn" style={{ transform: `rotate(${v.roll}deg)`, transformOrigin: "-14px 0px" } as CSSProperties}>
            <rect x={-24} y={-3} width={20} height={6} rx={2} fill="none" stroke={color} strokeWidth={1.5} />
          </g>
          <circle cx={-14} cy={Math.max(-9, Math.min(9, -v.pitch / 10))} r={2} fill={color} />
          {text(`${fmt(v.pitch)}° ${fmt(v.roll)}°`, -2)}
        </>
      );
    case "head": {
      // A head seen from above turns by its yaw; the pitch and roll beside it.
      return (
        <g data-sim-head={`${fmt(v.yaw)} ${fmt(v.pitch)} ${fmt(v.roll)}`}>
          <g className="sim-turn" style={{ transform: `rotate(${v.yaw}deg)`, transformOrigin: "-14px 0px" } as CSSProperties}>
            <circle cx={-14} cy={0} r={7} fill="none" stroke={color} strokeWidth={1.5} />
            <path d="M-14 -7v-4" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
          </g>
          {text(`${fmt(v.yaw)}° ${fmt(v.pitch)}° ${fmt(v.roll)}°`, -4)}
        </g>
      );
    }
    case "climate": {
      // A thermometer whose mercury rises with the temperature (-40..85 °C), and the figures beside it.
      const level = Math.max(0, Math.min(1, (v.celsius + 40) / 125));
      return (
        <>
          <rect x={-22} y={-9} width={5} height={13} rx={2.5} fill="none" stroke={color} strokeWidth={1.3} />
          <circle cx={-19.5} cy={6} r={3.6} fill={color} stroke={color} strokeWidth={1} />
          <rect className="sim-turn" x={-20.5} y={4 - 12 * level} width={2} height={2 + 12 * level} fill={color} data-sim-level={fmt(level * 100)} />
          {text(`${fmt(v.celsius, 1)}° ${fmt(v.humidity)}%`, -11)}
        </>
      );
    }
    case "driver":
      return (
        <>
          {v.channels.slice(0, 2).map((ch, i) => {
            const h = Math.min(1, Math.abs(ch)) * 16;
            return (
              <g key={i}>
                <rect x={-20 + i * 12} y={-8} width={8} height={16} rx={1.5} fill="none" stroke={C.partBorder} strokeWidth={1} />
                <rect className="sim-turn" x={-20 + i * 12} y={8 - h} width={8} height={h} rx={1.5} fill={color} fillOpacity={ch < 0 ? 0.5 : 0.9} />
              </g>
            );
          })}
          {text(v.channels.slice(0, 2).map((c) => `${c < 0 ? "−" : ""}${fmt(Math.abs(c) * 100)}`).join(" "), 6)}
        </>
      );
    case "pwm": {
      // A PWM driver: one thin bar per output (taller the longer it is high, a stub when it is low), and the frequency.
      return (
        <>
          {v.channels.map((ch, i) => {
            const h = ch > 0 ? 4 + 12 * Math.min(1, ch * 10) : 1.5;
            return <rect key={i} className="sim-turn" x={-24 + i * 2.2} y={8 - h} width={1.6} height={h} fill={color} fillOpacity={ch > 0 ? 0.9 : 0.4} />;
          })}
          {text(v.freqHz === null ? "—" : `${fmt(v.freqHz)} Hz`, 14)}
        </>
      );
    }
    case "busServo":
      return (
        <>
          <circle cx={-14} cy={0} r={9} fill="none" stroke={color} strokeWidth={1.5} />
          {/* The horn points up at the servo's centre (position 2048, 180°), as the SG90's does at 90°. */}
          <g className="sim-turn" style={{ transform: `rotate(${v.angle - 180}deg)`, transformOrigin: "-14px 0px" } as CSSProperties}>
            <line x1={-14} y1={0} x2={-14} y2={-12} stroke={color} strokeWidth={2.5} strokeLinecap="round" />
          </g>
          <circle cx={-14} cy={0} r={1.6} fill={color} />
          {text(`#${v.id} ${fmt(v.angle)}°`, -2)}
        </>
      );
    case "bluetooth":
      return (
        <>
          <path d="M-20 -5 L-10 5 L-15 9 L-15 -9 L-10 -5 L-20 5" fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={-3} cy={-6} r={2.5} fill={v.paired ? color : "none"} stroke={color} strokeWidth={1.2} data-sim-paired={v.paired ? "yes" : "no"} />
          <text x={2} y={-3} fontSize={7} fontFamily={MONO} fill={C.text}>{v.paired ? "paired" : "—"}</text>
          <text x={-4} y={8} fontSize={7} fontFamily={MONO} fill={C.text}>{`> ${v.toPhone.slice(0, 9)}`}</text>
          <text x={-4} y={16} fontSize={7} fontFamily={MONO} fill={C.text}>{`< ${v.fromPhone.slice(0, 9)}`}</text>
        </>
      );
    case "camera":
      return (
        <>
          <rect x={-24.5} y={-22.5} width={THUMB_W + 1} height={THUMB_H + 1} fill="none" stroke={color} strokeWidth={1} />
          <Thumbnail frame={v.frame} x={-24} y={-22} />
          <text x={-24} y={20} fontSize={7} fontFamily={MONO} fill={C.text}>{`#${v.frame.counter} ${v.frame.light}%`}</text>
        </>
      );
    case "power": {
      const level = v.charge === null ? null : Math.max(0, Math.min(100, v.charge)) / 100;
      return (
        <>
          <rect x={-24} y={-9} width={10} height={18} rx={1.5} fill="none" stroke={color} strokeWidth={1.2} />
          {level !== null && <rect className="sim-turn" x={-22.5} y={7.5 - 15 * level} width={7} height={15 * level} fill={color} fillOpacity={0.8} data-sim-charge={fmt(v.charge ?? 0)} />}
          <text x={-10} y={-1} fontSize={9} fontFamily={MONO} fill={C.text}>{`${fmt(v.volts, 1)} V`}</text>
          <text x={-10} y={9} fontSize={8} fontFamily={MONO} fill={C.text}>{`${fmt(v.amps, 2)} A`}</text>
        </>
      );
    }
    case "led": {
      // A lamp whose fill follows the brightness the code set, and its word: on, off or the percentage.
      const b = Math.max(0, Math.min(1, v.brightness));
      return (
        <>
          <circle cx={-14} cy={0} r={7} fill="none" stroke={color} strokeWidth={1.5} />
          <circle className="sim-turn" cx={-14} cy={0} r={5.5} fill={color} fillOpacity={b} data-sim-brightness={fmt(b * 100)} />
          {text(b <= 0 ? "off" : b >= 1 ? "on" : `${Math.max(1, Math.min(99, Math.round(b * 100)))}%`, -2)}
        </>
      );
    }
    case "buzzer":
      // A speaker with sound arcs while a square wave drives it (the arcs ripple as the sonar's rings do), and its frequency. No audio is played.
      return (
        <>
          <path d="M-24 -3 L-20 -3 L-15 -8 L-15 8 L-20 3 L-24 3 Z" fill={v.hz === null ? "none" : color} fillOpacity={0.5} stroke={color} strokeWidth={1.3} strokeLinejoin="round" />
          {v.hz !== null && (
            <>
              <path className="sim-ping" d="M-12 -4 A5 5 0 0 1 -12 4" fill="none" stroke={color} strokeWidth={1.5} style={{ transformOrigin: "-15px 0px" } as CSSProperties} />
              <path className="sim-ping sim-ping-late" d="M-12 -4 A5 5 0 0 1 -12 4" fill="none" stroke={color} strokeWidth={1.5} style={{ transformOrigin: "-15px 0px" } as CSSProperties} />
            </>
          )}
          {text(v.hz === null ? "—" : `${fmt(v.hz)} Hz`, -2)}
        </>
      );
    case "pixels": {
      // One small square per LED in the colour the code set, the first 16, centred in the badge; "+N" says how many more there are.
      const shown = v.colours.slice(0, PIXELS_SHOWN);
      const more = v.colours.length - shown.length;
      const left = (-shown.length * PIXEL_PITCH) / 2;
      return (
        <>
          {shown.map((c, i) => (
            <rect key={i} x={left + i * PIXEL_PITCH + 0.5} y={-9} width={PIXEL_PITCH - 1} height={9} rx={1} fill={`rgb(${c[0]},${c[1]},${c[2]})`} stroke={C.partBorder} strokeWidth={0.6} data-sim-pixel="" />
          ))}
          {more > 0 && <text x={0} y={10} fontSize={8} fontFamily={MONO} fill={C.text} textAnchor="middle">{`+${more}`}</text>}
        </>
      );
    }
    case "lux":
      // A light sensor: the sun over its window, and the lux it sees.
      return (
        <g data-sim-lux={fmt(v.lux)}>
          <rect x={-23} y={-1} width={10} height={6} rx={1.5} fill="none" stroke={color} strokeWidth={1.5} />
          <circle cx={-18} cy={-6} r={1.8} fill={color} />
          <path d="M-18 -10v1M-22 -8l.8.8M-14 -8l-.8.8" stroke={color} strokeWidth={1.1} strokeLinecap="round" fill="none" />
          {text(`${fmt(v.lux)} lx`, -8)}
        </g>
      );
    case "clock": {
      // A clock face, and the date and the time the chip holds, one above the other.
      const [day, time] = v.text.split(" ");
      return (
        <g data-sim-clock={v.text}>
          <circle cx={-33} cy={0} r={7.5} fill="none" stroke={color} strokeWidth={1.5} />
          <path d="M-33 -4v4l3 2" stroke={color} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <text x={-22} y={-2} fontSize={9} fontFamily={MONO} fill={C.text} textAnchor="start">{day}</text>
          <text x={-22} y={9} fontSize={9} fontFamily={MONO} fill={C.text} textAnchor="start">{time}</text>
        </g>
      );
    }
    case "tof":
      // A ranger: its eye, a dashed beam out of it, and the distance it last measured in mm.
      return (
        <>
          <rect x={-23} y={-5} width={6} height={10} rx={1.5} fill="none" stroke={color} strokeWidth={1.5} />
          <line x1={-15} y1={0} x2={-8} y2={0} stroke={color} strokeWidth={1.5} strokeDasharray="2 2" />
          <g data-sim-mm={v.distanceMm === null ? "none" : fmt(v.distanceMm)}>{text(v.distanceMm === null ? "—" : `${fmt(v.distanceMm)} mm`, -4)}</g>
        </>
      );
    case "motion":
      // A PIR dome; arcs ripple out of it while it sees motion (the sonar's rings; still with reduced motion).
      return (
        <g data-sim-motion={v.detected ? "yes" : "no"}>
          <path d="M-24 5 A8 8 0 0 1 -8 5 Z" fill={v.detected ? color : "none"} fillOpacity={0.45} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
          {v.detected && (
            <>
              <path className="sim-ping" d="M-5 -2 A7 7 0 0 1 -5 8" fill="none" stroke={color} strokeWidth={1.5} style={{ transformOrigin: "-8px 3px" } as CSSProperties} />
              <path className="sim-ping sim-ping-late" d="M-5 -2 A7 7 0 0 1 -5 8" fill="none" stroke={color} strokeWidth={1.5} style={{ transformOrigin: "-8px 3px" } as CSSProperties} />
            </>
          )}
          {text(v.detected ? "motion" : "still", 2)}
        </g>
      );
    case "gps":
      // A map pin (dashed without a fix) and the position in degrees to two decimals, or "no fix".
      return (
        <g data-sim-fix={v.fix ? "yes" : "no"}>
          <circle cx={-18} cy={-2} r={4} fill="none" stroke={color} strokeWidth={1.5} strokeDasharray={v.fix ? undefined : "2 2"} />
          <path d="M-18 2 L-18 8" stroke={color} strokeWidth={1.5} strokeLinecap="round" />
          {text(v.fix ? `${fmt(v.lat, 2)} ${fmt(v.lon, 2)}` : "no fix", -10)}
        </g>
      );
    case "stick": {
      // A thumb stick in its well: the cap sits where the axes say (up is positive), and fills while it is pressed down.
      const dx = (Math.max(-100, Math.min(100, v.x)) / 100) * 5;
      const dy = (-Math.max(-100, Math.min(100, v.y)) / 100) * 5;
      return (
        <>
          <circle cx={-14} cy={0} r={9} fill="none" stroke={color} strokeWidth={1.5} />
          <g className="sim-turn" style={{ transform: `translate(${dx}px, ${dy}px)` } as CSSProperties} data-sim-stick={`${fmt(v.x)},${fmt(v.y)}`}>
            <circle cx={-14} cy={0} r={3.4} fill={v.pressed ? color : C.partFill} stroke={color} strokeWidth={1.5} data-sim-pressed={v.pressed ? "yes" : "no"} />
          </g>
          {text(`${fmt(v.x)} ${fmt(v.y)}`, -2)}
        </>
      );
    }
    case "knob": {
      // A potentiometer's dial: the pointer sweeps 270 degrees over the travel.
      const turn = Math.max(0, Math.min(100, v.turn));
      return (
        <>
          <circle cx={-14} cy={0} r={9} fill="none" stroke={color} strokeWidth={1.5} />
          <g className="sim-turn" style={{ transform: `rotate(${-135 + 2.7 * turn}deg)`, transformOrigin: "-14px 0px" } as CSSProperties} data-sim-turn={fmt(turn)}>
            <line x1={-14} y1={0} x2={-14} y2={-8} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
          </g>
          <circle cx={-14} cy={0} r={1.6} fill={color} />
          {text(`${fmt(turn)}%`, -2)}
        </>
      );
    }
    case "gauge": {
      // An analog sensor's scene as a level in a tube: a sun over it for light, a drop for moisture.
      const pct = Math.max(0, Math.min(100, v.percent));
      const h = (16 * pct) / 100;
      return (
        <g data-sim-gauge={v.what} data-sim-percent={fmt(pct)}>
          <rect x={-22} y={-9} width={8} height={18} rx={2} fill="none" stroke={color} strokeWidth={1.5} />
          <rect className="sim-turn" x={-21} y={8 - h} width={6} height={h} rx={1} fill={color} fillOpacity={0.6} />
          {v.what === "light" ? (
            <>
              <circle cx={-6} cy={0} r={2.6} fill={color} />
              <path d="M-6 -6v1.6M-6 4.4V6M-12 0h1.6M-1.6 0H0M-10.2 -4.2l1.1 1.1M-2.9 3.1l1.1 1.1M-10.2 4.2l1.1 -1.1M-2.9 -3.1l1.1 -1.1" stroke={color} strokeWidth={1.2} strokeLinecap="round" fill="none" />
            </>
          ) : (
            <path d="M-6 -6c2.4 3 3.6 4.9 3.6 6.6a3.6 3.6 0 0 1 -7.2 0C-9.6 -1.1 -8.4 -3 -6 -6Z" fill={color} fillOpacity={0.45} stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
          )}
          {text(`${fmt(pct)}%`, 4)}
        </g>
      );
    }
    case "obstacle":
      // The sensor's eye, its beam, and a wall the beam meets while something is in range.
      return (
        <g data-sim-obstacle={v.seen ? "yes" : "no"}>
          <rect x={-23} y={-5} width={6} height={10} rx={1.5} fill="none" stroke={color} strokeWidth={1.5} />
          <line x1={-15} y1={0} x2={v.seen ? -4 : 6} y2={0} stroke={color} strokeWidth={1.5} strokeDasharray="2 2" />
          {v.seen && <line x1={-2} y1={-8} x2={-2} y2={8} stroke={color} strokeWidth={2.5} strokeLinecap="round" />}
          <circle cx={14} cy={0} r={5} fill={v.seen ? color : "none"} stroke={color} strokeWidth={1.5} />
        </g>
      );
    case "encoder":
      // An endless knob with a notch that moves a detent at a time (15 degrees each), a centre that fills when it is pressed, and the detent count.
      return (
        <>
          <circle cx={-14} cy={0} r={9} fill="none" stroke={color} strokeWidth={1.5} strokeDasharray="2 2" />
          <g className="sim-turn" style={{ transform: `rotate(${(v.position % 24) * 15}deg)`, transformOrigin: "-14px 0px" } as CSSProperties} data-sim-position={fmt(v.position)}>
            <line x1={-14} y1={-4} x2={-14} y2={-9} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
          </g>
          <circle cx={-14} cy={0} r={3} fill={v.pressed ? color : "none"} stroke={color} strokeWidth={1.2} data-sim-pressed={v.pressed ? "yes" : "no"} />
          {text(fmt(v.position), -2)}
        </>
      );
    case "none":
      return null;
  }
}

/**
 * The badge's width, for its longest text at 6 px a character: the OLED's 16
 * characters, a driver's "−100 −100", a sonar's "400 cm", a motor's "−100%", a weather sensor's "−40.0° 100%",
 * a PWM driver's sixteen bars and "1526 Hz", a buzzer's "20000 Hz", a strip's first sixteen LEDs.
 */
const widthOf = (v: SimVisual): number => {
  switch (v.kind) {
    case "oled":
    case "hdmi":
    case "gps": // "-90.00 -180.00" is 14 characters
      return 104;
    case "matrix":
      return 48;
    case "digits":
      return 104;
    case "epaper":
      return 112;
    case "screen": // its picture, BADGE_SAMPLES / 2 on its longest side
      return BADGE_SAMPLES / 2 + 10;
    case "pixels":
      return Math.max(W, Math.min(v.colours.length, PIXELS_SHOWN) * PIXEL_PITCH + 16);
    case "driver":
      return 94;
    case "clock": // "2026-11-23" beside the face
      return 92;
    case "head": // "-180° -90° -180°" beside the head
      return 112;
    case "climate":
    case "lux": // "10000 lx"
    case "pwm":
      return 90;
    case "stick": // "-100 -100"
      return 84;
    case "imu":
    case "busServo":
    case "power":
    case "bluetooth":
    case "buzzer":
      return 78;
    case "tof": // "2200 mm"
      return 70;
    case "motion": // "motion"
    case "encoder": // "-1000"
    case "gauge": // "100%"
      return 66;
    case "camera":
      return THUMB_W + 8;
    case "sonar":
    case "motor":
    case "lidar":
      return 62;
    default:
      return W;
  }
};
/** The badge's height: the camera's thumbnail and the Bluetooth lines need more than a one-line badge. */
const heightOf = (v: SimVisual) =>
  v.kind === "camera" ? THUMB_H + 16 : v.kind === "bluetooth" ? 34 : v.kind === "matrix" || v.kind === "hdmi" ? 42 : v.kind === "digits" ? 42 : v.kind === "epaper" ? 74 : v.kind === "screen" ? BADGE_SAMPLES / 2 + 6 : H;

/** How long a sonar's rings stay after its last ping: one beat, so a sensor read every few tenths ripples steadily instead of flickering. */
export const PING_HOLD_MS = BEAT_S * 1000;

/**
 * The sonars that pinged within the last beat (R195). A ping lasts a few
 * hundredths of a second, so a sampled `pinging` comes and goes between ticks;
 * held for a beat, the rings ripple on at their own pace while the sensor is
 * read, and go once it isn't.
 */
function usePingsHeld(visuals: ReadonlyMap<string, SimVisual>): ReadonlySet<string> {
  const last = useRef(new Map<string, number>());
  const [, wake] = useState(0);
  const now = performance.now();
  for (const [id, v] of visuals) if (v.kind === "sonar" && v.pinging) last.current.set(id, now);
  const held = new Set<string>();
  let next = Infinity;
  for (const [id, at] of last.current) {
    const left = at + PING_HOLD_MS - now;
    if (left > 0 && visuals.get(id)?.kind === "sonar") {
      held.add(id);
      next = Math.min(next, left);
    } else last.current.delete(id);
  }
  // Draw again once the oldest hold runs out, even if no new state arrives.
  useEffect(() => {
    if (next === Infinity) return;
    const timer = window.setTimeout(() => wake((n) => n + 1), next + 20);
    return () => window.clearTimeout(timer);
  });
  return held;
}

export function SimLayer({ design, visuals, palette: C = LIGHT }: Props) {
  const pinging = usePingsHeld(visuals);
  return (
    <g data-layer="sim" pointerEvents="none" aria-hidden="true">
      {design.parts.map((p) => {
        const seen = visuals.get(p.id);
        if (!seen || seen.kind === "none" || seen.kind === "board") return null;
        const v: SimVisual = seen.kind === "sonar" && pinging.has(p.id) ? { ...seen, pinging: true } : seen;
        const { width } = partBox(p);
        const bw = widthOf(v);
        const bh = heightOf(v);
        const color = glowColor(p.type, C);
        return (
          <g key={p.id} data-sim={p.id} data-sim-kind={v.kind} transform={`translate(${p.x + width / 2} ${p.y - RISE - bh / 2})`}>
            <rect x={-bw / 2} y={-bh / 2 - 2} width={bw} height={bh + 4} rx={6} fill={C.labelPill} fillOpacity={0.88} stroke={color} strokeOpacity={0.6} strokeWidth={1} />
            <g transform={v.kind === "oled" || v.kind === "hdmi" || v.kind === "camera" || v.kind === "pixels" || v.kind === "matrix" || v.kind === "digits" || v.kind === "epaper" || v.kind === "screen" ? "" : `translate(${-bw / 2 + 26} 0)`}>
              <Glyph v={v} color={color} C={C} />
            </g>
          </g>
        );
      })}
    </g>
  );
}
