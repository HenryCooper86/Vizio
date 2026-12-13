// The Picture view's drawing (R182): the parts from above at one scale, their
// names, the jumper wires on their pins, the cables, and each part's terminal
// strip. Pure, like the diagram's PartBox: the screen draws it in the theme's
// palette, and the exports render it with renderToStaticMarkup in LIGHT on
// white. The parts' own colours never change (finishes.ts).

import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PICTURE } from "../i18n/picture";
import { cableShape } from "../ui/CableView";
import type { Palette } from "../ui/palette";
import { FONT } from "../ui/PartBox";
import { PartPicture } from "./PartPicture";
import { SIZES, type PicPart, type Picture, type Point } from "./model";

const r2 = (v: number) => Math.round(v * 100) / 100;
const curve = (p: [Point, Point, Point, Point]) =>
  `M${r2(p[0].x)} ${r2(p[0].y)}C${r2(p[1].x)} ${r2(p[1].y)} ${r2(p[2].x)} ${r2(p[2].y)} ${r2(p[3].x)} ${r2(p[3].y)}`;

/** A diagram dash pattern (screen pixels) at the picture's millimetres. */
const dashMm = (dash?: string) => dash?.split(/\s+/).map((v) => r2(Number(v) * 0.32)).join(" ");

type Props = {
  picture: Picture;
  design: Design;
  lang: Lang;
  palette: Palette;
  /** What shows through holes and behind everything. */
  paper: string;
};

function PartLayer({ p, lang, palette, paper }: { p: PicPart; lang: Lang; palette: Palette; paper: string }) {
  const t = PICTURE[lang];
  return (
    <g data-picture-part={p.id}>
      {p.shape ? (
        <g transform={`translate(${r2(p.body.x - p.frame[0])} ${r2(p.body.y + p.frame[1])}) scale(1 -1)`}>
          <PartPicture shape={p.shape} art={p.art} paper={paper} />
        </g>
      ) : (
        <g data-picture-card="">
          <rect x={r2(p.body.x)} y={r2(p.body.y)} width={r2(p.body.w)} height={r2(p.body.h)} rx={2} fill={palette.partFill} stroke={palette.partBorder} strokeWidth={0.4} />
          <text x={r2(p.body.x + p.body.w / 2)} y={r2(p.body.y + p.body.h - 3)} fontSize={1.9} textAnchor="middle" fill={palette.sub}>
            {t.noDrawing}
          </text>
        </g>
      )}
      {p.strip && (
        <g data-picture-strip="">
          <rect
            x={r2(p.strip.rect.x)}
            y={r2(p.strip.rect.y)}
            width={r2(p.strip.rect.w)}
            height={r2(p.strip.rect.h)}
            rx={1.2}
            fill={palette.labelPill}
            stroke={palette.sub}
            strokeWidth={0.3}
            strokeDasharray="1.4 0.9"
          />
          <text x={r2(p.strip.headAt.x)} y={r2(p.strip.headAt.y)} fontSize={SIZES.stripHead} fontWeight={600} fill={palette.sub}>
            {t.strip}
          </text>
          {p.strip.pads.map((pad) => (
            <g key={pad.pin}>
              <rect
                x={r2(pad.at.x - SIZES.stripPad / 2)}
                y={r2(pad.at.y - SIZES.stripPad / 2)}
                width={SIZES.stripPad}
                height={SIZES.stripPad}
                rx={0.3}
                fill={palette.partFill}
                stroke={palette.pin}
                strokeWidth={0.3}
              />
            </g>
          ))}
        </g>
      )}
    </g>
  );
}

/** The picture's layers, in the picture's millimetres: wrap them in an <svg> (an export) or a moving <g> (the screen). */
export function PictureLayers({ picture, design, lang, palette, paper }: Props) {
  return (
    <g fontFamily={FONT}>
      {picture.parts.map((p) => (
        <PartLayer key={p.id} p={p} lang={lang} palette={palette} paper={paper} />
      ))}
      <g data-layer="cables">
        {picture.cables.map((c) => {
          const shape = cableShape(design, c.cable, lang, palette);
          if (!shape) return null;
          const w = Math.max(8, shape.name.length * 1.25 + 3);
          return (
            <g key={c.id} data-picture-cable={c.id}>
              <path d={curve(c.path)} fill="none" stroke={palette.halo} strokeWidth={2.6} strokeLinecap="round" />
              <path d={curve(c.path)} fill="none" stroke={shape.color} strokeWidth={1.6} strokeLinecap="round" />
              <rect x={r2(c.mid.x - w / 2)} y={r2(c.mid.y - 2.2)} width={r2(w)} height={4.4} rx={2.2} fill={palette.labelPill} stroke={shape.color} strokeWidth={0.3} />
              <text x={r2(c.mid.x)} y={r2(c.mid.y + 0.8)} fontSize={2.3} textAnchor="middle" fill={palette.labelText}>
                {shape.name}
              </text>
            </g>
          );
        })}
      </g>
      <g data-layer="wires">
        {picture.wires.map((w) => {
          const s = palette.wire[w.type];
          return (
            <g key={w.id} data-picture-wire={w.id} data-wire-type={w.type}>
              <path d={curve(w.path)} fill="none" stroke={palette.halo} strokeWidth={1.5} strokeLinecap="round" />
              <path d={curve(w.path)} fill="none" stroke={s.color} strokeWidth={0.95} strokeLinecap="round" strokeDasharray={dashMm(s.dash)} />
              {[w.a, w.b].map((e, i) => (
                <circle key={i} cx={r2(e.at.x)} cy={r2(e.at.y)} r={0.75} fill={s.color} stroke={palette.halo} strokeWidth={0.25} />
              ))}
            </g>
          );
        })}
      </g>
      <g data-layer="names">
        {picture.parts.map((p) => (
          <text
            key={p.id}
            x={r2(p.nameAt.x)}
            y={r2(p.nameAt.y)}
            fontSize={SIZES.name}
            fontWeight={600}
            textAnchor="middle"
            fill={palette.text}
            stroke={p.shape ? paper : palette.partFill}
            strokeWidth={0.9}
            paintOrder="stroke"
          >
            {p.name}
          </text>
        ))}
      </g>
      <g data-layer="strip-labels">
        {picture.parts.flatMap((p) =>
          (p.strip?.pads ?? []).map((pad) => (
            <text
              key={`${p.id}:${pad.pin}`}
              x={r2(pad.textAt.x)}
              y={r2(pad.textAt.y)}
              fontSize={SIZES.stripText}
              textAnchor={pad.right ? "end" : "start"}
              fill={palette.text}
              stroke={palette.labelPill}
              strokeWidth={0.7}
              paintOrder="stroke"
            >
              {pad.text}
            </text>
          )),
        )}
      </g>
      <g data-layer="pin-labels">
        {picture.parts.flatMap((p) =>
          p.pins.map((pin) => {
            const { label, labelDir } = pin;
            const vertical = labelDir[0] === 0;
            const cx = label.x + label.w / 2, cy = label.y + label.h / 2;
            return (
              <g key={`${p.id}:${pin.pin}`}>
                <rect x={r2(label.x)} y={r2(label.y)} width={r2(label.w)} height={r2(label.h)} rx={0.6} fill={palette.labelPill} opacity={0.92} />
                <text
                  transform={`translate(${r2(cx)} ${r2(cy)})${vertical ? " rotate(-90)" : ""}`}
                  y={r2(SIZES.label * 0.35)}
                  fontSize={SIZES.label}
                  textAnchor="middle"
                  fill={palette.labelText}
                >
                  {pin.text}
                </text>
              </g>
            );
          }),
        )}
      </g>
    </g>
  );
}

/** Pixels per millimetre at 100%: the exports' size, and the screen's zoom of 1. */
export const PX_PER_MM = 4;

/** The picture as a whole <svg> document, with optional lines of text under it (the exports' note). */
export function PictureSvg(props: Props & { note?: string[]; label?: string }) {
  const { picture, note = [] } = props;
  const lineH = 3.6;
  const noteH = note.length ? note.length * lineH + 6 : 0;
  const w = Math.max(picture.width, 60);
  const h = Math.max(picture.height, 30) + noteH;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${r2(w)} ${r2(h)}`}
      width={Math.ceil(w * PX_PER_MM)}
      height={Math.ceil(h * PX_PER_MM)}
      fontFamily={FONT}
      role={props.label ? "img" : undefined}
      aria-label={props.label}
    >
      <rect x={0} y={0} width={r2(w)} height={r2(h)} fill={props.paper} />
      <PictureLayers {...props} />
      {note.map((line, i) => (
        <text key={i} x={SIZES.margin} y={r2(h - noteH + 4 + (i + 0.8) * lineH)} fontSize={2.5} fill={props.palette.sub}>
          {line}
        </text>
      ))}
    </svg>
  );
}
