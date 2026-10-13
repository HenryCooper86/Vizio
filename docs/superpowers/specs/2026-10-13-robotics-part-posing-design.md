# Select and pose robotics parts in 2D and 3D

Date: 2026-10-13
Status: design and native implementation plan approved by the user on 2026-10-13; implementation and independent review complete; the review finding is fixed and verified. Production release verification follows deployment.
Baseline: bb5a5641220d55cf51b24f58334fecc7163fc5d4.

## Agreed outcome

The user wants to click individual robot body parts, select them, and pose them in **both the 2D and 3D canvases**. The current robotics collection treats each robot as one selectable component. This change makes each robot a connected assembly while retaining the existing concept editor, floating panels, Lucide controls, and generic illustrative designs.

Proposed success criteria: click a forearm, see its name and joint controls, bend the elbow, and see the hand and mounted tool follow immediately. Switch views and see the same joint configuration. Save, reload, export, and Undo/Redo without losing the pose.

## Recommended approach and alternatives

Use a named hierarchy of rigid links and joints inside each robot component, with one saved set of joint values shared by both renderers. This preserves the robot as a single library asset and concept item while making its parts selectable.

Making every limb a separate top-level component would reuse whole-item transforms but permit accidental disassembly and clutter the canvas list. Keeping separate 2D and 3D poses would be easier to implement but could show different configurations after switching views. The shared assembly is the proposed approach.

## Selection and posing experience

- Clicking or tapping a visible robot part selects that named part immediately. Highlight only the selected part; use hover emphasis and a short part label on pointer devices. Decorative bolts, trim and lens surfaces belong to their nearest meaningful part rather than becoming separate objects.
- Properties shows a breadcrumb such as **Humanoid robot / Left arm / Forearm**, the part name, and the joint controls that move it. Selecting the robot breadcrumb returns to whole-robot selection and existing move/rotate/scale controls.
- Add an expandable **Parts** tree beneath robotics items in **On the canvas**. It provides keyboard and touch access to small or occluded parts and stays inside the panel's existing scroll area. Its expansion state is workspace UI state, not project content.
- A part's controls expose named axes, bounded numeric inputs and sliders, plus **Reset joint**. The robot has **Reset pose**. Fixed links remain selectable and show a clear fixed-part state; selecting the robot permits movement of the entire assembly.
- Use joint rotation handles in 3D. In 2D, offer a rotation handle for a projected joint whose axis is sufficiently aligned with the viewing direction; always provide numeric controls for every supported axis. A nearly edge-on handle is hidden instead of becoming unstable. A gripper uses an opening control rather than a rotation handle.
- Dragging a part does not translate it freely away from its joint. The selected joint moves its downstream links and mounted components together. Touch uses enlarged handles and the same Properties controls.
- Each completed slider or canvas drag is one Undo entry. Escape, pointer cancellation, interrupted gestures and project/view changes cancel the preview. Pointer capture and keyboard handling must not accidentally pan the canvas, rotate the camera, move a floating panel, or delete the whole robot.
- While a part is selected, whole-item Delete/Duplicate and scale/nudge shortcuts do not target the parent silently. Whole-item actions become available after selecting the robot breadcrumb. Locked robots allow inspection but disable pose changes. Part selection is transient and clears when its robot is deleted or replaced.
- Pose editing is available in ordinary edit mode. Presentation playback and exploded views retain inspection; pose controls are disabled until returning to the assembled edit view so an exploded display cannot be saved as a joint configuration.

## Parts covered in this release

Meaningful visible parts of all 13 robotics assets are selectable. Only articulated mechanisms have pose controls.

| Asset | Part structure and pose controls |
| --- | --- |
| Humanoid | Torso/pelvis, head/neck, left and right upper arms, forearms, hands, thighs, shins and feet. Neck, shoulder, elbow, wrist, hip, knee and ankle controls with defined axes and illustrative limits. |
| Robot dog | Body, sensor head and four named legs with upper/lower links and feet. Hip and knee articulation; feet follow the lower legs. Sensor head is fixed unless a neck joint is explicitly authored. |
| Delivery robot | Chassis, cargo enclosure, sensor mast and individual wheels. Wheel rotation; enclosure and mast are fixed. No implied autonomous driving or steering system. |
| Tracked rover | Chassis, sensor module and left/right track units. Fixed track units are selectable; continuous belt animation is outside this release. |
| Robotic arm | Base, shoulder, upper arm, elbow, forearm and wrist/tool flange, with a defined rotational chain. |
| Dexterous hand | Palm and five named fingers; each finger has a curl control driving its linked segments, with a thumb opposition control. |
| Parallel gripper | Body and two jaws; one opening value drives symmetric jaw travel. |
| Joint actuator / rotary encoder | Housing and shaft; shaft rotation is selectable and poseable. |
| Motor controller / force-torque sensor / battery / charging dock | Meaningful housings, interfaces and mounting surfaces are selectable for inspection; fixed structures do not gain invented joints. |

All angles, axes, openings and limits describe the authored illustrative geometry. They do not claim a real product's mechanical limits, collision clearance or capabilities. The first release provides direct joint posing; inverse kinematics, gait generation, physics, collision solving and hardware control are outside scope.

## Shared assembly definition and rendering

Introduce a versioned robotics assembly registry with stable part IDs, parent IDs, rest transforms, joint axes/ranges, neutral values, selectable geometry groups and mount ownership. A small renderer-independent forward-kinematics module computes local and robot-space transforms. Reject cycles and invalid part references in registry validation.

Use the same joint values, parent hierarchy and rest frame in 2D and 3D. Whole-item 2D placement and 3D placement retain their existing independence; internal articulation is shared.

### 3D

Refactor the static geometry in `roboticsParts.ts` into named link groups with correctly placed joint pivots. Every selectable mesh carries its item ID and part ID. Pose updates change link transforms without rebuilding meshes. Selection outlines and handles target the link; whole-robot selection retains the current transform root.

Normalize physical dimensions once from the neutral assembly. A bent or extended pose must never trigger new normalization or change the robot's scale. Keep rest-frame offsets available to mounting calculations and both renderers.

### 2D

Replace the robotics portrait's indivisible paths with a pose-aware vector assembly renderer. Project simplified solid geometry for each named link from its forward-kinematics transform into a fixed orthographic illustration view per asset. Use projected, depth-sorted faces and consistent style palettes; a point moving toward the viewer must foreshorten rather than become an unrelated planar rotation. The neutral pose should retain the existing robot's recognizable silhouette and visual style, although the artwork can change to support articulation.

The projection and geometry definitions are lightweight shared data and math. Do not eagerly load the full WebGL renderer or Three.js scene into the 2D startup bundle. Reuse cached primitive geometry and memoize unchanged robots; recompute projected faces only for affected assemblies. Keep vector output portable and available without WebGL.

Map projected geometry to the asset's neutral reference frame. Pose changes must not rescale the robot to fit its old box. Recompute visible bounds for fit-to-content, hit testing, selection, labels and image exports so extended limbs remain selectable and do not get clipped. A robot's ordinary item transform applies after this local projection.

## Mounted sensors, hands and tools

Bind each robot mounting point to its owning named link and a link-local anchor. For example, a head sensor follows neck motion, a wrist tool follows the entire arm chain, and a payload on the dog body follows the body.

Existing host IDs and mount IDs remain valid. Neutral mount locations remain compatible with existing projects. The shared kinematics output supplies posed anchors in both dimensions; renderer geometry and mount definitions must use the same rest-frame normalization.

Preserve the ancestor-first mounted-component recomputation added in bb5a564. An arm → force/torque sensor → gripper → moving jaw sequence must propagate correctly in one edit, independently of canvas item order. User mount adjustments remain local to the moving mount frame. Existing power/data connections continue to reference concept components; internal body parts do not silently become new electrical components or ports.

## Project state and compatibility

- Add optional robotics articulation data to component items: an assembly version and a bounded record of stable joint IDs with finite values. Neutral values can be omitted. Articulation is part of history, revisions, duplication, JSON, bundles and share links.
- Keep transient selected-part identity separate from project data and from the existing whole-item selection list. Maintain a validated relationship between the selected item and selected part; grouped whole-item selection and connection selection continue to work.
- Add explicit editor commands for joint edits and pose resets. Validate IDs against the selected asset's assembly, clamp finite values to the authored ranges, and reject invalid values without modifying the current project.
- Old projects without articulation open in the neutral pose. Use a new document schema version for articulated data, migrate versions 1–3 without changing their content, and reject unsupported future versions with an actionable message. This prevents older releases from silently accepting and discarding a saved pose.
- Do not serialize derived matrices, selection highlights, handles, projected faces or other caches. Derive all views and mount positions from the saved joint values.
- Handle removal, duplication, Undo/Redo, revision restore and project switching without stale selected-part references. Root locks apply to descendants.

## Exports and presentation

The 2D canvas, PNG and SVG share the posed vector renderer. Exported artwork includes all visible links and mounted parts, with no interaction overlays. 3D screenshots and presentation recording use the same current articulation. JSON/bundles/share links retain editable joint values; revisions and their comparison must recognize pose edits.

Engineering review and wiring exports retain the robot as one component and mounted hardware as their existing separate components. Include a compact articulation summary where useful for review rather than inventing one bill-of-materials entry for every decorative mesh. Reports continue to describe illustrative concepts.

## Acceptance checks

1. Select visible body parts directly in both views; inspect hidden/small parts through the Parts tree with keyboard and touch-sized controls.
2. Bend a humanoid elbow and knee, pose a dog leg, rotate the robotic arm wrist, curl a hand finger, open the gripper and rotate an actuator shaft. Verify each intended downstream chain and fixed upstream link.
3. Change joint values in 2D, switch to 3D and back, and confirm the same values and corresponding geometry. Include non-planar poses and projected-axis singularities.
4. Mount a camera to a moving head and a gripper through a force sensor to an arm. Move multiple joints and the robot root; verify all descendant placements in both views, with reversed item order and after reload.
5. Undo/Redo and cancel pointer, slider and keyboard gestures; ensure one completed gesture creates one history entry. Test root locks, whole-item grouping, switching views/projects, deletion and duplication.
6. Open legacy neutral projects, malformed joint payloads, future schema versions and saved articulated concepts. Verify safe migration, finite bounded values and clear failure behavior.
7. Export and reimport an articulated bundle/JSON; check shared links and revisions. Inspect SVG/PNG/3D images for matching poses, complete bounds and absent handles.
8. Check realistic, CAD and stylized rendering, occlusion, no automatic resizing while posing, and no overlay interference with ports or panel snapping.
9. Check mobile at 320 and 390 px, tablet and desktop. Parts trees and Properties must scroll without horizontal overflow; direct touch and pointer cancellation need automated coverage plus browser input checks.
10. Measure a scene with ten articulated robots and mounted parts during joint dragging. Keep mesh allocation out of per-frame 3D updates and avoid recomputing unrelated 2D robots. Record the measured browser environment and results.
11. Run focused regressions, the full frontend/server suites, production build and an independent review before merging. After approval and implementation, use the established main-branch deployment workflow and verify the production release.

## Delivery sequence

After design approval, write the implementation plan around shared registry/math and persistence first, then 3D articulation, 2D projection/hit testing, selection/Properties/tree controls, mounted descendants and export integration, followed by browser verification and final review. Native execution remains the user's selected implementation approach; use an independent reviewer for the completed patch.
