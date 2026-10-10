# Vizio: interactive prototyping — mounts and hardware wiring

Status: design responding to the user's 2026-10-10 review; implementation plan included
Date: 2026-10-10

## Purpose

The user's review: the idea is not fully thought through as a prototyping tool. Assets must interact with each other — choosing a helmet and adding a camera must offer position choices — and connections must say how a component is wired and to what hardware. The deployed editor places parts freely and connects them with untyped labeled lines, which communicates layout but not assembly.

This revision adds three interacting layers to the existing 2D/3D editor: guided mounting, hardware-typed connections, and advisory prototype checks with a wiring summary. The illustrative boundary is unchanged: mounts and wiring communicate intent and catch omissions; Vizio does not certify engineering design.

## Approach

Mounts, ports, and connection mediums are catalog metadata; a mount binding is a document fact; item transforms become derived values while bound. Any asset that declares mount points can host components: the seven vehicles, the three helmets, and future hardware such as RDK carrier boards. The existing principle of shared identities with separate 2D/3D transforms is kept — one binding derives both a 2D placement and a 3D pose. The project schema moves to version 3, which reads versions 1 and 2.

## Mounting model

Mount points are declared once per asset in the catalog with a label, the component types they accept, a 2D anchor and orientation for each view, and a 3D anchor pose in the host's local space. A car offers the windshield, roof, front grille, trunk lid, and mirror positions; a motorcycle helmet offers front, top, left side, right side, and rear; a drone offers the nose, top, belly, and arm tips. A mount holds one component; the chooser lists occupied mounts as unavailable.

When a component is added on or near a host — as a 2D drop or a 3D placement — and a compatible mount is free, the editor opens a chooser listing the free positions with a live ghost preview of the component at each one. Choosing a position stores a binding of item, host, and mount with small adjustable offsets, and initially aims sensor coverage along the mount's orientation. Canceling the chooser — Escape, clicking away, or choosing free placement — always completes a free placement, so guidance never blocks the placement the user intended. Mounting is a guide, not a constraint: an asset with no valid mount at the chosen spot is still placed freely.

A bound component derives its transform from its host. In 2D, position and rotation come from the host transform and the view anchor plus a clamped offset; in 3D, the pose comes from the host pose and the anchor pose plus a clamped adjustment. Moving, rotating, resizing, or scaling a host carries its bound items, and the change is recorded as one undo entry together with the host. Dragging a bound component adjusts its offset; the inspector shows the mount and offers an explicit detach that returns the component to free placement in both modes. Switching to a different vehicle detaches bound components in place, view and mode switches preserve bindings, and deleting a host detaches its items in place rather than deleting them. Imports must resolve every binding to an existing host, a defined mount, an accepted component, and an unoccupied slot.

## Hardware connections

Every connection has a kind — power, data, control, wireless, or mechanical — and an optional medium from a short curated list for that kind: 12 V DC, 48 V DC, and USB Type-C PD under power; CAN, Ethernet, USB 3, MIPI CSI-2, GMSL2, LVDS, and HDMI under data; LIN and PWM under control; Wi-Fi, Bluetooth/BLE, and LTE/5G under wireless; bracket and linkage under mechanical. The medium list matches the hardware already in the catalog, including RDK and Horizon interfaces. Existing labels, arrows, and colors remain; connections created before this revision or through a quick click-to-click link default to the data kind with an unspecified medium, and the inspector edits kind, medium, and ports.

Components declare named optional ports in the catalog, such as power in and MIPI out for a micro camera or GMSL in and Ethernet for an RDK X5. The connect flow can record which ports a link uses; a connection without port detail remains valid.

Rendering distinguishes kinds without relying on color alone: power draws a solid line with a plug badge, data a dashed line, control a dotted line, wireless an arced line with a wave badge, and mechanical a double line. Power uses the orange accent; other kinds use the existing blue and gray. The medium appears as small text beside the connection label. The 3D connection layer follows the same vocabulary in space.

## Prototype checks

A checks engine derives advisory findings from the document: a component with a power-in port and no power connection, a sensor or camera whose primary output connects nowhere, a port linked through a mismatched connection kind, and a mount binding that no longer resolves. Findings appear in a collapsible panel with warning or info severity; clicking one selects the related item. Findings never block editing, export, or deployment. Vizio does not compute electrical loads, validate pinouts, or simulate protocols; checks catch omissions, they do not certify designs.

## Wiring summary

A summary view lists every placed component with its label, asset, host, and mount, and every connection with its endpoints, kind, medium, ports, and label. It opens from the editor, copies as Markdown, and downloads with the existing filename handling. It is derived from the document, so it never disagrees with the canvas.

## Data model and preservation

`ComponentItem` gains an optional `mount: { hostId: string; mountId: string; adjust2d?: { dx: number; dy: number; rotation: number }; adjust3d?: { x: number; y: number; z: number; rx: number; ry: number; rz: number } }`. While bound, an item's `x`, `y`, `rotation`, and `pose3d` are recomputed caches of the derived transform, so rendering and export need no special cases. `Connection` gains required `kind`, optional `technology`, and optional `sourcePort` and `targetPort`. The schema version becomes 3.

Loading reads versions 1, 2, and 3: legacy connections normalize to the data kind with an unspecified medium, and legacy items have no bindings. New saves write version 3. Before a version 2 local record is replaced for the first time, its raw contents are preserved under a separate backup key, following the existing version 1 pattern. Validation adds: kinds within the union, mediums within the curated list, ports that belong to the endpoint assets and match the connection kind, and bindings that resolve, are accepted, and are unoccupied.

## AI assistant

Connection proposals gain a kind and optional medium and ports. Apply enforces the same validation as manual edits; a proposal that omits the kind applies as data with an unspecified medium and says so in the diff shown for review. No new provider settings are introduced.

## Interface additions

The mount chooser is a small popover in 2D and a placement card in 3D, both keyboard accessible, listing free positions with ghost previews. The inspector shows the current mount, a detach action, and offset reset for bound items, and a kind, medium, and port group for connections. The checks panel lives below the inspector. The summary action joins the existing export menu. Mount markers and ghost previews are editor chrome and never appear in exports.

## Verification and acceptance

The revision is complete when a user can:

1. Open the smart motorcycle helmet template, add a micro camera, and choose the front mount from the chooser in 2D and in 3D, with ghost previews and coverage aimed forward.
2. Move and rotate the helmet in both modes and see bound items follow as one undo step; detach returns free control.
3. Wire camera to RDK X5 as MIPI CSI-2 data and battery to camera as 12 V power, and see distinct styling and medium labels in 2D and 3D.
4. See checks flag the unpowered camera before wiring and clear after, and report a deliberately mismatched port link.
5. Copy and download a wiring summary that lists mounts, kinds, and mediums; round-trip a version 3 JSON project with bindings and wiring intact; open version 1 and 2 projects unchanged.
6. Deploy through the existing release script and confirm the public URL serves the new build.

Automated checks cover anchor derivation in both modes, host-change cascades and undo grouping, detach and deletion behavior, connection-kind validation, checks findings, summary content, and v1/v2 migration.

## Deferred

Multi-host assemblies such as a rider and a motorcycle in one concept, cable routing and harness drawings, electrical or protocol validation, pin-level wiring, and bill-of-materials pricing or supplier integration remain deferred.
