import { useId } from "react";
import type { ComponentArtStyle } from "./ComponentArt";

/** Original concept illustrations, not manufacturer mechanical drawings. */
export function HorizonComponentArt({
  asset,
  color,
  style,
}: {
  asset: string;
  color: string;
  style: ComponentArtStyle;
}) {
  const id = `horizon-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const cad = style === "cad";
  const fill = (name: string, flat: string) =>
    cad ? "#edf3f7" : style === "realistic" ? `url(#${id}-${name})` : flat;
  const dark = fill("dark", "#29333e"),
    metal = fill("metal", "#bbc5ce");
  const gold = cad ? "#8095a5" : "#b9a377";
  const mark = cad ? "#334b60" : "#c4ccd3";
  const chip = asset
    .replace("horizonjourney", "J")
    .replace("sip", " SiP")
    .toUpperCase();
  return (
    <g
      data-art-style={style}
      data-visual-style={style}
      stroke={cad ? "#526575" : "#26343e"}
      strokeWidth={cad ? 0.65 : 0.35}
      strokeLinejoin="round"
    >
      {!cad && style === "realistic" && (
        <defs>
          <linearGradient id={`${id}-dark`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#596571" />
            <stop offset=".4" stopColor="#2c3641" />
            <stop offset="1" stopColor="#121b24" />
          </linearGradient>
          <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#e7edf1" />
            <stop offset=".38" stopColor="#a7b6c2" />
            <stop offset=".7" stopColor="#d9e1e7" />
            <stop offset="1" stopColor="#718492" />
          </linearGradient>
        </defs>
      )}
      {asset === "horizonmatrix6" ? (
        <>
          <path d="M8 29L79 19L94 31V68L20 81L8 70Z" fill={dark} />
          <path d="M8 29L79 19L94 31L20 44Z" fill={metal} />
          {Array.from({ length: 12 }, (_, n) => (
            <path
              key={n}
              d={`M${14 + n * 5.9} ${29 - n * 0.8}l10 9v24l-3 1V39l-10-8Z`}
              fill={metal}
            />
          ))}
          <path d="M20 67L94 55V70L20 82Z" fill={dark} />
          {[29, 47, 65, 81].map((x, n) => (
            <g key={x}>
              <path
                d={`M${x} ${70 - n * 3}l11-2v7l-11 2Z`}
                fill={n < 2 ? gold : metal}
              />
              <path d={`M${x + 2} ${72 - n * 3}l7-1`} stroke={mark} />
            </g>
          ))}
          <text
            x="50"
            y="54"
            fill={mark}
            stroke="none"
            fontSize="5"
            textAnchor="middle"
            transform="rotate(-9 50 54)"
          >
            MATRIX 6
          </text>
        </>
      ) : asset === "horizonmono6" ? (
        <>
          <path d="M17 31L66 21L86 35V73L33 83L17 69Z" fill={dark} />
          <path d="M17 31L66 21L86 35L34 47Z" fill={metal} />
          <path d="M10 69L23 66L34 76L87 65L94 71L33 87Z" fill={metal} />
          <path d="M27 28L34 16H57L64 23" fill={metal} />
          <ellipse cx="59" cy="55" rx="22" ry="20" fill={dark} />
          <ellipse cx="61" cy="55" rx="18" ry="17" fill={metal} />
          <ellipse
            cx="62"
            cy="55"
            rx="15"
            ry="14"
            fill={cad ? "#b5c8d7" : "#122936"}
          />
          <ellipse
            cx="62"
            cy="55"
            rx="10"
            ry="10"
            fill={cad ? "#edf3f7" : "#264b61"}
          />
          <path
            d="M53 51Q56 43 66 47"
            fill="none"
            stroke={cad ? mark : "#8ec9dc"}
            strokeWidth="2"
          />
          <circle cx="69" cy="61" r="2" fill={cad ? mark : "#517f98"} />
          <text
            x="36"
            y="39"
            fill={mark}
            stroke="none"
            fontSize="4"
            transform="rotate(-12 36 39)"
          >
            MONO 6
          </text>
        </>
      ) : (
        <>
          <path
            d="M17 24L69 14L87 28V73L32 86L17 72Z"
            fill={cad ? "#d3dfe7" : "#345149"}
          />
          <path d="M17 69L32 81L87 68V74L32 87L17 74Z" fill={dark} />
          {Array.from({ length: 12 }, (_, n) => (
            <g key={n}>
              <path
                d={`M${35 + n * 4} ${80 - n * 0.94}v4`}
                stroke={gold}
                strokeWidth="2"
              />
              <path
                d={`M20 ${29 + n * 3.5}l4 3`}
                stroke={gold}
                strokeWidth="1.5"
              />
            </g>
          ))}
          <path d="M25 29L68 21L79 30V65L37 75L25 64Z" fill={dark} />
          <path
            d="M29 31L67 24L75 31L37 40Z"
            fill={cad ? "#edf3f7" : "#52616c"}
            stroke="none"
          />
          <circle cx="32" cy="60" r="1.4" fill={mark} />
          <g
            fill={mark}
            stroke="none"
            fontFamily="Arial, sans-serif"
            textAnchor="middle"
            transform="rotate(-11 52 50)"
          >
            <text x="53" y="48" fontSize="4" letterSpacing=".8">
              HORIZON
            </text>
            <text
              x="53"
              y="59"
              fontSize={chip.includes("SIP") ? 7 : 10}
              fontWeight="600"
            >
              {chip}
            </text>
          </g>
          {asset.endsWith("sip") && (
            <path
              d="M70 32L77 31V40L70 42Z M70 46L77 44V53L70 55Z"
              fill={metal}
            />
          )}
        </>
      )}
      <path d="M28 91H73" stroke={cad ? "#8095a5" : color} strokeWidth="1.5" />
    </g>
  );
}
