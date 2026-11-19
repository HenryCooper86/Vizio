// Static, transparent artwork for the built-in catalog, keyed by the same part
// ID used by the library, diagram, example gallery and reference pages.
const images = import.meta.glob<string>("./partPreviews/*.webp", { eager: true, import: "default", query: "?url&no-inline" });

export function partPreview(type: string): string | undefined {
  return images[`./partPreviews/${type}.webp`];
}
