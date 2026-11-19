import type { Cable, PinRef, PortRef, Wire } from "./types";

/** A check belongs to these exact sockets, independent of which end was drawn first. */
export function installationStamp(connection: Wire | Cable): string {
  const end = (r: PinRef | PortRef) => "pin" in r ? [r.part, "pin", r.pin] : [r.part, "port", r.port];
  return JSON.stringify([end(connection.a), end(connection.b)].sort((a, b) => {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return 0;
  }));
}

export function isInstalled(connection: Wire | Cable): boolean {
  return !!connection.installedFor && connection.installedFor === installationStamp(connection);
}
