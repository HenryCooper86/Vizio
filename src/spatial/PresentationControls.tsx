import { useEffect, useRef, useState } from "react";
import {
  Layers3,
  Play,
  Pause,
  RotateCcw,
  Circle,
  Square,
  Video,
  ChevronDown,
  Download,
  Maximize,
} from "lucide-react";
import type { createStage } from "./stage";
import {
  createSceneRecording,
  recordingSupported,
  MAX_RECORDING_SECONDS,
  type RecordingSnapshot,
  type SceneRecordingResult,
} from "./recording";

type Stage = ReturnType<typeof createStage>;
export function PresentationControls({
  getStage,
  projectName,
  onExplosion,
  onRecording,
  onNotice,
}: {
  getStage: () => Stage | null;
  projectName: string;
  onExplosion: (amount: number) => void;
  onRecording: (active: boolean) => void;
  onNotice: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const [explodeMode, setExplodeMode] = useState<"materials" | "assembly">(
    "materials",
  );
  const [playing, setPlaying] = useState(false);
  const [orbiting, setOrbiting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [recording, setRecording] = useState<RecordingSnapshot>({
    state: "idle",
    elapsedSeconds: 0,
  });
  const [clip, setClip] = useState<
    (SceneRecordingResult & { url: string }) | null
  >(null);
  const recorder = useRef<ReturnType<typeof createSceneRecording> | null>(null);
  const alive = useRef(true);
  const captureActive = useRef(false);
  const latest = useRef({ getStage, onExplosion, onNotice });
  latest.current = { getStage, onExplosion, onNotice };
  const active = recording.state !== "idle";
  const supported = recordingSupported();
  const clock = `${Math.floor(recording.elapsedSeconds / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(recording.elapsedSeconds % 60)
    .toString()
    .padStart(2, "0")}`;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const capture = recorder.current;
      if (
        capture &&
        ["recording", "paused"].includes(capture.getSnapshot().state)
      )
        capture.stop();
      else if (capture?.getSnapshot().state !== "stopping") capture?.dispose();
    };
  }, []);
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip],
  );
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const phase = ((now - start) % 10000) / 10000;
      // Four seconds apart, one second held, four seconds together, one second held.
      const linear =
        phase < 0.4
          ? phase / 0.4
          : phase < 0.5
            ? 1
            : phase < 0.9
              ? 1 - (phase - 0.5) / 0.4
              : 0;
      const value = linear * linear * (3 - 2 * linear);
      setAmount(value);
      latest.current.getStage()?.setExplosion(value, explodeMode);
      latest.current.onExplosion(value);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, explodeMode]);
  function explode(value: number, mode = explodeMode) {
    setPlaying(false);
    setAmount(value);
    getStage()?.setExplosion(value, mode);
    onExplosion(value);
  }
  async function save(result: SceneRecordingResult) {
    try {
      const { downloadBlob, safeFilename } = await import("../export/export");
      downloadBlob(
        result.blob,
        `${safeFilename(projectName)}-3D.${result.extension}`,
      );
    } catch {
      if (alive.current)
        latest.current.onNotice(
          "The video is ready. Use Download video to save it again.",
        );
    }
  }
  async function startRecording() {
    if (preparing || active) return;
    const stage = getStage();
    if (!stage) return;
    setPreparing(true);
    try {
      await stage.ready();
      if (!alive.current || stage !== latest.current.getStage()) return;
      recorder.current?.dispose();
      const capture = createSceneRecording(stage.getCanvas(), {
        onState: (snapshot) => {
          if (alive.current) {
            setRecording(snapshot);
            const nextActive = snapshot.state !== "idle";
            if (captureActive.current !== nextActive) {
              captureActive.current = nextActive;
              onRecording(nextActive);
              stage.setRecording(nextActive);
            }
          }
        },
        onError: (message) => {
          if (alive.current) latest.current.onNotice(message);
        },
        onComplete: (result) => {
          if (alive.current) {
            setClip({ ...result, url: URL.createObjectURL(result.blob) });
            if (result.limitReached)
              latest.current.onNotice(
                "Recording reached its limit and was saved automatically.",
              );
          }
          void save(result);
          capture.dispose();
        },
      });
      recorder.current = capture;
      captureActive.current = true;
      stage.setRecording(true);
      onRecording(true);
      if (!capture.start()) {
        captureActive.current = false;
        stage.setRecording(false);
        onRecording(false);
      }
    } catch {
      if (alive.current && stage === latest.current.getStage()) {
        captureActive.current = false;
        stage.setRecording(false);
        onRecording(false);
      }
      if (alive.current)
        onNotice(
          "Could not start the recording. Try again after the model has loaded.",
        );
    } finally {
      if (alive.current) setPreparing(false);
    }
  }
  return (
    <div className={`presentation-controls${open ? " is-open" : ""}`}>
      <button
        className="presentation-toggle"
        aria-expanded={open}
        aria-controls="presentation-panel"
        onClick={() => setOpen(!open)}
      >
        <Layers3 size={15} />
        <span>
          {active
            ? `${recording.state === "paused" ? "Paused" : "Recording"} ${clock}`
            : "Present & record"}
        </span>
        <ChevronDown size={13} />
        {active && <span className="recording-dot" />}
      </button>
      {open && (
        <section
          id="presentation-panel"
          className="presentation-panel"
          aria-label="Presentation controls"
        >
          <div className="presentation-heading">
            <strong>Exploded view</strong>
            <output>{Math.round(amount * 100)}%</output>
          </div>
          <select
            aria-label="Explosion mode"
            value={explodeMode}
            onChange={(e) => {
              const mode = e.target.value as typeof explodeMode;
              setExplodeMode(mode);
              explode(amount, mode);
            }}
          >
            <option value="materials">Material layers</option>
            <option value="assembly">Scene components</option>
          </select>
          <input
            type="range"
            aria-label="Explosion amount"
            min="0"
            max="100"
            step="1"
            value={Math.round(amount * 100)}
            onChange={(e) => explode(Number(e.target.value) / 100)}
          />
          <div className="presentation-actions">
            <button
              aria-pressed={playing}
              onClick={() => {
                if (!playing) {
                  const stage = getStage();
                  stage?.setExplosion(1, explodeMode);
                  stage?.fit();
                  stage?.setExplosion(amount, explodeMode);
                }
                setPlaying(!playing);
              }}
            >
              <Play size={13} />
              {playing ? "Pause animation" : "Animate explosion"}
            </button>
            <button
              onClick={() => getStage()?.fit()}
              title="Fit exploded view"
              aria-label="Fit exploded view"
            >
              <Maximize size={13} />
            </button>
            <button
              onClick={() => explode(0)}
              disabled={amount === 0 && !playing}
              title="Reassemble"
            >
              <RotateCcw size={13} />
              Reassemble
            </button>
          </div>
          <label className="presentation-orbit">
            <input
              type="checkbox"
              checked={orbiting}
              onChange={(e) => {
                setOrbiting(e.target.checked);
                getStage()?.setAutoRotate(e.target.checked);
              }}
            />
            Rotate showcase
          </label>
          <p>
            {amount > 0
              ? "Reassemble to use placement handles."
              : "Explode the visible layers or spread the scene’s components."}
          </p>
          <div className="presentation-record">
            <div className="presentation-heading">
              <strong>
                <Video size={14} />
                Record scene
              </strong>
              <span role="timer" aria-label="Recording time">
                {clock}
              </span>
            </div>
            {!supported ? (
              <p>
                Video recording is unavailable in this browser. You can still
                export a 3D PNG.
              </p>
            ) : (
              <>
                {!active ? (
                  <button
                    className="record-start"
                    disabled={preparing}
                    onClick={() => void startRecording()}
                  >
                    <Circle size={12} />
                    {preparing ? "Preparing…" : "Record video"}
                  </button>
                ) : (
                  <div className="presentation-actions">
                    <button
                      disabled={recording.state === "stopping"}
                      onClick={() =>
                        recording.state === "paused"
                          ? recorder.current?.resume()
                          : recorder.current?.pause()
                      }
                    >
                      {recording.state === "paused" ? (
                        <Play size={13} />
                      ) : (
                        <Pause size={13} />
                      )}{" "}
                      {recording.state === "paused" ? "Resume" : "Pause"}
                    </button>
                    <button
                      disabled={recording.state === "stopping"}
                      onClick={() => recorder.current?.stop()}
                    >
                      <Square size={12} />
                      {recording.state === "stopping"
                        ? "Saving…"
                        : "Stop & save"}
                    </button>
                  </div>
                )}
                <p>
                  Scene only · up to {MAX_RECORDING_SECONDS / 60} minutes. Stops
                  and saves when you leave 3D.
                </p>
              </>
            )}
            {clip && !active && (
              <div className="recording-preview">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={clip.url}
                  aria-label="Recorded scene preview"
                />
                <button onClick={() => void save(clip)}>
                  <Download size={13} />
                  Download video
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
