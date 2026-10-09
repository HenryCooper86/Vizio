# Vizio: mobility concept canvas

Status: implemented and verified; all independent review findings fixed
Date: 2026-10-09

## Purpose and agreed direction

Vizio is a web application for visualizing mobility product ideas. A user chooses a vehicle, places components, connects systems, and adds explanations to produce a visual suitable for a proposal or business plan.

The user requested different vehicle types and parts, including lidar, radar, cameras, mirrors, IVI, wheels, motorcycles, airplanes, and drones. The accepted initial direction is a 2D canvas with top and side vehicle views, an asset library, annotations, saving, and export.

Working assumption: the audience includes automotive professionals presenting ideas to clients and discussing early system concepts with engineers. The first version prioritizes clear communication and quick editing. Geometry and sensor coverage are illustrative; the product does not claim engineering simulation or dimensional accuracy.

The project directory is empty. This specification defines a standalone first release with no dependency on an existing application.

## Approach

Use a React and TypeScript application with an SVG canvas, served locally through Vite and buildable as a static website. SVG provides editable vector assets and makes crisp export practical. A small, explicit document model holds the editable concept separately from transient interface state.

Alternatives considered:

- A generic diagram editor would make node connections easy, but would need substantial customization for placing recognizable parts over a vehicle.
- A 3D configurator would communicate physical form well, but would introduce model sourcing, camera controls, and attachment constraints before the core planning workflow is established.

The 2D SVG approach is selected for the first release. It can later support additional vehicle art and component packs without changing saved project structure.

## Main workflow

1. Open a starter concept showing a car with a small sensor arrangement, system connections, and an explanatory note.
2. Start a new concept or edit the starter. Give the concept a name and choose a vehicle and view.
3. Search or filter the library and click or drag an asset onto the canvas.
4. Select an item to move, resize, rotate, rename, recolor, duplicate, or delete it.
5. Use the connection tool to link two components. Give a connection a label and choose whether it has an arrow.
6. Add notes and optional sensor coverage graphics to explain the concept.
7. Save locally and export a presentation image or an editable project file.

## Interface and visual direction

The editor opens directly into the working canvas. It has a compact top bar, a searchable library on the left, a large central drawing surface, and a properties panel on the right. A small canvas toolbar contains select, pan, connect, and note tools. Zoom and fit controls sit at the lower edge of the canvas.

The top bar contains the editable project name, save state, project actions, undo/redo, and export. The properties panel shows instructions when nothing is selected and relevant controls when a component, vehicle, note, or connection is selected.

Use an automotive studio drawing-board aesthetic: a pale cool canvas (#F3F6F8), white panels (#FFFFFF), deep blue-gray text (#263746), muted secondary text (#617583), blue selection and action accents (#246BCE), and orange sensor highlights (#E48937). Borders, spacing, and restrained shadows communicate which controls are interactive. Use a locally available system sans-serif stack with clear size and weight hierarchy. Keep labels in sentence case.

Vehicle and component illustrations carry the visual identity. They should be recognizable vector drawings with consistent detail, rather than emoji or generic boxes. The canvas has a subtle grid that can be toggled and is omitted from export by default.

On smaller screens, the library and inspector become drawers so the canvas stays usable. Desktop is the primary editing environment, but touch selection, dragging, and toolbar controls must work. All regular controls have accessible names and visible keyboard focus. A keyboard-accessible item list offers selection without clicking the canvas.

## Asset library

Vehicle types in the first release:

- Passenger car
- SUV
- Delivery van
- Truck
- Motorcycle
- Airplane
- Quadcopter drone

Each vehicle has top and side illustrations. Changing the vehicle or view keeps the current component positions and makes it clear that the user may need to reposition parts. Vehicle bodies can be moved, resized, and rotated but start locked to avoid accidental movement; an explicit lock control toggles this state.

Component types in the first release:

- Lidar
- Radar
- Camera
- Side mirror
- IVI display
- Wheel
- Battery
- Electronic control unit
- Electric motor

The library groups components into sensors, cockpit and exterior, and power and control. Search matches asset names and common aliases such as infotainment and ECU. Assets can be reused any number of times. A text note is available from the canvas toolbar.

## Canvas behavior

All document positions and dimensions use a shared canvas coordinate system. Screen zoom and pan affect only the viewport. Pointer coordinates are transformed into canvas coordinates before editing items.

- Selection shows a visible outline and resize handles. The inspector provides numeric size and rotation controls as an accessible alternative.
- Dragging moves an unlocked item. Optional grid snapping uses the same canvas units at every zoom level.
- Wheel zoom is centered on the pointer. Pan uses the pan tool or space-drag. Buttons offer zoom in, zoom out, and fit content.
- Connections refer to item IDs and follow the boundaries of their endpoints when items move or resize. Deleting an endpoint also deletes its connections.
- Notes contain editable plain text and a background color. Note text is never interpreted as HTML.
- Camera and radar coverage is an optional wedge; lidar coverage is an optional ring. Its size, angle where applicable, and visibility can be edited. Coverage rotates and moves with its component and uses conceptual canvas dimensions.
- Duplicate makes a new item with a fresh ID and a small position offset. It does not copy connections.
- Delete/Backspace removes the selection. Arrow keys nudge a selected unlocked item. Shortcuts do not run while typing into a field.
- Undo/redo records document changes, including dragging as one action. Selection, pan, and zoom do not create history entries. History is bounded to 100 actions per open project.
- Bring forward and send backward change draw order. Connections and coverage remain below components so labels and parts stay readable.

Multi-user editing, physical simulation, 3D viewing, accounts, cloud storage, and automatic generation from prompts are deferred to later releases.

## Project storage and export

Projects are saved in browser local storage with stable IDs, names, and update times. A project picker supports creating, opening, renaming, and deleting locally saved concepts. Deletion requires confirmation. Loading another project resets the undo history after preserving the current project.

Changes autosave after a short debounce. Show “Saving,” “Saved on this device,” or a visible failure state based on actual storage results. On storage failure, keep the active document in memory and make JSON download available. Validate stored data before loading; an unreadable saved record must not prevent creating or opening other projects, and must not be silently overwritten.

Exports:

- SVG: vector drawing cropped to content with a margin, excluding editor controls and selection.
- PNG: rasterized from the same SVG at a useful presentation resolution with a solid background.
- JSON: versioned editable project document for backup and transfer.

JSON import validates the schema, IDs, asset types, finite geometry, bounded text lengths, and connection endpoints before changing the open project. Import creates a new project ID so it cannot overwrite an existing project. Invalid files produce an actionable error. Export uses embedded vector shapes and system fonts so it has no external image or font dependencies.

## Architecture and data flow

Separate the implementation into the following units:

- Asset catalog: asset metadata, categories, default sizes, and SVG renderers.
- Document model: typed project, item, connection, coverage, and schema-version definitions.
- Editor state: document commands, selection, tool, viewport, and undo/redo history.
- Geometry helpers: coordinate conversion, item bounds, connection endpoints, and content bounds.
- Canvas: SVG rendering and pointer interactions; delegates document mutations to commands.
- Panels: library, toolbar, project picker, and selection inspector.
- Persistence: schema validation, browser storage, and JSON import/download.
- Image export: serializes the document through reusable SVG rendering and creates PNG output.

A project stores `schemaVersion`, `id`, `name`, timestamps, vehicle configuration, component/note items, and connections. Every editable object has an ID. Placed objects store position, size, rotation, layer order, label, color, and lock state as applicable. Sensor objects may also store coverage settings. Connections store source/target IDs, label, and arrow style.

User actions create document commands. Commands update the document and history, which rerenders the canvas and inspector and schedules saving. Viewport and selection state remain outside the exported document. Stored and imported data passes through validation before entering editor state.

## Validation and acceptance criteria

The first release is complete when a user can:

1. Create a named project, choose any of the seven vehicles, and switch its view.
2. Find every requested component and place multiple instances.
3. Move, resize, rotate, duplicate, and remove parts while zoomed or panned.
4. Connect two parts, move an endpoint, and see the connection update correctly.
5. Add a note and configure illustrative coverage on supported sensors.
6. Undo and redo a sequence of placement, movement, connection, and deletion.
7. Reload the browser and recover saved concepts, then switch between projects.
8. Export a readable SVG and PNG and round-trip a JSON project.
9. Receive clear errors for invalid imports or failed saving without losing the current canvas.

Automated checks cover coordinate transforms, connection geometry, deletion with connected edges, undo/redo grouping, schema validation, and export content bounds. A production build must pass. Browser checks exercise the full create/edit/save/reload/export workflow, keyboard controls, and a narrow viewport. Visual review checks the starter composition, asset readability, property-panel layout, and exported images.

## Delivery boundary

Deliver the source project, local run instructions, a working development preview, and verification results. Hosting and a public deployment are separate follow-up work. The first release stores user work on the current device and provides downloadable backups.
