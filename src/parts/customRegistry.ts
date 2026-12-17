// Where getPart finds the maker's own parts (rulings R151). Three layers, all
// after the catalog, and only for ids of the own-part form, so an own part can
// never stand in for a catalog part:
//
//   1. the open design's copies (`design.customParts`), set by useDesign
//      whenever the design it holds changes, before anything renders or
//      checks it: the design's copy is the one that design uses;
//   2. the parts the assistant made in a draft (R213), added as it makes
//      them so the rest of its request, the checks on the draft and the
//      proposal waiting for Apply find them. Add-only: every id is new, so an
//      entry left by a discarded draft stands for nothing and is harmless. Not
//      listed by `registeredCustomParts`: the library shows only saved parts;
//   3. the maker's library on this device, set at startup and after each
//      save, delete, or change in another tab.
//
// Nothing here reads storage; src/storage/customParts.ts does, and the app
// hands the result in.

import { customPartDef, isCustomPartId, type CustomPartSpec } from "./custom";
import type { PartDef } from "./types";

let designSpecs: readonly CustomPartSpec[] | undefined;
let designDefs = new Map<string, { spec: CustomPartSpec; def: PartDef }>();
const assistantDefs = new Map<string, { spec: CustomPartSpec; def: PartDef }>();
let librarySpecs: readonly CustomPartSpec[] = [];
let libraryDefs = new Map<string, { spec: CustomPartSpec; def: PartDef }>();
let version = 0;
const listeners = new Set<() => void>();

function index(specs: readonly CustomPartSpec[]) {
  const out = new Map<string, { spec: CustomPartSpec; def: PartDef }>();
  for (const spec of specs) if (isCustomPartId(spec.id) && !out.has(spec.id)) out.set(spec.id, { spec, def: customPartDef(spec) });
  return out;
}

/**
 * The own parts the open design carries. Called during render with the same
 * array most of the time, so an unchanged array costs nothing. Doesn't notify:
 * components that list them take the design as a prop.
 */
export function setDesignCustomParts(specs: readonly CustomPartSpec[] | undefined): void {
  if (specs === designSpecs) return;
  designSpecs = specs;
  designDefs = index(specs ?? []);
}

/**
 * The maker's library on this device. Notifies subscribers (the parts
 * library), unless `quiet`: at startup, during the first render, nothing is
 * subscribed yet and nothing may be told to re-render.
 */
export function setLibraryCustomParts(specs: readonly CustomPartSpec[], o: { quiet?: boolean } = {}): void {
  librarySpecs = specs;
  libraryDefs = index(specs);
  version++;
  if (!o.quiet) for (const l of [...listeners]) l();
}

/**
 * Own parts the assistant made in a draft (R213). Adds, never replaces: an id
 * already here keeps its first spec, so a part can't change under a design
 * that places it. Specs are trusted to have passed `parseCustomPart`.
 */
export function registerAssistantParts(specs: readonly CustomPartSpec[]): void {
  for (const spec of specs)
    if (isCustomPartId(spec.id) && spec.id !== PREVIEW_PART_ID && !assistantDefs.has(spec.id)) assistantDefs.set(spec.id, { spec, def: customPartDef(spec) });
}

/** True for an own part the assistant made that the library doesn't hold (yet). */
export const isAssistantPart = (id: string): boolean => assistantDefs.has(id) && !libraryDefs.has(id);

/**
 * The id the form's preview draws under: never a stored part's, so the
 * preview can't stand in for a part on the diagram behind the form.
 */
export const PREVIEW_PART_ID = "custom-ffffffff-ffff-4fff-8fff-ffffffffffff";
let preview: { spec: CustomPartSpec; def: PartDef } | undefined;

/** The part the own-part form is showing (under PREVIEW_PART_ID), or null when the form closes. */
export function setPreviewCustomPart(spec: CustomPartSpec | null): void {
  preview = spec ? { spec: { ...spec, id: PREVIEW_PART_ID }, def: customPartDef({ ...spec, id: PREVIEW_PART_ID }) } : undefined;
}

const lookup = (id: string) => designDefs.get(id) ?? assistantDefs.get(id) ?? libraryDefs.get(id);

/** An own part getPart can return: the open design's copy first, then the assistant's, then the library's. */
export function customPart(id: string): PartDef | undefined {
  if (!isCustomPartId(id)) return undefined;
  if (id === PREVIEW_PART_ID) return preview?.def;
  return lookup(id)?.def;
}

/** The spec behind `customPart(id)`: what a design that places the part carries. */
export function customPartSpec(id: string): CustomPartSpec | undefined {
  if (!isCustomPartId(id)) return undefined;
  if (id === PREVIEW_PART_ID) return preview?.spec;
  return lookup(id)?.spec;
}

/** The library's specs, in the order the maker made them. */
export const libraryCustomParts = (): readonly CustomPartSpec[] => librarySpecs;

/** Every own part getPart can find: the open design's, then the library's that the design lacks. */
export function registeredCustomParts(): PartDef[] {
  const out = [...designDefs.values()].map((x) => x.def);
  for (const [id, x] of libraryDefs) if (!designDefs.has(id)) out.push(x.def);
  return out;
}

export function subscribeCustomParts(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
/** Bumps with each library change, for useSyncExternalStore. */
export const customPartsVersion = (): number => version;

/** Test-only: forget every layer. */
export function resetCustomParts(): void {
  designSpecs = undefined;
  designDefs = new Map();
  assistantDefs.clear();
  preview = undefined;
  setLibraryCustomParts([]);
}
