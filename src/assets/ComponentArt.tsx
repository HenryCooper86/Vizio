import { useId } from "react";
import type { ComponentAsset } from "../model/types";
import { EXTENDED_ASSETS } from "./extendedCatalog";
import { ExtendedComponentArt } from "./ExtendedComponentArt";
import { RenderedArt, renderedArtAvailable } from "./RenderedArt";
import { HorizonComponentArt } from "./HorizonComponentArt";
import { RoboticsArt } from "./RoboticsArt";
import { CustomArt } from "./CustomArt";

export type ComponentArtStyle = "realistic" | "cad" | "stylized";

/** Hardware illustrations share a 100 × 100 drawing space, including their mounts. */
export function ComponentArt({
  asset,
  color,
  style = "realistic",
  customModelId,
  articulation,
  preview,
}: {
  asset: ComponentAsset;
  color: string;
  style?: ComponentArtStyle;
  customModelId?: string;
  preview?: boolean;
  articulation?: import("../robotics/types").RobotArticulation;
}) {
  const id = `hardware-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  if (asset === "custom")
    return (
      <g
        data-visual-style={style}
        data-custom-model={customModelId ?? "missing"}
      >
        <CustomArt customModelId={customModelId} color={color} />
      </g>
    );
  if (style === "realistic" && renderedArtAvailable(asset)) {
    return <RenderedArt assetKey={asset} color={color} />;
  }
  if (asset.startsWith("horizon"))
    return <HorizonComponentArt asset={asset} color={color} style={style} />;
  const extended = EXTENDED_ASSETS.find((entry) => entry.id === asset);
  if (extended?.collection === "robotics")
    return (
      <RoboticsArt
        asset={asset}
        color={color}
        style={style}
        articulation={articulation}
        preview={preview}
      />
    );
  if (extended) {
    return (
      <ExtendedComponentArt
        asset={asset}
        family={extended.family}
        color={color}
        style={style}
      />
    );
  }
  const cad = style === "cad";
  const realistic = style === "realistic";
  const finish = (name: string, flat: string) =>
    cad ? "#F8FAFC" : realistic ? `url(#${id}-${name})` : flat;
  const metal = finish("metal", "#C3CED5");
  const face = finish("face", "#E5EBEF");
  const dark = finish("dark", "#293B48");
  const glass = finish("glass", "#476C7C");
  const accent = finish("accent", color);
  const rubber = cad ? "#F8FAFC" : "#202C35";
  const detail = cad ? "#526575" : "#8396A3";
  const ink = cad ? "#334B60" : "#344957";
  const orange = cad ? "#F8FAFC" : "#C7844E";
  const screw = (x: number, y: number, r = 1.6) => (
    <g key={`${x}-${y}`} strokeWidth=".55">
      <circle cx={x} cy={y} r={r} fill={face} />
      <path d={`M${x - r * 0.5} ${y}h${r}`} />
    </g>
  );
  const lens = (cx: number, cy: number, r: number, thermal = false) => (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={metal} />
      <circle cx={cx} cy={cy} r={r * 0.85} fill={rubber} />
      <circle
        cx={cx}
        cy={cy}
        r={r * 0.7}
        fill={thermal ? finish("infrared", "#7C7160") : glass}
      />
      <circle
        cx={cx}
        cy={cy}
        r={r * 0.49}
        fill="none"
        stroke={cad ? ink : "#98AEB7"}
        strokeWidth=".5"
      />
      {!cad && (
        <path
          d={`M${cx - r * 0.42} ${cy - r * 0.3}q${r * 0.3} ${-r * 0.34} ${r * 0.7} ${-r * 0.1}`}
          fill="none"
          stroke="#DAEDF1"
          strokeWidth={r * 0.08}
          opacity=".65"
        />
      )}
    </g>
  );
  return (
    <g
      stroke={ink}
      strokeWidth={cad ? 0.75 : 0.8}
      strokeLinejoin="round"
      strokeLinecap="round"
      data-art-style={style}
      data-visual-style={style}
    >
      <defs>
        <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#EFF3F5" />
          <stop offset=".34" stopColor="#B7C3CB" />
          <stop offset=".57" stopColor="#DEE5E9" />
          <stop offset="1" stopColor="#788D9B" />
        </linearGradient>
        <linearGradient id={`${id}-face`} x1="0" y1="0" x2="0.8" y2="1">
          <stop stopColor="#FAFCFD" />
          <stop offset="1" stopColor="#B8C6CF" />
        </linearGradient>
        <linearGradient id={`${id}-dark`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#5B6C78" />
          <stop offset=".42" stopColor="#2D3E4A" />
          <stop offset="1" stopColor="#15212B" />
        </linearGradient>
        <linearGradient id={`${id}-accent`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={color} />
          <stop offset=".52" stopColor={color} />
          <stop offset="1" stopColor="#415966" />
        </linearGradient>
        <radialGradient id={`${id}-glass`} cx=".32" cy=".25" r=".8">
          <stop stopColor="#A0CFD5" />
          <stop offset=".22" stopColor="#527C8C" />
          <stop offset=".52" stopColor="#253F52" />
          <stop offset=".77" stopColor="#152535" />
          <stop offset="1" stopColor="#607F91" />
        </radialGradient>
        <radialGradient id={`${id}-infrared`} cx=".35" cy=".3" r=".8">
          <stop stopColor="#CAB794" />
          <stop offset=".35" stopColor="#817362" />
          <stop offset=".76" stopColor="#393A37" />
          <stop offset="1" stopColor="#A09276" />
        </radialGradient>
      </defs>

      {asset === "lidar" && (
        <>
          <path d="M20 73L29 66H73L83 75V82L74 88H28L18 81Z" fill={metal} />
          <ellipse cx="50" cy="76" rx="29" ry="10" fill={dark} />
          <path d="M24 28V69C24 82 76 82 76 69V28Z" fill={metal} />
          <path
            d="M24 36C30 46 70 46 76 36V56C70 66 30 66 24 56Z"
            fill={glass}
          />
          <path
            d="M25 44Q50 57 75 44M25 52Q50 65 75 52"
            fill="none"
            stroke={detail}
            strokeWidth=".45"
          />
          <path d="M31 40V59M69 40V59" stroke={detail} strokeWidth=".5" />
          <ellipse cx="50" cy="28" rx="26" ry="10" fill={face} />
          <ellipse cx="50" cy="27" rx="20" ry="6.6" fill={accent} />
          <ellipse
            cx="50"
            cy="27"
            rx="13"
            ry="3.6"
            fill="none"
            stroke={detail}
            strokeWidth=".5"
          />
          <path
            d="M30 68Q50 77 70 68M32 71Q50 78 68 71"
            fill="none"
            stroke={detail}
            strokeWidth=".55"
          />
          <rect x="69" y="69" width="13" height="7" rx="1" fill={dark} />
          <path d="M82 71H88V75H82" fill={metal} />
          {[28, 73].map((x) => screw(x, 81))}
          {screw(32, 28, 1)}
          {screw(68, 28, 1)}
        </>
      )}

      {asset === "radar" && (
        <>
          <path d="M13 31H20V23H80V31H88V70H80V78H20V70H13Z" fill={metal} />
          <rect x="20" y="23" width="60" height="55" rx="5" fill={dark} />
          <rect x="24" y="27" width="52" height="45" rx="4" fill={face} />
          <path d="M28 31H71V67H28Z" fill={accent} strokeWidth=".5" />
          <path
            d="M30 34H69M30 64H69"
            stroke={cad ? detail : "#EEF4F7"}
            opacity=".5"
            strokeWidth=".5"
          />
          <path d="M39 78V86H64V78" fill={dark} />
          <rect x="43" y="82" width="17" height="8" rx="1" fill={metal} />
          {[46, 50, 54, 58].map((x) => (
            <path key={x} d={`M${x} 85v4`} stroke={detail} strokeWidth=".6" />
          ))}
          {[
            [16, 36],
            [85, 36],
            [16, 65],
            [85, 65],
          ].map(([x, y]) => screw(x, y, 1.3))}
          <path d="M25 74H35M65 74H75" stroke={detail} />
        </>
      )}

      {asset === "camera" && (
        <>
          <path d="M27 27L41 18H73L87 30V65L73 76H27Z" fill={metal} />
          <path d="M27 27H72V76H27Z" fill={dark} />
          <path d="M72 27L87 30V65L72 76Z" fill={accent} />
          <path d="M30 24H68M35 21H72" stroke={detail} strokeWidth=".5" />
          <path d="M30 77V83H24V88H76V83H65V77" fill={metal} />
          {lens(45, 50, 23)}
          <path
            d="M25 40L23 44V56L26 60M30 32L33 30M28 65L32 69"
            fill="none"
            stroke={detail}
          />
          {[35, 41, 47, 53, 59].map((y) => (
            <path key={y} d={`M77 ${y}l6 1`} stroke={detail} strokeWidth=".6" />
          ))}
          <path d="M87 42H93V52H87" fill={dark} />
          {screw(32, 84)}
          {screw(68, 84)}
          {screw(66, 32, 1.2)}
          {screw(66, 69, 1.2)}
        </>
      )}

      {asset === "thermal" && (
        <>
          <path d="M24 25L40 17H72L83 26V71L69 80H25Z" fill={metal} />
          <path d="M26 26H67V77H26Z" fill={dark} />
          <path d="M67 26L83 26V71L67 78Z" fill={metal} />
          {[31, 37, 43, 49, 55, 61, 67].map((y) => (
            <path
              key={y}
              d={`M69 ${y}h12v2H69Z`}
              fill={dark}
              strokeWidth=".45"
            />
          ))}
          <path d="M27 25L40 20H68L63 25Z" fill={accent} />
          <rect x="33" y="75" width="23" height="9" rx="1" fill={dark} />
          <path d="M29 83H64L70 90H22Z" fill={metal} />
          {lens(38, 51, 22, true)}
          <circle
            cx="38"
            cy="51"
            r="20"
            fill="none"
            stroke={detail}
            strokeWidth=".6"
            strokeDasharray="1 2"
          />
          <rect x="83" y="44" width="9" height="15" rx="2" fill={dark} />
          <path d="M87 46V57" stroke={detail} />
          {screw(30, 86, 1.2)}
          {screw(60, 86, 1.2)}
          {screw(61, 31, 1.1)}
          {screw(61, 70, 1.1)}
        </>
      )}

      {asset === "mirror" && (
        <>
          <path d="M67 58L79 69L90 73L88 86L76 83L58 65Z" fill={dark} />
          <path d="M85 72L94 77V88L87 87Z" fill={metal} />
          <path
            d="M8 36Q14 23 38 22Q66 20 78 34L76 59Q63 73 30 69Q12 67 8 58Z"
            fill={accent}
          />
          <path d="M13 36Q33 27 62 31L71 37L69 56Q44 67 18 58Z" fill={metal} />
          <path d="M16 38Q34 30 62 34L67 39V54Q44 63 20 56Z" fill={glass} />
          <path
            d="M18 59Q43 68 72 58"
            fill="none"
            stroke={detail}
            strokeWidth=".7"
          />
          <path
            d="M13 47L17 57M25 35L45 32"
            fill="none"
            stroke={cad ? detail : "#F0F7F9"}
            opacity=".7"
          />
          <path
            d="M29 65Q49 70 65 64"
            fill="none"
            stroke={cad ? ink : "#DCE4E8"}
            strokeWidth="1.4"
          />
          <circle cx="61" cy="66" r="2.8" fill={dark} />
          <circle cx="61" cy="66" r="1.4" fill={glass} />
        </>
      )}

      {asset === "ivi" && (
        <>
          <path d="M8 24L13 20H91V74L87 79H8Z" fill={metal} />
          <rect x="7" y="24" width="81" height="55" rx="3" fill={dark} />
          <rect
            x="11"
            y="28"
            width="73"
            height="44"
            rx="1"
            fill={cad ? face : "#182C3A"}
          />
          <path
            d="M16 34H47V65H16Z"
            fill={cad ? face : "#263F50"}
            strokeWidth=".4"
          />
          <path
            d="M18 41L30 44L40 35M22 65L26 52L43 56M16 53L33 49L45 42"
            fill="none"
            stroke={cad ? detail : "#69838F"}
            strokeWidth=".6"
          />
          <path
            d="M22 60L30 54V46L40 40"
            fill="none"
            stroke={cad ? ink : color}
            strokeWidth="1.4"
          />
          <circle cx="30" cy="54" r="1.8" fill={face} />
          <path d="M54 35H77M54 39H69" stroke={detail} strokeWidth=".7" />
          <rect
            x="54"
            y="47"
            width="24"
            height="13"
            rx="1"
            fill={accent}
            strokeWidth=".4"
          />
          <path
            d="M58 52H71M58 56H66M55 66H60M65 66H70M75 66H79"
            stroke={cad ? ink : "#E9F0F4"}
            strokeWidth=".6"
          />
          <circle cx="47" cy="75" r="1" fill={detail} stroke="none" />
          <path d="M32 79V85H40V79M60 79V85H68V79" fill={dark} />
          <path d="M90 31V42M90 48V62" stroke={detail} strokeWidth=".5" />
        </>
      )}

      {asset === "wheel" && (
        <>
          <circle cx="50" cy="50" r="42" fill={rubber} />
          <circle
            cx="50"
            cy="50"
            r="38.5"
            fill="none"
            stroke={detail}
            strokeWidth=".5"
          />
          {Array.from({ length: 32 }, (_, i) => (
            <path
              key={i}
              d="M48 9L46 12M52 9L50 12"
              transform={`rotate(${i * 11.25} 50 50)`}
              stroke={detail}
              strokeWidth=".45"
            />
          ))}
          <circle cx="50" cy="50" r="31" fill={metal} />
          <circle cx="50" cy="50" r="27" fill={dark} />
          <circle cx="50" cy="50" r="22" fill={metal} />
          <circle
            cx="50"
            cy="50"
            r="18.5"
            fill="none"
            stroke={detail}
            strokeWidth=".7"
            strokeDasharray="1 3"
          />
          <path d="M68 35Q78 40 75 55L68 58Z" fill={accent} />
          {[0, 72, 144, 216, 288].map((a) => (
            <g key={a} transform={`rotate(${a} 50 50)`}>
              <path
                d="M46 44L40 23L45 21L52 39L54 22L59 24L54 45Z"
                fill={face}
              />
              <path
                d="M47 37L44 25M53 36L55 25"
                stroke={detail}
                strokeWidth=".4"
              />
            </g>
          ))}
          <circle cx="50" cy="50" r="10" fill={metal} />
          {[0, 72, 144, 216, 288].map((a) => (
            <g key={a} transform={`rotate(${a} 50 50)`}>
              {screw(50, 43, 1.35)}
            </g>
          ))}
          <circle cx="50" cy="50" r="4" fill={accent} />
        </>
      )}

      {asset === "battery" && (
        <>
          <path d="M8 36L30 20H91V66L69 83H8Z" fill={metal} />
          <path d="M8 36H69V83H8Z" fill={dark} />
          <path d="M12 37L31 24H86L68 37Z" fill={face} />
          <path d="M69 37L91 22V65L69 82Z" fill={accent} />
          {[18, 28, 38, 48, 58].map((x) => (
            <path
              key={x}
              d={`M${x} 40v36h6V40Z`}
              fill={metal}
              strokeWidth=".55"
            />
          ))}
          {[31, 36, 41, 46, 51, 56, 61, 66, 71].map((x) => (
            <path
              key={x}
              d={`M${x} 27l-10 7`}
              stroke={detail}
              strokeWidth=".65"
            />
          ))}
          <path
            d="M74 45L86 37M74 51L86 43M74 57L86 49M74 63L86 55M74 69L86 61"
            stroke={detail}
            strokeWidth=".5"
          />
          <path
            d="M9 57H4V65H9M43 83V88H53V83M81 74L87 77L94 71L89 68"
            fill={metal}
          />
          <rect x="72" y="27" width="10" height="5" rx="1" fill={orange} />
          <path d="M19 77H30V80H19Z" fill={accent} strokeWidth=".4" />
          {screw(14, 41, 1.1)}
          {screw(65, 41, 1.1)}
          {screw(14, 78, 1.1)}
          {screw(65, 78, 1.1)}
        </>
      )}

      {asset === "ecu" && (
        <>
          <path
            d="M16 28H8V40H16V70H8V80H22V74H79V80H92V70H84V28H76V20H64V27H36V20H24V28Z"
            fill={metal}
          />
          <rect x="16" y="28" width="68" height="45" rx="3" fill={metal} />
          <rect
            x="21"
            y="32"
            width="58"
            height="35"
            rx="2"
            fill={face}
            strokeWidth=".5"
          />
          {[27, 32, 37, 42, 47, 52, 57, 62, 67, 72].map((x) => (
            <path key={x} d={`M${x} 36v26`} stroke={detail} strokeWidth=".7" />
          ))}
          <path d="M26 68V83H48V68Z M54 68V83H76V68Z" fill={dark} />
          <path
            d="M29 74H45V80H29Z M57 74H73V80H57Z"
            fill={rubber}
            stroke={detail}
            strokeWidth=".5"
          />
          {[31, 35, 39, 43, 59, 63, 67, 71].map((x) => (
            <path
              key={x}
              d={`M${x} 75v4`}
              stroke={cad ? ink : "#C4B38D"}
              strokeWidth=".75"
            />
          ))}
          <rect
            x="43"
            y="42"
            width="22"
            height="13"
            rx=".8"
            fill={accent}
            strokeWidth=".4"
          />
          <path
            d="M47 46H61M47 49H58M47 52H55"
            stroke={cad ? detail : "#F2F6F8"}
            strokeWidth=".5"
          />
          {[
            [12, 34],
            [12, 75],
            [87, 75],
            [30, 24],
            [70, 24],
          ].map(([x, y]) => screw(x, y, 1.5))}
        </>
      )}

      {asset === "motor" && (
        <>
          <path d="M26 71V84H34V89H67V83L74 75" fill={dark} />
          <path d="M25 25H66Q81 29 82 50Q82 74 66 77H25Z" fill={metal} />
          <path d="M33 25H66V77H33Z" fill={accent} />
          {[37, 43, 49, 55, 61, 67].map((x) => (
            <path key={x} d={`M${x} 28v45`} stroke={detail} strokeWidth="1.8" />
          ))}
          <ellipse cx="25" cy="51" rx="17" ry="27" fill={face} />
          <ellipse cx="25" cy="51" rx="13" ry="22" fill={metal} />
          <ellipse cx="25" cy="51" rx="8" ry="13" fill={dark} />
          <path d="M5 47L24 44Q29 51 24 58L5 55Z" fill={metal} />
          <ellipse cx="5" cy="51" rx="2" ry="4" fill={face} />
          <path d="M8 48L23 47" stroke={detail} strokeWidth=".5" />
          <path d="M46 24V14H64L70 20V27" fill={dark} />
          <rect x="50" y="15" width="11" height="7" rx="1" fill={orange} />
          <path d="M80 40H89V47H81M81 57H89V64H79" fill={metal} />
          {screw(24, 30, 1.25)}
          {screw(24, 72, 1.25)}
          {screw(12, 40, 1)}
          {screw(12, 62, 1)}
          {screw(40, 85, 1.2)}
          {screw(61, 85, 1.2)}
        </>
      )}

      {asset === "ultrasonic" && (
        <>
          <path d="M48 30L73 23L83 30V61L65 75L47 67Z" fill={dark} />
          <path d="M69 28L78 31V59L67 68" fill={accent} />
          <path d="M75 37H89V55H78" fill={dark} />
          <path d="M85 39H94V52H85Z" fill={metal} />
          <path d="M88 41V49M91 41V49" stroke={detail} strokeWidth=".65" />
          <path d="M22 31L37 25H52L65 36V67L50 77H34L21 66Z" fill={metal} />
          <ellipse cx="37" cy="51" rx="24" ry="27" fill={dark} />
          <ellipse cx="36" cy="50" rx="20" ry="23" fill={metal} />
          <ellipse cx="36" cy="50" rx="16.5" ry="19.5" fill={accent} />
          <ellipse cx="36" cy="50" rx="13.5" ry="16" fill={face} />
          <ellipse
            cx="36"
            cy="50"
            rx="11"
            ry="13.5"
            fill="none"
            stroke={detail}
            strokeWidth=".45"
          />
          <path
            d="M24 33L20 29M24 68L20 73M52 33L57 29M52 68L57 72"
            stroke={ink}
            strokeWidth="1.6"
          />
        </>
      )}

      {asset === "gnss" && (
        <>
          <path
            d="M25 72Q8 86 11 92H27"
            fill="none"
            stroke={ink}
            strokeWidth="2.5"
          />
          <path d="M27 89H36V94H27Z" fill={metal} />
          <ellipse cx="53" cy="70" rx="35" ry="13" fill={dark} />
          <path
            d="M18 64Q20 36 34 29Q52 20 72 31Q86 43 88 64V70Q58 86 18 70Z"
            fill={face}
          />
          <ellipse cx="53" cy="64" rx="35" ry="12" fill={accent} />
          <path
            d="M18 62Q21 34 36 28Q57 19 72 32Q85 43 88 62Q59 77 18 62Z"
            fill={face}
          />
          <path
            d="M29 47Q33 32 45 30"
            fill="none"
            stroke={cad ? detail : "#FFFFFF"}
            strokeWidth="1"
          />
          <path d="M24 72L21 80H31L34 76M72 76L77 81H87L82 72" fill={metal} />
          {screw(27, 77, 1.2)}
          {screw(80, 77, 1.2)}
        </>
      )}

      {asset === "headlamp" && (
        <>
          <path d="M6 33L18 24H76L94 38L88 70L65 80H19L8 64Z" fill={dark} />
          <path d="M12 34L24 29H75L88 40L82 65L62 73H22L13 61Z" fill={metal} />
          <path d="M16 36L27 32H73L83 41L79 62L60 69H25L17 59Z" fill={glass} />
          <path
            d="M19 36L28 34H72L80 42M21 61L28 65H59L76 59"
            fill="none"
            stroke={cad ? ink : "#DCEAF0"}
            strokeWidth="2"
          />
          {lens(36, 50, 11)}
          {lens(63, 48, 9)}
          <path d="M17 39L21 38V54L18 56Z" fill={orange} />
          <path
            d="M26 26V19H37V25M72 27L77 20L85 24L81 32M29 77V84H42V78"
            fill={metal}
          />
          {screw(31, 22, 1.2)}
          {screw(80, 25, 1.2)}
          {screw(35, 81, 1.2)}
          <path d="M48 37L46 63M76 38L71 64" stroke={detail} strokeWidth=".4" />
        </>
      )}

      {asset === "chargeport" && (
        <>
          <path d="M22 16H78V24H85V79H77V88H23V80H15V25H22Z" fill={metal} />
          <rect x="22" y="20" width="56" height="64" rx="12" fill={dark} />
          <path
            d="M29 45V38Q29 24 50 24Q71 24 71 38V45L65 55H35Z"
            fill={rubber}
          />
          <path
            d="M32 43V38Q32 28 50 28Q68 28 68 38V43L62 51H38Z"
            fill={metal}
          />
          {[
            [41, 36, 3],
            [59, 36, 3],
            [36, 43, 2.5],
            [50, 43, 3],
            [64, 43, 2.5],
            [46, 31, 1.6],
            [54, 31, 1.6],
          ].map(([x, y, r]) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y} r={r} fill={dark} />
              <circle
                cx={x}
                cy={y}
                r={r * 0.5}
                fill={cad ? face : "#BAA784"}
                strokeWidth=".35"
              />
            </g>
          ))}
          <rect x="30" y="58" width="40" height="20" rx="8" fill={rubber} />
          {[40, 60].map((x) => (
            <g key={x}>
              <circle cx={x} cy="68" r="6" fill={metal} />
              <circle cx={x} cy="68" r="3.8" fill={dark} />
              <circle
                cx={x}
                cy="68"
                r="2"
                fill={cad ? face : "#B5A081"}
                strokeWidth=".4"
              />
            </g>
          ))}
          <path d="M40 21H60" stroke={cad ? ink : color} strokeWidth="1.5" />
          {[
            [20, 28],
            [80, 28],
            [20, 76],
            [80, 76],
          ].map(([x, y]) => screw(x, y, 1.8))}
        </>
      )}

      {asset === "inverter" && (
        <>
          <path d="M12 32L29 19H84L90 27V66L72 81H12Z" fill={metal} />
          <path d="M12 32H72V81H12Z" fill={metal} />
          <path d="M72 32L90 27V66L72 81Z" fill={dark} />
          <path d="M18 31L32 23H81L70 31Z" fill={accent} />
          {[20, 26, 32, 38, 44, 50, 56, 62].map((x) => (
            <path
              key={x}
              d={`M${x} 38v35h2V38Z`}
              fill={face}
              strokeWidth=".45"
            />
          ))}
          <rect
            x="31"
            y="48"
            width="26"
            height="16"
            rx="1"
            fill={face}
            strokeWidth=".5"
          />
          <path
            d="M35 52H53M35 55H49M35 59H44"
            stroke={detail}
            strokeWidth=".65"
          />
          {[41, 54, 67].map((y) => (
            <g key={y}>
              <path d={`M77 ${y}l9-5v8l-9 5Z`} fill={orange} />
              <path d={`M86 ${y - 4}h8v6h-8`} fill={dark} />
            </g>
          ))}
          <path
            d="M17 81V87H28V81M56 81V87H66V81M12 48H5V54H12M12 63H5V69H12"
            fill={metal}
          />
          {screw(22, 84, 1.25)}
          {screw(61, 84, 1.25)}
          {screw(17, 36, 1.1)}
          {screw(67, 36, 1.1)}
          {screw(17, 77, 1.1)}
          {screw(67, 77, 1.1)}
        </>
      )}
    </g>
  );
}
