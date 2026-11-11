// Vizio Lab and the maker's own parts (rulings R151): the companion checks a
// design with an older build that doesn't know own parts, so a design with one
// is never sent. With the Lab chosen the console says why and the scripted
// REPL runs; adding one while connected ends the session; a design without
// one connects as ever.

import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { addPart, addWire } from "../design/commands";
import type { Design } from "../design/types";
import { pi5Lidar } from "../examples/pi5Lidar";
import { LangProvider } from "../i18n/LangProvider";
import { CONSOLE } from "../i18n/console";
import { resetCustomParts, setDesignCustomParts } from "../parts/customRegistry";
import { SENSOR_ID, sensor, useLibrary } from "../parts/customTesting";
import ConsolePanel from "./ConsolePanel";
import { FakeSocket } from "./lab/fakeSocket";
import { LAB_PROTOCOL, LAB_VERSION } from "./lab/protocol";

vi.mock("./lab/Terminal", () => ({ default: (p: { label: string }) => <div role="group" aria-label={p.label} /> }));

const hello = { type: "hello", protocol: LAB_PROTOCOL, version: LAB_VERSION, arch: "arm64", family: "linux", boards: ["raspberry-pi-5"] };

beforeEach(() => {
  localStorage.clear();
  FakeSocket.all = [];
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCustomParts();
});

function Harness({ design, lang = "en" }: { design: Design; lang?: "en" | "zh" }) {
  setDesignCustomParts(design.customParts); // as useDesign does for the app
  return (
    <LangProvider initial={lang}>
      <ConsolePanel design={design} warnings={runChecks(design, lang)} lang={lang} open preferredBoard={null} onVisuals={() => {}} />
    </LangProvider>
  );
}

/** The LiDAR example with the maker's own sensor placed beside it. */
function withOwnPart(d: Design = pi5Lidar()): Design {
  useLibrary(sensor());
  return addPart(d, SENSOR_ID, { x: 600, y: 0 }).design;
}

describe("Vizio Lab with the maker's own parts", () => {
  it("chosen, with an own part in the design: nothing is sent, the line says why, the scripted REPL runs", async () => {
    render(<Harness design={withOwnPart()} />);
    expect(await screen.findByText(CONSOLE.en.lab.ownParts)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lab" })).toHaveAttribute("aria-pressed", "true");
    await new Promise((r) => setTimeout(r, 50));
    expect(FakeSocket.all).toEqual([]);
    const input = screen.getByLabelText("Console input");
    await userEvent.type(input, "print(1){Enter}");
    expect(within(screen.getByRole("log")).getAllByText("1").length).toBeGreaterThan(0);
  });

  it("says it in Chinese too", async () => {
    render(<Harness design={withOwnPart()} lang="zh" />);
    expect(await screen.findByText(CONSOLE.zh.lab.ownParts)).toBeInTheDocument();
  });

  it("connected, then an own part is added: the session ends and that design is never sent", async () => {
    const d0 = pi5Lidar();
    const { rerender } = render(<Harness design={d0} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    const s = FakeSocket.all[0];
    act(() => {
      s.open();
      s.receive(hello);
    });
    expect(await screen.findByRole("group", { name: "Vizio Lab terminal" })).toBeInTheDocument();
    const before = s.sent.length;
    rerender(<Harness design={withOwnPart(d0)} />);
    expect(await screen.findByText(CONSOLE.en.lab.ownParts)).toBeInTheDocument();
    expect(s.closed).toBe(true);
    await new Promise((r) => setTimeout(r, 600));
    const designs = s.sent.slice(before).map((x) => JSON.parse(x)).filter((m) => m.type === "design");
    expect(designs).toEqual([]);
    expect(FakeSocket.all).toHaveLength(1);
    expect(screen.getByLabelText("Console input")).toBeInTheDocument();
  });

  it("without an own part: it looks for the Lab as before", async () => {
    render(<Harness design={pi5Lidar()} />);
    expect(await screen.findByText("Looking for Vizio Lab…")).toBeInTheDocument();
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    expect(screen.queryByText(CONSOLE.en.lab.ownParts)).toBeNull();
  });

  it("an own part wired and ready has no simulation, and the console says so in the existing words", async () => {
    let d = withOwnPart();
    const pi = d.parts.find((p) => p.type === "raspberry-pi-5")!.id;
    const probe = d.parts.find((p) => p.type === SENSOR_ID)!.id;
    for (const [a, b] of [["p1", "pin1"], ["p2", "pin9"], ["p3", "pin11"]] as const)
      d = addWire(d, { part: probe, pin: a }, { part: pi, pin: b }).design;
    render(<Harness design={d} />);
    await screen.findByText(CONSOLE.en.lab.ownParts);
    const devices = screen.getByRole("list", { name: "Devices" });
    expect(within(devices).getByText("Soil probe").closest("li")).toHaveTextContent(CONSOLE.en.status.noModel);
  });
});
