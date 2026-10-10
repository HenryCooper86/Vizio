import { useId } from "react";
import type { VehicleAsset, VehicleView } from "../model/types";
import { vehicleDimensions } from "./catalog";
import { RenderedArt, renderedArtAvailable } from "./RenderedArt";
import { CustomArt } from "./CustomArt";

/** Match the catalog's natural aspect; custom item resizing remains independent. */
export function vehicleArtViewBox(asset: VehicleAsset, view: VehicleView) {
  if (view === "top") return "0 0 100 100";
  const size = vehicleDimensions(asset, view);
  const height = (100 * size.height) / size.width;
  return `0 ${50 - height / 2} 100 ${height}`;
}

const SIDE_ELEVATION: Record<VehicleAsset, number> = {
  car: 0.65,
  suv: 0.65,
  van: 0.75,
  truck: 0.72,
  motorcycle: 0.72,
  bicycle: 0.68,
  escooter: 0.75,
  tricycle: 0.66,
  airplane: 0.75,
  drone: 1,
  custom: 1,
};

/** Re-centers tall two-wheelers inside the catalog's side-view aspect. */
const SIDE_SHIFT: Partial<Record<VehicleAsset, number>> = {
  motorcycle: -5,
  bicycle: -5,
  tricycle: -4,
};

function roundDetailTransform(x: number, y: number, elevation: number) {
  return `translate(${x} ${y}) scale(1 ${1 / elevation}) translate(${-x} ${-y})`;
}

type ArtStyle = "realistic" | "cad" | "stylized";
type Paint = {
  body: string;
  glass: string;
  metal: string;
  dark: string;
  trim: string;
  ink: string;
  light: string;
  red: string;
  highlight: string;
  elevation: number;
};

// Explicit colors keep the SVG self-contained when saved outside the application.
function paintTone(color: string, amount: number) {
  const hex = color.replace(/^#/, "");
  const expanded = hex.length === 3 ? [...hex].map((v) => v + v).join("") : hex;
  if (!/^[0-9a-f]{6}$/i.test(expanded)) return color;
  const target = amount > 0 ? 255 : 0;
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(expanded.slice(offset, offset + 2), 16);
    return Math.round(value + (target - value) * Math.abs(amount));
  });
  return `rgb(${channels.join(",")})`;
}

function Tire({
  x,
  y,
  w = 7,
  h = 16,
  p,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  p: Paint;
}) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={1.8} fill={p.dark} />
      <path
        d={`M${x + 1.4} ${y + 2}v${h - 4}m${w - 2.8} 0v-${h - 4}`}
        fill="none"
        stroke={p.trim}
        strokeWidth=".4"
      />
    </g>
  );
}

function Wheel({
  x,
  y,
  r = 9,
  p,
}: {
  x: number;
  y: number;
  r?: number;
  p: Paint;
}) {
  return (
    <g transform={roundDetailTransform(x, y, p.elevation)}>
      <circle
        cx={x}
        cy={y}
        r={r}
        fill={p.dark}
        stroke={p.ink}
        strokeWidth=".55"
      />
      <circle
        cx={x}
        cy={y}
        r={r * 0.86}
        fill="none"
        stroke={p.trim}
        strokeWidth=".35"
      />
      <circle
        cx={x}
        cy={y}
        r={r * 0.65}
        fill={p.metal}
        stroke={p.ink}
        strokeWidth=".45"
      />
      <circle cx={x} cy={y} r={r * 0.5} fill={p.dark} stroke="none" />
      {[0, 72, 144, 216, 288].map((angle) => (
        <path
          key={angle}
          d={`M${x - 0.65} ${y - 0.5}L${x - 1.1} ${y - r * 0.57}L${x + 0.8} ${y - r * 0.57}L${x + 0.7} ${y - 0.5}Z`}
          transform={`rotate(${angle} ${x} ${y})`}
          fill={p.metal}
          strokeWidth=".18"
        />
      ))}
      <circle cx={x} cy={y} r={r * 0.18} fill={p.metal} strokeWidth=".3" />
      <circle cx={x} cy={y} r={r * 0.07} fill={p.trim} stroke="none" />
    </g>
  );
}

/** Thin laced wheels for human-powered platforms. */
function SpokedWheel({
  x,
  y,
  r,
  p,
  dim = false,
}: {
  x: number;
  y: number;
  r: number;
  p: Paint;
  dim?: boolean;
}) {
  return (
    <g
      transform={roundDetailTransform(x, y, p.elevation)}
      opacity={dim ? 0.45 : 1}
    >
      <circle
        cx={x}
        cy={y}
        r={r}
        fill="none"
        stroke={p.dark}
        strokeWidth="2.2"
      />
      <circle
        cx={x}
        cy={y}
        r={r - 1.1}
        fill="none"
        stroke={p.metal}
        strokeWidth=".5"
      />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <path
          key={angle}
          d={`M${x} ${y}L${(x + Math.cos((angle * Math.PI) / 180) * (r - 1.3)).toFixed(2)} ${(y + Math.sin((angle * Math.PI) / 180) * (r - 1.3)).toFixed(2)}`}
          stroke={p.trim}
          strokeWidth=".5"
        />
      ))}
      <circle cx={x} cy={y} r={r * 0.17} fill={p.metal} strokeWidth=".3" />
      <circle cx={x} cy={y} r={r * 0.07} fill={p.trim} stroke="none" />
    </g>
  );
}

function RoadTop({ asset, p }: { asset: VehicleAsset; p: Paint }) {
  const suv = asset === "suv";
  const van = asset === "van";
  const truck = asset === "truck";
  const commercial = van || truck;
  return (
    <>
      <Tire x={12} y={18} p={p} />
      <Tire x={81} y={18} p={p} />
      <Tire x={12} y={73} p={p} />
      <Tire x={81} y={73} p={p} />
      {truck ? (
        <>
          <Tire x={12} y={56} p={p} />
          <Tire x={81} y={56} p={p} />
          <path
            d="M28 3H72Q82 3 83 12L84 30Q83 33 79 33H21Q17 33 16 30L17 12Q18 3 28 3Z"
            fill={p.body}
          />
          <path
            d="M23 7Q50 3 77 7L78 11Q50 8 22 11Z"
            fill={p.light}
            strokeWidth=".3"
          />
          <path d="M22 13Q50 9 78 13L77 24Q50 21 23 24Z" fill={p.glass} />
          <path
            d="M26 14L29 22M72 14L69 22"
            fill="none"
            stroke={p.highlight}
            opacity=".6"
          />
          <path
            d="M22 27Q50 25 78 27M24 30H76M50 12V22"
            fill="none"
            strokeWidth=".45"
          />
          <path d="M27 34V39M73 34V39" stroke={p.dark} strokeWidth="4" />
          <rect x="16" y="38" width="68" height="58" rx="1.8" fill={p.body} />
          <rect
            x="19"
            y="41"
            width="62"
            height="51"
            rx=".8"
            fill="none"
            strokeWidth=".4"
          />
          {[25, 35, 45, 55, 65, 75].map((x) => (
            <path
              key={x}
              d={`M${x} 43V91`}
              fill="none"
              strokeWidth=".5"
              opacity=".55"
            />
          ))}
          <path d="M18 95H82M22 94V96M78 94V96" strokeWidth="1" />
          <path d="M19 96H26M74 96H81" stroke={p.red} strokeWidth="1.4" />
        </>
      ) : (
        <>
          <path
            d={
              van
                ? "M27 3H73Q83 3 84 13L85 87Q85 96 78 97H22Q15 96 15 87L16 13Q17 3 27 3Z"
                : suv
                  ? "M32 3Q50 1 68 3Q81 5 83 16L85 79Q85 92 76 96Q50 98 24 96Q15 92 15 79L17 16Q19 5 32 3Z"
                  : "M35 3Q50 1 65 3Q78 5 81 17L85 70Q86 86 75 94Q50 100 25 94Q14 86 15 70L19 17Q22 5 35 3Z"
            }
            fill={p.body}
          />
          <path
            d="M21 15Q50 8 79 15M24 7Q50 3 76 7"
            fill="none"
            stroke={p.highlight}
            strokeWidth=".7"
          />
          <path
            d={
              van
                ? "M23 16Q50 12 77 16L75 28Q50 25 25 28Z"
                : "M23 28Q50 23 77 28L71 40Q50 36 29 40Z"
            }
            fill={p.glass}
          />
          <path
            d={van ? "M29 18L34 26M70 18L64 25" : "M30 29L35 37M70 29L64 37"}
            stroke={p.highlight}
            strokeWidth="1.3"
            opacity=".48"
          />
          {van ? (
            <>
              <path d="M24 32Q50 30 76 32L77 86Q50 88 23 86Z" fill={p.body} />
              {[30, 40, 60, 70].map((x) => (
                <path
                  key={x}
                  d={`M${x} 36V82`}
                  fill="none"
                  strokeWidth=".45"
                  opacity=".65"
                />
              ))}
              <path
                d="M19 89H81M50 89V95M25 92H29M71 92H75M20 34L18 82M80 34L82 82"
                fill="none"
              />
              <path
                d="M18 23L23 29 22 42 18 43ZM82 23L77 29 78 42 82 43Z"
                fill={p.glass}
              />
            </>
          ) : (
            <>
              <path
                d={
                  suv
                    ? "M29 40Q50 37 71 40L72 68Q50 72 28 68Z"
                    : "M30 40Q50 37 70 40L69 63Q50 66 31 63Z"
                }
                fill={p.body}
              />
              <path
                d={
                  suv
                    ? "M30 44Q50 42 70 44L70 61Q50 64 30 61Z"
                    : "M34 43Q50 41 66 43L66 56Q50 58 34 56Z"
                }
                fill={p.glass}
                strokeWidth=".4"
              />
              <path
                d={
                  suv
                    ? "M28 71Q50 75 72 71L78 82Q50 88 22 82Z"
                    : "M31 66Q50 70 69 66L76 78Q50 85 24 78Z"
                }
                fill={p.glass}
              />
              <path
                d="M21 30L26 40 26 51 19 53ZM19 56L26 54 26 66 20 73ZM79 30L74 40 74 51 81 53ZM81 56L74 54 74 66 80 73Z"
                fill={p.glass}
                strokeWidth=".4"
              />
              <path
                d="M18 54L26 53M82 54L74 53M21 32L20 23Q50 16 80 23L79 32M23 86Q50 92 77 86"
                fill="none"
                strokeWidth=".5"
              />
              <path
                d="M19 47V51M19 65V69M81 47V51M81 65V69"
                stroke={p.metal}
                strokeWidth="1"
              />
              {suv && (
                <path
                  d="M26 40L25 69M74 40L75 69"
                  stroke={p.metal}
                  strokeWidth="1.4"
                />
              )}
            </>
          )}
          <path
            d="M21 11L28 9 29 12 21 15ZM79 11L72 9 71 12 79 15Z"
            fill={p.light}
            strokeWidth=".35"
          />
          <path
            d="M21 90L29 92M79 90L71 92"
            fill="none"
            stroke={p.red}
            strokeWidth="2.4"
          />
          <path
            d="M32 7Q50 5 68 7M30 95Q50 98 70 95"
            fill="none"
            stroke={p.trim}
            strokeWidth="1"
          />
          <path
            d="M33 91Q50 94 67 91"
            fill="none"
            stroke={p.highlight}
            strokeWidth=".7"
          />
          <path d="M44 94H56" stroke={p.metal} strokeWidth="1.5" />
        </>
      )}
      <path
        d={`M17 ${commercial ? 24 : 35}L9 ${commercial ? 25 : 36}Q7 ${commercial ? 28 : 39} 10 ${commercial ? 29 : 40}L17 ${commercial ? 28 : 39}ZM83 ${commercial ? 24 : 35}L91 ${commercial ? 25 : 36}Q93 ${commercial ? 28 : 39} 90 ${commercial ? 29 : 40}L83 ${commercial ? 28 : 39}Z`}
        fill={p.body}
        strokeWidth=".5"
      />
    </>
  );
}

function RoadSide({ asset, p }: { asset: VehicleAsset; p: Paint }) {
  const suv = asset === "suv";
  const van = asset === "van";
  const truck = asset === "truck";
  return (
    <>
      {truck ? (
        <>
          <path d="M5 64H93V69H5Z" fill={p.dark} />
          <rect x="5" y="22" width="57" height="42" rx=".9" fill={p.body} />
          <path
            d="M7 25H60M7 61H60M8 24V62M59 24V62"
            fill="none"
            stroke={p.metal}
            strokeWidth=".6"
          />
          {[13, 19, 25, 31, 37, 43, 49, 55].map((x) => (
            <path key={x} d={`M${x} 26V60`} opacity=".45" strokeWidth=".45" />
          ))}
          <path
            d="M65 65V37Q65 33 69 33H80L92 49Q95 52 95 59V66H90Q88 57 81 57Q73 57 71 66Z"
            fill={p.body}
          />
          <path d="M69 37H79L88 49H69Z" fill={p.glass} />
          <path
            d="M72 38L76 47M79 38L85 47"
            stroke={p.highlight}
            opacity=".5"
          />
          <path
            d="M67 35V61H72M68 52H89M71 55H75M92 56H96"
            fill="none"
            strokeWidth=".5"
          />
          <rect x="91" y="57" width="4" height="3" rx=".4" fill={p.light} />
          <path d="M90 64H96M67 64H71" stroke={p.trim} strokeWidth="2" />
          <path d="M87 46H92V52" fill="none" stroke={p.dark} strokeWidth="1" />
          <Wheel x={19} y={68} r={8.5} p={p} />
          <Wheel x={40} y={68} r={8.5} p={p} />
          <Wheel x={81} y={68} r={8.5} p={p} />
        </>
      ) : (
        <>
          <path d="M9 61H91V69H9Z" fill={p.dark} />
          <path
            d={
              van
                ? `M5 65V29Q5 23 11 23H65Q69 23 72 28L84 43 91 47Q95 49 95 55V66H88A11 ${11 / p.elevation} 0 0 0 66 66H34A11 ${11 / p.elevation} 0 0 0 12 66H7Q5 66 5 65Z`
                : suv
                  ? `M4 63V47Q4 44 10 43L18 41 28 27Q30 25 35 25H64Q68 25 71 30L82 43 91 46Q96 47 96 53V65H88A11 ${11 / p.elevation} 0 0 0 66 66H34A11 ${11 / p.elevation} 0 0 0 12 66H7Q4 66 4 63Z`
                  : `M4 62V54Q4 50 9 49L21 45 31 33Q35 29 43 29H57Q65 29 70 35L81 45 91 48Q96 50 96 55V65H88A11 ${11 / p.elevation} 0 0 0 66 66H34A11 ${11 / p.elevation} 0 0 0 12 66H8Q4 66 4 62Z`
            }
            fill={p.body}
          />
          {van ? (
            <>
              <path d="M62 28H68L79 43H62Z" fill={p.glass} />
              <path
                d="M11 29H54V57H11ZM58 27V63M60 46H83L86 54M14 26V59M33 59V63"
                fill="none"
                strokeWidth=".45"
              />
              <path d="M64 50H70M48 46H53" stroke={p.trim} strokeWidth="1" />
              <path d="M6 57H12M89 51H95" stroke={p.light} strokeWidth="2.4" />
              <path d="M6 44V52" stroke={p.red} strokeWidth="1.7" />
            </>
          ) : (
            <>
              <path
                d={
                  suv
                    ? "M24 42L32 29H48V42ZM51 29H63Q66 29 69 33L77 42H51Z"
                    : "M27 44L35 34Q38 32 47 33V44ZM50 33H57Q63 33 67 37L75 44H50Z"
                }
                fill={p.glass}
              />
              <path
                d={
                  suv ? "M33 30L28 40M56 30L66 40" : "M38 34L32 42M56 34L66 42"
                }
                fill="none"
                stroke={p.highlight}
                strokeWidth=".8"
                opacity=".55"
              />
              <path
                d="M26 46L27 54M49 45V61Q49 63 52 63H66M72 46L74 53M35 63H64M9 51Q46 48 90 51"
                fill="none"
                strokeWidth=".45"
              />
              <path d="M32 49H37M56 49H61" stroke={p.metal} strokeWidth="1" />
              <path d="M72 44L79 44 80 47H74Z" fill={p.body} />
              <path
                d="M86 49L95 51 95 54 85 52Z"
                fill={p.light}
                strokeWidth=".25"
              />
              <path
                d="M5 51L14 49 14 52 5 55Z"
                fill={p.red}
                strokeWidth=".25"
              />
              <path d="M6 61H11M89 61H96" stroke={p.trim} strokeWidth="1.7" />
              {suv && (
                <>
                  <path
                    d="M28 24H65M31 23V25M61 23V25"
                    fill="none"
                    stroke={p.trim}
                    strokeWidth=".9"
                  />
                  <path d="M35 65H65" stroke={p.trim} strokeWidth="2" />
                </>
              )}
            </>
          )}
          <path
            d={`M12 66A11 ${11 / p.elevation} 0 0 1 34 66M66 66A11 ${11 / p.elevation} 0 0 1 88 66`}
            fill="none"
            stroke={p.trim}
            strokeWidth={suv ? 1.8 : 0.85}
          />
          <path d="M35 65H65" stroke={p.highlight} strokeWidth=".65" />
          <Wheel x={23} y={67} r={8.8} p={p} />
          <Wheel x={77} y={67} r={8.8} p={p} />
        </>
      )}
    </>
  );
}

function Motorcycle({ view, p }: { view: VehicleView; p: Paint }) {
  return view === "top" ? (
    <>
      <Tire x={45} y={3} w={10} h={21} p={p} />
      <Tire x={43.5} y={77} w={13} h={20} p={p} />
      <path d="M44 12Q50 8 56 12L55 28H45Z" fill={p.body} />
      <path d="M39 30L32 47 37 67 42 78H58L63 67 68 47 61 30Z" fill={p.dark} />
      <path d="M36 29Q50 15 64 29L65 38 59 48H41L35 38Z" fill={p.body} />
      <path d="M42 23Q50 18 58 23L60 29H40Z" fill={p.glass} />
      <path
        d="M36 34L26 29M64 34L74 29M26 29L21 30M74 29L79 30"
        stroke={p.trim}
        strokeWidth="2"
      />
      <path d="M27 27L23 20M73 27L77 20" strokeWidth=".8" />
      <ellipse cx="21" cy="19" rx="5" ry="2.5" fill={p.dark} />
      <ellipse cx="79" cy="19" rx="5" ry="2.5" fill={p.dark} />
      <path d="M41 39Q50 33 59 39L59 52Q50 59 41 52Z" fill={p.body} />
      <circle cx="50" cy="42" r="2.4" fill={p.metal} strokeWidth=".4" />
      <path d="M43 57Q50 53 57 57L58 68 54 79H46L42 68Z" fill={p.dark} />
      <path
        d="M44 61Q50 59 56 61M44 66Q50 64 56 66"
        fill="none"
        stroke={p.trim}
        strokeWidth=".4"
      />
      <path d="M40 74L43 87H57L60 74 54 79H46Z" fill={p.body} />
      <path d="M45 86H55" stroke={p.red} strokeWidth="2" />
      <path d="M36 57L33 77 37 80 40 62Z" fill={p.metal} />
      <path d="M36 65H29M64 65H71" stroke={p.trim} strokeWidth="2" />
    </>
  ) : (
    <>
      <Wheel x={21} y={71} r={13} p={p} />
      <Wheel x={80} y={71} r={13} p={p} />
      <circle
        transform={roundDetailTransform(80, 71, p.elevation)}
        cx="80"
        cy="71"
        r="7.8"
        fill="none"
        stroke={p.metal}
        strokeWidth=".6"
      />
      <path
        d="M21 71L44 51 58 70H21L47 57M58 70L64 44"
        fill="none"
        stroke={p.trim}
        strokeWidth="2"
      />
      <path d="M66 38L80 71M70 41L83 68" stroke={p.metal} strokeWidth="2" />
      <path
        d="M65 40L61 29 56 28M62 30L69 29"
        fill="none"
        stroke={p.dark}
        strokeWidth="1.8"
      />
      <path d="M18 45L37 45 43 49 30 52 19 50Z" fill={p.body} />
      <path d="M25 44L39 45 44 48H25Z" fill={p.dark} />
      <path d="M42 45Q47 34 57 37L65 44 58 54H43Z" fill={p.body} />
      <path d="M59 42L67 35 73 41 67 52 61 64 51 64 55 51Z" fill={p.body} />
      <path d="M68 35L65 28 70 29 74 38" fill={p.glass} />
      <path d="M68 41L72 42 70 45H67Z" fill={p.light} />
      <path d="M40 55L49 54 55 61 51 69H40L35 63Z" fill={p.metal} />
      <path d="M41 58H48M39 61H51M39 64H51M44 54L41 69" strokeWidth=".45" />
      <circle
        transform={roundDetailTransform(48, 64, p.elevation)}
        cx="48"
        cy="64"
        r="3"
        fill={p.trim}
      />
      <path
        d="M54 67L65 72 69 70 58 64M33 68L22 69 23 74H48L54 71"
        fill={p.metal}
      />
      <path
        d="M70 60Q80 54 87 61"
        fill="none"
        stroke={p.body}
        strokeWidth="2.4"
      />
      <path
        d="M17 48L14 55M21 51L26 61M40 54L32 65"
        stroke={p.trim}
        strokeWidth="1"
      />
      <path d="M17 47H22" stroke={p.red} strokeWidth="1.5" />
    </>
  );
}

function Bicycle({ view, p }: { view: VehicleView; p: Paint }) {
  return view === "top" ? (
    <>
      <Tire x={47.2} y={5} w={5.6} h={20} p={p} />
      <Tire x={47.2} y={73.8} w={5.6} h={20} p={p} />
      <path d="M35 26H65" stroke={p.trim} strokeWidth="2.6" />
      <rect x={30.5} y={24.3} width={7} height={3.4} rx={1} fill={p.dark} />
      <rect x={62.5} y={24.3} width={7} height={3.4} rx={1} fill={p.dark} />
      <path d="M50 27V15" stroke={p.trim} strokeWidth="2" />
      <circle cx={50} cy={26} r={2} fill={p.metal} strokeWidth=".35" />
      <circle cx={50} cy={15} r={1.4} fill={p.metal} strokeWidth=".3" />
      <rect x={48.3} y={28} width={3.4} height={40} rx={1.7} fill={p.body} strokeWidth=".45" />
      <path
        d="M50 28.5V67.5"
        stroke={p.trim}
        strokeWidth="1"
        opacity=".55"
        fill="none"
      />
      <path d="M50 58V61" stroke={p.metal} strokeWidth="1.8" />
      <path
        d="M50 61Q53.8 63 53.8 68.5Q53.8 73 50 74Q46.2 73 46.2 68.5Q46.2 63 50 61Z"
        fill={p.dark}
        strokeWidth=".45"
      />
      <circle cx={50} cy={50} r={3.6} fill={p.metal} strokeWidth=".45" />
      <path d="M41 50H59" stroke={p.dark} strokeWidth="1.2" />
      <rect x={37} y={48.6} width={8} height={2.8} rx={1} fill={p.dark} />
      <rect x={55} y={48.6} width={8} height={2.8} rx={1} fill={p.dark} />
      <path
        d="M47.6 53V84M52.4 53V84"
        stroke={p.trim}
        strokeWidth="1.2"
        opacity=".8"
        fill="none"
      />
      <circle cx={50} cy={84} r={1.6} fill={p.metal} strokeWidth=".3" />
      <path d="M52.5 54L58 61" stroke={p.dark} strokeWidth="1.2" />
      <rect
        x={47.9}
        y={21.2}
        width={4.2}
        height={2.6}
        rx={0.8}
        fill={p.light}
        strokeWidth=".3"
      />
    </>
  ) : (
    <>
      <SpokedWheel x={79} y={70} r={12.5} p={p} />
      <SpokedWheel x={24} y={70} r={12.5} p={p} />
      <path
        d="M68.4 64.5A12.9 19 0 0 1 90.8 64.6"
        fill="none"
        stroke={p.body}
        strokeWidth="2.2"
      />
      <path
        d="M12.2 64.5A12.9 19 0 0 1 35.8 64.6"
        fill="none"
        stroke={p.body}
        strokeWidth="2.2"
      />
      <path d="M51 60.5L24 66.5M51 73.5L24 73.5" stroke={p.metal} strokeWidth=".7" />
      <g transform={roundDetailTransform(51, 67, p.elevation)}>
        <circle cx={51} cy={67} r={6.2} fill="none" stroke={p.trim} strokeWidth="1.7" />
        <circle cx={51} cy={67} r={1.7} fill={p.metal} strokeWidth=".3" />
      </g>
      <path d="M45.5 72.8L51 67M56.5 61.2L51 67" stroke={p.dark} strokeWidth="1.7" />
      <rect x={41.8} y={71.9} width={7.4} height={1.8} rx={0.7} fill={p.dark} stroke="none" />
      <rect x={52.8} y={60.3} width={7.4} height={1.8} rx={0.7} fill={p.dark} stroke="none" />
      <path
        d="M72.5 39L51.5 66.5M71 38.5L37 42.5M51.5 66.5L34 37.5M51.5 67.5L24.5 70M36 43.5L24.7 69"
        fill="none"
        stroke={p.body}
        strokeWidth="2.6"
      />
      <path d="M71.5 40.5L52.5 64L38.5 42.5Z" fill={p.body} strokeWidth=".4" />
      <path
        d="M52.3 68.3L25.3 70.4M36.8 44.3L25.5 69.5"
        fill="none"
        stroke={p.trim}
        strokeWidth="1"
        opacity=".6"
      />
      <path d="M73.5 34L71 44" stroke={p.trim} strokeWidth="3" />
      <path d="M72.8 44L79 69M74.8 43.5L80.5 68.5" stroke={p.body} strokeWidth="2.1" />
      <path d="M72 33.5L69.5 29.5" stroke={p.trim} strokeWidth="2" />
      <path
        d="M69.5 29.5Q65.5 27 62.5 30.5"
        fill="none"
        stroke={p.body}
        strokeWidth="2.2"
      />
      <path
        d="M62.5 30.5L59.5 31.5"
        stroke={p.dark}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path d="M67 28.5L65 30" stroke={p.dark} strokeWidth="1.4" />
      <path
        d="M26 34Q31 30.8 36.5 33.6Q37.6 35 35.8 35.6Q30 36.4 26.8 35.4Q25 35 26 34Z"
        fill={p.dark}
        strokeWidth=".4"
      />
      <path d="M35 41L33 36" stroke={p.metal} strokeWidth="1.6" />
      <path d="M49 68L56 76" stroke={p.dark} strokeWidth="1.3" />
      <g transform={roundDetailTransform(73, 31, p.elevation)}>
        <circle cx={73} cy={31} r={1.7} fill={p.light} strokeWidth=".35" />
      </g>
    </>
  );
}

function Escooter({ view, p }: { view: VehicleView; p: Paint }) {
  return view === "top" ? (
    <>
      <Tire x={47.4} y={2} w={5.2} h={12} p={p} />
      <path
        d="M45.4 4.6A5.2 5.2 0 0 1 54.6 4.6"
        fill="none"
        stroke={p.trim}
        strokeWidth="1.4"
      />
      <path d="M50 28.5V17.5" stroke={p.trim} strokeWidth="3" />
      <path d="M36 17.5H64" stroke={p.body} strokeWidth="3" />
      <rect x={31} y={15.9} width={7} height={3.2} rx={1.2} fill={p.dark} />
      <rect x={62} y={15.9} width={7} height={3.2} rx={1.2} fill={p.dark} />
      <rect
        x={46}
        y={16.1}
        width={8}
        height={2.8}
        rx={0.8}
        fill={p.dark}
        strokeWidth=".35"
      />
      <rect x={46.8} y={16.7} width={6.4} height={1.6} rx={0.5} fill={p.glass} stroke="none" />
      <rect x={41.5} y={29} width={17} height={46} rx={6} fill={p.body} strokeWidth=".55" />
      <rect x={43} y={31} width={14} height={42} rx={4.5} fill={p.dark} strokeWidth=".3" />
      <Tire x={47.4} y={75} w={5.2} h={12} p={p} />
      <path
        d="M44.8 77.6A5.6 5.6 0 0 1 55.2 77.6"
        fill="none"
        stroke={p.trim}
        strokeWidth="1.4"
      />
      <path d="M53 36L57.5 43" stroke={p.dark} strokeWidth="1.2" />
    </>
  ) : (
    <>
      <Wheel x={87} y={71.5} r={6.5} p={p} />
      <Wheel x={13} y={71.5} r={6.5} p={p} />
      <path
        d="M80.1 67.5A8 10.7 0 0 1 93.9 67.5M6.1 67.5A8 10.7 0 0 1 19.9 67.5"
        fill="none"
        stroke={p.body}
        strokeWidth="2"
      />
      <path d="M16 63L14 68" stroke={p.metal} strokeWidth="1.5" />
      <path
        d="M18 60.5H82Q85.5 60.5 85.5 63V66Q85.5 68.5 82 68.5H18Q14.5 68.5 14.5 66V63Q14.5 60.5 18 60.5Z"
        fill={p.body}
        strokeWidth=".55"
      />
      <path d="M16.5 60H83.5" stroke={p.dark} strokeWidth="2.2" />
      <path d="M84.5 63.5L88.5 23.8" stroke={p.trim} strokeWidth="3" />
      <path
        d="M84.5 63.5L88.5 23.8"
        stroke={p.body}
        strokeWidth="1.6"
        opacity=".6"
        fill="none"
      />
      <g transform={roundDetailTransform(85.7, 54, p.elevation)}>
        <circle cx={85.7} cy={54} r={1.8} fill={p.metal} strokeWidth=".35" />
      </g>
      <path d="M80 23H97" stroke={p.body} strokeWidth="3.2" />
      <g transform={roundDetailTransform(80.5, 23, p.elevation)}>
        <circle cx={80.5} cy={23} r={2.3} fill={p.dark} strokeWidth=".35" />
      </g>
      <g transform={roundDetailTransform(96, 23, p.elevation)}>
        <circle cx={96} cy={23} r={2.3} fill={p.dark} strokeWidth=".35" />
      </g>
      <rect
        x={86}
        y={19}
        width={5.4}
        height={3.2}
        rx={0.7}
        fill={p.dark}
        strokeWidth=".35"
      />
      <rect x={86.7} y={19.6} width={4} height={1.8} rx={0.4} fill={p.glass} stroke="none" />
      <g transform={roundDetailTransform(90.8, 33.5, p.elevation)}>
        <circle cx={90.8} cy={33.5} r={1.9} fill={p.light} strokeWidth=".35" />
      </g>
      <rect x={13.9} y={57.6} width={3.2} height={2.1} rx={0.5} fill={p.red} strokeWidth=".25" />
      <path d="M30 68L33 75" stroke={p.dark} strokeWidth="1.2" />
    </>
  );
}

function Tricycle({ view, p }: { view: VehicleView; p: Paint }) {
  return view === "top" ? (
    <>
      <Tire x={46.9} y={2.5} w={6.2} h={21} p={p} />
      <Tire x={15.9} y={67.5} w={6.2} h={21} p={p} />
      <Tire x={77.9} y={67.5} w={6.2} h={21} p={p} />
      <path d="M33 27H67" stroke={p.trim} strokeWidth="2.6" />
      <rect x={28.5} y={25.3} width={7.5} height={3.4} rx={1} fill={p.dark} />
      <rect x={64} y={25.3} width={7.5} height={3.4} rx={1} fill={p.dark} />
      <path d="M50 28.5V13.5" stroke={p.trim} strokeWidth="2" />
      <circle cx={50} cy={27} r={2} fill={p.metal} strokeWidth=".35" />
      <circle cx={50} cy={13.5} r={1.5} fill={p.metal} strokeWidth=".3" />
      <path d="M50 29V46" stroke={p.body} strokeWidth="3.4" />
      <rect x={48.3} y={29} width={3.4} height={17} rx={1.7} fill={p.body} strokeWidth=".45" />
      <path d="M42 39H58" stroke={p.dark} strokeWidth="1.1" />
      <circle cx={50} cy={39} r={2.8} fill={p.metal} strokeWidth=".45" />
      <rect x={38.5} y={37.7} width={7} height={2.6} rx={1} fill={p.dark} />
      <rect x={54.5} y={37.7} width={7} height={2.6} rx={1} fill={p.dark} />
      <path
        d="M50 40Q53.5 41.5 53.5 45Q53.5 47.5 50 48.3Q46.5 47.5 46.5 45Q46.5 41.5 50 40Z"
        fill={p.dark}
        strokeWidth=".45"
      />
      <path d="M16 78H24M76 78H84" stroke={p.trim} strokeWidth="1.8" />
      <rect x={24} y={48} width={52} height={50} rx={1.5} fill={p.body} strokeWidth=".55" />
      <rect
        x={27}
        y={51}
        width={46}
        height={44}
        rx={1}
        fill="none"
        strokeWidth=".45"
      />
      {[34, 41, 48, 55, 62, 69].map((x) => (
        <path key={x} d={`M${x} 52V94`} fill="none" strokeWidth=".45" opacity=".55" />
      ))}
      <rect x={24.5} y={93.5} width={3} height={2.2} rx={0.5} fill={p.red} strokeWidth=".25" />
      <rect x={72.5} y={93.5} width={3} height={2.2} rx={0.5} fill={p.red} strokeWidth=".25" />
      <rect
        x={47.8}
        y={23.4}
        width={4.4}
        height={2.4}
        rx={0.7}
        fill={p.light}
        strokeWidth=".3"
      />
    </>
  ) : (
    <>
      <SpokedWheel x={31.5} y={68} r={11.5} p={p} dim />
      <SpokedWheel x={80} y={68} r={11.5} p={p} />
      <path
        d="M68.4 62.6A12.8 19.4 0 0 1 91.7 62.6"
        fill="none"
        stroke={p.body}
        strokeWidth="2.2"
      />
      <path
        d="M72 43L60 57M71 44Q63 52 57 53M70 46Q63 55 57 55"
        fill="none"
        stroke={p.body}
        strokeWidth="2.6"
      />
      <path d="M74.5 34L71.5 46" stroke={p.trim} strokeWidth="3.2" />
      <path d="M73.8 45.5L80 68M75.6 44.5L81.5 67.5" stroke={p.body} strokeWidth="2.1" />
      <path
        d="M74.5 33.5Q70.5 30.5 66.5 33"
        fill="none"
        stroke={p.body}
        strokeWidth="2.2"
      />
      <path
        d="M66.5 33L63.2 34.2"
        stroke={p.dark}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <g transform={roundDetailTransform(74.5, 31.5, p.elevation)}>
        <circle cx={74.5} cy={31.5} r={1.8} fill={p.light} strokeWidth=".35" />
      </g>
      <path d="M63 46L61 40" stroke={p.trim} strokeWidth="2" />
      <path
        d="M56.5 36.8Q61 34.2 65.5 36.4Q66.6 37.8 64.8 38.5Q60 39.3 57.2 38.3Q55.6 37.9 56.5 36.8Z"
        fill={p.dark}
        strokeWidth=".4"
      />
      <g transform={roundDetailTransform(64, 56, p.elevation)}>
        <circle cx={64} cy={56} r={5.4} fill="none" stroke={p.trim} strokeWidth="1.7" />
        <circle cx={64} cy={56} r={1.6} fill={p.metal} strokeWidth=".3" />
      </g>
      <path d="M58.5 61.5L64 56M69.5 50.5L64 56" stroke={p.dark} strokeWidth="1.7" />
      <rect x={55} y={60.6} width={7} height={1.8} rx={0.7} fill={p.dark} stroke="none" />
      <rect x={66} y={49.6} width={7} height={1.8} rx={0.7} fill={p.dark} stroke="none" />
      <path d="M14 40.5L54 40.5" stroke={p.trim} strokeWidth="1" opacity=".7" />
      <rect x={12} y={43} width={44} height={10} rx={0.8} fill={p.body} strokeWidth=".55" />
      {[20, 28, 36, 44, 52].map((x) => (
        <path key={x} d={`M${x} 44V52`} fill="none" strokeWidth=".45" opacity=".55" />
      ))}
      <path d="M12 42.5H56M12 53H56" stroke={p.trim} strokeWidth="1.8" />
      <path d="M13 43V53M55 43V53" strokeWidth=".7" />
      <rect x={10.2} y={45} width={2.2} height={3} rx={0.5} fill={p.red} strokeWidth=".25" />
      <SpokedWheel x={26.5} y={68} r={11.5} p={p} />
      <path
        d="M14.9 62.6A12.8 19.4 0 0 1 38.2 62.6"
        fill="none"
        stroke={p.body}
        strokeWidth="2.2"
      />
    </>
  );
}

function Airplane({ view, p }: { view: VehicleView; p: Paint }) {
  return view === "top" ? (
    <>
      <path
        d="M45 35L5 62 3 69 43 56 46 81 32 91 32 95 48 91H52L68 95 68 91 54 81 57 56 97 69 95 62 55 35Z"
        fill={p.body}
      />
      <path
        d="M42 44L9 65 41 55M58 44L91 65 59 55M36 90L47 86M64 90L53 86"
        fill="none"
        strokeWidth=".45"
      />
      <path
        d="M31 50Q28 51 28 55V67Q31 71 34 67V54Q34 51 31 50ZM69 50Q66 51 66 54V67Q69 71 72 67V55Q72 51 69 50Z"
        fill={p.metal}
      />
      <path
        d="M28 55H34M66 55H72M29 67H33M67 67H71"
        stroke={p.dark}
        strokeWidth="1"
      />
      <path
        d="M50 2C46 3 44 11 44 20L45 65Q46 86 50 96Q54 86 55 65L56 20C56 11 54 3 50 2Z"
        fill={p.body}
      />
      <path d="M46.5 14Q50 10 53.5 14L54 19 50 17 46 19Z" fill={p.glass} />
      <path
        d="M50 12V17M47 23L47.5 70M53 23L52.5 70"
        fill="none"
        strokeWidth=".35"
      />
      <path d="M50 73V95" stroke={p.trim} strokeWidth="1.1" />
      <path d="M6 63L4 67M94 63L96 67" stroke={p.red} strokeWidth="1" />
    </>
  ) : (
    <g transform="translate(100 0) scale(-1 1)">
      <path d="M67 48L81 21H87L85 48 95 49 96 53 85 55H70Z" fill={p.body} />
      <path d="M80 44L83 25M74 47L83 46" fill="none" strokeWidth=".4" />
      <path
        d="M4 55Q10 47 21 47H76L93 51Q98 52 95 55L78 59H17Q9 59 4 55Z"
        fill={p.body}
      />
      <path d="M10 50L16 49H22L20 52H9Z" fill={p.glass} />
      <path d="M16 49L15 52" stroke={p.metal} strokeWidth=".45" />
      {[29, 34, 39, 44, 49, 54, 59, 64, 69, 74].map((x) => (
        <rect
          key={x}
          x={x}
          y="50.5"
          width="1.5"
          height="2.1"
          rx=".65"
          fill={p.glass}
          strokeWidth=".2"
        />
      ))}
      <path
        d="M23 50V55H26V50ZM77 51V55H80V51Z"
        fill="none"
        strokeWidth=".35"
      />
      <path d="M37 55L64 74H73L54 55Z" fill={p.body} />
      <path d="M48 59L66 71M40 56H53" fill="none" strokeWidth=".4" />
      <path d="M56 63L70 65Q75 67 70 70H57Q53 68 56 63Z" fill={p.metal} />
      <ellipse
        cx="56.5"
        cy="66.7"
        rx="1.8"
        ry="3.1"
        fill={p.dark}
        strokeWidth=".3"
      />
      <path d="M78 54L91 61H96L87 54Z" fill={p.body} />
      <path
        d="M9 56Q45 60 77 57"
        fill="none"
        stroke={p.highlight}
        strokeWidth=".5"
      />
    </g>
  );
}

function Drone({ view, p }: { view: VehicleView; p: Paint }) {
  return view === "top" ? (
    <>
      {[
        [22, 23],
        [78, 23],
        [22, 77],
        [78, 77],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <path
            d={`M${x < 50 ? 42 : 58} ${y < 50 ? 40 : 61}L${x} ${y}`}
            stroke={p.dark}
            strokeWidth="6"
          />
          <path
            d={`M${x < 50 ? 42 : 58} ${y < 50 ? 40 : 61}L${x} ${y}`}
            stroke={p.body}
            strokeWidth="4"
          />
          <circle
            cx={x}
            cy={y}
            r="17.5"
            fill="none"
            stroke={p.trim}
            strokeWidth=".35"
            opacity=".5"
          />
          <g transform={`rotate(${x === 22 ? -35 : 35} ${x} ${y})`}>
            <path
              d={`M${x} ${y - 2}Q${x - 10} ${y - 6} ${x - 17} ${y - 1}Q${x - 15} ${y + 2} ${x} ${y + 1}Q${x + 10} ${y + 6} ${x + 17} ${y + 1}Q${x + 15} ${y - 2} ${x} ${y - 2}Z`}
              fill={p.dark}
              strokeWidth=".35"
            />
          </g>
          <circle cx={x} cy={y} r="3.3" fill={p.metal} />
          <circle cx={x} cy={y} r="1.4" fill={p.dark} strokeWidth=".3" />
        </g>
      ))}
      <path
        d="M43 30Q50 27 57 30L63 41 61 63 55 72H45L39 63 37 41Z"
        fill={p.body}
      />
      <path
        d="M43 36Q50 34 57 36L57 60Q50 64 43 60Z"
        fill={p.body}
        strokeWidth=".4"
      />
      {[41, 44, 47].map((y) => (
        <path key={y} d={`M45 ${y}H55`} stroke={p.trim} strokeWidth=".6" />
      ))}
      <path d="M44 66L40 72M56 66L60 72" stroke={p.trim} strokeWidth="1.5" />
      <rect x="45" y="68" width="10" height="9" rx="2" fill={p.dark} />
      <circle
        cx="50"
        cy="74"
        r="3"
        fill={p.glass}
        stroke={p.metal}
        strokeWidth=".65"
      />
      <circle cx="49.4" cy="73.4" r=".8" fill={p.highlight} stroke="none" />
      <path d="M40 39L38 42M60 39L62 42" stroke={p.light} strokeWidth="1.5" />
    </>
  ) : (
    <>
      <path d="M21 42L39 51M79 42L61 51" stroke={p.dark} strokeWidth="5" />
      <path d="M21 41L40 48M79 41L60 48" stroke={p.body} strokeWidth="3" />
      <rect x="17" y="36" width="8" height="9" rx="2" fill={p.metal} />
      <rect x="75" y="36" width="8" height="9" rx="2" fill={p.metal} />
      <path
        d="M3 35Q13 32 21 35Q30 32 40 35L40 36H3ZM60 35Q70 32 79 35Q87 32 97 35V36H60Z"
        fill={p.dark}
        strokeWidth=".35"
      />
      <path
        d="M38 57L31 71H24M62 57L69 71H76"
        fill="none"
        stroke={p.trim}
        strokeWidth="2.2"
      />
      <path d="M34 46L39 39H61L67 46 63 57 55 61H45L37 57Z" fill={p.body} />
      <path
        d="M39 45H61M41 48H46M41 50H46M41 52H46"
        fill="none"
        strokeWidth=".5"
      />
      <path
        d="M46 60V66H54V60"
        fill="none"
        stroke={p.metal}
        strokeWidth="1.5"
      />
      <rect x="43" y="64" width="14" height="10" rx="2.5" fill={p.dark} />
      <circle
        cx="50"
        cy="69"
        r="3.6"
        fill={p.glass}
        stroke={p.metal}
        strokeWidth=".65"
      />
      <circle cx="49" cy="68" r="1" fill={p.highlight} stroke="none" />
      <path d="M59 46H64" stroke={p.light} strokeWidth="1.4" />
    </>
  );
}

/** Normalized technical illustrations: the nose points up in plan and right in elevation. */
export function VehicleArt({
  asset,
  view,
  color,
  style = "realistic",
  customModelId,
}: {
  asset: VehicleAsset;
  view: VehicleView;
  color: string;
  style?: ArtStyle;
  customModelId?: string;
}) {
  // useId remains unique across every vehicle in a single server-rendered SVG export.
  const id = `vehicle-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  if (asset === "custom")
    return (
      <g data-visual-style={style} data-custom-model={customModelId ?? "missing"}>
        <CustomArt customModelId={customModelId} color={color} />
      </g>
    );
  if (style === "realistic" && renderedArtAvailable(`${asset}-${view}`)) {
    return (
      <RenderedArt
        assetKey={`${asset}-${view}`}
        color={color}
        box={vehicleArtViewBox(asset, view).split(" ").map(Number)}
      />
    );
  }
  const realistic = style === "realistic";
  const cad = style === "cad";
  const p: Paint = {
    elevation: view === "side" ? SIDE_ELEVATION[asset] : 1,
    body: realistic ? `url(#${id}-body)` : cad ? "#f4f6f7" : color,
    glass: realistic ? `url(#${id}-glass)` : cad ? "#59636d" : "#243d50",
    metal: realistic ? `url(#${id}-metal)` : "#bdc7ce",
    dark: cad ? "#333b44" : "#202831",
    trim: cad ? "#68727a" : "#4a5863",
    ink: cad ? "#53616c" : "#304350",
    light: cad ? "#fafcfd" : "#eef6fa",
    red: cad ? "#74808b" : "#a94549",
    highlight: cad ? "#b7c1c8" : "#edf6fb",
  };
  return (
    <g
      data-visual-style={style}
      stroke={p.ink}
      strokeWidth={cad ? 0.45 : style === "stylized" ? 0.8 : 0.55}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {realistic && (
        <defs>
          <linearGradient
            id={`${id}-body`}
            x1="0"
            y1="0"
            x2={view === "top" ? "1" : ".2"}
            y2={view === "top" ? ".15" : "1"}
          >
            <stop offset="0" stopColor={paintTone(color, -0.24)} />
            <stop offset=".17" stopColor={paintTone(color, 0.08)} />
            <stop offset=".42" stopColor={paintTone(color, 0.48)} />
            <stop offset=".53" stopColor={paintTone(color, 0.3)} />
            <stop offset="1" stopColor={paintTone(color, -0.19)} />
          </linearGradient>
          <linearGradient id={`${id}-glass`} x1="0" y1="0" x2=".7" y2="1">
            <stop offset="0" stopColor="#7794a4" />
            <stop offset=".38" stopColor="#344d5e" />
            <stop offset="1" stopColor="#1c2e3b" />
          </linearGradient>
          <linearGradient id={`${id}-metal`} x1="0" y1="0" x2=".8" y2="1">
            <stop offset="0" stopColor="#f0f4f7" />
            <stop offset=".45" stopColor="#b8c5ce" />
            <stop offset=".6" stopColor="#e1e8ec" />
            <stop offset="1" stopColor="#778b99" />
          </linearGradient>
        </defs>
      )}
      <g
        transform={
          view === "side"
            ? `translate(0 ${50 + (SIDE_SHIFT[asset] ?? 0)}) scale(1 ${p.elevation}) translate(0 -50)`
            : undefined
        }
      >
        {asset === "airplane" ? (
          <Airplane view={view} p={p} />
        ) : asset === "drone" ? (
          <Drone view={view} p={p} />
        ) : asset === "motorcycle" ? (
          <Motorcycle view={view} p={p} />
        ) : asset === "bicycle" ? (
          <Bicycle view={view} p={p} />
        ) : asset === "escooter" ? (
          <Escooter view={view} p={p} />
        ) : asset === "tricycle" ? (
          <Tricycle view={view} p={p} />
        ) : view === "top" ? (
          <RoadTop asset={asset} p={p} />
        ) : (
          <RoadSide asset={asset} p={p} />
        )}
      </g>
    </g>
  );
}
