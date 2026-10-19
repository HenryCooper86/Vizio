import { useEffect, useRef } from "react";
import { ChevronRight, RotateCcw } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { ComponentItem } from "../model/types";
import type { RobotPartSelection } from "../robotics/types";
import { robotAssembly } from "../robotics/registry";
import { useJointGesture } from "../robotics/useJointGesture";
import { NumberField } from "./Fields";
import { MaterialFields } from "./MaterialFields";
import type { MaterialRegionMap } from "../model/materials";
export function RobotPartInspector({
  editor,
  item,
  selection,
  poseEnabled,
  disabledReason,
  mode = "2d",
  materialRegions = {},
}: {
  editor: Editor;
  item: ComponentItem;
  selection: RobotPartSelection;
  poseEnabled: boolean;
  disabledReason?: string;
  mode?: "2d" | "3d";
  materialRegions?: MaterialRegionMap;
}) {
  const rig = robotAssembly(item.asset)!,
    part = rig.parts.find((p) => p.id === selection.partId)!,
    gesture = useJointGesture(editor),
    pointer = useRef<number | null>(null),
    keyboard = useRef(false);
  const disabled = !!item.locked || !poseEnabled;
  useEffect(() => {
    gesture.cancel();
    pointer.current = null;
    keyboard.current = false;
  }, [disabled, selection.itemId, selection.partId, gesture.cancel]);
  const controls = rig.controls.filter((c) =>
    part.drives.some((d) => d.controlId === c.id),
  );
  return (
    <section
      className="robot-part-inspector"
      aria-label="Robot part properties"
    >
      <div className="robot-breadcrumb">
        <button
          aria-label={`Select whole ${item.label}`}
          onClick={() => editor.setSelection(item.id)}
        >
          {item.label}
        </button>
        <ChevronRight size={14} />
        <strong>{part.label}</strong>
      </div>
      <p className="muted">
        {part.parentId
          ? `Attached to ${rig.parts.find((p) => p.id === part.parentId)?.label}`
          : "Robot root"}
      </p>
      <MaterialFields
        editor={editor}
        items={[item]}
        mode={mode}
        partId={selection.partId}
        partLabel={part.label}
        materialRegions={materialRegions}
        disabled={!poseEnabled}
      />
      {!controls.length && (
        <p>This part is fixed. Select a jointed part to pose it.</p>
      )}
      {disabled && (
        <p role="status">
          {item.locked
            ? "Unlock the robot to change its pose."
            : (disabledReason ?? "Posing is unavailable in this view.")}
        </p>
      )}
      {controls.map((c) => {
        const value = item.articulation?.values[c.id] ?? c.neutral;
        return (
          <div className="robot-joint" key={c.id}>
            <button
              className={`robot-joint-name ${editor.activeRobotControlId === c.id ? "active" : ""}`}
              aria-pressed={editor.activeRobotControlId === c.id}
              onClick={() => editor.setRobotControl(c.id)}
            >
              {c.label}
            </button>
            <div className="robot-joint-value">
              <NumberField
                label={`${c.label} (${c.unit === "deg" ? "degrees" : "millimeters"})`}
                value={value}
                min={c.min}
                max={c.max}
                step={1}
                disabled={disabled}
                onCommit={(value) =>
                  editor.dispatch({
                    type: "setRobotJoint",
                    id: item.id,
                    controlId: c.id,
                    value,
                  })
                }
              />
              <span>{c.unit === "deg" ? "°" : "mm"}</span>
              <button
                className="icon-button"
                disabled={disabled}
                aria-label={`Reset ${c.label}`}
                onClick={() =>
                  editor.dispatch({
                    type: "resetRobotPose",
                    id: item.id,
                    controlIds: [c.id],
                  })
                }
              >
                <RotateCcw size={14} />
              </button>
            </div>
            <input
              type="range"
              aria-label={c.label}
              min={c.min}
              max={c.max}
              step={1}
              value={value}
              disabled={disabled}
              onPointerDown={(e) => {
                if (pointer.current !== null) {
                  e.preventDefault();
                  return;
                }
                editor.setRobotControl(c.id);
                if (gesture.begin(item.id, c.id)) {
                  pointer.current = e.pointerId;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                }
              }}
              onChange={(e) => {
                if (pointer.current !== null || keyboard.current)
                  gesture.preview(Number(e.target.value));
                else
                  editor.dispatch({
                    type: "setRobotJoint",
                    id: item.id,
                    controlId: c.id,
                    value: Number(e.target.value),
                  });
              }}
              onPointerUp={(e) => {
                if (pointer.current === e.pointerId) {
                  pointer.current = null;
                  gesture.commit();
                }
              }}
              onPointerCancel={(e) => {
                if (pointer.current !== e.pointerId) return;
                pointer.current = null;
                gesture.cancel();
              }}
              onLostPointerCapture={(e) => {
                if (pointer.current === e.pointerId) {
                  pointer.current = null;
                  gesture.cancel();
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  pointer.current = null;
                  keyboard.current = false;
                  gesture.cancel();
                } else if (
                  [
                    "ArrowLeft",
                    "ArrowRight",
                    "ArrowUp",
                    "ArrowDown",
                    "Home",
                    "End",
                    "PageUp",
                    "PageDown",
                  ].includes(e.key) &&
                  !keyboard.current
                )
                  keyboard.current = gesture.begin(item.id, c.id);
              }}
              onKeyUp={() => {
                if (keyboard.current) {
                  keyboard.current = false;
                  gesture.commit();
                }
              }}
              onBlur={() => {
                pointer.current = null;
                keyboard.current = false;
                gesture.cancel();
              }}
            />
            <div className="robot-joint-limits">
              <span>
                {c.min}
                {c.unit === "deg" ? "°" : " mm"}
              </span>
              <span>
                {c.max}
                {c.unit === "deg" ? "°" : " mm"}
              </span>
            </div>
          </div>
        );
      })}
      <button
        className="secondary-button"
        disabled={disabled || !item.articulation}
        onClick={() => editor.dispatch({ type: "resetRobotPose", id: item.id })}
      >
        <RotateCcw size={14} /> Reset robot pose
      </button>
    </section>
  );
}
