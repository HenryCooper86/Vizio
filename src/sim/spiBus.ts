import type { Device } from "./types";

/**
 * One chunk of bytes on a shared SPI bus (R209): every device on the pins receives it (a listener through `spiWrite`,
 * an answering one through `spiExchange`), and the answer is the first one from a device that is selected (its own CS
 * low), else zeros, as a MISO line pulled low would give. `answered` says whether any device answered: when none did,
 * none will until a pin changes, since a device answers exactly while its CS is low (R210).
 */
export function spiBusExchange(
  targets: readonly Device[],
  data: ArrayLike<number>,
  t: number,
): { bytes: number[]; answered: boolean } {
  let back: number[] | null = null;
  for (const d of targets) {
    if (d.spiExchange) {
      const r = d.spiExchange(data, t);
      if (back === null && r) back = r;
    } else d.spiWrite?.(data, t);
  }
  return { bytes: Array.from({ length: data.length }, (_, i) => (back?.[i] ?? 0) & 0xff), answered: back !== null };
}

/** `spiBusExchange`'s bytes alone. */
export function spiBusTransfer(targets: readonly Device[], data: ArrayLike<number>, t: number): number[] {
  return spiBusExchange(targets, data, t).bytes;
}
