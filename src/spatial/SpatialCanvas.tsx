import { useJointGesture } from "../robotics/useJointGesture";
import { VisualStyleControl } from "../components/VisualStyleControl";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  Move3D,
  Rotate3D,
  Scaling,
  Download,
  Maximize,
  Box,
  BoxSelect,
} from "lucide-react";
import { isTypingTarget, type Editor } from "../editor/useEditor";
import { VEHICLES } from "../assets/catalog";
import { customModelsOf, modelMeta } from "../assets/modelStore";
import { CustomArt } from "../assets/CustomArt";
import type { Project, VehicleAsset } from "../model/types";
import { createStage } from "./stage";
import type { Stage } from "./stage";
import type { MaterialRegionMap } from "../model/materials";
import "./selection.css";
import { MountChooser } from "../components/MountChooser";
import { showcaseScenes } from "./showcase";
import {
  SelectionDeleteButton,
  ShortcutReference,
} from "../components/SelectionActions";
import { PresentationControls } from "./PresentationControls";
import { CollisionPanel } from "./CollisionPanel";
import type { CollisionFinding } from "./collisions";
import { SimulationPanel } from "../simulation/SimulationPanel";
export type SceneCapture = {
  projectId: string;
  capture: (snapshot: Project) => Promise<string>;
};
function renderingSignature(project: Project) {
  return JSON.stringify({
    vehicle: project.vehicle,
    items: project.items,
    connections: project.connections,
    visualStyle: project.visualStyle ?? "realistic",
  });
}
export default function SpatialCanvas({
  editor,
  onExit,
  onPoseAvailabilityChange,
  onMaterialRegionsChange,
  onReportCaptureReady,
  chrome = { tools: true, views: true },
}: {
  editor: Editor;
  onExit: () => void;
  onPoseAvailabilityChange?: (enabled: boolean, reason?: string) => void;
  onMaterialRegionsChange?: (regions: MaterialRegionMap) => void;
  onReportCaptureReady?: (capture: SceneCapture | null) => void;
  chrome?: { tools: boolean; views: boolean };
}) {
  const host = useRef<HTMLDivElement>(null),
    stage = useRef<Stage | null>(null),
    latest = useRef(editor);
  latest.current = editor;
  const materialRegionsRef = useRef(onMaterialRegionsChange);
  materialRegionsRef.current = onMaterialRegionsChange;
  const jointGesture = useJointGesture(editor);
  const [collisionChecking, setCollisionChecking] = useState(false);
  const [simulationActive, setSimulationActive] = useState(false);
  const [isolatedId, setIsolatedId] = useState<string | null>(null);
  const [collisionBounds, setCollisionBounds] = useState(false);
  const getStage = useCallback(() => stage.current, []);
  const [collisionFindings, setCollisionFindings] = useState<
    readonly CollisionFinding[]
  >([]);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loadingModels, setLoadingModels] = useState(false),
    [explosion, setExplosion] = useState(0),
    [capturing, setCapturing] = useState(false),
    [presentationCaption, setPresentationCaption] = useState(""),
    [presenting, setPresenting] = useState(false),
    [mode, setMode] = useState<"translate" | "rotate" | "scale">("translate"),
    [grid, setGrid] = useState(true),
    [boxSelect, setBoxSelect] = useState(false);
  const captureBlocked = useRef(false);
  captureBlocked.current = presenting || capturing || !!explosion || simulationActive;
  useEffect(() => {
    const enabled =
      !presenting && !capturing && !explosion && !simulationActive;
    onPoseAvailabilityChange?.(
      enabled,
      enabled
        ? undefined
        : simulationActive
          ? "Reset or keep the simulation pose before editing."
          : "Return to the assembled editing view to pose parts.",
    );
    if (!enabled) jointGesture.cancel();
    return () => onPoseAvailabilityChange?.(true);
  }, [
    presenting,
    capturing,
    explosion,
    simulationActive,
    onPoseAvailabilityChange,
    jointGesture.cancel,
  ]);
  useEffect(() => {
    if (!host.current) return;
    let mounted = true;
    setLoadingModels(false);
    setCollisionFindings([]);
    setIsolatedId(null);
    setSimulationActive(false);
    setExplosion(0);
    setCapturing(false);
    setPresentationCaption("");
    setPresenting(false);
    try {
      stage.current = createStage(host.current, {
        select: (id) => latest.current.setSelection(id),
        selectItems: (ids, additive) =>
          latest.current.selectItems(ids, additive),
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
        collisions: (findings) => {
          if (mounted) setCollisionFindings(findings);
        },
        isolation: (id) => {
          if (mounted) setIsolatedId(id);
        },
        materialRegions: (regions) => {
          if (mounted) materialRegionsRef.current?.(regions);
        },
        failure: (message) => {
          if (mounted) setError(message);
        },
      });
      stage.current.update(
        latest.current.project,
        latest.current.selectedIds,
        latest.current.partSelection,
        latest.current.activeRobotControlId,
      );
      stage.current.fit();
      setError("");
      setMode("translate");
      setBoxSelect(false);
      setGrid(true);
    } catch {
      setError(
        "3D is unavailable in this browser. Enable WebGL or use the 2D workspace; your saved concept is still available.",
      );
    }
    return () => {
      mounted = false;
      stage.current?.dispose();
      materialRegionsRef.current?.({});
      stage.current = null;
    };
  }, [editor.project.id]);
  useEffect(() => {
    if (!onReportCaptureReady || !stage.current) return;
    const currentStage = stage.current;
    let reportCapturing = false;
    onReportCaptureReady({
      projectId: editor.project.id,
      capture: async (snapshot) => {
        const expected = renderingSignature(snapshot);
        const checkOwner = () => {
          if (stage.current !== currentStage || latest.current.project.id !== snapshot.id)
            throw Error("The report's 3D workspace has closed or changed.");
          if (latest.current.isGesturing || captureBlocked.current)
            throw Error("Finish the active preview or presentation before capturing a report view.");
          if (renderingSignature(latest.current.project) !== expected)
            throw Error("The scene changed after this report opened. Reopen the report to capture the new design.");
        };
        checkOwner();
        if (reportCapturing) throw Error("A report view is already being captured.");
        reportCapturing = true;
        try {
          const blob = await currentStage.capturePng();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(Error("The 3D report image could not be read."));
            reader.onload = () => typeof reader.result === "string"
              ? resolve(reader.result) : reject(Error("The 3D report image is invalid."));
            reader.readAsDataURL(blob);
          });
          checkOwner();
          return dataUrl;
        } finally {
          reportCapturing = false;
        }
      },
    });
    return () => onReportCaptureReady(null);
  }, [editor.project.id, onReportCaptureReady]);
  useEffect(() => {
    if (simulationActive) return;
    stage.current?.update(
      editor.project,
      editor.selectedIds,
      editor.partSelection,
      editor.activeRobotControlId,
    );
  }, [
    editor.project,
    editor.selectedIds,
    editor.partSelection,
    editor.activeRobotControlId,
    simulationActive,
  ]);
  useEffect(() => {
    stage.current?.setBoxSelectMode(boxSelect);
  }, [boxSelect, editor.project.id]);
  useEffect(() => {
    stage.current?.setCollisionChecking(collisionChecking);
  }, [collisionChecking, editor.project.id]);
  useEffect(() => {
    stage.current?.setCollisionBounds(collisionBounds);
  }, [collisionBounds, editor.project.id]);
  return (
    <section className="spatial-area" aria-label="3D workspace">
      <div className="canvas-header" hidden={!chrome.views}>
        <div className="canvas-heading">
          <Box size={16} />
          <span>3D concept</span>
        </div>
        <div className="view-controls" inert={simulationActive}>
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
          <div hidden={!chrome.tools}>
            <SimulationPanel
              key={editor.project.id}
              editor={editor}
              getStage={getStage}
              onActiveChange={setSimulationActive}
            />
            <CollisionPanel
              enabled={collisionChecking}
              onEnabledChange={setCollisionChecking}
              findings={collisionFindings}
              suspended={explosion > 0 || capturing || presenting}
              loading={loadingModels}
              onFocus={(finding) => stage.current?.focusCollision(finding)}
              onIsolate={(finding) =>
                stage.current?.setCollisionIsolation(finding)
              }
              isolatedId={isolatedId}
              showBounds={collisionBounds}
              onBoundsChange={setCollisionBounds}
              selectionDisabled={editor.isGesturing}
              onSelect={(target) => {
                if (editor.isGesturing) return;
                if (target.partId)
                  editor.selectRobotPart(target.itemId, target.partId);
                else editor.setSelection(target.itemId);
              }}
            />
          </div>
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
            <small>
              {boxSelect
                ? "Drag a box to select assets · Shift adds · Hold Space to orbit"
                : "Drag to orbit · Shift+drag box-selects · Scroll to zoom"}
            </small>
          </div>
          {!simulationActive && (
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
          )}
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
                disabled={
                  explosion > 0 || capturing || presenting || simulationActive
                }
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
              title="Box select whole assets"
              aria-label="Box select whole assets"
              aria-pressed={boxSelect}
              disabled={
                explosion > 0 || capturing || presenting || simulationActive
              }
              className={boxSelect ? "active" : ""}
              onClick={() => {
                setBoxSelect(!boxSelect);
                stage.current?.setBoxSelectMode(!boxSelect);
              }}
            >
              <BoxSelect size={20} />
            </button>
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
            <span className="toolbar-divider" />
            <SelectionDeleteButton editor={editor} />
            <ShortcutReference />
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
