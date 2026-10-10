import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PresentationScene, PresentationView } from "../model/types";
import { Storyboard } from "./Storyboard";

const view: PresentationView = {
  camera: { position: [10, 20, 30], target: [0, 0, 0] },
  explosion: { amount: 0.7, mode: "materials" },
  grid: true,
  orbit: false,
};
const source: PresentationScene[] = [1, 2].map((n) => ({
  ...view,
  id: String(n),
  name: `Scene ${n}`,
  caption: "",
  duration: 5,
}));
afterEach(cleanup);
function fixture() {
  const changed = vi.fn();
  function Fixture() {
    const [scenes, setScenes] = useState(source);
    const [selected, setSelected] = useState<string | null>("1");
    return (
      <Storyboard
        scenes={scenes}
        selected={selected}
        select={(s) => setSelected(s.id)}
        capture={() => structuredClone(view)}
        onChange={(next) => {
          changed(next);
          setScenes(next);
        }}
        state="idle"
        busy={false}
        supported={true}
        onPlay={vi.fn()}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onStop={vi.fn()}
        onRecord={vi.fn()}
      />
    );
  }
  render(<Fixture />);
  return changed;
}
describe("storyboard editing", () => {
  it("commits metadata on blur with bounded duration and fallback name", () => {
    const changed = fixture();
    const name = screen.getByRole("textbox", { name: "Scene name" });
    fireEvent.change(name, { target: { value: "" } });
    fireEvent.blur(name);
    expect(name).toHaveValue("Scene 1");
    const caption = screen.getByRole("textbox", { name: "Scene caption" });
    fireEvent.change(caption, { target: { value: "Battery access" } });
    expect(changed).not.toHaveBeenCalled();
    fireEvent.blur(caption);
    expect(changed).toHaveBeenLastCalledWith([
      expect.objectContaining({ caption: "Battery access" }),
      source[1],
    ]);
    const duration = screen.getByRole("spinbutton", { name: "Scene duration" });
    fireEvent.change(duration, { target: { value: "100" } });
    fireEvent.blur(duration);
    expect(changed.mock.lastCall?.[0][0].duration).toBe(30);
  });
  it("reorders and deletes scenes without modifying the source", () => {
    const changed = fixture();
    fireEvent.click(screen.getByRole("button", { name: "Move Scene 1 down" }));
    expect(changed).toHaveBeenLastCalledWith([source[1], source[0]]);
    fireEvent.click(screen.getByRole("button", { name: "Delete Scene 2" }));
    expect(changed).toHaveBeenLastCalledWith([source[0]]);
    expect(source.map((s) => s.id)).toEqual(["1", "2"]);
  });
});

describe("caption presets and showcase shots", () => {
  it("inserts a preset caption into the selected scene", () => {
    const changed = fixture();
    const preset = screen.getByRole("combobox", { name: "Caption preset" });
    fireEvent.change(preset, { target: { value: "Power distribution" } });
    expect(changed).toHaveBeenLastCalledWith([
      expect.objectContaining({
        caption: expect.stringContaining("power flows"),
      }),
      source[1],
    ]);
    // The picker resets so the same preset can be re-inserted later.
    expect(preset).toHaveValue("");
  });

  it("appends auto-framed showcase shots and selects the first", () => {
    const changed = fixture();
    const select = vi.fn();
    const shots = source.map((scene, i) => ({ ...scene, id: `shot-${i}` }));
    function ShowcaseFixture() {
      const [scenes, setScenes] = useState(source);
      return (
        <Storyboard
          scenes={scenes}
          selected="1"
          select={(s) => select(s)}
          capture={() => structuredClone(view)}
          autoFrame={() => shots}
          onChange={(next) => {
            changed(next);
            setScenes(next);
          }}
          state="idle"
          busy={false}
          supported={true}
          onPlay={vi.fn()}
          onPause={vi.fn()}
          onResume={vi.fn()}
          onStop={vi.fn()}
          onRecord={vi.fn()}
        />
      );
    }
    cleanup();
    render(<ShowcaseFixture />);
    fireEvent.click(
      screen.getByRole("button", { name: /Add showcase shots/ }),
    );
    expect(changed).toHaveBeenLastCalledWith([...source, ...shots]);
    expect(select).toHaveBeenCalledWith(shots[0]);
  });
});
