// Intel HEX, the file arduino-cli writes (`<sketch>.ino.hex`), into the
// chip's flash (the ATmega328P's 32 KB unless the caller says otherwise: the
// ATmega2560's 256 KB, ./chips.ts). Records: 00 data, 01 end of file, 02 extended
// segment address, 04 extended linear address; 03 and 05 (start addresses)
// mean nothing to an AVR and are skipped. Every record's checksum is checked:
// a corrupt file is refused rather than run.

/** The ATmega328P's flash: 32 KB (datasheet §1, "32KBytes of In-System Self-Programmable Flash"). */
export const FLASH_BYTES = 32 * 1024;

export class HexError extends Error {}

/** The flash image a HEX file describes (unwritten bytes are 0xFF, erased flash) and how far it reaches. */
export function parseHex(
  text: string,
  flashBytes = FLASH_BYTES,
): { flash: Uint8Array; size: number } {
  const flash = new Uint8Array(flashBytes).fill(0xff);
  let base = 0;
  let size = 0;
  let ended = false;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const at = `line ${i + 1}`;
    if (ended)
      throw new HexError(`${at}: a record after the end-of-file record`);
    if (line[0] !== ":") throw new HexError(`${at}: a record starts with ':'`);
    const hex = line.slice(1);
    if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex))
      throw new HexError(`${at}: not hexadecimal`);
    const bytes = new Uint8Array(hex.length / 2);
    for (let j = 0; j < bytes.length; j++)
      bytes[j] = parseInt(hex.slice(j * 2, j * 2 + 2), 16);
    if (bytes.length < 5) throw new HexError(`${at}: too short`);
    const count = bytes[0];
    if (bytes.length !== count + 5)
      throw new HexError(`${at}: the length says ${count} data bytes`);
    let sum = 0;
    for (const b of bytes) sum = (sum + b) & 0xff;
    if (sum !== 0) throw new HexError(`${at}: checksum error`);
    const offset = (bytes[1] << 8) | bytes[2];
    const type = bytes[3];
    const data = bytes.subarray(4, 4 + count);
    switch (type) {
      case 0x00: {
        const addr = base + offset;
        if (addr + count > flashBytes)
          throw new HexError(
            `${at}: the program doesn't fit in ${flashBytes / 1024} KB of flash`,
          );
        flash.set(data, addr);
        size = Math.max(size, addr + count);
        break;
      }
      case 0x01:
        ended = true;
        break;
      case 0x02:
        if (count !== 2)
          throw new HexError(`${at}: a segment address is 2 bytes`);
        base = ((data[0] << 8) | data[1]) * 16;
        break;
      case 0x04:
        if (count !== 2)
          throw new HexError(`${at}: a linear address is 2 bytes`);
        base = ((data[0] << 8) | data[1]) * 0x10000;
        break;
      case 0x03:
      case 0x05:
        break;
      default:
        throw new HexError(`${at}: unknown record type ${type}`);
    }
  }
  if (!ended) throw new HexError("the file has no end-of-file record");
  return { flash, size };
}

/** A HEX file of these bytes from address 0 (the tests' programs). */
export function toHex(bytes: Uint8Array): string {
  const out: string[] = [];
  const rec = (type: number, addr: number, data: Uint8Array) => {
    const all = [data.length, (addr >> 8) & 0xff, addr & 0xff, type, ...data];
    const sum = (0x100 - (all.reduce((a, b) => a + b, 0) & 0xff)) & 0xff;
    out.push(
      ":" +
        [...all, sum]
          .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
          .join(""),
    );
  };
  for (let a = 0; a < bytes.length; a += 16)
    rec(0, a, bytes.subarray(a, a + 16));
  rec(1, 0, new Uint8Array(0));
  return out.join("\n") + "\n";
}
