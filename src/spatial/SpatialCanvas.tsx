import { useJointGesture } from "../robotics/useJointGesture";
import { VisualStyleControl } from "../components/VisualStyleControl";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  Move3D,
  Rotate3D,
  Scaling,
  Download,
  Maximize,
  Box,
} from "lucide-react";
import { isTypingTarget, type Editor } from "../editor/useEditor";
import { VEHICLES } from "../assets/catalog";
import { customModelsOf, modelMeta } from "../assets/modelStore";
import { CustomArt } from "../assets/CustomArt";
import type { VehicleAsset } from "../model/types";
import { createStage } from "./stage";
import { showcaseScenes } from "./showcase";
import { MountChooser } from "../components/MountChooser";
import { PresentationControls } from "./PresentationControls";
export default function SpatialCanvas({
  editor,
  onExit,
  onPoseAvailabilityChange,
  chrome = { tools: true, views: true },
}: {
  editor: Editor;
  onExit: () => void;
  onPoseAvailabilityChange?: (enabled: boolean, reason?: string) => void;
  chrome?: { tools: boolean; views: boolean };
}) {
  const host = useRef<HTMLDivElement>(null),
    stage = useRef<ReturnType<typeof createStage> | null>(null),
    latest = useRef(editor);
  latest.current = editor;
  const jointGesture = useJointGesture(editor);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loadingModels, setLoadingModels] = useState(false),
    [explosion, setExplosion] = useState(0),
    [capturing, setCapturing] = useState(false),
    [presentationCaption, setPresentationCaption] = useState(""),
    [presenting, setPresenting] = useState(false),
    [mode, setMode] = useState<"translate" | "rotate" | "scale">("translate"),
    [grid, setGrid] = useState(true);
  useEffect(() => {
    const enabled = !presenting && !capturing && !explosion;
    onPoseAvailabilityChange?.(
      enabled,
      enabled
        ? undefined
        : "Return to the assembled editing view to pose parts.",
    );
    if (!enabled) jointGesture.cancel();
    return () => onPoseAvailabilityChange?.(true);
  }, [
    presenting,
    capturing,
    explosion,
    onPoseAvailabilityChange,
    jointGesture.cancel,
  ]);
  useEffect(() => {
    if (!host.current) return;
    let mounted = true;
    setLoadingModels(false);
    setExplosion(0);
    setCapturing(false);
    setPresentationCaption("");
    setPresenting(false);
    try {
      stage.current = createStage(host.current, {
        select: (id) => latest.current.setSelection(id),
        selectPart: (part) =>
          part
            ? latest.current.selectRobotPart(part.itemId, part.partId)
            : latest.current.clearRobotPart(),
        joint: jointGesture,
        beforePointer: () => {
          if (
            document.activeElement instanceof HTMLElement &&
            isTypingTarget(document.activeElement)
          )
            flushSync(() => (document.activeElement as HTMLElement).blur());
        },
        begin: () => latest.current.beginGesture(),
        preview: (id, pose) =>
          latest.current.previewGesture({ type: "spatial", id, pose }),
        commit: () => latest.current.commitGesture(),
        cancel: () => latest.current.cancelGesture(),
        loading: (loading) => {
          if (mounted) setLoadingModels(loading);
        },
        failure: (message) => {
          if (mounted) setError(message);
        },
      });
      stage.current.update(
        latest.current.project,
        latest.current.selection,
        latest.current.partSelection,
        latest.current.activeRobotControlId,
      );
      stage.current.fit();
      setError("");
      setMode("translate");
      setGrid(true);
    } catch {
      setError(
        "3D is unavailable in this browser. Enable WebGL or use the 2D workspace; your saved concept is still available.",
      );
    }
    return () => {
      mounted = false;
      stage.current?.dispose();
      stage.current = null;
    };
  }, [editor.project.id]);
  useEffect(() => {
    stage.current?.update(
      editor.project,
      editor.selection,
      editor.partSelection,
      editor.activeRobotControlId,
    );
  }, [
    editor.project,
    editor.selection,
    editor.partSelection,
    editor.activeRobotControlId,
  ]);
  return (
    <section className="spatial-area" aria-label="3D workspace">
      <div className="canvas-header" hidden={!chrome.views}>
        <div className="canvas-heading">
          <Box size={16} />
          <span>3D concept</span>
        </div>
        <div className="view-controls">
          <select
            aria-label="3D vehicle type"
            value={
              editor.project.vehicle
                ? editor.project.vehicle.asset === "custom"
                  ? `custom:${editor.project.vehicle.customModelId ?? ""}`
                  : editor.project.vehicle.asset
                : ""
            }
            onChange={(e) => {
              const value = e.target.value;
              editor.dispatch({
                type: "setVehicle",
                asset: value.startsWith("custom:")
                  ? "custom"
                  : (value as VehicleAsset),
                view: editor.project.vehicle?.view ?? "top",
                ...(value.startsWith("custom:")
                  ? { customModelId: value.slice(7) }
                  : {}),
              });
            }}
          >
            {!editor.project.vehicle && (
              <option value="">Choose vehicle</option>
            )}
            {VEHICLES.map((v) => (
              <option value={v.id} key={v.id}>
                {v.name}
              </option>
            ))}
            {customModelsOf("vehicle").map((m) => (
              <option key={m.id} value={`custom:${m.id}`}>
                {m.name}
              </option>
            ))}
          </select>
          {editor.project.vehicle?.asset === "custom" &&
            editor.project.vehicle.customModelId && (
              <span
                className="vehicle-preview"
                title={
                  modelMeta(editor.project.vehicle.customModelId)?.name ??
                  "Uploaded platform"
                }
              >
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <CustomArt
                    customModelId={editor.project.vehicle.customModelId}
                    color="#C4D4E1"
                  />
                </svg>
              </span>
            )}
          <VisualStyleControl editor={editor} />
        </div>
      </div>
      <div className="spatial-stage" ref={host} />
      <div className="spatial-mount-wrap">
        <MountChooser
          editor={editor}
          anchor={{ x: 0, y: 0 }}
          onHover={() => {}}
        />
      </div>
      {notice && (
        <div className="spatial-notice" role="alert">
          {notice}
          <button onClick={() => setNotice("")}>Dismiss</button>
        </div>
      )}
      {error ? (
        <div className="spatial-error" role="alert">
          <Box size={36} />
          <h3>Continue your concept in 2D</h3>
          <p>{error}</p>
          <button className="primary-button" onClick={onExit}>
            Return to 2D
          </button>
        </div>
      ) : (
        <>
          <div
            className="spatial-camera"
            aria-label="3D camera presets"
            hidden={!chrome.tools}
          >
            {(["perspective", "top", "front", "side"] as const).map((view) => (
              <button
                key={view}
                disabled={presenting}
                onClick={() => stage.current?.fit(view)}
                aria-label={`${view} 3D camera`}
              >
                {view === "perspective"
                  ? "Perspective"
                  : view[0].toUpperCase() + view.slice(1)}
              </button>
            ))}
          </div>
          <div className="spatial-legend" hidden={!chrome.tools}>
            <span className="axis-x">X</span>
            <span className="axis-y">Height</span>
            <span className="axis-z">Z</span>
            <small>Drag to orbit · Scroll to zoom</small>
          </div>
          <div hidden={!chrome.tools}>
            <PresentationControls
              key={editor.project.id}
              getStage={() => stage.current}
              projectName={editor.project.name}
              onExplosion={setExplosion}
              onRecording={setCapturing}
              onNotice={setNotice}
              scenes={editor.project.presentation?.scenes}
              onScenesChange={(scenes) =>
                editor.dispatch({ type: "setPresentationScenes", scenes })
              }
              onGrid={setGrid}
              onCaption={setPresentationCaption}
              onPlayback={setPresenting}
              autoFrame={() => showcaseScenes(latest.current.project)}
            />
          </div>
          <div
            className="canvas-toolbar spatial-toolbar"
            role="toolbar"
            aria-label="3D transform tools"
            hidden={!chrome.tools}
          >
            {(
              [
                { id: "translate", label: "Move in 3D", Icon: Move3D },
                { id: "rotate", label: "Rotate in 3D", Icon: Rotate3D },
                { id: "scale", label: "Scale in 3D", Icon: Scaling },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                title={label}
                aria-label={label}
                aria-pressed={mode === id}
                disabled={explosion > 0 || capturing || presenting}
                className={mode === id ? "active" : ""}
                onClick={() => {
                  setMode(id);
                  stage.current?.setMode(id);
                }}
              >
                <Icon size={20} />
              </button>
            ))}
            <span className="toolbar-divider" />
            <button
              aria-label="Fit 3D scene"
              disabled={presenting}
              onClick={() => stage.current?.fit()}
            >
              <Maximize size={18} />
            </button>
            <button
              aria-label="Export 3D PNG"
              disabled={capturing}
              onClick={async () => {
                try {
                  await stage.current?.screenshot();
                } catch {
                  setNotice(
                    "Could not capture the 3D image. Your concept is unchanged.",
                  );
                }
              }}
            >
              <Download size={18} />
            </button>
          </div>
          <label className="spatial-grid" hidden={!chrome.tools}>
            <input
              type="checkbox"
              checked={grid}
              disabled={presenting}
              onChange={(e) => {
                setGrid(e.target.checked);
                stage.current?.setGrid(e.target.checked);
              }}
            />
            Ground grid
          </label>
          {presentationCaption && (
            <div className="presentation-caption" role="status">
              {presentationCaption}
            </div>
          )}
          <p className="spatial-caption" role="status">
            {loadingModels && "Adding model details… · "}
            {
              editor.project.items.filter((i) => i.kind === "component").length
            }{" "}
            components · Notes stay on your 2D layout
          </p>
        </>
      )}
    </section>
  );
}
