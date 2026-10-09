# Vizio verification

Date: 2026-10-09

## Automated verification

- `npm test`: 69 passing tests across nine test files after the independent review fixes (60 before review).
- `npm run build`: passed strict TypeScript checking and Vite's production build.
- Export rendering is loaded on demand. The build has separate application and export bundles and no large-chunk warning.
- `git diff --check`: checked before committing.

The suite covers malformed documents, identity and reference validation, finite geometry, asset aliases, undo/redo, deletion cleanup, lock behavior, view-specific proportions, coordinate transforms, rotated bounds, coverage bounds, SVG rendering and escaping, text wrapping, keyboard editing, gesture grouping/cancellation/outside release, storage corruption and quota errors, save-before-switch timing, excluding gesture previews from autosave, JSON round trips, and raster size limits.

## Observed browser checks

Tested through the Codex in-app browser against `http://127.0.0.1:5173/`.

- Inspected the starter composition at 1440×900 and 390×844, plus the browser's default narrow viewport.
- Created an ADAS concept and selected all seven vehicle types in both top and side views.
- Found and added a camera through its “vision” alias and added a control unit through “ECU.”
- Edited labels, position, size, rotation, color, camera coverage visibility and angle.
- Duplicated a component and restored the original composition using undo.
- Connected camera and control-unit components; edited the connection label and arrow.
- Moved the connected control unit, deleted it, and exercised undo/redo to restore both part and connection.
- Added a multiline note with a long unbroken word and observed wrapping and automatic height.
- Used actual pointer dragging, corner resizing, and library drag-and-drop in the browser.
- Used zoom, pan, fit, and vehicle lock/unlock controls.
- Switched projects and recovered the edited ADAS document following a development-server restart.
- Downloaded actual SVG, PNG, and JSON files; parsed the SVG as XML, inspected the PNG, and inspected the exported document structure.
- Imported the downloaded JSON and observed a second independent project with preserved contents.
- Imported malformed JSON and observed an actionable error while retaining the current document.
- At 390px, opened both drawers, added a battery, opened its properties, undid it, used zoom, and opened project management.
- Captured browser error/warning logs after these checks: no application entries.

The sub-400ms save/switch race, pointer cancellation, release outside the canvas, and storage-failure recovery were tested automatically. Touch hardware was not available; mobile viewport interactions were checked with browser input tools, and pointer handling is shared with touch.

## Fixes found during verification

- Corrected stretched vehicle side views by adapting dimensions to the selected asset/view while retaining center and relative scale.
- Kept project access and undo/redo available at the narrowest responsive breakpoint.
- Added a regression test and fixed Escape so it discards, rather than commits, an inspector draft.
- Split export code from the initial application bundle.

## Artifacts and limits

- Desktop screenshot: [vizio-desktop.jpg](screenshots/vizio-desktop.jpg).
- Browser test downloads: `~/Downloads/ADAS-concept.svg`, `.png`, and `.json`.
- The browser retains the starter and test concepts. No user-supplied project data was modified.
- The preview is local. Storage is per browser/origin. The release does not offer engineering simulation, 3D, or cloud collaboration.

## Independent review and follow-up

A fresh, read-only reviewer checked the implementation against the approved spec and plan and independently reran the original 60-test suite. It reported no critical issues, three important issues, no minor findings, and no declined judgments. All three important issues were reproduced with failing regression tests and fixed:

1. Pending inspector drafts now commit before canvas selection and pointer gestures. Gesture geometry uses the newly committed document. Tests cover both a label edit followed by selection and a numeric position edit followed by dragging, with separate undo steps.
2. Unchanged documents no longer write on autosave, visibility changes, or pagehide. Dirty saves compare the stored document revision before writing and report a conflict without replacing either version. Switching remains blocked while local edits cannot be saved; JSON export preserves the draft. Opening an existing project reads the current stored document instead of rewriting a stale project-list entry. Tests use two editor instances sharing storage and check stale project-list navigation.
3. Notes share one layout calculation for SVG text and automatic height. Export regression cases at widths 8, 40, 59, and 100 verify that every rendered text baseline fits within the exported bounds.

The regression run failed seven assertions before the fixes; all 69 tests passed afterward. Type checking and the production build passed. The label-selection regression was also verified in both the development and production browser builds. The fresh production tab emitted no errors or warnings. During source updates, Vite's hot reload briefly reported a hook-order mismatch when a hook was added; this was limited to hot reload and did not recur in the fresh production run.

The production preview at `http://127.0.0.1:4173/` opened successfully and downloaded a PNG. The main working preview remains `http://127.0.0.1:5173/`.

## Implementation ruling

One plan adjustment: changing the vehicle or view adapts width and height to the new silhouette while preserving its center, rotation, relative custom scale, and placed parts. Browser verification exposed stretched side views under the plan's exact-transform rule. The tradeoff is a changed bounding box; nearby parts may need repositioning, as anticipated by the spec.

No reviewer findings were deferred.
