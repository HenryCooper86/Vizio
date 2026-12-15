// A teacher's own "Find the fault" challenge as a link: `#f=` and a payload made
// exactly like a share link's (src/share/share.ts: the same compression,
// base64url and size caps), holding `{ v: 1, design, title, hint? }`. The
// payload comes from other people, so decoding is strict and never throws
// anything but a friendly CodedError.

import { z } from "zod";
import { CodedError } from "../design/errors";
import type { Design } from "../design/types";
import { CHALLENGE_PREFIX, MAX_PAYLOAD_CHARS, decodePayload, designFromRaw, encodePayload } from "../share/share";
import { SHARED_HINT_MAX, SHARED_TITLE_MAX } from "./memory";

export type ChallengeLink = { design: Design; title: string; hint?: string };

const LinkSchema = z.strictObject({
  v: z.literal(1),
  design: z.unknown(),
  title: z.string().trim().min(1).max(SHARED_TITLE_MAX),
  hint: z.string().trim().max(SHARED_HINT_MAX).optional(),
});

/** The text the link is made of: a title (cut to its cap) and a hint, or none. */
export const cleanTitle = (s: string): string => s.trim().slice(0, SHARED_TITLE_MAX).trim();
export const cleanHint = (s: string): string => s.trim().slice(0, SHARED_HINT_MAX).trim();

export async function encodeChallenge(c: ChallengeLink, base: string): Promise<string> {
  const title = cleanTitle(c.title);
  const hint = cleanHint(c.hint ?? "");
  if (title === "") throw new Error("A challenge needs a title.");
  const json = JSON.stringify({ v: 1, design: c.design, title, ...(hint ? { hint } : {}) });
  const payload = await encodePayload(json);
  if (payload.length > MAX_PAYLOAD_CHARS) throw new CodedError("link-too-long", "This link is too long to open.");
  return `${base}${CHALLENGE_PREFIX}${payload}`;
}

export async function decodeChallenge(payload: string): Promise<ChallengeLink> {
  const raw = await decodePayload(payload);
  const parsed = LinkSchema.safeParse(raw);
  if (!parsed.success) throw new CodedError("link-unreadable", "This link is damaged.");
  const { design, title, hint } = parsed.data;
  return { design: designFromRaw(design), title, ...(hint ? { hint } : {}) };
}
