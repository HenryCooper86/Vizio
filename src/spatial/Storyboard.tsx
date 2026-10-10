import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Play,
  Pause,
  Plus,
  Square,
  Trash2,
  Video,
  Wand2,
} from "lucide-react";
import type { PresentationScene, PresentationView } from "../model/types";
import type { SequenceState } from "./sequence";
import { MAX_RECORDING_SECONDS } from "./recording";

/** Caption starting points covering the beats of a hardware walkthrough. */
const CAPTION_PRESETS = [
  { value: "Concept overview", text: "The full concept: platform, sensors, compute, and power in one view." },
  { value: "Sensor coverage", text: "Perception layout — note each sensor's field of view and blind spots." },
  { value: "Power distribution", text: "How power flows from the source to every module, medium by medium." },
  { value: "Wiring & mediums", text: "Data paths: which links carry CAN, MIPI CSI-2, GMSL2, or Ethernet." },
  { value: "Exploded assembly", text: "The assembly pulled apart — where every part mounts and why." },
  { value: "Next steps", text: "Open questions and the next iteration of this concept." },
] as const;

export function Storyboard({
  scenes,
  onChange,
  capture,
  autoFrame,
  select,
  selected,
  state,
  busy,
  supported,
  onPlay,
  onPause,
  onResume,
  onStop,
  onRecord,
}: {
  scenes: PresentationScene[];
  onChange: (scenes: PresentationScene[]) => void;
  capture: () => PresentationView | undefined;
  autoFrame?: () => PresentationScene[];
  select: (scene: PresentationScene) => void;
  selected: string | null;
  state: SequenceState;
  busy: boolean;
  supported: boolean;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onRecord: () => void;
}) {
  const [draftName, setDraftName] = useState("");
  const locked = busy || state !== "idle";
  const current = scenes.find((s) => s.id === selected);
  const total = scenes.reduce((sum, s) => sum + s.duration, 0);
  function update(id: string, patch: Partial<PresentationScene>) {
    onChange(scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }
  function reorder(index: number, direction: number) {
    const next = [...scenes];
    [next[index], next[index + direction]] = [
      next[index + direction],
      next[index],
    ];
    onChange(next);
  }
  return (
    <div className="storyboard">
      <div className="presentation-heading">
        <strong>Saved scenes</strong>
        <span>
          {scenes.length}/30 · {total}s
        </span>
      </div>
      <p>
        Save a camera angle, exploded view and caption. Play them as one
        presentation.
      </p>
      <div className="storyboard-save">
        <input
          aria-label="New scene name"
          placeholder={`Scene ${scenes.length + 1}`}
          maxLength={80}
          value={draftName}
          disabled={locked || scenes.length >= 30}
          onChange={(e) => setDraftName(e.target.value)}
        />
        <button
          disabled={locked || scenes.length >= 30}
          onClick={() => {
            const view = capture();
            if (!view) return;
            const scene: PresentationScene = {
              ...view,
              id: crypto.randomUUID(),
              name: draftName.trim() || `Scene ${scenes.length + 1}`,
              caption: "",
              duration: 5,
            };
            onChange([...scenes, scene]);
            select(scene);
            setDraftName("");
          }}
        >
          <Plus size={13} /> Save view
        </button>
        {autoFrame && (
          <button
            className="text-button"
            disabled={locked || scenes.length > 27}
            title="Add a hero three-quarter, side profile, and overhead scene framed around the concept"
            onClick={() => {
              const shots = autoFrame().slice(0, 30 - scenes.length);
              if (!shots.length) return;
              onChange([...scenes, ...shots]);
              select(shots[0]);
            }}
          >
            <Wand2 size={13} /> Add showcase shots
          </button>
        )}
      </div>
      {!scenes.length && (
        <div className="storyboard-empty">
          <Camera size={20} />
          <span>Frame your model, then save your first view.</span>
        </div>
      )}
      <ol className="storyboard-list" aria-label="Saved presentation scenes">
        {scenes.map((scene, index) => (
          <li
            key={scene.id}
            className={scene.id === selected ? "is-selected" : ""}
          >
            <button
              className="storyboard-select"
              disabled={locked}
              aria-pressed={scene.id === selected}
              onClick={() => select(scene)}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              <strong>{scene.name}</strong>
              <small>{scene.duration}s</small>
            </button>
            <button
              aria-label={`Move ${scene.name} up`}
              disabled={locked || index === 0}
              onClick={() => reorder(index, -1)}
            >
              <ArrowUp size={12} />
            </button>
            <button
              aria-label={`Move ${scene.name} down`}
              disabled={locked || index === scenes.length - 1}
              onClick={() => reorder(index, 1)}
            >
              <ArrowDown size={12} />
            </button>
            <button
              aria-label={`Delete ${scene.name}`}
              disabled={locked}
              onClick={() => onChange(scenes.filter((s) => s.id !== scene.id))}
            >
              <Trash2 size={12} />
            </button>
          </li>
        ))}
      </ol>
      {current && (
        <fieldset
          className="storyboard-details"
          disabled={locked}
          key={current.id}
        >
          <label>
            Scene name
            <input
              aria-label="Scene name"
              maxLength={80}
              defaultValue={current.name}
              key={`${current.id}-${current.name}`}
              onBlur={(e) => {
                const name =
                  e.target.value.trim() ||
                  `Scene ${scenes.indexOf(current) + 1}`;
                e.target.value = name;
                if (name !== current.name) update(current.id, { name });
              }}
            />
          </label>
          <label>
            Caption
            <textarea
              aria-label="Scene caption"
              rows={2}
              maxLength={500}
              defaultValue={current.caption}
              key={`${current.id}-${current.caption}`}
              placeholder="What should your audience notice?"
              onBlur={(e) => {
                if (e.target.value !== current.caption)
                  update(current.id, { caption: e.target.value });
              }}
            />
          </label>
          <label className="caption-preset">
            Caption preset
            <select
              aria-label="Caption preset"
              value=""
              onChange={(e) => {
                const preset = CAPTION_PRESETS.find(
                  (p) => p.value === e.target.value,
                );
                if (preset) update(current.id, { caption: preset.text });
                e.target.value = "";
              }}
            >
              <option value="">Insert a starting point…</option>
              {CAPTION_PRESETS.map((preset) => (
                <option key={preset.value} value={preset.value}>
                  {preset.value}
                </option>
              ))}
            </select>
          </label>
          <div className="storyboard-duration">
            <label>
              Duration (seconds)
              <input
                aria-label="Scene duration"
                type="number"
                min={1}
                max={30}
                defaultValue={current.duration}
                key={`${current.id}-${current.duration}`}
                onBlur={(e) => {
                  const duration = Math.min(
                    30,
                    Math.max(
                      1,
                      e.target.value === "" ? 5 : Number(e.target.value),
                    ),
                  );
                  e.target.value = String(duration);
                  if (duration !== current.duration)
                    update(current.id, { duration });
                }}
              />
            </label>
            <button
              onClick={() => {
                const view = capture();
                if (view) update(current.id, view);
              }}
            >
              <Camera size={13} /> Update view
            </button>
          </div>
        </fieldset>
      )}
      <div className="presentation-actions storyboard-playback">
        {state === "idle" ? (
          <button disabled={!scenes.length || busy} onClick={onPlay}>
            <Play size={13} /> Play sequence
          </button>
        ) : (
          <>
            <button onClick={state === "paused" ? onResume : onPause}>
              {state === "paused" ? <Play size={13} /> : <Pause size={13} />}
              {state === "paused" ? "Resume sequence" : "Pause sequence"}
            </button>
            <button onClick={onStop}>
              <Square size={12} /> Stop sequence
            </button>
          </>
        )}
        {state === "idle" && supported && (
          <button
            disabled={!scenes.length || busy || total > MAX_RECORDING_SECONDS}
            onClick={onRecord}
          >
            <Video size={13} /> Record sequence
          </button>
        )}
      </div>
      {total > MAX_RECORDING_SECONDS && (
        <p>
          To record the whole sequence, shorten it to {MAX_RECORDING_SECONDS}{" "}
          seconds or less.
        </p>
      )}
    </div>
  );
}
