import { useEffect, useRef } from "react";
import type { Editor } from "../editor/useEditor";
import type { ComponentItem } from "../model/types";
import { robotAssembly } from "../robotics/registry";
import { evaluateRobot } from "../robotics/kinematics";
import { projectRobot, projectRobotPoint } from "../robotics/projection";
import { dot, rotateVector } from "../robotics/math";
import { useJointGesture } from "../robotics/useJointGesture";
import { itemTransform } from "./Scene";
export function RobotPartControls({
  editor,
  item,
  partId,
  activeControlId,
  canStart = () => true,
}: {
  editor: Editor;
  item: ComponentItem;
  partId: string;
  activeControlId: string | null;
  canStart?: () => boolean;
}) {
  const rig = robotAssembly(item.asset)!,
    gesture = useJointGesture(editor),
    root = useRef<SVGGElement>(null),
    drag = useRef<{
      pointer: number;
      last: number;
      value: number;
      cx: number;
      cy: number;
      sign: number;
    } | null>(null);
  const control = rig.controls.find((c) => c.id === activeControlId),
    evaluated = evaluateRobot(rig, item.articulation),
    frame = control ? evaluated.controls.get(control.id) : undefined;
  const axis = frame ? rotateVector(frame.frame.rotation, frame.axis) : null;
  const facing = axis ? dot(axis, rig.view.depth) : 0;
  const center = frame ? projectRobotPoint(rig, frame.frame.position) : [0, 0];
  useEffect(() => {
    drag.current = null;
    gesture.cancel();
  }, [item.id, activeControlId, gesture.cancel]);
  useEffect(() => {
    const cancel = () => {
      drag.current = null;
      gesture.cancel();
    };
    window.addEventListener("blur", cancel);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key);
    };
  }, [gesture.cancel]);
  const axis2d = axis
    ? [
        (dot(axis, rig.view.right) * rig.view.unitsPerMeter[0] * item.width) /
          100,
        (-dot(axis, rig.view.up) * rig.view.unitsPerMeter[1] * item.height) /
          100,
      ]
    : [0, 0];
  const gain =
    rig.parts
      .find((p) => p.id === partId)
      ?.drives.find((d) => d.controlId === control?.id)?.gain ?? 1;
  const angle = (e: React.PointerEvent) => {
    const ctm = root.current?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    if (control?.unit === "mm")
      return (
        (((p.x * axis2d[0] + p.y * axis2d[1]) /
          (axis2d[0] ** 2 + axis2d[1] ** 2)) *
          1000) /
        gain
      );
    return Math.atan2(
      (p.y - (center[1] * item.height) / 100) /
        (item.height * rig.view.unitsPerMeter[1]),
      (p.x - (center[0] * item.width) / 100) /
        (item.width * rig.view.unitsPerMeter[0]),
    );
  };
  const radius = 26 / editor.viewport.zoom;
  return (
    <g transform={itemTransform(item)} ref={root} data-robot-controls="true">
      <g
        transform={`scale(${item.width / 100} ${item.height / 100})`}
        pointerEvents="none"
      >
        {projectRobot(rig, item.articulation)
          .faces.filter((f) => f.partId === partId)
          .map((f) => (
            <polygon
              key={f.solidId}
              points={f.points.map((p) => p.join(",")).join(" ")}
              fill="#246bce"
              fillOpacity=".14"
              stroke="#246bce"
              strokeWidth=".6"
            />
          ))}
      </g>
      {control &&
        frame &&
        (control.unit === "deg"
          ? Math.abs(facing) >= 0.9
          : Math.hypot(...axis2d) > 1e-6) &&
        !item.locked && (
          <g
            aria-label={`Drag ${control.label}`}
            role="slider"
            aria-valuemin={control.min}
            aria-valuemax={control.max}
            aria-valuenow={
              item.articulation?.values[control.id] ?? control.neutral
            }
            tabIndex={0}
            style={{ cursor: "grab", touchAction: "none" }}
            onKeyDown={(e) => {
              if (
                ["ArrowLeft", "ArrowDown", "ArrowUp", "ArrowRight"].includes(
                  e.key,
                )
              ) {
                e.preventDefault();
                e.stopPropagation();
                editor.dispatch({
                  type: "setRobotJoint",
                  id: item.id,
                  controlId: control.id,
                  value:
                    (item.articulation?.values[control.id] ?? control.neutral) +
                    (e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 1),
                });
              }
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || !canStart()) return;
              e.stopPropagation();
              e.preventDefault();
              if (drag.current) return;
              const a = angle(e);
              if (a === null || !gesture.begin(item.id, control.id)) return;
              drag.current = {
                pointer: e.pointerId,
                last: a,
                value: item.articulation?.values[control.id] ?? control.neutral,
                cx: center[0],
                cy: center[1],
                sign: Math.sign(facing),
              };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.pointer !== e.pointerId) return;
              e.stopPropagation();
              const a = angle(e);
              if (a === null) return;
              if (control.unit === "mm") {
                d.value += a - d.last;
                d.last = a;
                gesture.preview(d.value);
                return;
              }
              const delta = Math.atan2(
                Math.sin(a - d.last),
                Math.cos(a - d.last),
              );
              d.value += ((delta * 180) / Math.PI) * d.sign;
              d.last = a;
              gesture.preview(d.value);
            }}
            onPointerUp={(e) => {
              if (drag.current?.pointer !== e.pointerId) return;
              e.stopPropagation();
              drag.current = null;
              gesture.commit();
            }}
            onPointerCancel={(e) => {
              if (drag.current?.pointer !== e.pointerId) return;
              drag.current = null;
              gesture.cancel();
            }}
            onLostPointerCapture={(e) => {
              if (drag.current?.pointer === e.pointerId) {
                drag.current = null;
                gesture.cancel();
              }
            }}
          >
            {control.unit === "deg" ? (
              <>
                <circle
                  cx={(center[0] * item.width) / 100}
                  cy={(center[1] * item.height) / 100}
                  r={radius}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={18 / editor.viewport.zoom}
                />
                <circle
                  cx={(center[0] * item.width) / 100}
                  cy={(center[1] * item.height) / 100}
                  r={radius}
                  fill="none"
                  stroke="#246bce"
                  strokeWidth={2 / editor.viewport.zoom}
                />
                <circle
                  cx={(center[0] * item.width) / 100 + radius}
                  cy={(center[1] * item.height) / 100}
                  r={5 / editor.viewport.zoom}
                  fill="white"
                  stroke="#246bce"
                  strokeWidth={1.5 / editor.viewport.zoom}
                />
              </>
            ) : (
              <g
                transform={`translate(${(center[0] * item.width) / 100} ${(center[1] * item.height) / 100}) rotate(${(Math.atan2(axis2d[1], axis2d[0]) * 180) / Math.PI})`}
              >
                <path
                  d={`M${-radius} 0H${radius}`}
                  stroke="transparent"
                  strokeWidth={18 / editor.viewport.zoom}
                />
                <path
                  d={`M${-radius} 0H${radius}`}
                  stroke="#246bce"
                  strokeWidth={2 / editor.viewport.zoom}
                />
                <circle
                  cx={radius}
                  r={6 / editor.viewport.zoom}
                  fill="white"
                  stroke="#246bce"
                  strokeWidth={2 / editor.viewport.zoom}
                />
              </g>
            )}
            <title>{control.label}: drag to pose</title>
          </g>
        )}
    </g>
  );
}
