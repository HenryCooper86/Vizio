# Vizio: 2D tools, 3D workspace, and Lightsail hosting

Date: 2026-10-09
Status: implementation brief for the user's approved three-part scope

## Intended outcome

Extend the existing automotive concept builder so a user can assemble ideas faster in 2D, inspect and position the same components in 3D, and use the app from a public link. The user approved all three directions and supplied a Lightsail server for hosting. The GitHub repository stays private. Saved concepts remain browser-local; the public URL does not share a user's project files.

## Architecture and scope

Keep React, SVG, the command/history model, and local persistence. Add a lazy-loaded Three.js workspace, procedural recognizable vehicle/component models, and a version 2 project schema. Share item identities, names, colors, locks, and connectivity between the two modes. Keep 2D presentation coordinates and 3D placement separate; initialize missing spatial poses from the current diagram and allow numeric/gizmo edits without disturbing the diagram. Do not advertise CAD accuracy or calibrated simulation.

Three approaches considered: separate 3D documents (simple but duplicated edits); one canonical spatial document projected into 2D (breaks existing top/side presentation layouts); shared identities with separate 2D/3D transforms (chosen to retain old layouts and support spatial editing).

## Richer 2D tools

- Shift-select several objects, including through the accessible layer list. Bulk move, duplicate, delete, and alignment each create one undo record.
- Flat named groups of components/notes; selecting a member selects its group. No nested groups. Locked items remain unchanged by bulk operations.
- Templates create separate projects: urban ADAS, delivery drone, connected motorcycle. Templates never overwrite the active concept.
- Add ultrasonic sensor, GNSS antenna, thermal camera, headlamp, charging port, and inverter, with consistent vector and 3D artwork.

## 3D workspace

- A persistent 2D / 3D mode switch in the editor shell.
- All seven vehicles represented by original low-poly geometry; all fifteen component assets represented in 3D.
- Orbit, pan, zoom, camera presets, and fit. Select through ray picking or the existing item list.
- Move/rotate/scale controls and numeric spatial properties. One committed edit per gesture; Escape cancels. Orbit controls pause during transforms. Scene resources are disposed on unmount.
- Same component connections shown in space; optional coverage graphics remain illustrative. Notes remain 2D annotations, clearly identified in the 3D UI.
- 3D PNG capture; existing SVG/PNG diagram export and JSON backups remain available. JSON includes spatial poses and groups.
- WebGL errors show a useful fallback with access to 2D and backups. Load Three.js only upon opening 3D.

## Data preservation

Read both v1 and v2 JSON, reject unsupported versions and invalid references. New saves use v2. Before replacing a legacy local record for the first time, preserve its raw v1 contents under a separate backup key. Preserve all existing conflict and quota safeguards. Group references must resolve, IDs must be unique, and spatial numbers must be finite and bounded. Import always receives a fresh project identity.

## Hosting

Deploy static build assets to the supplied Lightsail Ubuntu host. Use Nginx, immutable release directories, and an atomic current-release symlink so the previous build can be restored. The inspected host has no web server or other listening application. No application secrets or SSH keys enter the repository/build. Start with the supplied IP over HTTP; a custom hostname and trusted HTTPS are a separate configuration step requiring a domain.

## Verification

Regression tests for v1 migration and backups, spatial validation, groups and lock behavior, bulk undo, template identity, and deterministic diagram-to-space mapping. Full existing suite and production build. Browser checks for multi-select/grouping, templates and new parts, 3D models/picking/controls/export, persisted spatial edits, and WebGL fallback. Verify the public release responds and serves the tested asset hashes. Document real limitations and any blocked hosting operation.

## Visual continuity

Retain the light blue-gray canvas, compact technical inspector, blue actions, and orange sensor accents. The new 3D stage is the central visual feature; avoid adding decorative dashboards. Use the same icon language and accessible buttons on desktop and narrow screens.

## Sources checked

- https://threejs.org/docs/pages/OrbitControls.html
- https://threejs.org/docs/pages/TransformControls.html
