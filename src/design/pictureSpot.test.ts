// A part's place in the Picture view, as the design keeps it (R186).
import { describe, expect, it } from "vitest";
import { obstacleCar } from "../examples/obstacleCar";
import { duplicatePart, placeInPicture, tidyPicture } from "./commands";
import { cleanSpot } from "./pictureSpot";
import { parseDesign } from "./schema";

describe("a part's place in the picture", () => {
  it("is hundredths of a millimetre and a quarter turn, or nothing", () => {
    expect(cleanSpot({ x: 10.456, y: -0.002, turn: 2 })).toEqual({ x: 10.46, y: 0, turn: 2 });
    expect(Object.is(cleanSpot({ x: -0.002, y: 0 })!.x, 0)).toBe(true);
    expect(cleanSpot({ x: 1, y: 2, turn: 0 })).toEqual({ x: 1, y: 2 });
    expect(cleanSpot({ x: 1, y: 2, turn: 90 })).toEqual({ x: 1, y: 2 });
    for (const bad of [null, undefined, 3, "x", {}, { x: 1 }, { x: NaN, y: 0 }, { x: 1e9, y: 0 }, { x: "1", y: 2 }]) expect(cleanSpot(bad)).toBeNull();
  });

  it("survives saving and loading; a damaged one drops only itself", () => {
    const d = obstacleCar();
    const [a, b] = d.parts;
    const placed = placeInPicture(d, new Map([[a.id, { x: 12, y: 34, turn: 1 as const }]]));
    expect(parseDesign(JSON.parse(JSON.stringify(placed))).parts[0].picture).toEqual({ x: 12, y: 34, turn: 1 });
    const raw = JSON.parse(JSON.stringify(placed));
    raw.parts[1].picture = { x: "left", y: {} };
    const back = parseDesign(raw);
    expect(back.parts[0].picture).toEqual({ x: 12, y: 34, turn: 1 });
    expect(back.parts.find((p) => p.id === b.id)).not.toHaveProperty("picture");
  });

  it("is apart from the diagram's, isn't copied with the part, and can be given back", () => {
    const d = obstacleCar();
    const spots = new Map([[d.parts[0].id, { x: 5, y: 6 }]]);
    const placed = placeInPicture(d, spots);
    expect(placed.parts.map((p) => [p.x, p.y])).toEqual(d.parts.map((p) => [p.x, p.y]));
    expect(placeInPicture(placed, spots)).toBe(placed);
    expect(duplicatePart(placed, d.parts[0].id).design.parts.at(-1)).not.toHaveProperty("picture");
    const tidied = tidyPicture(placed);
    expect(tidied.parts).toEqual(d.parts);
    expect(tidyPicture(tidied)).toBe(tidied);
  });
});
