// The boards' pins on their chips' ports, by the board parts' own pin ids
// (src/parts/defs/arduino-uno.ts, arduino-nano.ts, arduino-mega-2560.ts:
// `d0`…, `a0`…). A wrong mapping is the worst bug this can have.
//
// Uno and Nano (ATmega328P): the Arduino core's variants/standard/pins_arduino.h:
// digital 0–7 are PD0–PD7, 8–13 are PB0–PB5, A0–A5 are PC0–PC5 and ADC
// channels 0–5. The Nano's A6 and A7 reach only the ADC (channels 6 and 7),
// with no port pin, as its def says (`analogOnly`).
//
// Mega 2560 (ATmega2560, R177): the core's variants/mega/pins_arduino.h,
// https://github.com/arduino/ArduinoCore-avr/blob/master/variants/mega/pins_arduino.h:
// its `digital_pin_to_port_PGM` and `digital_pin_to_bit_mask_PGM` tables, in
// pin order, are `MEGA_PORT_BITS` below (pins 54–69 are A0–A15, ADC channels
// 0–15).

export type AvrVariant = "uno" | "nano" | "mega";
export type PortName = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "J" | "K" | "L";

/** A board pin on a port bit. */
export type PortPin = { id: string; port: PortName; bit: number };

/** The board part type each variant runs. */
export const VARIANT_BOARD: Record<AvrVariant, string> = {
  uno: "arduino-uno-r3",
  nano: "arduino-nano",
  mega: "arduino-mega-2560-r3",
};

export function variantOf(boardType: string): AvrVariant | null {
  if (boardType === VARIANT_BOARD.uno) return "uno";
  if (boardType === VARIANT_BOARD.nano) return "nano";
  if (boardType === VARIANT_BOARD.mega) return "mega";
  return null;
}

/** The Mega's pins 0–69 as port and bit, in pin order (D0–D53, then A0–A15). */
const MEGA_PORT_BITS =
  "E0 E1 E4 E5 G5 E3 H3 H4 H5 H6 B4 B5 B6 B7 J1 J0 H1 H0 D3 D2 D1 D0 " + // D0–D21
  "A0 A1 A2 A3 A4 A5 A6 A7 C7 C6 C5 C4 C3 C2 C1 C0 D7 G2 G1 G0 " + // D22–D41
  "L7 L6 L5 L4 L3 L2 L1 L0 B3 B2 B1 B0 " + // D42–D53
  "F0 F1 F2 F3 F4 F5 F6 F7 K0 K1 K2 K3 K4 K5 K6 K7"; // A0–A15

/** How many digital pins come before A0 on the Mega (A0 is pin 54). */
const MEGA_DIGITAL = 54;

/** Every port pin the board brings out: D0–D13 and A0–A5 on the Uno and Nano, D0–D53 and A0–A15 on the Mega. */
export function portPins(variant: AvrVariant = "uno"): PortPin[] {
  const out: PortPin[] = [];
  if (variant === "mega") {
    MEGA_PORT_BITS.split(" ").forEach((pb, n) => {
      out.push({ id: n < MEGA_DIGITAL ? `d${n}` : `a${n - MEGA_DIGITAL}`, port: pb[0] as PortName, bit: Number(pb[1]) });
    });
    return out;
  }
  for (let n = 0; n <= 7; n++) out.push({ id: `d${n}`, port: "D", bit: n });
  for (let n = 8; n <= 13; n++)
    out.push({ id: `d${n}`, port: "B", bit: n - 8 });
  for (let n = 0; n <= 5; n++) out.push({ id: `a${n}`, port: "C", bit: n });
  return out;
}

/** The board pin an ADC channel reads, or null when the board doesn't bring the channel out (the Uno's ADC6/7). */
export function adcPin(variant: AvrVariant, channel: number): string | null {
  if (!Number.isInteger(channel) || channel < 0) return null;
  if (variant === "mega") return channel <= 15 ? `a${channel}` : null;
  if (channel <= 5) return `a${channel}`;
  if (variant === "nano" && (channel === 6 || channel === 7))
    return `a${channel}`;
  return null;
}
