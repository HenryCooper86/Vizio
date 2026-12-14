// The Picture view in the editor, editing in it, and its exports (R182, R186).

import { readFileSync } from "node:fs";
import { createRef } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { runChecks } from "../checks";
import { deleteWire, placeInPicture } from "../design/commands";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { obstacleCar } from "../examples/obstacleCar";
import { LangProvider } from "../i18n/LangProvider";
import { PICTURE } from "../i18n/picture";
import { encodeShare } from "../share/share";
import type { DiagramControls, DiagramProps } from "../ui/Diagram";
import { DARK, LIGHT, STUDIO } from "../ui/palette";
import { ThemeProvider } from "../ui/ThemeProvider";
import { pictureSvg } from "./export";
import { pictureModel, pictureSpots } from "./model";
import PictureView from "./PictureView";

const okStore = { saveDesign: () => ({ ok: true as const }) };
const noHash = { getHash: () => "", clearHash: () => {} };

beforeEach(() => localStorage.clear());

describe("the Picture exports", () => {
  it("are light: white paper and the light palette, whatever the screen's theme", () => {
    localStorage.setItem("vizio-maker-v1:theme", "dark");
    const svg = pictureSvg(obstacleCar());
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('fill="#FFFFFF"');
    expect(svg).toContain(LIGHT.text);
    expect(svg).not.toContain(DARK.canvas);
    expect(svg).not.toContain(STUDIO.canvas);
  });

  it("carry the board artwork's credit and the note, in the chosen language", () => {
    const car = obstacleCar();
    const p = pictureModel(car);
    expect(p.art.length).toBeGreaterThan(0);
    const en = pictureSvg(car, "en");
    expect(en).toContain("CC BY-SA");
    expect(en).toContain("Board artwork");
    const zh = pictureSvg(obstacleCar("zh"), "zh");
    expect(zh).toContain("电路板图样");
  });

  it("have none of the editor's marks", () => {
    const svg = pictureSvg(obstacleCar());
    for (const mark of ["data-pin=", "data-part=", "data-wire=", "tabindex", 'role="button"', "data-hit"]) expect(svg.toLowerCase()).not.toContain(mark);
    expect(svg).not.toContain("NaN");
  });

  it("are laid out as the maker left the picture", () => {
    const car = obstacleCar();
    const moved = placeInPicture(car, pictureSpots(car, "en").set(car.parts[0].id, { x: -400, y: 0, turn: 1 }));
    expect(pictureSvg(moved)).toContain("translate(-400 0) rotate(90)");
  });

  it("draw an empty design as a note", () => {
    const empty = { ...obstacleCar(), parts: [], wires: [], cables: [] };
    expect(pictureSvg(empty)).toContain(PICTURE.en.empty.split(".")[0]);
  });
});

type CanvasProps = Omit<DiagramProps, "controls">;
const canvasProps = (design: Design, over: Partial<CanvasProps> = {}): CanvasProps => ({
  design, warnings: [], selection: null, highlight: null, readOnly: false,
  onSelect: vi.fn(), onPreview: vi.fn(), onCommit: vi.fn(), onApply: vi.fn(), ...over,
});
const ptr = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1, button: 0 });

describe("the Picture view", () => {
  it("answers the diagram's controls: zoom, fit and a part's focus", () => {
    const controls = createRef<DiagramControls>();
    const zooms: number[] = [];
    const car = obstacleCar();
    render(
      <ThemeProvider>
        <PictureView {...canvasProps(car)} controls={controls} onZoomChange={(z) => zooms.push(z)} />
      </ThemeProvider>,
    );
    const root = document.querySelector("[data-picture]")!;
    expect(screen.getByRole("group", { name: PICTURE.en.label(car.parts.length, car.wires.length) })).toBe(root.querySelector("svg[data-canvas]"));
    expect(Number(root.getAttribute("data-picture-parts"))).toBe(car.parts.length);
    const g = () => root.querySelector("[data-viewport]")!.getAttribute("transform");
    const before = g();
    act(() => controls.current!.zoomIn());
    expect(g()).not.toBe(before);
    expect(zooms.length).toBeGreaterThan(0);
    act(() => controls.current!.resetZoom());
    expect(zooms.at(-1)).toBeCloseTo(1);
    act(() => controls.current!.focusPart(car.parts[0].id));
    act(() => controls.current!.focusPart(null));
    act(() => controls.current!.fit());
    expect(screen.getByText(PICTURE.en.note.scale)).toBeInTheDocument();
    expect(screen.getByText(PICTURE.en.short)).toBeInTheDocument();
  });

  it("draws on screen in the theme's colours", () => {
    localStorage.setItem("vizio-maker-v1:theme", "dark");
    render(
      <ThemeProvider>
        <PictureView {...canvasProps(obstacleCar())} />
      </ThemeProvider>,
    );
    expect(document.querySelector("[data-picture]")!.innerHTML).toContain(DARK.text);
  });

  it("marks what a warning is about, and what is ready, as the diagram does", () => {
    const car = obstacleCar();
    const broken = deleteWire(car, car.wires.find((w) => [w.a, w.b].some((e) => e.pin === "gnd"))!.id);
    const warnings = runChecks(broken);
    expect(warnings.length).toBeGreaterThan(0);
    const { container, rerender } = render(<PictureView {...canvasProps(broken, { warnings })} />);
    const marked = [...container.querySelectorAll("[data-picture-part][data-warning]")].map((e) => e.getAttribute("data-picture-part"));
    expect(new Set(marked)).toEqual(new Set(warnings.flatMap((w) => w.parts)));
    rerender(<PictureView {...canvasProps(car)} />);
    expect(container.querySelector("[data-picture-part][data-warning]")).toBeNull();
    expect(container.querySelectorAll("[data-picture-ready]").length).toBe(car.parts.length);
  });
});

describe("editing in the picture (R186)", () => {
  const open = async (design = obstacleCar()) => {
    const view = render(
      <LangProvider initial="en">
        <App initial={design} {...noHash} store={okStore} />
      </LangProvider>,
    );
    fireEvent.click(view.container.querySelector("[data-picture-btn]")!);
    await waitFor(() => expect(document.querySelector("[data-picture-part]")).not.toBeNull());
    const c = view.container;
    const idOf = (type: string) => design.parts.find((p) => p.type === type)!.id;
    return {
      c, design, idOf,
      svg: c.querySelector("svg[data-canvas]") as SVGSVGElement,
      pin: (part: string, pin: string) => c.querySelector(`[data-pin="${part}:${pin}"]`) as SVGGElement,
      body: (id: string) => c.querySelector(`[data-picture-part="${id}"] > rect[fill="transparent"]`) as SVGRectElement,
      wires: () => c.querySelectorAll("[data-picture-wire]").length,
      art: (id: string) => c.querySelector(`[data-picture-part="${id}"] > g[transform]`)!.getAttribute("transform")!,
      undo: () => fireEvent.click(screen.getByRole("button", { name: "Undo" })),
    };
  };

  it("draws a wire from pin to pin, selects it, and takes it back with one undo", async () => {
    const t = await open();
    const before = t.wires();
    const [uno, driver] = [t.idOf("arduino-uno-r3"), t.idOf("l298n")];
    fireEvent.pointerDown(t.pin(uno, "d3").querySelector("circle")!, ptr(10, 10));
    fireEvent.pointerMove(t.svg, ptr(60, 60));
    expect(t.c.querySelector("[data-draft]")).not.toBeNull();
    // Every pin of every part is named while a wire is on its way.
    expect(t.pin(uno, "a5").textContent).toContain("A5");
    fireEvent.pointerMove(t.pin(driver, "5v"), ptr(90, 90));
    expect(t.pin(driver, "5v")).toHaveAttribute("data-target", "true");
    fireEvent.pointerUp(t.pin(driver, "5v"), ptr(90, 90));
    expect(t.wires()).toBe(before + 1);
    expect(t.c.querySelectorAll("[data-picture-wire][data-selected]")).toHaveLength(1);
    t.undo();
    expect(t.wires()).toBe(before);
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  it("wires from the keyboard, as the diagram does", async () => {
    const t = await open();
    const before = t.wires();
    const press = (el: SVGGElement) => {
      act(() => el.focus());
      fireEvent.keyDown(el, { key: "Enter" });
    };
    press(t.pin(t.idOf("arduino-uno-r3"), "d3"));
    press(t.pin(t.idOf("l298n"), "5v"));
    expect(t.wires()).toBe(before + 1);
  });

  it("deletes the selected wire with the Delete key", async () => {
    const t = await open();
    const before = t.wires();
    fireEvent.pointerDown(t.c.querySelector("[data-wire] [data-hit]")!, ptr(5, 5));
    fireEvent.keyDown(window, { key: "Delete" });
    expect(t.wires()).toBe(before - 1);
  });

  it("moves one part and nothing else, in one undo step, and leaves the diagram alone", async () => {
    const t = await open();
    const ids = t.design.parts.map((p) => p.id);
    const before = ids.map(t.art);
    const uno = t.idOf("arduino-uno-r3");
    fireEvent.pointerDown(t.body(uno), ptr(100, 100));
    fireEvent.pointerMove(t.svg, ptr(160, 130));
    fireEvent.pointerMove(t.svg, ptr(300, 220));
    fireEvent.pointerUp(t.svg, ptr(300, 220));
    ids.forEach((id, i) => (id === uno ? expect(t.art(id)).not.toBe(before[i]) : expect(t.art(id)).toBe(before[i])));
    const tidy = screen.getByRole("button", { name: PICTURE.en.tidy });
    expect(tidy).toBeEnabled();
    t.undo();
    expect(ids.map(t.art)).toEqual(before);
    expect(tidy).toBeDisabled();
    // The diagram never moved.
    fireEvent.click(t.c.querySelector("[data-picture-btn]")!);
    const part = t.design.parts.find((p) => p.id === uno)!;
    expect(t.c.querySelector(`[data-part="${uno}"]`)).toHaveAttribute("transform", `translate(${part.x} ${part.y})`);
  });

  it("turns the selected part, nudges it with Shift and an arrow, and tidies up again", async () => {
    const t = await open();
    const uno = t.idOf("arduino-uno-r3");
    const turn = screen.getByRole("button", { name: PICTURE.en.turn });
    expect(turn).toBeDisabled();
    const start = t.art(uno);
    fireEvent.pointerDown(t.body(uno), ptr(100, 100));
    fireEvent.pointerUp(t.svg, ptr(100, 100));
    fireEvent.click(turn);
    expect(t.art(uno)).toContain("rotate(90)");
    fireEvent.keyDown(document.body, { key: "r" });
    expect(t.art(uno)).toContain("rotate(180)");
    const was = t.art(uno);
    fireEvent.keyDown(document.body, { key: "ArrowRight", shiftKey: true });
    expect(t.art(uno)).not.toBe(was);
    // A letter typed in a field is only a letter.
    const now = t.art(uno);
    fireEvent.keyDown(screen.getByLabelText("Search parts"), { key: "r" });
    expect(t.art(uno)).toBe(now);
    fireEvent.click(screen.getByRole("button", { name: PICTURE.en.tidy }));
    expect(t.art(uno)).toBe(start);
  });

  it("unfolds a board's long pin list", async () => {
    const d = EXAMPLES.find((e) => e.id === "rdk-x5-vision")!.build("en");
    const t = await open(d);
    const board = t.idOf("rdk-x5");
    const pins = () => t.c.querySelectorAll(`[data-pin^="${board}:"]`).length;
    const few = pins();
    fireEvent.click(t.c.querySelector(`[data-picture-more="${board}"]`)!);
    expect(pins()).toBe(40);
    fireEvent.keyDown(t.c.querySelector(`[data-picture-more="${board}"]`)!, { key: "Enter" });
    expect(pins()).toBe(few);
  });
});

describe("the Picture toggle in the editor", () => {
  it("shows the picture in the diagram's place, and is not remembered", async () => {
    const view = render(
      <LangProvider initial="en">
        <App initial={obstacleCar()} {...noHash} store={okStore} />
      </LangProvider>,
    );
    const btn = () => view.container.querySelector<HTMLButtonElement>("[data-picture-btn]")!;
    expect(btn()).toHaveAttribute("aria-pressed", "false");
    expect(document.querySelector("[data-picture]")).toBeNull();
    fireEvent.click(btn());
    await waitFor(() => expect(document.querySelector("[data-picture]")).not.toBeNull());
    expect(btn()).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector("[data-layer='parts'] [data-body]")).toBeNull();
    fireEvent.click(btn());
    expect(document.querySelector("[data-picture]")).toBeNull();
    expect(document.querySelector("[data-layer='parts'] [data-body]")).not.toBeNull();
    expect(Object.keys(localStorage).filter((k) => /picture/i.test(k))).toEqual([]);
  });

  it("shows a shared design without letting it be changed", async () => {
    const link = await encodeShare(obstacleCar(), "http://x/");
    const view = render(<App getHash={() => link.slice(link.indexOf("#"))} clearHash={vi.fn()} store={okStore} />);
    await screen.findByRole("button", { name: "Make my own copy" });
    fireEvent.click(view.container.querySelector("[data-picture-btn]")!);
    await waitFor(() => expect(document.querySelector("[data-picture]")).not.toBeNull());
    const svg = view.container.querySelector("svg[data-canvas]")!;
    expect(svg).toHaveClass("is-readonly");
    expect(view.container.querySelector("[data-picture-turn]")).toBeNull();
    const art = () => view.container.querySelector("[data-picture-part] > g[transform]")!.getAttribute("transform");
    const before = art();
    fireEvent.pointerDown(view.container.querySelector("[data-picture-part] > rect")!, ptr(10, 10));
    fireEvent.pointerMove(svg, ptr(90, 90));
    fireEvent.pointerUp(svg, ptr(90, 90));
    expect(art()).toBe(before);
  });
});

describe("the Picture view's stylesheet", () => {
  it("uses the app's tokens only", () => {
    const css = readFileSync("src/picture/picture.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d|\b(?:white|black)\b(?!-)/g)).toBeNull();
  });
});
