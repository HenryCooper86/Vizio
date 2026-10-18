import { expect, it } from "vitest";
import { createProject, makeComponent } from "./projects";
import { emptyReview } from "./review";
import { evidenceFingerprint } from "./evidence";
import {
  MAX_PHYSICAL_MASS_KG,
  PHYSICAL_MATERIAL_PRESETS,
  isSupportedPhysicalMass,
  physicalMaterialSelectionSchema,
  resolvePhysicalProfile,
  type PhysicalMaterialSelection,
} from "./physicalMaterials";
import { physicalProfileSchema, type PhysicalProfile } from "./prototyping";
import type { Assumption } from "./review";

const steel: PhysicalMaterialSelection = { id: "steel", version: 1 };

it("keeps a unique, ordered v1 preset table inside validated ranges", () => {
  expect(PHYSICAL_MATERIAL_PRESETS.map((preset) => preset.id)).toEqual([
    "aluminium",
    "steel",
    "abs-plastic",
    "rubber",
    "glass",
  ]);
  for (const preset of PHYSICAL_MATERIAL_PRESETS) {
    expect(preset.version).toBe(1);
    expect(preset.label.length).toBeGreaterThan(0);
    expect(preset.densityKgM3).toBeGreaterThan(0);
    expect(preset.friction).toBeGreaterThanOrEqual(0);
    expect(preset.friction).toBeLessThanOrEqual(2);
    expect(preset.restitution).toBeGreaterThanOrEqual(0);
    expect(preset.restitution).toBeLessThanOrEqual(1);
    expect(
      physicalMaterialSelectionSchema.safeParse({
        id: preset.id,
        version: preset.version,
      }).success,
    ).toBe(true);
  }
  // Spot-check the illustrative v1 coefficients stay pinned per selection.
  expect(PHYSICAL_MATERIAL_PRESETS[1]).toEqual({
    id: "steel",
    version: 1,
    label: "Steel",
    densityKgM3: 7850,
    friction: 0.45,
    restitution: 0.05,
  });
  expect(PHYSICAL_MATERIAL_PRESETS[3]).toEqual({
    id: "rubber",
    version: 1,
    label: "Rubber",
    densityKgM3: 1100,
    friction: 0.9,
    restitution: 0.6,
  });
});

it("freezes the v1 table and every row against consumer mutation", () => {
  expect(Object.isFrozen(PHYSICAL_MATERIAL_PRESETS)).toBe(true);
  for (const preset of PHYSICAL_MATERIAL_PRESETS)
    expect(Object.isFrozen(preset)).toBe(true);
  const before = structuredClone([...PHYSICAL_MATERIAL_PRESETS]);
  // Deliberately mistyped writable views: the test's point is that writing fails.
  const writableRow = PHYSICAL_MATERIAL_PRESETS[0] as unknown as {
    friction: number;
  };
  const writableTable = PHYSICAL_MATERIAL_PRESETS as unknown as {
    push: (row: unknown) => void;
  };
  expect(() => {
    writableRow.friction = 0.99;
  }).toThrow(TypeError);
  expect(() => writableTable.push(before[0])).toThrow(TypeError);
  expect(PHYSICAL_MATERIAL_PRESETS).toEqual(before);
});

it("accepts only known ids at exactly version 1 in strict selections", () => {
  for (const preset of PHYSICAL_MATERIAL_PRESETS)
    expect(
      physicalMaterialSelectionSchema.safeParse({
        id: preset.id,
        version: 1,
      }).success,
    ).toBe(true);
  for (const invalid of [
    { id: "titanium", version: 1 },
    { id: "steel" },
    { id: "steel", version: 2 },
    { id: "steel", version: 1, label: "Steel" },
    { id: 7, version: 1 },
  ])
    expect(physicalMaterialSelectionSchema.safeParse(invalid).success).toBe(
      false,
    );
});

it("resolves absent profiles to unknown sources without values", () => {
  const empty = {
    densitySource: "unknown",
    massSource: "unknown",
    frictionSource: "unknown",
    restitutionSource: "unknown",
  };
  expect(resolvePhysicalProfile()).toEqual(empty);
  expect(resolvePhysicalProfile({ body: "fixed" })).toEqual(empty);
  expect(resolvePhysicalProfile({ body: "dynamic" })).toEqual(empty);
});

it("applies preset coefficients and density without inventing mass", () => {
  expect(
    resolvePhysicalProfile({ body: "dynamic", materialPreset: steel }),
  ).toEqual({
    preset: PHYSICAL_MATERIAL_PRESETS[1],
    densityKgM3: 7850,
    densitySource: "preset",
    massSource: "unknown",
    friction: 0.45,
    frictionSource: "preset",
    restitution: 0.05,
    restitutionSource: "preset",
  });
});

it("derives an estimated mass only from explicit density and volume", () => {
  expect(
    resolvePhysicalProfile({
      body: "dynamic",
      materialPreset: steel,
      volumeM3: 2,
    }).massKg,
  ).toBe(15700);
  expect(
    resolvePhysicalProfile({
      body: "dynamic",
      materialPreset: steel,
      volumeM3: 2,
    }).massSource,
  ).toBe("density-volume");
  // A volume alone guesses nothing without a density.
  expect(resolvePhysicalProfile({ body: "dynamic", volumeM3: 2 })).toEqual({
    densitySource: "unknown",
    massSource: "unknown",
    frictionSource: "unknown",
    restitutionSource: "unknown",
  });
  // A density alone carries provenance but no mass estimate.
  expect(
    resolvePhysicalProfile({ body: "dynamic", densityKgM3: 950 }),
  ).toEqual({
    densityKgM3: 950,
    densitySource: "override",
    massSource: "unknown",
    frictionSource: "unknown",
    restitutionSource: "unknown",
  });
  expect(
    resolvePhysicalProfile({
      body: "dynamic",
      densityKgM3: 950,
      volumeM3: 4,
    }),
  ).toEqual({
    densityKgM3: 950,
    densitySource: "override",
    densityMassKg: 3800,
    massKg: 3800,
    massSource: "density-volume",
    frictionSource: "unknown",
    restitutionSource: "unknown",
  });
});

it("lets manual coefficients — including zero — override the preset", () => {
  expect(
    resolvePhysicalProfile({
      body: "dynamic",
      materialPreset: steel,
      friction: 0,
      restitution: 0,
      densityKgM3: 1200,
    }),
  ).toEqual({
    preset: PHYSICAL_MATERIAL_PRESETS[1],
    densityKgM3: 1200,
    densitySource: "override",
    massSource: "unknown",
    friction: 0,
    frictionSource: "override",
    restitution: 0,
    restitutionSource: "override",
  });
});

it("keeps a declared mass in charge even when invalid", () => {
  for (const massKg of [-5, Number.NaN, 2e15]) {
    const resolved = resolvePhysicalProfile({
      body: "dynamic",
      massKg,
      materialPreset: steel,
      volumeM3: 2,
    });
    expect(resolved.massKg).toBe(massKg);
    expect(resolved.massSource).toBe("declared");
    // The estimate stays disclosed instead of silently replacing the mass.
    expect(resolved.densityMassKg).toBe(15700);
  }
  expect(
    resolvePhysicalProfile({
      body: "dynamic",
      massKg: 42,
      materialPreset: steel,
      volumeM3: 2,
    }),
  ).toEqual({
    preset: PHYSICAL_MATERIAL_PRESETS[1],
    densityKgM3: 7850,
    densitySource: "preset",
    densityMassKg: 15700,
    massKg: 42,
    massSource: "declared",
    friction: 0.45,
    frictionSource: "preset",
    restitution: 0.05,
    restitutionSource: "preset",
  });
});

it("resolves no preset for unknown ids or newer versions", () => {
  const unknownId = {
    id: "titanium",
    version: 1,
  } as unknown as PhysicalMaterialSelection;
  const futureVersion = {
    id: "steel",
    version: 2,
  } as unknown as PhysicalMaterialSelection;
  for (const materialPreset of [unknownId, futureVersion])
    expect(resolvePhysicalProfile({ body: "dynamic", materialPreset })).toEqual(
      {
        densitySource: "unknown",
        massSource: "unknown",
        frictionSource: "unknown",
        restitutionSource: "unknown",
      },
    );
  // Manual values still resolve with their own provenance.
  expect(
    resolvePhysicalProfile({
      body: "dynamic",
      materialPreset: futureVersion,
      friction: 0.3,
    }).frictionSource,
  ).toBe("override");
});

it("returns oversized and underflowed density estimates unclamped", () => {
  // Both profiles pass the schema: the inputs stay stored, only the run is blocked.
  const huge = { body: "dynamic" as const, densityKgM3: 1e6, volumeM3: 1e9 };
  const resolved = resolvePhysicalProfile(huge);
  expect(physicalProfileSchema.safeParse(huge).success).toBe(true);
  expect(resolved.densityMassKg).toBe(1e15);
  expect(resolved.massKg).toBe(1e15);
  expect(resolved.massSource).toBe("density-volume");
  expect(isSupportedPhysicalMass(resolved.massKg)).toBe(false);
  expect(resolved.massKg).toBeGreaterThan(MAX_PHYSICAL_MASS_KG);

  const tiny = { body: "dynamic" as const, densityKgM3: 1e-200, volumeM3: 1e-200 };
  expect(physicalProfileSchema.safeParse(tiny).success).toBe(true);
  expect(resolvePhysicalProfile(tiny).massKg).toBe(0);
  expect(isSupportedPhysicalMass(0)).toBe(false);

  // The exact bound itself stays usable; blocking is strictly above it.
  const atBound = resolvePhysicalProfile({
    body: "dynamic",
    densityKgM3: 1000,
    volumeM3: 1e6,
  });
  expect(atBound.massKg).toBe(MAX_PHYSICAL_MASS_KG);
  expect(isSupportedPhysicalMass(atBound.massKg)).toBe(true);
});

it("flags exactly the masses a float32 solver can represent", () => {
  for (const mass of [undefined, Number.NaN, 0, -2, Infinity, 1e-60, 5e-324])
    expect(isSupportedPhysicalMass(mass)).toBe(false);
  for (const mass of [1, 0.5, 1e9, 1e-30])
    expect(isSupportedPhysicalMass(mass)).toBe(true);
  expect(isSupportedPhysicalMass(MAX_PHYSICAL_MASS_KG + 1)).toBe(false);
});

it("does not mutate the profile it resolves", () => {
  const profile: PhysicalProfile = {
    body: "dynamic",
    materialPreset: { id: "rubber", version: 1 },
    densityKgM3: 1200,
    volumeM3: 3,
    massKg: 4,
  };
  const snapshot = structuredClone(profile);
  resolvePhysicalProfile(profile);
  expect(profile).toEqual(snapshot);
});

it("stales evidence when a preset or physical estimate input changes", () => {
  const project = createProject("Physical evidence");
  project.vehicle = null;
  const item = makeComponent("camera", { x: 0, y: 0 });
  project.items = [item];
  project.review = emptyReview();
  const assumption: Assumption = {
    id: "mass",
    text: "Total mass holds",
    status: "assumed",
    evidence: "Bench note",
    itemIds: [item.id],
    connectionIds: [],
    requirementIds: [],
  };
  project.review.assumptions.push(assumption);
  const baseline = evidenceFingerprint(project, assumption);
  item.physical = { body: "dynamic", materialPreset: steel };
  expect(evidenceFingerprint(project, assumption)).not.toBe(baseline);
  item.physical = { ...item.physical, volumeM3: 2 };
  expect(evidenceFingerprint(project, assumption)).not.toBe(baseline);
  delete item.physical;
  expect(evidenceFingerprint(project, assumption)).toBe(baseline);
});
