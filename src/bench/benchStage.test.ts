// The bench's stage under the pointer (R215), with three.js's renderer faked
// (no WebGL here; the scene, the camera and the raycaster are three.js's
// own): a press on a control is the control's and never moves or picks its
// part, wherever the part was moved or turned to; a press elsewhere on the
// part still drags it; over a knob the wheel is the knob's when it is taken.

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Group, Material, Mesh, OrthographicCamera, PerspectiveCamera } from "three";
import { Texture, Vector3 } from "three";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { ControlEvent } from "../ui/surface";
import { benchControls, shapeToDesk } from "./hands";
import { benchLayout } from "./layout";
import type { BenchItem } from "./layout";
import type { BenchPlace, BenchViewName } from "./benchStage";
import { angleOf, sweep } from "../picture/controls";

vi.mock("three", async (importOriginal) => {
  const t = await importOriginal<typeof import("three")>();
  class WebGLRenderer {
    domElement = document.createElement("canvas");
    shadowMap = { enabled: false, type: 0 };
    toneMapping = 0;
    toneMappingExposure = 1;
    setPixelRatio() {}
    setSize() {}
    setClearColor() {}
    render() {}
    dispose() {}
    forceContextLoss() {}
  }
  class PMREMGenerator {
    fromScene() {
      return { texture: new t.Texture() };
    }
    dispose() {}
  }
  return { ...t, WebGLRenderer, PMREMGenerator };
});

const { BenchStage } = await import("./benchStage");

const W = 800, H = 600;
beforeAll(() => {
  // A canvas of a known size on the page, which captures pointers as a browser's does.
  HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H, right: W, bottom: H, x: 0, y: 0, toJSON: () => ({}) });
  HTMLElement.prototype.setPointerCapture ??= () => {};
  HTMLElement.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.hasPointerCapture ??= () => false;
});
afterEach(() => {
  document.body.innerHTML = "";
});

type Inside = { camera: PerspectiveCamera; ortho: OrthographicCamera; view: string; root: Group; outers: Map<string, Group> };

function stageWith(types: string[], places: Record<number, BenchPlace> = {}, view: BenchViewName = "3d", opts: { look?: "real" | "cad"; items?: (items: BenchItem[]) => BenchItem[] } = {}) {
  let d = newDesign("Stage");
  types.forEach((t, i) => (d = addPart(d, t, { x: 40 + i * 300, y: 40 }).design));
  const items = (opts.items ?? ((x) => x))(benchLayout(d));
  const holder = document.createElement("div");
  document.body.append(holder);
  const stage = new BenchStage(holder);
  const placed = new Map(Object.entries(places).map(([i, p]) => [items[Number(i)].part.id, p]));
  stage.setPlaces(placed);
  if (opts.look) stage.setLook(opts.look);
  stage.build(items, (i) => ({ color: "#888888", label: i.part.name }));
  stage.setView(view);
  const inside = stage as unknown as Inside;
  const canvas = holder.querySelector("canvas")!;
  /** Where a point of a part's shape (its own frame, mm, at height z above the desk) shows on the canvas. */
  const onScreen = (item: BenchItem, sx: number, sy: number, z: number) => {
    const [x, y] = shapeToDesk(item, placed.get(item.part.id), [sx, sy]);
    inside.root.updateMatrixWorld(true);
    const p = inside.root.localToWorld(new Vector3(x, y, z)).project(inside.view === "3d" ? inside.camera : inside.ortho);
    return { clientX: ((p.x + 1) / 2) * W, clientY: ((1 - p.y) / 2) * H };
  };
  const pointer = (type: string, at: { clientX: number; clientY: number }, more: { pointerId?: number; shiftKey?: boolean } = {}) => {
    const e = new MouseEvent(type, { ...at, button: 0, bubbles: true, cancelable: true, shiftKey: !!more.shiftKey });
    Object.defineProperty(e, "pointerId", { value: more.pointerId ?? 1 });
    Object.defineProperty(e, "pointerType", { value: "mouse" });
    canvas.dispatchEvent(e);
    return e;
  };
  const events: ControlEvent[] = [];
  stage.onControl = (e) => {
    events.push(e);
    return true;
  };
  const selected: (string | null)[] = [];
  stage.onSelect = (id) => selected.push(id);
  const placedNow: string[] = [];
  stage.onPlace = (id) => placedNow.push(id);
  return { stage, items, inside, onScreen, pointer, events, selected, placedNow, canvas, dispose: () => stage.dispose() };
}

/** The top of a control: its moving feature's highest point, or its box's. */
function topOf(item: BenchItem, controlIndex = 0): { x: number; y: number; z: number } {
  const c = benchControls(item)[controlIndex];
  const shape = item.shape!;
  const z = Math.max(
    ...shape.features.flatMap((f) => {
      if (f.kind !== "cylinder" && f.kind !== "box" && f.kind !== "dome") return [];
      const inside = c.hit.kind === "circle" ? Math.hypot(f.x - c.centre.x, f.y - c.centre.y) < c.hit.r : f.kind === "box" && Math.abs(f.x + f.w / 2 - c.centre.x) < 0.01 && Math.abs(f.y + f.d / 2 - c.centre.y) < 0.01;
      return inside ? [f.z + (f.kind === "cylinder" && f.axis !== "z" ? f.diameter : f.h)] : [];
    }),
  );
  return { x: c.centre.x, y: c.centre.y, z: z + item.lift };
}

describe("the picked part", () => {
  it("is let go when its part leaves the desk, and its dimension labels are freed", () => {
    const s = stageWith(["push-button-6mm"]);
    const id = s.items[0].part.id;
    const freed = vi.spyOn(Texture.prototype, "dispose");
    s.stage.select(id);
    freed.mockClear();
    s.stage.build([], () => ({ color: "#fff", label: "", pads: [] }), "Pin list");
    expect(s.selected.at(-1)).toBeNull();
    expect(freed.mock.instances.length).toBeGreaterThanOrEqual(3);
    freed.mockRestore();
    s.dispose();
  });
});

describe("the stage's hands (R215)", () => {
  it("a press on a button is the button's: down, a drag, up; the part doesn't move, though it is picked", () => {
    const s = stageWith(["push-button-6mm"]);
    const item = s.items[0];
    const t = topOf(item);
    const at = s.onScreen(item, t.x, t.y, t.z - 0.05);
    const outer = s.inside.outers.get(item.part.id)!;
    const was = outer.position.clone();
    s.pointer("pointerdown", at);
    expect(s.events.map((e) => [e.phase, e.control])).toEqual([["down", "button"]]);
    s.pointer("pointermove", { clientX: at.clientX + 40, clientY: at.clientY + 10 });
    s.pointer("pointerup", { clientX: at.clientX + 40, clientY: at.clientY + 10 });
    expect(s.events.map((e) => e.phase)).toEqual(["down", "move", "up"]);
    expect(s.events.at(-1)).toMatchObject({ phase: "up", moved: true });
    expect(outer.position.equals(was)).toBe(true);
    expect(s.placedNow).toEqual([]);
    // Picked, so Turn, Zoom to part, the keys and the dimensions reach it.
    expect(s.selected).toEqual([item.part.id]);
    s.dispose();
  });

  it("Shift and a drag on a control moves its part instead of working the control", () => {
    const s = stageWith(["push-button-6mm"]);
    const item = s.items[0];
    const t = topOf(item);
    const at = s.onScreen(item, t.x, t.y, t.z - 0.05);
    s.pointer("pointerdown", at, { shiftKey: true });
    s.pointer("pointermove", { clientX: at.clientX + 60, clientY: at.clientY }, { shiftKey: true });
    s.pointer("pointerup", { clientX: at.clientX + 60, clientY: at.clientY }, { shiftKey: true });
    expect(s.events).toEqual([]);
    expect(s.placedNow).toEqual([item.part.id]);
    s.dispose();
  });

  it("a knob turned by a drag round it turns from every view: 3D, Front, Side and Top", () => {
    for (const view of ["3d", "front", "side", "top"] as const) {
      const s = stageWith(["potentiometer-10k"], {}, view);
      const item = s.items[0];
      const t = topOf(item);
      const at = s.onScreen(item, t.x, t.y, t.z - 0.05);
      s.pointer("pointerdown", at);
      // Round the knob's middle on the screen, a quarter of the way at a time, 60 pixels out.
      const mid = s.onScreen(item, t.x, t.y, t.z - 0.05);
      for (let a = 0; a <= 270; a += 30) {
        const r = (a * Math.PI) / 180;
        s.pointer("pointermove", { clientX: mid.clientX + 60 * Math.cos(r), clientY: mid.clientY + 60 * Math.sin(r) });
      }
      s.pointer("pointerup", { clientX: mid.clientX, clientY: mid.clientY + 60 });
      const moves = s.events.filter((e): e is Extract<ControlEvent, { phase: "move" }> => e.phase === "move");
      expect(moves.length, view).toBeGreaterThan(5);
      // Every point is near the knob (in its reaches), never thrown far off by a ray along the desk.
      for (const m of moves) expect(Math.hypot(m.x, m.y), view).toBeLessThan(40);
      // And together they go round it: three quarters of a turn, one way, as the hand went.
      let turned = 0;
      for (let i = 1; i < moves.length; i++) turned += sweep(angleOf(moves[i - 1].x, moves[i - 1].y), angleOf(moves[i].x, moves[i].y));
      expect(Math.abs(turned), view).toBeGreaterThan(200);
      expect(s.events.at(-1)?.phase).toBe("up");
      s.dispose();
    }
  });

  it("a hand held is let go, with a cancel, when its capture is lost, the window leaves, the bench is rebuilt or closed", () => {
    const ends: (string | undefined)[] = [];
    for (const end of ["lostpointercapture", "blur", "build", "dispose"] as const) {
      const s = stageWith(["push-button-6mm"]);
      const item = s.items[0];
      const t = topOf(item);
      s.pointer("pointerdown", s.onScreen(item, t.x, t.y, t.z - 0.05));
      if (end === "lostpointercapture") s.pointer("lostpointercapture", { clientX: 0, clientY: 0 });
      else if (end === "blur") window.dispatchEvent(new Event("blur"));
      else if (end === "build") s.stage.build(s.items, (i) => ({ color: "#888888", label: i.part.name }));
      else s.stage.dispose();
      ends.push(s.events.at(-1)?.phase);
      expect(s.events.map((e) => e.phase), end).toEqual(["down", "cancel"]);
      // The view turns again.
      expect((s.stage as unknown as { controls: { enabled: boolean } }).controls.enabled, end).toBe(true);
      if (end !== "dispose") s.dispose();
    }
    expect(ends).toEqual(["cancel", "cancel", "cancel", "cancel"]);
  });

  it("a second finger while a control is held grabs nothing", () => {
    const s = stageWith(["push-button-6mm"]);
    const item = s.items[0];
    const t = topOf(item);
    const at = s.onScreen(item, t.x, t.y, t.z - 0.05);
    s.pointer("pointerdown", at);
    // Another finger on the same part, then dragged: nothing moves, and the first hand still holds.
    s.pointer("pointerdown", at, { pointerId: 2 });
    s.pointer("pointermove", { clientX: at.clientX + 80, clientY: at.clientY }, { pointerId: 2 });
    s.pointer("pointerup", { clientX: at.clientX + 80, clientY: at.clientY }, { pointerId: 2 });
    expect(s.placedNow).toEqual([]);
    expect(s.events.map((e) => e.phase)).toEqual(["down"]);
    s.pointer("pointerup", at);
    expect(s.events.map((e) => e.phase)).toEqual(["down", "up"]);
    s.dispose();
  });

  it("a board's RESET is found on a board moved and turned, and the rest of the board still drags", () => {
    for (const turn of [0, 1, 2, 3]) {
      // From above, so nothing taller stands between the eye and the button however the board is turned.
      const s = stageWith(["arduino-uno-r3"], { 0: { x: 20, y: -15, turn } }, "top");
      const item = s.items[0];
      const t = topOf(item);
      s.pointer("pointerdown", s.onScreen(item, t.x, t.y, t.z - 0.05));
      s.pointer("pointerup", s.onScreen(item, t.x, t.y, t.z - 0.05));
      expect(s.events.map((e) => [e.phase, e.control]), `turn ${turn}`).toEqual([["down", "RESET"], ["up", "RESET"]]);
      // The middle of the board: no control, so the part is picked up and moved.
      const mid = s.onScreen(item, 34, 26, item.lift + 1.6);
      s.pointer("pointerdown", mid);
      s.pointer("pointermove", { clientX: mid.clientX + 60, clientY: mid.clientY });
      s.pointer("pointerup", { clientX: mid.clientX + 60, clientY: mid.clientY });
      expect(s.events, `turn ${turn}`).toHaveLength(2);
      expect(s.placedNow, `turn ${turn}`).toEqual([item.part.id]);
      s.dispose();
    }
  });

  it("over a knob the wheel is the knob's when taken, and zooms when not", () => {
    const s = stageWith(["potentiometer-10k"]);
    const item = s.items[0];
    const t = topOf(item);
    const at = s.onScreen(item, t.x, t.y, t.z - 0.05);
    const wheel = () => {
      const e = new WheelEvent("wheel", { ...at, deltaY: -100, bubbles: true, cancelable: true });
      s.canvas.dispatchEvent(e);
      return e;
    };
    expect(wheel().defaultPrevented).toBe(true);
    expect(s.events.at(-1)).toMatchObject({ phase: "turn", steps: 1, control: "knob" });
    const before = s.inside.camera.position.clone();
    s.stage.onControl = () => false;
    const e = wheel();
    expect(e.defaultPrevented).toBe(true); // the orbit controls' zoom
    expect(s.inside.camera.position.distanceTo(before)).toBeGreaterThan(0);
    s.dispose();
  });

  it("without hands a control is part of its part, which drags as before (R173)", () => {
    const s = stageWith(["push-button-6mm"]);
    s.stage.onControl = null;
    const item = s.items[0];
    const t = topOf(item);
    const at = s.onScreen(item, t.x, t.y, t.z - 0.05);
    s.pointer("pointerdown", at);
    s.pointer("pointermove", { clientX: at.clientX + 60, clientY: at.clientY });
    s.pointer("pointerup", { clientX: at.clientX + 60, clientY: at.clientY });
    expect(s.placedNow).toEqual([item.part.id]);
    s.dispose();
  });
});

describe("the stage's screens (R215)", () => {
  type Glass = { mesh: Mesh; still: Material | null; flat: Material | null; halo: Mesh | null };
  const glassesOf = (s: ReturnType<typeof stageWith>) => (s.stage as unknown as { live: { glasses: Glass[] } }).live.glasses;

  it("a lit screen's halo casts no shadow and takes none; the glass and the part still do", () => {
    const s = stageWith(["ssd1306-oled-i2c"], {}, "3d", { look: "real" });
    const g = glassesOf(s)[0];
    expect(g.halo).not.toBeNull();
    s.stage.update(new Map([[s.items[0].part.id, { kind: "oled", lines: ["Hello"] }]]));
    expect(g.halo!.visible).toBe(true);
    expect(g.halo!.castShadow).toBe(false);
    expect(g.halo!.receiveShadow).toBe(false);
    expect(g.mesh.castShadow).toBe(true);
    s.dispose();
  });

  it("a stand-in's screen shows in the CAD look, and both its faces are freed when the bench is built again", () => {
    // A display with no shape of its own is drawn as the stand-in screen.
    const s = stageWith(["ssd1306-oled-i2c"], {}, "3d", { look: "cad", items: (items) => items.map((i) => ({ ...i, shape: null, look: "screen" as const })) });
    const g = glassesOf(s)[0];
    expect(g.mesh.visible).toBe(true);
    expect(g.mesh.material).toBe(g.still);
    s.stage.update(new Map([[s.items[0].part.id, { kind: "oled", lines: ["Hello"] }]]));
    expect(g.mesh.material).toBe(g.flat);
    const still = vi.spyOn(g.still!, "dispose");
    const flat = vi.spyOn(g.flat!, "dispose");
    s.stage.build(s.items, (i) => ({ color: "#888888", label: i.part.name }));
    expect(still).toHaveBeenCalled();
    expect(flat).toHaveBeenCalled();
    s.dispose();
  });
});
