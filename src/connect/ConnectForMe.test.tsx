import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { CONNECT } from "../i18n/connect";
import type { Lang } from "../i18n/lang";
import { LangProvider } from "../i18n/LangProvider";
import { strayEnglish } from "../i18n/testing";
import { ConnectForMe } from "./ConnectForMe";

function design(...types: string[]): { d: Design; ids: string[] } {
  let d = newDesign("test");
  const ids: string[] = [];
  types.forEach((type, i) => {
    const r = addPart(d, type, { x: i * 320, y: 0 });
    d = r.design;
    ids.push(r.partId!);
  });
  return { d, ids };
}

function show(d: Design, partId: string, lang: Lang = "en") {
  const onApply = vi.fn<(d: Design) => void>();
  const onSaid = vi.fn<(text: string) => void>();
  const current = { d };
  const view = (design: Design) => (
    <LangProvider initial={lang}>
      <ConnectForMe design={design} part={design.parts.find((p) => p.id === partId)!} getDesign={() => current.d} onApply={onApply} onSaid={onSaid} />
    </LangProvider>
  );
  const r = render(view(d));
  return {
    onApply,
    onSaid,
    /** The design changes under the card, as after any edit. */
    edit(next: Design) {
      current.d = next;
      r.rerender(view(next));
    },
    container: r.container,
  };
}

describe("Connect it for me, in a part's card", () => {
  it("shows the wires first and adds them all at once on Apply", async () => {
    const user = userEvent.setup();
    const { d, ids } = design("arduino-uno-r3", "hc-sr04");
    const { onApply, onSaid, container } = show(d, ids[1]);
    await user.click(screen.getByRole("button", { name: "Connect it for me" }));
    expect(onApply).not.toHaveBeenCalled();
    const plan = screen.getByRole("group", { name: "Connect it for me" });
    expect(within(plan).getByText("Vizio would add these 4 wires:")).toBeInTheDocument();
    expect(within(plan).getByText("VCC → Arduino Uno R3 · 5V")).toBeInTheDocument();
    expect(within(plan).getByText("Echo → Arduino Uno R3 · D4")).toBeInTheDocument();
    expect(container.querySelector("[data-connect-complete]")).not.toBeNull();
    await user.click(within(plan).getByRole("button", { name: "Add these 4 wires" }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const applied = onApply.mock.calls[0][0];
    expect(applied.wires).toHaveLength(4);
    expect(runChecks(applied)).toEqual([]);
    expect(onSaid).toHaveBeenCalledWith("Added 4 wires. Undo takes them all back at once.");
  });

  it("says what it leaves and why, in the check's own words", async () => {
    const user = userEvent.setup();
    const { d, ids } = design("esp32-devkitc", "hc-sr04");
    show(d, ids[1]);
    await user.click(screen.getByRole("button", { name: "Connect it for me" }));
    const plan = screen.getByRole("group", { name: "Connect it for me" });
    expect(within(plan).getByText("Left for you:")).toBeInTheDocument();
    expect(within(plan).getByText(/^Echo: HC-SR04 ultrasonic sensor's Echo sends 5 V into ESP32 DevKitC's/)).toBeInTheDocument();
    expect(within(plan).getByRole("button", { name: "Add these 3 wires" })).toBeInTheDocument();
  });

  it("tells a driver's motor supply from a board pin's job", async () => {
    const user = userEvent.setup();
    const { d, ids } = design("arduino-uno-r3", "a4988");
    show(d, ids[1]);
    await user.click(screen.getByRole("button", { name: "Connect it for me" }));
    expect(screen.getByText(/^VMOT: this is the supply for the motors, so it needs a battery or power supply that gives 8–35 V, not a board pin\./)).toBeInTheDocument();
  });

  it("changes nothing on Cancel", async () => {
    const user = userEvent.setup();
    const { d, ids } = design("arduino-uno-r3", "hc-sr04");
    const { onApply } = show(d, ids[1]);
    await user.click(screen.getByRole("button", { name: "Connect it for me" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Connect it for me" })).toBeInTheDocument();
  });

  it("drops a plan once the design has moved on", async () => {
    const user = userEvent.setup();
    const { d, ids } = design("arduino-uno-r3", "hc-sr04");
    const { onApply, edit } = show(d, ids[1]);
    await user.click(screen.getByRole("button", { name: "Connect it for me" }));
    edit(addWire(d, { part: ids[1], pin: "trig" }, { part: ids[0], pin: "d9" }).design);
    expect(screen.queryByRole("group", { name: "Connect it for me" })).toBeNull();
    expect(onApply).not.toHaveBeenCalled();
    // A new plan is for the new design: Trig is already wired, so three wires are left to add.
    await user.click(screen.getByRole("button", { name: "Connect it for me" }));
    expect(screen.getByText("Vizio would add these 3 wires:")).toBeInTheDocument();
  });

  it("asks which board when there are two", async () => {
    const user = userEvent.setup();
    const { d, ids } = design("arduino-uno-r3", "esp32-devkitc", "pir-hc-sr501");
    show(d, ids[2]);
    await user.click(screen.getByRole("button", { name: "Connect it for me" }));
    expect(screen.getByText(CONNECT.en.refused["which-board"])).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Connect it to"), ids[1]);
    expect(screen.getByText("OUT → ESP32 DevKitC · IO34")).toBeInTheDocument();
  });

  it("offers nothing for a part with nothing to wire", () => {
    const { d, ids } = design("arduino-uno-r3", "pi-camera-module-3");
    const { container } = show(d, ids[1]);
    expect(container.querySelector("[data-connect-for-me]")).toBeNull();
  });

  it("speaks Chinese with no English left in it", async () => {
    const user = userEvent.setup();
    const { d, ids } = design("esp32-devkitc", "aa-pack-4", "hc-sr04", "a4988", "tt-gear-motor", "joystick-ky023");
    for (const partId of ids.slice(2)) {
      const { container } = show(d, partId, "zh");
      await user.click(within(container).getByRole("button", { name: "帮我连接" }));
      const names = d.parts.map((p) => p.name);
      const text = (container.textContent ?? "").replace(/[A-Za-z0-9+−-]+ → /g, "");
      expect(strayEnglish(text, [...names, "Vizio", "ESP32", "DevKitC", "IO", "GPIO", "VMOT", "Echo", "Trig", "VCC", "GND", "VRx", "VRy", "SW", "STEP", "DIR", "RST", "SLP", "VDD", "M"]), text).toEqual([]);
    }
  });
});
