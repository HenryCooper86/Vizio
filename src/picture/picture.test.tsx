// The Picture view in the editor and its exports (R182).

import { readFileSync } from "node:fs";
import { createRef } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { obstacleCar } from "../examples/obstacleCar";
import { LangProvider } from "../i18n/LangProvider";
import { PICTURE } from "../i18n/picture";
import { encodeShare } from "../share/share";
import type { DiagramControls } from "../ui/Diagram";
import { DARK, LIGHT, STUDIO } from "../ui/palette";
import { ThemeProvider } from "../ui/ThemeProvider";
import { pictureSvg } from "./export";
import { pictureModel } from "./model";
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

  it("draw an empty design as a note", () => {
    const empty = { ...obstacleCar(), parts: [], wires: [], cables: [] };
    expect(pictureSvg(empty)).toContain(PICTURE.en.empty.split(".")[0]);
  });
});

describe("the Picture view", () => {
  it("answers the diagram's controls: zoom, fit and a part's focus", () => {
    const controls = createRef<DiagramControls>();
    const zooms: number[] = [];
    const car = obstacleCar();
    render(
      <ThemeProvider>
        <PictureView design={car} lang="en" controls={controls} onZoomChange={(z) => zooms.push(z)} />
      </ThemeProvider>,
    );
    const root = document.querySelector("[data-picture]")!;
    expect(screen.getByRole("img", { name: PICTURE.en.label(car.parts.length, car.wires.length) })).toBe(root.querySelector(".picture-stage"));
    expect(root).not.toHaveAttribute("aria-label", PICTURE.en.label(car.parts.length, car.wires.length));
    expect(Number(root.getAttribute("data-picture-parts"))).toBe(car.parts.length);
    expect(zooms.length).toBeGreaterThan(0);
    const g = () => root.querySelector("svg > g")!.getAttribute("transform");
    const before = g();
    act(() => controls.current!.zoomIn());
    expect(g()).not.toBe(before);
    act(() => controls.current!.resetZoom());
    expect(zooms.at(-1)).toBeCloseTo(1);
    act(() => controls.current!.focusPart(car.parts[0].id));
    act(() => controls.current!.focusPart(null));
    act(() => controls.current!.fit());
    expect(screen.getByText(PICTURE.en.note.scale)).toBeInTheDocument();
  });

  it("draws on screen in the theme's colours", () => {
    localStorage.setItem("vizio-maker-v1:theme", "dark");
    render(
      <ThemeProvider>
        <PictureView design={obstacleCar()} lang="en" />
      </ThemeProvider>,
    );
    const html = document.querySelector("[data-picture]")!.innerHTML;
    expect(html).toContain(DARK.text);
  });

  it("pans with a drag and the arrow keys", () => {
    render(<PictureView design={obstacleCar()} lang="en" />);
    const root = document.querySelector<HTMLElement>("[data-picture] .picture-stage")!;
    const g = () => root.querySelector("svg > g")!.getAttribute("transform");
    const start = g();
    fireEvent.keyDown(root, { key: "ArrowLeft" });
    expect(g()).not.toBe(start);
    const moved = g();
    fireEvent.pointerDown(root, { pointerId: 1, button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(root, { pointerId: 1, clientX: 40, clientY: 30 });
    fireEvent.pointerUp(root, { pointerId: 1 });
    expect(g()).not.toBe(moved);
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
    expect(document.querySelector(".diagram-canvas")).toBeNull();
    fireEvent.click(btn());
    expect(document.querySelector("[data-picture]")).toBeNull();
    expect(document.querySelector(".diagram-canvas")).not.toBeNull();
    expect(Object.keys(localStorage).filter((k) => /picture/i.test(k))).toEqual([]);
  });

  it("works for a shared, read-only design", async () => {
    const link = await encodeShare(obstacleCar(), "http://x/");
    const view = render(<App getHash={() => link.slice(link.indexOf("#"))} clearHash={vi.fn()} store={okStore} />);
    await screen.findByRole("button", { name: "Make my own copy" });
    fireEvent.click(view.container.querySelector("[data-picture-btn]")!);
    await waitFor(() => expect(document.querySelector("[data-picture]")).not.toBeNull());
  });
});

describe("the Picture view's stylesheet", () => {
  it("uses the app's tokens only", () => {
    const css = readFileSync("src/picture/picture.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d|\b(?:white|black)\b(?!-)/g)).toBeNull();
  });
});
