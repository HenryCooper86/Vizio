// The case's solids (R165): the plan from enclosure.ts made into closed
// meshes with manifold-3d (Apache-2.0, exact version; its wasm loads only when
// a case is made), for the bench to draw and for the STL files. Every mesh is
// in millimetres. `display` keeps the case frame (the lid on the base, the
// pipes in their holes); `print` lays each part flat for printing: the base
// on its floor, the lid upside down, the pipes on their heads.

import type { ManifoldToplevel, Manifold as ManifoldT } from "manifold-3d";
import { PRINT, type CasePlan } from "./enclosure";
import type { TriMesh } from "./stl";

export type CaseMeshes = { base: TriMesh; lid: TriMesh; pipes: TriMesh | null };
export type CaseSolids = { display: CaseMeshes; print: CaseMeshes; volumes: { base: number; lid: number; pipes: number } };

let loading: Promise<ManifoldToplevel> | null = null;

/** The engine, loaded once. `wasmUrl` is where the page serves manifold.wasm; node finds it beside the module. */
export function loadManifold(wasmUrl?: string): Promise<ManifoldToplevel> {
  loading ??= import("manifold-3d").then(async ({ default: Module }) => {
    const wasm = await Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
    wasm.setup();
    return wasm;
  });
  return loading;
}

const SEGMENTS = 40;

function meshOf(m: ManifoldT): TriMesh {
  const mesh = m.getMesh();
  const stride = mesh.numProp;
  const n = mesh.vertProperties.length / stride;
  const positions = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    positions[i * 3] = mesh.vertProperties[i * stride];
    positions[i * 3 + 1] = mesh.vertProperties[i * stride + 1];
    positions[i * 3 + 2] = mesh.vertProperties[i * stride + 2];
  }
  return { positions, indices: Uint32Array.from(mesh.triVerts) };
}

/** Lay a solid on the build plate: its lowest point at z = 0. */
function onPlate(m: ManifoldT): ManifoldT {
  const box = m.boundingBox();
  return m.translate([0, 0, -box.min[2]]);
}

export function caseSolids(wasm: ManifoldToplevel, plan: CasePlan): CaseSolids {
  const { Manifold, CrossSection } = wasm;
  const { wall, floor, lid: lidT, lip } = PRINT;
  const { length: IL, width: IW, height: H } = plan.inner;
  const made: ManifoldT[] = [];
  const keep = <T extends ManifoldT>(m: T): T => (made.push(m), m);

  const box = (min: [number, number, number], max: [number, number, number]) =>
    keep(Manifold.cube([max[0] - min[0], max[1] - min[1], max[2] - min[2]]).translate(min));
  const rod = (x: number, y: number, z0: number, z1: number, d: number) => keep(Manifold.cylinder(z1 - z0, d / 2, d / 2, SEGMENTS).translate([x, y, z0]));
  // The outside: a rectangle around the cavity, its corners rounded by the wall's thickness.
  const outline = CrossSection.square([IL, IW]).offset(wall, "Round", 2, SEGMENTS);

  // Base: the shell, the supports, then the openings.
  let base = keep(outline.extrude(H + floor).translate([0, 0, -floor]));
  base = keep(base.subtract(box([0, 0, 0], [IL, IW, H + 1])));
  for (const s of plan.supports) {
    if (s.kind === "standoff") {
      const post = keep(rod(s.x, s.y, -floor / 2, s.height, s.d).subtract(rod(s.x, s.y, 0.6, s.height + 1, s.pilot)));
      base = keep(base.add(post));
    } else base = keep(base.add(box([s.x - s.size / 2, s.y - s.size / 2, -floor / 2], [s.x + s.size / 2, s.y + s.size / 2, s.height])));
  }
  for (const c of plan.cuts) base = keep(base.subtract(box(c.min, c.max)));

  // Lid: a plate on the walls, a lip that reaches inside them, and its holes.
  let lid = keep(outline.extrude(lidT).translate([0, 0, H]));
  const f = lip.fit;
  const t = lip.thickness;
  const ring = CrossSection.square([IL - 2 * f, IW - 2 * f]).subtract(CrossSection.square([IL - 2 * f - 2 * t, IW - 2 * f - 2 * t]).translate([t, t]));
  lid = keep(lid.add(keep(ring.extrude(lip.depth + 0.5).translate([f, f, H - lip.depth]))));
  for (const h of plan.lidHoles) lid = keep(lid.subtract(rod(h.x, h.y, H - lip.depth - 1, H + lidT + 1, h.d)));
  ring.delete();
  outline.delete();

  // Light pipes: a rod down to just above its LED, and a head that rests on the lid.
  let pipes: ManifoldT | null = null;
  for (const p of plan.pipes) {
    const one = keep(rod(p.x, p.y, p.z0, p.z1, p.d).add(rod(p.x, p.y, p.z1, p.z1 + p.headHeight, p.head)));
    pipes = pipes ? keep(pipes.add(one)) : one;
  }

  const lidFlat = keep(onPlate(keep(lid.rotate([180, 0, 0]))));
  const pipesFlat = pipes ? keep(onPlate(keep(pipes.rotate([180, 0, 0])))) : null;
  const out: CaseSolids = {
    display: { base: meshOf(base), lid: meshOf(lid), pipes: pipes ? meshOf(pipes) : null },
    print: { base: meshOf(keep(base.translate([0, 0, floor]))), lid: meshOf(lidFlat), pipes: pipesFlat ? meshOf(pipesFlat) : null },
    volumes: { base: base.volume(), lid: lid.volume(), pipes: pipes?.volume() ?? 0 },
  };
  for (const m of made) m.delete();
  return out;
}
