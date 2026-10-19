import { robotAssembly } from "../robotics/registry";
import { z } from "zod";

/** Saved visual presets for one material region. Looks only — paint, metal,
 * plastic — never physical properties or simulation behaviour. */
export type MaterialPreset =
  "painted-metal" | "aluminium" | "steel" | "plastic" | "rubber" | "glass";

/** How glossy a saved material reads. */
export type SurfaceFinish = "matte" | "satin" | "polished";

/** One region's saved choices; every field is optional so each can be cleared
 * independently. An override with no fields set is normalized away. */
export type MaterialOverride = {
  preset?: MaterialPreset;
  color?: string;
  finish?: SurfaceFinish;
};

/** Region-keyed overrides for a single asset. Keys are strictly validated at
 * runtime: semantic regions the renderer reports, or stable per-asset
 * `slot:<index>` regions for otherwise unnamed materials. */
export type AssetMaterials = Partial<Record<string, MaterialOverride>>;
/** Region overrides for individual robot parts of one component, keyed by
 * exact rig part id. Each part keeps the whole-asset region schema; parts
 * with no entry inherit the asset-level fields. */
export type PartMaterials = Partial<Record<string, AssetMaterials>>;
/** An editable material region of one asset, as reported by the renderer.
 * Root-level entries carry no `partId`; entries of a selected robot part
 * are tagged with that part's id. */
export type MaterialRegion = { id: string; label: string; partId?: string };

/** Available regions per selected asset root, keyed by item id. */
export type MaterialRegionMap = Readonly<
  Record<string, readonly MaterialRegion[]>
>;

/** Preset choices for UI pickers; "Original" (no override) is a UI action,
 * not a preset. */
export const MATERIAL_PRESETS = [
  { id: "painted-metal", label: "Painted metal" },
  { id: "aluminium", label: "Aluminium" },
  { id: "steel", label: "Steel" },
  { id: "plastic", label: "Plastic" },
  { id: "rubber", label: "Rubber" },
  { id: "glass", label: "Glass" },
] as const satisfies readonly { id: MaterialPreset; label: string }[];

export const SURFACE_FINISHES = [
  { id: "matte", label: "Matte" },
  { id: "satin", label: "Satin" },
  { id: "polished", label: "Polished" },
] as const satisfies readonly { id: SurfaceFinish; label: string }[];

/** Semantic regions shared by procedural finishes: painted body panels plus
 * the non-body finishes (lenses, tires, lamps...) that body edits must not
 * override. */
const SEMANTIC_REGION_IDS = {
  body: true,
  "finish:metal": true,
  "finish:dark": true,
  "finish:rubber": true,
  "finish:glass": true,
  "finish:lamp": true,
} as const satisfies Record<string, true>;

export const SEMANTIC_MATERIAL_REGIONS: readonly string[] =
  Object.keys(SEMANTIC_REGION_IDS);

/** Unnamed GLB materials keep one slot each, numbered by traversal order. */
export const MATERIAL_SLOT_LIMIT = 9999;
export const MAX_MATERIAL_REGIONS = 128;
/** Total saved part regions across every part of one component; each part
 * alone still keeps `MAX_MATERIAL_REGIONS`. */
export const MAX_PART_MATERIAL_REGIONS = 512;
/** Distinct parts one component keeps overrides for. */
const MAX_MATERIAL_PARTS = 128;
/** Rig part ids stay bounded like every other saved id. */
const MATERIAL_PART_ID_LIMIT = 100;

const SLOT_REGION_KEY = /^slot:(?:0|[1-9]\d{0,3})$/;

/** True for one of the semantic region ids or a canonical `slot:<0..9999>`. */
export function isMaterialRegionKey(key: string): boolean {
  return Object.hasOwn(SEMANTIC_REGION_IDS, key) || SLOT_REGION_KEY.test(key);
}

const materialColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Material colors must be six-digit hex values");

const MATERIAL_PRESET_IDS = MATERIAL_PRESETS.map((preset) => preset.id) as [
  MaterialPreset,
  ...MaterialPreset[],
];
const SURFACE_FINISH_IDS = SURFACE_FINISHES.map((finish) => finish.id) as [
  SurfaceFinish,
  ...SurfaceFinish[],
];

export const materialOverrideSchema = z.strictObject({
  preset: z.enum(MATERIAL_PRESET_IDS).optional(),
  color: materialColor.optional(),
  finish: z.enum(SURFACE_FINISH_IDS).optional(),
});

const materialRegionKey = z
  .string()
  .refine(isMaterialRegionKey, "Unknown material region");

/** Undefined-valued fields do not count: an override that serializes to
 * nothing is empty and normalizes away. */
const isEmptyOverride = (override: MaterialOverride) =>
  JSON.stringify(override) === "{}";

export const assetMaterialsSchema = z
  .record(materialRegionKey, materialOverrideSchema)
  .refine(
    (entries) => Object.keys(entries).length <= MAX_MATERIAL_REGIONS,
    `An asset keeps at most ${MAX_MATERIAL_REGIONS} material overrides`,
  )
  .transform((entries) => {
    const kept = Object.fromEntries(
      Object.entries(entries).filter(
        ([, override]) => !isEmptyOverride(override),
      ),
    );
    return Object.keys(kept).length ? (kept as AssetMaterials) : undefined;
  });
export const partMaterialsSchema = z
  .record(z.string().min(1).max(MATERIAL_PART_ID_LIMIT), assetMaterialsSchema)
  .refine(
    (entries) => Object.keys(entries).length <= MAX_MATERIAL_PARTS,
    `An asset keeps materials for at most ${MAX_MATERIAL_PARTS} parts`,
  )
  .refine(
    (entries) =>
      Object.values(entries).reduce(
        (count, regions) => count + Object.keys(regions ?? {}).length,
        0,
      ) <= MAX_PART_MATERIAL_REGIONS,
    `An asset keeps at most ${MAX_PART_MATERIAL_REGIONS} part material overrides`,
  )
  .transform((entries) => {
    const kept = Object.fromEntries(
      Object.entries(entries).filter(
        ([, materials]) => materials !== undefined,
      ),
    );
    return Object.keys(kept).length ? (kept as PartMaterials) : undefined;
  });

/** True for an exact authored part id of the robot rig behind `asset`;
 * per-part materials exist only on those parts, never on assets without a
 * rig. */
export function isRobotMaterialPart(asset: string, partId: string): boolean {
  return (
    robotAssembly(asset)?.parts.some((part) => part.id === partId) ?? false
  );
}

/** Merge a patch into a region override. An undefined patch removes the
 * region; undefined patch values clear their property; a result with no
 * fields normalizes to absence. */
export function mergeMaterialOverride(
  existing: MaterialOverride | undefined,
  patch: Partial<MaterialOverride> | undefined,
): MaterialOverride | undefined {
  if (patch === undefined) return undefined;
  const merged: MaterialOverride = { ...existing };
  for (const key of ["preset", "color", "finish"] as const) {
    if (!Object.hasOwn(patch, key)) continue;
    // Key and value stay uncorrelated unions to TypeScript; assign keeps it honest.
    if (patch[key] === undefined) delete merged[key];
    else Object.assign(merged, { [key]: patch[key] });
  }
  return isEmptyOverride(merged) ? undefined : merged;
}

/** Return the next materials map with one region set, removed, or left
 * untouched. Empty maps normalize to undefined, and an unchanged region
 * returns the original map so no-op edits keep item identity. */
export function withMaterialRegion(
  materials: AssetMaterials | undefined,
  region: string,
  override: MaterialOverride | undefined,
): AssetMaterials | undefined {
  const had = materials !== undefined && Object.hasOwn(materials, region);
  if (override === undefined) {
    if (!had) return materials;
    const { [region]: _dropped, ...rest } = materials;
    return Object.keys(rest).length ? rest : undefined;
  }
  if (had && JSON.stringify(materials![region]) === JSON.stringify(override))
    return materials;
  return { ...materials, [region]: override };
}
