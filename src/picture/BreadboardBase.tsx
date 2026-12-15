// The breadboard under the parts in the Picture view (R187), and the marks
// over them: a strip that joins pins the design keeps apart, and a pin whose
// strip had no free hole for its jumper. Fixed colours (finishes.ts), the same
// on screen and in an export.

import { BOARD, COLUMNS, holeAt, PITCH, RAILS, railHoles, ROW_NAMES } from "./breadboard";
import { BREAD } from "./finishes";
import type { Bread, PicPart } from "./model";

const r2 = (v: number) => Math.round(v * 100) / 100;
const HOLE = 1.05;

/** Every hole as one path: a small square each. */
function holesPath(): string {
  const at = [...Array.from({ length: COLUMNS }, (_, c) => Array.from({ length: 10 }, (_, row) => holeAt({ col: c + 1, row }))).flat(), ...railHoles()];
  const h = HOLE / 2;
  return at.map((p) => `M${r2(p.x - h)} ${r2(p.y - h)}h${HOLE}v${HOLE}h${-HOLE}z`).join("");
}
const HOLES_D = holesPath();

export function BreadboardBase() {
  const b = BOARD, P = PITCH;
  const ends = [b.x + 1.1 * P, b.x + b.w - 1.1 * P];
  const lastX = (COLUMNS - 1) * P;
  return (
    <g data-breadboard="" pointerEvents="none">
      <rect x={r2(b.x + 0.6)} y={r2(b.y + 1)} width={r2(b.w)} height={r2(b.h)} rx={2} fill="#000000" opacity={0.16} />
      <rect x={r2(b.x)} y={r2(b.y)} width={r2(b.w)} height={r2(b.h)} rx={2} fill={BREAD.body} stroke={BREAD.edge} strokeWidth={0.4} />
      {/* The gap between e and f. */}
      <rect x={r2(b.x + 1.5)} y={r2(5.5 * P - 0.9)} width={r2(b.w - 3)} height={1.8} rx={0.6} fill={BREAD.groove} />
      {RAILS.map((r) => (
        <line key={r.y} x1={r2(holeAt({ col: 1, row: 0 }).x)} x2={r2(lastX)} y1={r2(r.y * P + (r.y < 0 === (r.sign === "-") ? -1.3 : 1.3))}
          y2={r2(r.y * P + (r.y < 0 === (r.sign === "-") ? -1.3 : 1.3))} stroke={r.sign === "+" ? BREAD.plus : BREAD.minus} strokeWidth={0.35} />
      ))}
      {RAILS.map((r) => ends.map((x, i) => (
        <text key={`${r.y}${i}`} x={r2(x)} y={r2(r.y * P + 0.9)} fontSize={2.4} textAnchor="middle" fontWeight={700} fill={r.sign === "+" ? BREAD.plus : BREAD.minus}>
          {r.sign === "+" ? "+" : "−"}
        </text>
      )))}
      <path d={HOLES_D} fill={BREAD.hole} />
      {[...ROW_NAMES].map((name, row) => ends.map((x, i) => (
        <text key={`${name}${i}`} x={r2(x)} y={r2(holeAt({ col: 1, row }).y + 0.6)} fontSize={1.7} textAnchor="middle" fill={BREAD.text}>
          {name}
        </text>
      )))}
      {Array.from({ length: COLUMNS }, (_, c) => c + 1).filter((c) => c === 1 || c % 5 === 0).map((c) =>
        [-1.3, 12.6].map((y) => (
          <text key={`${c}${y}`} x={r2((c - 1) * P)} y={r2(y * P + 0.6)} fontSize={1.6} textAnchor="middle" fill={BREAD.text}>
            {c}
          </text>
        )),
      )}
    </g>
  );
}

/** Over everything: what the breadboard does that the design doesn't say. */
export function BreadboardMarks({ bread, parts }: { bread: Bread; parts: PicPart[] }) {
  const pinAt = (part: string, pin: string) => parts.find((p) => p.id === part)?.pins.find((q) => q.pin === pin)?.at;
  return (
    <g pointerEvents="none">
      {bread.joins.map((j) => (
        <g key={j.strip} data-breadboard-join={j.strip}>
          <rect x={r2(j.rect.x)} y={r2(j.rect.y)} width={r2(j.rect.w)} height={r2(j.rect.h)} rx={1} fill={BREAD.join} fillOpacity={0.16} stroke={BREAD.join} strokeWidth={0.45} />
          {j.pins.map((q) => {
            const at = pinAt(q.part, q.pin);
            return at && <circle key={`${q.part}:${q.pin}`} cx={r2(at.x)} cy={r2(at.y)} r={1.25} fill="none" stroke={BREAD.join} strokeWidth={0.45} />;
          })}
        </g>
      ))}
      {bread.crowded.map((q) => {
        const at = pinAt(q.part, q.pin);
        return at && <circle key={`${q.part}:${q.pin}`} data-breadboard-crowded="" cx={r2(at.x)} cy={r2(at.y)} r={1.5} fill="none" stroke={BREAD.join} strokeWidth={0.35} strokeDasharray="0.6 0.5" />;
      })}
    </g>
  );
}
