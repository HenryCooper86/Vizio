import { parseProject } from "../model/schema";
import type { Project } from "../model/types";

/**
 * Share links carry a whole concept in the URL fragment: the project JSON,
 * deflate-raw compressed when the browser offers CompressionStream, encoded
 * as URL-safe base64. The fragment never reaches a server, so links work on
 * the static deployment without any backend.
 */

export const SHARE_LIMIT_CHARS = 1_500_000;

export function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk)
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(
    normalized + "=".repeat((4 - (normalized.length % 4)) % 4),
  );
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deflate(text: string): Promise<Uint8Array | null> {
  const Compression = globalThis.CompressionStream;
  if (!Compression) return null;
  try {
    const stream = new Blob([text])
      .stream()
      .pipeThrough(new Compression("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

async function inflate(bytes: Uint8Array): Promise<string | null> {
  const Decompression = globalThis.DecompressionStream;
  if (!Decompression) return null;
  try {
    const stream = new Blob([bytes as BlobPart])
      .stream()
      .pipeThrough(new Decompression("deflate-raw"));
    return await new Response(stream).text();
  } catch {
    return null;
  }
}

export function isShareFragment(fragment: string) {
  return /^#c=[zp]\./.test(fragment);
}

export async function encodeShareLink(
  project: Project,
  origin = `${location.origin}${location.pathname}`,
): Promise<string> {
  const json = JSON.stringify(project);
  const packed = await deflate(json);
  const payload = packed
    ? `z.${bytesToBase64Url(packed)}`
    : `p.${bytesToBase64Url(new TextEncoder().encode(json))}`;
  if (payload.length > SHARE_LIMIT_CHARS)
    throw Error(
      "This concept is too large for a share link. Export a concept bundle with its models instead.",
    );
  return `${origin}#c=${payload}`;
}

export async function decodeShareFragment(fragment: string): Promise<Project> {
  if (!isShareFragment(fragment))
    throw Error("This link does not contain a Vizio concept.");
  const payload = fragment.slice(3);
  const bytes = base64UrlToBytes(payload.slice(2));
  const json = payload.startsWith("z.")
    ? await inflate(bytes)
    : new TextDecoder().decode(bytes);
  if (json === null)
    throw Error(
      "This share link is compressed but this browser cannot decode it.",
    );
  try {
    return parseProject(JSON.parse(json));
  } catch {
    throw Error("This share link is damaged or from a newer Vizio version.");
  }
}
