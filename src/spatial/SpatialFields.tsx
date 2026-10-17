import type { Editor } from "../editor/useEditor";
import type { Item, Pose3D } from "../model/types";
import { NumberField } from "../components/Fields";
import { poseFor } from "./layout";
export function SpatialFields({
  editor,
  item,
  enabled = true,
}: {
  editor: Editor;
  item: Item;
  enabled?: boolean;
}) {
  const pose = poseFor(item, editor.project);
  return (
    <div className="spatial-fields">
      <div className="section-title">3D placement</div>
      <div className="field-grid">
        {(
          [
            ["x", "X"],
            ["y", "Height"],
            ["z", "Z"],
            ["rx", "Pitch"],
            ["ry", "Yaw"],
            ["rz", "Roll"],
            ["scale", "Scale"],
          ] as [keyof Pose3D, string][]
        ).map(([key, label]) => (
          <label className="number-field" key={key}>
            <span>{label}</span>
            <NumberField
              label={`3D ${label}`}
              value={pose[key]}
              disabled={item.locked || !enabled}
              precision={key.startsWith("r") ? 2 : 3}
              step={key.startsWith("r") ? 5 : key === "scale" ? 0.01 : 0.001}
              min={key === "scale" ? 0.05 : undefined}
              max={key === "scale" ? 20 : undefined}
              onCommit={(value) =>
                editor.dispatch({
                  type: "spatial",
                  id: item.id,
                  pose: { ...pose, [key]: value },
                })
              }
            />
          </label>
        ))}
      </div>
      <p>
        Positions in metres; angles in degrees. 3D placement is independent of
        the 2D layout.
      </p>
    </div>
  );
}
