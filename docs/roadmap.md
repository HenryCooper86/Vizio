# Vizio roadmap

## Built: interactive prototyping — mounts and hardware wiring

Implemented and deployed on 2026-10-10 after user review: assets must interact, adding a camera to a helmet must offer position choices, and connections must state how components are wired and to what hardware. See the [design](superpowers/specs/2026-10-10-vizio-prototyping-design.md), the [implementation plan](superpowers/plans/2026-10-10-vizio-prototyping.md), and [verification](verification.md).

- Guided mounting: catalog-declared mount points on vehicles, helmets, and future hardware, with a 2D chooser and 3D placement card, ghost previews, platform-following items in both workspaces, and detach. One undo restores a host and its parts together.
- Hardware-typed connections: power/data/control/wireless/mechanical kinds with curated mediums (CAN, Ethernet, MIPI CSI-2, GMSL2, 12 V DC, …) and optional component ports, styled per kind in 2D and 3D with medium labels.
- Advisory prototype checks and a wiring summary copyable as Markdown or downloaded from Export; assistant connect proposals validate kinds and mediums like manual edits.
- Schema version 3 with v1/v2 read support and v2 backup before first upgrade.

## Built: Schematica-style AI assistant

Implemented on 2026-10-10 with provider configuration intentionally left empty, as requested. See [assistant guide](ai-assistant.md).

- Conversational concept help using Vizio's catalog and current project context.
- Validated proposals for component layouts, 3D poses, connections, notes, style and saved presentation scenes.
- Isolated preview, explicit Apply/Discard, one-step Undo and stale-preview rejection.
- Per-concept conversation history and 16 configurable provider presets, with model discovery and connection testing.
- Session credentials by default, explicit remember/forget controls per provider, and a bounded HTTPS relay; no shared server key.

Follow-up: configure a provider when ready and verify real model responses against representative automotive, helmet and drone concepts. Streaming remains separate work. Multiple retained named conversations are implemented locally in the October 19 scope below.

## Built: a concept an engineer can review

On October 12, 2026 the user selected this primary outcome: help product teams turn a mobility idea into a concept an engineer can review. The first reference concept is a smart motorcycle helmet that records ride footage for later retrieval.

See the [product gap assessment](reviews/2026-10-12-vizio-product-review.md), [helmet reference brief](reviews/2026-10-12-smart-helmet-reference-brief.md), and [implemented design](superpowers/specs/2026-10-12-helmet-concept-review-design.md).

- Repaired the verified advisory gaps around port direction and unsupported/unknown connection mediums. Custom-platform bundle mounts now validate and derive geometry from bundled metadata, and restored metadata loads before saved projects at startup.
- Added a structured concept brief with linked requirements, verification plans, assumptions/evidence and questions for the engineering reviewer.
- Added current-document report preview and standalone HTML/Markdown downloads containing the drawing, components, wiring, advisory settings and unresolved findings.
- Use the helmet's capture, compute, storage, controls, power, mounting, and retrieval functions to check whether the workflow explains a complete concept.
- Function allocation and alternative comparison are now implemented locally in the October 19 scope below; external engineering-review acceptance remains distinct from implementation/browser verification.

Acceptance should include a reviewer explaining the recording/retrieval path and identifying the next engineering work from the exported concept. Vizio's existing scene-video recording is distinct from recording footage on the proposed physical helmet.

## Built: reliable revision summaries and assistant review context

The first batch from the [Schematica adoption study](reviews/2026-10-13-schematica-adoption-study.md) expands named-revision comparisons to existing connection fields, mount anchors/offsets, spatial placement, brief/review records, scenes and advisory settings. It also retains complete review records and addressable connection details in compact assistant contexts. It uses the existing schema, revision storage and Apply/Undo behavior.

The October 18 follow-up is implemented and deployed: visible canvas removal and shortcut guidance; central selection reconciliation and lifecycle guards; sourced interface declarations with Checked/Failed/Unassessed/Not-applicable assessment; author-confirmed evidence freshness; preserved-original recovery/export/retry and explicit long-form draft restoration; local TXT/PDF/DOCX assistant sources and validated review-edit proposals; revision-bound comments and fixed-snapshot reports containing declarations, freshness and comments. See the README and verification notes for exercised behavior and limits.

These additions reuse schema 5's optional fields, immutable commands, IndexedDB transactions and preview/Apply/Undo. They do not add streaming, a team backend, authenticated review sign-off, automatic hardware specifications, KiCad import or bilingual UI.

## Built locally: complete the selected engineering handoff

Implemented on October 19, 2026; **not committed or deployed**. The user selected the remaining browser-local backlog, not the broader backend/product recommendations:

- Function input/action/output records allocate requirements to actual hardware and wiring; unallocated work remains explicit.
- Alternatives compare qualitative criteria and evidence, preserve Unknown cells, and record a choice, rationale, owner and next action without invented scores.
- Assembly capture/insertion carries scoped review records with fresh live identities and real boundary-port aliases. External links are disclosed/pruned; source evidence provenance survives, but copied snapshots and verified status never certify the inserted hardware. Payload insertion is atomic with one Undo step.
- Fixed-snapshot reports add local author/recipient declarations, saved-revision baselines, functions/decisions/actions, boundary ports and selected embedded 2D/3D figures or a valid text-only export.
- Retained named conversations support switching, renaming, explicit deletion, legacy migration and bounded device storage. Project deletion invalidates stale writers across tabs, including idle loaded panels.

All use existing schema-5 optional fields, commands, history, portable documents and browser-local stores. No streaming, URL fetching, textures, per-link dynamics, nested assembly editor, team service or authenticated sign-off was added. Real-provider quality, hardware validation and external reviewer acceptance remain unverified. See [usage](../README.md) and [exercised checks](verification.md).

## Built: simulation and daily prototyping reliability

- Named motion scenarios capture free-root poses and robot joints, with deterministic playback, cancellable time-sliced seeks, sampled collision timelines and explicit Keep/Reset.
- Rapier rigid-body previews add gravity, ground contact, mass, friction and restitution using approximate rendered-mesh cuboids. Profiles are user-entered; this is not an engineering safety solver.
- Collision findings support focus, isolation and visualization of the actual volumes checked.
- Transactional IndexedDB saving adds revision comparisons, legacy backups and multi-tab conflict protection; temporary previews never autosave.
- Declared hardware profiles drive power-bus runtime, data-link utilization and recording/storage-island budgets, with unknowns and numeric limits disclosed.
- Reusable assemblies retain internal mounts, wiring, articulation and profiles; portable files include their referenced uploaded models.

See the README for workflows and limits, and verification notes for exercised checks. Deployments use the existing [Lightsail release and rollback workflow](../ops/README.md).

## Built: physical material presets

Explicit version-1 Aluminium, Steel, ABS plastic, Rubber and Glass presets provide illustrative density and contact assumptions, separate from visual appearance. Per-field manual overrides take precedence. A total-mass override wins over a disclosed density × explicitly entered material-volume estimate; geometry never supplies volume. Inspector, run preflight and engineering reports share effective-profile resolution, preserve unknowns and block unsupported masses. Root-only mounted-compound ownership, locks, preview/Keep/Reset and Undo behavior are unchanged. See [physical material workflow](../README.md#physical-material-presets) and verification notes. This is not measured material-pair data, deformable-material modeling or a safety solver.

## Built: robot-part visual materials

Named robot parts now have independent preset, color and finish overrides, layered field by field over the asset's visual materials. Part/region reset restores inheritance; whole-asset reset clears both layers. The existing part tree, inspector, immutable history and schema-5 document flows carry the feature. Renderer replacements stay scoped to the edited part, while physics profiles, joint relationships and hardware-evidence freshness remain independent. See [robot-part material workflow](../README.md#robot-part-materials) and verification notes. Texture authoring and per-link physical simulation are not included.



## Built: executable behavior models

The October 18 Simulink study led to the user-selected **executable block diagrams** scope:

- A 14-block scalar library, editable signal graph, first-order and PI-feedback examples, fixed-step Euler/RK4 execution, Run/Pause/Step/Reset, plots and exact sampled values.
- Named parameter-override scenarios and sampled range assertions linked to concept requirements. Runs capture nominal definitions, effective overrides, requirement text and actual outcomes without changing the authored design or human verification status.
- A separate bounded IndexedDB run archive, semantic freshness, portable JSON/CSV run artifacts, project/revision persistence of authored models, and engineering reports that distinguish authored checks from executed results.
- Explicit execution diagnostics and numerical limits; no algebraic-loop solver, general zero-crossing detection, statecharts, multirate/implicit/variable-step/stiff solvers, 3D actuation, arbitrary user code, production code generation or HIL. Hardware wiring and Simscape-style conserving physical networks are not interchangeable with directed block signals.

Primary references: [Simulink overview](https://www.mathworks.com/products/simulink.html), [model concepts](https://www.mathworks.com/help/simulink/slref/simulink-concepts-models.html), [simulation concepts](https://www.mathworks.com/help/simulink/slref/simulink-concepts-simulation.html), [solver comparison](https://www.mathworks.com/help/simulink/ug/compare-solvers.html), [algebraic loops](https://www.mathworks.com/help/simulink/ug/algebraic-loops.html), [requirements-based testing](https://www.mathworks.com/help/sltest/ug/requirements-based-testing-for-model-development.html) and [physical-network principles](https://www.mathworks.com/help/simscape/ug/basic-principles-of-modeling-physical-networks.html). These informed the workflow and scope; this is not a MathWorks runtime, file-format implementation or product-compatibility claim.
