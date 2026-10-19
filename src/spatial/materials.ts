import * as T from "three";
import type {
  AssetMaterials,
  MaterialOverride,
  MaterialPreset,
  MaterialRegion,
  PartMaterials,
  SurfaceFinish,
} from "../model/materials";
import type { RenderStyle } from "./modeling";

/**
 * Saved VISUAL materials for displayed 3D assets.
 *
 * Regions come from the materials an instance actually renders: procedural
 * finishes map to semantic regions (paint becomes the body), every other
 * displayed material keeps a stable traversal-order slot. Edited instances
 * own their replacement materials; original materials remain available for
 * exact reset, including unlit GLBs. Geometry and textures stay shared within
 * the instance, never across cached sources or other assets.
 */

const SEMANTIC_FINISHES: Record<string, true> = {
  paint: true,
  glass: true,
  rubber: true,
  metal: true,
  dark: true,
  lamp: true,
};

const REGION_LABELS: Record<string, string> = {
  body: "Body",
  "finish:glass": "Glass",
  "finish:rubber": "Rubber",
  "finish:metal": "Metal",
  "finish:dark": "Dark trim",
  "finish:lamp": "Lamps",
};

type PresetProfile = {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  transmission: number;
  thickness: number;
  ior: number;
};

const PRESET_PROFILES: Record<MaterialPreset, PresetProfile> = {
  "painted-metal": {
    metalness: 0.55,
    roughness: 0.42,
    clearcoat: 0.7,
    clearcoatRoughness: 0.18,
    transmission: 0,
    thickness: 0,
    ior: 1.5,
  },
  aluminium: {
    metalness: 0.92,
    roughness: 0.32,
    clearcoat: 0.05,
    clearcoatRoughness: 0.2,
    transmission: 0,
    thickness: 0,
    ior: 1.5,
  },
  steel: {
    metalness: 1,
    roughness: 0.38,
    clearcoat: 0,
    clearcoatRoughness: 0.25,
    transmission: 0,
    thickness: 0,
    ior: 1.5,
  },
  plastic: {
    metalness: 0,
    roughness: 0.52,
    clearcoat: 0.25,
    clearcoatRoughness: 0.32,
    transmission: 0,
    thickness: 0,
    ior: 1.5,
  },
  rubber: {
    metalness: 0,
    roughness: 0.94,
    clearcoat: 0,
    clearcoatRoughness: 0.5,
    transmission: 0,
    thickness: 0,
    ior: 1.5,
  },
  glass: {
    metalness: 0.04,
    roughness: 0.09,
    clearcoat: 0.45,
    clearcoatRoughness: 0.1,
    transmission: 0.9,
    thickness: 0.12,
    ior: 1.5,
  },
};

type FinishProfile = {
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  /** Glass targets only: frosted satin/transmission levels. */
  transmission?: number;
};

const FINISH_PROFILES: Record<SurfaceFinish, FinishProfile> = {
  matte: { roughness: 0.88, clearcoat: 0.04, clearcoatRoughness: 0.45 },
  satin: { roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.22 },
  polished: { roughness: 0.14, clearcoat: 0.85, clearcoatRoughness: 0.08 },
};

const GLASS_FINISH_PROFILES: Record<SurfaceFinish, FinishProfile> = {
  matte: {
    roughness: 0.55,
    clearcoat: 0,
    clearcoatRoughness: 0.4,
    transmission: 0.62,
  },
  satin: {
    roughness: 0.16,
    clearcoat: 0.2,
    clearcoatRoughness: 0.15,
    transmission: 0.88,
  },
  polished: {
    roughness: 0.03,
    clearcoat: 0.4,
    clearcoatRoughness: 0.08,
    transmission: 0.96,
  },
};

function semanticFinishOf(material: T.Material): string | undefined {
  const tag =
    typeof material.userData.finish === "string"
      ? material.userData.finish
      : (material.name || "").toLowerCase().split(/[._ -]/)[0];
  return Object.hasOwn(SEMANTIC_FINISHES, tag) ? tag : undefined;
}

export type MaterialRegionEntry = {
  region: MaterialRegion;
  materials: T.Material[];
  bindings: {
    mesh: T.Mesh;
    index: number | null;
    original: T.Material;
    /** Owning robot link: mesh userData or nearest authored part ancestor. */
    part?: string;
  }[];
};

/** Deterministic for one instance: first-encounter order, slots by material
 * identity. Bindings record the owning robot link — the mesh's own
 * robotPartId, else the nearest authored part ancestor — so callers can
 * scope the same root identities per part without renumbering. */
export function collectMaterialRegions(
  root: T.Object3D,
): MaterialRegionEntry[] {
  const entries: MaterialRegionEntry[] = [];
  const byId = new Map<string, MaterialRegionEntry>();
  const slotOf = new Map<T.Material, number>();
  const visit = (object: T.Object3D, inherited: string | undefined) => {
    if (
      !object.visible ||
      object.userData.noPick ||
      object.userData.explosionExclude ||
      object.userData.collisionVolume
    )
      return;
    const own = object.userData.robotPartId;
    const part = typeof own === "string" ? own : inherited;
    const mesh = object as T.Mesh;
    if (mesh.isMesh && mesh.material) {
      const list = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const [index, material] of list.entries()) {
        if (!material.visible) continue;
        if (
          Array.isArray(mesh.material) &&
          !mesh.geometry.groups.some(
            (group) =>
              group.materialIndex === index &&
              group.count > 0 &&
              group.start <
                mesh.geometry.drawRange.start + mesh.geometry.drawRange.count &&
              group.start + group.count > mesh.geometry.drawRange.start,
          )
        )
          continue;
        const finish = semanticFinishOf(material);
        let id: string, label: string;
        if (finish) {
          id = finish === "paint" ? "body" : `finish:${finish}`;
          label = REGION_LABELS[id];
        } else {
          let slot = slotOf.get(material);
          if (slot === undefined) {
            slot = slotOf.size;
            slotOf.set(material, slot);
          }
          id = `slot:${slot}`;
          label = material.name?.trim()
            ? material.name
            : `Material ${slot + 1}`;
        }
        let entry = byId.get(id);
        if (!entry) {
          entry = { region: { id, label }, materials: [], bindings: [] };
          byId.set(id, entry);
          entries.push(entry);
        }
        if (!entry.materials.includes(material)) entry.materials.push(material);
        entry.bindings.push({
          mesh,
          index: Array.isArray(mesh.material) ? index : null,
          original: material,
          part,
        });
      }
    }
    for (const child of object.children) visit(child, part);
  };
  visit(root, undefined);
  return entries;
}

type Baseline = {
  color: T.Color;
  emissive?: T.Color;
  glowing: boolean;
  metalness?: number;
  roughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  metalnessMap: T.Texture | null;
  roughnessMap: T.Texture | null;
  clearcoatMap: T.Texture | null;
  clearcoatRoughnessMap: T.Texture | null;
  transmissionMap: T.Texture | null;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
};

function baselineOf(material: T.Material): Baseline {
  const colored = material as T.MeshStandardMaterial;
  const standard = material as T.MeshStandardMaterial;
  const physical = material as T.MeshPhysicalMaterial;
  const emissive = standard.emissive;
  return {
    color: colored.color.clone(),
    emissive: emissive?.clone(),
    glowing: !!emissive && emissive.r + emissive.g + emissive.b > 0,
    metalness:
      typeof standard.metalness === "number" ? standard.metalness : undefined,
    roughness:
      typeof standard.roughness === "number" ? standard.roughness : undefined,
    clearcoat:
      typeof physical.clearcoat === "number" ? physical.clearcoat : undefined,
    clearcoatRoughness:
      typeof physical.clearcoatRoughness === "number"
        ? physical.clearcoatRoughness
        : undefined,
    transmission:
      typeof physical.transmission === "number"
        ? physical.transmission
        : undefined,
    ior: typeof physical.ior === "number" ? physical.ior : undefined,
    thickness:
      typeof physical.thickness === "number" ? physical.thickness : undefined,
    metalnessMap: standard.metalnessMap ?? null,
    roughnessMap: standard.roughnessMap ?? null,
    clearcoatMap: physical.clearcoatMap ?? null,
    clearcoatRoughnessMap: physical.clearcoatRoughnessMap ?? null,
    transmissionMap: physical.transmissionMap ?? null,
    opacity: material.opacity,
    transparent: material.transparent,
    depthWrite: material.depthWrite,
  };
}

function restoreBaseline(material: T.Material, baseline: Baseline) {
  const colored = material as T.MeshStandardMaterial;
  colored.color.copy(baseline.color);
  if (colored.emissive && baseline.emissive)
    colored.emissive.copy(baseline.emissive);
  const standard = material as T.MeshStandardMaterial;
  const physical = material as T.MeshPhysicalMaterial;
  if (typeof baseline.metalness === "number")
    standard.metalness = baseline.metalness;
  if (typeof baseline.roughness === "number")
    standard.roughness = baseline.roughness;
  if (typeof baseline.clearcoat === "number")
    physical.clearcoat = baseline.clearcoat;
  if (typeof baseline.clearcoatRoughness === "number")
    physical.clearcoatRoughness = baseline.clearcoatRoughness;
  if (typeof baseline.transmission === "number")
    physical.transmission = baseline.transmission;
  if (typeof baseline.ior === "number") physical.ior = baseline.ior;
  if (typeof baseline.thickness === "number")
    physical.thickness = baseline.thickness;
  if (standard.isMeshStandardMaterial) {
    standard.metalnessMap = baseline.metalnessMap;
    standard.roughnessMap = baseline.roughnessMap;
  }
  if (physical.isMeshPhysicalMaterial) {
    physical.clearcoatMap = baseline.clearcoatMap;
    physical.clearcoatRoughnessMap = baseline.clearcoatRoughnessMap;
    physical.transmissionMap = baseline.transmissionMap;
  }
  material.opacity = baseline.opacity;
  material.transparent = baseline.transparent;
  material.depthWrite = baseline.depthWrite;
}

function applyOverride(
  material: T.Material,
  override: MaterialOverride,
  style: RenderStyle,
  glassRegion: boolean,
  baselines: WeakMap<T.Material, Baseline>,
) {
  let baseline = baselines.get(material);
  if (!baseline) {
    baseline = baselineOf(material);
    baselines.set(material, baseline);
  } else restoreBaseline(material, baseline);
  if (style === "cad") return;
  if (override.color) {
    (material as T.MeshStandardMaterial).color.set(override.color);
    const emissive = (material as T.MeshStandardMaterial).emissive;
    // Lamps keep their glow, tinted to the requested color.
    if (baseline.glowing && emissive) emissive.set(override.color);
  }
  // CAD and stylized keep their visual style rules; stored choices restore
  // fully once the concept returns to the realistic style.
  if (style !== "realistic") return;
  const physical = material as T.MeshPhysicalMaterial;
  const standard = material as T.MeshStandardMaterial;
  const isPhysical = physical.isMeshPhysicalMaterial;
  const isStandard = standard.isMeshStandardMaterial;
  if (!isPhysical && !isStandard) return;
  const glassy =
    override.preset === "glass" ||
    (!override.preset && (glassRegion || (baseline.transmission ?? 0) > 0));
  const finishProfile = override.finish
    ? (glassy ? GLASS_FINISH_PROFILES : FINISH_PROFILES)[override.finish]
    : undefined;
  if (override.preset) {
    const preset = PRESET_PROFILES[override.preset];
    if (isStandard) {
      standard.metalness = preset.metalness;
      standard.roughness = finishProfile?.roughness ?? preset.roughness;
      standard.metalnessMap = null;
      standard.roughnessMap = null;
    }
    if (isPhysical) {
      physical.metalness = preset.metalness;
      physical.roughness = finishProfile?.roughness ?? preset.roughness;
      physical.clearcoat = finishProfile?.clearcoat ?? preset.clearcoat;
      physical.clearcoatRoughness =
        finishProfile?.clearcoatRoughness ?? preset.clearcoatRoughness;
      physical.ior = preset.ior;
      physical.clearcoatMap = null;
      physical.clearcoatRoughnessMap = null;
      physical.transmissionMap = null;
      if (glassy) {
        physical.thickness = preset.thickness;
        physical.transmission =
          finishProfile?.transmission ?? preset.transmission;
      } else {
        physical.thickness = 0;
        physical.transmission = 0;
      }
    }
    material.transparent = false;
    material.opacity = 1;
    material.depthWrite = true;
  } else if (finishProfile) {
    if (isStandard) standard.roughness = finishProfile.roughness;
    if (isStandard) standard.roughnessMap = null;
    if (isPhysical) {
      physical.roughness = finishProfile.roughness;
      physical.clearcoat = finishProfile.clearcoat;
      physical.clearcoatRoughness = finishProfile.clearcoatRoughness;
      physical.clearcoatMap = null;
      physical.clearcoatRoughnessMap = null;
      physical.transmissionMap = null;
      if (glassy && finishProfile.transmission !== undefined)
        physical.transmission = finishProfile.transmission;
    }
    if (glassy) {
      material.transparent = false;
      material.opacity = 1;
    }
  }
  material.needsUpdate = true;
}

/** Field-wise composition for one region: the part's own saved fields win;
 * every field it leaves unset keeps the whole-asset override. */
function composeOverride(
  inherited: MaterialOverride | undefined,
  own: MaterialOverride,
): MaterialOverride {
  const merged: MaterialOverride = { ...inherited };
  for (const key of ["preset", "color", "finish"] as const)
    if (own[key] !== undefined)
      // Key and value stay uncorrelated unions to TypeScript; assign keeps it honest.
      Object.assign(merged, { [key]: own[key] });
  return merged;
}

/**
 * Stage-owned controller. One instance per stage keeps every baseline
 * weakly bound to the materials of currently displayed instances, so
 * disposed models release their state and rebuilt instances start clean.
 * Robot-part overrides key replacements per (original material, scope): a
 * shared original stays shared until exactly the edited part forks it.
 */
export class StageMaterials {
  private baselines = new WeakMap<T.Material, Baseline>();
  private instances = new WeakMap<
    T.Object3D,
    {
      entries: MaterialRegionEntry[];
      regions: MaterialRegion[];
      partRegions: Map<string, readonly MaterialRegion[]>;
      /** Displayed material per original; "" is the whole-asset scope, other
       * slot keys are part ids carrying their own override for a region. */
      current: Map<T.Material, Map<string, T.Material>>;
      overrides?: AssetMaterials;
      partOverrides?: PartMaterials;
      style?: RenderStyle;
    }
  >();

  private instance(root: T.Object3D) {
    let state = this.instances.get(root);
    if (!state) {
      const entries = collectMaterialRegions(root);
      state = {
        entries,
        regions: entries.map((entry) => entry.region),
        partRegions: new Map(),
        current: new Map(),
      };
      this.instances.set(root, state);
    }
    return state;
  }

  /** Release dormant texture maps that the displayed replacement no longer uses. */
  invalidate(root: T.Object3D) {
    const state = this.instances.get(root);
    if (state) {
      const originals = new Set<T.Texture>();
      const displayed = new Set<T.Texture>();
      for (const entry of state.entries)
        for (const original of entry.materials) {
          for (const value of Object.values(original))
            if (value instanceof T.Texture) originals.add(value);
        }
      root.traverse((object) => {
        const mesh = object as T.Mesh;
        if (!mesh.isMesh) return;
        for (const material of Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material])
          for (const value of Object.values(material))
            if (value instanceof T.Texture) displayed.add(value);
      });
      for (const texture of originals)
        if (!displayed.has(texture)) texture.dispose();
    }
    this.instances.delete(root);
  }

  /** Whole-asset regions, or the deduped regions one exact robot part
   * renders, each tagged with that partId. Part entries keep the root
   * region ids — collected from the original traversal identity — so a
   * saved part override addresses the same region apply resolves. */
  regionsOf(root: T.Object3D, partId?: string): readonly MaterialRegion[] {
    const state = this.instance(root);
    if (partId === undefined) return state.regions;
    let regions = state.partRegions.get(partId);
    if (!regions) {
      regions = state.entries
        .filter((entry) =>
          entry.bindings.some((binding) => binding.part === partId),
        )
        .map((entry) => ({ ...entry.region, partId }));
      state.partRegions.set(partId, regions);
    }
    return regions;
  }

  apply(
    root: T.Object3D,
    overrides: AssetMaterials | undefined,
    style: RenderStyle = "realistic",
    partOverrides?: PartMaterials,
  ) {
    const state = this.instance(root);
    if (
      state.style === style &&
      state.overrides === overrides &&
      state.partOverrides === partOverrides
    )
      return;
    for (const { region, bindings } of state.entries) {
      // A part with its own override for this region renders an independent
      // replacement; bindings that merely inherit share the root slot, so an
      // unedited limb never forks the material its siblings still display.
      const scopes = new Map<string, MaterialOverride | undefined>();
      const slotOf = (part: string | undefined) => {
        const own =
          part &&
          partOverrides?.[part] &&
          Object.hasOwn(partOverrides[part]!, region.id)
            ? partOverrides[part]![region.id]
            : undefined;
        const key = own ? part! : "";
        if (!scopes.has(key))
          scopes.set(
            key,
            own === undefined
              ? overrides?.[region.id]
              : composeOverride(overrides?.[region.id], own),
          );
        return key;
      };
      // Slots come from the bindings that actually render each original, so
      // a part scope never forks materials its meshes never display.
      const usedKeys = new Map<T.Material, Set<string>>();
      for (const binding of bindings) {
        const key = slotOf(binding.part);
        let keys = usedKeys.get(binding.original);
        if (!keys) {
          keys = new Set();
          usedKeys.set(binding.original, keys);
        }
        keys.add(key);
      }
      const updated = new Map<T.Material, Map<string, T.Material>>();
      for (const [original, keys] of usedKeys) {
        const slots = new Map<string, T.Material>();
        for (const key of keys) {
          const override = scopes.get(key);
          const active =
            style !== "cad" &&
            override &&
            (override.preset || override.color || override.finish);
          const previous = state.current.get(original)?.get(key) ?? original;
          let next = original;
          if (active) {
            const physical =
              style === "realistic" && !!(override!.preset || override!.finish);
            const physicalRequired =
              physical &&
              !(original as T.MeshPhysicalMaterial).isMeshPhysicalMaterial;
            const reuse =
              previous !== original &&
              !!(previous as T.MeshPhysicalMaterial).isMeshPhysicalMaterial ===
                (physicalRequired ||
                  !!(original as T.MeshPhysicalMaterial)
                    .isMeshPhysicalMaterial);
            next = reuse
              ? previous
              : physicalRequired
                ? physicalMaterial(original)
                : original.clone();
            applyOverride(
              next,
              override!,
              style,
              region.id === "finish:glass",
              this.baselines,
            );
          }
          slots.set(key, next);
        }
        updated.set(original, slots);
      }
      // Dispose each detached replacement exactly once — a shared original
      // can sit in several previous scopes, so dedupe before disposing. An
      // original stays alive while any scope still renders it: Head's edit
      // must not release the material Torso keeps displaying.
      for (const [original, now] of updated) {
        let displayed = false;
        for (const material of now.values())
          if (material === original) displayed = true;
        const detached = new Set<T.Material>();
        const previous = state.current.get(original);
        if (previous)
          for (const [key, material] of previous) {
            if (now.get(key) === material) continue;
            if (material !== original || !displayed) detached.add(material);
          }
        for (const material of detached) material.dispose();
        state.current.set(original, now);
      }
      for (const binding of bindings) {
        const next = updated.get(binding.original)!.get(slotOf(binding.part))!;
        if (binding.index === null) binding.mesh.material = next;
        else (binding.mesh.material as T.Material[])[binding.index] = next;
      }
    }
    state.style = style;
    state.overrides = overrides;
    state.partOverrides = partOverrides;
  }
}

/** Upgrade only an edited instance; Original restores the untouched unlit/PBR source. */
function physicalMaterial(original: T.Material): T.MeshPhysicalMaterial {
  const physical = new T.MeshPhysicalMaterial();
  if ((original as T.MeshStandardMaterial).isMeshStandardMaterial) {
    T.MeshStandardMaterial.prototype.copy.call(
      physical,
      original as T.MeshStandardMaterial,
    );
    physical.defines = { STANDARD: "", PHYSICAL: "" };
  } else {
    T.Material.prototype.copy.call(physical, original);
    const unlit = original as T.MeshBasicMaterial;
    physical.color.copy(unlit.color);
    physical.map = unlit.map;
    physical.lightMap = unlit.lightMap;
    physical.lightMapIntensity = unlit.lightMapIntensity;
    physical.aoMap = unlit.aoMap;
    physical.aoMapIntensity = unlit.aoMapIntensity;
    physical.alphaMap = unlit.alphaMap;
    physical.envMap = unlit.envMap;
    physical.wireframe = unlit.wireframe;
    physical.vertexColors = unlit.vertexColors;
  }
  return physical;
}
