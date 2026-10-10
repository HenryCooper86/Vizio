import { afterEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { createConnectionLayer } from "./stage";
import type { Connection } from "../model/types";

const edge: Connection = {
  id: "edge",
  source: "a",
  target: "b",
  kind: "data",
  label: "",
  arrow: true,
  color: "#123456",
};
function fixture() {
  const positions = new Map([
    ["a", new T.Vector3(0, 0, 0)],
    ["b", new T.Vector3(2, 0, 0)],
  ]);
  const layer = createConnectionLayer();
  const update = (edges = [edge]) =>
    layer.update(edges, (id) => positions.get(id));
  update();
  return { layer, positions, update };
}
describe("connection presentation", () => {
  it("reuses line and arrow GPU resources while endpoints move and skips unchanged buffers", () => {
    const { layer, positions, update } = fixture();
    const line = layer.object.children[0] as T.Line;
    const arrow = layer.object.children[1] as T.ArrowHelper;
    const geometry = line.geometry;
    const arrowGeometry = arrow.cone.geometry;
    const attribute = geometry.getAttribute("position") as T.BufferAttribute;
    const initialVersion = attribute.version;
    update([{ ...edge, label: "Updated annotation" }]);
    expect(attribute.version).toBe(initialVersion);
    positions.get("a")!.set(1, 2, 3);
    positions.get("b")!.set(1, 5, 3);
    update();
    expect(layer.object.children).toEqual([line, arrow]);
    expect(line.geometry).toBe(geometry);
    expect(arrow.cone.geometry).toBe(arrowGeometry);
    expect(Array.from(attribute.array)).toEqual([1, 2, 3, 1, 5, 3]);
    expect(arrow.position.toArray()).toEqual([1, 2, 3]);
    expect(
      new T.Vector3(0, 1, 0).applyQuaternion(arrow.quaternion).toArray(),
    ).toEqual([0, 1, 0]);
    expect(arrow.cone.position.y).toBe(3);
    expect(attribute.version).toBe(initialVersion + 1);
  });
  it("hides zero-length arrows and reveals them again using the same helper", () => {
    const { layer, positions, update } = fixture();
    const arrow = layer.object.children[1] as T.ArrowHelper;
    positions.get("b")!.set(0, 0, 0);
    update();
    expect(arrow.visible).toBe(false);
    positions.get("b")!.set(4, 0, 0);
    update();
    expect(layer.object.children[1]).toBe(arrow);
    expect(arrow.visible).toBe(true);
    expect(arrow.cone.position.y).toBe(4);
  });
  it("rebuilds only when rendered edge properties or endpoint availability change", () => {
    const { layer, positions, update } = fixture();
    const initial = layer.object.children[0];
    update([{ ...edge, color: "#ff0000", arrow: false }]);
    expect(layer.object.children).toHaveLength(1);
    expect(layer.object.children[0]).not.toBe(initial);
    expect(
      (
        (layer.object.children[0] as T.Line).material as T.LineBasicMaterial
      ).color.getHexString(),
    ).toBe("ff0000");
    positions.delete("b");
    update();
    expect(layer.object.children).toHaveLength(0);
    positions.set("b", new T.Vector3(2, 0, 0));
    update();
    expect(layer.object.children).toHaveLength(2);
  });
});
describe("hardware-kind styling", () => {
  it("styles power, wireless, and mechanical edges with kind-specific geometry", () => {
    const positions = new Map([
      ["a", new T.Vector3(0, 0, 0)],
      ["b", new T.Vector3(0, 0, 4)],
    ]);
    const layer = createConnectionLayer();
    const edgeKinded = (kind: Connection["kind"], id: string) => ({
      ...edge,
      id,
      kind,
    });
    const update = (edges: Connection[]) =>
      layer.update(edges, (id) => positions.get(id));
    update([edgeKinded("power", "p")]);
    const powerLine = layer.object.children[0] as T.Line;
    expect(
      (powerLine.material as T.LineBasicMaterial).color.getHexString(),
    ).toBe("e48937");
    const badge = layer.object.children.find(
      (c) => c instanceof T.Mesh,
    ) as T.Mesh;
    expect(badge).toBeDefined();
    update([edgeKinded("wireless", "w")]);
    const wireless = layer.object.children[0] as T.Line;
    expect(
      (wireless.geometry.getAttribute("position") as T.BufferAttribute).count,
    ).toBe(16);
    // The arc bows along the horizontal perpendicular of a vertical edge.
    const bow = Math.abs(
      (wireless.geometry.getAttribute("position") as T.BufferAttribute).getX(8),
    );
    expect(bow).toBeGreaterThan(0.3);
    update([edgeKinded("mechanical", "m")]);
    const lines = layer.object.children.filter(
      (c) => c instanceof T.Line,
    ) as T.Line[];
    expect(lines).toHaveLength(2);
    update([edgeKinded("data", "d")]);
    const data = layer.object.children[0] as T.Line;
    expect(data.material).toBeInstanceOf(T.LineDashedMaterial);
    expect(
      (data.geometry.getAttribute("position") as T.BufferAttribute).array,
    ).toEqual(new Float32Array([0, 0, 0, 0, 0, 4]));
  });
});
describe("3D medium labels", () => {
  afterEach(() => vi.restoreAllMocks());
  it("shows the medium as a billboard above the midpoint and rebuilds on change", () => {
    const context = {
      font: "",
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      textAlign: "",
      textBaseline: "",
      measureText: (text: string) => ({ width: text.length * 10 }),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    const positions = new Map([
      ["a", new T.Vector3(0, 0, 0)],
      ["b", new T.Vector3(0, 0, 4)],
    ]);
    const layer = createConnectionLayer();
    const update = (edges: Connection[]) =>
      layer.update(edges, (id) => positions.get(id));
    update([{ ...edge, kind: "power", technology: "12 V DC" }]);
    const label = layer.object.children.find(
      (c) => c instanceof T.Sprite,
    ) as T.Sprite;
    expect(label).toBeDefined();
    expect((label.material as T.SpriteMaterial).map).toBeInstanceOf(
      T.CanvasTexture,
    );
    // Billboard sits above the edge midpoint and scales with its length.
    expect(label.position.y).toBeGreaterThan(0.2);
    expect(label.scale.y).toBeGreaterThan(0.1);
    const first = label;
    update([{ ...edge, kind: "power", technology: "48 V DC" }]);
    const replaced = layer.object.children.find(
      (c) => c instanceof T.Sprite,
    ) as T.Sprite;
    expect(replaced).not.toBe(first);
    // Without a medium there is no label at all.
    update([{ ...edge, kind: "power" }]);
    expect(
      layer.object.children.some((c) => c instanceof T.Sprite),
    ).toBe(false);
  });
});
