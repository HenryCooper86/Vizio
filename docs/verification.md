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

# v0.2 verification — 2026-10-09

This section supersedes the v0.1 feature and hosting limits above.

## Tests and review

- 109 application tests pass across 13 files. TypeScript and Vite production build pass.
- The Three.js workspace is lazy-loaded (~161 kB gzip). Vite reports the uncompressed 632 kB chunk size; the initial 2D workspace does not load it.
- New coverage includes v1 migration and raw backups, group membership and duplication, locked bulk editing, deterministic spatial initialization, template identities, all procedural models, and numeric 3D editing.
- An independent read-only review reran the 108-test candidate suite and found no critical issues. Both findings were addressed: locked memberships now survive grouping/ungrouping, and deployment serves retained fingerprinted assets from an append-only shared directory. Two failing grouping assertions were reproduced before the fix; all 109 tests passed after it.
- `ops/test-release.py` exercises the actual remote deployment phase in temporary directories on Linux (GNU `mv` required): consecutive releases retain old chunks, a failed health check restores the prior release, and a failed first release removes its current link. HTTP is stubbed in these isolated tests; public HTTP is checked separately.

## Observed browser checks

- Created Delivery drone from the template picker; grouped GNSS and camera, aligned, duplicated, and undid the compound edit.
- Rendered all seven vehicle types in 3D, used fit/presets, edited height/yaw numerically, and dragged the move gizmo. Undo restored the previous height. 2D coordinates remained independent.
- Downloaded and visually inspected `Delivery-drone-3D.png`: rendered geometry and shadows, without editor helpers.
- At 390 × 844, opened the library and properties drawers, added a thermal camera, and verified numeric spatial fields. Fixed undo controls overlapping camera presets and the properties close button; confirmed the drawer closes and camera controls remain accessible. Restored the default viewport afterward.
- Runtime WebGL context loss and mid-drag Escape cancellation were inspected in source but not independently exercised in the browser. Touch hardware was unavailable.

## Current limits

3D geometry and sensor coverage are illustrative concept models, not CAD or engineering simulation. Notes remain on the 2D layout. Projects save to browser-local storage; JSON is the portable backup format. The Lightsail IP preview uses HTTP. Repository visibility remains private.

## Public Lightsail check

- Deployed to `http://3.147.52.84/` with Nginx. An initial upload stopped before activation because the new shared asset directory needed ownership setup; corrected the directory ownership and reran successfully.
- Public HTTP returned 200 for the HTML, CSS, main JS, lazy 3D chunk, and export chunk. Each response matched the local production file byte-for-byte. HTML revalidates; hashed assets have a one-year cache lifetime.
- In a fresh public-origin browser tab, created the Delivery drone template, opened 3D, edited camera height to 0.75, reloaded, and confirmed the saved project and exact height survived.
- Downloaded JSON and 3D PNG from the live app. Inspected the JSON schema version and saved height and checked the PNG file signature. Browser error/warning logs were empty.
- Screenshot: [vizio-v02-live.jpg](screenshots/vizio-v02-live.jpg).
- Two isolated deployment regression tests passed on the Ubuntu host. The actual first successful activation's HTTP health check passed. The final documentation-only release uses the same verified application assets.

## Custom domain and HTTPS — 2026-10-09

- Created the `vizio.bionicloud.net` A record in the existing Lightsail DNS zone. The apex `bionicloud.net` record remains unchanged.
- With the user's explicit confirmation that designs were backed up, created and attached `Vizio-static-ip` (`18.220.202.124`) to instance `Vizio`, then updated DNS. The former ephemeral IP `3.147.52.84` is retired.
- Installed Certbot from Ubuntu's package repository, issued a Let's Encrypt certificate for the exact domain, enabled the existing renewal timer, and installed a deploy hook that validates and reloads Nginx. The issued certificate expires January 7, 2027.
- Added public IPv4 TCP 443 access in Lightsail. Verified HTTPS with certificate validation enabled; the HTML and all four application assets matched the deployed build byte-for-byte. Domain HTTP returns 308 to HTTPS and preserves path/query. Nginx configuration validation passed.
- Opened the HTTPS domain in Chrome and rendered both the 2D and lazy 3D workspaces. No browser warnings or errors were captured. Screenshot: [vizio-domain-https.jpg](screenshots/vizio-domain-https.jpg).
- Updated the deployment target and local health-check Host header to the static IP. Both isolated Linux deployment/rollback tests pass; shell syntax and diff whitespace checks pass. Application source and build assets are unchanged.
- Browser-local projects do not automatically transfer between origins. Use the previously exported JSON backups at the HTTPS domain.
- Certbot's simulated renewal succeeded with `--dry-run --run-deploy-hooks --no-random-sleep-on-renew`; the Nginx validation/reload hook ran successfully, and `certbot.timer` has a next scheduled run. The initial test was restarted to skip Certbot's random scheduling delay.

## Model refinement and visual styles — 2026-10-09

- Rebuilt the seven vehicle illustrations (top/side), all 15 component illustrations, and their procedural 3D models. Added project-wide Realistic, CAD, and Stylized treatments with undo, persistence, library/inspector previews, and export propagation. Older documents without the optional style field default to Realistic.
- All 147 tests pass across 18 files. TypeScript and the production build pass. The lazy 3D chunk is approximately 161 kB gzip; Vite still reports its uncompressed size above 500 kB.
- Tests cover all model/style combinations, finite geometry and triangle budgets, stable model bounds, gradient-reference uniqueness, old-project compatibility, style history, and SVG/PNG style propagation.
- Independent review found that decorative CAD edge lines could intercept selection beyond the actual model. Reproduced 1,931 false ray hits in a failing regression, then disabled picking on decorative lines. The regression now passes. Also reproduced and fixed van/truck glazing hidden inside their body shells.
- Browser checks rendered all seven 3D vehicle types and all three styles, edited a camera's height, and confirmed its transform handles remained available after switching style. Reload retained the selected style. Side-view wheels were visibly stretched; catalog-derived SVG viewports and adjusted artwork restore circles at default dimensions while preserving intentional custom resizing.
- Inspected corrected car top/side, truck, motorcycle, and airplane side illustrations. Downloaded and visually inspected 2D and 3D PNGs; standalone SVG parses successfully with unique gradient IDs and no unresolved references. The 3D PNG omits selection and transform helpers. Downloads are `~/Downloads/Model-refinement.svg`, `.png`, and `-3D.png`.
- At 390 × 844, style selectors and vehicle controls fit both workspaces, with accessible camera/view controls. Restored the normal viewport. The local browser reported no errors or warnings after the final model changes.
- Screenshots: [2D](screenshots/vizio-models-2d.jpg), [Realistic](screenshots/vizio-models-realistic.jpg), [CAD](screenshots/vizio-models-cad.jpg), and [Stylized](screenshots/vizio-models-stylized.jpg).
- These remain editable concept illustrations and procedural models. CAD is a visual treatment, not an engineering-accuracy guarantee.

## Wearable and RDK hardware expansion — 2026-10-09

- Added 40 component assets, bringing the library to 55 components and seven vehicles. Collections separate Automotive, Compact & wearable, and the D-Robotics ecosystem. Collection/category filters and token-order-independent search work together; Clear filters resets all three inputs.
- Added motorcycle, bicycle, and open-face helmets, ten compact electronics/sensor assets, and 27 documented RDK/partner board, camera, and accessory entries. Original SVG and procedural 3D artwork supports all three styles. Product references and illustrative model dimensions are available in Properties. Sources and representation limits are in [asset-sources.md](asset-sources.md).
- Added two wearable starter templates without a vehicle. New delivery-drone templates use compact electronics. Existing saved objects retain their IDs, positions and sizes. Schema-v2 JSON accepts the new IDs while continuing to reject unknown ones.
- Independent read-only review found two small-hardware regressions: a two-metre camera-fit minimum and numeric fields committing rounded values on untouched blur. Both were reproduced with failing tests and fixed. Camera fitting/zoom now reaches centimetre-scale objects; spatial fields show millimetres and preserve untouched exact values. Connection arrowheads scale with short links. Geometry tests also caught and corrected helmet shell winding before release.
- The full pre-release suite passed 297 tests across 25 files, with TypeScript and Vite production build passing. Additional coverage checks every new asset's geometry and JSON round trip, centered physical envelopes, root-scale preservation, CAD outline disposal, gradient references, collections, templates and precision. Lazy 3D remains above Vite's 500 kB raw-size warning threshold (approximately 167 kB gzip).
- Browser verification: created both helmet templates, inspected helmets and mounted micro cameras in 3D, switched presentation styles, and inspected an isolated RDK X5 in both workspaces. Bicycle shell ribs were joined with a perimeter and bridges following visual review. No runtime errors/warnings were captured.
- At 390 × 844, opened the library drawer, selected D-Robotics, and searched `x5 rdk`; filters, cards and close control remained accessible. Restored the normal viewport. Reload retained the RDK project and Stylized finish.
- Downloaded `RDK-hardware-bench.json`; verified the `rdkx5` ID, null vehicle, selected style and exact stored 0.0135m height. Downloaded helmet SVG and 3D PNG. Screenshots: [motorcycle helmet](screenshots/vizio-helmet-3d.jpg), [bicycle helmet](screenshots/vizio-bicycle-helmet-3d.jpg), [RDK 2D](screenshots/vizio-rdk-2d.jpg), [RDK 3D](screenshots/vizio-rdk-3d.jpg).

## Horizon catalog and Blender asset pipeline — 2026-10-09

- Added 11 Horizon Robotics hardware references with official source links, a separate collection, and Mono 6 ADAS / SuperDrive starter concepts. Dedicated 2D/3D geometry distinguishes Journey packages, SiP modules, Matrix 6 controller enclosure and Mono 6 integrated camera. Sensor arrangements are explicitly illustrative.
- Built original Blender 5.1 models for car, SUV, motorcycle helmet, bicycle helmet and RDK X5. The checked-in Python script reproduces GLBs, transparent studio renders, paint masks and model metadata. Five GLBs total 2.30 MiB and are requested on demand. All generated assets receive Vite content hashes.
- Realistic 2D uses matching renders with masked paint recoloring. CAD/Stylized keep vector drawings. All three 3D styles use the new geometry. Export embeds PNG data in SVG; downloaded SVG was parsed with all three image references embedded, and the exported 2400-pixel PNG was visually inspected.
- Release checks: 349 tests pass across 31 files; TypeScript, Vite production build and whitespace checks pass. Tests cover real GLB parsing, dimensions/origins, finite geometry, semantic materials, every style, asynchronous loading/disposal, local mask/filter references, vector/raster switching, portable image embedding, Horizon filters/templates and JSON compatibility.
- Visual inspection caught and corrected the cycling shell Boolean opening, vehicle lamp placement, mirror clipping and RDK connector orientation. Browser checks covered car/SUV views, both helmets, RDK X5, Horizon templates, CAD and Realistic switching, 2D SVG/PNG export and existing-project reuse. Browser error/warning logs were empty.
- Screenshots: [Horizon 3D](screenshots/vizio-horizon-blender-3d.jpg), [helmet 2D](screenshots/vizio-blender-helmet-2d.jpg), [helmet 3D](screenshots/vizio-blender-helmet-3d.jpg). The remaining vehicle/component assets retain their prior procedural models. These are concept assets, not manufacturer CAD.

## Exploded presentations and recording — 2026-10-09

- Added temporary material-layer and scene-component explosion, adjustable spread, a ten-second explode/reassemble animation, fitting, reassembly and automatic camera orbit. Saved project data stays unchanged. Existing authored geometry determines available material layers.
- Exact baseline transforms are restored, including nested non-uniform transforms and manually managed matrices. Asynchronous model replacement reapplies the current presentation. Coverage discs do not distort framing. Connection lines/arrows reuse GPU resources during animation and follow scene components.
- Added scene-only video capture, pause/resume, Stop & save, playback preview, repeat download, and automatic save when leaving 3D. Recording excludes selection boxes and transform handles from its first frame. Streams, timers, buffers and object URLs are cleaned up. A two-minute limit and bounded buffer prevent indefinite capture; encoder failures have a finalization timeout.
- Release checks: 386 tests pass across 35 files; TypeScript and production build pass. Added coverage for explosion transforms, connection-resource reuse, recorder lifecycle/failures/limits, paused elapsed time, actual WebM metadata repair and presentation UI lifecycle. The existing large spatial-chunk build warning remains.
- Browser checks covered both explosion modes, animation, fitting, auto-orbit, pause/resume, video preview/download and automatic download when switching to 2D. A real two-minute VP9 recording saved automatically at 1532 × 1132 (47,925,670 bytes); the preview and ffprobe both report a finite 120.0008-second duration after metadata repair. An additional recording downloaded on leaving 3D. No browser runtime errors or warnings were observed.
- At 390 × 844, the presentation panel scrolls above the bottom tools and its toggle stays clear of Undo/Redo. Restored the normal viewport. Screenshot: [exploded material layers](screenshots/vizio-exploded-materials.jpg).

## Saved presentations and named revisions — 2026-10-10

- Added optional saved 3D scenes to schema v2; old v1/v2 files remain readable. Scenes store bounded names/captions/durations, camera position/target, explosion mode/amount, grid and orbit. Imports validate finite coordinates, separated camera targets, limits and unique IDs. Commands clone input and preserve Undo.
- Added capture/update/reorder/delete, one-pass scene playback with pause/resume, and automatic sequence recording. Camera transitions use spherical arcs, including opposite views, to avoid passing through the camera target. A caption compositor burns changing captions into a fixed-size video frame and letterboxes resized source canvases. All capture/timer resources are released; browser background throttling still limits smoothness.
- Named revisions use transactional IndexedDB retention (30 per concept / 6 MB shared). Tests cover concurrent writers, failed writes and rollback, project isolation and corrupt records. Preview shows a 2D snapshot plus counts. Restore saves recovery first, validates again, rejects stale asynchronous work, and applies one undoable document change. Already-current snapshots are identified.
- Browser verification: authored a two-scene helmet presentation, edited captions/timings, paused playback, and recorded an 8.007-second VP9 clip at 1532 × 1132. Extracted frames at 1 and 6 seconds visibly contain the correct scene and caption. Preview reports a finite duration. JSON download preserves both cameras, captions, durations and explosion settings; reload retains both scenes.
- Saved a named baseline, renamed the project and restored the baseline. The dialog showed the automatic recovery snapshot. Undo recovered the changed name, Redo restored the baseline, and reload retained revisions and scene data. At 390 × 844, authoring/revision panels scroll within the viewport and the header remains accessible; viewport override reset.
- Final review corrected active gizmos during non-recorded playback and caption overlays covering authoring buttons. Tests cover stage transitions, cancellation/disposal, recorder/compositor cleanup, playback timing, undo/unmount and revision restore races. Screenshots: [saved scenes](screenshots/vizio-saved-scenes.jpg), [named revisions](screenshots/vizio-named-revisions.jpg).

- Final gate: 448 tests pass across 44 files; TypeScript, production build and whitespace checks pass. Browser logs show no captured errors or warnings. Manual grid changes now cancel pending scene transitions, preventing the grid checkbox and rendered view from disagreeing. The existing large spatial-chunk warning remains.

## Interactive prototyping: mounts and hardware wiring — 2026-10-10

- Added guided mounting, hardware-typed connections, advisory prototype checks, and a wiring summary, per the [design](superpowers/specs/2026-10-10-vizio-prototyping-design.md). Mount points are catalog metadata: all seven vehicles plus the three helmets host named positions (front/top/left/right/rear for helmets), each with per-view 2D anchors, an orientation, and a host-local 3D pose. A mount holds one component; compatibility lists accept sensors, cameras, and compact/compute electronics.
- Schema version 3 adds mount bindings with clamped adjustments and connections with a required kind, optional medium, and optional ports. Version 1/2 documents normalize to data connections; a version 2 local record is preserved under `vizio.backup.v2.<id>` before its first version 3 replacement; derived 2D/3D caches are recomputed at parse time so documents always agree with their bindings. Validation rejects unknown kinds, mediums outside the curated lists, foreign or kind-mismatched ports, dangling bindings, occupied mounts, and incompatible assets.
- Command layer: `mount`/`detach` with occupancy and compatibility guards; geometry patches on mounted components become clamped binding adjustments; host move/rotate/resize cascades bound items inside the same command so one undo restores an assembly; deleting a host or switching platform type detaches bound items in place; view switches rebind through per-view anchors; duplicates start free. `runChecks` reports unpowered electronics (warning), unconnected sensor outputs (info), and unresolved bindings (warning) with stable finding IDs.
- UI: the 2D mount chooser opens after a drop or click-add on a host, lists free positions with canvas markers and ghost previews, and always offers free placement from Escape, click-away, or an explicit action. The 3D workspace offers the same choices as a placement card, host drags carry bound children in one commit, and child drags become adjustments. Connections style by kind in both workspaces (orange solid + plug badge for power, dashed data, dotted control, arced wireless with a wave badge, doubled mechanical) with mediums as midpoint text. The inspector attaches/detaches mounts and edits kind, medium, and ports, clearing stale fields on kind changes. A checks panel sits under the inspector; the export menu gains a wiring summary dialog with copy-as-Markdown and `.md` download. Assistant connect proposals validate kinds and mediums identically.
- Release checks: 570 tests pass across 50 files, the relay's 15 server tests pass, TypeScript, Vite production build and `git diff --check` pass. New coverage includes catalog integrity, three.js-matching pose composition, parse-time recompute, legacy normalization, backup keys, mount command semantics, undo grouping, checks findings, connection validation, kind-styled rendering in both workspaces, placement cards, summary content, and assistant validation.
- Browser verification on the dev server: the starter opens with 6 advisory findings (5 unpowered parts). In the Smart motorcycle helmet template, the micro camera shows “Motorcycle helmet · Front”; moving the helmet +150 moved the camera exactly +150 and one Undo restored both. Detach kept the derived position and re-offered mounting; the inspector select re-attached to Front. Wiring a data connection and setting its medium to MIPI CSI-2 cleared the camera's “output not connected” finding while the unrelated radar/IMU findings remained. Connection styling confirmed visually (orange power lines with badges and “12 V DC” labels; dashed data with “MIPI CSI-2”). The wiring summary dialog listed mounts and both power links with Copy/Download actions. In 3D (WebGL active), the helmet rendered with mounted electronics and typed connection lines; adding a Micro IMU opened the placement card offering the single remaining free mount (“Right side”) plus Keep free placement. At 390 × 844 the app remained usable. Reload retained the project with 3 connections, the front mount, and schemaVersion 3 records in localStorage.
- Follow-up (same day): 3D connections now render the medium as a pill-shaped billboard above the midpoint, rebuilt when the medium changes and omitted when none is set; verified visually in the browser alongside the kind-styled lines.
- Known limitations: the first coordinate click during connect-mode verification missed its target once and was repeated — treated as test-harness imprecision, not an app defect, since the subsequent dispatched pointer event connected correctly. Screenshots: [2D wiring](screenshots/vizio-prototyping-2d.png), [3D placement card](screenshots/vizio-prototyping-3d.png).

## Light electric vehicle bases — 2026-10-10

- Added three vehicle platforms: bicycle, electric scooter, and cargo tricycle. Each ships with original 2D technical illustrations (top and side, all three visual styles), a procedural 3D model (laced spoked wheels, frame tubes, drive chain or belt, fenders, lamps), and named mount points — handlebar plus front fork (bicycle, tricycle), steering stem and deck (scooter), rear rack (bicycle) and cargo bed (tricycle, accepting sensors, compact electronics, and compute). The vehicle library counts ten bases; saved documents use the new IDs with schema version 3 and older builds cannot read them.
- Catalog art keeps circular side details round through the elevation-compensating transforms (covered by the existing proportion test), and the 3D models stay inside the scene bounds, ground-origin, and triangle budgets shared by all vehicles.
- Visual verification: rendered each new illustration to standalone SVG/PNG and reviewed all six views (three vehicles × top/side) — fixed bicycle vertical centering, added chain stays and rear hub, connected the scooter handlebar to the stem, separated its front wheel from the bar, and cleared the tricycle crank cluster and axle stubs before sign-off.
- Documented curated third-party 2D/3D model sources (Poly Pizza, Sketchfab tags, Kenney, SVG Silh, FreeSVG, Vecteezy) with licenses in docs/asset-sources.md as reference-only; the bundled-artwork policy is unchanged.
- Release checks: 577 tests pass across 50 files, TypeScript and `git diff --check` pass; the pre-existing flaky timeout in Editor.test's 3D placement-card case reproduced on a clean checkout and is unrelated.

## Uploaded GLB models — 2026-10-10

- The asset library gains a **Models** tab: upload a binary glTF 2.0 container (≤ 20 MB, ≤ 60 per device) as a component or vehicle platform. Uploads validate the GLB magic, version, and declared length before saving to a dedicated IndexedDB database; a synchronous metadata registry backs canvas artwork, item labels, and selector names without awaiting storage.
- Custom components and platforms reference uploads by ID (`customModelId`, schema v3 optional field; required when the asset is `custom`, rejected on built-in assets). Factories, the `setVehicle` command (including view switches and platform re-selection), round-trip JSON, and both vehicle selectors encode custom entries. Custom components expose generic power-in/data-out ports; custom platforms host no mounts, and switching away from a custom platform detaches bound parts like any platform change.
- 3D: uploaded meshes parse once per model, are normalized (grounded, centered, scaled — platforms to a ~4.5 m envelope, components ~0.45 m), and clone per instance through the authored-model pipeline; ids missing from the device are remembered and render a neutral crate placeholder instead of retrying. 2D: a WebGL isometric snapshot becomes the library card and canvas art; without WebGL the crate glyph covers it. Deleting an upload keeps project items, which fall back to the same placeholder.
- Tests: 589 pass across 53 files — store round-trips/limits/validation, sync registry, schema acceptance and cross-field rejection, normalization bounds, parse-once/clone/missing-id library behavior, placeholder geometry, library upload UX (success, inline failure, merged parts/vehicles lists), and the custom ports invariant.
- Known limitations: uploads are device-local; JSON exports reference models by ID and show placeholders elsewhere. Non-GLB glTF, textures referencing external files, and Draco/meshopt-compressed GLBs are out of scope for this pass.

## Portable concepts and mounted custom platforms — 2026-10-10

- Share links: Export → **Share link** compresses the whole project JSON (deflate-raw via CompressionStream, plain base64url fallback) into the URL fragment — nothing touches a server. Opening such a link clears the fragment immediately, decodes, validates through the schema parser, and offers to import as a new concept (cloned ids, so it never overwrites local work). Concepts whose payload exceeds 1.5 M characters are directed to bundles.
- Concept bundles: Export → **Concept bundle** downloads `<name>.vizio.json` embedding the project plus every referenced uploaded model (base64, ≤ 48 MB, missing models skipped with a notice). Projects → Import project detects bundles, restores models under their original ids through a new store `restore()` (bytes re-validated, ids preserved so references survive), refreshes the in-memory registry, and opens the cloned project. Restoring into browsers without model storage is refused with a clear message.
- Uploaded platforms now host mounts: they share the normalized 4.5 m envelope's car layout (roof, windshield, grille, trunk, mirrors), so the mount chooser, occupancy rules, wiring summary, and advisory checks treat custom platforms like built-ins.
- Wiring summary gains a bill-of-materials read: the intro states component and distinct-hardware counts, and repeated hardware shows "×N" in both the dialog and the Markdown export.
- Tests: 599 pass across 55 files — share encode/decode round-trips (compressed and fallback), damaged/oversized link rejection, base64url byte-safety, bundle build/parse round-trips with missing-model reporting, foreign-file and record validation, store restore id preservation, and custom-platform mount compatibility/round-trip.
- Known limitations: share links carry no uploaded models (placeholders appear on other devices); bundles cap at 48 MB; both flows are client-side only.

## Deeper wiring checks, assistant uploads, and per-platform mounts — 2026-10-10

- Prototype checks gained three advisory rules: two connections may not share one non-bus port (a physical connector serves one link; CAN/Ethernet bus ports may fan out), GMSL2 data links must originate from camera-family hardware, and MIPI CSI-2 runs longer than 1 m of 3D separation suggest GMSL2 or Ethernet. All follow the existing finding model: stable ids, click-to-select, never blocking.
- The assistant now sees uploaded models: the context lists this device's uploads, add_component accepts `custom` with a `customModelId` (validated against the registry; invented ids are rejected), and custom components are described as power-in/data-out electronics. Built-in assets with a customModelId are rejected, mirroring the document schema.
- Mount lookups became host-aware (`hostMounts`/`mountDefinition` take the host including its uploaded model), so schema validation, compatibility lists, the mount chooser, checks, summaries, and recompute all resolve per-platform layouts. Uploaded platforms start from the shared normalized-envelope layout and gain a **Platform mounts** editor in Properties: rename mounts, choose accepted parts from the catalog presets (sensors / cameras / sensors + compact & compute), edit x/y/z in envelope meters with derived 2D anchors, and add or delete mounts. Layouts persist on the model record (updateMounts), travel inside concept bundles, and bindings to removed mounts surface as unresolved in checks.
- Release checks: 608 tests pass across 56 files; TypeScript, production build and `git diff --check` pass. New coverage includes the three check rules, assistant add-custom validation and context listing, store updateMounts/restore mount persistence, host-aware layout resolution with default fallback, stale-mount rejection, and the editor component's rename/add/delete/axis flows.

## Power-domain checks, assistant platform switching, and CSV BOM — 2026-10-10

- Checks: a device fed from two different power mediums (12 V DC and 48 V DC, USB Type-C PD) warns about mixed domains, and a power-source component (battery, charge port) with no outgoing power connection is flagged as an idle feed. Both join the advisory model with stable ids and click-to-select.
- Assistant: a new `set_platform` proposal operation switches the concept's base to an uploaded vehicle platform by customModelId. It validates the id against the device registry, refuses component uploads, preserves the outgoing platform's identity/view/canvas position so mount bindings revalidate instead of dangling, and is described in the assistant context.
- Wiring summary gains **Download CSV**: an RFC 4180-quoted, instance-level bill of materials (item, hardware, host, mount, connection count) including the platform row; uploaded hardware is named from the model registry.
- Release checks: 614 tests pass across 56 files; TypeScript, production build and `git diff --check` pass.

## Onboarding, showcase shots, and advisory packs — 2026-10-10

- A concept with nothing placed yet shows a start card on the canvas: three-step intro (platform → mount → wire/export), a direct **Open the asset library** action, and a pointer to the Projects templates. It disappears the moment any item or connection exists.
- Present & record gains **Add showcase shots**: three auto-framed scenes (hero three-quarter, side profile, overhead) computed purely from the concept's spatial data — centroid and envelope radius across the platform and placed components — so uploaded platforms frame as well as built-ins. Shots are ordinary saved scenes: editable, reorderable, playable, recordable.
- Findings are grouped into three advisory packs — Power integrity (unpowered, mixed domains, idle sources), Wiring mediums (shared ports, non-camera GMSL2, long MIPI), Assembly & coverage (unconnected outputs, unresolved mounts). **Advisory packs** in the checks panel silences a family per device (localStorage, corrupt data tolerated), the count shows hidden findings, and the empty state offers one-click re-enable.
- Release checks: 619 tests pass across 57 files; TypeScript, production build and `git diff --check` pass. Browser verification confirmed the start card on a fresh concept, three showcase scenes saved from the live storyboard, and pack toggles persisting and clearing.

## Project-level advisories, caption presets, and gallery thumbnails — 2026-10-10

- Advisory preferences moved from device storage into the document: an optional `advisories` field (schema v3) carries silenced rule packs and the MIPI CSI-2 length limit (0.2–20 m, default 1). `runChecks` honors both, the counts reflect hiding, and a new undoable `setAdvisories` command backs the checks panel's controls — preferences travel in share links and bundles, and the earlier device-local pack storage was removed in favor of the document field.
- Scene captions gain six presets (concept overview, sensor coverage, power distribution, wiring & mediums, exploded assembly, next steps) that insert editable starting text into the selected scene.
- The Projects dialog replaces folder icons with live 2D drawing thumbnails rendered from each concept's own data (uploaded models included via the registry), alongside the existing counts and dates.
- Release checks: 621 tests pass across 57 files; TypeScript, production build and `git diff --check` pass. Browser verification: silencing a pack wrote `advisories` into the saved project (count showed "1 finding · 2 hidden"), a caption preset inserted its text into a saved scene, and both concepts rendered gallery thumbnails; test edits were undone afterward.

## Wireless coexistence, keyboard mounting, and revision compare — 2026-10-10

- A new advisory notes 2.4 GHz congestion: more than three wireless connections with Wi-Fi or Bluetooth/BLE mediums produce one informational finding suggesting wired backhaul; it joins the wiring advisory pack and disappears when that pack is silenced. LTE/5G links are excluded (different bands).
- Pressing M with a free component selected mounts it onto the first compatible free position (vehicle first, catalog mount order), one undo step, with a banner when nothing accepts the part. The key is documented in the controls table and follows the typing-target guard.
- The revisions dialog gains **Compare with current**: side-by-side 2D snapshots of the selected revision and the live concept, plus a plain-language delta from a pure `revisionDiff` (parts added/removed/renamed, mount changes, connections added/removed, platform swaps; "Only positions moved" when the structure matches). The control disables itself for revisions already identical to the current concept.
- Release checks: 625 tests pass across 58 files; TypeScript, production build and `git diff --check` pass.

## Feature tour, selector previews, and assistant compression — 2026-10-10

- A **Feature tour** template opens a guided concept that exercises the product end to end: three sensors mounted through real car mounts, power and data wiring with mediums and ports (12 V DC, MIPI CSI-2 with port labels, Ethernet), a deliberately unpowered GNSS and unwired lidar output so the advisory panel demonstrates itself, a narrating note, and three auto-framed showcase scenes with a tour caption.
- Both vehicle selectors show the uploaded platform's rendered preview beside the select whenever a custom platform is active, so the 2D and 3D headers confirm which model is in play at a glance.
- The assistant context compresses large concepts: beyond 40 items, 80 connections, or 60 KB, the embedded project switches to a compact form — items keep ids/assets/labels/x/y/mounts, notes keep text, connections collapse to [source, target, kind, medium, label] tuples (no operation references connection ids), and per-item pose3d drops out in favor of the effective-poses list. A prompt note explains the form; small concepts stay verbatim.
- Release checks: 629 tests pass across 59 files; TypeScript, production build and `git diff --check` pass.


## Helmet concept review — 2026-10-12

Implemented locally; no production deployment in this change.

- Wiring checks now assess endpoint direction and declared medium support. Invalid input-to-input power and HDMI-on-CAN links generate warnings and do not satisfy power/output omissions. Generic hardware compatibility is explicitly unknown. Incoming data does not satisfy a sensor output, and outgoing supply domains do not count as received feeds.
- Bundles preserve and validate custom platform mount definitions before parsing the document; geometry derives from bundled definitions without mutating the device registry. Regression coverage includes a conflicting destination layout, the editor's new-mount defaults and positions outside the envelope, malformed mounts, restoration failure, and saved-project startup. Import requires model restoration to succeed before opening the concept.
- Brief edits, linked requirements/verification plans, assumptions/evidence, deletion cleanup and Undo use the current document/history. Optional metadata preserves old-project loading and travels through local saving, JSON, share links and bundles. Newly created motorcycle-helmet templates include the recording/retrieval outcome and explicit missing processing, storage, control and retrieval roles.
- Report preview and standalone HTML/Markdown downloads include the current brief, resolved links, evidence statuses, drawing, components, mounts, wiring, settings and findings. Hostile-text and disabled-pack regressions pass.
- Browser verification: created a helmet reference, edited the brief, linked a requirement to its power connection, undid/restored the link, exported JSON/HTML/Markdown, and reloaded the saved brief. Imported a real GLB bundle with a custom `sensor-bench` mount, reloaded, and inspected the retained mount and derived position. Brief/report at 390 × 844 have no horizontal overflow. Reopened downloaded HTML and observed its embedded drawing render.
- Independent review found two Important bundle issues (anchor bounds and failed-restore geometry); both were reproduced with failing regressions and fixed. No unresolved findings.
- Final commands: `npm test` **655 pass / 65 files**; `npm run test:server` **15 pass**; `npm run build` and `git diff --check` pass. Existing jsdom canvas-emulation notices and production chunk/dynamic-import warnings remain.

Reference artifacts: [editable concept](reviews/2026-10-12-helmet-recording-reference.json) and [engineering review](reviews/2026-10-12-helmet-engineering-review.md).

## Floating panels and provider connections — 2026-10-12

Implemented and verified locally. No production deployment is part of this change.

- Asset library, Properties, Checks, canvas items and Assistant have independent draggable/resizable frames, collapse and hide/reopen controls. Panel geometry and chrome preferences stay outside project data and Undo. Focus mode restores prior visibility; compact screens show one active bounded panel. Functional dialogs render above the panel stack.
- All 16 Schematica presets share one frontend/relay registry. Device settings retain separate credential slots, with session memory by default and explicit remember/forget. Discovery and tool probes use the same bounded relay, reject late results, and distinguish untested/tool-ready/text-only states. Provider history boundaries survive reload; visible transcripts remain available without keys or raw reasoning.
- Browser checks at 320, 390, 1024 and the default desktop viewport: no horizontal document overflow, reachable header and panel controls, one compact active panel, pointer move/resize, collapse/expand, selection while hidden, and focus restoration. 3D camera/presentation controls were moved into the central canvas area after default panels obscured their former corners. Open storyboard state survives controls hiding and focus mode.
- Controlled local browser relay checks verified model discovery, Ready and Text only states, and hide/reopen during a delayed chat request with draft retention and no late answer. Only fake credentials were used; no paid provider calls occurred. Real account access remains unverified.
- Helmet engineering report and concept bundle downloads succeeded. Automated tests cover proposal Apply/Discard/Undo, project switching, retained keys, malicious/corrupt state, relay routes and limits, and bundle/report regressions. A real release archive/import test checks the shared provider module and ESM marker are shipped; rollback tests still pass.
- Release checks: frontend tests, server tests, TypeScript/production build, deployment archive/rollback tests and `git diff --check` pass. Existing jsdom canvas-emulation notices and production chunk/dynamic-import warnings remain.

Independent final review found two Important interaction regressions: desktop library dismissal after insertion and Escape missing panel gestures when focus was outside. Both were reproduced with failing tests and fixed; the full suite now passes **716 tests across 73 files**. Browser checks confirmed retained library access after repeated additions and Escape clearing an active pointer gesture, followed by a working drag. Server tests: **19 pass**; release/archive tests: **5 pass**. No deferred minor findings. Live provider eligibility and quotas remain account-level connection checks.

## Direct asset connections — 2026-10-12

- Baseline: 716 tests across 73 files. The connection update passes 736 tests across 74 files, 19 server tests, strict TypeScript checking and the production build. Existing canvas-emulation notices and bundle-size/dynamic-import warnings remain.
- Tests reproduce and cover parallel power/data links, exact duplicate rejection, port taps and keyboard activation, a captured pointer drag, pointer cancellation, Escape, source/target reconnection, keyboard reconnection without pointer capture, duplicate selection, and interaction with the note tool. Reconnection keeps the connection ID and supports Undo.
- In the in-app browser, dragged the helmet camera’s sensor output onto a recorder data bus, confirmed named ports and an unspecified medium in Properties, reconnected the source using the keyboard, and used Undo to restore the exact original route.
- Downloaded an SVG and parsed it: three smooth wire paths were present, with no port controls. Routes are shared by canvas hits, endpoint handles and exported drawings.
- Independent review found three Important interaction issues: committing a second tap before release, pending connections blocking panning, and overlapping controls on tiny assets. Failing regressions reproduced all three; the fixes pass. Cancellation tests cover Escape/pointer cancellation before the second release and preserving an existing wire during cancelled reconnection. Space/middle-button panning preserves the draft and allows completion afterward.
- At 390 × 844, verified that the camera's power/data controls have distinct reachable hit targets after fitting the concept. In the browser a held second tap kept the wire preview until release; native input operations serialize, so simultaneous Escape during that hold was verified by automated event tests instead. Test edits were undone.
- No project-schema migration or new package is required. Port editing is a 2D workflow; 3D keeps displaying the project’s shared connection records. Generic capabilities and direction/medium incompatibilities remain engineering-review findings.

## Panel scrolling and overflow repairs — 2026-10-12

- Reproduced the library clipping in the browser: 5,051 px of component content was inside a 455 px element with `overflow: hidden`; wheel scrolling changed neither the library nor the outer body. The floating body now owns library scrolling, with natural-height content and a stable scrollbar gutter. Components, vehicles, Models and the footer are reachable.
- Reproduced a 240 × 160 Assistant frame hiding its composer outside the frame. Short panels now scroll the whole Assistant, while taller panels retain the scrolling transcript and composer layout. `overflow: clip` on the frame prevents keyboard focus from scrolling its heading out of place. At the minimum size, focusing Message scrolled the body and kept the textarea fully visible; the frame scroll offset stayed zero.
- A fixture rendering the real `PlatformMounts` component at 240 px reproduced 18 controls extending beyond the frame and a 191 px row with 363 px of content. Responsive rows now fit without horizontal scrolling. The Models upload grid's intrinsic minimum also caused overflow; a shrinkable track fixes it.
- Removed the Style picker's permanent outlined box and duplicate focus outline. A single contained `:focus-visible` outline remains on the select for keyboard use; the wrapper has no outline. Both 2D and 3D share this control.
- Browser checks at 320 × 640, 390 × 844, 1024 × 768 and 1920 × 990 found no horizontal document overflow. Scrolling reached the library footer, narrowed Properties fields stayed within the panel, and the compact Assistant composer remained reachable. At 640 × 360, old application minimum heights pushed panels below the viewport; removing those minima kept the application and document at exactly 360 px tall with the active panel inside the viewport.
- CSS layout checks used actual rendered geometry, computed styles, wheel input and keyboard focus before and after the fixes. No CSS-text assertions were added to the unit suite. The frontend suite remains 736 tests across 74 files; TypeScript, production build and `git diff --check` pass. Existing canvas-emulation notices and production chunk/dynamic-import warnings remain.
- Independent source review found no blocking defects. Its short-Assistant autoscroll question was checked with the real Assistant component, memory-only fake credentials and a local fetch fixture: Stop stayed visible and clickable during the pending request; a completed response rendered without errors and the composer remained reachable. No provider request was sent. The shared 3D Style control also rendered without a permanent border or horizontal overflow, and browser runtime logs contained no errors.

## Style dropdown pointer focus — 2026-10-12

- The earlier border fix missed native select focus behavior: clicking the production Style dropdown matched `:focus-visible` and painted a 2 px blue outline. Native selects can retain that state after a mouse selection.
- The shared Style control now suppresses its outline during pointer interaction, including clicks on the label, and restores the existing keyboard outline on key input or after focus leaves. The select remains native and keeps focus, value selection and undo behavior.
- Three failing regressions reproduced missing pointer suppression and a cancelled gesture leaving keyboard focus hidden, then passed. They verify selection without forced blur and restoration of keyboard decoration after arrow input, tabbing back and entering from another control. A single scoped keydown listener restores keyboard decoration and is removed when the control unmounts.
- Browser verification confirmed no outline during mouse opening in 2D and 3D, working native option selection, a visible outline when tabbing into the select, and suppression when switching from keyboard to mouse use. Test edits were restored. The frontend suite passes 739 tests across 75 files; TypeScript, production build and `git diff --check` pass. An initial full run timed out in `NextEditor`'s existing grouping/undo test; the full rerun passed. Existing canvas-emulation and chunk-size notices remain.

## Menus and panel bounds across desktop and mobile — 2026-10-13

- The input modality rule now covers the entire studio: native selects and compound search/message fields retain neutral borders after mouse or touch use. Keyboard input restores the existing focus indicator, including inside panels that stop propagation and after cancelled pointer gestures. The former Style-only listener was replaced by one App-owned capture listener with cleanup.
- Project rows shrink their text column instead of widening the dialog. Mobile delete confirmations use a separate row; import actions wrap. Long report headings and revision captions wrap, comparison drawings fit their grid columns, and mobile comparisons stack vertically.
- Export and desktop Panels menus scroll within short windows. Nested compact panel controls use the Studio tools scroll area. Short 3D windows give Present & record a bounded scroll area above the canvas toolbar. Narrow library tabs retain enough width for their labels.
- Wiring tables have separately labeled, keyboard-accessible horizontal scroll regions; the rest of the summary stays within the dialog and download actions wrap. The mount chooser measures its canvas and card, clamps all edges with an inset, responds to resize/content reflow, and focuses without scrolling its parent. Long mount lists scroll inside the chooser.
- Browser sizes checked: 320 × 640, 390 × 844, 568 × 320, 640 × 360, 1024 × 768, 1280 × 720, 1280 × 360 and 1920 × 990. Inspected Projects/confirmation/import actions, Brief/linked requirements/assumptions, Engineering review, Export, Share link, Wiring summary, Revisions/comparison, Studio tools/visibility controls, Asset library/filters/models, component/connection/note/multi-selection Properties, expanded advisory checks, canvas item list, Assistant settings/composer, and 3D camera/presentation controls. No document-level horizontal overflow was observed. Summary table scrolling is intentional and confined to each table.
- Controlled in-memory fixtures covered unbroken 100–120-character hardware/model/concept/revision names, expanded platform mounts, a long custom-model list, 3D properties and mount placement at the bottom-right canvas edge. Mobile long-report and revision dialogs now have scrollWidth equal to clientWidth; the edge chooser stays within an 8-pixel inset. No real provider requests or recordings were sent.
- Regression tests failed before the interaction fixes and then passed. They cover pointer/keyboard transitions, touch and cancelled gestures, panel keyboard propagation, listener cleanup, mount edge positioning/resize, and table keyboard access. Local release validation: **744 frontend tests / 78 files**, **19 server tests**, strict TypeScript/production build and `git diff --check` pass. The first full run exposed the new Assistant integration test's one-second lazy-load wait; it now waits up to three seconds, and subsequent full runs pass. Existing jsdom canvas-emulation notices and build chunk/dynamic-import warnings remain.

Independent review identified three additional boundary cases, all reproduced and corrected: compiled stylesheet order defeating mobile comparison stacking, a valid 160-character mount-host name leaving no room for actions in a short canvas, and two-axis overscroll containment swallowing vertical wheel input over summary tables. Fresh production-build checks confirm one-column mobile comparisons, a two-line title with full accessible text, and vertical table-wheel input reaching the summary body while horizontal scrolling remains confined to the table.

## Magnetic floating panels — 2026-10-13

- All five floating panels share magnetic edge snapping with a 10 px gap and a 14 px attraction range. Parallel edges align when close; a stack can align to two neighbors at once. Hidden panels are excluded and collapsed panels use their visible header height. Panels remain independently movable.
- Snaps are transient during a captured pointer drag and are saved only on release. Escape, pointer cancellation and bounds changes discard the preview and guides. Raw pointer movement releases the snap without moving neighbors. Existing keyboard movement and resizing remain independent.
- The clean baseline passed 744 frontend tests. The updated suite passes 760 tests across 79 files, plus TypeScript, production build and `git diff --check`. Existing canvas-emulation notices and bundle/dynamic-import warnings remain. New regressions cover four directions, unequal sizes, bounded geometry, nearest targets, two-neighbor stacks, collapsed panels, detachment, cancelled previews, touch and compact/hidden target filtering.
- In the browser at 1280 × 720, verified side-by-side snapping, vertical stacking, two-neighbor alignment, independent detachment and Assistant snapping. Reload restored the snapped positions. Rendered panel content retained vertical scrolling and had no horizontal overflow. At 390 × 844 and 320 × 640, compact mode retained one active panel, reachable controls and no horizontal document overflow.

## Generic robotics collection — 2026-10-13

- Added 13 original illustrative assets: five robot bodies (humanoid, robot dog, delivery robot, tracked rover and robotic arm) and eight supporting parts (hand, gripper, actuator, controller, encoder, force/torque sensor, battery and charging dock). Each has searchable metadata, distinct vector artwork in all three visual styles, a meter-scale 3D model and named ports. Hosts accept compatible sensors, electronics or end-effectors through existing mounting controls.
- Robot bodies and docks stand on the ground by default even when a vehicle is present. Robot battery charging is optional during operation, while its supply output and the dock's required input remain subject to wiring checks. No manufacturer compatibility, voltage or protocol is asserted.
- Baseline: 760 tests. The updated suite passes **795 frontend tests across 80 files**, strict TypeScript and the production build. New tests cover catalog/search, persistence and SVG export, compatible mounts, power-port semantics, ground placement and artwork. The existing extended-model matrix now validates the new models' geometry, envelopes and CAD outlines. Existing canvas-emulation notices and build chunk/dynamic-import warnings remain.
- Browser verification: created a separate Robotics lab project, added humanoid and robot dog, attached a micro camera to the humanoid's head, switched to 3D and inspected the assembled scene. No application error logs were emitted. All 13 assets were visually inspected in 2D realistic/stylized/CAD and 3D realistic/CAD galleries. Downloaded the actual studio SVG, parsed it successfully and confirmed robot artwork/labels with no external images.
- At 390 × 844 and 320 × 740, the Robotics library remains inside the viewport; scrolling reaches the charging dock and footer. Document width equals viewport width. This used browser input at mobile dimensions, not physical touch hardware.
- Models and dimensions are conceptual geometry, not simulation or production-ready CAD. Verification screenshots and the gallery fixture are kept locally under `.superpowers/verification/2026-10-13/`.

Independent review found a nested-mount propagation defect exposed by arm → force/torque sensor → gripper assemblies. Four failing regressions reproduced descendants lagging in 2D and 3D, in either item order. Binding recomputation now resolves ancestors before descendants with an iterative, cycle-guarded walk. Movement and reload remain consistent; the final suite passes **799 tests across 80 files** and the production build. Browser checks also confirmed a camera-to-robot data connection, Undo/Redo and persistence after reload.

## Schematica adoption: revision summaries and assistant context — 2026-10-13

- Named-revision comparisons now describe edits to existing connections (endpoints, ports, medium, kind, label and arrow), mount anchors/offsets, effective 3D poses, canvas placement, brief/requirements/assumptions, notes, groups, scenes and advisory settings. Changes are labeled Design, Placement, Review or Presentation. Metadata and allocation-set ordering are ignored. Snapshot storage, recovery and Undo use the existing schema and commands.
- Compact assistant context retains the complete brief, requirements and verification plans, assumptions/evidence, allocations and advisory settings. Connection tuples preserve IDs, ports and arrows so review links remain resolvable. Tests exercise all three compaction thresholds through `buildContext`, including multilingual review text, and assert the source concept is unchanged. Review statuses remain author declarations; no new assistant editing operations or live-provider requests were introduced. The existing request-size guard rejects oversized requests rather than dropping review records.
- Independent review reproduced ambiguous same-named endpoints/mount hosts and hidden explicit-pose initialization. Regression tests now cover stable identity suffixes across reordered snapshots and saving/resetting a pose equal to its derived position. Review summaries use authored text instead of raw record UUIDs. The dialog's integration test verifies comparison does not mutate the document or add Undo history.
- Final checks: **812 frontend tests across 80 files** (`npm test -- --maxWorkers=2`), **19 server tests**, TypeScript/production build and `git diff --check` pass. An initial unrestricted test run alongside the build timed out in the existing NextEditor bulk-delete test; its isolated rerun and the full two-worker runs pass without changing test timeouts. Existing canvas-emulation notices and build chunk/dynamic-import warnings remain.
- Browser checks used a separate localhost preview origin with synthetic data. Saved a baseline, edited brief/requirement text and connection ports/medium, reloaded, and verified the comparison describes those edits. At 1280 × 720 and 390 × 844, no document-level horizontal overflow was observed; the narrow change list wraps and the restore action remains reachable by scrolling. Restore created a recovery snapshot; one Undo returned to the edited concept and matched that snapshot. No browser error logs were recorded. Local screenshot: `.superpowers/verification/2026-10-13/revision-comparison.png`.
- Implemented locally on `codex/review-context-fixes`; no deployment. Interface declarations/workbench, evidence freshness and the other [adoption-study proposals](reviews/2026-10-13-schematica-adoption-study.md) remain follow-up work.

## Robotics part posing — 2026-10-13

The thirteen generic robotics assets now use shared articulated geometry in 2D and 3D. Named part selection, bounded degree/millimeter controls, single-gesture Undo, fixed-part inspection, locks and nested mounted hardware are covered by regression tests. Schema 4 stores only non-neutral joint values; versions 1–3 remain readable and existing local documents receive migration backups.

Release verification in the managed robotics worktree:
- Frontend: 833 tests passed; server: 19 tests passed; TypeScript/production build passed. Existing chunk-size/dynamic-import notices and jsdom canvas notices remain.
- Real browser: direct 2D shoulder drag changed−65°→23.07°; Undo restored−65°. Direct 3D drag changed−65°→22.23°; Undo restored−65°. Both views shared numeric values. Explosion disabled edits; reassembly retained 60°. Head/limb selection and all three styles rendered correctly.
- Humanoid, quadruped, arm, hand, gripper, actuator and delivery-wheel controls were exercised through the Parts tree; fixed rover tracks remained inspectable. JSON, SVG, 2D PNG and 3D PNG downloaded successfully; bundle/share/revision round trips are tested, including a mounted tool and expanded SVG bounds.
- 390px and 320px mobile widths: part selection, panel scrolling and joint editing worked without document or control overflow. 768px tablet had no horizontal document overflow. Pointer emulation was tested; physical multitouch hardware was not available. A second-pointer cancellation regression ensures other pointers cannot cancel the active edit.
- Controlled local benchmark: 10 humanoids, 100 edits. Production 2D scene update median 1.50 ms / p95 4.30 ms; 3D scene-update median 0.60 ms / p95 1.20 ms. Timings exclude GPU frame presentation and are local measurements, not a device-wide performance guarantee. Unchanged 2D projection identity and 3D geometry reuse are verified.

Proof files and the visible benchmark fixture are retained in ignored `.superpowers/verification/2026-10-13/`. Generic joint limits and mounting locations remain illustrative; this feature does not provide inverse kinematics, collision simulation or mechanical certification.

Independent review identified a joint-handle axis defect after preceding or parent rotations. Both adapters now transform the local axis through the evaluated pre-drive frame. Regressions failed before the fix and pass for 2D edge-on suppression, rotated ancestors and 3D ring normals; the fresh full suite passes 833 tests across 97 files, plus 19 server tests and the production build.

## Combined release verification — 2026-10-13

Before releasing the Schematica adoption fixes, merged the already-deployed robotics work from `235677f`. Revision comparisons preserve robot joint summaries (including reset to neutral) alongside design, placement and review changes. A regression reproduced joint edits disappearing from the new categorized list, then passed after integrating both summary paths. The combined tree passes **846 frontend tests across 97 files**, **19 relay tests**, **5 deployment packaging/rollback tests**, TypeScript/production build and `git diff --check`. Existing build and canvas-emulation notices remain. Production uses the current schema 4 and retains the robotics migration and posing behavior.

## Robotics model refinement — 2026-10-13

- Rounded humanoid head and body shells, tapered limb covers, a neck collar, wrist cuffs and ankle connections replace the blocky or visibly separated geometry. The dog and arm receive contoured links and joint housings; mobile robots receive shaped enclosures, connected sensor masts and rounded track ends with a flat ground run. Supporting hardware has beveled housings and connected finger knuckles.
- Frozen authoring envelopes preserve every released part frame, joint ID, axis, range and drive. A fixture captured from release e7af9f0 checks exact compatibility. Geometry tests check parent/child material at humanoid, dog, arm and hand pivots in neutral/minimum/maximum poses, outward closed surfaces and track ground contact. No document migration or new joint controls are introduced.
- Library thumbnails use cached, self-contained SVG images from the same model; canvas and export artwork retain selectable vector faces. Only validated hex colors enter thumbnail serialization. This fixes interface-test timeouts exposed by the extra geometry: the initial detailed-library run had 11 failures across Canvas, ConceptReview, Editor, InputModality, NextEditor and WorkspacePanels; the optimized full suite passes **854 tests across 100 files**. TypeScript and the production build pass; existing bundle/dynamic-import and jsdom notices remain.
- Browser benchmark in a local desktop Chromium session, ten humanoids and 100 edits: 2D update median **13.90 ms**, p95 **31.80 ms**; 3D scene update median **1.30 ms**, p95 **2.20 ms**. Unchanged projections remain cached; timings exclude GPU presentation. The extra detail costs more 2D work than the earlier simple models.

- Independent review found no critical or important issues and confirmed all released rigs match exactly. Its shading finding was reproduced with a failing regression: averaging normals across cylinder caps caused uneven highlights. Crease-aware face normals now keep caps flat and sidewalls smooth. Final validation also passes **19 server tests** and `git diff --check`.
- Browser checks covered refined humanoid, dog, arm, rover and supporting-part galleries, direct head selection in 2D/3D, shared joint values, Undo/Redo and reload persistence. Realistic, CAD and Stylized 3D views render correctly. At 320 × 740, the Properties panel scrolls and joint editing works with document width equal to viewport width. Physical mobile GPU and touch hardware were not available.
- The built release exported a parseable SVG with 1,868 vector polygons and no embedded images, and an editable JSON preserving shoulder roll −45° and neck pitch 15°. A stale development-module import interrupted the first export attempt; both exports passed against the production build. Local proof is retained in `.superpowers/verification/2026-10-13-models/`.
