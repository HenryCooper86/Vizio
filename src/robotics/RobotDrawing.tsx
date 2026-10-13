import { memo } from "react";
import type { VisualStyle } from "../model/types";
import type { RobotArticulation } from "./types";
import { robotAssembly } from "./registry";
import { projectRobot } from "./projection";
import { dot, normalize } from "./math";
const light = normalize([-0.4, 0.7, -1]);
const previews = new Map<string, string>();
export const RobotDrawing = memo(function RobotDrawing({
  asset,
  color,
  style,
  articulation,
  preview = false,
}: {
  asset: string;
  color: string;
  style: VisualStyle;
  articulation?: RobotArticulation;
  preview?: boolean;
}) {
  const rig = robotAssembly(asset);
  if (!rig) return null;
  // Thumbnail SVGs contain only catalog geometry, numeric coordinates and validated colors.
  const accent = /^#[a-f\d]{6}$/i.test(color) ? color : "#246BCE";
  const key = `${asset}:${accent}:${style}`;
  const cached = preview && !articulation ? previews.get(key) : undefined;
  const image = (href: string) => (
    <image
      aria-hidden="true"
      data-robotics-asset={asset}
      data-visual-style={style}
      width="100"
      height="100"
      href={href}
    />
  );
  if (cached) return image(cached);
  const palette = {
    shell: "#DCE6EC",
    accent,
    metal: "#91A8B8",
    dark: "#263A49",
    glass: "#376A82",
    rubber: "#24313B",
  };
  const polygons = projectRobot(rig, articulation).faces.map((face) => {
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
    return {
      face,
      fill,
      stroke: style === "cad" ? "#526575" : fill,
      strokeWidth: style === "cad" ? 0.28 : 0.06,
      points: face.points
        .map((p) => p.map((n) => Number(n.toFixed(4))).join(","))
        .join(" "),
    };
  });
  if (preview) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g stroke-linejoin="round">${polygons.map((p) => `<polygon points="${p.points}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}"/>`).join("")}</g></svg>`;
    const href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    if (!articulation) {
      if (previews.size >= 96) previews.delete(previews.keys().next().value!);
      previews.set(key, href);
    }
    return image(href);
  }
  return (
    <g
      aria-hidden="true"
      data-robotics-asset={asset}
      data-visual-style={style}
      strokeLinejoin="round"
    >
      {polygons.map(({ face, ...paint }) => (
        <polygon
          key={face.partId + ":" + face.solidId}
          data-robot-part-id={face.partId}
          {...paint}
        />
      ))}
    </g>
  );
});
