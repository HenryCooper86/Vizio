// The parts' shapes for the 3D bench (R169): each part drawn at its real size
// with the features a maker would recognise it by, built in code from the
// makers' own layout files and datasheet drawings. Every feature names the
// document its size and place were read from (one of the part's `sources`,
// or a URL in `extraSources`), or carries `estimate: true` with a comment;
// `shapes.test.ts` holds both. Colours are looks, not figures.
//
// Frame, millimetres: the part's footprint from its lower-left corner, x
// along its length, y along its width, z up from the part's lowest point
// (for a board, the PCB's bottom face, so its top is z = thickness). Seen
// from above with the same turn as the part's drawing in bodies.ts where the
// part has a body (the USB on the left edge for the five boards).
//
// Where each feature is placed: a pcb, box, chip, fins and screen by the
// lower-left corner of its footprint (w along x, d along y; a chip's w and d
// as it lies, its legs on its long sides); a cylinder standing on z and an
// LED by their centre; a cylinder lying along x by its end nearest x = 0 and
// the centre of its other two axes (along y: its end nearest y = 0); a
// header by its first pin's centre. A heatsink's fins are plates running
// along x, stacked across y.

export type Sourced = { source: string; estimate?: boolean };
/**
 * Which of the part's pins sits at each position of a header or of a board's
 * plated holes (R182), position order as described at `headerSpot`; `null`
 * for a position with no pin of its own in the part's def. Pin data: a
 * mapping is only written where a document gives the order and which end is
 * pin 1, and its comment names the document (`pinSpots.test.ts` holds every
 * mapping to the part's pins).
 */
export type PinIds = readonly (string | null)[];
/** A colour by name, so the bench's palette and the CAD view can map it. */
export type Finish =
  | "pcb-teal" | "pcb-blue" | "pcb-green" | "pcb-black" | "pcb-red" | "pcb-purple" | "pcb-navy"
  | "black" | "graphite" | "white" | "grey" | "metal" | "gold" | "copper" | "yellow" | "orange" | "red" | "blue" | "green" | "beige" | "clear";

export type Feature = Sourced &
  (
    /** A printed circuit board: the part's base. `outline` when not a rectangle; holes are [x, y, diameter], plated holes are [x, y, drill, pad diameter]. */
    | { kind: "pcb"; x: number; y: number; w: number; d: number; t: number; finish: Finish; outline?: [number, number][]; holes?: [number, number, number][]; plated?: [number, number, number, number][]; platedIds?: PinIds }
    /** A shaped solid slice, e.g. a swept fan blade. Outline points in the part frame. */
    | { kind: "plate"; outline: [number, number][]; holes?: [number, number, number][]; z: number; h: number; finish: Finish }
    /** A solid block: a connector shell, a module's case, a relay, a crystal can, a motor's gearbox. */
    | { kind: "box"; x: number; y: number; z: number; w: number; d: number; h: number; finish: Finish; label?: string; terminals?: number; servoHorn?: boolean; socket?: "single" | "stacked" | "ethernet" | "barrel" | "usb3" | "usb3-stack" | "usb2-stack" | "rj45-led" }
    /** A cylinder standing on z, or lying along x or y: a capacitor, an ultrasonic transducer, a motor can, a shaft. */
    | { kind: "cylinder"; x: number; y: number; z: number; diameter: number; h: number; axis: "x" | "y" | "z"; finish: Finish; cap?: "vent" | "grille" | "glass" }
    /** Optical diffuser or rounded control, centred at its base. */
    | { kind: "dome"; x: number; y: number; z: number; diameter: number; h: number; finish: Finish; faceted?: boolean }
    /** An integrated circuit: its body and, by package, its legs. `rot` turns it on the board (degrees). */
    | { kind: "chip"; x: number; y: number; z: number; w: number; d: number; h: number; package: "qfp" | "qfn" | "soic" | "sot" | "dip" | "module"; pins: number; rot?: number; label?: string }
    /** A row (or rows) of 2.54 mm pin headers, from its first pin's centre, along x or y. */
    | { kind: "header"; x: number; y: number; z: number; pins: number; rows: number; pitch: number; along: "x" | "y"; style: "male-up" | "male-down" | "female" | "male-right"; housing?: Finish; pinIds?: PinIds }
    /** Cooling fins: a heatsink's body of `fins` plates along x. */
    | { kind: "fins"; x: number; y: number; z: number; w: number; d: number; h: number; fins: number; finish: Finish }
    /**
     * A display's lit area, drawn as a screen on top of its block. `pixels`: a colour screen's picture size
     * (columns along x, rows along y), so the bench draws the console's `screen` visual on it (R198); `round`
     * for a round glass, whose square of pixels shows only inside the circle.
     */
    | { kind: "screen"; x: number; y: number; z: number; w: number; d: number; pixels?: { w: number; h: number; round?: boolean } }
    /** An LED: `pin` (a board pin id, or "power") lights it on the bench; `size` is its body's side or diameter. */
    | { kind: "led"; x: number; y: number; z: number; size: number; colour: "red" | "green" | "yellow" | "blue" | "white" | "orange" | "rgb"; pin?: string; round?: boolean }
    /** Printed text on a surface: a board's name, a chip's marking. */
    | { kind: "text"; x: number; y: number; z: number; w: number; text: string; finish: Finish }
  );

/** Thin, orthogonal copper segments traced by eye from a module drawing, in millimetres. */
export function printedTrace(source: string, z: number, width: number, points: [number, number][]): Feature[] {
  return points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i];
    return {
      kind: "box", finish: "gold", source, estimate: true,
      x: Math.min(px, x) - width / 2, y: Math.min(py, y) - width / 2, z,
      w: Math.abs(px - x) + width, d: Math.abs(py - y) + width, h: 0.035,
    };
  });
}

export type PcbPassive = {
  x: number;
  y: number;
  angle: number;
  w: number;
  d: number;
  h: number;
  kind: "resistor" | "capacitor" | "array";
};

export type PartShape = {
  /** Printed legends in the board frame, with the same units and angle convention as PcbArt. */
  legends?: Sourced & { texts: PcbArt["texts"] };
  /** Top-side components located in a mechanical drawing, with their nominal package envelopes. */
  surfaceMount?: Sourced & { parts: readonly PcbPassive[] };
  /** Nominal footprint and height above the part's reference plane, mm: what the bench lays out and the CAD view dimensions. */
  size: Sourced & { w: number; d: number; h: number };
  features: Feature[];
  /** Documents read for this shape beyond the part's own `sources`. */
  extraSources?: string[];
};

/** The footprint and height the features reach, in the part's frame: [minX, minY, maxX, maxY, maxZ, minZ]. */
export function shapeBounds(shape: PartShape): [number, number, number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = 0, z0 = 0;
  const grow = (ax: number, ay: number, bx: number, by: number, top: number) => {
    x0 = Math.min(x0, ax, bx);
    y0 = Math.min(y0, ay, by);
    x1 = Math.max(x1, ax, bx);
    y1 = Math.max(y1, ay, by);
    z1 = Math.max(z1, top);
  };
  for (const f of shape.features) {
    if ("z" in f && f.kind !== "text") z0 = Math.min(z0, f.z);
    switch (f.kind) {
      case "plate":
        for (const [x, y] of f.outline) grow(x, y, x, y, f.z + f.h);
        break;
      case "pcb":
        if (f.outline) for (const [x, y] of f.outline) grow(f.x + x, f.y + y, f.x + x, f.y + y, f.t);
        else grow(f.x, f.y, f.x + f.w, f.y + f.d, f.t);
        break;
      case "box":
      case "fins":
      case "chip":
        grow(f.x, f.y, f.x + f.w, f.y + f.d, f.z + f.h);
        break;
      case "screen":
        grow(f.x, f.y, f.x + f.w, f.y + f.d, f.z);
        break;
      case "cylinder": {
        const r = f.diameter / 2;
        if (f.axis === "z") grow(f.x - r, f.y - r, f.x + r, f.y + r, f.z + f.h);
        else if (f.axis === "x") grow(f.x, f.y - r, f.x + f.h, f.y + r, f.z + f.diameter);
        else grow(f.x - r, f.y, f.x + r, f.y + f.h, f.z + f.diameter);
        break;
      }
      case "dome":
        grow(f.x - f.diameter / 2, f.y - f.diameter / 2, f.x + f.diameter / 2, f.y + f.diameter / 2, f.z + f.h);
        break;
      case "header": {
        const len = (f.pins - 1) * f.pitch;
        const across = (f.rows - 1) * f.pitch;
        const [dx, dy] = f.along === "x" ? [len, across] : [across, len];
        const top = f.style === "female" ? 8.5 : f.style === "male-up" ? 8.5 : f.style === "male-down" ? 1 : 2.5;
        const forward = f.style === "male-right" && f.along === "y" ? 6 : 0;
        const towardViewer = f.style === "male-right" && f.along === "x" ? 6 : 0;
        grow(f.x - f.pitch / 2, f.y - f.pitch / 2 - towardViewer, f.x + dx + f.pitch / 2 + forward, f.y + dy + f.pitch / 2, f.z + top);
        // A header soldered from below reaches 8.5 mm past the PCB's bottom (the renderer draws it so).
        if (f.style === "male-down") z0 = Math.min(z0, -8.5);
        break;
      }
      case "led":
        grow(f.x - f.size / 2, f.y - f.size / 2, f.x + f.size / 2, f.y + f.size / 2, f.z + (f.round ? f.size * 1.2 : Math.min(0.7, f.size / 2)));
        break;
      case "text":
        break;
    }
  }
  if (!Number.isFinite(x0)) return [0, 0, shape.size.w, shape.size.d, shape.size.h, 0];
  return [x0, y0, x1, y1, Math.max(z1, shape.size.h), z0];
}

/**
 * A board's top-side artwork from its maker's layout file (R170), in the
 * shape's frame, millimetres: traces as x1, y1, x2, y2, width; SMD pads as
 * centre x, y, length, width, turn in degrees; drilled pads and vias as
 * x, y, outer diameter, drill; silkscreen lines as traces; silkscreen texts
 * as [x, y, height, turn, text]. `work`, `by`, `licence` and `source` are
 * its attribution, shown wherever the artwork is.
 */
export type PcbArt = {
  work: string;
  by: string;
  licence: string;
  source: string;
  size: [number, number];
  traces: number[];
  pads: number[];
  rings: number[];
  silk: number[];
  texts: [number, number, number, number, string][];
};

type Header = Extract<Feature, { kind: "header" }>;

/**
 * The centre of a header's position `k`, in the part's frame: the positions
 * run from the first pin along `along` (k = 0 .. pins − 1), then the second
 * row (which lies +pitch across), and so on.
 */
export function headerSpot(f: Header, k: number): [number, number] {
  const row = Math.floor(k / f.pins);
  const col = k % f.pins;
  return f.along === "x" ? [f.x + col * f.pitch, f.y + row * f.pitch] : [f.x + row * f.pitch, f.y + col * f.pitch];
}

/**
 * Where a pin is on the part, in its frame, and the way a wire leaves it
 * ([1, 0] is +x). `inner`: on a header of several rows, a row other than the
 * outermost (its label goes the other way, so two rows' labels never meet).
 */
export type PinSpot = { x: number; y: number; out: [number, number]; inner?: boolean };

/**
 * Every mapped pin's spot on the part (R182): from the headers' and the plated
 * holes' `pinIds`. A wire leaves a pin away from the part's middle, across its
 * header (a plated hole: across the board's nearer long edge).
 */
export function pinSpots(shape: PartShape): Map<string, PinSpot> {
  const out = new Map<string, PinSpot>();
  const [x0, y0, x1, y1] = shapeBounds(shape);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (const f of shape.features) {
    if (f.kind === "header" && f.pinIds) {
      const [mx, my] = headerSpot(f, Math.floor((f.pins * f.rows - 1) / 2));
      const dir: [number, number] = f.along === "x" ? [0, my >= cy ? 1 : -1] : [mx >= cx ? 1 : -1, 0];
      const outer = (dir[0] || dir[1]) > 0 ? f.rows - 1 : 0;
      f.pinIds.forEach((id, k) => {
        if (id === null || k >= f.pins * f.rows) return;
        const [x, y] = headerSpot(f, k);
        const row = Math.floor(k / f.pins);
        out.set(id, f.rows > 1 && row !== outer ? { x, y, out: dir, inner: true } : { x, y, out: dir });
      });
    } else if (f.kind === "pcb" && f.plated && f.platedIds) {
      f.platedIds.forEach((id, k) => {
        const hole = f.plated?.[k];
        if (id === null || !hole) return;
        const [x, y] = [f.x + hole[0], f.y + hole[1]];
        out.set(id, { x, y, out: f.w >= f.d ? [0, y >= f.y + f.d / 2 ? 1 : -1] : [x >= f.x + f.w / 2 ? 1 : -1, 0] });
      });
    }
  }
  return out;
}
