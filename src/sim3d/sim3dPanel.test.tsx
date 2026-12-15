// The 3D tab's panel in jsdom, which has neither WebGL nor a worker: the
// words it shows for a design without an arm, and for an arm, its physics
// state from a stand-in worker (the data attributes the browser test reads),
// its failure and retry, and the drawing's fallback.

import { act, fireEvent, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { obstacleCar } from "../examples/obstacleCar";
import { esp32BusArm } from "../examples/esp32BusArm";
import { esp32RobotArm } from "../examples/esp32RobotArm";
import { rdkX5Vision } from "../examples/rdkX5Vision";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { SIM3D } from "../i18n/sim3d";
import type { SimVisual } from "../sim/types";
import { ARM_JOINTS } from "./arm";
import type { FromPhysics, ToPhysics } from "./protocol";
import Sim3DPanel, { ROBOT_KEY, ROBOTS_KEY, SCENE_KEY } from "./Sim3DPanel";
import { pi5Humanoid } from "../examples/pi5Humanoid";
import { BENCH } from "../i18n/bench";

// jsdom draws nothing: no WebGL context (as a browser without it), and no warning that canvas isn't implemented.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A worker that answers "start" with an empty scene, and each "targets" with a frame whose joints are the targets. */
class FakeWorker {
  static made: FakeWorker[] = [];
  static fail = false;
  onmessage: ((e: MessageEvent<FromPhysics>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  sent: ToPhysics[] = [];
  terminated = false;
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: ToPhysics) {
    this.sent.push(m);
    const reply = (r: FromPhysics) => setTimeout(() => this.onmessage?.({ data: r } as MessageEvent<FromPhysics>), 0);
    if (m.type === "start") reply(FakeWorker.fail ? { type: "failed", message: "boom" } : { type: "ready", scene: { bodies: 1, geoms: [], meshes: [], joints: [], axes: [], jointBodies: [], movable: [false] } });
    if (m.type === "targets")
      reply({ type: "frame", time: 0, xpos: new Float32Array(3), xquat: new Float32Array([1, 0, 0, 0]), qpos: Float32Array.from(m.ctrl) });
  }
  terminate() {
    this.terminated = true;
  }
}

const panel = (design = rdkX5Vision(), visuals: ReadonlyMap<string, SimVisual> | null = null, lang: "en" | "zh" = "en") => (
  <Sim3DPanel design={design} visuals={visuals} lang={lang} active live />
);

describe("the 3D tab and the diagram (R193)", () => {
  it("marks the servo of a joint whose target just changed, and of a row the pointer is on; a selected servo marks its row", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    FakeWorker.made = [];
    const d = esp32BusArm();
    const servos = d.parts.filter((p) => p.type === "sts3215");
    const byId = (id: number) => servos.find((p) => (p.settings as { id?: number }).id === id)!;
    const marked = vi.fn();
    const ui = (visuals: ReadonlyMap<string, SimVisual> | null, selected: string | null = null) => (
      <Sim3DPanel design={d} visuals={visuals} lang="en" active live selectedPart={selected} onMarkParts={marked} />
    );
    const r = render(ui(null));
    await waitFor(() => expect(document.querySelector("[data-sim3d]")?.getAttribute("data-sim3d")).toBe("ready"));
    const rows = () => screen.getAllByRole("row");
    expect(rows()[0].getAttribute("data-joint-part")).toBe(byId(1).id);
    expect(rows()[0].getAttribute("data-moving")).toBeNull();
    // Servo 2 is told a new position: its row is marked, and its part goes to the diagram.
    r.rerender(ui(new Map<string, SimVisual>([[byId(2).id, { kind: "busServo", angle: (2600 * 360) / 4096, id: 2 }]])));
    await waitFor(() => expect(rows()[1].getAttribute("data-moving")).toBe("yes"));
    expect(rows()[0].getAttribute("data-moving")).toBeNull();
    expect(marked).toHaveBeenLastCalledWith([byId(2).id]);
    // A row under the pointer marks its part too.
    fireEvent.pointerEnter(rows()[4]);
    expect(marked).toHaveBeenLastCalledWith([byId(2).id, byId(5).id].sort());
    fireEvent.pointerLeave(rows()[4]);
    // The part selected in the diagram marks its joint's row.
    r.rerender(ui(null, byId(3).id));
    await waitFor(() => expect(rows()[2].className).toContain("is-pointed"));
    r.unmount();
    expect(marked).toHaveBeenLastCalledWith([]);
  });
});

describe("the 3D tab", () => {
  it("without an arm says what it needs, and on an Uno that its Serial Monitor can't move one; nothing heavy loads", () => {
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.made = [];
    render(panel(obstacleCar()));
    // A design with no arm opens on the bench (R165); the robot is a press away.
    expect(document.querySelector("[data-scene]")!.getAttribute("data-scene")).toBe("bench");
    fireEvent.click(screen.getByRole("button", { name: "Robot" }));
    expect(screen.getByRole("region", { name: "3D view" })).toHaveTextContent(SIM3D.en.needs);
    expect(screen.getByText(SIM3D.en.avrOnly)).toBeInTheDocument();
    expect(document.querySelector("[data-sim3d]")).toBeNull();
    expect(FakeWorker.made).toHaveLength(0);
  });

  it("without an arm offers the example that has one, where a design can be opened (R160)", async () => {
    const open = vi.fn();
    localStorage.setItem(SCENE_KEY, "robot");
    const r = render(<Sim3DPanel design={obstacleCar()} visuals={null} lang="en" active live onOpenArm={open} />);
    await userEvent.click(screen.getByRole("button", { name: "Open the Six-servo bus arm example" }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenLastCalledWith("esp32-bus-arm");
    // And the one with a servo for every joint of the humanoid (R163).
    await userEvent.click(screen.getByRole("button", { name: "Open the Twenty-servo humanoid example" }));
    expect(open).toHaveBeenLastCalledWith("pi5-humanoid");
    r.unmount();
    render(<Sim3DPanel design={obstacleCar("zh")} visuals={null} lang="zh" active live onOpenArm={open} />);
    expect(screen.getByRole("button", { name: "打开“六舵机总线机械臂”示例" })).toBeInTheDocument();
    cleanup();
    render(panel(obstacleCar()));
    expect(document.querySelector("[data-sim3d-open-arm]")).toBeNull();
  });

  it("an arm: the missing IDs, the commands, and the physics state on the root for tests", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    FakeWorker.made = [];
    const d = rdkX5Vision();
    const servo = d.parts.find((p) => p.type === "sts3215")!;
    const r = render(panel(d));
    expect(await screen.findByText(SIM3D.en.missing([2, 3, 4, 5, 6]))).toBeInTheDocument();
    expect(screen.getByText(/vizio\.bus_servo\(1\)\.move\(3000\)/)).toBeInTheDocument();
    const root = document.querySelector("[data-sim3d]")!;
    await waitFor(() => expect(root.getAttribute("data-sim3d")).toBe("ready"));
    // jsdom has no WebGL: the drawing says so, and the readout still follows the physics.
    expect(root.getAttribute("data-webgl")).toBe("no");
    expect(screen.getByText(SIM3D.en.noWebgl)).toBeInTheDocument();
    await waitFor(() => expect(root.getAttribute("data-joints")?.split(",")[0]).toBe("0.0000"));
    const worker = FakeWorker.made[0];
    expect(worker.sent.some((m) => m.type === "run" && m.on)).toBe(true);

    // The console turns ID 1 to 3000 steps (263.7°): the target, and so the joints, follow.
    await new Promise((res) => setTimeout(res, 120));
    r.rerender(panel(d, new Map<string, SimVisual>([[servo.id, { kind: "busServo", angle: (3000 * 360) / 4096, id: 1 }]])));
    await waitFor(() => expect(Number(root.getAttribute("data-joints")!.split(",")[0])).toBeCloseTo(1.4604, 3));
    expect(screen.getByRole("row", { name: /Shoulder pan/ })).toHaveTextContent("84°");

    await userEvent.click(screen.getByRole("button", { name: SIM3D.en.reset }));
    expect(worker.sent.at(-1)).toEqual({ type: "reset" });
    r.unmount();
    expect(worker.terminated).toBe(true);
  });

  it("the time controls and the joint sliders (R164): what each sends the physics, and the held note", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    FakeWorker.made = [];
    render(panel(rdkX5Vision()));
    const root = await waitFor(() => {
      const el = document.querySelector("[data-sim3d]")!;
      expect(el.getAttribute("data-sim3d")).toBe("ready");
      return el;
    });
    const worker = FakeWorker.made[0];
    const last = (type: ToPhysics["type"]) => worker.sent.filter((m) => m.type === type).at(-1);
    // On start: real time, nothing held, no contacts asked for.
    expect(last("speed")).toEqual({ type: "speed", factor: 1 });
    expect(last("hold")).toEqual({ type: "hold", ctrl: [] });
    expect(last("show")).toEqual({ type: "show", contacts: false });

    // Step waits for a pause; Pause holds the physics, Step moves it on a frame, Play runs it again.
    const step = screen.getByRole("button", { name: "Step" });
    expect(step).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(last("run")).toEqual({ type: "run", on: false });
    expect(root.getAttribute("data-paused")).toBe("yes");
    await userEvent.click(step);
    expect(last("step")).toEqual({ type: "step" });
    const play = screen.getByRole("button", { name: "Play" });
    expect(play).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(play);
    expect(last("run")).toEqual({ type: "run", on: true });

    await userEvent.selectOptions(screen.getByLabelText("Speed"), "0.25");
    expect(last("speed")).toEqual({ type: "speed", factor: 0.25 });
    expect(screen.getByRole("option", { name: "1× (real time)" })).toBeInTheDocument();

    // A slider a joint, within the joint's own range in whole degrees.
    const elbow = screen.getByRole("slider", { name: "Set Elbow by hand" });
    expect(Number(elbow.getAttribute("min"))).toBeGreaterThanOrEqual((ARM_JOINTS[2].range[0] * 180) / Math.PI);
    expect(Number(elbow.getAttribute("max"))).toBeLessThanOrEqual((ARM_JOINTS[2].range[1] * 180) / Math.PI);
    fireEvent.change(elbow, { target: { value: "45" } });
    await waitFor(() => expect(last("hold")).toEqual({ type: "hold", ctrl: [null, null, Math.PI / 4, null, null, null] }));
    expect(root.getAttribute("data-held")).toBe("1");
    expect(screen.getByText(/1 joint is set by hand here/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("slider", { name: "Set Shoulder pan by hand" }), { target: { value: "-30" } });
    await waitFor(() => expect(root.getAttribute("data-held")).toBe("2"));
    expect(screen.getByText(/2 joints are set by hand here/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Follow the servos again" }));
    await waitFor(() => expect(last("hold")).toEqual({ type: "hold", ctrl: [] }));
    expect(root.getAttribute("data-held")).toBe("0");
    expect(screen.queryByText(/set by hand here/)).toBeNull();
    // Without WebGL there is nothing to grab or restyle.
    expect(screen.queryByRole("button", { name: "Grab" })).toBeNull();
    expect(screen.queryByText("View options")).toBeNull();
  });

  it("the controls speak Chinese (R164)", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    FakeWorker.made = [];
    render(panel(rdkX5Vision("zh"), null, "zh"));
    await waitFor(() => expect(document.querySelector("[data-sim3d]")!.getAttribute("data-sim3d")).toBe("ready"));
    await userEvent.click(screen.getByRole("button", { name: "暂停" }));
    expect(screen.getByRole("button", { name: "继续" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "单步" })).toBeEnabled();
    fireEvent.change(screen.getAllByRole("slider")[0], { target: { value: "10" } });
    expect(await screen.findByText(/这里有 1 个关节是手动设置的/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新跟随舵机" })).toBeInTheDocument();
  });

  it("while it loads it says how much has arrived, in both languages, and the bar goes when it is ready", async () => {
    // A worker that never answers by itself: the test sends what a loading worker would.
    class SlowWorker extends FakeWorker {
      postMessage(m: ToPhysics) {
        this.sent.push(m);
      }
    }
    for (const lang of ["en", "zh"] as const) {
      vi.stubGlobal("Worker", SlowWorker);
      vi.stubGlobal("WebAssembly", {});
      FakeWorker.made = [];
      render(panel(rdkX5Vision(), null, lang));
      const status = await screen.findByRole("status");
      const say = (r: FromPhysics) => act(() => FakeWorker.made[0].onmessage?.({ data: r } as MessageEvent<FromPhysics>));
      // Before the worker has said anything the bar has no end.
      expect(status).toHaveTextContent(SIM3D[lang].loading);
      expect(status.querySelector("progress")!.hasAttribute("value")).toBe(false);
      say({ type: "progress", done: 3, total: 12 });
      expect(status.querySelector("progress")).toHaveAttribute("value", "3");
      expect(status.querySelector("progress")).toHaveAttribute("max", "12");
      expect(status).toHaveTextContent(SIM3D[lang].loadingFiles(3, 12));
      if (lang === "zh") expect(strayEnglish(status.textContent!)).toEqual([]);
      say({ type: "ready", scene: { bodies: 1, geoms: [], meshes: [], joints: [], axes: [], jointBodies: [], movable: [false] } });
      await waitFor(() => expect(document.querySelector("[data-sim3d]")!.getAttribute("data-sim3d")).toBe("ready"));
      expect(document.querySelector("[data-sim3d-loading]")).toBeNull();
      cleanup();
    }
  });

  it("a physics that fails offers a retry, which starts a fresh worker", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = true;
    FakeWorker.made = [];
    render(panel());
    expect(await screen.findByText(SIM3D.en.failed)).toBeInTheDocument();
    FakeWorker.fail = false;
    await userEvent.click(screen.getByRole("button", { name: SIM3D.en.retry }));
    await waitFor(() => expect(document.querySelector("[data-sim3d]")!.getAttribute("data-sim3d")).toBe("ready"));
    expect(FakeWorker.made).toHaveLength(2);
    expect(FakeWorker.made[0].terminated).toBe(true);
  });

  it("with no worker at all it fails plainly rather than staying blank", async () => {
    vi.stubGlobal("Worker", undefined);
    render(panel());
    expect(await screen.findByText(SIM3D.en.failed)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: SIM3D.en.retry })).toBeInTheDocument();
  });

  it("opens each design on its own robot (R167): an arm on the arm, the twenty-servo humanoid on the Asimov 1 (R171), and the old one-for-all choice is dropped", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    FakeWorker.made = [];
    // A browser that had picked the humanoid for every design, as R162 kept it.
    localStorage.setItem(ROBOT_KEY, "asimov-1");
    render(panel(esp32RobotArm()));
    await waitFor(() => expect(FakeWorker.made).toHaveLength(1));
    expect(FakeWorker.made[0].sent[0]).toEqual({ type: "start", robot: "so-arm100" });
    expect(localStorage.getItem(ROBOT_KEY)).toBeNull();
    cleanup();
    render(panel(pi5Humanoid()));
    await waitFor(() => expect(FakeWorker.made).toHaveLength(2));
    expect(FakeWorker.made[1].sent[0]).toEqual({ type: "start", robot: "asimov-1" });
  });

  it("picks the Comau: the old worker ends, a new one loads its model, the readout names axes, and the choice is remembered", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    FakeWorker.made = [];
    localStorage.clear();
    const design = esp32BusArm();
    const first = render(panel(design));
    await waitFor(() => expect(document.querySelector("[data-sim3d]")?.getAttribute("data-sim3d")).toBe("ready"));
    expect(FakeWorker.made[0].sent[0]).toEqual({ type: "start", robot: "so-arm100" });
    expect(screen.getByRole("row", { name: /Shoulder pan/ })).toBeInTheDocument();
    expect(document.querySelector("[data-comau-note]")).toBeNull();

    fireEvent.change(screen.getByLabelText("Robot"), { target: { value: "comau-n220" } });
    await waitFor(() => expect(FakeWorker.made).toHaveLength(2));
    expect(FakeWorker.made[0].terminated).toBe(true);
    expect(FakeWorker.made[1].sent[0]).toEqual({ type: "start", robot: "comau-n220" });
    await waitFor(() => expect(document.querySelector("[data-sim3d]")?.getAttribute("data-sim3d")).toBe("ready"));
    expect(document.querySelector("[data-sim3d]")).toHaveAttribute("data-robot", "comau-n220");
    for (let n = 1; n <= 6; n++) expect(screen.getByRole("row", { name: new RegExp(`Axis ${n}`) })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Shoulder pan/ })).toBeNull();
    expect(screen.getByText(SIM3D.en.comauNote)).toBeInTheDocument();
    expect(screen.getByText(SIM3D.en.comauCredit)).toBeInTheDocument();
    expect(SIM3D.en.comauCredit).toMatch(/Comau.*CC BY 4\.0.*simplified/);
    // With every servo at its middle, every axis is told to go to its zero.
    const targets = FakeWorker.made[1].sent.filter((m) => m.type === "targets").at(-1);
    expect(targets).toEqual({ type: "targets", ctrl: [0, 0, 0, 0, 0, 0] });

    // The choice is this device's and this design's (R167): the next visit to it starts with it.
    expect(JSON.parse(localStorage.getItem(ROBOTS_KEY)!)).toEqual({ [design.id]: "comau-n220" });
    first.unmount();
    render(panel(design));
    await waitFor(() => expect(FakeWorker.made).toHaveLength(3));
    expect(FakeWorker.made[2].sent[0]).toEqual({ type: "start", robot: "comau-n220" });
    // Another design keeps its own default: an arm opens on the arm.
    cleanup();
    render(panel(esp32BusArm()));
    await waitFor(() => expect(FakeWorker.made).toHaveLength(4));
    expect(FakeWorker.made[3].sent[0]).toEqual({ type: "start", robot: "so-arm100" });
    // A value that isn't a robot is ignored.
    cleanup();
    localStorage.setItem(ROBOTS_KEY, JSON.stringify({ [design.id]: "constructor" }));
    render(panel(design));
    await waitFor(() => expect(FakeWorker.made).toHaveLength(5));
    expect(FakeWorker.made[4].sent[0]).toEqual({ type: "start", robot: "so-arm100" });
    localStorage.clear();
  });

  it("an arm of hobby servos (R161): its note, the joints no servo is, the Serial Monitor's line, in both languages", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    localStorage.clear();
    const d = esp32RobotArm();
    const base = d.parts.find((p) => p.type === "sg90")!;
    render(panel(d, new Map<string, SimVisual>([[base.id, { kind: "servo", angle: 150 }]])));
    await waitFor(() => expect(document.querySelector("[data-sim3d]")?.getAttribute("data-sim3d")).toBe("ready"));
    expect(screen.getByText(SIM3D.en.hobbyNote)).toBeInTheDocument();
    expect(screen.getByText("No servo in this design is joints 4 and 5, so those joints stay at the middle.")).toBeInTheDocument();
    expect(screen.getByText("servo1 150")).toBeInTheDocument();
    // 150° of horn is 60° past the pan's middle, which is its zero.
    await waitFor(() => expect(Number(document.querySelector("[data-sim3d]")!.getAttribute("data-joints")!.split(",")[0])).toBeCloseTo(Math.PI / 3, 3));
    cleanup();
    render(panel(esp32RobotArm("zh"), null, "zh"));
    await waitFor(() => expect(document.querySelector("[data-hobby-note]")).not.toBeNull());
    const texts: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) texts.push(walk.currentNode.textContent ?? "");
    expect(strayEnglish(texts.join(" "), [...PART_TEXT_NAMES, "Vizio", "servo1"])).toEqual([]);
  });

  it("each of the robots (R162, R168): its own worker, readout, note and credit, in both languages", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    for (const lang of ["en", "zh"] as const) {
      FakeWorker.made = [];
      localStorage.clear();
      render(panel(esp32BusArm(lang), null, lang));
      await waitFor(() => expect(document.querySelector("[data-sim3d]")?.getAttribute("data-sim3d")).toBe("ready"));
      const m = SIM3D[lang];
      const picker = document.querySelector<HTMLSelectElement>("[data-sim3d-robot]")!;
      expect([...picker.options].map((o) => o.value)).toEqual(["so-arm100", "so-101", "low-cost-arm", "unitree-go2", "comau-n220", "franka-fr3", "fanuc-crx10ia", "comau-s18", "asimov-1", "deep-lite3", "deep-x30", "deep-m20", "franka-fr3-duo", "fanuc-crx5ia", "fanuc-crx20ial", "agibot-g2"]);
      const cases = [
        ["so-101", 6, m.so101Note, m.so101Credit, /MuJoCo Menagerie/],
        ["low-cost-arm", 6, m.lowCostNote, m.lowCostCredit, /MuJoCo Menagerie/],
        ["unitree-go2", 12, m.go2Note, m.go2Credit, /MuJoCo Menagerie/],
        ["franka-fr3", 7, m.simreadyArmNote(m.robots["franka-fr3"], 7), m.fr3Credit, /SimReady.*CC BY 4\.0/],
        ["fanuc-crx10ia", 6, m.simreadyArmNote(m.robots["fanuc-crx10ia"], 6), m.crxCredit, /SimReady.*Apache-2\.0/],
        ["comau-s18", 6, m.simreadyArmNote(m.robots["comau-s18"], 6), m.s18Credit, /SimReady.*CC BY 4\.0/],
        ["asimov-1", 25, m.asimovNote, m.asimovCredit, /SimReady.*CC BY 4\.0/],
        // R172: the dogs, the Duo, two more CRX sizes and the G2.
        ["deep-lite3", 12, m.dogNote(m.robots["deep-lite3"], 12, false), m.deepCredit("Lite3"), /SimReady.*CC BY 4\.0/],
        ["deep-x30", 12, m.dogNote(m.robots["deep-x30"], 12, false), m.deepCredit("X30"), /SimReady.*CC BY 4\.0/],
        ["deep-m20", 16, m.dogNote(m.robots["deep-m20"], 16, true), m.deepCredit("M20"), /SimReady.*CC BY 4\.0/],
        ["franka-fr3-duo", 14, m.simreadyArmNote(m.robots["franka-fr3-duo"], 14), m.duoCredit, /SimReady.*CC BY 4\.0/],
        ["fanuc-crx5ia", 6, m.simreadyArmNote(m.robots["fanuc-crx5ia"], 6), m.crxOtherCredit("CRX-5iA"), /SimReady.*Apache-2\.0/],
        ["fanuc-crx20ial", 6, m.simreadyArmNote(m.robots["fanuc-crx20ial"], 6), m.crxOtherCredit("CRX-20iA/L"), /SimReady.*Apache-2\.0/],
        ["agibot-g2", 24, m.g2Note, m.g2Credit, /SimReady.*Apache-2\.0/],
      ] as const;
      for (const [id, rows, note, credit, source] of cases) {
        fireEvent.change(picker, { target: { value: id } });
        await waitFor(() => expect(FakeWorker.made.at(-1)!.sent[0]).toEqual({ type: "start", robot: id }));
        await waitFor(() => expect(document.querySelector("[data-sim3d]")).toHaveAttribute("data-robot", id));
        expect(screen.getAllByRole("row")).toHaveLength(rows);
        expect(screen.getByText(note)).toBeInTheDocument();
        expect(screen.getByText(credit)).toBeInTheDocument();
        expect(credit).toMatch(source);
        // The design's six servos at their middle: a target for every joint of the robot.
        await waitFor(() => expect(FakeWorker.made.at(-1)!.sent.filter((x) => x.type === "targets").at(-1)).toMatchObject({ ctrl: { length: rows } }));
        if (lang === "zh") {
          const texts: string[] = [];
          const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) texts.push(walk.currentNode.textContent ?? "");
          expect(strayEnglish(texts.join(" "), [...PART_TEXT_NAMES, "Vizio", "servo"]), id).toEqual([]);
        }
      }
      // The Asimov 1's missing joints are named by ID.
      fireEvent.change(picker, { target: { value: "asimov-1" } });
      await waitFor(() => expect(screen.getByText(m.missing([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]))).toBeInTheDocument());
      expect(screen.getByRole("row", { name: new RegExp(m.asimovJoints[24]) })).toBeInTheDocument();
      cleanup();
    }
    localStorage.clear();
  });

  it("speaks Chinese throughout", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("WebAssembly", {});
    FakeWorker.fail = false;
    render(panel(rdkX5Vision("zh"), null, "zh"));
    await waitFor(() => expect(document.querySelector("[data-sim3d]")?.getAttribute("data-sim3d")).toBe("ready"));
    await act(async () => {});
    const extra = [...PART_TEXT_NAMES, "Vizio"];
    // Every text node a space apart: the robot picker's two options are two names, not one word.
    const words = () => {
      const out: string[] = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) out.push(walk.currentNode.textContent ?? "");
      return out.join(" ");
    };
    expect(strayEnglish(words(), extra)).toEqual([]);
    // The Comau's note and credit too.
    fireEvent.change(document.querySelector("[data-sim3d-robot]")!, { target: { value: "comau-n220" } });
    await waitFor(() => expect(document.querySelector("[data-comau-note]")).not.toBeNull());
    expect(strayEnglish(words(), extra)).toEqual([]);
    cleanup();
    localStorage.clear();
    render(panel(obstacleCar("zh"), null, "zh"));
    // The bench first (R165), then the robot's empty state.
    await waitFor(() => expect(document.querySelector("[data-bench]")).not.toBeNull());
    expect(strayEnglish(words(), [...extra, "STL"])).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "机器人" }));
    expect(strayEnglish(words(), extra)).toEqual([]);
  });

  it("the bench (R165): a design with no arm opens on it; it says what is lit, and the choice of scene is remembered", async () => {
    const car = obstacleCar();
    const uno = car.parts.find((p) => p.type === "arduino-uno-r3")!.id;
    const visuals = new Map<string, SimVisual>([[uno, { kind: "board", pins: { d13: { kind: "out", level: 1 } } }]]);
    const r = render(panel(car, visuals));
    const bench = await waitFor(() => {
      const el = document.querySelector("[data-bench]");
      if (!el) throw new Error("no bench yet");
      return el;
    });
    expect(bench.getAttribute("data-bench")).toBe("no-webgl");
    // L follows D13 and ON the power while the board runs; nothing is lit while the console isn't running.
    expect(bench.getAttribute("data-lit")).toBe(`${uno}:l ${uno}:on`);
    expect(screen.getByText(BENCH.en.live)).toBeInTheDocument();
    r.rerender(panel(car, null));
    expect(document.querySelector("[data-bench]")!.getAttribute("data-lit")).toBe("");
    expect(screen.getByText(BENCH.en.idle)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Robot" }));
    expect(localStorage.getItem(SCENE_KEY)).toBe("robot");
    expect(document.querySelector("[data-bench]")).toBeNull();
  });

  it("the case (R165): the Uno's outside size, what the lid leaves out and why, and the downloads", async () => {
    render(panel(obstacleCar()));
    await waitFor(() => expect(document.querySelector("[data-bench-size]")).not.toBeNull());
    expect(screen.getByRole("heading", { name: BENCH.en.caseTitle })).toBeInTheDocument();
    expect(document.querySelector("[data-bench-size]")!.textContent).toMatch(/^Outside: [\d.]+ × [\d.]+ × [\d.]+ mm, lid included\.$/);
    expect(screen.getByText("No light pipe over RX: it would crowd the one beside it.")).toBeInTheDocument();
    for (const which of ["base", "lid", "pipes"]) expect(document.querySelector(`[data-bench-download="${which}"]`)).not.toBeNull();
    // More room for wires makes a taller case.
    const before = document.querySelector("[data-bench-size]")!.textContent!;
    fireEvent.change(screen.getByLabelText(BENCH.en.wireRoom), { target: { value: "30" } });
    expect(document.querySelector("[data-bench-size]")!.textContent).not.toBe(before);
  });

  it("the case for a design whose boards have no body names the boards that do", async () => {
    render(panel(rdkX5Vision()));
    fireEvent.click(screen.getByRole("button", { name: "Bench" }));
    await waitFor(() => expect(screen.getByText(/^A case can be made for these boards only: Arduino Uno R3/)).toBeInTheDocument());
  });
});
