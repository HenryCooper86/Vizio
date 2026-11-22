// The recorder's state for the app: asking the browser, recording with a
// running clock, the finished video (with an object URL for its preview), or
// why there is none. The URL is released when the video is discarded or
// replaced, and when the app goes away.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { browserEnv, canRecord, startRecording, type MicState, type RecorderEnv, type Recording, type RecordingSession, type StartFailure } from "./recorder";

export type RecorderState =
  | { kind: "idle" }
  | { kind: "asking" }
  | { kind: "recording"; ms: number; mic: MicState }
  | { kind: "done"; recording: Recording; url: string; mic: MicState }
  | { kind: "error"; reason: StartFailure };

export type Recorder = {
  supported: boolean;
  state: RecorderState;
  /** Resolves true once recording has begun. */
  start(opts: { mic: boolean }): Promise<boolean>;
  stop(): void;
  /** Drops the finished video, or an error, and goes back to idle. */
  reset(): void;
};

export function useRecorder(given?: RecorderEnv): Recorder {
  const env = useMemo(() => given ?? browserEnv(), [given]);
  const [state, setState] = useState<RecorderState>({ kind: "idle" });
  const session = useRef<RecordingSession | null>(null);
  const url = useRef<string | null>(null);
  const alive = useRef(true);

  const release = useCallback(() => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      session.current?.stop();
      release();
    };
  }, [release]);

  // The clock, twice a second while recording.
  const recording = state.kind === "recording";
  useEffect(() => {
    if (!recording) return;
    const tick = setInterval(() => {
      const s = session.current;
      if (s) setState((prev) => (prev.kind === "recording" ? { ...prev, ms: env.now() - s.startedAt } : prev));
    }, 500);
    return () => clearInterval(tick);
  }, [recording, env]);

  const start = useCallback(
    async (opts: { mic: boolean }) => {
      if (session.current) return false;
      release();
      setState({ kind: "asking" });
      const r = await startRecording(env, opts);
      if (!alive.current) {
        if (r.ok) r.session.stop();
        return false;
      }
      if (!r.ok) {
        setState({ kind: "error", reason: r.reason });
        return false;
      }
      const s = r.session;
      session.current = s;
      setState({ kind: "recording", ms: 0, mic: s.mic });
      s.done.then(
        (rec) => {
          session.current = null;
          if (!alive.current) return;
          url.current = URL.createObjectURL(rec.blob);
          setState({ kind: "done", recording: rec, url: url.current, mic: s.mic });
        },
        () => {
          session.current = null;
          if (alive.current) setState({ kind: "error", reason: "failed" });
        },
      );
      return true;
    },
    [env, release],
  );

  const stop = useCallback(() => session.current?.stop(), []);
  const reset = useCallback(() => {
    if (session.current) return; // a running recording is stopped, not dropped
    release();
    setState({ kind: "idle" });
  }, [release]);

  return { supported: canRecord(env), state, start, stop, reset };
}
