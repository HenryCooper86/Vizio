import { PCB_ART } from "./pcbArt";

// Top-side component placements from the same maker Eagle files and in the
// same frame as PCB_ART (board outline's lower-left corner). Each board's
// placement data is under the CC BY-SA licence named in PCB_ART, with its
// original work, author and source. See THIRD_PARTY_NOTICES.md.
// Package dimensions and appearance are visual estimates.
const PACKAGES = {
  c0402: { w: 1, d: 0.5, h: 0.45, kind: "capacitor" },
  c0603: { w: 1.6, d: 0.8, h: 0.7, kind: "capacitor" },
  c0805: { w: 2, d: 1.25, h: 0.85, kind: "capacitor" },
  r0603: { w: 1.6, d: 0.8, h: 0.48, kind: "resistor" },
  r0805: { w: 2, d: 1.25, h: 0.55, kind: "resistor" },
  "c3528": { w: 3.5, d: 2.8, h: 1.9, kind: "capacitor" },
  array: { w: 3.2, d: 1.6, h: 0.6, kind: "array" },
  wideArray: { w: 3.2, d: 1.8, h: 0.6, kind: "array" },
} as const;

type Placement = [kind: keyof typeof PACKAGES, centreX: number, centreY: number, turn: 0 | 90];

const PLACEMENTS: Record<string, Placement[]> = {
  "arduino-uno-r3": [
    ["c0603", 12.065, 29.845, 0], // C2
    ["c0603", 27.94, 44.45, 0], // C4
    ["c0603", 27.94, 31.496, 0], // C7
    ["c0603", 18.415, 15.367, 90], // C1
    ["c0603", 27.94, 29.845, 0], // C5
    ["r0603", 41.275, 22.733, 0], // R2
    ["array", 27.94, 39.37, 90], // RN2
    ["array", 27.94, 23.876, 90], // RN1
    ["c0603", 45.72, 22.86, 0], // C6
    ["c0603", 12.7, 41.91, 0], // C8
    ["array", 58.42, 33.782, 90], // RN4
    ["array", 12.827, 36.83, 90], // RN3
    ["c0603", 25.527, 15.367, 90], // C3
    ["r0603", 19.05, 29.591, 0], // R1
    ["c0603", 16.002, 29.591, 0], // C9
    ["c0603", 22.225, 29.591, 0], // C11
    ["c0603", 44.323, 10.541, 0], // C10
  ],
  "pca9685": [
    ["c0805", 8.684, 14.415, 90], // C1
    ["r0805", 6.858, 20.764, 90], // R7
    ["r0805", 37.338, 18.796, 90], // R10
    ["wideArray", 17.78, 10.795, 0], // R11
    ["wideArray", 53.086, 10.668, 0], // R12
    ["wideArray", 11.43, 10.795, 0], // R13
    ["wideArray", 45.466, 10.668, 0], // R14
    ["wideArray", 44.069, 18.161, 0], // R1
    ["wideArray", 51.054, 18.161, 0], // R2
  ],
  "bme280": [
    ["c0805", 2.413, 12.065, 0], // C3
    ["r0805", 14.097, 9.525, 0], // R1
    ["r0805", 8.128, 9.017, 0], // R2
    ["r0805", 5.207, 11.049, 90], // R4
    ["r0805", 5.207, 6.604, 90], // R7
    ["r0805", 10.922, 6.604, 90], // R8
    ["c0805", 2.286, 5.842, 0], // C1
  ],
  "level-shifter-bss138": [
    ["r0603", 12.7, 3.81, 0], // R6
    ["r0603", 12.7, 8.89, 0], // R7
    ["r0603", 2.54, 3.81, 0], // R3
    ["r0603", 2.54, 8.89, 0], // R4
    ["r0603", 6.35, 8.001, 90], // R1
    ["r0603", 6.35, 4.699, 90], // R5
    ["r0603", 8.89, 8.001, 90], // R8
    ["r0603", 8.89, 4.699, 90], // R9
  ],
  "tb6612fng": [
    ["c0402", 11.43, 13.97, 0], // C1
    ["c0402", 8.89, 13.97, 0], // C2
    ["c3528", 10.16, 16.51, 0], // C3
  ],
};

// Nano V3.3 puts its chip capacitors and resistors on the bottom side.
export type PcbPassive = {
  x: number;
  y: number;
  angle: number;
  w: number;
  d: number;
  h: number;
  kind: "resistor" | "capacitor" | "array";
};

export const PASSIVES_BY_SOURCE: Record<string, readonly PcbPassive[]> = Object.fromEntries(
  Object.entries(PLACEMENTS).map(([id, placements]) => [
    PCB_ART[id].source,
    placements.map(([kind, x, y, angle]) => ({ x, y, angle, ...PACKAGES[kind] })),
  ]),
);
