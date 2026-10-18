import { z } from "zod";
import type { PhysicalProfile } from "./prototyping";

/** Physical material presets are versioned modeling assumptions for concept
 * prototyping, not measured data. Friction and restitution are per-collider
 * tuning estimates: the physics engine combines the coefficients of the two
 * contacting colliders (Rapier averages them by default), so a preset never
 * describes a validated material pair. Densities feed a disclosed mass
 * estimate over an explicitly supplied volume — Vizio never infers volume
 * from appearance, colliders or bounds. Values for a specific alloy, grade or
 * finish must come from the user's own measurements or sources, not from
 * these illustrative defaults. */
const PHYSICAL_MATERIAL_IDS = [
  "aluminium",
  "steel",
  "abs-plastic",
  "rubber",
  "glass",
] as const;

export type PhysicalMaterialId = (typeof PHYSICAL_MATERIAL_IDS)[number];

/** A chosen preset row, pinned to its table version. */
export type PhysicalMaterialSelection = {
  id: PhysicalMaterialId;
  version: 1;
};

/** One immutable v1 table row. Correcting a coefficient means publishing a
 * new preset version; v1 rows never change under saved selections. */
export type PhysicalMaterialPreset = {
  readonly id: PhysicalMaterialId;
  readonly version: 1;
  readonly label: string;
  /** kg/m³ — estimate input for the density×volume mass estimate. */
  readonly densityKgM3: number;
  /** Dimensionless collider tuning estimate, not a measured pair value. */
  readonly friction: number;
  /** Dimensionless collider tuning estimate, not a measured pair value. */
  readonly restitution: number;
};

const PHYSICAL_MATERIAL_ROWS = [
  {
    id: "aluminium",
    version: 1,
    label: "Aluminium",
    densityKgM3: 2700,
    friction: 0.4,
    restitution: 0.1,
  },
  {
    id: "steel",
    version: 1,
    label: "Steel",
    densityKgM3: 7850,
    friction: 0.45,
    restitution: 0.05,
  },
  {
    id: "abs-plastic",
    version: 1,
    label: "ABS plastic",
    densityKgM3: 1050,
    friction: 0.35,
    restitution: 0.25,
  },
  {
    id: "rubber",
    version: 1,
    label: "Rubber",
    densityKgM3: 1100,
    friction: 0.9,
    restitution: 0.6,
  },
  {
    id: "glass",
    version: 1,
    label: "Glass",
    densityKgM3: 2500,
    friction: 0.4,
    restitution: 0.1,
  },
] as const satisfies readonly PhysicalMaterialPreset[];
for (const row of PHYSICAL_MATERIAL_ROWS) Object.freeze(row);

/** The frozen v1 table: no consumer edit can change what a saved selection
 * resolves to for everyone. Lookup is a direct scan over five rows. */
export const PHYSICAL_MATERIAL_PRESETS: readonly PhysicalMaterialPreset[] =
  Object.freeze(PHYSICAL_MATERIAL_ROWS);

export const physicalMaterialSelectionSchema = z.strictObject({
  id: z.enum(PHYSICAL_MATERIAL_IDS),
  version: z.literal(1),
});

/** Total mass the simulation accepts for one rigid body. The same bound the
 * profile schema enforces on a declared mass; a density-derived estimate that
 * exceeds it stays stored as inputs and is blocked at run time — never
 * clamped or substituted. */
export const MAX_PHYSICAL_MASS_KG = 1e9;

/** How each resolved quantity was obtained, so UI and reports can label
 * declared values, preset assumptions and estimates separately. */
export type ResolvedPhysicalProfile = {
  preset?: PhysicalMaterialPreset;
  densityKgM3?: number;
  densitySource: "override" | "preset" | "unknown";
  /** Effective density × the explicitly supplied volume: a disclosed
   * estimate of the whole rigid compound's mass. */
  densityMassKg?: number;
  massKg?: number;
  massSource: "declared" | "density-volume" | "unknown";
  friction?: number;
  frictionSource: "override" | "preset" | "unknown";
  restitution?: number;
  restitutionSource: "override" | "preset" | "unknown";
};

/** Pure precedence resolution for one item's physical profile. Manual
 * density, friction, restitution and mass override the preset — including
 * zero — and a declared mass wins even when it is invalid: the resolver never
 * silently falls back to the density estimate. Missing quantities stay
 * undefined so the simulation's own run defaults apply. A selection whose id
 * or version is not in the v1 table resolves no preset. */
export function resolvePhysicalProfile(
  profile?: PhysicalProfile,
): ResolvedPhysicalProfile {
  const selection = profile?.materialPreset;
  const preset =
    selection?.version === 1
      ? PHYSICAL_MATERIAL_PRESETS.find((row) => row.id === selection.id)
      : undefined;
  const densityOverride = profile?.densityKgM3;
  const densityKgM3 = densityOverride ?? preset?.densityKgM3;
  const volumeM3 = profile?.volumeM3;
  const densityMassKg =
    densityKgM3 !== undefined && volumeM3 !== undefined
      ? densityKgM3 * volumeM3
      : undefined;
  const declaredMass = profile?.massKg;
  const massKg = declaredMass !== undefined ? declaredMass : densityMassKg;
  const friction = profile?.friction ?? preset?.friction;
  const restitution = profile?.restitution ?? preset?.restitution;
  return {
    ...(preset ? { preset } : {}),
    ...(densityKgM3 !== undefined ? { densityKgM3 } : {}),
    densitySource:
      densityOverride !== undefined
        ? "override"
        : preset
          ? "preset"
          : "unknown",
    ...(densityMassKg !== undefined ? { densityMassKg } : {}),
    ...(massKg !== undefined ? { massKg } : {}),
    massSource:
      declaredMass !== undefined
        ? "declared"
        : densityMassKg !== undefined
          ? "density-volume"
          : "unknown",
    ...(friction !== undefined ? { friction } : {}),
    frictionSource:
      profile?.friction !== undefined
        ? "override"
        : preset
          ? "preset"
          : "unknown",
    ...(restitution !== undefined ? { restitution } : {}),
    restitutionSource:
      profile?.restitution !== undefined
        ? "override"
        : preset
          ? "preset"
          : "unknown",
  };
}

/** True for a total mass the physics solver can represent: defined, finite,
 * positive, at or under MAX_PHYSICAL_MASS_KG, and still positive with a
 * finite reciprocal after f32 rounding — the reciprocal test rejects
 * underflowed tiny estimates a float32 solver would treat as zero. Callers
 * block unsupported masses; nothing is clamped or substituted. */
export function isSupportedPhysicalMass(mass: number | undefined): boolean {
  return (
    mass !== undefined &&
    Number.isFinite(mass) &&
    mass > 0 &&
    mass <= MAX_PHYSICAL_MASS_KG &&
    Math.fround(mass) > 0 &&
    Number.isFinite(Math.fround(1 / mass))
  );
}
