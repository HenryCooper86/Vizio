// What the drawings of a display share: the diagram's badges (src/ui/SimLayer.tsx)
// and the Picture view's live parts (src/picture/PartLive.tsx, R214). Pure data.

/**
 * The segments of one digit in a box 0..1 across and 0..2 down, as line
 * segments [x1, y1, x2, y2]: the seven (bit 0 a to bit 6 g) and the fourteen
 * of Adafruit's alphanumeric digits (bit 0 a to 5 f, 6 g1, 7 g2, 8 h, 9 j, 10 k,
 * 11 l, 12 m, 13 n).
 */
export const SEGMENT_LINES: Record<7 | 14, [number, number, number, number][]> = {
  7: [[0.1, 0, 0.9, 0], [1, 0.1, 1, 0.9], [1, 1.1, 1, 1.9], [0.1, 2, 0.9, 2], [0, 1.1, 0, 1.9], [0, 0.1, 0, 0.9], [0.1, 1, 0.9, 1]],
  14: [
    [0.1, 0, 0.9, 0], [1, 0.1, 1, 0.9], [1, 1.1, 1, 1.9], [0.1, 2, 0.9, 2], [0, 1.1, 0, 1.9], [0, 0.1, 0, 0.9], [0.05, 1, 0.45, 1], [0.55, 1, 0.95, 1],
    [0.1, 0.1, 0.42, 0.9], [0.5, 0.1, 0.5, 0.9], [0.9, 0.1, 0.58, 0.9], [0.58, 1.1, 0.9, 1.9], [0.5, 1.1, 0.5, 1.9], [0.42, 1.1, 0.1, 1.9],
  ],
};

/** The bit of a digit's point: after the seven segments, or after the fourteen. */
export const POINT_BIT: Record<7 | 14, number> = { 7: 7, 14: 14 };

/** An HDMI display's test picture (R201), its bars left to right: white, yellow, cyan, green, magenta, red, blue. */
export const HDMI_BARS = ["#C0C0C0", "#C0C000", "#00C0C0", "#00C000", "#C000C0", "#C00000", "#0000C0"];
