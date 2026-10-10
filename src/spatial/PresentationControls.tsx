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
import type { PresentationScene, PresentationView } from "../model/types";
import { Storyboard } from "./Storyboard";
import { createPresentationSequence, type SequenceState } from "./sequence";
import "./storyboard.css";
const EMPTY_SCENES: PresentationScene[] = [];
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
  scenes = EMPTY_SCENES,
  onScenesChange,
  onGrid,
  onCaption,
  onPlayback,
  autoFrame,
}: {
  getStage: () => Stage | null;
  projectName: string;
  onExplosion: (amount: number) => void;
  onRecording: (active: boolean) => void;
  onNotice: (message: string) => void;
  scenes?: PresentationScene[];
  onScenesChange?: (scenes: PresentationScene[]) => void;
  onGrid?: (visible: boolean) => void;
  onCaption?: (caption: string) => void;
  onPlayback?: (active: boolean) => void;
  autoFrame?: () => PresentationScene[];
}) {
  const [open, setOpen] = useState(false);
  const [sequenceState, setSequenceState] = useState<SequenceState>("idle");
  const [selected, setSelected] = useState<string | null>(null);
  const sequence = useRef<ReturnType<typeof createPresentationSequence> | null>(
    null,
  );
  const sequenceRecording = useRef(false);
  const caption = useRef("");
  const preparation = useRef(0);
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
  const latest = useRef({
    getStage,
    onExplosion,
    onNotice,
    onGrid,
    onCaption,
    onRecording,
    onPlayback,
    scenes,
  });
  latest.current = {
    getStage,
    onExplosion,
    onNotice,
    onGrid,
    onCaption,
    onRecording,
    onPlayback,
    scenes,
  };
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
      preparation.current++;
      sequence.current?.stop();
      sequence.current?.dispose();
      latest.current.getStage()?.setPresenting(false);
      const capture = recorder.current;
      if (
        capture &&
        ["recording", "paused"].includes(capture.getSnapshot().state)
      )
        capture.stop();
      else if (capture?.getSnapshot().state !== "stopping") capture?.dispose();
    };
  }, []);
  useEffect(() => {
    preparation.current++;
    setPreparing(false);
    sequence.current?.stop();
    if (sequenceRecording.current) recorder.current?.stop();
    sequenceRecording.current = false;
    setSelected((id) => (scenes.some((scene) => scene.id === id) ? id : null));
  }, [scenes]);
  useEffect(() => {
    const value = scenes.find((scene) => scene.id === selected)?.caption ?? "";
    caption.current = value;
    latest.current.onCaption?.(value);
  }, [scenes, selected]);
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
  async function startRecording(asSequence = false) {
    if (preparing || active) return;
    const stage = getStage();
    if (!stage) return;
    setPreparing(true);
    const token = ++preparation.current;
    try {
      await stage.ready();
      if (
        !alive.current ||
        token !== preparation.current ||
        stage !== latest.current.getStage()
      )
        return;
      recorder.current?.dispose();
      const capture = createSceneRecording(stage.getCanvas(), {
        getCaption: () => caption.current,
        onState: (snapshot) => {
          if (alive.current) {
            setRecording(snapshot);
            if (
              (snapshot.state === "stopping" || snapshot.state === "idle") &&
              sequenceRecording.current
            ) {
              sequence.current?.stop();
              sequenceRecording.current = false;
            }
            const nextActive = snapshot.state !== "idle";
            if (captureActive.current !== nextActive) {
              captureActive.current = nextActive;
              latest.current.onRecording(nextActive);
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
      if (asSequence && latest.current.scenes[0])
        applyScene(latest.current.scenes[0], 0);
      if (!capture.start()) {
        captureActive.current = false;
        stage.setRecording(false);
        onRecording(false);
      } else if (asSequence) {
        sequenceRecording.current = true;
        startSequence();
      }
    } catch {
      if (
        !alive.current ||
        token !== preparation.current ||
        stage !== latest.current.getStage()
      )
        return;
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
      if (alive.current && token === preparation.current) setPreparing(false);
    }
  }
  function setCaption(value: string) {
    caption.current = value;
    latest.current.onCaption?.(value);
  }
  function applyScene(scene: PresentationScene, duration = 700) {
    setPlaying(false);
    setSelected(scene.id);
    setAmount(scene.explosion.amount);
    setExplodeMode(scene.explosion.mode);
    setOrbiting(scene.orbit);
    latest.current.getStage()?.applyPresentationView(scene, duration);
    latest.current.onExplosion(scene.explosion.amount);
    latest.current.onGrid?.(scene.grid);
    setCaption(scene.caption);
  }
  function freeze() {
    const stage = latest.current.getStage();
    if (stage) {
      const view = stage.capturePresentationView();
      stage.applyPresentationView({ ...view, orbit: false }, 0);
      if (alive.current) {
        setAmount(view.explosion.amount);
        latest.current.onExplosion(view.explosion.amount);
      }
    }
    if (alive.current) setOrbiting(false);
  }
  const sequenceCallbacks = useRef({ applyScene, freeze });
  sequenceCallbacks.current = { applyScene, freeze };
  if (!sequence.current)
    sequence.current = createPresentationSequence({
      apply: (scene, _index, duration) =>
        sequenceCallbacks.current.applyScene(scene, duration),
      freeze: () => sequenceCallbacks.current.freeze(),
      resume: (scene, duration) => {
        if (duration > 0) sequenceCallbacks.current.applyScene(scene, duration);
        else {
          latest.current.getStage()?.setAutoRotate(scene.orbit);
          setOrbiting(scene.orbit);
        }
      },
      state: (state) => {
        latest.current.getStage()?.setPresenting(state !== "idle");
        if (alive.current) {
          setSequenceState(state);
          latest.current.onPlayback?.(state !== "idle");
        }
      },
      complete: () => {
        if (sequenceRecording.current) recorder.current?.stop();
      },
    });
  function startSequence() {
    setPlaying(false);
    sequence.current?.start(latest.current.scenes);
  }
  function pauseSequence() {
    sequence.current?.pause();
    if (sequenceRecording.current) recorder.current?.pause();
  }
  function resumeSequence() {
    if (sequenceRecording.current) recorder.current?.resume();
    sequence.current?.resume();
  }
  function stopSequence() {
    sequence.current?.stop();
    if (sequenceRecording.current) recorder.current?.stop();
  }
  const sequenceBusy = sequenceState !== "idle" || preparing;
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
          {onScenesChange && (
            <Storyboard
              scenes={scenes}
              onChange={onScenesChange}
              capture={() => getStage()?.capturePresentationView()}
              autoFrame={autoFrame}
              select={(scene) => applyScene(scene)}
              selected={selected}
              state={sequenceState}
              busy={active || preparing}
              supported={supported}
              onPlay={startSequence}
              onPause={pauseSequence}
              onResume={resumeSequence}
              onStop={stopSequence}
              onRecord={() => void startRecording(true)}
            />
          )}
          <fieldset className="presentation-manual" disabled={sequenceBusy}>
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
          </fieldset>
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
                    disabled={preparing || sequenceState !== "idle"}
                    onClick={() => void startRecording()}
                  >
                    <Circle size={12} />
                    {preparing ? "Preparing…" : "Record video"}
                  </button>
                ) : (
                  <div className="presentation-actions">
                    <button
                      disabled={recording.state === "stopping"}
                      onClick={() => {
                        if (sequenceRecording.current) {
                          if (recording.state === "paused") resumeSequence();
                          else pauseSequence();
                        } else if (recording.state === "paused")
                          recorder.current?.resume();
                        else recorder.current?.pause();
                      }}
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
