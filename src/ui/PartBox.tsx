// One placed part, as pure SVG (no hooks, no DOM APIs) so the SVG export can
// render it with renderToStaticMarkup. All styling is inline attributes so the
// exported file looks the same without the app's stylesheet. Every piece of
// text is a React text node, so markup in a name shows as typed.

import type { Design, PlacedPart } from "../design/types";
import type { Lang } from "../i18n/lang";
import { partText, pinLabelText } from "../i18n/partText";
import { UI } from "../i18n/ui";
import { getPart } from "../parts/catalog";
import { resolvePins, type PinDef } from "../parts/types";
import { partBox, PIN_SPACING, PORT_PILL_H, BOARD_HEADER_HEIGHT, HEADER_HEIGHT, EDGE_LABEL, EDGE_LABEL_MAX, SIDE_LABEL, pillLabelMax, sideLabelMax, textWidth } from "./layout";
import { LIGHT, type Palette } from "./palette";
import { ICON_STROKE, IconShapes, partLook, portColor } from "./partLook";
import { partPreview } from "./partPreview";
import type { IconRun } from "./glow";

export const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const RADIUS = 4;
/** Where a top or bottom label may start: just past the kind's coloured edge (RADIUS wide). */
const EDGE_CLEAR = RADIUS + 1.5;
/** The dash of a pin or port waiting for its other end (focus is solid). */
const PENDING_DASH = "2 2";
const NAME_SIZE = 13;
const SUB_SIZE = 10.5;
// The icon tile in the header's top-left corner; the name starts after it.
const TILE = { x: 10, size: 24, boardSize: 28, radius: 6 };
const ICON = 16;
const textX = (isBoard: boolean) => TILE.x + (isBoard ? TILE.boardSize : TILE.size) + 8;

/** Cut `s` with an ellipsis so it fits `max` pixels. */
function cut(s: string, size: number, max: number, bold = false): string {
  if (textWidth(s, size, bold) <= max) return s;
  const chars = [...s];
  while (chars.length > 1 && textWidth(chars.join("") + "…", size, bold) > max) chars.pop();
  return chars.join("").trimEnd() + "…";
}

/** One or two lines that fit `max` pixels, breaking at a space when there is one. */
function wrap2(s: string, size: number, max: number, bold = false): string[] {
  if (textWidth(s, size, bold) <= max) return [s];
  const words = s.split(" ");
  let first = "";
  let i = 0;
  while (i < words.length) {
    const next = first ? `${first} ${words[i]}` : words[i];
    if (textWidth(next, size, bold) > max) break;
    first = next;
    i++;
  }
  if (!first) return [cut(s, size, max, bold)];
  return [first, cut(words.slice(i).join(" "), size, max, bold)];
}

/** Squeeze a label into `max` pixels when it would run into its neighbor. */
const squeeze = (s: string, size: number, max: number) =>
  textWidth(s, size) > max ? { textLength: max, lengthAdjust: "spacingAndGlyphs" as const } : {};

/** Put keyboard focus on a part's select button (after deleting something attached to it). */
export function focusPartButton(partId: string): void {
  document
    .querySelector<SVGElement>(`[data-part="${CSS.escape(partId)}"] [data-part-select]`)
    ?.focus();
}

/**
 * The part a deleted wire's or cable's focus goes to: its first end's, or
 * the other end's when the first end's part is gone (a broken cable).
 */
export function heirOf(d: Design, ends: { part: string }[]): string | undefined {
  return ends.find((e) => d.parts.some((p) => p.id === e.part))?.part;
}

/**
 * Screen-only state. Left out by the SVG export, so the exported file has no
 * part buttons, focus stops or ARIA. Key and focus handling is delegated to
 * the diagram.
 */
export type PinInteraction = {
  tabStop: string | null; // the one pin in this part with tabIndex 0 (roving tabindex); null for the first
  pending: string | null; // a wire is waiting to be finished from this pin
  target: string | null; // a wire being dragged would land on this pin
  pendingPort: string | null; // a cable is waiting to be finished from this port
  targetPort: string | null; // a cable being dragged would land on this port
};

type Props = {
  part: PlacedPart;
  selected?: boolean;
  highlighted?: boolean;
  warning?: boolean;
  interaction?: PinInteraction;
  usedPorts?: ReadonlySet<string>; // ids of this part's ports that have a cable
  /** The language of port labels and spoken names; the layout never depends on it. */
  lang?: Lang;
  /** The colours: the screen passes its theme's; exports keep LIGHT. */
  palette?: Palette;
  /** The ready glow's colour (screen only; exports never pass it). */
  glow?: string;
  /** How the icon runs now, while the console has the part doing something (screen only, R195). */
  run?: IconRun | null;
};

export function PartBox(props: Props) {
  const { part, selected = false, highlighted = false, warning = false, interaction, usedPorts, lang = "en", palette: C = LIGHT, glow, run } = props;
  const ui = UI[lang];
  const text = partText(lang, part.type);
  const def = getPart(part.type);
  const isBoard = def?.category === "Boards";
  const { width, height, pins, ports } = partBox(part);
  const defs = new Map<string, PinDef>((def ? resolvePins(def, part.settings) : []).filter((p) => !p.port).map((p) => [p.id, p]));
  const topH = pins.some((p) => p.side === "top") ? PIN_SPACING : 0;
  const headerH = isBoard ? BOARD_HEADER_HEIGHT : HEADER_HEIGHT;
  const hasLeft = pins.some((p) => p.side === "left");
  const hasRight = pins.some((p) => p.side === "right");
  const sideMax = sideLabelMax(width, hasLeft && hasRight);

  const look = partLook(part.type, C, part.color);
  const tileSize = isBoard ? TILE.boardSize : TILE.size;
  const tileY = topH + (headerH - tileSize) / 2;
  const iconAt = (tileSize - ICON) / 2;
  const nameX = textX(isBoard);

  const preview = interaction && partPreview(part.type);
  const artwork = preview
    ? <image href={preview} x={-8} y={-8} width={40} height={40} />
    : <IconShapes icon={look.icon} />;

  const typeName = def?.name ?? part.type;
  const showType = typeName !== part.name;
  const nameMax = width - nameX - (warning ? 30 : 8);
  // With a type line under it, the name gets one line; without, it may take two.
  const nameLines = showType ? [cut(part.name, NAME_SIZE, nameMax, true)] : wrap2(part.name, NAME_SIZE, nameMax, true);
  const sub = cut(typeName, SUB_SIZE, width - nameX - 8);
  const lines = nameLines.length + (showType ? 1 : 0);
  const nameY = topH + headerH / 2 - (lines - 1) * 7.5 + NAME_SIZE * 0.35;
  const shown = nameLines.join(" ");
  // The roving tab stop falls back to the first pin when unset or gone.
  const tabStop = pins.some((p) => p.pin === interaction?.tabStop) ? interaction?.tabStop : pins[0]?.pin;

  return (
    <g
      transform={`translate(${part.x} ${part.y})`}
      data-part={part.id}
      data-selected={selected ? "true" : undefined}
      data-highlighted={highlighted ? "true" : undefined}
      data-warning={warning ? "true" : undefined}
      data-ready={glow ? "true" : undefined}
      fontFamily={FONT}
    >
      {part.name !== shown && <title>{part.name}</title>}
      {glow && (
        // The ready glow: a soft outer band and a firmer inner one, behind everything else.
        <g className="part-glow" pointerEvents="none" aria-hidden="true">
          <rect x={-6} y={-6} width={width + 12} height={height + 12} rx={RADIUS + 6}
            fill="none" stroke={glow} strokeOpacity={0.22} strokeWidth={10} />
          <rect x={-2} y={-2} width={width + 4} height={height + 4} rx={RADIUS + 2}
            fill="none" stroke={glow} strokeOpacity={0.85} strokeWidth={3} />
        </g>
      )}
      {highlighted && (
        <rect x={-3} y={-3} width={width + 6} height={height + 6} rx={RADIUS + 3}
          fill="none" stroke={C.accent} strokeOpacity={0.3} strokeWidth={8} />
      )}
      {selected && (
        <rect x={-5} y={-5} width={width + 10} height={height + 10} rx={RADIUS + 4}
          fill="none" stroke={C.accent} strokeWidth={2} />
      )}
      <rect data-body="" width={width} height={height} rx={RADIUS} fill={C.partFill}
        stroke={warning ? C.warning : C.partBorder} strokeWidth={warning ? 2.5 : 1} />
      {!isBoard && (
        // The kind's colour down the left side, following the body's rounded corners.
        <path data-kind-edge="" pointerEvents="none" fill={look.color}
          d={`M${RADIUS} 0 Q0 0 0 ${RADIUS} V${height - RADIUS} Q0 ${height} ${RADIUS} ${height} Z`} />
      )}
      {!isBoard && warning && (
        // Keep the warning outline whole over the coloured edge.
        <rect pointerEvents="none" width={width} height={height} rx={RADIUS} fill="none" stroke={C.warning} strokeWidth={2.5} />
      )}
      {isBoard &&
        (topH === 0 ? (
          <path
            pointerEvents="none"
            d={`M0 ${headerH} V${RADIUS} Q0 0 ${RADIUS} 0 H${width - RADIUS} Q${width} 0 ${width} ${RADIUS} V${headerH} Z`}
            fill={C.boardHeader}
          />
        ) : (
          <rect pointerEvents="none" x={0.5} y={topH} width={width - 1} height={headerH} fill={C.boardHeader} />
        ))}

      {interaction && (
        // Keyboard way to select the part: its header is a button, before its pins.
        <rect data-part-select="" className="part-select" role="button" tabIndex={0}
          aria-label={ui.diagram.selectPart(part.name)}
          x={0} y={topH} width={width} height={headerH} rx={topH ? 0 : RADIUS}
          fill="transparent" stroke="none" />
      )}

      <g pointerEvents="none">
        <rect data-icon-tile="" x={TILE.x} y={tileY} width={tileSize} height={tileSize} rx={TILE.radius}
          fill={isBoard ? C.onBoard : look.tint} fillOpacity={isBoard ? 0.14 : 1} />
        <g data-part-icon="" transform={`translate(${TILE.x + iconAt} ${tileY + iconAt}) scale(${ICON / 24})`}
          stroke={isBoard ? C.onBoard : look.color} {...ICON_STROKE}>
          {run ? (
            // The icon turns about its own centre (the 24-unit grid's middle), at the device's own speed.
            <g
              className={`part-icon-${run.motion}`}
              data-icon-motion={run.motion}
              style={{ transformOrigin: "12px 12px", animationDuration: `${run.seconds}s`, animationDirection: run.reverse ? "reverse" : "normal" }}
            >
              {artwork}
            </g>
          ) : (
            artwork
          )}
        </g>
        {nameLines.map((line, i) => (
          <text key={i} x={nameX} y={nameY + i * 15} fontSize={NAME_SIZE} fontWeight={600} fill={isBoard ? C.onBoard : C.text}>
            {line}
          </text>
        ))}
        {showType && (
          <text x={nameX} y={nameY + 15} fontSize={SUB_SIZE} fill={isBoard ? C.onBoard : look.color} fillOpacity={isBoard ? 0.8 : 1}>
            {sub}
          </text>
        )}
      </g>

      {warning && (
        // Not color alone: a warning triangle in the header corner.
        <g pointerEvents="none" transform={`translate(${width - 24} ${topH + 7})`}>
          <path d="M8 0 L16 14 H0 Z" fill={C.warning} />
          <text x={8} y={12.5} fontSize={10} fontWeight={700} textAnchor="middle" fill={C.onWarning}>
            !
          </text>
        </g>
      )}

      {pins.map((pos) => {
        const pin = defs.get(pos.pin);
        // Drawn in the maker's language; layout.ts sizes the box from the raw
        // label, so a slightly longer Chinese note squeezes instead.
        const label = pin ? pinLabelText(lang, pin.label) : pos.pin;
        const reserved = pin?.kind === "reserved";
        const color = reserved ? C.reservedText : C.text;
        let text;
        if (pos.side === "left" || pos.side === "right") {
          const left = pos.side === "left";
          text = (
            <text x={left ? pos.x + 8 : pos.x - 8} y={pos.y + SIDE_LABEL * 0.35} fontSize={SIDE_LABEL}
              textAnchor={left ? "start" : "end"} fill={color} {...squeeze(label, SIDE_LABEL, sideMax)}>
              {label}
            </text>
          );
        } else {
          const top = pos.side === "top";
          // The first label would start on the kind's coloured edge, where its first
          // letter can't be read ("+12V" looked like "12V"): start it just past the edge.
          let x = pos.x;
          let max = EDGE_LABEL_MAX;
          const w = Math.min(textWidth(label, EDGE_LABEL), max);
          if (!isBoard && pos.x - w / 2 < EDGE_CLEAR) {
            max = Math.min(w, EDGE_LABEL_MAX - 2);
            x = EDGE_CLEAR + max / 2;
          }
          text = (
            <text x={x} y={top ? pos.y + 15 : pos.y - 8} fontSize={EDGE_LABEL} textAnchor="middle"
              fill={color} {...squeeze(label, EDGE_LABEL, max)}>
              {label}
            </text>
          );
        }
        const pending = interaction?.pending === pos.pin;
        const target = interaction?.target === pos.pin;
        const a11y = interaction && {
          tabIndex: tabStop === pos.pin ? 0 : -1,
          role: "button",
          "aria-label": ui.pin.name(part.name, label),
          // Only the pin waiting for its other end is a pressed toggle.
          "aria-pressed": pending ? true : undefined,
        };
        return (
          <g key={pos.pin} data-pin={`${part.id}:${pos.pin}`} data-reserved={reserved ? "true" : undefined}
            data-pending={pending ? "true" : undefined} data-target={target ? "true" : undefined} {...a11y}>
            {interaction && (
              // Focus, pending and drop-target ring; CSS styles it on focus.
              // Pending is dashed, so it never reads as the solid focus ring.
              <circle className="pin-ring" cx={pos.x} cy={pos.y} r={7}
                fill={target ? C.accent : "none"} fillOpacity={target ? 0.2 : undefined}
                stroke={pending || target ? C.accent : "none"} strokeWidth={2}
                strokeDasharray={pending ? PENDING_DASH : undefined} />
            )}
            <circle cx={pos.x} cy={pos.y} r={8} fill="transparent" />
            <circle cx={pos.x} cy={pos.y} r={3.5} fill={reserved ? C.reserved : C.partFill}
              stroke={reserved ? C.muted : C.pin} strokeWidth={1.5} />
            {text}
          </g>
        );
      })}

      {ports.map((pos) => {
        const portDef = def?.ports?.find((p) => p.id === pos.port);
        if (!portDef) return null;
        // The pill's width comes from the English label (layout.ts), so the
        // diagram keeps its shape in every language; a longer label squeezes.
        const portLabel = text.port(portDef.id);
        const empty = !usedPorts?.has(pos.port);
        // Like pins, the focus stop and role are screen-only; exports stay plain.
        const pending = interaction?.pendingPort === pos.port;
        const target = interaction?.targetPort === pos.port;
        const a11y = interaction && {
          role: "button",
          tabIndex: 0,
          "aria-label": ui.diagram.port(portLabel),
          "aria-pressed": pending ? true : undefined,
        };
        return (
          <g key={pos.port} data-port={`${part.id}:${pos.port}`} data-pending={pending ? "true" : undefined}
            data-target={target ? "true" : undefined} {...a11y}>
            {pending && (
              // A dashed outline around the pill: its own look, apart from focus.
              <rect className="port-pending" x={pos.x - pos.w / 2 - 3} y={pos.y - PORT_PILL_H - 3} width={pos.w + 6}
                height={PORT_PILL_H + 6} rx={PORT_PILL_H / 2 + 3} fill="none" stroke={C.accent} strokeWidth={1.5}
                strokeDasharray={PENDING_DASH} pointerEvents="none" />
            )}
            <rect className="port-pill" x={pos.x - pos.w / 2} y={pos.y - PORT_PILL_H} width={pos.w}
              height={PORT_PILL_H} rx={PORT_PILL_H / 2} fill={target ? C.accent : C.partFill}
              fillOpacity={target ? 0.2 : undefined}
              stroke={pending || target ? C.accent : empty ? C.muted : portColor(portDef.type, C)}
              strokeWidth={pending || target ? 2 : 1.5} strokeDasharray={empty ? "3 2" : undefined} />
            <text x={pos.x} y={pos.y - PORT_PILL_H / 2 + SIDE_LABEL * 0.35} fontSize={SIDE_LABEL}
              textAnchor="middle" fill={C.text} pointerEvents="none"
              {...squeeze(portLabel, SIDE_LABEL, pillLabelMax(pos.w))}>
              {portLabel}
            </text>
          </g>
        );
      })}
    </g>
  );
}
