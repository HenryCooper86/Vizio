// The pin setup dialog's way to the real board: a request opens the serial
// monitor in the Console tab, on the board it names.

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { addPart } from "../design/commands";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { LangProvider } from "../i18n/LangProvider";
import { SERIAL } from "../i18n/serial";
import ConsolePanel from "./ConsolePanel";
import { FakeSocket } from "./lab/fakeSocket";

vi.mock("./lab/Terminal", () => ({ default: (p: { label: string }) => <div role="group" aria-label={p.label} /> }));

beforeEach(() => {
  localStorage.clear();
  FakeSocket.all = [];
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Harness({ design, request }: { design: Design; request: { boardId: string; n: number } | null }) {
  return (
    <LangProvider initial="en">
      <ConsolePanel design={design} warnings={runChecks(design, "en")} lang="en" open preferredBoard={null} onVisuals={() => {}} realBoardRequest={request} />
    </LangProvider>
  );
}

describe("opening the real board from elsewhere", () => {
  it("shows the serial monitor and picks the named board", async () => {
    // An Uno first, so the Pico is not the console's own first choice.
    const pico = EXAMPLES.find((e) => e.id === "pico-weather-station")!.build("en");
    const d: Design = { ...pico, parts: [] };
    const both: Design = { ...addPart(d, "arduino-uno-r3", { x: -400, y: 0 }).design, wires: pico.wires, cables: pico.cables };
    both.parts.push(...pico.parts);
    const picoId = pico.parts.find((p) => p.type === "pi-pico-2")!.id;
    const view = render(<Harness design={both} request={null} />);
    const pick = await screen.findByRole("combobox", { name: "Board" });
    expect(pick).not.toHaveValue(picoId);
    expect(screen.queryByText(SERIAL.en.unsupported)).toBeNull();
    view.rerender(<Harness design={both} request={{ boardId: picoId, n: 1 }} />);
    // jsdom has no Web Serial: the monitor says so, in the shell's place.
    expect(await screen.findByText(SERIAL.en.unsupported)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Board" })).toHaveValue(picoId));
  });
});
