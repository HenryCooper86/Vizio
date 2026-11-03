// Ports are sockets a cable plugs into (camera ribbons, USB-C). Ports never
// connect to pins; a cable joins two ports of matching types.

import {
  resolvePins,
  type PartDef,
  type PinDef,
  type SettingValues,
} from "./types";

export type PortType = "usb-c" | "csi-15" | "csi-22";

export const PORT_TYPE_LABEL: Record<PortType, string> = {
  "usb-c": "USB-C socket",
  "csi-15": "15-pin MIPI CSI camera socket",
  "csi-22": "22-pin MIPI CSI camera socket",
};

export type CableType = {
  id: string;
  name: string;
  ends: [PortType, PortType];
  priceUsd: number;
  inBoxWith: string[]; // part ids that ship with this cable
  sources: string[];
};

export const CABLE_TYPES: CableType[] = [];

// Test-only: cable types that stand in for CABLE_TYPES. Production never sets
// it, so cableTypeFor is the real list alone.
let testCableTypes: CableType[] | null = null;
export function setTestCableTypes(types: CableType[] | null): void {
  testCableTypes = types;
}

/** A cable type by id (for price overrides). */
export function cableTypeById(id: string): CableType | undefined {
  return (testCableTypes ?? CABLE_TYPES).find((c) => c.id === id);
}

/** The cable that joins two port types, whichever way round they are given. */
export function cableTypeFor(a: PortType, b: PortType): CableType | undefined {
  return (testCableTypes ?? CABLE_TYPES).find(
    (c) =>
      (c.ends[0] === a && c.ends[1] === b) ||
      (c.ends[0] === b && c.ends[1] === a),
  );
}

/** The line pins of one port of a part. */
export function portPins(
  def: PartDef,
  settings: SettingValues,
  portId: string,
): PinDef[] {
  return resolvePins(def, settings).filter((p) => p.port?.id === portId);
}
