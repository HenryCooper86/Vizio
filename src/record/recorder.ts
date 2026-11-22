// One recording of this tab (rulings R174): the browser's own screen picker,
// a MediaRecorder over what it gives, and the bytes when it stops. Everything
// the browser provides comes in through `RecorderEnv`, so the logic is tested
// without a browser. Nothing here touches the design, and the video never
// leaves the page: the dialog saves or shares the finished file.

/** The longest a recording runs before it stops by itself: the whole video is held in memory. */
export const MAX_RECORDING_MS = 30 * 60 * 1000;

/** Container types in the order tried: MP4 plays almost anywhere, WebM is what the others record. */
export const RECORDING_TYPES = [
  "video/mp4;codecs=avc1.640028,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
] as const;

type Track = { stop(): void; addEventListener(type: "ended", listener: () => void): void };
/** As much of a MediaStream as a recording needs. */
export type StreamLike = {
  getTracks(): Track[];
  getVideoTracks(): Track[];
  getAudioTracks(): Track[];
  addTrack(track: Track): void;
};
/** As much of a MediaRecorder as a recording needs. */
export type RecorderLike = {
  state: string;
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((e: unknown) => void) | null;
  start(timeslice?: number): void;
  stop(): void;
};
export type RecorderEnv = {
  getDisplayMedia?(constraints: object): Promise<StreamLike>;
  getUserMedia?(constraints: object): Promise<StreamLike>;
  Recorder?: {
    new (stream: StreamLike, options?: { mimeType?: string; videoBitsPerSecond?: number }): RecorderLike;
    isTypeSupported(type: string): boolean;
  };
  now(): number;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
};

/** What this browser gives. A phone has no screen picker, so `getDisplayMedia` is absent there. */
export function browserEnv(): RecorderEnv {
  const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  return {
    getDisplayMedia:
      typeof media?.getDisplayMedia === "function" ? (c) => media.getDisplayMedia(c as DisplayMediaStreamOptions) as unknown as Promise<StreamLike> : undefined,
    getUserMedia:
      typeof media?.getUserMedia === "function" ? (c) => media.getUserMedia(c as MediaStreamConstraints) as unknown as Promise<StreamLike> : undefined,
    Recorder: typeof MediaRecorder === "undefined" ? undefined : (MediaRecorder as unknown as RecorderEnv["Recorder"]),
    now: () => Date.now(),
    setTimeout: (run, ms) => setTimeout(run, ms),
    clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  };
}

export const canRecord = (env: RecorderEnv): boolean => !!env.getDisplayMedia && !!env.Recorder;

export type Recording = {
  blob: Blob;
  /** The file's extension, from the container the browser recorded. */
  ext: "mp4" | "webm";
  ms: number;
};
/** Whether the microphone is in the video: not asked for, recorded, or asked for and refused. */
export type MicState = "off" | "on" | "refused";
export type RecordingSession = {
  mic: MicState;
  startedAt: number;
  /** Ends the recording; `done` then gives the video. Safe to call twice. */
  stop(): void;
  done: Promise<Recording>;
};
export type StartFailure = "unsupported" | "denied" | "failed";
export type StartResult = { ok: true; session: RecordingSession } | { ok: false; reason: StartFailure };

/** The first container this browser records, or none (the recorder then picks its own). */
export function pickType(env: RecorderEnv): string | undefined {
  return RECORDING_TYPES.find((t) => {
    try {
      return !!env.Recorder?.isTypeSupported(t);
    } catch {
      return false;
    }
  });
}

const extOf = (type: string): Recording["ext"] => (type.startsWith("video/mp4") ? "mp4" : "webm");

const isRefusal = (e: unknown): boolean => {
  const name = (e as { name?: string } | null)?.name;
  return name === "NotAllowedError" || name === "AbortError";
};

const stopTracks = (s: StreamLike) => {
  for (const t of s.getTracks()) {
    try {
      t.stop();
    } catch {
      /* already ended */
    }
  }
};

/**
 * Asks the browser for this tab and starts recording it. The screen picker
 * comes first, straight from the press that asked (it needs one); the
 * microphone is asked for after it, and a refusal there still records, silent.
 */
export async function startRecording(env: RecorderEnv, opts: { mic: boolean; maxMs?: number }): Promise<StartResult> {
  if (!env.getDisplayMedia || !env.Recorder) return { ok: false, reason: "unsupported" };
  let stream: StreamLike;
  try {
    stream = await env.getDisplayMedia({
      video: { frameRate: 30, cursor: "always" },
      audio: false,
      // Chrome and Edge: offer this tab first, and keep the choice to it.
      preferCurrentTab: true,
      selfBrowserSurface: "include",
      surfaceSwitching: "exclude",
    });
  } catch (e) {
    return { ok: false, reason: isRefusal(e) ? "denied" : "failed" };
  }
  let mic: MicState = "off";
  let voice: StreamLike | null = null;
  if (opts.mic) {
    try {
      if (!env.getUserMedia) throw new Error("no microphone access");
      voice = await env.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      for (const t of voice.getAudioTracks()) stream.addTrack(t);
      mic = "on";
    } catch {
      mic = "refused";
    }
  }
  const type = pickType(env);
  let recorder: RecorderLike;
  try {
    recorder = new env.Recorder(stream, type ? { mimeType: type, videoBitsPerSecond: 6_000_000 } : undefined);
  } catch {
    stopTracks(stream);
    if (voice) stopTracks(voice);
    return { ok: false, reason: "failed" };
  }

  const chunks: Blob[] = [];
  const startedAt = env.now();
  let timer: unknown = null;
  const stop = () => {
    if (recorder.state !== "inactive") recorder.stop();
  };
  const done = new Promise<Recording>((resolve, reject) => {
    const release = () => {
      if (timer !== null) env.clearTimeout(timer);
      stopTracks(stream);
      if (voice) stopTracks(voice);
    };
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      release();
      const made = recorder.mimeType || type || "video/webm";
      resolve({ blob: new Blob(chunks, { type: made.split(";")[0] }), ext: extOf(made), ms: Math.max(0, env.now() - startedAt) });
    };
    recorder.onerror = (e) => {
      release();
      reject(e instanceof Error ? e : new Error("recording failed"));
    };
  });
  // The browser's own "Stop sharing" ends the picture: the recording ends with it.
  for (const t of stream.getVideoTracks()) t.addEventListener("ended", stop);
  try {
    recorder.start(1000);
  } catch {
    stopTracks(stream);
    if (voice) stopTracks(voice);
    return { ok: false, reason: "failed" };
  }
  timer = env.setTimeout(stop, opts.maxMs ?? MAX_RECORDING_MS);
  return { ok: true, session: { mic, startedAt, stop, done } };
}

/** A length of time as a clock: 0:07, 12:30, 1:02:03. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** A file's size in the unit that reads best: 640 KB, 12.4 MB. */
export function sizeText(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
