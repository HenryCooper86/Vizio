import type {
  BaseItem,
  ComponentItem,
  Connection,
  Coverage,
  Item,
  NoteItem,
  Project,
  VehicleAsset,
  VehicleView,
} from "../model/types";
import { VEHICLES, vehicleDimensions } from "../assets/catalog";
import { makeVehicle } from "../model/projects";
import { clamp, renderedHeight } from "./geometry";
export type ItemPatch = Partial<BaseItem> & {
  text?: string;
  coverage?: Coverage;
};
export type Command =
  | { type: "add"; item: ComponentItem | NoteItem }
  | { type: "patch"; id: string; patch: ItemPatch }
  | { type: "delete" | "duplicate"; id: string }
  | { type: "connect"; source: string; target: string }
  | {
      type: "patchConnection";
      id: string;
      patch: Partial<Pick<Connection, "label" | "arrow" | "color">>;
    }
  | { type: "reorder"; id: string; direction: 1 | -1 }
  | { type: "rename"; name: string }
  | { type: "setVehicle"; asset: VehicleAsset; view: VehicleView };
export function allItems(p: Project): Item[] {
  return [...(p.vehicle ? [p.vehicle] : []), ...p.items];
}
function patchItem(item: Item, patch: ItemPatch): Item {
  const next = { ...item };
  if (item.locked && patch.locked === undefined) return item;
  if (patch.locked !== undefined) next.locked = patch.locked;
  if (item.locked) return next;
  for (const key of ["x", "y", "width", "height", "rotation"] as const) {
    const value = patch[key];
    if (value !== undefined) {
      if (!Number.isFinite(value)) return item;
      const [min, max] =
        key === "x" || key === "y"
          ? [-100000, 100000]
          : key === "rotation"
            ? [-360, 360]
            : [8, 10000];
      next[key] = clamp(value, min, max);
    }
  }
  if (patch.label !== undefined) next.label = patch.label.slice(0, 160);
  if (patch.color !== undefined && /^#[\da-f]{6}$/i.test(patch.color))
    next.color = patch.color;
  if (next.kind === "note" && patch.text !== undefined)
    next.text = patch.text.slice(0, 2000);
  if (next.kind === "note") next.height = clamp(renderedHeight(next), 8, 10000);
  if (next.kind === "component" && next.coverage && patch.coverage) {
    const c = patch.coverage;
    if (!Number.isFinite(c.radius) || !Number.isFinite(c.angle)) return item;
    next.coverage = {
      visible: !!c.visible,
      radius: clamp(c.radius, 10, 5000),
      angle: clamp(c.angle, 5, 360),
    };
  }
  return JSON.stringify(next) === JSON.stringify(item) ? item : next;
}
export function applyCommand(p: Project, c: Command): Project {
  let next: Project = p;
  const item = "id" in c ? allItems(p).find((i) => i.id === c.id) : undefined;
  switch (c.type) {
    case "rename": {
      const name = c.name.trim().slice(0, 120) || "Untitled concept";
      if (name !== p.name) next = { ...p, name };
      break;
    }
    case "add":
      if (p.items.length < 500 && !allItems(p).some((i) => i.id === c.item.id))
        next = { ...p, items: [...p.items, c.item] };
      break;
    case "patch":
      if (item) {
        const updated = patchItem(item, c.patch);
        if (updated !== item)
          next =
            item.kind === "vehicle"
              ? { ...p, vehicle: updated as typeof p.vehicle }
              : {
                  ...p,
                  items: p.items.map((i) =>
                    i.id === item.id
                      ? (updated as ComponentItem | NoteItem)
                      : i,
                  ),
                };
      }
      break;
    case "delete":
      if (item && !item.locked)
        next = {
          ...p,
          vehicle: p.vehicle?.id === c.id ? null : p.vehicle,
          items: p.items.filter((i) => i.id !== c.id),
          connections: p.connections.filter(
            (e) => e.source !== c.id && e.target !== c.id,
          ),
        };
      else if (!item && p.connections.some((e) => e.id === c.id))
        next = {
          ...p,
          connections: p.connections.filter((e) => e.id !== c.id),
        };
      break;
    case "duplicate":
      if (
        item &&
        !item.locked &&
        item.kind !== "vehicle" &&
        p.items.length < 500
      )
        next = {
          ...p,
          items: [
            ...p.items,
            {
              ...structuredClone(item),
              id: crypto.randomUUID(),
              x: clamp(item.x + 24, -100000, 100000),
              y: clamp(item.y + 24, -100000, 100000),
            },
          ],
        };
      break;
    case "connect":
      if (
        c.source !== c.target &&
        p.connections.length < 1000 &&
        [c.source, c.target].every((id) =>
          p.items.some((i) => i.id === id && i.kind === "component"),
        ) &&
        !p.connections.some(
          (e) => e.source === c.source && e.target === c.target,
        )
      )
        next = {
          ...p,
          connections: [
            ...p.connections,
            {
              id: crypto.randomUUID(),
              source: c.source,
              target: c.target,
              label: "",
              arrow: true,
              color: "#8499AB",
            },
          ],
        };
      break;
    case "patchConnection":
      next = {
        ...p,
        connections: p.connections.map((e) =>
          e.id === c.id
            ? {
                ...e,
                ...(c.patch.label !== undefined
                  ? { label: c.patch.label.slice(0, 160) }
                  : {}),
                ...(c.patch.arrow !== undefined
                  ? { arrow: c.patch.arrow }
                  : {}),
                ...(c.patch.color && /^#[\da-f]{6}$/i.test(c.patch.color)
                  ? { color: c.patch.color }
                  : {}),
              }
            : e,
        ),
      };
      break;
    case "reorder": {
      const i = p.items.findIndex((i) => i.id === c.id),
        j = i + c.direction;
      if (i >= 0 && j >= 0 && j < p.items.length) {
        const items = [...p.items];
        [items[i], items[j]] = [items[j], items[i]];
        next = { ...p, items };
      }
      break;
    }
    case "setVehicle": {
      let vehicle = makeVehicle(c.asset, c.view);
      if (p.vehicle) {
        const old = p.vehicle,
          from = vehicleDimensions(old.asset, old.view),
          to = vehicleDimensions(c.asset, c.view),
          width = clamp((old.width / from.width) * to.width, 8, 10000),
          height = clamp((old.height / from.height) * to.height, 8, 10000);
        vehicle = {
          ...old,
          asset: c.asset,
          view: c.view,
          width,
          height,
          x: clamp(old.x + (old.width - width) / 2, -100000, 100000),
          y: clamp(old.y + (old.height - height) / 2, -100000, 100000),
          label:
            old.label === VEHICLES.find((v) => v.id === old.asset)?.name
              ? VEHICLES.find((v) => v.id === c.asset)!.name
              : old.label,
        };
      }
      if (
        !p.vehicle ||
        p.vehicle.asset !== c.asset ||
        p.vehicle.view !== c.view
      )
        next = { ...p, vehicle };
      break;
    }
  }
  return next === p ? p : { ...next, updatedAt: new Date().toISOString() };
}
