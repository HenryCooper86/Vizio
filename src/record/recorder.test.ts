// The tab recorder's logic, with the browser stood in for.

import { describe, expect, it, vi } from "vitest";
import { MAX_RECORDING_MS, RECORDING_TYPES, canRecord, clock, pickType, sizeText, startRecording, type RecorderEnv, type RecorderLike, type StreamLike } from "./recorder";

type Track = { kind: "video" | "audio"; stopped: boolean; stop(): void; addEventListener(type: "ended", l: () => void): void; end(): void };
function track(kind: Track["kind"]): Track {
  const ended: (() => void)[] = [];
  const t: Track = {
    kind,
    stopped: false,
    stop: () => void (t.stopped = true),
    addEventListener: (_type, l) => void ended.push(l),
    end: () => ended.forEach((l) => l()),
  };
  return t;
}
function stream(...tracks: Track[]): StreamLike & { tracks: Track[] } {
  return {
    tracks,
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === "video"),
    getAudioTracks: () => tracks.filter((t) => t.kind === "audio"),
    addTrack: (t) => void tracks.push(t as Track),
  };
}

/** A browser that records: what it supports, and handles on what it was given. */
function fakeEnv(opts: { types?: string[]; display?: () => Promise<StreamLike>; mic?: () => Promise<StreamLike> } = {}) {
  const made: { recorder: RecorderLike; stream: StreamLike; options?: { mimeType?: string } }[] = [];
  const timers: { run: () => void; ms: number; cleared: boolean }[] = [];
  let now = 1000;
  const types = opts.types ?? ["video/webm"];
  class Recorder implements RecorderLike {
    static isTypeSupported = (t: string) => types.includes(t);
    state = "inactive";
    mimeType: string;
    ondataavailable: RecorderLike["ondataavailable"] = null;
    onstop: RecorderLike["onstop"] = null;
    onerror: RecorderLike["onerror"] = null;
    constructor(s: StreamLike, options?: { mimeType?: string }) {
      this.mimeType = options?.mimeType ?? "";
      made.push({ recorder: this, stream: s, options });
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["tail"]) });
      this.onstop?.();
    }
  }
  const screen = stream(track("video"));
  const env: RecorderEnv = {
    getDisplayMedia: vi.fn(opts.display ?? (async () => screen)),
    getUserMedia: vi.fn(opts.mic ?? (async () => stream(track("audio")))),
    Recorder,
    now: () => now,
    setTimeout: (run, ms) => timers.push({ run, ms, cleared: false }) - 1,
    clearTimeout: (id) => void (timers[id as number].cleared = true),
  };
  return { env, made, timers, screen, pass: (ms: number) => void (now += ms) };
}

const named = (name: string) => Object.assign(new Error(name), { name });

describe("starting a recording", () => {
  it("is unsupported without a screen picker or a recorder", async () => {
    const { env } = fakeEnv();
    expect(canRecord(env)).toBe(true);
    expect(canRecord({ ...env, getDisplayMedia: undefined })).toBe(false);
    expect(await startRecording({ ...env, getDisplayMedia: undefined }, { mic: false })).toEqual({ ok: false, reason: "unsupported" });
    expect(await startRecording({ ...env, Recorder: undefined }, { mic: false })).toEqual({ ok: false, reason: "unsupported" });
  });

  it("says the request was refused when the picker is closed, and failed for anything else", async () => {
    for (const name of ["NotAllowedError", "AbortError"])
      expect(await startRecording(fakeEnv({ display: () => Promise.reject(named(name)) }).env, { mic: false })).toEqual({ ok: false, reason: "denied" });
    expect(await startRecording(fakeEnv({ display: () => Promise.reject(named("NotReadableError")) }).env, { mic: false })).toEqual({ ok: false, reason: "failed" });
  });

  it("asks for this tab, with no sound from the page", async () => {
    const { env } = fakeEnv();
    await startRecording(env, { mic: false });
    expect(env.getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false, preferCurrentTab: true, selfBrowserSurface: "include" }));
    expect(env.getUserMedia).not.toHaveBeenCalled();
  });

  it("gives the video, its container and its length when stopped, and lets the screen go", async () => {
    const f = fakeEnv();
    const r = await startRecording(f.env, { mic: false });
    if (!r.ok) throw new Error("did not start");
    expect(r.session.mic).toBe("off");
    const { recorder } = f.made[0];
    recorder.ondataavailable?.({ data: new Blob(["abc"]) });
    recorder.ondataavailable?.({ data: new Blob([]) }); // an empty slice is dropped
    f.pass(4200);
    r.session.stop();
    r.session.stop(); // a second stop does nothing
    const rec = await r.session.done;
    expect(rec.ext).toBe("webm");
    expect(rec.ms).toBe(4200);
    expect(rec.blob.type).toBe("video/webm");
    expect(rec.blob.size).toBe(7); // "abc" + "tail"
    expect(f.screen.tracks.every((t) => t.stopped)).toBe(true);
    expect(f.timers[0].cleared).toBe(true);
  });

  it("records MP4 where the browser can, WebM elsewhere, and leaves the choice to a browser that names neither", async () => {
    expect(pickType(fakeEnv({ types: ["video/mp4", "video/webm"] }).env)).toBe("video/mp4");
    expect(pickType(fakeEnv({ types: [...RECORDING_TYPES] }).env)).toBe(RECORDING_TYPES[0]);
    expect(pickType(fakeEnv({ types: ["video/webm"] }).env)).toBe("video/webm");
    expect(pickType(fakeEnv({ types: [] }).env)).toBeUndefined();
    const f = fakeEnv({ types: ["video/mp4"] });
    const r = await startRecording(f.env, { mic: false });
    if (!r.ok) throw new Error("did not start");
    expect(f.made[0].options?.mimeType).toBe("video/mp4");
    r.session.stop();
    expect((await r.session.done).ext).toBe("mp4");
    const g = fakeEnv({ types: [] });
    const none = await startRecording(g.env, { mic: false });
    expect(none.ok).toBe(true);
    expect(g.made[0].options).toBeUndefined();
  });

  it("adds the microphone when asked, after the screen", async () => {
    const f = fakeEnv();
    const r = await startRecording(f.env, { mic: true });
    if (!r.ok) throw new Error("did not start");
    expect(r.session.mic).toBe("on");
    expect(f.screen.getAudioTracks()).toHaveLength(1);
    const order = [f.env.getDisplayMedia, f.env.getUserMedia].map((fn) => (fn as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]);
    expect(order[0]).toBeLessThan(order[1]);
  });

  it("still records, without a voice, when the microphone is refused", async () => {
    const f = fakeEnv({ mic: () => Promise.reject(named("NotAllowedError")) });
    const r = await startRecording(f.env, { mic: true });
    if (!r.ok) throw new Error("did not start");
    expect(r.session.mic).toBe("refused");
    expect(f.screen.getAudioTracks()).toHaveLength(0);
  });

  it("ends when the browser's own Stop sharing ends the picture", async () => {
    const f = fakeEnv();
    const r = await startRecording(f.env, { mic: false });
    if (!r.ok) throw new Error("did not start");
    f.screen.tracks[0].end();
    await expect(r.session.done).resolves.toMatchObject({ ext: "webm" });
  });

  it("stops by itself at the limit", async () => {
    const f = fakeEnv();
    const r = await startRecording(f.env, { mic: false });
    if (!r.ok) throw new Error("did not start");
    expect(f.timers[0].ms).toBe(MAX_RECORDING_MS);
    f.timers[0].run();
    await expect(r.session.done).resolves.toBeTruthy();
  });

  it("fails, and lets the screen go, when the recorder can't be made", async () => {
    const f = fakeEnv();
    const env: RecorderEnv = {
      ...f.env,
      Recorder: Object.assign(
        function Broken() {
          throw new Error("no encoder");
        } as unknown as NonNullable<RecorderEnv["Recorder"]>,
        { isTypeSupported: () => true },
      ),
    };
    expect(await startRecording(env, { mic: false })).toEqual({ ok: false, reason: "failed" });
    expect(f.screen.tracks[0].stopped).toBe(true);
  });
});

describe("how a recording is described", () => {
  it("writes its length as a clock", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(7_400)).toBe("0:07");
    expect(clock(750_000)).toBe("12:30");
    expect(clock(3_723_000)).toBe("1:02:03");
    expect(clock(-5)).toBe("0:00");
  });
  it("writes its size in the unit that reads best", () => {
    expect(sizeText(200)).toBe("1 KB");
    expect(sizeText(655_360)).toBe("640 KB");
    expect(sizeText(13_002_342)).toBe("12.4 MB");
    expect(sizeText(250 * 1024 * 1024)).toBe("250 MB");
  });
});
