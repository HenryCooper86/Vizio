// Makes the credit for an exported diagram (R179): the design's name and the
// QR code of its share link (the same link the Share button makes). The QR
// encoder (uqr, MIT, no dependencies) loads only here, when an export is made.

import type { Design } from "../design/types";
import { encodeShare } from "../share/share";
import { QR_MAX_VERSION, type Credit } from "./creditFooter";

/** The link's QR modules, or null when it won't fit a code that stays scannable (see QR_MAX_VERSION). */
export async function qrModules(link: string): Promise<boolean[][] | null> {
  const { encode } = await import("uqr");
  try {
    // ecc "L" is the largest capacity; boostEcc spends whatever the chosen version has left on repair.
    return encode(link, { ecc: "L", boostEcc: true, maxVersion: QR_MAX_VERSION, border: 0 }).data;
  } catch {
    return null;
  }
}

/** `base` is the page the link opens: the app's own address, as the Share button uses. */
export async function makeCredit(d: Design, base: string): Promise<Credit> {
  let qr: boolean[][] | null = null;
  try {
    qr = await qrModules(await encodeShare(d, base));
  } catch {
    qr = null; // no link, no code: the footer still names the design
  }
  return { name: d.name, qr };
}
