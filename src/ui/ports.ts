import type { Design, PlacedPart, PortRef } from "../design/types";
import { getPart } from "../parts/catalog";
import type { PartDef, PortDef } from "../parts/types";

/** The placed part a port reference names, its definition and the port, or null when the part or port is gone. */
export function findPort(
  d: Design,
  ref: PortRef,
): { part: PlacedPart; def: PartDef; port: PortDef } | null {
  const part = d.parts.find((p) => p.id === ref.part);
  const def = part && getPart(part.type);
  const port = def?.ports?.find((p) => p.id === ref.port);
  return part && def && port ? { part, def, port } : null;
}
