import type { JointId } from "./joint";
import type { PictureSpot } from "./pictureSpot";
import type { PartAccent } from "../parts/accents";
import type { CustomPartSpec } from "../parts/custom";
import type { SettingValues } from "../parts/types";

export type PinRef = { part: string; pin: string }; // placed-part id + pin id
export type PortRef = { part: string; port: string }; // placed-part id + port id
export type Cable = { id: string; a: PortRef; b: PortRef; installedFor?: string };
export type Wire = { id: string; a: PinRef; b: PinRef; installedFor?: string };
export type PlacedPart = {
  id: string;
  type: string;
  name: string;
  x: number;
  y: number;
  settings: SettingValues;
  /** The maker's own note on this part (what it is for, where it sits). Absent when blank. */
  note?: string;
  /** The maker's colour for this part, in place of its kind's. Absent: the kind's (or an own part's) colour. */
  color?: PartAccent;
  /** The joint of the 3D arm this hobby servo stands for (R161). Absent: none. Only on the types `takesJoint` names. */
  joint?: JointId;
  /** Where the maker put this part in the Picture view (R186). Absent: Vizio lays it out. */
  picture?: PictureSpot;
  /** Where the maker put this part in the Picture view's breadboard (R187). Absent: Vizio lays it out. */
  breadboard?: PictureSpot;
};
export type Design = {
  schema: 2;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  parts: PlacedPart[];
  wires: Wire[];
  cables: Cable[];
  prices: Record<string, number>; // by part type
  pricesCny?: Record<string, number>; // ¥ overrides by part or cable type, whole yuan
  // The maker's own parts this design places, each the design's own copy, so
  // it opens on any device (rulings R151). Absent when it places none; never
  // holds a part the design doesn't place.
  customParts?: CustomPartSpec[];
};

export const NAME_MAX = 60;
export const NOTE_MAX = 500;
export const PRICE_MAX = 10_000;
export const PRICE_CNY_MAX = 100_000;
// Well above any hobby robot, and small enough that checks and drawing stay
// quick. Loading rejects designs over these, so editing never goes past them.
export const MAX_PARTS = 200;
export const MAX_WIRES = 600;
export const MAX_CABLES = 200;
