import type { ComponentAsset } from "../model/types";
export function ComponentArt({
  asset,
  color,
}: {
  asset: ComponentAsset;
  color: string;
}) {
  const stroke = "#425D73";
  return (
    <g stroke={stroke} strokeWidth="2" strokeLinejoin="round">
      {asset === "ultrasonic" && (
        <>
          <circle cx="50" cy="55" r="30" fill={color} />
          <circle cx="50" cy="55" r="20" fill="#DCE7EE" />
          <circle cx="50" cy="55" r="11" fill="#425D73" />
          <path d="M20 20Q50 0 80 20M28 27Q50 12 72 27" fill="none" />
        </>
      )}
      {asset === "gnss" && (
        <>
          <ellipse cx="50" cy="76" rx="35" ry="10" fill={color} />
          <path d="M15 73Q17 34 50 34Q83 34 85 73Z" fill="#DCE7EE" />
          <path
            d="M34 25Q50 12 66 25M26 16Q50 -1 74 16"
            fill="none"
            stroke={color}
          />
        </>
      )}
      {asset === "headlamp" && (
        <>
          <path d="M15 30H53Q75 50 53 76H15Z" fill={color} />
          <path d="M20 37H50V68H20Z" fill="#FFF2CE" />
          <path
            d="M66 32L88 21M70 47H94M66 66L88 78"
            fill="none"
            stroke="#E48937"
            strokeWidth="4"
          />
        </>
      )}
      {asset === "chargeport" && (
        <>
          <rect x="21" y="10" width="58" height="80" rx="12" fill={color} />
          <circle cx="50" cy="41" r="19" fill="#314E64" />
          {[
            [43, 35],
            [57, 35],
            [50, 48],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="4" fill="#DCE7EE" />
          ))}
          <rect x="35" y="65" width="30" height="12" rx="6" fill="#314E64" />
        </>
      )}
      {asset === "inverter" && (
        <>
          <rect x="12" y="22" width="76" height="56" rx="6" fill={color} />
          {[25, 35, 45, 55, 65, 75].map((x) => (
            <path key={x} d={`M${x} 26V73`} stroke="#CCD7E1" />
          ))}
          <path
            d="M34 50L47 33V46H64L49 65V51Z"
            fill="#FFF2CE"
            stroke="#425D73"
          />
          <path d="M22 15V22M78 15V22M22 78V85M78 78V85" strokeWidth="6" />
        </>
      )}

      {asset === "lidar" && (
        <>
          <ellipse cx="50" cy="79" rx="33" ry="12" fill="#D4DFE7" />
          <path d="M21 30V67C21 83 79 83 79 67V30Z" fill={color} />
          <ellipse cx="50" cy="30" rx="29" ry="12" fill="#EBF2F7" />
          <path d="M22 44Q50 58 78 44V55Q50 71 22 55Z" fill="#314E64" />
          <ellipse cx="50" cy="29" rx="17" ry="5" fill="#B5C9D8" />
          <path
            d="M28 64Q50 76 72 64"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity=".5"
          />
        </>
      )}
      {asset === "radar" && (
        <>
          <rect x="15" y="24" width="70" height="54" rx="10" fill="#DCE7EE" />
          <rect x="23" y="31" width="54" height="40" rx="6" fill={color} />
          <path
            d="M35 54Q50 35 65 54M40 59Q50 45 60 59M47 63Q50 59 53 63"
            fill="none"
            stroke="#FFF"
            strokeWidth="3"
          />
          <path d="M36 79V89H64V79" fill="#879CAA" />
          <circle cx="20" cy="29" r="2" />
          <circle cx="80" cy="73" r="2" />
        </>
      )}
      {(asset === "camera" || asset === "thermal") && (
        <>
          <path d="M18 30H69L85 40V72H18Z" fill={color} />
          <path d="M18 30L30 19H67L69 30" fill="#C4D5E2" />
          <circle cx="48" cy="51" r="23" fill="#DCE8F0" />
          <circle cx="48" cy="51" r="17" fill="#26485F" />
          <circle cx="48" cy="51" r="10" fill="#75A7C5" />
          <circle cx="44" cy="47" r="4" fill="#D9F0FF" stroke="none" />
          <path d="M72 45H81M72 51H81" />
          <path d="M37 76V84H60V76" fill="#718DA2" />
        </>
      )}
      {asset === "mirror" && (
        <>
          <path d="M72 60L89 84H78L60 67" fill="#6A8295" />
          <path d="M8 31Q41 13 75 30L77 59Q43 76 10 59Z" fill={color} />
          <path d="M15 35Q40 23 67 35V54Q43 64 17 54Z" fill="#BFDDEA" />
          <path d="M25 38L45 31M22 47L55 34" stroke="#EFF9FF" strokeWidth="3" />
        </>
      )}
      {asset === "ivi" && (
        <>
          <rect x="7" y="15" width="86" height="64" rx="6" fill="#2F475B" />
          <rect x="13" y="21" width="74" height="50" rx="2" fill="#EAF3F9" />
          <rect x="17" y="25" width="30" height="42" rx="2" fill={color} />
          <path d="M23 48L30 38 39 43 41 33" fill="none" stroke="#FFF" />
          <path d="M54 29H80M54 35H70" stroke="#8CA5B8" />
          <circle cx="62" cy="53" r="8" fill="#C3D9E8" />
          <path d="M62 53L66 49" />
          <rect
            x="77"
            y="45"
            width="5"
            height="20"
            rx="2"
            fill={color}
            stroke="none"
          />
          <path d="M42 79V87H59V79" fill="#91A6B5" />
        </>
      )}
      {asset === "wheel" && (
        <>
          <circle cx="50" cy="50" r="40" fill="#344653" />
          <circle cx="50" cy="50" r="31" fill="#D4DFE6" />
          <circle cx="50" cy="50" r="23" fill={color} />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <path
              key={a}
              d="M46 45L44 21H56L54 45Z"
              transform={`rotate(${a} 50 50)`}
              fill="#E7EEF3"
            />
          ))}
          <circle cx="50" cy="50" r="9" fill="#ABBCCA" />
          <circle cx="50" cy="50" r="3" fill={stroke} />
        </>
      )}
      {asset === "battery" && (
        <>
          <rect x="8" y="21" width="84" height="61" rx="6" fill="#CAD9E4" />
          <rect x="17" y="13" width="15" height="8" rx="2" fill={color} />
          <rect x="68" y="13" width="15" height="8" rx="2" fill={color} />
          {[18, 32, 46, 60, 74].map((x) => (
            <rect
              key={x}
              x={x}
              y="29"
              width="9"
              height="44"
              rx="2"
              fill={color}
              opacity=".7"
            />
          ))}
          <path
            d="M54 33L39 55H50L46 69 64 46H52Z"
            fill="#FFFFFF"
            stroke="none"
          />
        </>
      )}
      {asset === "ecu" && (
        <>
          {[17, 33, 49, 65, 81].map((x) => (
            <g key={x}>
              <path d={`M${x} 13V22M${x} 78V87`} strokeWidth="5" />
            </g>
          ))}
          <rect x="10" y="23" width="80" height="54" rx="5" fill="#D7E3EB" />
          <rect x="23" y="32" width="54" height="36" rx="3" fill={color} />
          {[29, 37, 45, 53, 61, 69].map((x) => (
            <path
              key={x}
              d={`M${x} 37V63`}
              stroke="#FFFFFF"
              strokeOpacity=".5"
            />
          ))}
          <circle cx="16" cy="29" r="2" />
          <circle cx="84" cy="71" r="2" />
        </>
      )}
      {asset === "motor" && (
        <>
          <path d="M73 43H95V59H73" fill="#91A7B6" />
          <path d="M21 22H62Q82 25 82 51Q82 76 62 79H21Z" fill={color} />
          <ellipse cx="21" cy="51" rx="14" ry="29" fill="#D5E3EC" />
          <ellipse cx="21" cy="51" rx="7" ry="17" fill="#7C96A9" />
          {[36, 46, 56, 66].map((x) => (
            <path key={x} d={`M${x} 28V73`} stroke="#D3E7F4" strokeWidth="3" />
          ))}
          <path d="M30 79V88H65V79" fill="#6D899E" />
        </>
      )}
    </g>
  );
}
