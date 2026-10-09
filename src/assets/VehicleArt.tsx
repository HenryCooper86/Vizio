import type { VehicleAsset, VehicleView } from "../model/types";
const ink = "#62798B",
  glass = "#365368",
  light = "#EAF4FA";
function Tire({
  x,
  y,
  w = 9,
  h = 17,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
}) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="2.5" fill="#344653" />
      <path
        d={`M${x + 2} ${y + 2}v${h - 4} M${x + w - 2} ${y + 2}v${h - 4}`}
        stroke="#617380"
        strokeWidth=".8"
      />
    </g>
  );
}
function RoundWheel({ cx, cy, r = 9 }: { cx: number; cy: number; r?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#344653" />
      <circle
        cx={cx}
        cy={cy}
        r={r * 0.62}
        fill="#C6D2DA"
        stroke="#718594"
        strokeWidth="1"
      />
      <circle cx={cx} cy={cy} r={r * 0.2} fill="#718594" />
      {[0, 60, 120].map((a) => (
        <path
          key={a}
          d={`M${cx - r * 0.5} ${cy}h${r}`}
          transform={`rotate(${a} ${cx} ${cy})`}
          stroke="#718594"
          strokeWidth="1"
        />
      ))}
    </g>
  );
}
export function VehicleArt({
  asset,
  view,
  color,
}: {
  asset: VehicleAsset;
  view: VehicleView;
  color: string;
}) {
  if (asset === "airplane")
    return (
      <g stroke={ink} strokeWidth=".8" strokeLinejoin="round">
        {view === "top" ? (
          <>
            <path
              d="M47 15Q50 -1 53 15L55 39 96 64 96 70 56 58 54 82 66 91 66 95 50 92 34 95 34 91 46 82 44 58 4 70 4 64 45 39Z"
              fill={color}
            />
            <path d="M48 16Q50 10 52 16L53 26H47Z" fill={glass} />
            <path
              d="M50 29V87M12 64L43 48M88 64L57 48"
              fill="none"
              opacity=".6"
            />
            <rect x="28" y="54" width="6" height="17" rx="3" fill="#F0F5F8" />
            <rect x="66" y="54" width="6" height="17" rx="3" fill="#F0F5F8" />
            <path d="M46 34H54M46 38H54" />
          </>
        ) : (
          <>
            <path
              d="M4 58Q1 54 9 50L71 45 84 20 91 20 88 47 97 52 97 58 14 61Z"
              fill={color}
            />
            <path d="M37 53L68 76 76 76 55 53" fill="#B2C5D3" />
            <path d="M13 51H23L19 56H9Z" fill={glass} />
            {[29, 35, 41, 47, 53, 59, 65].map((x) => (
              <rect
                key={x}
                x={x}
                y="50"
                width="2"
                height="3"
                rx="1"
                fill={glass}
              />
            ))}
            <rect x="59" y="61" width="15" height="6" rx="3" fill="#EAF4FA" />
          </>
        )}
      </g>
    );
  if (asset === "drone")
    return (
      <g stroke={ink} strokeWidth="1.3" strokeLinejoin="round">
        {view === "top" ? (
          <>
            {[
              [22, 22],
              [78, 22],
              [22, 78],
              [78, 78],
            ].map(([x, y]) => (
              <g key={`${x}-${y}`}>
                <path d={`M50 50L${x} ${y}`} stroke={color} strokeWidth="8" />
                <circle
                  cx={x}
                  cy={y}
                  r="18"
                  fill="#F2F7FA"
                  fillOpacity=".55"
                  stroke="#A5B8C7"
                  strokeDasharray="2 2"
                />
                <ellipse
                  cx={x}
                  cy={y}
                  rx="17"
                  ry="3"
                  transform={`rotate(${x === y ? 40 : -40} ${x} ${y})`}
                  fill="#607D90"
                />
                <circle cx={x} cy={y} r="4" fill={color} />
              </g>
            ))}
            <rect x="39" y="32" width="22" height="35" rx="8" fill={color} />
            <path d="M43 40H57M43 44H57M43 48H57" stroke="#9BAFBC" />
            <rect x="44" y="65" width="12" height="10" rx="3" fill={glass} />
            <circle cx="50" cy="70" r="3" fill="#96C7DF" />
          </>
        ) : (
          <>
            <path
              d="M24 45L41 55H59L76 45"
              fill="none"
              strokeWidth="5"
              stroke={color}
            />
            <rect x="36" y="43" width="28" height="18" rx="6" fill={color} />
            <path
              d="M40 59L32 76H23M60 59L68 76H77"
              fill="none"
              strokeWidth="3"
            />
            <path d="M22 38V48M78 38V48" />
            <ellipse cx="22" cy="37" rx="20" ry="2" fill={glass} />
            <ellipse cx="78" cy="37" rx="20" ry="2" fill={glass} />
            <circle cx="50" cy="66" r="6" fill={glass} />
          </>
        )}
      </g>
    );
  if (asset === "motorcycle")
    return (
      <g stroke={ink} strokeWidth="1">
        {view === "top" ? (
          <>
            <Tire x={44} y={3} w={12} h={21} />
            <Tire x={43} y={75} w={14} h={22} />
            <path
              d="M40 28L43 16H57L60 28 58 71 54 86H46L40 71Z"
              fill={color}
            />
            <path d="M25 27L42 22H58L75 27" fill="none" strokeWidth="4" />
            <path d="M42 34Q50 28 58 34V49Q50 55 42 49Z" fill="#E3EBF0" />
            <rect x="42" y="56" width="16" height="24" rx="7" fill={glass} />
            <path d="M40 69L31 78M60 69L69 78" strokeWidth="3" />
          </>
        ) : (
          <>
            <RoundWheel cx={22} cy={72} r={14} />
            <RoundWheel cx={79} cy={72} r={14} />
            <path
              d="M22 72L43 51 59 72H22M45 52L64 49 79 72"
              fill="none"
              strokeWidth="3"
            />
            <path d="M63 40L73 71M61 39L65 28H57" fill="none" strokeWidth="3" />
            <path d="M26 46H49Q62 32 65 45L59 56H39Z" fill={color} />
            <rect x="24" y="43" width="24" height="5" rx="2" fill={glass} />
            <rect x="45" y="56" width="14" height="12" rx="3" fill="#7A909F" />
            <path d="M37 73H60L69 68" strokeWidth="4" />
          </>
        )}
      </g>
    );
  if (view === "side")
    return (
      <g stroke={ink} strokeWidth=".8" strokeLinejoin="round">
        {asset === "truck" ? (
          <>
            <rect x="6" y="24" width="57" height="43" rx="2" fill={color} />
            <path d="M65 38H80L93 55V68H65Z" fill={color} />
            <path d="M69 42H78L87 54H69Z" fill={glass} />
            <path
              d="M11 29V61M17 29V61M23 29V61M29 29V61M35 29V61M41 29V61M47 29V61M53 29V61M59 29V61"
              stroke="#A9BDC9"
            />
          </>
        ) : asset === "van" ? (
          <>
            <path d="M5 67V28Q5 22 12 22H66L91 48 95 68Z" fill={color} />
            <path d="M65 27L83 46H63V27Z" fill={glass} />
            <path d="M59 26V65M12 31H51V58H12Z" fill="none" />
            <path d="M69 53H75" />
          </>
        ) : (
          <>
            <path
              d={
                asset === "suv"
                  ? "M4 67V50L15 43 25 24H65L84 43 95 49V67Z"
                  : "M4 66V51L19 44 33 28Q51 24 65 30L80 44 94 50V66Z"
              }
              fill={color}
            />
            <path
              d={
                asset === "suv"
                  ? "M22 42L30 29H63L76 42Z"
                  : "M26 43L36 31Q51 29 62 33L74 43Z"
              }
              fill={glass}
            />
            <path
              d="M49 30V43M51 45V63M27 47V60M29 48H35M55 48H61"
              fill="none"
            />
            <path d="M6 53H17M85 53H94" stroke={light} strokeWidth="3" />
          </>
        )}
        <path d="M8 66H92" strokeWidth="3" />
        <RoundWheel cx={asset === "truck" ? 20 : 23} cy={68} />
        <RoundWheel cx={asset === "truck" ? 79 : 77} cy={68} />
        {asset === "truck" && <RoundWheel cx={40} cy={68} />}
      </g>
    );
  const commercial = asset === "van" || asset === "truck";
  return (
    <g stroke={ink} strokeWidth=".65" strokeLinejoin="round">
      <Tire x={10} y={20} />
      <Tire x={81} y={20} />
      <Tire x={10} y={72} />
      <Tire x={81} y={72} />
      {asset === "truck" ? (
        <>
          <rect x="17" y="4" width="66" height="29" rx="6" fill={color} />
          <path d="M22 13Q50 8 78 13V25H22Z" fill={glass} />
          <rect x="16" y="37" width="68" height="59" rx="2" fill={color} />
          {[24, 34, 44, 54, 64, 74].map((x) => (
            <path key={x} d={`M${x} 42V92`} stroke="#A6BAC7" />
          ))}
          <path d="M18 34H82" strokeWidth="2" />
        </>
      ) : (
        <>
          <path
            d={
              commercial
                ? "M28 3H72Q84 3 84 18V90Q84 97 76 97H24Q16 97 16 90V18Q16 3 28 3Z"
                : "M34 3Q50 1 66 3Q79 5 82 16L85 74Q84 88 75 95Q50 99 25 95Q16 88 15 74L18 16Q21 5 34 3Z"
            }
            fill={color}
          />
          <path d="M23 18Q50 13 77 18L75 28Q50 23 25 28Z" fill={glass} />
          <path
            d="M27 29Q50 25 73 29L70 58Q50 62 30 58Z"
            fill="#E8EFF4"
            stroke="#A0B3C1"
          />
          {commercial ? (
            <>
              <path
                d="M24 34V89H76V34M33 35V88M43 35V88M57 35V88M67 35V88"
                fill="none"
                stroke="#A5B8C6"
              />
              <path d="M19 91H81" />
            </>
          ) : (
            <>
              <path d="M30 62Q50 66 70 62L76 78Q50 83 24 78Z" fill={glass} />
              <path
                d="M22 32L27 35 26 58 21 63Z M78 32L73 35 74 58 79 63Z"
                fill={glass}
              />
              <path
                d="M20 68L25 64 25 76 20 78Z M80 68L75 64 75 76 80 78Z"
                fill={glass}
              />
              <path d="M22 85Q50 90 78 85" fill="none" />
            </>
          )}
          <path d="M25 8L23 14M75 8L77 14" stroke={light} strokeWidth="4" />
          <path
            d="M22 87L24 92M78 87L76 92"
            stroke="#B97069"
            strokeWidth="2.5"
          />
          <path
            d="M33 7Q50 5 67 7M31 93Q50 96 69 93"
            fill="none"
            stroke="#F5F9FC"
          />
        </>
      )}
      <path d="M17 30L7 32 7 36 17 35M83 30L93 32 93 36 83 35" fill={color} />
    </g>
  );
}
