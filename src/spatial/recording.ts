import { fixWebmDuration } from "@fix-webm-duration/fix";
import { createRecordingCompositor } from "./recordingCompositor";

export type SceneRecordingState = "idle" | "recording" | "paused" | "stopping";
export interface RecordingSnapshot {
  state: SceneRecordingState;
  elapsedSeconds: number;
}
export interface SceneRecordingResult {
  blob: Blob;
  mimeType: string;
  extension: "webm" | "mp4";
  filename: string;
  durationSeconds: number;
  limitReached: boolean;
}
export interface SceneRecordingOptions {
  getCaption?: () => string;
  onState?: (snapshot: RecordingSnapshot) => void;
  onError?: (message: string) => void;
  onComplete?: (result: SceneRecordingResult) => void;
}
export const MAX_RECORDING_SECONDS = 120;
export const MAX_RECORDING_BYTES = 100 * 1024 * 1024;
// Leave room for queued frames and the final encoder chunk after stop().
const STOP_RECORDING_BYTES = 90 * 1024 * 1024;
const MIME_TYPES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4",
];

function supportedMimeType(): string | undefined {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  )
    return;
  return MIME_TYPES.find((type) => {
    try {
      return MediaRecorder.isTypeSupported(type);
    } catch {
      return false;
    }
  });
}

export function recordingSupported(canvas?: HTMLCanvasElement): boolean {
  const target =
    canvas ??
    (typeof HTMLCanvasElement === "undefined"
      ? undefined
      : HTMLCanvasElement.prototype);
  return typeof target?.captureStream === "function" && !!supportedMimeType();
}

/** Captures only the rendered canvas. The caller owns all preview/download URLs. */
export function createSceneRecording(
  canvas: HTMLCanvasElement,
  options: SceneRecordingOptions = {},
) {
  let state: SceneRecordingState = "idle";
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  let compositor: ReturnType<typeof createRecordingCompositor> | undefined;
  let chunks: Blob[] = [];
  let bytes = 0;
  let elapsedMs = 0;
  let activeSince = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let limitReached = false;

  function getSnapshot(): RecordingSnapshot {
    const activeMs =
      state === "recording" ? performance.now() - activeSince : 0;
    return { state, elapsedSeconds: (elapsedMs + activeMs) / 1000 };
  }

  function notify() {
    if (!disposed) options.onState?.(getSnapshot());
  }

  function freezeElapsed() {
    if (state === "recording") elapsedMs += performance.now() - activeSince;
  }

  function cleanup() {
    compositor?.dispose();
    compositor = undefined;
    clearInterval(timer);
    timer = undefined;
    clearTimeout(stopTimer);
    stopTimer = undefined;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          /* Tracks still need to be released. */
        }
      }
    }
    recorder = undefined;
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    chunks = [];
    bytes = 0;
  }

  function fail(message: string) {
    freezeElapsed();
    cleanup();
    state = "idle";
    notify();
    if (!disposed) options.onError?.(message);
  }

  function stop() {
    if (!recorder || (state !== "recording" && state !== "paused")) return;
    freezeElapsed();
    compositor?.dispose();
    compositor = undefined;
    state = "stopping";
    clearInterval(timer);
    timer = undefined;
    notify();
    // A broken encoder must not keep the capture stream and buffered data alive.
    stopTimer = setTimeout(
      () =>
        fail(
          "The video could not finish saving. Please record a shorter clip.",
        ),
      10000,
    );
    try {
      recorder.stop();
    } catch {
      fail("The video could not finish saving. Please try again.");
    }
  }

  function start(): boolean {
    if (disposed || state !== "idle") return false;
    const mimeType = supportedMimeType();
    if (!recordingSupported(canvas) || !mimeType) {
      options.onError?.(
        "Video recording is unavailable in this browser. Try a recent Chrome, Edge, Firefox, or Safari browser.",
      );
      return false;
    }
    elapsedMs = 0;
    limitReached = false;
    try {
      if (options.getCaption) {
        compositor = createRecordingCompositor(canvas, options.getCaption, () =>
          fail("Video caption rendering failed. Please try recording again."),
        );
      }
      stream = (compositor?.canvas ?? canvas).captureStream(30);
      const current = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 6_000_000,
      });
      recorder = current;
      current.ondataavailable = ({ data }) => {
        if (disposed || recorder !== current || !data.size) return;
        if (bytes + data.size > MAX_RECORDING_BYTES) {
          fail(
            "The video exceeded the 100 MB limit. Please record a shorter clip.",
          );
          return;
        }
        chunks.push(data);
        bytes += data.size;
        if (bytes >= STOP_RECORDING_BYTES && state !== "stopping") {
          limitReached = true;
          stop();
        }
      };
      current.onerror = () =>
        fail(
          "Video recording failed. Please try again or use another browser.",
        );
      current.onstop = async () => {
        if (disposed || recorder !== current) return;
        freezeElapsed();
        if (!bytes) {
          fail("The recorded video is empty. Please try recording again.");
          return;
        }
        const actualMimeType =
          current.mimeType ||
          chunks.find((chunk) => chunk.type)?.type ||
          mimeType;
        const extension = actualMimeType.toLowerCase().startsWith("video/mp4")
          ? "mp4"
          : "webm";
        let blob = new Blob(chunks, { type: actualMimeType });
        // Release capture before asynchronous metadata work. Remain in stopping
        // until the repaired video is ready, so a new recording cannot overlap.
        cleanup();
        state = "stopping";
        notify();
        if (extension === "webm") {
          try {
            blob = await fixWebmDuration(blob, elapsedMs, { logger: false });
          } catch {
            // Preserve the playable recording if metadata repair is unavailable.
          }
        }
        if (disposed) return;
        const result: SceneRecordingResult = {
          blob,
          mimeType: actualMimeType,
          extension,
          filename: `vizio-scene-${new Date().toISOString().replace(/[:.]/g, "-")}.${extension}`,
          durationSeconds: elapsedMs / 1000,
          limitReached,
        };
        state = "idle";
        notify();
        if (!disposed) options.onComplete?.(result);
      };
      current.start(1000);
      activeSince = performance.now();
      state = "recording";
      timer = setInterval(() => {
        if (
          state === "recording" &&
          getSnapshot().elapsedSeconds >= MAX_RECORDING_SECONDS
        ) {
          limitReached = true;
          stop();
        } else notify();
      }, 200);
      notify();
      return true;
    } catch {
      fail(
        "Video recording could not start. Please try again or use another browser.",
      );
      return false;
    }
  }

  function pause() {
    if (!recorder || state !== "recording") return;
    try {
      recorder.pause();
      freezeElapsed();
      state = "paused";
      notify();
    } catch {
      fail("The recording could not pause. Please try again.");
    }
  }

  function resume() {
    if (!recorder || state !== "paused") return;
    try {
      recorder.resume();
      activeSince = performance.now();
      state = "recording";
      notify();
    } catch {
      fail("The recording could not resume. Please try again.");
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    freezeElapsed();
    cleanup();
    state = "idle";
  }

  return { start, stop, pause, resume, dispose, getSnapshot };
}
