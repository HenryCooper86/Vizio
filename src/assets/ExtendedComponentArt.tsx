import { useId, type ReactNode } from "react";
import type { ComponentArtStyle } from "./ComponentArt";

/** Original, schematic hardware portraits in the shared 100 × 100 drawing space. */
export function ExtendedComponentArt({
  asset,
  family,
  color,
  style,
}: {
  asset: string;
  family: string;
  color: string;
  style: ComponentArtStyle;
}) {
  const id = `extended-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const cad = style === "cad";
  const realistic = style === "realistic";
  const ink = "#334B60";
  const detail = cad ? "#526575" : "#8BA6AF";
  const finish = (name: string, flat: string) =>
    cad ? "#F8FAFC" : realistic ? `url(#${id}-${name})` : flat;
  const accent = finish("accent", color);
  const metal = finish("metal", "#B9C9D2");
  const shell = finish("shell", "#E8EEF1");
  const dark = finish("dark", "#263943");
  const pcb = finish("pcb", "#286B61");
  const glass = finish("glass", "#467F94");
  const gold = cad ? "#F8FAFC" : "#D2B979";
  const silkscreen = cad ? "#526575" : "#E2EBE9";
  const label = (
    text: string,
    x: number,
    y: number,
    size = 4,
    fill = silkscreen,
  ) => (
    <text
      x={x}
      y={y}
      fill={fill}
      stroke="none"
      fontFamily="Arial, sans-serif"
      fontSize={size}
      fontWeight="600"
      textAnchor="middle"
    >
      {text}
    </text>
  );
  const screw = (x: number, y: number, r = 1.7) => (
    <g key={`s-${x}-${y}`}>
      <circle cx={x} cy={y} r={r + 0.7} fill={gold} strokeWidth=".5" />
      <circle cx={x} cy={y} r={r} fill={shell} />
      <path d={`M${x - r * 0.55} ${y}h${r * 1.1}`} strokeWidth=".5" />
    </g>
  );
  const lens = (x: number, y: number, r: number, infrared = false) => (
    <g>
      <circle cx={x} cy={y} r={r} fill={metal} />
      <circle cx={x} cy={y} r={r * 0.86} fill={dark} />
      <circle
        cx={x}
        cy={y}
        r={r * 0.69}
        fill={infrared ? finish("infrared", "#91846C") : glass}
      />
      <circle
        cx={x}
        cy={y}
        r={r * 0.48}
        fill="none"
        stroke={detail}
        strokeWidth=".5"
      />
      {!cad && (
        <path
          d={`M${x - r * 0.38} ${y - r * 0.32}q${r * 0.3} ${-r * 0.25} ${r * 0.58} 0`}
          stroke="#DCEFF4"
          strokeWidth="1"
          fill="none"
          opacity=".75"
        />
      )}
    </g>
  );
  const chip = (x: number, y: number, w: number, h: number, name = "") => (
    <g>
      {Array.from({ length: 6 }, (_, n) => (
        <path
          key={n}
          d={`M${x - 2} ${y + 2 + (n * (h - 4)) / 5}h${w + 4}M${x + 2 + (n * (w - 4)) / 5} ${y - 2}v${h + 4}`}
          stroke={gold}
          strokeWidth="1.2"
        />
      ))}
      <rect x={x} y={y} width={w} height={h} rx="1" fill={dark} />
      <circle cx={x + 2} cy={y + 2} r=".65" fill={detail} stroke="none" />
      {name &&
        label(
          name,
          x + w / 2,
          y + h / 2 + 1.5,
          Math.min(5, (w / Math.max(1, name.length)) * 1.3),
        )}
    </g>
  );
  const header = (x: number, y: number, count: number, vertical = false) => (
    <g>
      <rect
        x={x}
        y={y}
        width={vertical ? 6 : count * 3 + 1}
        height={vertical ? count * 3 + 1 : 6}
        rx=".6"
        fill={dark}
      />
      {Array.from({ length: count }, (_, n) =>
        [0, 1].map((row) => (
          <rect
            key={`${n}-${row}`}
            x={x + 1.2 + (vertical ? row * 2.5 : n * 3)}
            y={y + 1.2 + (vertical ? n * 3 : row * 2.5)}
            width="1.2"
            height="1.2"
            fill={gold}
            strokeWidth=".3"
          />
        )),
      )}
    </g>
  );
  const ribbon = (x: number, y: number, w: number, h = 14) => (
    <g>
      <path d={`M${x} ${y}v${h}h${w}v-${h}`} fill={shell} />
      {Array.from({ length: 7 }, (_, n) => (
        <path
          key={n}
          d={`M${x + 1.5 + (n * (w - 3)) / 6} ${y + 1}v${h - 2}`}
          stroke={gold}
          strokeWidth=".55"
        />
      ))}
      <rect x={x - 1} y={y - 2} width={w + 2} height="4" rx=".5" fill={dark} />
    </g>
  );
  const port = (x: number, y: number, w: number, h: number, blue = false) => (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="1" fill={metal} />
      <rect
        x={x + 1.5}
        y={y + 2}
        width={w - 3}
        height={h - 3.5}
        rx=".4"
        fill={blue ? accent : dark}
      />
      <path
        d={`M${x + 3} ${y + h - 3}h${w - 6}`}
        stroke={gold}
        strokeWidth=".8"
      />
    </g>
  );
  const boardBase = (x = 13, y = 19, w = 74, h = 61) => (
    <g>
      <rect x={x} y={y + 2} width={w} height={h} rx="3" fill={dark} />
      <rect x={x} y={y} width={w} height={h} rx="3" fill={pcb} />
      <path
        d={`M${x + 4} ${y + 12}h14l8 8h${w - 35}M${x + 4} ${y + h - 12}h17l8-8h${w - 38}M${x + w - 12} ${y + 4}v14l-8 8v${h - 33}`}
        fill="none"
        stroke={cad ? detail : "#78A68B"}
        strokeWidth=".55"
        opacity=".8"
      />
      {screw(x + 5, y + 5)}
      {screw(x + w - 5, y + 5)}
      {screw(x + 5, y + h - 5)}
      {screw(x + w - 5, y + h - 5)}
      <rect
        x={x + 11}
        y={y + h - 5}
        width="14"
        height="2"
        fill={accent}
        stroke="none"
      />
    </g>
  );
  const passives = (x: number, y: number, count = 5) => (
    <g>
      {Array.from({ length: count }, (_, n) => (
        <g key={n}>
          <rect
            x={x + n * 4}
            y={y}
            width="2.5"
            height="4"
            rx=".3"
            fill={metal}
            strokeWidth=".4"
          />
          <path
            d={`M${x + n * 4} ${y + 1}h2.5m-2.5 2h2.5`}
            stroke={gold}
            strokeWidth=".5"
          />
        </g>
      ))}
    </g>
  );

  let art: ReactNode;
  if (family.startsWith("helmet")) {
    art =
      family === "helmet-cycle" ? (
        <>
          <path
            d="M27 55L42 87H50L76 52M34 56L45 78L66 53"
            fill="none"
            stroke={ink}
            strokeWidth="3"
          />
          <rect x="41" y="78" width="10" height="8" rx="2" fill={dark} />
          <path
            d="M11 46Q18 17 49 13Q78 10 90 41L85 58Q62 66 34 59L13 56Z"
            fill={dark}
          />
          <path
            d="M10 44Q16 17 49 12Q78 10 91 40L77 50L47 57L15 51Z"
            fill={accent}
          />
          <path
            d="M28 22Q23 32 24 45L32 48Q31 31 38 18Z M46 15Q40 32 42 48L50 49Q48 31 56 15Z M65 17Q61 28 62 45L71 42Q71 27 75 24Z"
            fill={dark}
          />
          <path
            d="M16 49L34 54L57 56L81 49M34 58L33 65M73 53L72 62"
            fill="none"
            stroke={detail}
          />
          <path d="M77 43L95 45L84 52L65 55" fill={shell} />
          <path
            d="M17 39Q19 30 23 26M52 20L50 37M80 30L85 38"
            stroke={silkscreen}
            fill="none"
            strokeWidth="1"
          />
          {screw(24, 52, 1)}
          {screw(78, 50, 1)}
        </>
      ) : family === "helmet-open" ? (
        <>
          <path
            d="M25 60L33 88H48L63 62M42 66L40 85"
            fill="none"
            stroke={ink}
            strokeWidth="3"
          />
          <rect x="34" y="81" width="12" height="7" rx="2" fill={dark} />
          <path
            d="M17 65Q8 42 22 23Q36 7 59 13Q82 17 87 41L68 46L58 76L31 78Z"
            fill={accent}
          />
          <path
            d="M19 65L32 75L54 74L62 53L73 43L79 48L65 80L30 83L19 75Z"
            fill={dark}
          />
          <path d="M66 31L89 39L86 62L74 72L59 65L65 50Z" fill={glass} />
          <path d="M58 31L91 35L89 41L61 39Z" fill={shell} />
          <circle cx="59" cy="43" r="5" fill={metal} />
          {screw(59, 43, 2)}
          <path
            d="M26 31Q36 18 50 18M23 34L20 41"
            stroke={silkscreen}
            fill="none"
          />
          <path
            d="M31 63L40 66L48 64M76 43L82 46L80 57"
            fill="none"
            stroke={detail}
          />
          <rect x="31" y="50" width="12" height="3" rx="1" fill={dark} />
        </>
      ) : (
        <>
          <path
            d="M15 65Q7 36 26 20Q44 6 65 14Q83 20 90 43L79 67L90 73L78 87L40 87L18 76Z"
            fill={accent}
          />
          <path d="M19 68L43 80L79 77L75 87H39L19 77Z" fill={dark} />
          <path d="M51 30L84 33L89 43L79 63L53 60L39 46Z" fill={dark} />
          <path d="M54 34L82 37L85 44L76 58L53 55L44 45Z" fill={glass} />
          <path d="M50 59L78 64L88 73L76 80L45 78L29 62Z" fill={shell} />
          <path d="M53 65L71 69L68 74L51 71Z" fill={dark} />
          <path
            d="M54 67L68 71M57 64L56 72M64 67L62 74"
            stroke={detail}
            strokeWidth=".6"
          />
          <circle cx="42" cy="45" r="5" fill={metal} />
          {screw(42, 45, 2)}
          <path d="M35 17L42 26L57 27L62 16" fill={dark} />
          <path
            d="M26 30Q32 21 38 21M20 45L22 37M59 39L77 41"
            fill="none"
            stroke={silkscreen}
          />
          <path d="M23 59L28 69M26 58L31 68M29 57L34 67" stroke={detail} />
        </>
      );
  } else if (
    [
      "board",
      "module",
      "carrier",
      "flight",
      "imu",
      "poe",
      "adapter",
      "camera-expansion",
      "mcu-expansion",
    ].includes(family)
  ) {
    const module = family === "module";
    const carrier = family === "carrier";
    const sensor = family === "imu";
    const flight = family === "flight";
    const expansion = family.includes("expansion") || family === "adapter";
    const chipName = asset.includes("x5")
      ? "X5"
      : asset.includes("x3")
        ? "X3"
        : asset.includes("s100p")
          ? "S100P"
          : asset.includes("s100")
            ? "S100"
            : flight
              ? "FC"
              : sensor
                ? "IMU"
                : family === "poe"
                  ? "PoE"
                  : family === "mcu-expansion"
                    ? "MCU"
                    : "I/O";
    art = (
      <>
        {boardBase(
          sensor ? 22 : 13,
          sensor ? 23 : 19,
          sensor ? 56 : 74,
          sensor ? 53 : 61,
        )}
        {chip(
          carrier ? 35 : sensor ? 37 : 36,
          sensor ? 38 : 36,
          sensor ? 25 : 27,
          sensor ? 22 : 25,
          carrier ? "RDK" : chipName,
        )}
        {!sensor && (
          <>
            {chip(19, 39, 10, 16)}
            {passives(36, 65, 7)}
            {passives(43, 27, 5)}
          </>
        )}
        {sensor ? (
          <>
            {header(29, 26, 12)}
            {port(39, 71, 21, 8)}
            {passives(27, 58, 2)}
            <path
              d="M65 60V48m-3 3l3-3 3 3M65 60h7m-3-3l3 3-3 3"
              fill="none"
              stroke={silkscreen}
              strokeWidth=".7"
            />
            {label("9 AXIS", 49, 66, 3)}
          </>
        ) : module ? (
          <>
            {header(19, 73, 21)}
            {header(18, 20, 21)}
            {chip(68, 36, 10, 19)}
            {label("COMPUTE MODULE", 48, 60, 3)}
          </>
        ) : flight ? (
          <>
            {header(15, 27, 14, true)}
            {header(79, 27, 14, true)}
            {port(39, 74, 23, 9)}
            <path d="M49 27v-7m-3 3l3-3 3 3" fill="none" stroke={silkscreen} />
            {label("FLIGHT", 49, 59, 3)}
          </>
        ) : expansion ? (
          <>
            {header(18, 19, 21)}
            {ribbon(26, 71, 17, 17)}
            {ribbon(57, 71, 17, 17)}
            {family === "camera-expansion" && (
              <>
                {ribbon(17, 28, 15, 11)}
                {ribbon(67, 28, 15, 11)}
              </>
            )}
            {family === "mcu-expansion" && (
              <>
                {header(79, 33, 11, true)}
                {label("ROBOT I/O", 49, 60, 3)}
              </>
            )}
          </>
        ) : family === "poe" ? (
          <>
            {port(10, 37, 23, 24)}
            {header(71, 25, 13, true)}
            <rect x="35" y="35" width="30" height="29" rx="2" fill={metal} />
            <circle cx="50" cy="49" r="12" fill={dark} />
            {[0, 90, 180, 270].map((angle) => (
              <path
                key={angle}
                d="M50 49Q37 38 50 40Q55 43 50 49Z"
                transform={`rotate(${angle} 50 49)`}
                fill={shell}
              />
            ))}
            <circle cx="50" cy="49" r="3" fill={accent} />
            <ellipse cx="32" cy="67" rx="4" ry="5" fill={metal} />
            <path d="M29 67h6m-3-3v6" stroke={detail} />
            {label("POWER + DATA", 49, 31, 3)}
          </>
        ) : (
          <>
            {header(20, 20, 20)}
            {port(78, 33, 15, 18, true)}
            {port(78, 54, 15, 20)}
            {port(18, 74, 14, 10)}
            {port(39, 75, 17, 9)}
            {port(63, 75, 12, 9)}
            {ribbon(15, 30, 13, 10)}
            {chip(68, 32, 7, 15)}
            {carrier && (
              <>
                <rect
                  x="32"
                  y="32"
                  width="36"
                  height="35"
                  rx="2"
                  fill="none"
                  stroke={silkscreen}
                  strokeDasharray="2 1"
                />
                {label("CARRIER", 50, 58, 3)}
              </>
            )}
            {asset === "rdks100p" && (
              <>
                {port(8, 56, 19, 14)}
                {label("PRO", 64, 70, 3)}
              </>
            )}
          </>
        )}
        {!sensor &&
          label(
            asset.startsWith("rdk") ? "D-ROBOTICS" : "CONTROL",
            48,
            16,
            3,
            cad ? detail : ink,
          )}
      </>
    );
  } else if (["camera", "thermal", "stereo", "tof"].includes(family)) {
    const stereo = family === "stereo";
    const thermal = family === "thermal";
    const tof = family === "tof";
    const largeLens = asset === "imx477" || asset === "rdkgmslcamera";
    const cameraLabel =
      asset === "imx219"
        ? "IMX219"
        : asset === "imx477"
          ? "IMX477"
          : asset === "ov5647"
            ? "OV5647"
            : asset === "rdkx3camera4"
              ? "RS400W"
              : asset === "rdkx3camera8" || asset === "rdkx5camera"
                ? "RS800W"
                : asset === "rdkgs130wi"
                  ? "GS130WI"
                  : asset === "rdkgs130w"
                    ? "GS130W"
                    : asset === "rdkmipicamera"
                      ? "MIPI"
                      : asset === "rdkgmslcamera"
                        ? "GMSL"
                        : thermal
                          ? "LWIR"
                          : tof
                            ? "ToF"
                            : "CAM";
    art = stereo ? (
      <>
        <path d="M8 36L16 29H84L92 36V64L84 71H16L8 64Z" fill={metal} />
        <rect x="10" y="35" width="80" height="29" rx="5" fill={dark} />
        <rect x="37" y="39" width="26" height="20" rx="2" fill={accent} />
        {lens(25, 49, 13)}
        {lens(75, 49, 13)}
        {asset === "rdkgs130wi" ? (
          chip(42, 43, 16, 12, "IMU")
        ) : (
          <>
            <path
              d="M44 45h12m-12 4h9m-9 4h12"
              fill="none"
              stroke={silkscreen}
              strokeWidth=".7"
            />
          </>
        )}
        {screw(13, 32, 1)}
        {screw(87, 32, 1)}
        {screw(13, 67, 1)}
        {screw(87, 67, 1)}
        {port(41, 68, 18, 8)}
        {label(
          asset.startsWith("rdkgs") ? cameraLabel : "STEREO",
          50,
          33,
          3,
          cad ? detail : ink,
        )}
      </>
    ) : tof ? (
      <>
        {boardBase(22, 22, 56, 55)}
        {header(30, 24, 13)}
        <rect x="33" y="39" width="34" height="22" rx="3" fill={metal} />
        <rect x="37" y="43" width="26" height="14" rx="2" fill={dark} />
        {lens(44, 50, 5)}
        <rect x="53" y="46" width="7" height="8" rx="1" fill={glass} />
        {passives(29, 64, 5)}
        {label("ToF", 61, 70, 4)}
        {ribbon(40, 76, 20, 14)}
      </>
    ) : (
      <>
        {boardBase(21, 20, 58, 59)}
        {thermal ? (
          <>
            <path d="M31 31H67L76 40V68H31Z" fill={metal} />
            {[37, 43, 49, 55, 61].map((y) => (
              <path
                key={y}
                d={`M64 ${y}h10`}
                stroke={detail}
                strokeWidth="1.5"
              />
            ))}
          </>
        ) : (
          <>
            {passives(29, 26, 9)}
            {chip(63, 39, 8, 18)}
          </>
        )}
        <rect x="31" y="34" width="35" height="34" rx="3" fill={dark} />
        {lens(48, 50, largeLens ? 23 : thermal ? 19 : 17, thermal)}
        {ribbon(37, 78, 25, 15)}
        {label(cameraLabel, 49, 73, 4)}
        {asset === "rdkgmslcamera" && (
          <>
            {port(75, 42, 17, 15)}
            <path d="M80 46h9m-9 7h9" stroke={gold} />
          </>
        )}
      </>
    );
  } else if (family === "lidar") {
    art = (
      <>
        <path d="M19 65L27 59H73L81 65V77H19Z" fill={metal} />
        <ellipse cx="50" cy="70" rx="28" ry="11" fill={dark} />
        <path d="M25 36V63C25 76 75 76 75 63V36Z" fill={shell} />
        <path d="M25 39Q50 52 75 39V57Q50 70 25 57Z" fill={glass} />
        <path
          d="M29 46Q50 54 71 46M29 53Q50 61 71 53"
          fill="none"
          stroke={detail}
          strokeWidth=".6"
        />
        <ellipse cx="50" cy="35" rx="25" ry="10" fill={metal} />
        <ellipse cx="50" cy="34" rx="20" ry="7" fill={accent} />
        <ellipse cx="50" cy="34" rx="10" ry="3" fill={dark} />
        {port(73, 64, 15, 9)}
        {screw(25, 73)}
        {screw(75, 73)}
        {label("MINI LiDAR", 50, 84, 4, cad ? detail : ink)}
      </>
    );
  } else if (family === "radar") {
    art = (
      <>
        {boardBase(18, 25, 64, 49)}
        <rect x="31" y="30" width="43" height="33" rx="2" fill={shell} />
        {[0, 1, 2].map((n) => (
          <g key={n}>
            <rect
              x={36 + n * 12}
              y="35"
              width="6"
              height="21"
              rx="1"
              fill={gold}
            />
            <path
              d={`M${39 + n * 12} 34v24`}
              stroke={detail}
              strokeWidth=".5"
            />
          </g>
        ))}
        {chip(23, 41, 7, 16)}
        {header(26, 67, 15)}
        <rect x="34" y="60" width="31" height="3" rx="1" fill={accent} />
        {label("mmWave", 52, 87, 4, cad ? detail : ink)}
      </>
    );
  } else if (family === "gnss") {
    art = (
      <>
        <path
          d="M73 58Q92 71 79 83H63"
          fill="none"
          stroke={ink}
          strokeWidth="2.5"
        />
        {port(55, 80, 12, 7)}
        {boardBase(23, 19, 54, 54)}
        <rect x="30" y="26" width="40" height="37" rx="4" fill={metal} />
        <rect x="34" y="30" width="32" height="29" rx="3" fill={shell} />
        <rect x="39" y="34" width="22" height="21" rx="2" fill={gold} />
        <circle cx="50" cy="44" r="2" fill={metal} />
        <path d="M44 44h12m-6-6v12" stroke={detail} strokeWidth=".5" />
        {label("GNSS", 50, 68, 4)}
      </>
    );
  } else if (family === "battery") {
    art = (
      <>
        <path
          d="M60 24V15Q60 9 69 9H76M65 24V18Q65 14 71 14H76"
          fill="none"
          stroke={ink}
          strokeWidth="2"
        />
        <rect x="75" y="8" width="13" height="9" rx="2" fill={gold} />
        <path d="M82 9v7" stroke={detail} />
        <path d="M24 29L36 21H70L80 31V74L67 83H24Z" fill={metal} />
        <rect x="24" y="30" width="43" height="52" rx="3" fill={shell} />
        <path d="M67 30L80 31V74L67 82Z" fill={dark} />
        <rect x="28" y="40" width="35" height="26" rx="2" fill={accent} />
        {label("LiPo", 45, 51, 7)}
        {label("POWER PACK", 45, 59, 3)}
        <path d="M30 72H60M30 75H49" stroke={detail} strokeWidth=".7" />
        <path d="M29 29L38 24H66M72 39V65" fill="none" stroke={detail} />
        <path d="M29 35h6m-3-3v6M55 35h6" stroke={ink} />
      </>
    );
  } else if (family === "case") {
    const wide = asset === "rdks100case";
    art = (
      <>
        <path d="M12 35L29 22H80L89 32V66L73 81H12Z" fill={metal} />
        <path d="M12 35H73V81H12Z" fill={dark} />
        <path d="M73 35L89 32V66L73 81Z" fill={accent} />
        <path d="M17 35L32 26H77L70 35Z" fill={shell} />
        {[21, 27, 33, 39, 45, 51, 57, 63].map((x) => (
          <path key={x} d={`M${x} 42v22`} stroke={detail} strokeWidth="2" />
        ))}
        {wide ? (
          <>
            <rect x="25" y="41" width="38" height="20" rx="2" fill={metal} />
            <path d="M30 45h28m-28 4h28m-28 4h28m-28 4h28" stroke={detail} />
          </>
        ) : (
          <>
            <circle cx="44" cy="52" r="13" fill={metal} />
            <circle cx="44" cy="52" r="10" fill={dark} />
            {[0, 90, 180, 270].map((a) => (
              <path
                key={a}
                d="M44 52Q31 42 44 43Q48 47 44 52Z"
                transform={`rotate(${a} 44 52)`}
                fill={shell}
              />
            ))}
            <circle cx="44" cy="52" r="3" fill={accent} />
          </>
        )}
        {port(20, 69, 14, 8)}
        {port(39, 69, 14, 8)}
        {port(59, 69, 10, 8)}
        {screw(17, 39, 1)}
        {screw(68, 39, 1)}
        {screw(17, 77, 1)}
        {label(
          wide ? "S100" : asset === "rdkx3case" ? "X3" : "X5",
          54,
          31,
          4,
          cad ? detail : ink,
        )}
      </>
    );
  } else if (family === "power") {
    art = (
      <>
        <path
          d="M71 58Q94 54 90 77Q87 91 66 86H57"
          fill="none"
          stroke={ink}
          strokeWidth="2.5"
        />
        <rect x="46" y="82" width="14" height="8" rx="2" fill={metal} />
        <path d="M47 84H41V88H47" fill={dark} />
        <path d="M27 24V13H33V24M45 24V13H51V24" fill={metal} />
        <path d="M21 28L31 21H63L74 32V63L61 74H21Z" fill={metal} />
        <rect x="21" y="29" width="40" height="45" rx="5" fill={dark} />
        <path d="M61 30L74 32V63L61 73Z" fill={accent} />
        <rect x="28" y="38" width="26" height="24" rx="2" fill={shell} />
        {label("DC", 41, 48, 6, cad ? detail : ink)}
        {label("POWER", 41, 56, 3.5, cad ? detail : ink)}
        <path
          d="M29 65H51M29 68H43M65 38v21"
          stroke={detail}
          strokeWidth=".6"
        />
      </>
    );
  }

  return (
    <g
      stroke={ink}
      strokeWidth={cad ? 0.75 : 0.7}
      strokeLinejoin="round"
      strokeLinecap="round"
      data-art-style={style}
      data-visual-style={style}
    >
      {realistic && (
        <defs>
          <linearGradient id={`${id}-accent`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor={color} />
            <stop offset=".5" stopColor={color} />
            <stop offset="1" stopColor="#344F60" />
          </linearGradient>
          <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#F0F5F7" />
            <stop offset=".35" stopColor="#AEBEC7" />
            <stop offset=".6" stopColor="#D9E3E8" />
            <stop offset="1" stopColor="#788F9D" />
          </linearGradient>
          <linearGradient id={`${id}-shell`} x1="0" y1="0" x2=".8" y2="1">
            <stop stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#BFCFD8" />
          </linearGradient>
          <linearGradient id={`${id}-dark`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#50636C" />
            <stop offset=".5" stopColor="#293C47" />
            <stop offset="1" stopColor="#14242F" />
          </linearGradient>
          <linearGradient id={`${id}-pcb`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#458A73" />
            <stop offset=".55" stopColor="#246D60" />
            <stop offset="1" stopColor="#164D4A" />
          </linearGradient>
          <radialGradient id={`${id}-glass`} cx=".3" cy=".25" r=".8">
            <stop stopColor="#A8DDE2" />
            <stop offset=".3" stopColor="#497C94" />
            <stop offset=".7" stopColor="#173147" />
            <stop offset="1" stopColor="#4B697B" />
          </radialGradient>
          <radialGradient id={`${id}-infrared`} cx=".3" cy=".25" r=".8">
            <stop stopColor="#E3CAA3" />
            <stop offset=".35" stopColor="#8E7D68" />
            <stop offset=".8" stopColor="#3C3F3A" />
            <stop offset="1" stopColor="#AB9B7E" />
          </radialGradient>
        </defs>
      )}
      {art}
    </g>
  );
}
