import type { Lang } from "../i18n/lang";
import { cableTypeName, partText } from "../i18n/partText";
import { tablesMessages } from "../i18n/tables";
import { getPart } from "../parts/catalog";
import { cableTypeFor } from "../parts/ports";
import type { PartDef, PortDef } from "../parts/types";
import type { Design, PlacedPart, PortRef } from "./types";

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

/** "<part name> <port label>", as the maker reads it; the ids stand in for a part or port that is gone. */
export function portLabel(d: Design, ref: PortRef, lang: Lang = "en"): string {
  const part = d.parts.find((p) => p.id === ref.part);
  const end = findPort(d, ref);
  return `${part?.name ?? ref.part} ${end ? partText(lang, end.def.id).port(end.port.id) : ref.port}`;
}

/** The cable type's name, as the diagram labels the cable; "Cable" when it has no type. */
export function cableName(d: Design, a: PortRef, b: PortRef, lang: Lang = "en"): string {
  const pa = findPort(d, a)?.port;
  const pb = findPort(d, b)?.port;
  const t = pa && pb ? cableTypeFor(pa.type, pb.type) : undefined;
  return t ? cableTypeName(lang, t.id) : tablesMessages[lang].cable;
}
