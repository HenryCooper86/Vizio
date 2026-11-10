// The Uno's and Nano's pins on the ATmega328P's ports, by the board parts'
// own pin ids (src/parts/defs/arduino-uno.ts, arduino-nano.ts: `d0`–`d13`,
// `a0`–`a5`, and the Nano's `a6`/`a7`). The mapping is the Arduino core's
// (variants/standard/pins_arduino.h): digital 0–7 are PD0–PD7, 8–13 are
// PB0–PB5, A0–A5 are PC0–PC5 and ADC channels 0–5. The Nano's A6 and A7
// reach only the ADC (channels 6 and 7), with no port pin, as its def says
// (`analogOnly`). A wrong mapping is the worst bug this can have.

export type AvrVariant = "uno" | "nano";
export type PortName = "B" | "C" | "D";

/** A board pin on a port bit. */
export type PortPin = { id: string; port: PortName; bit: number };

/** The board part type each variant runs. */
export const VARIANT_BOARD: Record<AvrVariant, string> = {
  uno: "arduino-uno-r3",
  nano: "arduino-nano",
};

export function variantOf(boardType: string): AvrVariant | null {
  if (boardType === VARIANT_BOARD.uno) return "uno";
  if (boardType === VARIANT_BOARD.nano) return "nano";
  return null;
}

/** Every port pin the board brings out: D0–D13 and A0–A5 (the same on both boards). */
export function portPins(): PortPin[] {
  const out: PortPin[] = [];
  for (let n = 0; n <= 7; n++) out.push({ id: `d${n}`, port: "D", bit: n });
  for (let n = 8; n <= 13; n++)
    out.push({ id: `d${n}`, port: "B", bit: n - 8 });
  for (let n = 0; n <= 5; n++) out.push({ id: `a${n}`, port: "C", bit: n });
  return out;
}

/** The board pin an ADC channel reads, or null when the board doesn't bring the channel out (the Uno's ADC6/7). */
export function adcPin(variant: AvrVariant, channel: number): string | null {
  if (channel >= 0 && channel <= 5) return `a${channel}`;
  if (variant === "nano" && (channel === 6 || channel === 7))
    return `a${channel}`;
  return null;
}
