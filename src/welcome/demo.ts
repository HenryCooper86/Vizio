// The overview's car, as data: the obstacle-avoiding car with its battery lead
// loose, and the two pins a visitor can plug it into. Each is an ordinary edit
// through the design commands, and what the page then says is whatever
// runChecks returns: nothing here writes a warning's words. The car is laid
// out as a car (battery and motors behind, the sensor in front) through the
// Picture view's own places, so the picture's own code draws it.

import { addWire, deleteWire } from "../design/commands";
import type { PictureSpot } from "../design/pictureSpot";
import type { Design, PinRef } from "../design/types";
import { EXAMPLES } from "../examples";
import type { Lang } from "../i18n/lang";
import type { Point } from "../picture/model";

/** The example the page runs on, from the first picture to the last. */
export const DEMO_EXAMPLE = "obstacle-car";

/** The pins the loose lead can go to: the first is the mistake, the second is right. */
export const SOCKETS = ["5v", "vin"] as const;
export type Socket = (typeof SOCKETS)[number];

/** Which way the car faces: right beside the headline, up the page on a phone. */
export type Heading = "right" | "up";

// Millimetres, facing right. In the order of the example's parts.
const PLACES: { type: string; x: number; y: number; turn: 0 | 1 | 2 | 3 }[] = [
  { type: "aa-pack-6", x: 52, y: -4, turn: 0 },
  { type: "arduino-uno-r3", x: 176, y: -6, turn: 0 },
  { type: "hc-sr04", x: 326, y: -6, turn: 1 },
  { type: "l298n", x: 264, y: -14, turn: 0 },
  { type: "tt-gear-motor", x: 60, y: -84, turn: 0 },
  { type: "tt-gear-motor", x: 60, y: 74, turn: 0 },
];

/** A place in the car facing right, turned to face `heading`. */
export const turned = (p: Point, heading: Heading): Point => (heading === "right" ? p : { x: p.y, y: -p.x });

const sameEnd = (a: PinRef, b: PinRef) => a.part === b.part && a.pin === b.pin;

export type DemoCar = {
  /** The car with the battery's lead to the board hanging loose. */
  loose: Design;
  /** The car with the lead in each pin. */
  plugged: Record<Socket, Design>;
  board: string;
  pack: string;
  sensor: string;
  motors: string[];
};

export function demoCar(lang: Lang, heading: Heading = "right"): DemoCar {
  const car = EXAMPLES.find((e) => e.id === DEMO_EXAMPLE)!.build(lang);
  const places = [...PLACES];
  const parts = car.parts.map((part) => {
    const place = places.splice(places.findIndex((p) => p.type === part.type), 1)[0];
    const turn = ((place.turn + (heading === "up" ? 3 : 0)) % 4) as 0 | 1 | 2 | 3;
    const spot: PictureSpot = { ...turned(place, heading), ...(turn ? { turn } : {}) };
    return { ...part, picture: spot };
  });
  const laid: Design = { ...car, parts };
  const idOf = (type: string) => parts.find((p) => p.type === type)!.id;
  const board = idOf("arduino-uno-r3"), pack = idOf("aa-pack-6");
  const plus = { part: pack, pin: "plus" };
  const lead = laid.wires.find((w) => (sameEnd(w.a, plus) && w.b.part === board) || (sameEnd(w.b, plus) && w.a.part === board))!;
  const loose = deleteWire(laid, lead.id);
  const into = (pin: Socket) => addWire(loose, plus, { part: board, pin }).design;
  return {
    loose,
    plugged: { "5v": into("5v"), vin: into("vin") },
    board,
    pack,
    sensor: idOf("hc-sr04"),
    motors: parts.filter((p) => p.type === "tt-gear-motor").map((p) => p.id),
  };
}
