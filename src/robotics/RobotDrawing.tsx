import { memo } from "react";
import type { VisualStyle } from "../model/types";
import type { RobotArticulation } from "./types";
import { robotAssembly } from "./registry";
import { projectRobot } from "./projection";
import { dot, normalize } from "./math";
const light = normalize([-0.4, 0.7, -1]);
export const RobotDrawing = memo(function RobotDrawing({
  asset,
  color,
  style,
  articulation,
}: {
  asset: string;
  color: string;
  style: VisualStyle;
  articulation?: RobotArticulation;
}) {
  const rig = robotAssembly(asset);
  if (!rig) return null;
  const palette = {
    shell: "#DCE6EC",
    accent: color,
    metal: "#91A8B8",
    dark: "#263A49",
    glass: "#376A82",
    rubber: "#24313B",
  };
  return (
    <g
      aria-hidden="true"
      data-robotics-asset={asset}
      data-visual-style={style}
      strokeLinejoin="round"
    >
      {projectRobot(rig, articulation).faces.map((face) => {
        const base = palette[face.finish],
          shade = 0.7 + 0.3 * Math.max(0, dot(face.normal, light));
        const fill =
          style === "cad"
            ? "#F8FAFC"
            : style === "stylized"
              ? base
              : base.replace(
                  /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i,
                  (_, r, g, b) =>
                    `rgb(${[r, g, b].map((c) => Math.round(parseInt(c, 16) * shade)).join(",")})`,
                );
        return (
          <polygon
            key={face.partId + ":" + face.solidId}
            data-robot-part-id={face.partId}
            points={face.points
              .map((p) => p.map((n) => Number(n.toFixed(4))).join(","))
              .join(" ")}
            fill={fill}
            stroke={style === "cad" ? "#526575" : "#526D7D"}
            strokeWidth={style === "cad" ? 0.38 : 0.18}
          >
            <title>{rig.parts.find((p) => p.id === face.partId)?.label}</title>
          </polygon>
        );
      })}
    </g>
  );
});
