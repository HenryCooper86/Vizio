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

## Create a concept

- Open **Projects** to create, open, or delete a concept, or import a Vizio JSON file.
- Choose a base vehicle from the canvas selector or the vehicle library. Ten types include passenger cars, SUVs, vans, trucks, motorcycles, bicycles, electric scooters, cargo tricycles, airplanes, and drones. All have top and side views.
- Choose **Realistic**, **CAD**, or **Stylized** from **Style** above either workspace. The choice is saved with the project, supports undo, and carries through the library, 2D exports, and 3D PNGs.
- A fresh concept shows a start card pointing at the library and templates; it disappears as soon as you add anything. Click a component to add it at the canvas center, or drag it from the library onto the canvas. Search supports terms such as “ECU,” “vision,” and “infotainment.”
- Dropping or adding a component on a platform or helmet opens a **mount chooser** with the free positions it fits. Choose one to attach it — the part then follows its host when the host moves, rotates, or resizes, in both 2D and 3D. Escape or **Keep free placement** leaves it where it landed; dragging a mounted part only fine-tunes its offset, and **Detach** in Properties frees it again.
- Select an object on the canvas or in **On the canvas**. Drag to move it, use corner handles to resize, or edit exact values in Properties. The vehicle starts locked; unlock it to transform it.
- In **2D**, hover over or select a component to reveal its labeled ports. Drag from one port to another with a live preview, or choose the two ports with taps or Enter/Space. The ports set the connection kind; a medium is filled only when both endpoints declare exactly one shared option. Select a wire and drag either end to reconnect it. Escape cancels; each completed connection or reconnection is one undo step. Separate power and data links can join the same assets. **Connect components** (C) still supports choosing two components and setting the kind and medium in Properties. See [asset connections](docs/asset-connections.md). Each kind draws with its own line style — orange solid with a plug badge for power, dashed for data, dotted for control, arced with a wave badge for wireless, and doubled for mechanical — in both workspaces.
- The floating **Checks** panel lists advisory findings such as an unpowered camera, a sensor output that connects nowhere, two links sharing one connector, a GMSL2 link that does not originate from a camera, a long MIPI CSI-2 run, mixed 12 V / 48 V power feeds on one device, a battery that feeds nothing, or dense Wi-Fi + Bluetooth sharing of the 2.4 GHz band. Click a finding to select the part. **Advisory packs** silences a rule family or retunes the MIPI length limit — saved with the concept, so preferences travel in share links and bundles and every change is one undo step. Checks catch omissions; they never block editing and Vizio does not certify designs.
- Use **Add note**, then click the canvas to place a note. Camera, radar, and lidar parts have optional illustrative coverage graphics.
- Open **Brief** in the header to describe the user, problem, outcome, scenario, constraints, and engineering-review question. Add requirements with verification plans; link them to items and connections. Record assumptions with evidence text and an explicitly declared status. Removing a linked item or connection keeps the statement and clears its reference; removing a requirement clears assumption references. Each committed edit supports Undo. Text commits on blur; Escape cancels a draft.
- Choose **Preview review report** from Brief, or **Export → Engineering review report**. The current brief, requirements, assumptions, drawing, components, mounts, wiring, advisory settings, and findings form one report. Download a standalone HTML file with embedded artwork, or Markdown. Open the HTML in a browser to print or save as PDF. Unallocated requirements and unknown capabilities remain explicit; evidence status is declared by the author.
- Use **Export** to download PNG or SVG, an editable JSON project, or a **wiring summary** — a component-and-connection list with mounts, kinds, mediums, and per-hardware unit counts, copyable as Markdown or downloaded as `.md`, with a **Download CSV** instance-level bill of materials for spreadsheets and BOM tools. **Share link** packs the whole concept into a URL (no files, no server) — opening it offers to import the concept as a new project. **Concept bundle** downloads one `.vizio.json` with the project _and_ its uploaded models; importing a bundle (Projects → Import project) restores the models under their original ids. Exported drawings omit the grid and selection controls. JSON imports open as new projects.

Changing vehicle type detaches mounted parts in place; switching view keeps them attached and repositions them through per-view mount anchors. Helmets host the same mount system, so a micro camera can sit on a helmet's front, top, sides, or rear.

## Templates, groups, and 3D

The Projects dialog shows a live drawing thumbnail for every concept. Projects offers the Feature tour (a guided concept exercising mounts, typed wiring, checks, and saved scenes), Urban ADAS, Delivery drone, Connected motorcycle, Smart motorcycle helmet, Smart bicycle helmet, Horizon Mono 6 ADAS, and Horizon SuperDrive templates. Each opens as a separate editable concept. The motorcycle-helmet template now includes a ride-recording brief, linked requirements and assumptions, and the missing processing, storage, control and retrieval roles. Helmet templates start without a vehicle; new drone templates use compact sensors and a flight controller.

The library has 66 parts across **Automotive**, **Compact & wearable**, **D-Robotics ecosystem**, and **Horizon Robotics** collections. Combine collection/category filters with search. Compact cameras, lidar, radar, ToF, IMU, GNSS, and batteries have smaller default models; full-face, open-face, and bicycle helmets are separate assets.

**Models** in the library uploads your own binary glTF (.glb) meshes, up to 20 MB and 60 per device, as components or vehicle platforms. Uploads are normalized (grounded, centered, and scaled to a catalog-like envelope), get a rendered preview for 2D views and library cards, and appear in the canvas and 3D vehicle selectors, each showing a preview beside the selector when active. Custom components wire like generic electronics (power in, one data out). Uploaded platforms start with the shared mount layout (roof, windshield, grille, trunk, mirrors); select one and open **Platform mounts** in Properties to rename, reposition, add, or delete mount points for that platform — positions are meters in the normalized envelope and 2D anchors follow automatically. The layout is device library metadata: every concept using the platform sees it, and parts bound to a removed mount surface as a check finding. Models live in this browser's storage — projects reference them by ID; share links don't carry models (placeholders appear elsewhere), but concept bundles embed them. Deleting an upload never removes items from projects.

The D-Robotics collection includes RDK X5/X3/S100 boards and modules, cameras, stereo modules, IMU, enclosures, expansion boards, power accessories, and documented partner cameras. Properties identifies the vendor and links to product references; the collection links to RDK Studio and NodeHub. The Horizon collection adds Journey 2/3/5, Journey 6B/E/M/P, 6E/M SiP modules, the Matrix 6 reference design and a Mono 6 smart-camera reference. The Mono 6 ADAS and SuperDrive templates provide illustrative layouts with generic sensors, not official bills of materials. See [catalog sources](docs/asset-sources.md). Named products use original illustrative geometry; displayed dimensions are model envelopes, not manufacturing drawings or a compatibility guarantee. Generic lidar/radar models are not branded as D-Robotics products.

Shift-click canvas objects or entries in the item list to select several. Group, ungroup, align, duplicate, or delete them from Properties. Drag a selected object to move the selection. Locked objects stay in place. Groups are flat and can contain components and notes. Cmd/Ctrl+G groups, Cmd/Ctrl+Shift+G ungroups, and Cmd/Ctrl+D duplicates the selection.

Use **3D** in the header to open the spatial workspace. Orbit by dragging empty space, zoom with the wheel, and pan with the right mouse button. Camera presets and Fit restore a useful view. Select a component or unlock the vehicle, then use Move/Rotate/Scale handles or exact **3D placement** fields. Dragging commits one undo action; Escape cancels. Scaling is uniform. The download icon beneath the scene exports a 3D PNG; the header's Export menu exports the 2D diagram or complete JSON.

Names, colors, components, and connections are shared between modes. Spatial positions are initialized from the 2D diagram and then stored separately, so arranging a 3D scene does not disturb presentation layout. Notes remain in 2D. Models and sensor coverage are illustrative, with no CAD or simulation accuracy. WebGL is required for 3D; the 2D workspace and backups remain accessible if 3D cannot load.

Vehicles use detailed technical illustrations in 2D and procedural models with shaped bodywork, glazing, lights, wheels, and mechanical details in 3D. Components include recognizable housings, lenses, connectors, cooling fins, and mounting hardware. Realistic uses shaded illustrations and reflective materials, CAD uses restrained colors and edge lines, and Stylized uses simplified colors and matte materials. Existing projects without a style open in Realistic.

## Floating panels

Asset library, Properties, Checks, On the canvas, and Assistant have independent floating frames. Drag a title bar or resize its corner, collapse to its title, or hide with the eye-off control. **Panels** reopens them, controls canvas/view/status bars, resets layout, and offers **Focus canvas**. **Restore workspace** returns your chosen visibility. Panel controls live in **Studio tools** on narrow screens; one panel is active at a time. Focused move/resize handles accept arrow keys and Escape cancels a pointer gesture.

Panel preferences are device-local and separate from concept data and Undo. Panels stay reachable after viewport changes. Assistant drafts and transcripts survive hiding; pending requests are cancelled.

## Controls

| Control                        | Action                                                       |
| ------------------------------ | ------------------------------------------------------------ |
| V / H / C / N                  | Select / pan / connect / note                                |
| M                              | Mount the selected free part on the next compatible position |
| Space + drag                   | Pan                                                          |
| Scroll over canvas             | Zoom around the pointer                                      |
| Arrow keys / Shift + arrows    | Nudge selected item by 1 / 10 units                          |
| Delete or Backspace            | Remove selection and attached connections                    |
| Cmd/Ctrl + Z                   | Undo                                                         |
| Cmd/Ctrl + Shift + Z, Ctrl + Y | Redo                                                         |
| Escape                         | Cancel a gesture, connection, or uncommitted field edit      |
| Enter or blur                  | Commit a text or numeric field                               |

Shortcuts do not edit the canvas while typing in a field. Undo tracks the last 100 document changes for the open project. Switching projects resets undo history. On narrow screens, use the library and properties buttons in the top bar to open the drawers. Touch users can tap assets to add them and drag placed items.

## Mounts, wiring, and the advisory boundary

Every platform declares named mount points (a car offers roof, windshield, grille, trunk, and mirrors; helmets offer front, top, left, right, and rear), and any asset with mounts can host parts — including future carrier boards. A mount holds one component; occupied positions are not offered. Mounts are catalog guidance, not a constraint: parts without a valid position are still placed freely.

Components declare illustrative ports (power in, video out, CAN, Ethernet, GMSL…), and connections can record which ports they use. The AI assistant's connect proposals carry kinds and mediums with the same validation as manual edits. Projects are saved as schema version 3; version 1 and 2 files keep opening, and a version 2 record is backed up before its first version 3 save.

Mounts, wiring, checks, and coverage communicate intent and catch omissions. Vizio does not compute electrical loads, validate pinouts, or simulate protocols.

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

Choose **Revisions** in the header and give the current concept a milestone name. Select a revision to preview its 2D layout and component/scene counts; **Compare with current** shows the revision beside the live concept with changes labeled as Design, Placement, Review or Presentation. Summaries include edits to existing connection endpoints, ports and mediums, mount anchors and offsets, 2D/3D placement, the brief, requirements, assumptions/evidence, scenes and advisory settings. Identically named parts receive a short identity suffix to distinguish them. **Restore revision** first saves the current concept as a recovery snapshot, then restores the saved layout, 3D poses and presentation scenes. Undo returns to the pre-restore design. If the project changes during the asynchronous restore or recovery cannot be saved, the active concept stays unchanged.

Revisions persist in this browser’s IndexedDB, with up to 30 per concept and a shared 6 MB budget; oldest snapshots expire first. Revisions are separate from project JSON exports and are not cloud backups. Export important milestones as JSON for long-term storage. Clearing site data also removes local revisions.

## Saving and backups

Committed edits autosave after 400 milliseconds. **Saved on this device** means the document was written to this browser's local storage. Projects are specific to the browser and website address; clearing site data removes them. Export editable JSON for durable backups and device transfer.

An unchanged tab does not rewrite saved work. If a dirty tab detects that another tab has changed the stored project, it keeps the local draft and shows a save conflict. Download JSON before reloading; import that backup as a separate concept to retain both versions.

If saving fails, Vizio retains the active document in memory, displays an error, and offers a JSON backup. It blocks switching away when the current project cannot be saved. Corrupt stored records are retained and reported without blocking healthy projects. Import accepts schema versions 1–3 JSON up to 2 MB, with up to 500 placed items and 1,000 connections.

New saves use schema version 3. Before a legacy local record is upgraded, its original JSON is preserved at `vizio.backup.v1.<project-id>` or `vizio.backup.v2.<project-id>` in local storage. JSON, share links and bundles include the optional concept-review data. Earlier Vizio builds cannot read this new metadata; transfer it using the updated application. Projects are still local to each browser, with no cloud sync or simultaneous collaboration. Sharing the app URL does not share a concept; use JSON export/import to transfer a design.

## Code map

- `src/model`: document contracts, validation, and starter data.
- `src/assets`: component catalog and SVG illustrations.
- `src/editor`: reversible commands, history, and geometry.
- `src/canvas`: shared SVG scene and pointer interactions.
- `src/components`: library, inspector, dialogs, and toolbars.
- `src/storage`: local saving and import.
- `src/export`: standalone vector and raster output.
- `src/spatial`: Three.js geometry, camera/transform controls, and spatial placement.
- `ops`: Lightsail Nginx configuration and repeatable release script.

Source is formatted with Prettier: `npx prettier --write src`.

See [verification notes](docs/verification.md) for observed checks and [the design](docs/superpowers/specs/2026-10-09-vizio-design.md) for scope.

See the [roadmap](docs/roadmap.md) for planned work, including the Schematica-style AI assistant.

## AI assistant

Open **Assistant** in the top bar for concept help and previewable, undoable edits. Provider configuration is intentionally empty; the rest of Vizio works without a key. Chat history stays in this browser. Keys stay in memory for the browser session unless you explicitly choose **Remember the key on this device**; hiding a panel retains the connection. **Forget key** removes the active preset’s credential. See [provider setup](docs/assistant-providers.md), [the assistant guide](docs/ai-assistant.md) for capabilities, privacy, local setup and verification, and [relay setup](server/README.md) for Lightsail deployment.
