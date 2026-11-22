// Community parts: parts makers have described and shared, kept in the
// repository as one JSON file each (community/parts/, see its README) and
// built into the site, so the library can grow without a server.
//
// They are not catalog parts and never enter CATALOG. A community part is a
// maker's own part (a CustomPartSpec) with a credit and the documents its
// figures were read from. Adding one copies its spec into the maker's own
// parts, and from there it is an own part like any other: every figure
// `estimate: true`, its source "your-own-part", the design carrying its
// definition. Reading trusts nothing: each file goes through the same strict
// check a design's own parts get, and a test holds every file to it.

import { z } from "zod";
import { customPartSchema, type CustomPartSpec } from "./custom";

export const COMMUNITY_MARK = "vizioCommunityPart";
export const COMMUNITY_VERSION = 1;
export const COMMUNITY_BY_MAX = 60;
export const COMMUNITY_SOURCES_MAX = 6;

export type CommunityPart = {
  part: CustomPartSpec;
  /** Who described the part: the name or handle to credit. */
  by: string;
  /** The documents its pins and figures were read from: https links to the maker's own pages. */
  sources: string[];
  /** The day it was added, YYYY-MM-DD. */
  added: string;
};

const BAD_CHARS = /[\u0000-\u001f\u007f‪-‮⁦-⁩]/;

const httpsUrl = z
  .string()
  .max(300)
  .refine((s) => {
    try {
      return new URL(s).protocol === "https:";
    } catch {
      return false;
    }
  });

const communitySchema = z.strictObject({
  [COMMUNITY_MARK]: z.literal(COMMUNITY_VERSION),
  part: customPartSchema,
  by: z
    .string()
    .min(1)
    .max(COMMUNITY_BY_MAX)
    .refine((s) => s.trim() === s && !BAD_CHARS.test(s)),
  sources: z.array(httpsUrl).min(1).max(COMMUNITY_SOURCES_MAX),
  added: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/** A community part from a file's parsed JSON, or null when it is not a valid one. Never throws. */
export function parseCommunityPart(raw: unknown): CommunityPart | null {
  const r = communitySchema.safeParse(raw);
  if (!r.success) return null;
  return { part: r.data.part as CustomPartSpec, by: r.data.by, sources: r.data.sources, added: r.data.added };
}

/** The file name a part's name gives: lower case, hyphens, ASCII letters and digits only. */
export function communitySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The valid parts among `files` (parsed JSON by path), each id once, sorted by name. */
export function readCommunityParts(files: Record<string, unknown>): CommunityPart[] {
  const seen = new Set<string>();
  const parts: CommunityPart[] = [];
  for (const path of Object.keys(files).sort()) {
    const part = parseCommunityPart(files[path]);
    if (!part || seen.has(part.part.id)) continue;
    seen.add(part.part.id);
    parts.push(part);
  }
  return parts.sort((a, b) => a.part.name.localeCompare(b.part.name, "en"));
}

/** Every community part in the repository, read at build time. */
export const COMMUNITY_PARTS: CommunityPart[] = readCommunityParts(
  import.meta.glob("../../community/parts/*.json", { eager: true, import: "default" }),
);
