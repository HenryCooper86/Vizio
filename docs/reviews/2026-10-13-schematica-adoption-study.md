# Schematica → Vizio adoption study

Date: October 13, 2026. Status: study recommendations; the first repair batch was subsequently approved and implemented locally.

Implementation follow-up: named-revision summaries now cover existing wire fields, mount anchors/offsets, spatial placement and review content; compact assistant context now retains review records and connection identities/ports. The findings below describe the reviewed baseline. See [verification](../verification.md) for the first batch's checks. The interface workbench and broader proposals remain future work.

## Recommendation

Borrow Schematica's engineering-review workflows next: meaningful revision comparisons, evidence that becomes stale when a design changes, guided interface declarations, and an assistant grounded in the brief and actual check results. Follow with reusable assemblies and declared power budgets.

These fit Vizio's established purpose: help product teams turn a mobility idea into a concept an engineer can review. Vizio already has a substantial visual editor and many of the earlier Schematica-inspired features. The next useful transfer is the information and review process surrounding those visuals.

## Reviewed versions and method

- Schematica: GitHub `main` and the clean local checkout both at [`b33bdcd735e432174d20ddac038c51e5c10539d2`](https://github.com/HenryCooper86/Schematica/tree/b33bdcd735e432174d20ddac038c51e5c10539d2).
- Vizio: local `main` at `4c447c3`; GitHub `main` at [`bb5a5641220d55cf51b24f58334fecc7163fc5d4`](https://github.com/HenryCooper86/Vizio/tree/bb5a5641220d55cf51b24f58334fecc7163fc5d4). The two additional local commits contain only the robotics posing specification and plan; application code matched the remote revision.
- Inspected source, documentation, existing adoption records, data models, assistant operations, checks, reports, revisions, and selected tests. Ran focused tests and isolated in-memory probes.
- During the study, no application changes, live-provider requests, browser walkthrough, deployment, supplier-specification validation, or user study were performed. Suggestions below are engineering/product judgments, not observed customer demand. The implementation follow-up is recorded separately above.

## Already present: extend these rather than rebuild them

| Capability | Current Vizio implementation |
| --- | --- |
| Conversational editing | Isolated proposals, Apply/Discard, stale-proposal rejection, one-step Undo. |
| Provider setup | Shared registry with 16 presets, model discovery, connection testing, credential controls. |
| Hardware interaction | Guided mounts, typed connections, visible ports, port dragging and reconnection, advisory packs. |
| Presentation | Saved camera scenes, captions/timing, playback, exploded views, video recording. |
| Preservation | Autosave/conflict handling, named revisions and recovery before restore, JSON, share links, model bundles. |
| Initial engineering handoff | Brief, linked requirements, assumptions/evidence, HTML/Markdown report and component CSV. |

Evidence: [Vizio README](../../README.md), [assistant guide](../ai-assistant.md), [existing reuse notices](../../THIRD_PARTY_NOTICES.md), [earlier product direction](2026-10-12-vizio-product-review.md). The study found stale roadmap wording about broader provider coverage; the first batch reconciles it with the implemented 16 presets.

## 1. Meaningful revision comparisons and review continuity

**Priority: first. Effort: small for a better diff; medium for evidence and comments.**

Schematica compares changed fields, traverses related connections and requirements, and records verification fingerprints. Its local comments and review status attach to a revision; relevant changes can make evidence or a review stale. Connected objects are presented as a conservative review scope, not proof of functional impact. Sources: [comparison][s-compare], [impact analysis][s-impact], [verification and review records][s-workflows].

Vizio's [`revisionDiff`](../../src/model/diff.ts) currently reports additions/removals, labels, whether a mount exists, and platform identity. It does not summarize edits to an existing connection, a switch between two mount anchors, a spatial pose, or review text. The side-by-side diagrams and stored revisions still exist; this is a summary gap, not evidence of snapshot data loss.

**Fresh probe:** four individually schema-valid changes—`CAN` → `Ethernet` on the same connection, `grille` → `roof` on an already mounted camera, requirement text, and a stored 3D pose—each returned exactly the same summary as an unchanged project.

Adopt in two steps:

1. Compare existing connection endpoints, ports, kind and medium; mount host/anchor/offset; component identity and poses; brief, requirements and assumptions. Separate layout/presentation changes from changes requiring engineering attention. Include the result in report exports.
2. Add owner, rationale, verification result/date, and an evidence fingerprint to review records. Surface “needs review” when relevant facts change. Add comments targeting components, connections and requirements against a named snapshot.

Vizio must define relevance itself: Schematica can exclude drawing coordinates from requirement fingerprints, while a Vizio mounting or coverage requirement may depend on spatial pose. Preserve missing-reference history where needed; Vizio currently deliberately prunes deleted targets from review links. Local “reviewed” status should remain distinguishable from authenticated team sign-off.

**Acceptance example:** move a helmet camera from the front mount to a side mount. The comparison names that change and identifies the linked placement assumption for review; Undo restores it.

## 2. Interface workbench with documented hardware profiles

**Priority: first substantial feature. Effort: medium–large.**

Schematica has connection and endpoint declarations for direction, voltage range, protocol, bandwidth and sources. Its workbench distinguishes checked, failed and unassessed connections, focuses the missing field, and reuses declarations only into blank fields. Sources: [interface checks][s-interfaces], [workbench][s-workbench], [coverage][s-coverage].

Vizio already checks direction and declared medium support. Its [`PortDefinition`](../../src/assets/interactions.ts) has kind, direction and optional technologies, but no numeric electrical limits or evidence references; [`Connection`](../../src/model/types.ts) has no corresponding declaration record. Extend these existing contracts rather than introduce a second wiring system.

Start with an interface table showing endpoints, medium, source evidence, missing facts and next action. Then add opt-in numeric comparisons where users have declared both sides. Keep “unknown” distinct from an incompatibility and from a successful check.

Schematica's [RDK profile catalogue][s-rdk] is especially relevant to Vizio's D-Robotics collection: it separates exact product identities, ports, sources, checked dates, power facts, documented peripheral relationships and software mappings. Vizio's RDK entries currently expose much smaller architectural port sets. Adapt the profile structure and lookup approach first; recheck exact hardware revisions and upstream sources before importing factual values. Several Schematica sources are explicitly archived, and its catalogue's default checked date is September 6, 2026.

**Acceptance example:** a proposed camera-to-RDK connection shows which connectors and adapters are documented, which declarations are missing, and why a bandwidth declaration conflicts. Copying another connection's notes must not imply that the target hardware has been verified.

## 3. Assistant that helps complete the engineering review

**Priority: immediate context repair, then incremental capability. Effort: small–medium initially; larger for document/URL ingestion.**

Schematica combines task playbooks, a structured Blueprint, deterministic check tools, catalogue/reference lookup, and selected source documents. Sources: [playbooks][s-skills], [tools][s-tools], [document collection][s-documents].

Vizio already sends the full project for small concepts, so the brief and review records are visible there. However, [`compactProjectForContext`](../../src/ai/operations.ts) omits `review`. Compaction activates above 40 items, above 80 connections, or above 60,000 serialized characters. A fresh probe confirmed brief/requirement/assumption markers appeared in a small project's actual `buildContext` output and disappeared in the 41-item version. The current edit schema also has no operations to create or update those review records or mount bindings; `connect` does not accept explicit endpoint ports.

Recommended order:

1. Keep a bounded brief, relevant requirements/assumptions, stable connection IDs and port references in every context size; include actual advisory results and enabled packs.
2. Offer focused actions: **Complete the brief**, **Review missing evidence**, **Explain the recording path**, and **Prepare a review story**. Add validated operations for review records and mounting/port assignments through the existing preview and Undo path.
3. Add selected datasheet/requirements uploads and source references. Schematica's extraction limits, partial-content reporting, cancellation and untrusted-source handling are reusable policies. Its PDF reader does not provide OCR. Public-URL reading is a separate relay/backend feature, not a provider-dropdown change.
4. Treat streaming and multiple named conversations as later usability upgrades. They help interaction but do not close the review-data gaps above.

**Acceptance example:** “Check whether this helmet can record and retrieve footage” uses the saved brief, actual graph and findings, proposes missing requirements with sources or explicit unknowns, and changes nothing until applied. Test both small and compact contexts with controlled responses, then separately evaluate real models.

## 4. Reusable assemblies with exposed interfaces

**Priority: next. Effort: large.**

Schematica's [subsystems][s-subsystems] preserve internal wiring, expose boundary ports, support nested editing, and carry engineering records through reuse. Its [custom part library][s-library] provides validated reusable definitions.

Vizio's groups are flat. [`duplicateMany`](../../src/editor/commands.ts) copies internal connections but deliberately strips mounts from copied parts and does not remap review allocations onto the copies. Whole-project templates and uploaded meshes do not provide a reusable engineering assembly.

Start with **Save selection as assembly**, **Insert assembly**, and explicit exposed power/data ports. Preserve internal mounts, local 2D/3D placement, wiring, requirements and source-model references. Remap all identities on insertion; keep external attachments detached or explicitly unresolved. Begin with one level of assembly reuse before copying Schematica's eight-level nested document architecture.

**Acceptance example:** save camera + compute + storage + battery as a “ride recorder”; insert it into another helmet concept with its internal wiring and requirements intact, then choose the new host mount.

Mechanical parent/child relationships and electrical subsystem boundaries are different. The pending robotics articulation work should inform stable part identities and mount ownership, but a visible robot link need not become a separate electrical component.

## 5. Declared power budgets and runtime estimates

**Priority: next, scoped to the reference concept. Effort: medium–large.**

Schematica's [power model][s-power] handles active/sleep current, duty cycle, peak assumptions and converter efficiency. Unknown loads remain visible and incomplete loads suppress runtime estimates. Its [engineering guide][s-guide] gives the arithmetic and limitations.

Vizio currently checks connectivity and conflicting power-medium labels, not quantitative demand. Add per-instance assumptions with units and sources, connected supply groups, known subtotals and missing-data counts. Start with one battery-powered helmet or robot sensor assembly. Never derive wattage, mass or capacity from display geometry or a generic asset name.

**Acceptance example:** a runtime estimate explains its battery and current assumptions; leaving a camera load blank produces “incomplete estimate” rather than silently treating it as zero. Converter losses and incompatible units must be handled before comparing unlike rails. Mass and cost budgets would be additional Vizio work, not existing Schematica power functionality to copy.

## 6. More useful client reports and revision-bound comments

**Priority: incremental after review data. Effort: medium.**

Vizio already exports a review report. Schematica adds report metadata/branding, section selection, numbered scoped figures, baseline comparisons, verification freshness, and fixed preview/export snapshots. Sources: [technical report builder][s-report], [report workflow][s-guide].

Extend Vizio's report with author/recipient/revision, decisions and next actions, a baseline comparison, and selected 2D/3D views. Keep a concise client report separate from a fully editable concept bundle. Schematica's technical report deliberately excludes the full editable project and unselected evidence records from the HTML; its richer review package is a different export.

Local revision-bound comments are a useful first step. Schematica's [optional shared-review service][s-team] is a later reference for immutable snapshots, roles and conflict handling. It is disabled until an operator configures identities and private storage; it is not live simultaneous editing. Adopting it would add backend ownership and recovery work beyond Vizio's AI relay.

## Other worthwhile transfers

| Idea | Suggested Vizio adaptation |
| --- | --- |
| Guided first review | Extend the existing feature-tour template into a helmet task: discover a missing interface declaration, resolve or record it, and export the report. Use actual current state for completion. Schematica reference: [guided review][s-guided]. |
| English/Chinese UI and guide | Adopt the dictionary/coverage-testing pattern when bilingual teams are a target. Vizio's UI strings are currently largely inline English; copying a dictionary alone will not localize it. Reference: [i18n][s-i18n]. |
| Automated acceptance and evidence collection | Adapt a small browser smoke suite for create → wire → review → export → recover; add responsive and cross-browser cases. Reuse the paired study and assistant-evaluation format to test usefulness. References: [CI][s-ci], [validation kit][s-validation]. |
| Named conversations and streaming | Useful follow-ups to the existing assistant, after brief/context and review actions work. Sources: [conversations][s-conversations], [stream parser][s-stream]. |

Function allocation remains a good Vizio-specific next step from the earlier product review. Schematica's Blueprint, flow shapes and software-to-board mapping provide inspiration, but this study did not identify a complete function → requirement → physical-component allocation model ready to transplant.

Defer KiCad netlist import unless a real Vizio handoff requires it. Schematica's XML import is explicitly experimental and does not supply 3D mechanical geometry. Also defer its broad diagram/threat categories and full team backend until they support the selected workflow.

## Suggested delivery sequence

1. **Make current information reliable:** expand revision summaries, retain review context in compact AI prompts, and reconcile stale roadmap wording. Preserve existing snapshot/Undo behavior.
2. **Complete one engineering handoff:** interface workbench, evidence freshness and a baseline-aware report; use the ride-recording helmet to prove the flow. Add focused assistant actions to those same records.
3. **Make good concepts reusable:** assembly library, declared power budget, then task-specific onboarding and measured pilot use.

Before introducing new persisted fields, coordinate with the existing [robotics posing schema plan](../superpowers/specs/2026-10-13-robotics-part-posing-design.md). Keep Vizio's TypeScript/Zod contracts, immutable editor commands and shared document for 2D/3D. Schematica's mutable JavaScript board store and DOM UI are not drop-in replacements. Adapt the pure algorithms and behavioral tests; preserve its existing MIT notice when copying substantial source.

## Fresh verification

Passed on the reviewed local versions:

- **Schematica: 101 tests**, zero failures/skips, across interface workbench, required interfaces, workflows, subsystem regressions, power, technical reports, assistant skills and document ingestion.
- **Vizio: 74 tests in 5 files**, across revision diff, review persistence, AI operations, wiring review and review export.
- **In-memory Vite module probes:** all four changed projects remained schema-valid yet produced the unchanged revision summary; review-context markers were retained for a small project and omitted for a 41-item project.

Commands:

```sh
# From Schematica
node --test tests/interface-workbench.test.js tests/required-interfaces.test.js tests/workflows.test.js tests/subsystems-regressions.test.js tests/power.test.js tests/technical-report.test.js tests/assistant-skills.test.js tests/ai-documents.test.js

# From Vizio
npm test -- src/model/diff.test.ts src/model/review.test.ts src/ai/operations.test.ts src/editor/wiring-review.test.ts src/export/review.test.tsx
```

These tests establish the exercised source behavior, not complete application correctness, engineering validity, production readiness or live AI quality. No fixes described in this study have been implemented.

[s-compare]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/compare.js
[s-impact]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/impact.js
[s-workflows]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/workflows.js
[s-interfaces]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/interface-checks.js
[s-workbench]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/interface-workbench.js
[s-coverage]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/validation-coverage.js
[s-rdk]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/rdk/catalogue.js
[s-skills]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/ai/skills.js
[s-tools]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/ai/tools.js
[s-documents]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/ai/documents.js
[s-subsystems]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/subsystems.js
[s-library]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/library.js
[s-power]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/power.js
[s-guide]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/docs/engineering-workflows.md
[s-report]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/technical-report.js
[s-team]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/docs/team-reviews.md
[s-guided]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/guided-review.js
[s-i18n]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/i18n.js
[s-ci]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/.github/workflows/ci.yml
[s-validation]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/docs/validation/README.md
[s-conversations]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/ai/conversations.js
[s-stream]: https://github.com/HenryCooper86/Schematica/blob/b33bdcd735e432174d20ddac038c51e5c10539d2/src/ai/providers/stream.js
