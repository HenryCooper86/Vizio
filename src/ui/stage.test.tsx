// The workspace's view modes (R174): hiding the parts library, full screen,
// the presentation view and the recorder, in the whole app.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { obstacleCar } from "../examples/obstacleCar";
import { LangProvider } from "../i18n/LangProvider";
import { STAGE } from "../i18n/stage";
import { strayEnglish } from "../i18n/testing";
import { UI } from "../i18n/ui";
import { presentStops } from "../present/stops";
import type { RecorderEnv, RecorderLike, StreamLike } from "../record/recorder";
import { NARROW } from "./useMedia";

const t = STAGE.en;
const okStore = { saveDesign: () => ({ ok: true as const }) };
const noHash = { getHash: () => "", clearHash: () => {} };

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

function app(props: Partial<Parameters<typeof App>[0]> = {}, lang: "en" | "zh" = "en") {
  const car = obstacleCar(lang);
  const view = render(
    <LangProvider initial={lang}>
      <App initial={car} {...noHash} store={okStore} {...props} />
    </LangProvider>,
  );
  return { car, root: () => view.container.querySelector(".app") as HTMLElement, ...view };
}

function stubNarrow() {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === NARROW, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
}

describe("hiding the parts library", () => {
  it("hides the sidebar from view and from the keyboard, and remembers it", async () => {
    const { root } = app();
    const library = screen.getByRole("complementary", { name: UI.en.library.region });
    expect(root()).not.toHaveClass("library-collapsed");
    await userEvent.click(screen.getByRole("button", { name: t.library.hide }));
    expect(root()).toHaveClass("library-collapsed");
    expect(library).toHaveAttribute("inert");
    expect(localStorage.getItem("vizio-maker-v1:library-hidden")).toBe("on");
  });

  it("comes back from the Parts button with its search box ready", async () => {
    localStorage.setItem("vizio-maker-v1:library-hidden", "on");
    const { root } = app();
    expect(root()).toHaveClass("library-collapsed");
    const parts = screen.getByRole("button", { name: UI.en.topBar.parts });
    expect(parts).toHaveAttribute("title", t.library.show);
    await userEvent.click(parts);
    expect(root()).not.toHaveClass("library-collapsed");
    expect(document.querySelector(".library")).not.toHaveAttribute("inert");
    expect(document.querySelector(".library")).not.toHaveClass("is-open"); // the sidebar, not the drawer
    expect(screen.getByRole("searchbox", { name: UI.en.library.search })).toHaveFocus();
    expect(localStorage.getItem("vizio-maker-v1:library-hidden")).toBe("off");
  });

  it("is a wide window's choice only: a narrow one keeps its drawer", async () => {
    localStorage.setItem("vizio-maker-v1:library-hidden", "on");
    stubNarrow();
    const { root } = app();
    expect(root()).not.toHaveClass("library-collapsed");
    expect(document.querySelector(".library")).not.toHaveAttribute("inert");
    fireEvent.click(screen.getByRole("button", { name: UI.en.topBar.parts }));
    expect(document.querySelector(".library")).toHaveClass("is-open");
  });
});

describe("the presentation view", () => {
  const start = () => fireEvent.click(screen.getByRole("button", { name: t.present.start }));
  const toolbar = () => screen.getByRole("toolbar", { name: t.present.region });
  const key = (k: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(document.body, { key: k, ...init });

  it("shows the diagram alone, read-only, with its own bar", () => {
    const { root, car } = app();
    expect(screen.queryByRole("toolbar", { name: t.present.region })).toBeNull();
    start();
    expect(root()).toHaveClass("is-presenting");
    expect(document.querySelector("svg[data-canvas]")).toHaveClass("is-readonly");
    expect(within(toolbar()).getByText(car.name)).toBeInTheDocument();
    expect(within(toolbar()).getByText(t.present.overview)).toBeInTheDocument();
    expect(toolbar().querySelector("[data-present-said]")).toHaveTextContent(t.present.started);
  });

  it("steps through the parts in reading order with the buttons and the keys", () => {
    const { car } = app();
    start();
    const stops = presentStops(car);
    const names = stops.flatMap((s) => (s.kind === "part" ? [s.name] : []));
    const step = () => toolbar().querySelector("[data-present-step]")!;
    expect(within(toolbar()).getByRole("button", { name: t.present.previous })).toBeDisabled();
    fireEvent.click(within(toolbar()).getByRole("button", { name: t.present.next }));
    expect(step()).toHaveTextContent(names[0]);
    expect(step()).toHaveTextContent(t.present.count(1, names.length));
    // The part is selected: its card shows beside it.
    expect(document.querySelector(".selection-card .card-title")).toHaveTextContent(names[0]);
    key("ArrowRight");
    expect(step()).toHaveTextContent(names[1]);
    key("PageDown");
    expect(step()).toHaveTextContent(names[2]);
    key("ArrowLeft");
    expect(step()).toHaveTextContent(names[1]);
    key("End");
    expect(step()).toHaveTextContent(names[names.length - 1]);
    expect(within(toolbar()).getByRole("button", { name: t.present.next })).toBeDisabled();
    key("Home");
    expect(step()).toHaveTextContent(t.present.overview);
    expect(document.querySelector(".selection-card")).toBeNull();
  });

  it("ends with Esc or its End button, and the design can be edited again", () => {
    const { root } = app();
    start();
    key("Escape");
    expect(root()).not.toHaveClass("is-presenting");
    expect(document.querySelector("svg[data-canvas]")).not.toHaveClass("is-readonly");
    start();
    fireEvent.click(within(toolbar()).getByRole("button", { name: new RegExp(t.present.exit) }));
    expect(root()).not.toHaveClass("is-presenting");
  });

  it("keeps undo away while it shows", async () => {
    app();
    await userEvent.click(document.querySelector('[data-part-type="hc-sr04"]')!);
    const count = () => document.querySelectorAll("svg[data-canvas] [data-part]").length;
    const before = count();
    start();
    key("z", { ctrlKey: true });
    expect(count()).toBe(before);
    key("Escape");
    key("z", { ctrlKey: true });
    expect(count()).toBe(before - 1);
  });

  it("turns the pointer on and off, and remembers it", () => {
    const { root } = app();
    start();
    expect(document.querySelector("[data-present-laser]")).toBeNull();
    fireEvent.click(within(toolbar()).getByRole("button", { name: t.present.pointer }));
    expect(root()).toHaveClass("has-pointer");
    expect(document.querySelector("[data-present-laser]")).not.toBeNull();
    expect(localStorage.getItem("vizio-maker-v1:present-pointer")).toBe("on");
    fireEvent.pointerDown(document.body, { clientX: 40, clientY: 50 });
    expect(document.querySelector(".present-ring")).not.toBeNull();
  });

  it("copies a link that opens the design in this view", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    app();
    start();
    fireEvent.click(within(toolbar()).getByRole("button", { name: t.present.copyLink }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toMatch(/\?present=1#d=[zp]\./);
    expect(await within(toolbar()).findByText(t.present.linkCopied)).toBeInTheDocument();
  });

  it("shows the link to copy by hand where the clipboard can't be written", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: undefined });
    app();
    start();
    fireEvent.click(within(toolbar()).getByRole("button", { name: t.present.copyLink }));
    const field = (await within(toolbar()).findByLabelText(t.present.linkManual)) as HTMLInputElement;
    expect(field.value).toMatch(/\?present=1#d=/);
    // Esc puts the field away first; the presentation stays.
    fireEvent.keyDown(field, { key: "Escape" });
    expect(within(toolbar()).queryByLabelText(t.present.linkManual)).toBeNull();
    expect(toolbar()).toBeInTheDocument();
  });

  it("opens straight away from a presentation link, and ending it takes the parameter off the address", () => {
    window.history.replaceState(null, "", "/?present=1&x=1");
    const { root } = app();
    expect(root()).toHaveClass("is-presenting");
    key("Escape");
    expect(root()).not.toHaveClass("is-presenting");
    expect(window.location.search).toBe("?x=1");
  });

  it("is in More in a narrow window", () => {
    stubNarrow();
    const { root } = app();
    fireEvent.click(screen.getByRole("button", { name: UI.en.topBar.more }));
    fireEvent.click(screen.getByRole("menuitem", { name: t.present.start }));
    expect(root()).toHaveClass("is-presenting");
  });

  it("has no stray English in Chinese", () => {
    const { car } = app({}, "zh");
    fireEvent.click(screen.getByRole("button", { name: STAGE.zh.present.start }));
    const bar = screen.getByRole("toolbar", { name: STAGE.zh.present.region });
    fireEvent.click(within(bar).getByRole("button", { name: STAGE.zh.present.next }));
    const words = [bar.textContent, ...[...bar.querySelectorAll("*")].flatMap((e) => [e.getAttribute("aria-label"), e.getAttribute("title")])].filter(Boolean).join(" | ");
    expect(strayEnglish(words, car.parts.flatMap((p) => p.name.split(/\s+/)))).toEqual([]);
  });
});

describe("full screen", () => {
  function stubFullscreen() {
    let el: Element | null = null;
    const change = () => act(() => void document.dispatchEvent(new Event("fullscreenchange")));
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, get: () => true });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => el });
    document.documentElement.requestFullscreen = vi.fn(async () => {
      el = document.documentElement;
      change();
    });
    document.exitFullscreen = vi.fn(async () => {
      el = null;
      change();
    });
    return {
      leave: () => {
        el = null;
        change();
      },
    };
  }
  afterEach(() => {
    // Back to a browser without full screen, as jsdom is.
    Reflect.deleteProperty(document, "fullscreenEnabled");
    Reflect.deleteProperty(document, "fullscreenElement");
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
    Reflect.deleteProperty(document, "exitFullscreen");
  });

  it("has no button where the browser has no full screen", () => {
    app();
    expect(screen.queryByRole("button", { name: t.fullscreen.enter })).toBeNull();
  });

  it("goes full screen and back from its button", async () => {
    stubFullscreen();
    app();
    fireEvent.click(screen.getByRole("button", { name: t.fullscreen.enter }));
    const leave = await screen.findByRole("button", { name: t.fullscreen.exit });
    expect(leave).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(leave);
    expect(await screen.findByRole("button", { name: t.fullscreen.enter })).toBeInTheDocument();
  });

  it("is where a presentation starts, and leaving it ends the presentation", async () => {
    const fs = stubFullscreen();
    const { root } = app();
    fireEvent.click(screen.getByRole("button", { name: t.present.start }));
    await waitFor(() => expect(document.documentElement.requestFullscreen).toHaveBeenCalled());
    expect(root()).toHaveClass("is-presenting");
    await act(async () => {}); // the request has settled
    fs.leave(); // the browser's own Esc
    await waitFor(() => expect(root()).not.toHaveClass("is-presenting"));
  });

  it("is left when a presentation that took it ends", async () => {
    stubFullscreen();
    const { root } = app();
    fireEvent.click(screen.getByRole("button", { name: t.present.start }));
    await waitFor(() => expect(document.documentElement.requestFullscreen).toHaveBeenCalled());
    await act(async () => {});
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(root()).not.toHaveClass("is-presenting");
    await waitFor(() => expect(document.exitFullscreen).toHaveBeenCalled());
  });

  it("is kept when the presentation started inside it", async () => {
    stubFullscreen();
    const { root } = app();
    fireEvent.click(screen.getByRole("button", { name: t.fullscreen.enter }));
    await screen.findByRole("button", { name: t.fullscreen.exit });
    fireEvent.click(screen.getByRole("button", { name: t.present.start }));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(root()).not.toHaveClass("is-presenting");
    expect(document.exitFullscreen).not.toHaveBeenCalled();
  });
});

describe("recording", () => {
  /** A browser that records: one recorder, stopped by the test or the app. */
  function recordingEnv(display?: () => Promise<StreamLike>) {
    const tracks = [{ stop: vi.fn(), addEventListener: vi.fn() }];
    const stream: StreamLike = { getTracks: () => tracks, getVideoTracks: () => tracks, getAudioTracks: () => [], addTrack: () => {} };
    class Recorder implements RecorderLike {
      static isTypeSupported = (type: string) => type === "video/webm";
      state = "inactive";
      mimeType = "video/webm";
      ondataavailable: RecorderLike["ondataavailable"] = null;
      onstop: RecorderLike["onstop"] = null;
      onerror: RecorderLike["onerror"] = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["video"]) });
        this.onstop?.();
      }
    }
    const env: RecorderEnv = {
      getDisplayMedia: vi.fn(display ?? (async () => stream)),
      getUserMedia: vi.fn(async () => stream),
      Recorder,
      now: () => Date.now(),
      setTimeout: (run, ms) => setTimeout(run, ms),
      clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    };
    return env;
  }
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:recording");
    URL.revokeObjectURL = vi.fn();
  });

  it("has no button where the browser can't record its tab", () => {
    app();
    expect(screen.queryByRole("button", { name: t.record.start })).toBeNull();
  });

  it("explains itself, records, and offers the video when stopped", async () => {
    const env = recordingEnv();
    app({ recorderEnv: env });
    fireEvent.click(screen.getByRole("button", { name: t.record.start }));
    const dialog = screen.getByRole("dialog", { name: t.record.title });
    expect(dialog).toHaveTextContent(t.record.privacy);
    expect(dialog).toHaveTextContent(t.record.limit(30));
    fireEvent.click(within(dialog).getByRole("button", { name: t.record.begin }));
    // Recording: the dialog is away, and the button is the clock that stops it.
    const stop = await screen.findByRole("button", { name: t.record.stopTitle });
    expect(document.querySelector("dialog.record-dialog")).not.toHaveAttribute("open");
    expect(stop).toHaveTextContent("0:00");
    expect(env.getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(stop);
    const done = await screen.findByRole("dialog", { name: t.record.doneTitle });
    expect(done.querySelector("video")).toHaveAttribute("src", "blob:recording");
    expect(within(done).getByRole("button", { name: t.record.save })).toBeInTheDocument();
    // Discard lets the video go and closes.
    fireEvent.click(within(done).getByRole("button", { name: t.record.discard }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:recording");
    expect(document.querySelector("dialog.record-dialog")).not.toHaveAttribute("open");
    expect(screen.getByRole("button", { name: t.record.start })).toBeInTheDocument();
  });

  it("asks for the microphone only when chosen", async () => {
    const env = recordingEnv();
    app({ recorderEnv: env });
    fireEvent.click(screen.getByRole("button", { name: t.record.start }));
    fireEvent.click(screen.getByRole("checkbox", { name: t.record.mic }));
    fireEvent.click(screen.getByRole("button", { name: t.record.begin }));
    await screen.findByRole("button", { name: t.record.stopTitle });
    expect(env.getUserMedia).toHaveBeenCalled();
  });

  it("can start in the presentation view", async () => {
    const { root } = app({ recorderEnv: recordingEnv() });
    fireEvent.click(screen.getByRole("button", { name: t.record.start }));
    fireEvent.click(screen.getByRole("checkbox", { name: t.record.withPresent }));
    fireEvent.click(screen.getByRole("button", { name: t.record.begin }));
    await waitFor(() => expect(root()).toHaveClass("is-presenting"));
    // The presentation's bar carries the clock too.
    const bar = screen.getByRole("toolbar", { name: t.present.region });
    expect(within(bar).getByRole("button", { name: t.record.stopTitle })).toBeInTheDocument();
  });

  it("says so, and stays ready, when the browser's request is refused", async () => {
    const refused = Object.assign(new Error("no"), { name: "NotAllowedError" });
    app({ recorderEnv: recordingEnv(() => Promise.reject(refused)) });
    fireEvent.click(screen.getByRole("button", { name: t.record.start }));
    fireEvent.click(screen.getByRole("button", { name: t.record.begin }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.record.denied);
    expect(screen.getByRole("button", { name: t.record.begin })).toBeEnabled();
  });
});
