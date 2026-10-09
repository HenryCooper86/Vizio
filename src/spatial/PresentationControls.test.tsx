import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PresentationControls } from "./PresentationControls";
import type { createStage } from "./stage";
import type { PresentationScene } from "../model/types";
const drawing = new WeakMap<HTMLCanvasElement, () => void>();
const savedView = {
  camera: { position: [10, 8, 10], target: [0, 0, 0] },
  explosion: { amount: 0.4, mode: "assembly" },
  grid: false,
  orbit: true,
} as const;
function scenes(): PresentationScene[] {
  return [1, 2].map((n) => ({
    ...structuredClone(savedView),
    camera: { position: [10 * n, 8, 10], target: [0, 0, 0] },
    id: `scene-${n}`,
    name: `Scene ${n}`,
    caption: `Caption ${n}`,
    duration: n,
  }));
}
import { downloadBlob } from "../export/export";

vi.mock("../export/export", async (original) => ({
  ...(await original<typeof import("../export/export")>()),
  downloadBlob: vi.fn(),
}));

// Browser encoding and WebGL are unavailable in jsdom. Keep the production
// recording controller real, and replace only its browser encoder/canvas edges.
class BrowserEncoder {
  static supported = true;
  static isTypeSupported() {
    return BrowserEncoder.supported;
  }
  state: RecordingState = "inactive";
  onstop: (() => void) | null = null;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onerror = null;
  mimeType = "video/webm";
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    setTimeout(() => {
      this.ondataavailable?.({
        data: new Blob(["final-video-data"], { type: "video/webm" }),
      });
      this.onstop?.();
    }, 0);
  }
  pause() {
    this.state = "paused";
  }
  resume() {
    this.state = "recording";
  }
}
function fixture(ready: Promise<void> = Promise.resolve()) {
  let overlaysHidden = false;
  const capturedOverlayStates: boolean[] = [];
  const canvas = document.createElement("canvas");
  canvas.captureStream = (() => {
    capturedOverlayStates.push(overlaysHidden);
    return { getTracks: () => [{ stop() {} }] };
  }) as unknown as typeof canvas.captureStream;
  drawing.set(canvas, () => {
    if (!capturedOverlayStates.length)
      capturedOverlayStates.push(overlaysHidden);
  });
  const stage = {
    capturePresentationView: vi.fn(() => structuredClone(savedView)),
    applyPresentationView: vi.fn(),
    ready: () => ready,
    fit: vi.fn(),
    getCanvas: () => canvas,
    setExplosion: vi.fn(),
    setAutoRotate: vi.fn(),
    setPresenting: vi.fn(),
    setRecording: (active: boolean) => {
      overlaysHidden = active;
    },
  } as unknown as ReturnType<typeof createStage>;
  const props = {
    getStage: () => stage,
    projectName: "Scene",
    onExplosion: vi.fn(),
    onRecording: vi.fn(),
    onNotice: vi.fn(),
  };
  return { stage, props, capturedOverlayStates };
}
function open() {
  fireEvent.click(screen.getByRole("button", { name: "Present & record" }));
}

beforeEach(() => {
  vi.useFakeTimers();
  BrowserEncoder.supported = true;
  vi.mocked(downloadBlob).mockClear();
  vi.stubGlobal("MediaRecorder", BrowserEncoder);
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn(() => "blob:scene-preview");
      static revokeObjectURL = vi.fn();
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    (() => ({
      clearRect: vi.fn(),
      drawImage: (source: HTMLCanvasElement) => drawing.get(source)?.(),
      save: vi.fn(),
      restore: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      measureText: (text: string) => ({ width: text.length * 9 }),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext,
  );
  Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
    configurable: true,
    writable: true,
    value() {
      return { getTracks: () => [] };
    },
  });
});
afterEach(() => {
  cleanup();
  delete (HTMLCanvasElement.prototype as unknown as Record<string, unknown>)
    .captureStream;
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("presentation integration", () => {
  it("preserves presentation controls across project name and callback rerenders", () => {
    const { stage, props } = fixture();
    const view = render(<PresentationControls {...props} />);
    open();
    fireEvent.change(screen.getByRole("slider", { name: "Explosion amount" }), {
      target: { value: "65" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Explosion mode" }), {
      target: { value: "assembly" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Rotate showcase" }));
    view.rerender(
      <PresentationControls
        {...props}
        projectName="Renamed"
        getStage={() => stage}
        onExplosion={vi.fn()}
      />,
    );
    expect(screen.getByRole("slider")).toHaveValue("65");
    expect(screen.getByRole("combobox")).toHaveValue("assembly");
    expect(
      screen.getByRole("checkbox", { name: "Rotate showcase" }),
    ).toBeChecked();
    expect(stage.setExplosion).toHaveBeenLastCalledWith(0.65, "assembly");
    expect(stage.setAutoRotate).toHaveBeenLastCalledWith(true);
  });
  it("continues animation using the latest callbacks after a parent rerender", () => {
    const { props } = fixture();
    const view = render(<PresentationControls {...props} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Animate explosion" }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const before = Number(
      (screen.getByRole("slider") as HTMLInputElement).value,
    );
    const currentCallback = vi.fn();
    props.onExplosion.mockClear();
    view.rerender(
      <PresentationControls {...props} onExplosion={currentCallback} />,
    );
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(
      Number((screen.getByRole("slider") as HTMLInputElement).value),
    ).toBeGreaterThan(before);
    expect(currentCallback).toHaveBeenCalled();
    expect(props.onExplosion).not.toHaveBeenCalled();
  });
  it.each(["unmount", "replacement"])(
    "does not start capture when pending readiness finishes after %s",
    async (change) => {
      let resolve!: () => void;
      const { props, capturedOverlayStates } = fixture(
        new Promise<void>((done) => {
          resolve = done;
        }),
      );
      const view = render(<PresentationControls {...props} />);
      open();
      fireEvent.click(screen.getByRole("button", { name: "Record video" }));
      expect(screen.getByRole("button", { name: "Preparing…" })).toBeDisabled();
      if (change === "unmount") view.unmount();
      else
        view.rerender(
          <PresentationControls {...props} getStage={() => fixture().stage} />,
        );
      await act(async () => {
        resolve();
        await Promise.resolve();
      });
      expect(capturedOverlayStates).toEqual([]);
      expect(props.onRecording).not.toHaveBeenCalledWith(true);
    },
  );
  it("hides editing overlays before the canvas stream captures its first frame", async () => {
    const { props, capturedOverlayStates } = fixture();
    render(<PresentationControls {...props} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Record video" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(capturedOverlayStates).toEqual([true]);
    expect(screen.getByRole("button", { name: "Stop & save" })).toBeEnabled();
  });
  it("pauses its clock, resumes recording, saves final data and exposes a reusable preview", async () => {
    const { props } = fixture();
    render(<PresentationControls {...props} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Record video" }));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(2200);
    });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByRole("timer")).toHaveTextContent("00:02");
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByRole("timer")).toHaveTextContent("00:02");
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.getByRole("timer")).toHaveTextContent("00:03");
    fireEvent.click(screen.getByRole("button", { name: "Stop & save" }));
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await act(async () => {
      await vi.runAllTimersAsync();
      await vi.dynamicImportSettled();
    });
    expect(downloadBlob).toHaveBeenCalledWith(
      expect.objectContaining({ size: 16, type: "video/webm" }),
      "Scene-3D.webm",
    );
    expect(screen.getByLabelText("Recorded scene preview")).toHaveAttribute(
      "src",
      "blob:scene-preview",
    );
    expect(props.onRecording).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Download video" }));
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(downloadBlob).toHaveBeenCalledTimes(2);
  });
  it("finishes and downloads buffered video after leaving the 3D controls", async () => {
    const { props } = fixture();
    const view = render(<PresentationControls {...props} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Record video" }));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    view.unmount();
    await act(async () => {
      await vi.runAllTimersAsync();
      await vi.dynamicImportSettled();
    });
    expect(downloadBlob).toHaveBeenCalledWith(
      expect.objectContaining({ size: 16 }),
      "Scene-3D.webm",
    );
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
  it("retains exploded-view controls when recording capability is unavailable", () => {
    BrowserEncoder.supported = false;
    const { props, stage } = fixture();
    render(<PresentationControls {...props} />);
    open();
    expect(
      screen.queryByRole("button", { name: "Record video" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Video recording is unavailable/),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });
    expect(stage.setExplosion).toHaveBeenLastCalledWith(0.4, "materials");
  });
  it("plays saved scenes once, preserves time across pause, and synchronizes captions and view controls", () => {
    const { props, stage } = fixture();
    const source = scenes();
    const onCaption = vi.fn(),
      onGrid = vi.fn(),
      onChange = vi.fn();
    render(
      <PresentationControls
        {...props}
        scenes={source}
        onScenesChange={onChange}
        onCaption={onCaption}
        onGrid={onGrid}
      />,
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Play sequence" }));
    expect(stage.setPresenting).toHaveBeenLastCalledWith(true);
    expect(stage.applyPresentationView).toHaveBeenLastCalledWith(source[0], 0);
    expect(onCaption).toHaveBeenLastCalledWith("Caption 1");
    expect(onGrid).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("slider")).toHaveValue("40");
    expect(screen.getByRole("button", { name: "Save view" })).toBeDisabled();
    act(() => vi.advanceTimersByTime(600));
    fireEvent.click(screen.getByRole("button", { name: "Pause sequence" }));
    expect(stage.setPresenting).toHaveBeenLastCalledWith(true);
    act(() => vi.advanceTimersByTime(4000));
    expect(onCaption).toHaveBeenLastCalledWith("Caption 1");
    fireEvent.click(screen.getByRole("button", { name: "Resume sequence" }));
    act(() => vi.advanceTimersByTime(400));
    expect(stage.applyPresentationView).toHaveBeenLastCalledWith(
      source[1],
      700,
    );
    expect(onCaption).toHaveBeenLastCalledWith("Caption 2");
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("button", { name: "Play sequence" })).toBeEnabled();
    expect(stage.setPresenting).toHaveBeenLastCalledWith(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(source).toEqual(scenes());
  });
  it("starts sequence recording only after models and capture are ready, then automatically saves", async () => {
    let resolve!: () => void;
    const { props, stage } = fixture(
      new Promise<void>((done) => (resolve = done)),
    );
    const source = scenes();
    render(
      <PresentationControls
        {...props}
        scenes={source}
        onScenesChange={vi.fn()}
      />,
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Record sequence" }));
    expect(stage.applyPresentationView).not.toHaveBeenCalled();
    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(props.onRecording).toHaveBeenCalledWith(true);
    expect(stage.applyPresentationView).toHaveBeenCalledWith(source[0], 0);
    expect(screen.getByRole("button", { name: "Save view" })).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3001);
      await vi.runAllTimersAsync();
      await vi.dynamicImportSettled();
    });
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Recorded scene preview")).toBeInTheDocument();
  });
  it("cancels playback when undo replaces saved scenes and on unmount", () => {
    const { props, stage } = fixture();
    const source = scenes(),
      onCaption = vi.fn();
    const view = render(
      <PresentationControls
        {...props}
        scenes={source}
        onScenesChange={vi.fn()}
        onCaption={onCaption}
      />,
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Play sequence" }));
    view.rerender(
      <PresentationControls
        {...props}
        scenes={[source[0]]}
        onScenesChange={vi.fn()}
        onCaption={onCaption}
      />,
    );
    act(() => vi.advanceTimersByTime(5000));
    expect(onCaption).not.toHaveBeenCalledWith("Caption 2");
    expect(stage.setPresenting).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: "Play sequence" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Play sequence" }));
    view.unmount();
    expect(stage.setPresenting).toHaveBeenLastCalledWith(false);
    vi.mocked(stage.applyPresentationView).mockClear();
    act(() => vi.advanceTimersByTime(5000));
    expect(stage.applyPresentationView).not.toHaveBeenCalled();
  });
  it("captures a named view and blocks recording sequences beyond the video limit", () => {
    const { props } = fixture();
    const onChange = vi.fn();
    const view = render(
      <PresentationControls {...props} onScenesChange={onChange} />,
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Save view" }));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        name: "Scene 1",
        duration: 5,
        caption: "",
        ...savedView,
      }),
    ]);
    view.rerender(
      <PresentationControls
        {...props}
        scenes={Array.from({ length: 5 }, (_, i) => ({
          ...scenes()[0],
          id: String(i),
          duration: 30,
        }))}
        onScenesChange={onChange}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Record sequence" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Play sequence" })).toBeEnabled();
  });
});
