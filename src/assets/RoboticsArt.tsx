import { useId, type ReactNode } from "react";
import type { ComponentArtStyle } from "./ComponentArt";

/** Original robotics portraits in the shared 100 × 100 component drawing space. */
export function RoboticsArt({
  asset,
  color,
  style,
}: {
  asset: string;
  color: string;
  style: ComponentArtStyle;
}) {
  const id = `robotics-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const cad = style === "cad";
  const finish = (name: string, flat: string) =>
    cad ? "#F8FAFC" : style === "realistic" ? `url(#${id}-${name})` : flat;
  const shell = finish("shell", "#DCE6EC"),
    metal = finish("metal", "#91A8B8"),
    accent = finish("accent", color),
    dark = finish("dark", "#263A49"),
    glass = finish("glass", "#376A82");
  const detail = cad ? "#526575" : "#7995A5";
  const bolt = (x: number, y: number, r = 1.2) => (
    <g key={`${x}-${y}`}>
      <circle cx={x} cy={y} r={r} fill={metal} strokeWidth=".5" />
      <path d={`M${x - r * 0.5} ${y}h${r}`} strokeWidth=".5" />
    </g>
  );
  const joint = (x: number, y: number, r = 5) => (
    <g>
      <circle cx={x} cy={y} r={r} fill={dark} />
      <circle cx={x} cy={y} r={r * 0.65} fill={metal} />
      {bolt(x, y, r * 0.2)}
    </g>
  );
  const lens = (x: number, y: number, r = 2) => (
    <g>
      <circle cx={x} cy={y} r={r + 1} fill={dark} />
      <circle cx={x} cy={y} r={r} fill={glass} />
    </g>
  );
  const beam = (d: string, width = 8, fill = metal) => (
    <g>
      <path
        d={d}
        fill="none"
        stroke="#334B60"
        strokeWidth={width + 1.5}
        strokeLinecap="round"
      />
      <path
        d={d}
        fill="none"
        stroke={fill}
        strokeWidth={width}
        strokeLinecap="round"
      />
    </g>
  );
  let art: ReactNode;
  switch (asset) {
    case "humanoid":
      art = (
        <>
          {[-1, 1].map((s) => (
            <g key={s}>
              {beam(
                `M${50 + s * 12} 53L${50 + s * 14} 72L${50 + s * 13} 91`,
                9,
                shell,
              )}
              {joint(50 + s * 14, 72, 4)}
              <path d={`M${50 + s * 13 - 5} 88h10l2 8h-16z`} fill={dark} />
              {beam(
                `M${50 + s * 20} 30L${50 + s * 27} 46L${50 + s * 29} 62`,
                7,
                shell,
              )}
              {joint(50 + s * 27, 46, 3.6)}
              <rect
                x={50 + s * 29 - 3.5}
                y="60"
                width="7"
                height="9"
                rx="2.5"
                fill={metal}
              />
            </g>
          ))}
          <path d="M32 27Q50 22 68 27L65 49L60 57H40L35 49Z" fill={shell} />
          <path d="M36 29L50 26L64 29L61 39H39Z" fill={accent} />
          <path d="M40 45h20v8H40z" fill={dark} />
          <path d="M46 23v-5h8v5" fill={metal} />
          <rect x="40" y="5" width="20" height="17" rx="6" fill={shell} />
          <path d="M42 11h16v6H42z" fill={glass} />
          {lens(45.5, 14, 1)}
          {lens(54.5, 14, 1)}
          {bolt(37, 30)}
          {bolt(63, 30)}
          <path d="M44 42h12M43 48h14" stroke={detail} />
        </>
      );
      break;
    case "robotdog":
      art = (
        <>
          <g opacity={cad ? 1 : 0.65}>
            {beam("M23 48L17 67L27 85", 6, dark)}
            {beam("M69 49L61 67L73 84", 6, dark)}
            <path
              d="M22 85h11M69 84h10"
              stroke={dark}
              strokeWidth="4"
              strokeLinecap="round"
            />
          </g>
          <path d="M16 29L64 26L79 34L75 54L20 56L12 44Z" fill={shell} />
          <path d="M20 30L61 29L68 35L27 37Z" fill={accent} />
          <path d="M24 41h31v9H24z" fill={dark} />
          {[30, 36, 42, 48].map((x) => (
            <path key={x} d={`M${x} 43v5`} stroke={detail} />
          ))}
          <path d="M77 31L91 35L94 47L78 50Z" fill={metal} />
          {lens(87, 40, 2.7)}
          {beam("M25 51L36 69L28 88", 7, shell)}
          {beam("M69 51L81 66L71 88", 7, shell)}
          {joint(25, 51)}
          {joint(69, 51)}
          {joint(36, 69, 3.5)}
          {joint(81, 66, 3.5)}
          <path
            d="M23 90h12M67 90h12"
            stroke={dark}
            strokeWidth="4"
            strokeLinecap="round"
          />
          {bolt(18, 38)}
          {bolt(71, 37)}
          <path d="M16 33L8 27" stroke={dark} strokeWidth="3" />
        </>
      );
      break;
    case "deliveryrobot":
      art = (
        <>
          {[25, 73].map((x) => (
            <g key={x}>
              <ellipse cx={x} cy="81" rx="11" ry="10" fill={dark} />
              <ellipse cx={x} cy="81" rx="5" ry="5" fill={metal} />
              {bolt(x, 81)}
            </g>
          ))}
          <path d="M18 34L65 26L84 38V76L35 87L18 75Z" fill={shell} />
          <path d="M35 46L84 38V76L35 87Z" fill={metal} />
          <path d="M20 35L65 29L81 39L35 46Z" fill={accent} />
          <path d="M38 51L78 44V68L38 77Z" fill={shell} />
          <path d="M39 73L77 65M25 51v17" stroke={detail} />
          <rect x="50" y="53" width="16" height="6" rx="2" fill={dark} />
          {beam("M60 29V16", 3, dark)}
          <rect x="47" y="9" width="25" height="11" rx="4" fill={accent} />
          {lens(53, 14, 2)}
          {lens(65, 14, 2)}
          <path
            d="M19 73L35 81L83 71"
            fill="none"
            stroke={dark}
            strokeWidth="4"
          />
          {bolt(40, 51)}
          {bolt(76, 44)}
        </>
      );
      break;
    case "trackedrover":
      art = (
        <>
          <path d="M10 36L70 30L90 41V64L29 72L10 58Z" fill={dark} />
          <path
            d="M24 44L83 39Q96 39 95 57Q93 75 80 77L25 84Q13 84 13 66Q14 48 24 44Z"
            fill={dark}
          />
          {[26, 41, 56, 71, 84].map((x, n) => (
            <g key={x}>
              <ellipse cx={x} cy={68 - n * 1.3} rx="8" ry="10" fill={metal} />
              {bolt(x, 68 - n * 1.3, 2)}
            </g>
          ))}
          {[22, 31, 40, 49, 58, 67, 76, 85].map((x) => (
            <path
              key={x}
              d={`M${x} ${47 - (x - 22) * 0.09}l-2 5M${x} ${81 - (x - 22) * 0.11}l-2 -5`}
              stroke={detail}
              strokeWidth="2"
            />
          ))}
          <path d="M17 29L65 21L84 32L31 41Z" fill={shell} />
          <path d="M31 41L84 32V46L31 56Z" fill={accent} />
          <path d="M17 29L31 41V56L17 46Z" fill={metal} />
          <rect x="39" y="20" width="18" height="11" rx="3" fill={dark} />
          {lens(49, 23, 2.4)}
          {bolt(23, 32)}
          {bolt(75, 34)}
        </>
      );
      break;
    case "robotarm":
      art = (
        <>
          <ellipse cx="34" cy="89" rx="23" ry="7" fill={dark} />
          <path d="M17 78h34v11H17Z" fill={metal} />
          <ellipse cx="34" cy="78" rx="17" ry="5" fill={accent} />
          {beam("M34 74L27 43L59 21L75 39", 12, shell)}
          {joint(34, 74, 9)}
          {joint(27, 43, 8)}
          {joint(59, 21, 7)}
          {joint(75, 39, 5.5)}
          <path
            d="M35 68L30 45L59 25"
            fill="none"
            stroke={accent}
            strokeWidth="4"
          />
          <path
            d="M73 44L68 53L75 60M79 43L86 49L84 58"
            fill="none"
            stroke={dark}
            strokeWidth="4"
          />
          {[22, 34, 46].map((x) => bolt(x, 84))}
        </>
      );
      break;
    case "robotichand":
      art = (
        <>
          {[32, 43, 54, 65].map((x, n) => (
            <g key={x}>
              {beam(`M${x} 53V${[22, 13, 17, 28][n]}`, 7, shell)}
              {[36, 45].map((y) => (
                <path key={y} d={`M${x - 3} ${y}h6`} stroke={detail} />
              ))}
              {joint(x, [27, 20, 24, 33][n], 2.7)}
            </g>
          ))}
          {beam("M33 61L19 51L16 38", 8, shell)}
          {joint(20, 51, 3)}
          <path d="M29 47H70V67L61 80H39L29 68Z" fill={shell} />
          <path d="M35 53H64V65L57 72H42Z" fill={accent} />
          <path d="M39 79h22v13H39z" fill={metal} />
          <path d="M40 86h20" stroke={dark} strokeWidth="3" />
          {bolt(34, 51)}
          {bolt(65, 51)}
        </>
      );
      break;
    case "robotgripper":
      art = (
        <>
          <rect x="23" y="50" width="54" height="25" rx="5" fill={shell} />
          <rect x="28" y="55" width="44" height="7" rx="2" fill={dark} />
          {[-1, 1].map((s) => (
            <g key={s}>
              <path
                d={s < 0 ? "M29 58V18H40V28H36V58Z" : "M71 58V18H60V28H64V58Z"}
                fill={metal}
              />
              <rect
                x={s < 0 ? 35 : 60}
                y="19"
                width="5"
                height="15"
                fill={dark}
              />
              {bolt(s < 0 ? 30 : 70, 68)}
            </g>
          ))}
          <rect x="38" y="76" width="24" height="12" rx="3" fill={accent} />
          <ellipse cx="50" cy="88" rx="12" ry="3" fill={metal} />
          {bolt(50, 68)}
        </>
      );
      break;
    case "jointactuator":
    case "rotaryencoder":
    case "forcetorquesensor": {
      const actuator = asset === "jointactuator",
        encoder = asset === "rotaryencoder";
      art = (
        <>
          <path d="M21 40v24Q21 85 50 85T79 64V40Z" fill={accent} />
          <ellipse cx="50" cy="40" rx="29" ry="23" fill={metal} />
          <ellipse cx="50" cy="40" rx="22" ry="17" fill={dark} />
          <ellipse
            cx="50"
            cy="40"
            rx={encoder ? 10 : 17}
            ry={encoder ? 8 : 13}
            fill={shell}
          />
          {encoder ? (
            <>
              <path d="M46 37V8h8v29" fill={metal} />
              <ellipse cx="50" cy="8" rx="4" ry="2" fill={shell} />
            </>
          ) : (
            <>
              <ellipse cx="50" cy="40" rx="8" ry="6" fill={accent} />
              {[0, 60, 120, 180, 240, 300].map((a) =>
                bolt(
                  50 + 22 * Math.cos((a * Math.PI) / 180),
                  40 + 17 * Math.sin((a * Math.PI) / 180),
                  1.7,
                ),
              )}
            </>
          )}
          {actuator ? (
            <path
              d="M26 63Q50 77 74 63M26 69Q50 83 74 69"
              fill="none"
              stroke={detail}
            />
          ) : (
            <path
              d="M24 59Q50 75 76 59"
              fill="none"
              stroke={dark}
              strokeWidth="4"
            />
          )}
          <path d="M72 66h15v7H74z" fill={dark} />
          <path
            d="M86 70q8 2 6 12"
            fill="none"
            stroke={accent}
            strokeWidth="3"
          />
          {bolt(31, 44)}
          {bolt(69, 44)}
        </>
      );
      break;
    }
    case "motorcontroller":
      art = (
        <>
          <path d="M12 24L75 16L90 29V75L25 85L12 71Z" fill={metal} />
          <path d="M25 37L90 29V75L25 85Z" fill={accent} />
          <path d="M19 30L73 23L84 32L30 41Z" fill={dark} />
          {[33, 42, 51, 60, 69, 78].map((x) => (
            <path
              key={x}
              d={`M${x} ${43 - (x - 33) * 0.12}v22l-3 3v-23z`}
              fill={metal}
            />
          ))}
          {[33, 47, 61, 75].map((x) => (
            <g key={x}>
              <rect x={x} y="69" width="9" height="8" rx="1" fill={dark} />
              {bolt(x + 4.5, 73, 1.5)}
            </g>
          ))}
          {bolt(17, 36)}
          {bolt(85, 37)}
        </>
      );
      break;
    case "robotbattery":
      art = (
        <>
          <path d="M16 30L66 20L87 34V75L36 87L16 71Z" fill={metal} />
          <path d="M36 43L87 34V75L36 87Z" fill={accent} />
          <path d="M16 30L36 43L87 34L66 20Z" fill={shell} />
          <path
            d="M35 29v-9q0-5 5-6h19q5 0 5 5v5"
            fill="none"
            stroke={dark}
            strokeWidth="4"
          />
          <path d="M61 47L48 64h11l-3 13l17-22H62Z" fill={shell} />
          <rect x="20" y="42" width="8" height="16" rx="1" fill={dark} />
          {[45, 53, 61, 69].map((x) => (
            <rect key={x} x={x} y="35" width="4" height="3" fill={metal} />
          ))}
          {bolt(39, 47)}
          {bolt(82, 40)}
        </>
      );
      break;
    default:
      art = (
        <>
          <path d="M11 68L66 58L92 78L32 93L11 82Z" fill={dark} />
          <path d="M17 67L66 59L84 77L32 87Z" fill={metal} />
          <path d="M16 25L63 17L75 26V65L28 77L16 64Z" fill={shell} />
          <path d="M28 35L75 26V65L28 77Z" fill={accent} />
          <path d="M16 25L28 35L75 26L63 17Z" fill={metal} />
          <rect x="39" y="39" width="20" height="10" rx="3" fill={dark} />
          {[36, 61].map((x) => (
            <g key={x}>
              <rect x={x} y="59" width="6" height="10" rx="1" fill={metal} />
              {bolt(x + 3, 61, 1)}
            </g>
          ))}
          <path d="M38 80L52 77M56 76L70 73" stroke={shell} strokeWidth="2" />
          {bolt(32, 40)}
          {bolt(69, 33)}
        </>
      );
  }
  return (
    <g
      data-visual-style={style}
      data-robotics-asset={asset}
      stroke="#334B60"
      strokeWidth=".8"
      strokeLinejoin="round"
    >
      <defs>
        {[
          ["shell", "#F4F7F8", "#BDCDD7"],
          ["metal", "#D4E0E6", "#718D9E"],
          ["accent", color, "#254A63"],
          ["dark", "#435B6A", "#172A36"],
          ["glass", "#70A6B9", "#1C4057"],
        ].map(([name, from, to]) => (
          <linearGradient
            key={name}
            id={`${id}-${name}`}
            x1="0"
            y1="0"
            x2="1"
            y2="1"
          >
            <stop stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        ))}
      </defs>
      {art}
    </g>
  );
}
