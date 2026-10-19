# Robotics Part Selection and Posing Implementation Plan

> Historical implementation plan: the completed/reviewed delivery is recorded at the end; original step checkboxes are not the current backlog. See the [roadmap](../../roadmap.md) and [verification](../../verification.md) for current scope, later material work and exercised checks.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. The user has selected native execution; implementation stays in this chat, followed by one independent whole-branch review.

**Goal:** Select meaningful robotics parts directly in either canvas, pose their joints, and preserve one shared articulation through mounted components, history, persistence and exports.

**Architecture:** Store bounded joint values on each robot component. A renderer-independent assembly registry and forward-kinematics evaluator drive named 3D link groups, projected 2D vector faces and moving mount anchors. Transient part selection extends the editor without turning limbs into independent project items.

**Tech Stack:** Existing React, TypeScript, Three.js, SVG, Zod, Vitest and Testing Library. No new runtime dependency.

**Spec:** [Approved robotics posing design](../specs/2026-10-13-robotics-part-posing-design.md).

## Global Constraints

- The user wants to click individual robot body parts, select them, and pose them in **both the 2D and 3D canvases**.
- Use the same joint values, parent hierarchy and rest frame in 2D and 3D.
- Whole-item 2D placement and 3D placement retain their existing independence; internal articulation is shared.
- Meaningful visible parts of all 13 robotics assets are selectable. Only articulated mechanisms have pose controls.
- Old projects without articulation open in the neutral pose.
- Do not serialize derived matrices, selection highlights, handles, projected faces or other caches.
- Each completed slider or canvas drag is one Undo entry.
- Locked robots allow inspection but disable pose changes.
- Do not eagerly load the full WebGL renderer or Three.js scene into the 2D startup bundle.
- Native execution, existing studio layout and Lucide icons. Preserve panel scrolling/snapping and keyboard focus behavior.
- Use the configured henry identity. Commit messages have no AI attribution or co-author trailers. Commit/push main and deploy through the established workflow after final review.

## Review Focus

1. A limb extends outside its neutral box or a selected axis becomes edge-on: geometry stays selectable, export bounds expand, and unstable handles disappear (Tasks 4 and 7).
2. A selected part belongs to a locked/grouped robot when Delete, arrows or Duplicate are invoked: no unexpected parent/group modification (Tasks 3 and 6).
3. Multiple robot instances share cached geometry: posing one never changes another; nested tools update in either item order (Tasks 1, 5 and 8).
4. A drag is interrupted by pointer cancellation, a mode/project switch, or presentation playback: no preview is persisted and controls regain input (Tasks 3, 6 and 7).
5. A version-3 document has mount adjustments or a version-4 payload contains unknown/nonfinite joint values: legacy content remains compatible, malformed content cannot overwrite the open project (Tasks 2, 5 and 8).

## Baseline and execution setup

The product baseline is `bb5a564`; design document commit is `d40fbdd`. At execution, inspect current main and attached worktrees, then use `superpowers:using-git-worktrees` to create a managed worktree based on the approved-plan commit. Preserve unrelated checkouts. Install with `npm ci`, run the existing frontend suite (currently 799 tests) and `npm run build`, and save baseline logs under ignored `.superpowers/verification/2026-10-13/`. Read this plan and its spec before code changes. Each task follows red → minimal implementation → green → scoped commit.

## Files and responsibility boundaries

| Area | Files |
| --- | --- |
| Pure assembly contracts/math | New `src/robotics/types.ts`, `math.ts`, `kinematics.ts`, `registry.ts` and focused tests |
| Authored rigs and shared primitive solids | New `src/robotics/assemblies/{humanoid,quadruped,mobile,arm,tools,fixed}.ts`, `primitives.ts`; migrate geometry from `src/spatial/roboticsParts.ts` |
| Pose validation and history | New `src/robotics/state.ts`; modify `src/model/{types,schema,projects}.ts`, `src/editor/{commands,useEditor}.ts` and their tests |
| Vector projection/bounds | New `src/robotics/projection.ts`, `RobotDrawing.tsx`; modify `src/assets/{RoboticsArt,ComponentArt}.tsx`, `src/canvas/Scene.tsx`, `src/editor/geometry.ts` |
| Part selection and controls | New `src/components/{RobotPartInspector,RobotPartTree}.tsx`, `src/robotics/useJointGesture.ts`, `src/canvas/RobotPartControls.tsx`, `src/spatial/robotJointControls.ts`; modify Canvas, Inspector, ItemList, stage, SpatialCanvas and keyboard entry points |
| Mount anchors | New `src/robotics/mounts.ts`; modify `src/assets/{roboticsMounts,interactions}.ts` |
| Integration | Modify export/review, revision comparison, import/storage feedback and tests where necessary; document evidence in `docs/verification.md` |

Keep the existing large canvas/stage files as orchestration points. Put joint math, rendering and pointer lifecycle in the focused modules above.

## Stable interfaces used by the tasks

Define these exports in Task 1. Import them from `src/robotics/types.ts`; the pure modules must not import React, Three.js, catalog or project modules at runtime.

```ts
export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number]; // x,y,z,w
export type Frame = { position: Vec3; rotation: Quat };
export type RobotArticulation = { version: 1; values: Record<string, number> };
export type RobotPartSelection = { itemId: string; partId: string };
export type RobotControl = {
  id: string; label: string; ownerPartId: string;
  unit: 'deg' | 'mm'; min: number; max: number; neutral: number;
};
export type RobotDrive = { controlId: string; axis: Vec3; gain: number };
export type RobotSolid = {
  id: string; frame: Frame;
  shape: { kind: 'box'; size: Vec3 } |
         { kind: 'cylinder'; radius: number; length: number; segments: number };
  finish: 'shell' | 'accent' | 'metal' | 'dark' | 'glass' | 'rubber';
};
export type RobotPart = {
  id: string; label: string; parentId: string | null;
  rest: Frame; drives: readonly RobotDrive[];
  solids: readonly RobotSolid[];
};
export type RobotAssembly = {
  asset: string; version: 1;
  parts: readonly RobotPart[]; controls: readonly RobotControl[];
  // Neutral frame only: never recalculate while posing.
  view: { right: Vec3; up: Vec3; depth: Vec3;
          origin: readonly [number, number]; unitsPerMeter: readonly [number, number] };
};
export type RobotEvaluation = {
  frames: ReadonlyMap<string, Frame>;
  // Frame before each control is applied, for axis handles and ordered multi-axis joints.
  controls: ReadonlyMap<string, { frame: Frame; axis: Vec3 }>;
};
```

A control can drive several parts (finger curl or coupled gripper jaws). Apply a part's drives in declared order. Each drive rotates by degrees or translates by millimetres, with `gain` providing direction/coupling. Rest transforms use metres in a centered, fixed robot frame. Geometry stays in part-local coordinates. Define pure `composeFrame(a,b)`, `inverseFrame(frame)`, `transformPoint(frame,p)`, `rotateVector(q,v)`, `axisAngle(axis,degrees)` and `identityFrame()` in `math.ts`.

### Task 1: Author stable assemblies and evaluate their joints

**Files:** Create the pure types/math/kinematics/registry/assemblies/primitives files and `src/robotics/kinematics.test.ts`, `registry.test.ts`.

**Interfaces:** `robotAssembly(asset: string): RobotAssembly | undefined`; `evaluateRobot(rig: RobotAssembly, state?: RobotArticulation): RobotEvaluation`; `solidFaces(solid: RobotSolid): readonly (readonly Vec3[])[]`. Registry validation is exported as `validateRobotAssembly(rig: RobotAssembly): void` and throws for duplicate IDs, missing parents/control owners, cycles, nonfinite transforms or invalid axes/ranges.

- [ ] Write a failing synthetic-chain test before authoring production data. Use an analytic fixture with a shoulder at the origin, forearm rest position `[1,0,0]` and hand rest position `[1,0,0]`; put a Z-axis `bend` drive on the forearm. At 90°, hand origin must be `[1,1,0]`, while shoulder remains fixed. Construct the fixture directly from the interfaces above, without production geometry.

```ts
const out = evaluateRobot(rig, { version: 1, values: { bend: 90 } });
expect(out.frames.get('hand')!.position[0]).toBeCloseTo(1);
expect(out.frames.get('hand')!.position[1]).toBeCloseTo(1);
expect(out.frames.get('shoulder')).toEqual(identityFrame());
expect(evaluateRobot(rig).frames.get('hand')!.position).toEqual([2,0,0]);
```

- [ ] Run `npx vitest run src/robotics/kinematics.test.ts`; confirm missing evaluator failure.
- [ ] Implement iterative parent-first evaluation, storing frames per call. For each part start with `composeFrame(parentFrame, part.rest)`, then apply drives. Record the first owning drive's pre-control world frame for its handle. Degrees use axis-angle quaternions; millimetres use `axis * value * gain / 1000`. Never mutate registry data.

```ts
const value = state?.values[control.id] ?? control.neutral;
const delta = control.unit === 'deg'
  ? { position: [0,0,0] as const, rotation: axisAngle(drive.axis, value * drive.gain) }
  : { position: drive.axis.map(n => n * value * drive.gain / 1000) as unknown as Vec3,
      rotation: [0,0,0,1] as const };
frame = composeFrame(frame, delta);
```

- [ ] Port the existing box/cylinder/beam geometry into named link-local solids. Represent beams as rotated cylinders between endpoints, with both renderers reading the same solids. Retain accents and meaningful surface details; group trim with its owning part. Normalize neutral geometry once to the catalog's physical envelope and bake that normalization into rest frames, primitive dimensions and mount calibration. Pose updates must use rigid transforms, not nonuniform scaling of a rotating link.
- [ ] Author all 13 rigs using this control table. Prefix left/right or leg names consistently; `root`, `left-forearm`, `left-elbow.flexion`, `wrist.pitch`, `gripper.opening`, and `shaft.rotation` are stable IDs. Positive flexion bends the intended link; verify signs against the model.

| Rig | Controls and authored limits |
| --- | --- |
| Humanoid | Neck yaw ±70°, pitch −35..45°; each shoulder pitch −120..120°, roll −90..90°; elbow flexion 0..140°; wrist pitch ±60°; hip pitch −90..90°, roll ±35°; knee 0..135°; ankle pitch ±35°. Neutral0. |
| Robot dog | `front-left`, `front-right`, `rear-left`, `rear-right`: hip pitch ±60°, roll ±35°, knee flexion0..120°. Rest geometry contains its existing bent stance; values are deltas from it. |
| Delivery robot | Four individual wheels, rotation −180..180°; fixed cargo/mast/chassis. |
| Tracked rover | Fixed chassis, sensor and left/right track units; no belt DOF. |
| Robotic arm | Base yaw ±180°, shoulder pitch ±90°, elbow flexion0..140°, wrist pitch ±90°, wrist roll ±180°; preserve existing neutral bent geometry. |
| Hand | Five finger curl values0..90°; three phalanges per finger use gains1,0.8,0.6; thumb opposition0..60°. |
| Gripper | Opening0..80mm, neutral40mm; each jaw driven in opposite directions by half the opening. |
| Actuator/encoder | Shaft rotation−180..180°, neutral0. |
| Controller/force sensor/battery/dock | Fixed semantic parts for inspection; no invented articulation. |

- [ ] Add registry assertions for all13 IDs, acyclic hierarchy, normalized axes, finite valid solids, unique semantic labels within sibling sets, correct owners and range coverage. Test reversed definition order, independent two-instance evaluations, coupled finger/jaw motion and a cyclic fixture rejection.
- [ ] Run `npx vitest run src/robotics/kinematics.test.ts src/robotics/registry.test.ts`, then commit `Add robotics assembly definitions and joint evaluation`.

### Task 2: Persist articulation safely and edit it through history

**Files:** Create `src/robotics/state.ts`, `state.test.ts`, `src/model/articulation.test.ts`, `src/editor/articulation.test.ts`; modify model types/schema/projects, editor commands, storage repository and version-specific tests.

**Interfaces:** `readArticulation(asset: string, input: unknown): RobotArticulation | undefined` throws for unsupported rig/version/IDs or invalid numeric input and clamps finite out-of-range values. `editRobotJoint(item: ComponentItem, controlId: string, value: number): ComponentItem` returns the original for invalid commands/locks/no change. Commands: `{type:'setRobotJoint', id, controlId, value}` and `{type:'resetRobotPose', id, controlIds?: string[]}`; absence of controlIds resets the whole rig. Normalize neutral entries away.

- [ ] Write failing round-trip and command/history tests. Build a robot using `makeComponent('humanoid',{x:0,y:0})`, add it to `createProject()`, then use the new command. Check finite clamps, unknown IDs, NaN/Infinity, locks, reset, duplication and one-entry history semantics.

```ts
const posed = applyCommand(project, {
  type: 'setRobotJoint', id: robot.id, controlId: 'left-elbow.flexion', value: 60,
});
expect(parseProject(JSON.parse(JSON.stringify(posed)))).toEqual(posed);
expect(applyCommand(posed, { type:'setRobotJoint', id:robot.id,
  controlId:'left-elbow.flexion', value:NaN })).toBe(posed);
```

- [ ] Run `npx vitest run src/model/articulation.test.ts src/editor/articulation.test.ts`; confirm red.
- [ ] Add optional `articulation?: RobotArticulation` to `ComponentItem`. Use schemaVersion4 for new projects. Extend legacy normalization1/2→3→4 with neutral articulation omitted; preserve existing normalization and unknown-field rejection. Validate a bounded object with at most64 joint keys and safe own-property lookups. Throw a clear newer-version message for versions above4; preserve the current import on failure.
- [ ] Implement the state boundary and command dispatch without importing renderers. Use registry min/max/neutral to normalize values; invoke existing recomputeBindings after a valid edit. Changing asset or deleting a component clears invalid part state later in Task3; model data validation must never accept a rig from a different asset.

```ts
const control = rig.controls.find(c => c.id === controlId);
if (item.locked || !control || !Number.isFinite(value)) return item;
const nextValue = Math.max(control.min, Math.min(control.max, value));
const values = { ...item.articulation?.values };
if (nextValue === control.neutral) delete values[controlId];
else values[controlId] = nextValue;
```

- [ ] Extend existing storage migration backup logic to back up version3 before conversion without overwriting prior backups. Test migration preserves mounted offsets, project identity, existing poses, timestamps, reports and links. Test unsupported assembly version, `__proto__`/unknown keys and a payload over64 entries. Update exact version expectations only where migration deliberately changed.
- [ ] Run new tests plus `src/model`, `src/storage/repository.test.ts`, `src/editor/commands.test.ts`, `src/editor/history.test.ts`; run `npm run build`. Commit `Persist robot joint poses with document migration`.

### Task 3: Add transient part selection and safe editor gestures

**Files:** Modify `src/editor/useEditor.ts` and the keyboard handler in `src/App.tsx`; create `src/robotics/useJointGesture.ts`, `src/robotics/useJointGesture.test.tsx` and `src/editor/part-selection.test.tsx`.

**Interfaces:** Extend `Editor` with `partSelection: RobotPartSelection | null`, `selectRobotPart(itemId:string, partId:string):void`, `clearRobotPart():void`, `activeRobotControlId:string | null`, and `setRobotControl(controlId:string):void`. Validate that the active control participates in the selected part; default to its first control and clear it with part selection. Add `useJointGesture(editor: Editor)` exposing `begin(itemId,controlId)`, `preview(value)`, `commit()`, `cancel()`; use the existing editor gesture/history machinery. No independent pose store.

- [ ] Write a failing hook test selecting a forearm, selecting the whole robot, and switching projects. Part selection sets the parent as primary but selects only that robot, even if it belongs to a group. Selecting the root through existing item selection restores normal group semantics. With a part selected, Delete, Duplicate and arrow-nudge shortcuts must leave the project unchanged.
```ts
const { result } = renderHook(() => useEditor(project));
act(() => result.current.selectRobotPart(robot.id, 'left-forearm'));
expect(result.current.partSelection).toEqual({ itemId:robot.id, partId:'left-forearm' });
expect(result.current.selectedIds).toEqual([robot.id]);
act(() => result.current.replaceProject(createProject('Another concept')));
expect(result.current.partSelection).toBeNull();
```

Create `project` and `robot` inside this test with the existing factory functions, adding the robot to `project.items`. Import `act`/`renderHook` from Testing Library. Add App-level key events for the guarded shortcut cases described above.

- [ ] Run `npx vitest run src/editor/part-selection.test.tsx src/robotics/useJointGesture.test.tsx`; confirm red before modifying selection.
- [ ] Validate part membership on selection and after Undo/Redo/deletion/revision restore. Existing `setSelection` clears the selected part; `selectRobotPart` bypasses group expansion and stores a valid item/part pair. Clear stale references without changing project data or creating history.
- [ ] Use one gesture base per pointer/slider operation. Ignore a second pointer. Store item/control IDs with the gesture and reject previews after target/view/project changes. Route Escape, blur/cancel and unmount through cancel; release commits once. Numeric text input commits on Enter/blur and cancels on Escape, following existing inspector draft rules.

```ts
editor.beginGesture();
editor.previewGesture({ type:'setRobotJoint', id:itemId, controlId, value });
// pointerup: editor.commitGesture(); pointercancel/Escape: editor.cancelGesture();
```

- [ ] Add tests for locked/grouped robots, selected parts disappearing after Undo, a slider cancelled on project switch, pointer cancellation before release, and no autosave of transient selection/preview. Run focused editor/App tests, then commit `Add robot part selection and joint gesture history`.

### Task 4: Render posed vectors and include their full bounds

**Files:** Create `src/robotics/projection.ts`, `projection.test.ts`, `RobotDrawing.tsx`, `RobotDrawing.test.tsx`; modify RoboticsArt/ComponentArt, Scene, editor geometry and relevant export tests.

**Interfaces:** `projectRobot(rig: RobotAssembly, state?: RobotArticulation): RobotProjection`, where `RobotProjection` contains `faces: readonly {partId:string; solidId:string; points:readonly [number,number][]; depth:number; normal:Vec3; finish:RobotSolid['finish']}[]` and `bounds:{x:number;y:number;width:number;height:number}` in the neutral100×100 artwork frame. Export `projectRobotPoint(rig, point:Vec3):[number,number]` and `robotLocalBounds(item:ComponentItem):Bounds | undefined`. Export the `RobotProjection` type from projection.ts. `RobotDrawing({asset,color,style,articulation})` renders vector faces with `data-robot-part-id` and no interaction overlays.

- [ ] Write failing tests projecting an analytic articulated chain and a full humanoid with an extended arm. Assert finite projected points, expected direction/foreshortening, stable neutral scale, changed bounds and independent results for two instances. Render two different poses and assert SVG face coordinates differ, not merely a metadata attribute.
- [ ] Run `npx vitest run src/robotics/projection.test.ts src/robotics/RobotDrawing.test.tsx`; confirm red.
- [ ] Project transformed primitive faces orthographically. For each point use the registry right/up vectors and fixed origin/unitsPerMeter; sort visible faces back-to-front with stable solid/face keys. Split box faces into triangles where needed for depth ordering; cylinders use bounded segmentation. For close/intersecting surfaces use deterministic triangle depth ordering and verify occlusion visually. Never rasterize or add Three.js to the projection module.

```ts
const x = rig.view.origin[0] + dot(world, rig.view.right) * rig.view.unitsPerMeter[0];
const y = rig.view.origin[1] - dot(world, rig.view.up) * rig.view.unitsPerMeter[1];
const depth = dot(world, rig.view.depth);
```

Define `dot(a:Vec3,b:Vec3):number` in math.ts. Use transformed normals for face visibility and style shading. Realistic uses directional shading, CAD uses pale fills/edges, stylized uses flat palette fills. Transparent decorative glass must not hide the owning body-part hit target.

- [ ] Pass articulation from Scene to ComponentArt/RoboticsArt. Memoize projection by immutable assembly/state reference so unrelated items do not recompute. Library thumbnails use neutral state and the same renderer. Keep exact original asset IDs and item metadata.
- [ ] Add robot visual bounds alongside the neutral item layout rectangle. Use posed bounds for content fitting, hit/selection outlines and label placement; preserve the neutral frame as the item transform and port anchor reference. Reuse the same bounds in SVG/PNG exports. Extended limbs must be clickable beyond width/height; screen/canvas scaling must be applied only once.
- [ ] Test rotated/scaled 2D items, bounds outside the original rectangle, all styles, portable SVG without image references, CAD edges and deterministic layer order. Run projection/drawing/Scene/geometry/export tests and build; inspect the main bundle dependency graph for accidental Three.js inclusion. Commit `Render shared robot articulation as portable vectors`.

### Task 5: Make mounted components follow moving links

**Files:** Create `src/robotics/mounts.ts`, `mounts.test.ts`; modify `src/assets/roboticsMounts.ts`, `interactions.ts` and mount adjustment tests.

**Interfaces:** `robotMountFrame(asset:string, mountId:string, state?:RobotArticulation):Frame | undefined` returns the current robot-local anchor. `robotMountDelta2d(asset:string,mountId:string,state?:RobotArticulation):{dx:number;dy:number;rotation:number} | undefined` returns a delta from the neutral projected anchor. Keep existing public mount IDs/accepted assets and `MountBinding` data stable.

- [ ] Write failing mounted-chain tests using `makeComponent`, `applyCommand` and `parseProject`: humanoid head→camera, arm tool→force sensor→gripper, and actuator shaft→encoder. Pose the owning joint and assert mounted children move in one command; reverse the project item order and assert identical results.

```ts
const next = applyCommand(boundProject, {
  type:'setRobotJoint', id:arm.id, controlId:'wrist.pitch', value:45,
});
expect(next.items.find(i => i.id === gripper.id)!.pose3d)
  .not.toEqual(boundProject.items.find(i => i.id === gripper.id)!.pose3d);
expect(parseProject(JSON.parse(JSON.stringify(next)))).toEqual(next);
```

`boundProject` in this test is built locally: arm with identity orientation/scale1 and a valid height; sensor mounted to arm's `tool`; gripper mounted to sensor's `tool`; apply the existing mount commands before the joint command. Compare numeric anchor coordinates to independently composed test transforms, not only inequality.

- [ ] Run `npx vitest run src/robotics/mounts.test.ts`; confirm red.
- [ ] Store mount ownership and a neutral robot-space frame per mount in a separate table. Assign humanoid head→head, chest/back→torso, wrists→hands and shoulder→upper arm; dog payload→body and hip→named upper leg; delivery mast→mast; rover mounts→chassis/sensor module; arm tool/camera→wrist and base→base; actuator shaft→shaft; force sensor tool→fixed flange.
- [ ] Calibrate link-local anchors using `inverse(neutralLinkFrame) * legacyRobotAnchor`. At runtime use `posedLinkFrame * calibratedLocalAnchor`. This preserves neutral 3D mount locations. For 2D use the original SVG anchor plus the projected posed-minus-neutral displacement; use the projected local orientation change for the mounted item's rotation. Never alter neutral legacy positions just because the artwork was replaced.

```ts
const linkLocal = composeFrame(inverseFrame(neutral.frames.get(partId)!), legacyAnchor);
const currentAnchor = composeFrame(posed.frames.get(partId)!, linkLocal);
```

- [ ] Extend host typing to expose optional articulation. Resolve the posed anchor inside binding recomputation and bindingAdjust2d/3d using the same functions. Rotate 2D user adjustments by the posed-minus-neutral mount orientation, retaining exact legacy offsets at neutral. In 3D convert requested adjustments through the moving link frame and back into the existing binding representation; neutral states must reproduce old semantics exactly. The existing ancestor-first traversal remains authoritative for nested component hosts.
- [ ] Test nonzero legacy adjustments, root scale/rotation, joint edits before any explicit pose3d exists, nested robot components mounted to moving links, detach retaining visible position, and byte-equivalent neutral placement values where no conversion is necessary. Run robotics/interactions/commands/schema tests; commit `Keep mounted hardware attached to posed robot links`.

### Task 6: Expose named parts and joint controls in existing panels

**Files:** Create `src/components/RobotPartInspector.tsx`, `RobotPartTree.tsx` and `RobotPartInspector.test.tsx`, `RobotPartTree.test.tsx`; modify `src/components/Inspector.tsx`, `ItemList.tsx`, `src/styles.css` and `src/components/workspace-panels.css`.

**Interfaces:** `RobotPartInspector({editor,item,selection,poseEnabled,disabledReason})`, with `item:ComponentItem`, `selection:RobotPartSelection`, `poseEnabled:boolean`, `disabledReason?:string`. `RobotPartTree({editor,item})`. Both use registry/control definitions and the shared gesture hook; no duplicated pose state.

- [ ] Write failing component tests with a hook-backed editor harness. Select `left-forearm` through the tree, verify the breadcrumb/name and labeled elbow input, change it to60, and verify one history step. Test keyboard tree navigation, reset joint versus whole pose, a fixed part and a locked robot.

```tsx
render(<Harness initial={project} />);
await user.click(screen.getByRole('button', {name:'Expand Humanoid robot parts'}));
await user.click(screen.getByRole('treeitem', {name:'Left forearm'}));
expect(screen.getByRole('spinbutton', {name:'Elbow flexion (degrees)'})).toBeEnabled();
```

`Harness` is defined in the test file using `useEditor(initial)`, renders ItemList and Inspector, and exposes Undo plus the current project in a test output. Use Testing Library user-event, not hidden app-state mutation.

- [ ] Run both component test files; confirm red.
- [ ] Add an accessible expandable tree with treeitem selection, Up/Down, Left/Right expand/collapse, Home/End and Enter selection. Keep expansion in UI state keyed by item ID; remove stale entries on project switch. The existing top-level item button still selects the whole robot/group. Do not nest interactive buttons inside each other.
- [ ] Display the selected part's participating controls, including shared curl/opening controls. Each input has unit, current value and range. Selecting a control makes it the active canvas handle; fixed parts show their name/parent and a fixed-part explanation. Provide a breadcrumb action for the robot and reset actions through editor commands.
- [ ] Use pointerdown/input/pointerup for slider preview/commit and keyboard press/release for a coherent keyboard adjustment. Debounced autosave sees committed state only. Honor root locks and presentation/explosion disabled reasons without stealing panel focus. Use Lucide icons, `min-width:0`, wrapping breadcrumbs and the panel's existing scroll container. Do not add persistent blue focus borders on pointer interactions.
- [ ] Test a 160-character robot name, all humanoid tree entries, narrow panel widths, disabled controls, hidden/reopened Properties and Escape focused in a number input. Run focused tests; commit `Add robot part tree and joint properties`.

### Task 7: Connect canvas picking and joint handles in both views

**Files:** Create `src/canvas/RobotPartControls.tsx`, `src/spatial/robotJointControls.ts` `src/canvas/RobotPartControls.test.tsx`, `src/spatial/robotJointControls.test.ts` and `src/spatial/stage-robotics.test.ts`; modify Canvas, Scene, stage, SpatialCanvas, roboticsParts, extendedParts and explosion/presentation integration tests.

**Interfaces:** `applyRobotPose(root:T.Group, rig:RobotAssembly, state?:RobotArticulation):void` updates groups carrying `userData.robotPartId`. Extend stage callbacks with `selectPart(selection:RobotPartSelection | null)` and `joint:{begin(itemId,controlId),preview(value),commit(),cancel()}`; stage.update becomes `update(project:Project, selection:string | null, partSelection?:RobotPartSelection | null, activeControlId?:string | null):void`. Keep old whole-item callbacks. Define a pure `jointDragValue(startValue:number,startDirection:Vec3,currentDirection:Vec3,axis:Vec3):number` for signed angular deltas. Input adapters supply directions in the control's local pre-rotation frame.

- [ ] Write failing picking/gesture tests: hit an identified arm mesh/SVG face and get `{itemId,partId}`; click blank space to clear; click a power port and preserve its connection behavior. Drag a joint, cancel and verify unchanged committed data; release and verify one history step. An extended hand beyond the neutral item box must select that hand.

```ts
expect(jointDragValue(10, [1,0,0], [0,1,0], [0,0,1])).toBeCloseTo(100);
expect(jointDragValue(10, [1,0,0], [0,-1,0], [0,0,1])).toBeCloseTo(-80);
```

Use the stage's existing mocked renderer/control pattern for callback tests and existing Canvas pointer fixtures for 2D. Add an analytic nearly edge-on projection fixture and assert no drag handle is rendered while numeric controls remain available.

- [ ] Run new pointer/stage tests before implementation; confirm red.
- [ ] Replace static buildRobotics with the registry-driven solid builder, preserving finishes and CAD edges. Create one named group per part with local primitive geometry. These groups can share a flat render root and receive evaluated robot-space frames; the registry holds the logical hierarchy. Reuse geometry/material resources safely and never share mutable transforms between instances. Skip extendedParts' current per-model normalization for robotics because the registry is already in its fixed physical frame.

```ts
for (const [partId, frame] of evaluateRobot(rig, state).frames) {
  const group = partGroups.get(partId)!;
  group.position.fromArray(frame.position);
  group.quaternion.fromArray(frame.rotation);
}
```

`partGroups` is a per-rendered-robot Map created by the builder and retained on its local model adapter, not a global mutable map. Preserve root scale1 and existing model geometry envelope/triangle budget tests at neutral.

- [ ] Propagate part IDs alongside item IDs during stage traversal. Ignore noPick outlines/coverage and hidden faces. Selecting a part highlights its own geometry and detaches whole-item TransformControls; selecting the root restores normal transforms. Hover labels are transient and do not modify materials shared with another robot.
- [ ] Implement a bounded, single-axis rotation ring at the active control's pre-drive frame. Intersect the pointer ray with the ring plane; compute signed angle using `atan2(dot(axis,cross(start,current)),dot(start,current))`, unwrap continuously across ±180 and clamp through the command. Preserve the gesture's initial value/frame. For gripper opening use a linear handle along the driven axis; clamp through the same state boundary. Near-parallel rays produce no update, not a large jump.
- [ ] Route 2D face hits before generic item-rectangle hits, but keep explicit ports and existing pan/connection modes first. For a valid projected rotation ring, transform the screen pointer back through viewport and item's affine transform, derive a direction in the projected joint plane, then use the same angle semantics. Require `abs(dot(axisWorld, view.depth)) >= 0.9` for the direct circular 2D ring; use numeric controls otherwise. Draw overlays separately so exports contain only artwork.
- [ ] While editing a joint, suppress root dragging/camera orbit and ignore second pointers. Cancel on view/project changes, pointercancel, Escape, lost capture and transition into presentation/explosion. Restore enabled controls in every exit path. Plain canvas dragging and middle-button/Space panning retain existing behavior.
- [ ] Add `onPoseAvailabilityChange(enabled:boolean, reason?:string)` to SpatialCanvas and keep that transient state in App, passing it to RobotPartInspector. Reset availability on unmount/view changes; 2D editing is enabled whenever its ordinary edit canvas is active. Reject gesture begins while unavailable. Restore explosion display transforms before pose updates, apply articulation, capture the new assembled transforms, then reapply the current display explosion. Exploded/presenting states permit inspection but disable joint commands from UI. Editing a pose must never serialize exploded transforms. Test reset to assembled state exactly restores the current saved pose.
- [ ] Run pointer, stage, models, extended-parts, explosion and presentation tests plus build. Inspect a real browser for humanoid/dog/arm in both views, perform direct pointer drags and verify shared values, selection and attachments. Commit `Enable direct robot part selection and posing in both canvases`.

### Task 8: Preserve poses through exports, revisions and release verification

**Files:** Modify `src/export/{export,review}.tsx`, `src/components/RevisionDialog.tsx` `src/model/diff.ts`, `src/model/diff.test.ts`, and export/bundle/share/revision tests. Add `src/robotics/posing.integration.test.tsx`; update `docs/verification.md` and the approved spec status after completion.

**Interfaces:** Existing `parseProject`, `projectSvg`, bundle/share encoders and revision repository must round-trip schema4 articulation without caches. Add `robotPoseSummary(item:ComponentItem):readonly {label:string;value:number;unit:'deg'|'mm'}[]` to state.ts for the report and revision UI, using registry labels and only non-neutral controls.

- [ ] Write failing integration tests covering a posed robot with a nested mounted tool, editable JSON/bundle/share round-trip, SVG bounds and revision comparison. Pose edits must be visible in comparison even when root position/color is unchanged.

```ts
const restored = parseProject(JSON.parse(JSON.stringify(posedProject)));
expect(restored.items).toEqual(posedProject.items);
const svg = projectSvg(restored);
expect(svg).not.toContain('data-joint-handle');
expect(svg).not.toContain('aria-selected');
expect(svg).toContain('data-robot-part-id');
```

Use each existing bundle/share/revision test fixture's real public encoder/decoder functions rather than creating alternate codecs. Assert a sampled extended extremity lies inside exported viewBox numerically; compare articulated values and mounted poses after decode.

- [ ] Run new and affected integration tests; reproduce missing summary/difference failures before implementation.
- [ ] Add concise pose summaries to engineering review and revision changes, keeping the robot one component. Ensure wiring exports still list actual components and existing ports. Keep control names escaped and all summaries bounded by the registry's controls. Do not expose internal IDs as user-facing labels.
- [ ] Verify reports, imported projects, revisions and bundles use parseProject and provide a clear newer-version error without replacing the current document. AI proposal Apply/Discard, if exercised, must preserve articulation on unchanged items; no new assistant pose-generation feature is added.
- [ ] Run the full frontend suite, server suite, production build and whitespace checks. Save outputs and inspect failures rather than assuming changed snapshots are correct.

```bash
npm test > .superpowers/verification/2026-10-13/robot-posing-tests.log 2>&1
npm run test:server > .superpowers/verification/2026-10-13/robot-posing-server.log 2>&1
npm run build > .superpowers/verification/2026-10-13/robot-posing-build.log 2>&1
git diff --check
```

- [ ] Use the built-in-browser skill and CUA to verify desktop,320px,390px and tablet. Create a separate test concept. Exercise every articulated family plus fixed-part inspection, all styles, root and part selection, narrow panel scrolling, keyboard/tree access, mobile-sized pointer controls, dragging outside canvas, cancellation, mounted hardware, Undo/Redo, view switches, reload, SVG/PNG/3D exports and presentation. Save screenshots showing actual posed robots in both views and record hardware-touch limitations truthfully.
- [ ] Measure a controlled ten-robot scene. An ignored browser fixture may render production components, expose a visible Run benchmark button and print timings from100 joint updates; do not mutate app state through browser evaluation. Report median and p95 update times and verify no increasing geometry count or unrelated robot re-evaluation. Aim for under33ms p95 on the test browser; if slower, profile projection caching/face count before acceptance. This is a measured local target, not a promise for all devices.
- [ ] Commit the verified feature and request one fresh independent whole-branch reviewer with exact base/head SHAs, approved spec/plan, test evidence and known limitations. Reproduce and fix actionable findings, run the affected checks and repeat full validation only when changes justify it.
- [ ] Fast-forward clean main to the reviewed head, push origin main, then deploy using the existing script. Re-check main has no unrelated changes before every mutation.

```bash
VIZIO_SSH_KEY=/Users/admin/Desktop/LightsailDefaultKey-us-east-2.pem ./ops/deploy-lightsail.sh
```

Do not read or print the key. The script reruns release tests/build, uploads atomically, restarts the relay and rolls back on failed health checks. Verify live index and referenced assets match local dist, relay health, active release path and nginx configuration. Reload production and confirm the part workflow is available without modifying a user's existing concept.
- [ ] Preserve ignored proof files in the primary checkout, close temporary tabs/servers, archive the task worktree through the native tool, and delete only its merged branch after removal. Report the deployed commit, verified test counts, any material limits, and a screenshot of the new interaction.

## Self-review and acceptance map

- Named selection, joint controls, fixed-part inspection: Tasks1,3,6,7.
- All13 assets, shared articulation and neutral physical normalization: Tasks1,4,7.
- Mounted descendants and legacy offsets: Task5.
- Cancellation, locks, grouped selection, safe keyboard/touch behavior: Tasks3,6,7.
- Persistence/migration/history/duplication and invalid input: Tasks2,3,8.
- SVG/PNG/3D, presentation, revisions/reports and editable exports: Tasks4,7,8.
- Mobile boundaries, performance, independent review and production: Task8.

The shared interfaces above are authoritative. If implementation exposes an incompatible architectural requirement, update this plan and explain it before changing the approved behavior. Routine implementation details may be resolved within this scope.

Self-review completed: all approved spec sections map to the tasks above; the five review-focus cases have explicit owning tests; selection, control and rendering interfaces agree across tasks; no unresolved placeholders remain. All eight implementation tasks are complete and independently reviewed; the joint-axis review finding is fixed with regression coverage. Release is published from the clean managed worktree because the primary main checkout contains separate uncommitted work.
