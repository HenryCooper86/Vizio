import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixWebmDuration } from "@fix-webm-duration/fix";
import {
  createSceneRecording,
  recordingSupported,
  type SceneRecordingResult,
} from "./recording";

vi.mock("@fix-webm-duration/fix", () => ({
  fixWebmDuration: vi.fn(async (blob: Blob) => blob),
}));

// JSDOM has no canvas capture or browser encoder. This double preserves the
// final dataavailable -> stop ordering, including asynchronous finalization.
class FakeRecorder {
  static supported = ["video/webm;codecs=vp9"];
  static instances: FakeRecorder[] = [];
  static failStart = false;
  static isTypeSupported(type: string) {
    return this.supported.includes(type);
  }
  state: RecordingState = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  finalChunk = new Blob(["final"]);
  constructor(_stream: MediaStream, options: MediaRecorderOptions) {
    this.mimeType = options.mimeType!;
    FakeRecorder.instances.push(this);
  }
  start(_timeslice: number) {
    if (FakeRecorder.failStart) throw new Error("encoder unavailable");
    this.state = "recording";
  }
  pause() {
    this.state = "paused";
  }
  resume() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    setTimeout(() => {
      this.ondataavailable?.({ data: this.finalChunk });
      this.onstop?.();
    }, 0);
  }
  chunk(data: Blob) {
    this.ondataavailable?.({ data });
  }
}

function canvasFixture() {
  const stop = vi.fn();
  const captureStream = vi.fn(() => ({ getTracks: () => [{ stop }] }));
  return {
    canvas: { captureStream } as unknown as HTMLCanvasElement,
    captureStream,
    stop,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecorder.supported = ["video/webm;codecs=vp9"];
  FakeRecorder.instances = [];
  FakeRecorder.failStart = false;
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.mocked(fixWebmDuration)
    .mockReset()
    .mockImplementation(async (blob) => blob);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("scene recording", () => {
  it("repairs real EBML duration metadata while preserving the WebM MIME type", async () => {
    vi.useRealTimers();
    const actual = await vi.importActual<
      typeof import("@fix-webm-duration/fix")
    >("@fix-webm-duration/fix");
    vi.mocked(fixWebmDuration).mockImplementation(actual.fixWebmDuration);
    // A Segment containing Info/TimecodeScale=1,000,000 ns, without Duration.
    const webm = new Uint8Array([
      0x18, 0x53, 0x80, 0x67, 0xff, 0x15, 0x49, 0xa9, 0x66, 0x87, 0x2a, 0xd7,
      0xb1, 0x83, 0x0f, 0x42, 0x40,
    ]);
    let complete!: (result: SceneRecordingResult) => void;
    const done = new Promise<SceneRecordingResult>((resolve) => {
      complete = resolve;
    });
    const recording = createSceneRecording(canvasFixture().canvas, {
      onComplete: complete,
    });
    const clock = vi.spyOn(performance, "now");
    clock.mockReturnValue(0);
    recording.start();
    FakeRecorder.instances[0].finalChunk = new Blob([webm]);
    clock.mockReturnValue(3250);
    recording.stop();
    const result = await done;
    clock.mockRestore();
    const buffer = await new Promise<ArrayBuffer>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(result.blob);
    });
    const bytes = new Uint8Array(buffer);
    const durationOffset = bytes.findIndex(
      (byte, index) =>
        byte === 0x44 && bytes[index + 1] === 0x89 && bytes[index + 2] === 0x88,
    );
    expect(durationOffset).toBeGreaterThan(0);
    expect(new DataView(buffer).getFloat64(durationOffset + 3)).toBe(3250);
    expect(result.blob.type).toBe("video/webm;codecs=vp9");
    expect(result.durationSeconds).toBe(3.25);
  });

  it("waits for duration repair using active time and releases capture while finalizing", async () => {
    let finish!: (blob: Blob) => void;
    vi.mocked(fixWebmDuration).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { canvas, stop } = canvasFixture();
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvas, { onComplete });
    recording.start();
    vi.advanceTimersByTime(1000);
    recording.pause();
    vi.advanceTimersByTime(4000);
    recording.resume();
    vi.advanceTimersByTime(2000);
    recording.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(fixWebmDuration).toHaveBeenCalledWith(expect.any(Blob), 3000, {
      logger: false,
    });
    expect(stop).toHaveBeenCalledOnce();
    expect(recording.getSnapshot().state).toBe("stopping");
    expect(recording.start()).toBe(false);
    expect(onComplete).not.toHaveBeenCalled();
    const repaired = new Blob(["fixed"], { type: "video/webm;codecs=vp9" });
    finish(repaired);
    await Promise.resolve();
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({ blob: repaired, durationSeconds: 3 }),
    );
  });

  it("suppresses completion when disposed during duration repair", async () => {
    let finish!: (blob: Blob) => void;
    vi.mocked(fixWebmDuration).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvasFixture().canvas, {
      onComplete,
    });
    recording.start();
    recording.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(fixWebmDuration).toHaveBeenCalledOnce();
    recording.dispose();
    finish(new Blob(["fixed"]));
    await Promise.resolve();
    expect(onComplete).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes MP4 through without WebM repair", async () => {
    FakeRecorder.supported = ["video/mp4"];
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvasFixture().canvas, {
      onComplete,
    });
    recording.start();
    recording.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(onComplete).toHaveBeenCalledOnce();
    expect(fixWebmDuration).not.toHaveBeenCalled();
  });
  it("requires canvas capture and an explicitly supported encoder", async () => {
    const { canvas } = canvasFixture();
    expect(recordingSupported(canvas)).toBe(true);
    expect(recordingSupported({} as HTMLCanvasElement)).toBe(false);
    FakeRecorder.supported = [];
    expect(recordingSupported(canvas)).toBe(false);
    vi.stubGlobal("MediaRecorder", undefined);
    expect(recordingSupported(canvas)).toBe(false);
  });

  it("waits for final data, ignores empty chunks, and returns a matching filename", async () => {
    const { canvas, captureStream, stop } = canvasFixture();
    const onComplete = vi.fn<(result: SceneRecordingResult) => void>();
    const recording = createSceneRecording(canvas, { onComplete });
    expect(recording.start()).toBe(true);
    expect(captureStream).toHaveBeenCalledWith(30);
    FakeRecorder.instances[0].chunk(new Blob([]));
    FakeRecorder.instances[0].chunk(new Blob(["first"]));
    vi.advanceTimersByTime(1500);
    recording.stop();
    expect(recording.getSnapshot()).toEqual({
      state: "stopping",
      elapsedSeconds: 1.5,
    });
    expect(onComplete).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    const result = onComplete.mock.calls[0][0];
    expect(result.blob.size).toBe(10);
    expect(result.blob.type).toBe("video/webm;codecs=vp9");
    expect(result.extension).toBe("webm");
    expect(result.filename).toMatch(/\.webm$/);
    expect(result.durationSeconds).toBe(1.5);
    expect(result.limitReached).toBe(false);
    expect(stop).toHaveBeenCalledOnce();
    expect(recording.getSnapshot().state).toBe("idle");
  });

  it.each(["video/webm;codecs=vp8", "video/mp4"])(
    "falls back to %s with the correct container",
    async (mimeType) => {
      FakeRecorder.supported = [mimeType];
      const onComplete = vi.fn();
      const recording = createSceneRecording(canvasFixture().canvas, {
        onComplete,
      });
      recording.start();
      recording.stop();
      await vi.advanceTimersByTimeAsync(0);
      const result = onComplete.mock.calls[0][0];
      const extension = mimeType === "video/mp4" ? "mp4" : "webm";
      expect(result.blob.type).toBe(mimeType);
      expect(result.extension).toBe(extension);
      expect(result.filename.endsWith(`.${extension}`)).toBe(true);
    },
  );

  it("counts only active recording time across pause and resume", async () => {
    const recording = createSceneRecording(canvasFixture().canvas);
    recording.start();
    vi.advanceTimersByTime(1000);
    recording.pause();
    vi.advanceTimersByTime(4000);
    expect(recording.getSnapshot()).toEqual({
      state: "paused",
      elapsedSeconds: 1,
    });
    recording.resume();
    vi.advanceTimersByTime(2000);
    expect(recording.getSnapshot()).toEqual({
      state: "recording",
      elapsedSeconds: 3,
    });
    recording.dispose();
  });

  it("reports failed start and releases tracks and timers", async () => {
    FakeRecorder.failStart = true;
    const { canvas, stop } = canvasFixture();
    const onError = vi.fn();
    const recording = createSceneRecording(canvas, { onError });
    expect(recording.start()).toBe(false);
    expect(onError).toHaveBeenCalledWith(expect.any(String));
    expect(stop).toHaveBeenCalledOnce();
    expect(recording.getSnapshot().state).toBe("idle");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("discards asynchronous chunks and completion after disposal", async () => {
    const { canvas, stop } = canvasFixture();
    const onComplete = vi.fn();
    const onError = vi.fn();
    const recording = createSceneRecording(canvas, { onComplete, onError });
    recording.start();
    recording.dispose();
    recording.dispose();
    await vi.runAllTimersAsync();
    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
    expect(recording.start()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cleans up encoder errors without returning a partial video", async () => {
    const { canvas, stop } = canvasFixture();
    const onComplete = vi.fn();
    const onError = vi.fn();
    const recording = createSceneRecording(canvas, { onComplete, onError });
    recording.start();
    FakeRecorder.instances[0].onerror?.();
    await vi.runAllTimersAsync();
    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
    expect(recording.getSnapshot().state).toBe("idle");
  });

  it("finishes automatically after two active minutes", async () => {
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvasFixture().canvas, {
      onComplete,
    });
    recording.start();
    await vi.advanceTimersByTimeAsync(120001);
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete.mock.calls[0][0]).toMatchObject({
      durationSeconds: 120,
      limitReached: true,
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects oversized data instead of retaining an unbounded recording", async () => {
    const onError = vi.fn();
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvasFixture().canvas, {
      onError,
      onComplete,
    });
    recording.start();
    const oversized = new Blob(["data"]);
    Object.defineProperty(oversized, "size", { value: 100 * 1024 * 1024 + 1 });
    FakeRecorder.instances[0].chunk(oversized);
    await vi.runAllTimersAsync();
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/100 MB/));
    expect(onComplete).not.toHaveBeenCalled();
    expect(recording.getSnapshot().state).toBe("idle");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("saves near 90 MB with room for the encoder's final chunk", async () => {
    const onError = vi.fn();
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvasFixture().canvas, {
      onError,
      onComplete,
    });
    recording.start();
    const data = new Blob(["first"]);
    Object.defineProperty(data, "size", { value: 90 * 1024 * 1024 });
    const final = new Blob(["final"]);
    Object.defineProperty(final, "size", { value: 5 * 1024 * 1024 });
    FakeRecorder.instances[0].finalChunk = final;
    FakeRecorder.instances[0].chunk(data);
    expect(recording.getSnapshot().state).toBe("stopping");
    expect(onComplete).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(onError).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete.mock.calls[0][0]).toMatchObject({ limitReached: true });
    // The real Blob assembly retains both payloads; fake sizes avoid allocating 95 MB.
    expect(onComplete.mock.calls[0][0].blob.size).toBe(10);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports an empty recording without offering a broken download", async () => {
    const onError = vi.fn();
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvasFixture().canvas, {
      onError,
      onComplete,
    });
    recording.start();
    FakeRecorder.instances[0].finalChunk = new Blob([]);
    recording.stop();
    await vi.runAllTimersAsync();
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/empty/i));
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("releases resources when a browser never emits its final stop event", async () => {
    const { canvas, stop } = canvasFixture();
    const onError = vi.fn();
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvas, { onError, onComplete });
    recording.start();
    FakeRecorder.instances[0].stop = () => {
      FakeRecorder.instances[0].state = "inactive";
    };
    recording.stop();
    vi.advanceTimersByTime(10000);
    expect(onError).toHaveBeenCalledOnce();
    expect(onComplete).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
    expect(recording.getSnapshot().state).toBe("idle");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uses the actual encoder MIME and supports disposal inside completion", async () => {
    const { canvas, stop } = canvasFixture();
    const onComplete = vi.fn(() => recording.dispose());
    const recording = createSceneRecording(canvas, { onComplete });
    recording.start();
    FakeRecorder.instances[0].mimeType = "video/mp4;codecs=avc1.42e01e";
    recording.stop();
    await vi.runAllTimersAsync();
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        mimeType: "video/mp4;codecs=avc1.42e01e",
        extension: "mp4",
      }),
    );
    expect(stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("can retry after a failed start without stale buffers or callbacks", async () => {
    const onError = vi.fn();
    const onComplete = vi.fn();
    const recording = createSceneRecording(canvasFixture().canvas, {
      onError,
      onComplete,
    });
    FakeRecorder.failStart = true;
    expect(recording.start()).toBe(false);
    FakeRecorder.failStart = false;
    expect(recording.start()).toBe(true);
    recording.stop();
    await vi.runAllTimersAsync();
    expect(onError).toHaveBeenCalledOnce();
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete.mock.calls[0][0].blob.size).toBe(5);
  });
});

describe("captioned scene recording", () => {
  function fixture() {
    const source = document.createElement("canvas");
    source.width = 640;
    source.height = 360;
    const stop = vi.fn();
    const capture = vi
      .spyOn(HTMLCanvasElement.prototype, "captureStream")
      .mockImplementation(function (this: HTMLCanvasElement) {
        return {
          getTracks: () => [{ stop }],
          canvas: this,
        } as unknown as MediaStream;
      });
    const context = {
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      fillText: vi.fn(),
      measureText: (text: string) => ({ width: text.length * 8 }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    return { source, stop, capture, context };
  }
  beforeEach(() => {
    // JSDOM omits captureStream entirely.
    Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
      configurable: true,
      writable: true,
      value: () => undefined,
    });
  });
  afterEach(() => {
    delete (HTMLCanvasElement.prototype as Partial<HTMLCanvasElement>)
      .captureStream;
  });
  it("captures the caption output and stops compositing before duration repair", async () => {
    let finish!: (blob: Blob) => void;
    vi.mocked(fixWebmDuration).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { source, capture, context, stop } = fixture();
    const recording = createSceneRecording(source, {
      getCaption: () => "My saved view",
    });
    expect(recording.start()).toBe(true);
    expect(capture.mock.instances[0]).not.toBe(source);
    expect(context.fillText).toHaveBeenCalledWith(
      "My saved view",
      expect.any(Number),
      expect.any(Number),
    );
    recording.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(stop).toHaveBeenCalledOnce();
    const drawCount = context.drawImage.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(context.drawImage).toHaveBeenCalledTimes(drawCount);
    expect(vi.getTimerCount()).toBe(0);
    finish(new Blob(["fixed"]));
    await Promise.resolve();
  });
  it.each(["failed start", "encoder error", "dispose"])(
    "releases caption output on %s",
    async (reason) => {
      const { source, context, stop } = fixture();
      const recording = createSceneRecording(source, {
        getCaption: () => "Caption",
      });
      if (reason === "failed start") FakeRecorder.failStart = true;
      recording.start();
      if (reason === "encoder error") FakeRecorder.instances[0].onerror?.();
      if (reason === "dispose") recording.dispose();
      await vi.advanceTimersByTimeAsync(0);
      const drawCount = context.drawImage.mock.calls.length;
      await vi.advanceTimersByTimeAsync(1000);
      expect(context.drawImage).toHaveBeenCalledTimes(drawCount);
      expect(stop).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
