# Vizio

A browser-based mobility concept studio. Pick a vehicle, place its components, connect systems, and turn the concept into a presentation image.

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

The production build is a static website in `dist/`. No backend, API key, or account is required. A public deployment is not included.

## Create a concept

- Open **Projects** to create, open, or delete a concept, or import a Vizio JSON file.
- Choose a base vehicle from the canvas selector or the vehicle library. Seven types include passenger cars, SUVs, vans, trucks, motorcycles, airplanes, and drones. All have top and side views.
- Click a component to add it at the canvas center, or drag it from the library onto the canvas. Search supports terms such as “ECU,” “vision,” and “infotainment.”
- Select an object on the canvas or in **On the canvas**. Drag to move it, use corner handles to resize, or edit exact values in Properties. The vehicle starts locked; unlock it to transform it.
- Use **Connect components** to choose a source and target. Connections follow their components. Select an edge or its entry in the item list to edit its label and arrow.
- Use **Add note**, then click the canvas to place a note. Camera, radar, and lidar parts have optional illustrative coverage graphics.
- **Export** downloads PNG, SVG, or editable JSON. Exported drawings omit the grid and selection controls. JSON imports open as new projects.

Changing vehicle type or view adjusts the silhouette's proportions while retaining its center, rotation, and relative custom scale. Placed parts stay in place and may need repositioning.

## Controls

| Control | Action |
| --- | --- |
| V / H / C / N | Select / pan / connect / note |
| Space + drag | Pan |
| Scroll over canvas | Zoom around the pointer |
| Arrow keys / Shift + arrows | Nudge selected item by 1 / 10 units |
| Delete or Backspace | Remove selection and attached connections |
| Cmd/Ctrl + Z | Undo |
| Cmd/Ctrl + Shift + Z, Ctrl + Y | Redo |
| Escape | Cancel a gesture, connection, or uncommitted field edit |
| Enter or blur | Commit a text or numeric field |

Shortcuts do not edit the canvas while typing in a field. Undo tracks the last 100 document changes for the open project. Switching projects resets undo history. On narrow screens, use the library and properties buttons in the top bar to open the drawers. Touch users can tap assets to add them and drag placed items.

## Saving and backups

Committed edits autosave after 400 milliseconds. **Saved on this device** means the document was written to this browser's local storage. Projects are specific to the browser and website address; clearing site data removes them. Export editable JSON for durable backups and device transfer.

An unchanged tab does not rewrite saved work. If a dirty tab detects that another tab has changed the stored project, it keeps the local draft and shows a save conflict. Download JSON before reloading; import that backup as a separate concept to retain both versions.

If saving fails, Vizio retains the active document in memory, displays an error, and offers a JSON backup. It blocks switching away when the current project cannot be saved. Corrupt stored records are retained and reported without blocking healthy projects. Import accepts schema version 1 JSON up to 2 MB, with up to 500 placed items and 1,000 connections.

This release supports conceptual layout and communication. Coverage and dimensions use canvas units, with no physical simulation, calibrated sensor range, CAD accuracy, 3D models, cloud sync, or simultaneous collaboration.

## Code map

- `src/model`: document contracts, validation, and starter data.
- `src/assets`: component catalog and SVG illustrations.
- `src/editor`: reversible commands, history, and geometry.
- `src/canvas`: shared SVG scene and pointer interactions.
- `src/components`: library, inspector, dialogs, and toolbars.
- `src/storage`: local saving and import.
- `src/export`: standalone vector and raster output.

Source is formatted with Prettier: `npx prettier --write src`.

See [verification notes](docs/verification.md) for observed checks and [the design](docs/superpowers/specs/2026-10-09-vizio-design.md) for scope.
