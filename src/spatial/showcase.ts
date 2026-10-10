import type { PresentationScene, Project } from "../model/types";
import { poseFor } from "./layout";

/**
 * Auto-framed showcase scenes computed from the concept's own spatial data:
 * a hero three-quarter view, a side profile, and an overhead shot around the
 * assembled bounds. Pure project-data math, so it works for every platform,
 * including uploaded models, without talking to the renderer.
 */

// Rough illustrative envelopes (half-extent, meters) for framing margins.
const ENVELOPE: Record<string, number> = {
  car: 2.4,
  suv: 2.5,
  van: 2.6,
  truck: 3.2,
  motorcycle: 1.3,
  bicycle: 1.1,
  escooter: 0.8,
  tricycle: 1.3,
  airplane: 3.4,
  drone: 1.4,
  custom: 2.5,
};

function boundsOf(project: Project) {
  const points: { x: number; y: number; z: number; r: number }[] = [];
  const spatial = [
    ...(project.vehicle
      ? [
          {
            asset: project.vehicle.asset,
            pose3d: poseFor(project.vehicle, project),
          },
        ]
      : []),
    ...project.items
      .filter((i) => i.kind === "component")
      .map((item) => ({ asset: item.asset, pose3d: poseFor(item, project) })),
  ];
  for (const item of spatial) {
    points.push({
      x: item.pose3d.x,
      y: item.pose3d.y,
      z: item.pose3d.z,
      r: (ENVELOPE[item.asset] ?? 0.45) * (item.pose3d.scale || 1),
    });
  }
  if (!points.length) return null;
  const center = points.reduce(
    (acc, p) => ({
      x: acc.x + p.x / points.length,
      y: acc.y + p.y / points.length,
      z: acc.z + p.z / points.length,
    }),
    { x: 0, y: 0, z: 0 },
  );
  // Frame the farthest envelope edge, lifted a little for a product feel.
  const radius = Math.max(
    1.4,
    ...points.map(
      (p) => Math.hypot(p.x - center.x, p.y - center.y, p.z - center.z) + p.r,
    ),
  );
  return { center: { ...center, y: center.y + radius * 0.12 }, radius };
}

function scene(
  id: string,
  name: string,
  caption: string,
  position: [number, number, number],
  target: [number, number, number],
): PresentationScene {
  return {
    id,
    name,
    caption,
    duration: 5,
    camera: { position, target },
    explosion: { amount: 0, mode: "materials" },
    grid: false,
    orbit: false,
  };
}

export function showcaseScenes(project: Project): PresentationScene[] {
  const bounds = boundsOf(project);
  if (!bounds) return [];
  const { center, radius } = bounds;
  // Perspective fov is 40°; keep the assembly comfortably inside the frame.
  const distance = radius * 2.6;
  const at = (azimuthDeg: number, elevationDeg: number) => {
    const az = (azimuthDeg * Math.PI) / 180,
      el = (elevationDeg * Math.PI) / 180;
    return [
      center.x + distance * Math.sin(az) * Math.cos(el),
      center.y + distance * Math.sin(el),
      center.z + distance * Math.cos(az) * Math.cos(el),
    ] as [number, number, number];
  };
  const target: [number, number, number] = [center.x, center.y, center.z];
  const stamp = Date.now().toString(36);
  return [
    scene(
      `showcase-hero-${stamp}`,
      "Hero three-quarter",
      "",
      at(-38, 16),
      target,
    ),
    scene(`showcase-profile-${stamp}`, "Side profile", "", at(90, 6), target),
    scene(`showcase-overhead-${stamp}`, "Overhead", "", at(-32, 68), target),
  ];
}
