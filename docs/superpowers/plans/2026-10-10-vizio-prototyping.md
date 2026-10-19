# Vizio Prototyping Implementation Plan

> Historical implementation plan: these original checkboxes were not maintained as a delivery ledger and are not the current backlog. See the [roadmap](../../roadmap.md) and [verification](../../verification.md) for shipped scope, selected local additions and exercised checks.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the deployed concept editor into an interactive prototyping tool: components mount at guided positions on a host, connections carry hardware kinds and mediums, and advisory checks plus a wiring summary review the assembly.

**Architecture:** Mount points, ports, and mediums are catalog metadata in a new interactions module. A mount binding is a document fact on the component item; 2D placement and 3D pose become derived caches recomputed on host changes through the existing command/history model. A pure checks engine derives advisory findings. No server changes beyond the existing static release flow.

**Tech Stack:** The existing React, TypeScript, Zod, Vitest, Three.js, and npm setup. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-10-vizio-prototyping-design.md`

## Global Constraints

- “Canceling the chooser — Escape, clicking away, or choosing free placement — always completes a free placement, so guidance never blocks the placement the user intended.”
- “Mounting is a guide, not a constraint: an asset with no valid mount at the chosen spot is still placed freely.”
- “Findings never block editing, export, or deployment.”
- “Vizio does not compute electrical loads, validate pinouts, or simulate protocols; checks catch omissions, they do not certify designs.”
- “Before a version 2 local record is replaced for the first time, its raw contents are preserved under a separate backup key, following the existing version 1 pattern.”
- “Mount markers and ghost previews are editor chrome and never appear in exports.”

## Review Focus

1. Host move, rotate, resize, and scale must carry bound items exactly in both 2D and 3D, as one undo entry including the host. Task 2 tests own this.
2. Every chooser cancel path — Escape, click-away, explicit free placement — must complete a free placement in both modes. Tasks 3 and 4 tests own this.
3. Version 1 and 2 projects must open unchanged, and the first version 3 save of a version 2 record must preserve its raw contents under a backup key. Task 1 tests own this.
4. Derived cached transforms (`x`, `y`, `rotation`, `pose3d`) must never desync from their bindings after undo, redo, import, or migration. Tasks 1 and 2 tests own this.
5. Unknown connection kinds, mediums outside the curated lists, foreign ports, and mismatched port kinds must fail validation before the document changes. Tasks 1 and 5 tests own this.
6. SVG, PNG, and 3D captures must contain no chooser chrome, and the Markdown summary must match the document. Tasks 3 and 5 tests own this.

## File map

| File | Responsibility |
| --- | --- |
| `src/assets/interactions.ts`, `src/assets/interactions.test.ts` | Mount, port, and medium catalogs; compatibility and occupancy helpers |
| `src/model/types.ts`, `src/model/schema.ts`, `src/model/projects.ts`, `src/model/model.test.ts` | Version 3 types, validation, v1/v2 normalization, backup keys |
| `src/editor/geometry.ts`, `src/editor/geometry.test.ts` | 2D mount anchor derivation into item placement |
| `src/editor/commands.ts`, `src/editor/commands.test.ts` | `mount`/`detach` commands, host-change cascades, typed `connect`/`patchConnection` |
| `src/editor/checks.ts`, `src/editor/checks.test.ts` | Advisory findings engine |
| `src/canvas/Scene.tsx`, `src/canvas/Scene.test.tsx` | Kind-based connection styling and medium labels |
| `src/canvas/Canvas.tsx`, `src/canvas/Canvas.test.tsx` | 2D snap detection, chooser trigger, offset dragging |
| `src/components/MountChooser.tsx`, `ChecksPanel.tsx`, `SummaryDialog.tsx` | Chooser popover, findings list, wiring summary |
| `src/components/Inspector.tsx`, `src/components/Editor.test.tsx` | Mount display/detach, connection kind/medium/port fields |
| `src/spatial/modeling.ts`, `src/spatial/stage.ts`, `src/spatial/stage-connections.test.ts` | 3D anchor poses, derived item poses, styled connection layer |
| `src/export/export.tsx`, `src/export/export.test.tsx` | `summaryMarkdown` and Markdown download |
| `src/ai/operations.ts`, `src/ai/operations.test.ts` | Connection proposals with kind/medium/ports |
| `README.md`, `docs/verification.md` | Usage and observed verification |

## Task 1: Interaction catalogs and schema version 3

**Files:** Create `src/assets/interactions.ts` and its test; update `src/model/types.ts`, `schema.ts`, `projects.ts`, and `model.test.ts`.

**Interfaces:** Export from `interactions.ts`:

```ts
export type ConnectionKind = 'power' | 'data' | 'control' | 'wireless' | 'mechanical';
export type MountPoint = {
  id: string; label: string; accepts: ComponentAsset[];
  anchor: { top: Point; side: Point };
  orientation: { top: number; side: number };
  pose: { x: number; y: number; z: number; rx: number; ry: number; rz: number };
};
export type PortDefinition = { id: string; label: string; direction: 'in' | 'out'; kind: ConnectionKind };
export type MountBinding = {
  hostId: string; mountId: string;
  adjust2d?: { dx: number; dy: number; rotation: number };
  adjust3d?: { x: number; y: number; z: number; rx: number; ry: number; rz: number };
};
export const MOUNTS: Record<string, MountPoint[]>;        // keyed by host asset id
export const PORTS: Record<string, PortDefinition[]>;     // keyed by component asset id
export const TECHNOLOGIES: Record<ConnectionKind, string[]>;
export function findCompatibleMounts(hostAsset: string, asset: ComponentAsset, project: Project): MountPoint[];
```

Model changes: `ComponentItem` gains `mount?: MountBinding`; `Connection` gains `kind: ConnectionKind`, `technology?: string`, `sourcePort?: string`, `targetPort?: string`; `schemaVersion` becomes `3` on new saves. The host may be the vehicle item or any component item whose asset declares mounts. Anchors use 0–100 host units; the 3D pose is in host-local space matching the authored model scale.

- [ ] **Step 1: Write failing catalog and schema tests.** Cover: every asset referenced by `MOUNTS`/`PORTS` exists in the catalogs; mount ids unique per host; `accepts` entries are real component assets; `TECHNOLOGIES` covers all five kinds with non-empty lists; version 3 round-trip of bindings and typed connections; v1/v2 input normalizes legacy connections to `kind: 'data'` with no medium and items without bindings; rejection of unknown kinds, mediums, foreign ports, port-kind mismatches, dangling bindings, occupied mounts, and bindings to hosts without mounts. Run `npm test -- src/assets/interactions.test.ts src/model` and confirm failures.

- [ ] **Step 2: Implement catalogs and validation.** Author mounts for the seven vehicles and the three helmets (front, top, left, right, rear; visor for full-face), ports for the sensor, compute, and power assets including RDK and Horizon interfaces, and mediums per the spec. Extend Zod schemas with the new optional fields, clamp adjustments to ±2,000 units and ±360 degrees, and recompute derived caches (`x`, `y`, `rotation`, `pose3d`) at parse time so migrated documents render identically. Follow the existing version 1 backup pattern for the first version 3 replacement of a version 2 record.

- [ ] **Step 3: Run focused tests and commit.**

```sh
npm test -- src/assets/interactions.test.ts src/model
git add src/assets/interactions.ts src/assets/interactions.test.ts src/model
git commit -m "feat: add mount, port, and medium catalogs with schema v3"
```

## Task 2: Mount derivation, commands, and the checks engine

**Files:** Update `src/editor/geometry.ts`, `commands.ts`, and their tests; create `src/editor/checks.ts` and its test.

**Interfaces:** Produce `mountPlacement2d(host: BaseItem, mount: MountPoint, binding: MountBinding): { x: number; y: number; rotation: number }` in geometry, `mountPose3d(host: BaseItem, mount: MountPoint, binding: MountBinding): Pose3D` in `src/spatial/modeling.ts`, and `runChecks(project: Project): CheckFinding[]` where `CheckFinding = { id: string; severity: 'warning' | 'info'; itemId?: string; connectionId?: string; message: string }`.

Commands: add `{ type: 'mount'; id: string; hostId: string; mountId: string }` and `{ type: 'detach'; id: string }`; extend `connect`/`patchConnection` payloads with `kind`, `technology`, `sourcePort`, `targetPort`. Any command that changes a host's 2D transform or `pose3d` recomputes every bound item's caches in the same document.

- [ ] **Step 1: Write failing behavior tests.**

```ts
it('binds a micro camera to a helmet mount and follows host edits as one undo entry', () => {
  let project = createTemplate('helmet');
  const host = project.items.find(i => i.asset === 'motorcyclehelmet')!;
  const camera = makeComponent('microcamera', { x: 40, y: 40 });
  project = applyCommand(project, { type: 'add', item: camera });
  project = applyCommand(project, { type: 'mount', id: camera.id, hostId: host.id, mountId: 'front' });
  const bound = project.items.find(i => i.id === camera.id)!;
  const moved = applyCommand(project, { type: 'patch', id: host.id, patch: { x: host.x + 120 } });
  const followed = moved.items.find(i => i.id === camera.id)!;
  expect(followed.x - bound.x).toBeCloseTo(120);
  expect(followed.mount?.mountId).toBe('front');
  expect(undo(record(createHistory(project), moved)).present.items.find(i => i.id === camera.id)!).toEqual(bound);
});

it('flags an unpowered camera and clears once power is wired', () => {
  let project = createTemplate('helmet');
  const camera = project.items.find(i => i.asset === 'microcamera')!;
  expect(runChecks(project).some(f => f.itemId === camera.id && f.severity === 'warning')).toBe(true);
  const battery = project.items.find(i => i.asset === 'compactbattery')!;
  project = applyCommand(project, { type: 'connect', source: battery.id, target: camera.id, kind: 'power' });
  expect(runChecks(project).some(f => f.itemId === camera.id)).toBe(false);
});
```

Add tests that mount occupancy rejects a second binding, detach preserves the current derived position, offsets clamp, deleting a host detaches in place with connections to other items intact, mismatched port kinds fail `connect`, and checks report unresolved bindings and unused sensor outputs at info severity.

- [ ] **Step 2: Implement derivation, cascade, and checks.** Derive 2D placement by scaling the view anchor through the host transform and adding the clamped adjustment; derive the 3D pose by composing the host pose with the anchor pose. Cascade after host patches, `setVehicle` view changes, and gesture commits. Checks derive from catalogs and connections only, with stable finding ids for UI selection.

- [ ] **Step 3: Run focused tests and commit.**

```sh
npm test -- src/editor src/spatial/modeling.test.ts
git add src/editor src/spatial/modeling.ts src/spatial/modeling.test.ts
git commit -m "feat: derive mounted transforms and advisory prototype checks"
```

## Task 3: 2D mounting and connection styling

**Files:** Update `src/canvas/Scene.tsx`, `Canvas.tsx`, `src/components/Inspector.tsx`, and tests; create `src/components/MountChooser.tsx`.

- [ ] **Step 1: Write failing UI tests.** The chooser opens when a compatible drop lands within snap distance of a host, lists free mounts with occupied ones unavailable, Escape and free placement complete a normal drop, choosing a mount binds and aims coverage, dragging a bound item adjusts clamped offsets, and the inspector offers detach. Connection selection exposes kind, medium, and port selects reflecting the catalogs.

- [ ] **Step 2: Implement the chooser and styling.** Render kind styles per the spec (solid + plug badge, dashed, dotted, arced + wave badge, double line; orange for power) with the medium as midpoint text in `Scene`. Keep markers and ghosts out of `Scene` — draw them only in `Canvas` editor layers. The chooser is a keyboard-accessible popover anchored at the drop point.

- [ ] **Step 3: Run focused tests, build, and commit.**

```sh
npm test -- src/canvas src/components/Editor.test.tsx
npm run build
git add src/canvas src/components/MountChooser.tsx src/components/Inspector.tsx
git commit -m "feat: guided 2D mounting and hardware-typed connection styling"
```

## Task 4: 3D mounting and spatial connections

**Files:** Update `src/spatial/stage.ts`, `modeling.ts`, and `stage-connections.test.ts`.

- [ ] **Step 1: Write failing stage tests.** Placing a component within snap distance of a host mesh opens the placement card with free mounts; choosing one composes the anchor pose with the host pose; moving the host with TransformControls carries bound items in the same commit; connection edges style by kind in space.

- [ ] **Step 2: Implement 3D interactions.** Snap detection uses host bounding boxes from the stage graph. Ghost previews are stage-only objects removed before capture. One committed edit per gesture remains true for mount and host moves; orbit pauses during transforms as today. Derived poses never overwrite `adjust3d`.

- [ ] **Step 3: Run focused tests and commit.**

```sh
npm test -- src/spatial
git add src/spatial
git commit -m "feat: mount-aware 3D placement and typed spatial connections"
```

## Task 5: Checks panel, wiring summary, exports, and assistant

**Files:** Create `src/components/ChecksPanel.tsx` and `SummaryDialog.tsx`; update `src/export/export.tsx`, `src/components/ExportMenu.tsx`, `TopBar.tsx`, `src/ai/operations.ts`, and tests.

- [ ] **Step 1: Write failing tests.** The panel lists findings from `runChecks`, clicking selects the item, and it never disables editing. `summaryMarkdown` lists components with host and mount and connections with kind, medium, ports, and label. Downloads sanitize filenames. Assistant connection proposals accept and validate `kind`/`technology`/ports, defaulting omitted kinds to data with a visible note in the review diff.

- [ ] **Step 2: Implement the surfaces.** The panel collapses under the inspector; the summary opens from the export menu with copy and download actions; assistant schemas and prompts gain the new fields with the same Apply validation path as manual edits.

- [ ] **Step 3: Run focused tests and commit.**

```sh
npm test -- src/components src/export src/ai
git add src/components/ChecksPanel.tsx src/components/SummaryDialog.tsx src/components/ExportMenu.tsx src/components/TopBar.tsx src/export src/ai
git commit -m "feat: prototype checks panel, wiring summary, and typed assistant proposals"
```

## Task 6: Verify, document, and release

**Files:** Update `README.md` and `docs/verification.md`; fix defects found, with focused regression tests.

- [ ] **Step 1: Run the complete automated checks.**

```sh
npm test
npm run test:server
npm run build
git diff --check
```

- [ ] **Step 2: Exercise the acceptance sequence in the browser.** Open the smart motorcycle helmet template; add a micro camera and mount it front in 2D and 3D; move and rotate the helmet and confirm the camera follows as one undo step; detach and confirm free control. Wire camera to RDK X5 over MIPI CSI-2 and battery to camera at 12 V; confirm distinct styling and medium labels in both modes. Confirm the checks panel flags the unpowered camera before wiring and clears after; create a deliberate port mismatch and read the finding. Copy and download the summary; export SVG/PNG/JSON; import a version 3 project and open version 1 and 2 fixtures. At 390px width, confirm the chooser, panel, and summary remain usable.

- [ ] **Step 3: Document usage and observed results.** README gains mounting, wiring, checks, and the summary with the advisory boundary. `docs/verification.md` records real outcomes and limitations; no unperformed check is claimed.

- [ ] **Step 4: Deploy through the existing release flow and verify.**

```sh
VIZIO_SSH_KEY=<pem path> ops/deploy-lightsail.sh
```

Confirm the public URL serves the new release, previous-release rollback still works, and no user project data leaves the device. Commit the documentation.

```sh
git add README.md docs/verification.md
git commit -m "docs: document Vizio interactive prototyping release"
```

## Execution recommendation

Recommended method: native execution in this session, tasks in order. Tasks 1–2 define the contracts everything else consumes; Tasks 3–5 are independent of each other once those land and could run as parallel review passes if desired.
