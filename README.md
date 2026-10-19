# Vizio

A browser-based mobility prototyping studio. Pick a platform, mount components, wire them with hardware-typed connections, and build a concept brief with linked requirements and assumptions for engineering review.

## Run locally

Requires Node.js 22.12+ and npm. The application was verified with Node 22.22.2.

```sh
npm install
npm run dev
```

Open the localhost address printed by Vite. The default port is 5173. Use the same address and browser to access your saved projects.

```sh
npm test
npm run build
npm run preview
```

The production build is a static website in `dist/`. No backend, API key, or account is required. The app is live at **[vizio.bionicloud.net](https://vizio.bionicloud.net/)** on Lightsail with HTTPS. Deployment and rollback instructions are in [ops/README.md](ops/README.md).

The motion, rigid-body, budget, assembly, collision-inspection, and IndexedDB workflows described below are available on the live site.

The October 19 function/decision planning, assembly boundary/review transfer, baseline/selected-view reports, and named conversations described below are implemented locally but **not yet deployed**. See [roadmap status](docs/roadmap.md) and [verification](docs/verification.md).

## Create a concept

- Open **Projects** to create, open, or delete a concept, or import a Vizio JSON file.
- Choose a base vehicle from the canvas selector or the vehicle library. Ten types include passenger cars, SUVs, vans, trucks, motorcycles, bicycles, electric scooters, cargo tricycles, airplanes, and drones. All have top and side views.
- Choose **Realistic**, **CAD**, or **Stylized** from **Style** above either workspace. The choice is saved with the project, supports undo, and carries through the library, 2D exports, and 3D PNGs.
- A canvas with no vehicle, placed items or connections shows a start card pointing at the library and templates. Adding a vehicle or any placed item removes it, so guidance never covers an existing platform. Click a component to add it at the canvas center, or drag it from the library onto the canvas. Search supports terms such as “ECU,” “vision,” and “infotainment.”
- Dropping or adding a component on a platform or helmet opens a **mount chooser** with the free positions it fits. Choose one to attach it — the part then follows its host when the host moves, rotates, or resizes, in both 2D and 3D. Escape or **Keep free placement** leaves it where it landed; dragging a mounted part only fine-tunes its offset, and **Detach** in Properties frees it again.
- Select an object on the canvas or in **On the canvas**. Drag to move it, use corner handles to resize, or edit exact values in Properties. The vehicle starts locked; unlock it to transform it.
- In **2D**, hover over or select a component to reveal its labeled ports. Drag from one port to another with a live preview, or choose the two ports with taps or Enter/Space. The ports set the connection kind; a medium is filled only when both endpoints declare exactly one shared option. Select a wire and drag either end to reconnect it. Escape cancels; each completed connection or reconnection is one undo step. Separate power and data links can join the same assets. **Connect components** (C) still supports choosing two components and setting the kind and medium in Properties. See [asset connections](docs/asset-connections.md). Each kind draws with its own line style — orange solid with a plug badge for power, dashed for data, dotted for control, arced with a wave badge for wireless, and doubled for mechanical — in both workspaces.
- The floating **Checks** panel lists advisory findings such as an unpowered camera, a sensor output that connects nowhere, two links sharing one connector, a GMSL2 link that does not originate from a camera, a long MIPI CSI-2 run, mixed 12 V / 48 V power feeds on one device, a battery that feeds nothing, or dense Wi-Fi + Bluetooth sharing of the 2.4 GHz band. Click a finding to select the part. **Advisory packs** silences a rule family or retunes the MIPI length limit — saved with the concept, so preferences travel in share links and bundles and every change is one undo step. Checks catch omissions; they never block editing and Vizio does not certify designs.
- Use **Add note**, then click the canvas to place a note. Camera, radar, and lidar parts have optional illustrative coverage graphics.
- Open **Brief** in the header to describe the user, problem, outcome, scenario, constraints, and engineering-review question. Add requirements with verification plans; link them to items and connections. Record assumptions with evidence text and an explicitly declared status. Removing hardware or wiring keeps statements and clears references; removing a requirement also clears assumption, function and decision references. Each committed edit supports Undo. Text commits on blur; Escape cancels a draft.
- **Brief → Function allocation** records a function's input, action and output, its requirements, and the hardware/wiring assigned to deliver it. Notes are not hardware. Unallocated functions remain visible rather than implying a working implementation.
- **Brief → Decisions** compares named alternatives against qualitative criteria, with evidence, a selected option, rationale, owner and next action. Blank comparison cells are **Unknown**, not zero or an automatic score. Removing a criterion clears its cells; removing the selected alternative clears the choice.
- In **Brief → Interfaces**, select a connection and declare each endpoint's direction, voltage limits, protocols, bandwidth and evidence source. Guided completion focuses the next missing draft field; **Copy into blanks** never overwrites existing declarations. **Checked** means the supplied declarations agree, **Failed** means a known conflict, **Unassessed** means facts are missing, and mechanical links are **Not applicable**. Unknown values stay blank; reconnection clears the changed endpoint's declarations.
- **Brief → Evidence freshness** records an explicit author confirmation against the allocated design. Relevant requirements, interfaces, connected/mounted or functionally allocated hardware, placement, behavior definitions, functions, decisions, assembly boundaries and evidence changes can make it **Stale**; Undo can restore the confirmed state. Unallocated evidence covers the whole design. Cosmetic colors/locks and report author/recipient metadata do not invalidate it. Freshness does not certify the evidence or hardware.
- Choose **Preview review report** from Brief, **Review** in the header, or **Export → Engineering review report**. Brief, requirements, functions, alternatives/decisions/actions, assumptions/freshness, assembly boundaries, interfaces, comments, components, mounts, wiring, advisory settings and findings form one report. Author and recipient are local declarations saved with the concept on blur, not authenticated sign-off.
- Report options compare the frozen current concept against a saved **Baseline revision** and include the **2D concept drawing**, a captured **Current 3D view (PNG)**, both, or neither. Open the report from an idle 3D workspace to make capture available; active previews/presentations are excluded. Downloads wait for pending baseline/capture work. Preview and downloads use the fixed design snapshot; reopen to include later edits. Standalone HTML and Markdown embed selected artwork. Open HTML in a browser to print or save as PDF. Unknowns and unallocated records remain explicit.
- Use **Export** for PNG, SVG, editable JSON, or a **wiring summary** with mounts, connection kinds/mediums and unit counts. Wiring summaries support Markdown and an instance-level CSV bill of materials. **Share link** packs the concept into a URL without uploading files; opening it offers an independent import. **Concept bundle** downloads one `.vizio.json` containing the document and its uploaded models. Bundle imports reuse identical models and remap conflicting model IDs instead of overwriting another concept's bytes or mount layout. Document exports use the committed design; choose **Keep pose** before exporting a simulated result as editable data. Drawings omit editor controls. JSON imports open as new projects.

Changing vehicle type detaches mounted parts in place; switching view keeps them attached and repositions them through per-view mount anchors. Helmets host the same mount system, so a micro camera can sit on a helmet's front, top, sides, or rear.

## Templates, groups, and 3D

The Projects dialog shows a live drawing thumbnail for every concept. Projects offers the Feature tour (a guided concept exercising mounts, typed wiring, checks, and saved scenes), Urban ADAS, Delivery drone, Connected motorcycle, Smart motorcycle helmet, Smart bicycle helmet, Horizon Mono 6 ADAS, and Horizon SuperDrive templates. Each opens as a separate editable concept. The motorcycle-helmet template now includes a ride-recording brief, linked requirements and assumptions, and the missing processing, storage, control and retrieval roles. Helmet templates start without a vehicle; new drone templates use compact sensors and a flight controller.

The library has 79 parts across **Automotive**, **Compact & wearable**, **Robotics**, **D-Robotics ecosystem**, and **Horizon Robotics** collections. Combine collection/category filters with search. Compact cameras, lidar, radar, ToF, IMU, GNSS, and batteries have smaller default models; full-face, open-face, and bicycle helmets are separate assets.

**Models** in the library uploads your own binary glTF (.glb) meshes, up to 20 MB and 60 per device, as components or vehicle platforms. Uploads are normalized (grounded, centered, and scaled to a catalog-like envelope), get a rendered preview for 2D views and library cards, and appear in the canvas and 3D vehicle selectors, each showing a preview beside the selector when active. Custom components wire like generic electronics (power in, one data out). Uploaded platforms start with the shared mount layout (roof, windshield, grille, trunk, mirrors); select one and open **Platform mounts** in Properties to rename, reposition, add, or delete mount points for that platform — positions are meters in the normalized envelope and 2D anchors follow automatically. The layout is device library metadata: every concept using the platform sees it, and parts bound to a removed mount surface as a check finding. Models live in this browser's storage — projects reference them by ID; share links don't carry models (placeholders appear elsewhere), but concept bundles embed them. Deleting an upload never removes items from projects.

Uploaded models must be self-contained glTF 2.0 containers: embed their buffers and images rather than linking external files. Portable previews accept bounded embedded PNG/JPEG/WebP data, not remote tracking URLs.

The D-Robotics collection includes RDK X5/X3/S100 boards and modules, cameras, stereo modules, IMU, enclosures, expansion boards, power accessories, and documented partner cameras. Properties identifies the vendor and links to product references; the collection links to RDK Studio and NodeHub. The Horizon collection adds Journey 2/3/5, Journey 6B/E/M/P, 6E/M SiP modules, the Matrix 6 reference design and a Mono 6 smart-camera reference. The Mono 6 ADAS and SuperDrive templates provide illustrative layouts with generic sensors, not official bills of materials. See [catalog sources](docs/asset-sources.md). Named products use original illustrative geometry; displayed dimensions are model envelopes, not manufacturing drawings or a compatibility guarantee. Generic lidar/radar models are not branded as D-Robotics products.

Shift-click canvas objects or entries in the item list to select several. Group, ungroup, align, duplicate, or delete them from Properties. Drag a selected object to move the selection. Locked objects stay in place. Groups are flat and can contain components and notes. Cmd/Ctrl+G groups, Cmd/Ctrl+Shift+G ungroups, and Cmd/Ctrl+D duplicates the selection.

**Whole-asset box selection:** In 2D Select mode, drag from empty canvas space to draw a selection rectangle. In 3D, enable **Box select whole assets**, or hold **Shift** while dragging without changing the normal orbit mode. Crossing an asset's rendered/projected bounds selects its whole root, not an individual robot part. Shift adds to the selection without toggling existing assets off; existing group membership still applies. Escape or an interrupted pointer gesture cancels the rectangle and preserves the previous selection; selecting alone does not change the design or add an Undo entry. Locked assets remain selectable but keep their movement/deletion protections. 3D selection uses approximate projected bounds, not exact surface or occlusion tests.

Use **3D** in the header to open the spatial workspace. Orbit by dragging empty space, zoom with the wheel, and pan with the right mouse button. Camera presets and Fit restore a useful view. Select a component or unlock the vehicle, then use Move/Rotate/Scale handles or exact **3D placement** fields. Dragging commits one undo action; Escape cancels. Scaling is uniform. The download icon beneath the scene exports a 3D PNG; the header's Export menu exports the 2D diagram or complete JSON.

Names, colors, components, and connections are shared between modes. Spatial positions are initialized from the 2D diagram and then stored separately, so arranging a 3D scene does not disturb presentation layout. Notes remain in 2D. Models and sensor coverage are illustrative, not manufacturer CAD or a physical-accuracy guarantee. WebGL is required for 3D; the 2D workspace and backups remain accessible if 3D cannot load.

Vehicles use detailed technical illustrations in 2D and procedural models with shaped bodywork, glazing, lights, wheels, and mechanical details in 3D. Components include recognizable housings, lenses, connectors, cooling fins, and mounting hardware. Realistic uses shaded illustrations and reflective materials, CAD uses restrained colors and edge lines, and Stylized uses simplified colors and matte materials. Existing projects without a style open in Realistic.

### Asset materials

In **3D**, select a whole asset and open **Properties → 3D materials**. On narrow screens, use **Studio tools → Open properties**. Choose a reported **Material region**, then Original, Painted metal, Aluminium, Steel, Plastic, Rubber, or Glass. Color and Matte/Satin/Polished finish are independent overrides. Color commits when the picker loses focus; Escape cancels its draft.

**Body** changes only painted body surfaces, not lenses, tires, trim or lamps. Other semantic finishes and named/unnamed uploaded-model regions appear only when present in the rendered model. Glass uses physical transmission, including edited standard/unlit GLB materials. Original clears the preset alone; **Default** clears that color/finish override. **Reset region** removes the asset-level overrides for that region, preserving part overrides; **Reset all materials** clears both asset and robot-part overrides without changing the layout color.

Box-select or Shift-select multiple assets to apply one undoable edit. Region coverage counts identify partial selections; uploaded slots are shared only by instances of the same model. Locked assets and notes are skipped. Unlock the vehicle before editing its materials. Unavailable saved regions remain removable, not silently reassigned. Changing the platform model clears its source-specific slot overrides while preserving semantic choices; view-only changes preserve all choices. Each asset supports up to 128 saved region overrides.

Materials survive duplication, project saving and JSON/bundle import/export. CAD remains neutral and Stylized keeps simplified matte shading; Realistic displays the physical finishes. The 2D layout color stays separate. These are **visual materials only**: they do not change mass, friction, collision geometry, simulation behavior or hardware-evidence freshness.

#### Robot-part materials

In **3D**, expand a robot under **On the canvas** and select a named part, or click that part in the scene. **Properties → [Part] materials** edits only that part's reported regions. Fixed parts can be styled too; joints and physical profiles remain separate.

Preset, color and finish inherit independently: **original model → whole asset → selected part**. An unset part field follows later asset edits; a field explicitly set on the part keeps its own choice. Joint parent/child relationships do not propagate part overrides to other links. **Inherit** clears the part's color, **Inherit asset region** removes its region override, and **Reset part materials** restores inheritance for all regions on that part. The breadcrumb returns to whole-asset controls.

Part overrides support Undo/Redo and the same save, duplicate and portable-document flows as asset materials. Each part accepts up to 128 saved regions, with 512 total part-region overrides per robot. Locked robots cannot be edited; part material controls also disable while a preview or presentation owns the scene. CAD remains neutral, and Realistic shows the inherited or overridden finishes.


### Collision checking

In **3D**, enable **Collision checking** above the scene. Possible intersections receive red bounding outlines and appear as pairs; click either endpoint to select that item or robot part. **Focus** frames a pair; **Isolate** hides unrelated objects from the view without removing them from collision checks. **Show full scene** restores visibility. **Show collision volumes** draws the actual approximate per-mesh bounds in amber. Findings update with placement, robot posing and Undo/Redo. The count includes all findings; the list shows the first 100.

Checks compare approximate oriented bounds of individual meshes, not exact surfaces. They include components, the vehicle, and non-adjacent parts of articulated robots. Internal meshes of one part, adjacent robot joints, and a mounted component against its direct host are ignored; mounted siblings and unrelated components remain checkable. Sensor coverage, notes, shadows and the ground grid do not participate.

The checker uses a nominal 0.1 mm face-contact allowance; this is not a clearance measurement or manufacturing tolerance. Sheared uploaded geometry uses conservative axis-aligned bounds. Instanced uploaded meshes are checked at their rendered positions. Some neutral catalog assemblies and starter placements have intersecting mesh envelopes, so they can report possible collisions without any edits.

Checking is opt-in for the current 3D workspace and does not modify the saved design or prevent motion. It pauses during exploded views, presentation playback and recording; highlights are omitted from exported PNGs and recordings. Close presentation controls to reach the collision panel on narrow screens. Mesh loading is reported rather than claiming a clear design. The checker is an advisory layout aid, not exact surface interference, a clearance measurement or safety certification.

### Motion scenarios

Open **3D → Simulate → Motion**. Create a named scenario, set its duration, and capture the current placement at different keyframe times. Move free components/vehicles or pose robot joints between captures; mounted components follow their host and must be detached to receive an independent root path. Frames can be updated, retimed or removed.

Playback evaluates at a fixed **1/60 s** step, with shortest-path root rotations and bounded robot joints. Play/Pause, single Step and timeline seeking inspect the motion; seeking recomputes every traversed fixed step in short, cancellable work slices. The clock shows sampled progress during a long seek; Reset and Keep remain available. Backgrounding pauses playback and cancels pending starts/seeks. Contact entries seek to the first sampled contact before focusing/isolating their endpoints. Export the sampled contact timeline as JSON or CSV.

Preview poses never autosave. **Reset** restores the committed design; **Keep pose** commits the current result as one Undo step. Leaving 3D cancels a preview. Authoring, project transitions and unrelated Undo are protected while a run owns the preview. Scenarios support 0.1–120 seconds, up to 240 unique-time keyframes each and 20 scenarios per project. Discrete bounds samples can miss contact between steps; this is kinematic playback, not dynamics or a clearance certification.

### Rigid-body physics

Select a vehicle or free component and enter a **Physical profile** in Properties. Choose **Dynamic** and supply either a positive total mass in kilograms or an explicit material density and total material volume. These totals include everything mounted on the root. Other roots are fixed obstacles. A locked root or locked descendant cannot be moved by the solver. Mounted trees act as one compound body; only the free host's profile governs it, and member masses/volumes are not added again. Articulated robots keep their captured joint pose rather than running motors.

Open **Simulate → Rigid body** to run the real, lazily loaded Rapier engine. Gravity defaults to 9.81 m/s² downward. Contact values resolve **manual override → selected physical preset → run default** (friction 0.5, restitution 0). The ground uses the run defaults; Rapier [averages contacting colliders' coefficients](https://rapier.rs/docs/user_guides/javascript/collider_restitution/). These are per-collider modeling assumptions, not measured material-pair data. Fixed 1/60 s integration, pause/step, Reset and Keep pose use the same non-destructive preview workflow, with a 120-second limit.

Colliders approximate rendered mesh bounds, including mounted and instanced geometry; they are not exact surfaces, measured mass distributions, deformable bodies or an engineering solver. Missing uploaded geometry and missing required mass block a run instead of silently substituting another shape. Rapier's license is included in [third-party notices](THIRD_PARTY_NOTICES.md), also emitted into production builds.

#### Physical material presets

The **Physical material preset** selector is separate from **3D materials**: choosing a physical preset does not recolor the asset, and changing appearance does not supply physics. The version-1 table contains illustrative bulk densities and contact tuning estimates, not manufacturer specifications or certified surface/grade data:

| Preset | Density (kg/m³) | Friction | Restitution |
| --- | ---: | ---: | ---: |
| Aluminium | 2700 | 0.4 | 0.1 |
| Steel | 7850 | 0.45 | 0.05 |
| ABS plastic | 1050 | 0.35 | 0.25 |
| Rubber | 1100 | 0.9 | 0.6 |
| Glass | 2500 | 0.4 | 0.1 |

Existing manual values always win, including zero friction/restitution. Clear an individual override to inherit again. **Use preset density and contact values** clears only those overrides, preserving the declared total mass, volume and evidence note. Removing a preset also preserves manual inputs.

Density supplies an **estimated** total mass only when you explicitly enter **Total material volume (m³)** and leave the mass override blank. Volume is never inferred from model dimensions, scaling, collider bounds or visual materials. This assumes a uniform bulk material across the whole rigid compound; prefer a declared assembly mass when that assumption is unsuitable. Density alone never makes a missing-mass body runnable.

Inputs retain small positive values exactly. Invalid mass/density/volume entries raise an alert without replacing the previous value; Escape cancels. Density and volume are bounded at 10⁶ kg/m³ and 10⁹ m³; the resolved mass must also be positive, at most 10⁹ kg and representable by the solver. An unsupported estimate blocks Dynamic free-root simulation rather than clamping or substituting a mass.

Preset ID/version and manual inputs survive saving, Undo/Redo and project import/export. Physical changes affect evidence freshness; engineering reports distinguish declared values, preset assumptions and density-based estimates without claiming an executed simulation.

## Executable behavior models

Open **Behavior** in the header. Start with the **First-order response** or **PI feedback loop** example, or create an empty model. Add blocks, connect an output to an input with taps or keyboard activation, move blocks, and edit exact parameters. Model edits use the project's Undo/Redo and autosave. Block signals are directed scalar mathematics, separate from hardware wiring and 3D motion.

- The 14 blocks cover Constant, Step, Sine, Gain, Sum, Product, Saturation, Compare, Switch, Integrator, Unit Delay, PI controller, First-order plant and Scope. Blocks disclose their equations; example parameters are illustrative, dimensionless assumptions, not calibrated product specifications.
- Choose fixed-step **Euler** or **RK4**, a step size and stop time. Stop time must be a whole number of steps. Missing inputs, direct-feedthrough algebraic loops, invalid parameters and excessive logging block execution. Non-finite calculations stop with an explicit error instead of producing a completed result.
- **Scenarios** override named block parameters without changing the nominal model. Add inclusive, sampled value-range checks and optionally link them to Brief requirements. **Results** offers Run/Pause, single Step, Reset, signal plots and exact sample inspection. Partial coverage or absent checks never constitutes a pass; a failed check does not make an otherwise completed run unsaveable.
- **Save completed run** stores an immutable model/scenario/requirement snapshot and its signals in a separate browser-local archive. Mathematical-model or linked-requirement changes mark the snapshot **Stale**; Undo can restore **Current**. Block movement alone does not invalidate it. Archive consistency checks are not authenticated evidence or engineering certification.
- Export run **JSON** for the full snapshot or **CSV** for exact sampled signals. Project JSON, bundles, share links and named revisions retain authored models, not run arrays. Engineering review reports describe authored models and checks explicitly as not executed; export run artifacts separately when supplying results.

Limits: 10 models per project; each model allows 80 blocks, 160 wires, 12 scenarios, 32 checks per scenario, eight logged signals and 10,001 samples. Step size is 0.0001–10 s and stop time is at most 3,600 s, subject to the sample cap. The run archive retains up to 20 runs per concept, 100 overall and a 12 MiB serialized UTF-8 budget; oldest runs expire first. Export important runs before clearing browser data or deleting a concept. Storage failures and unreadable records are reported, not disguised as successful saves.

This is a local scalar block-diagram solver, not Simulink compatibility. No statecharts, multirate/variable-step/implicit or stiff solvers, dimensional analysis, general zero-crossing solver, arbitrary code execution, hardware actuation, code generation or HIL are provided. Fixed-step samples can miss between-sample behavior. See the [adoption scope and MathWorks sources](docs/roadmap.md#built-executable-behavior-models).

## System budgets

Choose **Checks → System budgets** in either workspace. Enter declared power draw, battery Wh/usable percentage, produced Mbps, link capacity and storage GB in component **Hardware profiles**, with a source/evidence note. Blank means unknown; an explicit zero remains zero. No product specifications are invented from catalog names.

The report separates ideal power buses, uses the limiting supplied-bus runtime rather than pooling disconnected batteries, and identifies unpowered loads. Data estimates attribute endpoint rates to their links; this is not a protocol or routed-network simulation. Recording demand uses decimal GB: `Mbps × hours × 0.45`. Storage can pool only inside its data-connected island; missing rates remain partial/unknown rather than passing capacity checks. Assumptions and unknowns appear alongside the numbers. Save a mission duration and export Markdown or CSV; the engineering review includes the same calculated budgets and declared profiles.

Numeric overflow/underflow is reported instead of turning a positive battery or recording demand into a misleading zero or capacity pass. CSV exports have a rectangular header and a **Record type** column separating hardware rows from report context; names and evidence cells are quoted and spreadsheet-formula-safe.

## Reusable assemblies

Select components/notes and open **Asset library → Assemblies**. Name and save the selection, including mounted descendants, internal wiring, groups, profiles and robot articulation. External hosts remain outside the recipe; their selected children detach at the resolved placement. Vehicles are concept platforms, not assembly members.

Insert independent copies into any concept. Each copy receives fresh IDs, keeps its internal mounts/wiring, moves as a whole to a new insertion location, and is one Undo step. Rename or delete gallery entries, or export/import a portable `.assembly.vizio.json` containing referenced uploaded models, up to 48 MB. Imports validate before writing and commit models plus gallery recipe together; identical device models are reused and conflicting identities remapped, never overwritten. The gallery holds up to 100 recipes, 2 MB each. Missing device models are reported; use the portable export to transfer them.

When selected parts have explicit catalog-port connections to hardware outside the selection, capture offers those real endpoints as boundary candidates with editable labels. Only checked endpoints are exposed; unspecified ports are not invented. **Brief → Assembly interfaces** inspects/renames boundaries, relabels or rebinds endpoints to actual member ports, and selects the underlying component for normal wiring. A boundary is a logical alias, not another physical connector or a nested simulation model. Removing it removes metadata, not its hardware. Complete-instance duplication remaps its boundary metadata; deleting members prunes affected endpoints.

Capture also carries allocated requirements, assumptions/evidence, functions and decisions, closes their requirement references, and discloses trimmed external links. Insertion remaps every live record/reference, including decision criteria, cells and the selected alternative; the destination brief, comments and report metadata remain its own. Source provenance stays distinguishable: copied evidence snapshots are removed and **Verified** becomes **Documented** when evidence text exists, otherwise **Assumed**. Portable imports receive the same downgrade at insertion. A copied source declaration never verifies the inserted hardware. Hardware, boundaries and carried review insert atomically in one Undo step; capacity failure adds nothing.

## Floating panels

Asset library, Properties, Checks, On the canvas, and Assistant have independent floating frames. Drag a title bar or resize its corner, collapse to its title, or hide with the eye-off control. **Panels** reopens them, controls canvas/view/status bars, resets layout, and offers **Focus canvas**. **Restore workspace** returns your chosen visibility. Panel controls live in **Studio tools** on narrow screens; one panel is active at a time. Focused move/resize handles accept arrow keys and Escape cancels a pointer gesture.

Panel preferences are device-local and separate from concept data and Undo. Panels stay reachable after viewport changes. Assistant drafts and transcripts survive hiding; pending requests are cancelled.

## Controls

| Control                        | Action                                                       |
| ------------------------------ | ------------------------------------------------------------ |
| V / H / C / N                  | Select / pan / connect / note                                |
| M                              | Mount the selected free part on the next compatible position |
| Drag empty canvas (2D Select)   | Box-select whole assets; Shift adds                          |
| Shift + drag (3D)              | Box-select whole assets while keeping normal orbit mode     |
| Space + drag                   | Pan                                                          |
| Scroll over canvas             | Zoom around the pointer                                      |
| Arrow keys / Shift + arrows    | Nudge selected item by 1 / 10 units                          |
| Delete or Backspace            | Remove selection and attached connections                    |
| Cmd/Ctrl + Z                   | Undo                                                         |
| Cmd/Ctrl + Shift + Z, Ctrl + Y | Redo                                                         |
| Escape                         | Cancel a gesture, connection, or uncommitted field edit      |
| Enter or blur                  | Commit a text or numeric field                               |

Select an asset and use the trash button in either canvas toolbar, **Delete/Backspace**, or **Delete** in Properties. A keyboard-reference button sits beside the canvas tools. Removal is one Undo step with its attached connections; locked objects are kept with an explanatory count. A robot-part removal attempt explains the distinction and offers **Select whole asset** rather than silently deleting the robot. Selection IDs are reconciled after committed transitions so deleted objects do not stay selected.

Editor shortcuts work from floating-panel content, but do not edit the canvas while typing in a field, using panel move/resize/header controls, or working in the Assistant or a dialog. Undo tracks the last 100 document changes for the open project. Switching projects resets undo history. On narrow screens, use **Studio tools → Panels** to open the library or Properties. Touch users can tap assets to add them and drag placed items.

Space activates focused buttons without panning the canvas. Resizing the 2D workspace keeps its current center and zoom; use Fit to frame the entire concept. In a dialog, Escape cancels a field draft and keeps focus inside the dialog; press Escape again to close it.

## Mounts, wiring, and the advisory boundary

Every platform declares named mount points (a car offers roof, windshield, grille, trunk, and mirrors; helmets offer front, top, left, right, and rear), and any asset with mounts can host parts — including future carrier boards. A mount holds one component; occupied positions are not offered. Mounts are catalog guidance, not a constraint: parts without a valid position are still placed freely.

Components declare illustrative ports (power in, video out, CAN, Ethernet, GMSL…), and connections can record which ports they use. The AI assistant's connect proposals carry kinds and mediums with the same validation as manual edits. Current documents use schema version 5; versions 1–4 remain readable.

Mounts, wiring, checks, coverage and user-entered budgets communicate intent and catch omissions. Vizio does not validate pinouts, simulate communication protocols, or certify electrical/mechanical designs.

## Blender-authored models

Passenger car, SUV, motorcycle helmet, bicycle helmet, and RDK X5 use original Blender-authored geometry in 3D. Realistic 2D uses matching studio renders; painted surfaces remain recolorable. CAD and Stylized retain vector illustrations in 2D and use the authored geometry in 3D. Other assets keep their procedural models; Horizon hardware has dedicated package, module, controller, and camera geometry.

Generated GLBs and PNGs live in `src/assets/generated`. Rebuild them with Blender 5.1:

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/build-assets.py
```

Pass selected IDs after `--` to rebuild individual models. The app requests GLBs only when needed and keeps the procedural preview while loading. Exported SVGs embed rendered images, so they work offline; CAD/Stylized SVGs remain vector artwork.

## Exploded views and video

Open **3D → Present & record**. **Add showcase shots** frames a hero three-quarter, side profile, and overhead scene around the concept automatically, and caption presets offer starting text for each beat of a hardware walkthrough. **Material layers** separates the visible material groups within each model; **Scene components** spreads the vehicle and placed components apart. Use the slider, Animate explosion, Fit exploded view, Reassemble, and Rotate showcase to present your idea. These are temporary presentation transforms and do not change the saved layout. Material layers use the existing geometry, not hidden mechanical internals.

**Record video** captures the 3D scene at up to 30 fps, without audio or editor selection handles. Pause/Resume excludes paused time; **Stop & save** downloads the clip and opens a playback preview with a Download video button. Recording automatically stops and saves after two minutes, near the size limit, or when leaving the 3D workspace. The format is WebM or MP4 according to browser support; WebM duration metadata is repaired for playback and seeking. Turn off Ground grid for a clean backdrop. Unsupported browsers can still export a 3D PNG.

## Saved presentation scenes

In **3D → Present & record**, frame your model and choose **Save view**. Each scene remembers the camera position and target, exploded view, ground grid and showcase rotation. Select a scene to name it, add a caption, set its duration (1–30 seconds), or **Update view** after reframing. Use the arrows to reorder scenes and the trash button to remove one. A project supports up to 30 scenes; all scene edits support Undo and travel with its JSON backup.

**Play sequence** visits each scene once with smooth camera transitions. Pause/Resume preserves the remaining scene time. **Record sequence** captures the same sequence, includes its captions in the video, and saves automatically at the end. Keep the total at 120 seconds or less to record the whole sequence. The selected scene’s caption also appears in a manual recording. Long captions wrap to three lines and are shortened with an ellipsis when necessary. The recording retains its starting dimensions if the workspace is resized. Keep the tab foreground for smooth playback; browsers may throttle background work.

## Named revisions

Choose **Revisions** in the header and give the current concept a milestone name. Select a revision to preview its 2D layout and component/scene counts; **Compare with current** shows the revision beside the live concept with changes labeled as Design, Placement, Review or Presentation. Summaries include edits to existing connection endpoints, ports and mediums, mount anchors and offsets, 2D/3D placement, the brief, requirements, assumptions/evidence, behavior models, scenes and advisory settings. Identically named parts receive a short identity suffix to distinguish them. **Restore revision** first saves the current concept as a recovery snapshot, then restores the saved layout, 3D poses, presentation scenes and authored behavior models. Undo returns to the pre-restore design. If the project changes during the asynchronous restore or recovery cannot be saved, the active concept stays unchanged.

Revisions persist in this browser’s IndexedDB, with up to 30 per concept and a shared 6 MB budget; oldest snapshots expire first. Revisions are separate from project JSON exports and are not cloud backups. Export important milestones as JSON for long-term storage. Clearing site data also removes local revisions.

The selected revision also has **Review comments** with an author, comment text and a manual resolved flag. Comments are bound to that snapshot ID and travel with project/report exports, even when the local snapshot later expires. Names and resolutions are local declarations, not authenticated team sign-off. Comment creation/resolution supports Undo; restoring a snapshot restores its document metadata too.

## Saving and backups

Committed edits autosave after 400 milliseconds through asynchronous IndexedDB transactions. **Saved on this device** appears only after the transaction commits. Simulation and drag previews are excluded. Wait for that status or export a backup before closing; browser shutdown cannot guarantee completion of a pending asynchronous write.

Each write atomically compares its expected stored revision. BroadcastChannel notifications and focus refresh coordinate tabs: clean documents follow saved updates, while tabs with unsaved document edits keep their work and receive a conflict notice. Refreshes wait until an active preview, save or project transition finishes; a remote update never replaces a live preview. A stale save or deletion cannot overwrite a newer revision. Export conflicting drafts and import them as separate concepts to preserve both.

If storage fails or is unavailable, the active design remains editable in memory with an explicit error and JSON backup. Switching away is blocked when it would lose unsaved work. Corrupt records are retained and reported without hiding healthy projects. Import accepts schema versions 1–5 JSON up to 2 MB, with up to 500 placed items and 1,000 connections.

**Projects → Recovery** exposes unreadable records, preserved originals and earlier-version backups for raw-byte download. Replacing or removing an unreadable record requires preservation in the same transaction; preservation failure leaves the original untouched and blocks that save. **Retry preservation** reads back the stored copy before reporting success. Deleting an unreadable original is an explicit confirmed action, not an automatic repair.

Long-form brief, requirement, assumption, interface and comment drafts are kept separately by project/record/field, with explicit **Restore/Discard**, changed-base warnings and focus restoration. Storage is bounded to 100 drafts, 512 KiB of UTF-8 draft/base text and 32 Ki characters per field/form; oldest drafts expire first. Over-cap/unavailable storage is reported while text remains editable in memory. Committing/cancelling or deleting a record clears its draft. Pending asynchronous writes, including the last 300 ms of typing, are best effort on navigation/shutdown; commit or copy important text before closing.

Startup migrates legacy localStorage projects into IndexedDB without replacing newer stored documents. Raw legacy records are retained in the database's backup store and their original localStorage keys are left untouched. Migration is idempotent, including after deleting a migrated project. Schema 5 JSON/share links/bundles retain review data, robot poses, profiles, motion, budget settings and authored behavior models; older Vizio builds cannot read the new format.

Projects, uploaded models, assemblies, revisions and behavior-run archives remain browser/origin-local, not cloud backups or simultaneous collaborative editing. Clearing site data removes them. Use editable JSON and portable bundles for durable concept backups and device transfer; export run JSON/CSV separately because project backups omit run arrays. Sharing only the app URL does not share a concept.

## Code map

- `src/model`: document contracts, validation, and starter data.
- `src/assets`: component catalog and SVG illustrations.
- `src/editor`: reversible commands, history, and geometry.
- `src/canvas`: shared SVG scene and pointer interactions.
- `src/components`: library, inspector, dialogs, and toolbars.
- `src/storage`: transactional IndexedDB saving, migration, tab coordination and import.
- `src/export`: standalone vector and raster output.
- `src/spatial`: Three.js geometry, camera/transform controls, and spatial placement.
- `src/simulation`: fixed-step motion, contact timelines and opt-in Rapier dynamics.
- `src/behavior`: scalar block diagrams, Euler/RK4 execution, scenarios/checks, plots and separate run storage/exports.
- `src/budgets`: declared-input power, data and recording calculations/exports.
- `src/assemblies`: reusable recipes, identity remapping and portable gallery import.
- `ops`: Lightsail Nginx configuration and repeatable release script.

Source is formatted with Prettier: `npx prettier --write src`.

See [verification notes](docs/verification.md) for observed checks and [the design](docs/superpowers/specs/2026-10-09-vizio-design.md) for scope.

See the [roadmap](docs/roadmap.md) for planned work, including the Schematica-style AI assistant.

## AI assistant

Open **Assistant** in the top bar for concept help and previewable, undoable edits. Provider configuration is intentionally empty; the rest of Vizio works without a key. Named chats stay per concept in this browser: **New chat** retains earlier conversations; switch, rename or explicitly delete them from the chat list. Keys stay in session memory unless you choose **Remember the key on this device**; **Forget key** removes the active preset's credential. Project JSON contains neither chats nor credentials. See [provider setup](docs/assistant-providers.md), [the assistant guide](docs/ai-assistant.md) for retention/privacy limits, and [relay setup](server/README.md) for deployment.
