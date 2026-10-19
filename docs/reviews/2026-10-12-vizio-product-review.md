# Vizio: product gaps and a stronger direction

Implementation update: the wiring/bundle defects and first brief/report workflow described here were implemented locally in [the helmet concept review change](../superpowers/specs/2026-10-12-helmet-concept-review-design.md). The findings below preserve the original assessment.

Date: October 12, 2026
Repository reviewed: `/Users/admin/Vizio`, commit `d3c5d09`
Original assessment status: proposed direction before implementation approval. The requested fixes and initial brief/report workflow are deployed. Function allocation and alternatives/decisions are now implemented in the October 19 local handoff scope, not yet deployed. The dated assessment below remains historical; see the [current roadmap](../roadmap.md) and [verification](../verification.md).

## The purpose we have now agreed on

The user selected this primary outcome during the review:

> Help product teams turn a mobility idea into a concept an engineer can review.

This provides a clearer center for Vizio than its original broad description as a mobility visualization tool. The person creating the concept and the engineer reviewing it may have different expertise. Vizio should help them develop a shared understanding of the proposed product, its operation, its hardware, and the work still needed.

Proposed product promise:

**Turn a mobility idea into an explainable system concept, with visual layouts, traceable choices, explicit unknowns, and a package an engineer can review.**

The promise is a product hypothesis. This review does not establish customer demand, willingness to pay, engineering validity, or a defensible market position.

## What is already substantial

Vizio has a useful working foundation: a component library, guided mounts, typed connections, separate 2D and 3D layouts, original illustrations and models, custom GLB uploads, local saving, undo, revisions and comparisons, share links, concept bundles, component CSV exports, and presentation scenes with recording. The assistant has guarded edit proposals and Apply/Discard, although real provider responses were deliberately left unconfigured in the earlier project work.

The underlying document and command structure gives us something practical to extend. The principal product gap is that an assembled scene does not yet express enough of the reasoning behind the proposed system.

## Three possible product directions

| Direction | Main outcome | What it asks us to deepen | Assessment |
| --- | --- | --- | --- |
| Presentation studio | Communicate a product idea convincingly | Visual quality, narrative, branded output, sharing | Closest to the original business-plan goal; weaker coverage of the newly selected engineering-review outcome. |
| Concept review workspace | Let a product team and engineer understand and question the same concept | Purpose, functions, requirements, evidence, alternatives, review exports | Recommended. Builds on the current editor and matches the selected outcome. |
| Engineering design environment | Specify detailed implementation and perform engineering analysis | Verified component specifications, physical units, detailed interfaces, analysis methods and tool integration | A much larger commitment. It requires deeper domain data and validation than the present catalog supplies. |

Two useful reference points clarify the boundaries. Onshape describes assemblies with precise relationships, dimensions, fit, and movement. MathWorks describes linking functional, logical, and physical architectures with requirements and interfaces. These are vendor descriptions of capabilities, not evidence that Vizio can replace either product. Our inference is that Vizio can borrow simple requirement-to-component links while helping teams prepare for specialist engineering work. Sources: [Onshape assemblies](https://www.onshape.com/en/features/assemblies), [System Composer architectures and requirements](https://www.mathworks.com/help/systemcomposer/author-architectures-and-define-requirements.html).

## The main gaps

### 1. The idea has no structured brief

The `Project` contract stores a name, objects, connections, groups, presentation scenes, and advisory preferences. It has no structured fields for the user problem, operating scenario, intended outcome, constraints, or the decision being requested. Free-text notes can carry these facts, but cannot reliably link them to requirements or review findings.

Consequence: a teammate can inspect what was placed without understanding why it was placed or whether the concept solves the intended problem.

Recommendation: begin each concept with a brief containing the target user, problem, operating scenario, desired outcome, constraints, and review question. Allow useful partial briefs; missing information should become an explicit question rather than invented content.

Evidence: [project contract](../../src/model/types.ts#L108), [original product purpose](../superpowers/specs/2026-10-09-vizio-design.md).

### 2. Hardware arrangement does not describe system behavior

Components currently represent physical assets, while connections describe a kind and optional medium. There is no dedicated model for functions, software roles, operating steps, or the allocation of functions to hardware.

Consequence: a camera, compute board, and battery can form a persuasive scene while leaving capture, processing, storage, control, and user interaction undefined.

Recommendation: introduce a lightweight function map. For each function, record its input, action, output, implementing components, and linked requirements. The initial version can be a compact list associated with existing objects; it does not require another complex canvas or executable simulation.

For example, a helmet camera concept needs to explain how footage is captured, encoded, stored, started and stopped, and retrieved. A labeled camera-to-compute connection alone cannot answer those questions.

Evidence: [component and connection contracts](../../src/model/types.ts#L67).

### 3. Named hardware needs clearer evidence and uncertainty

The catalog supplies useful names, vendor references, illustrative geometry, and some port metadata. `PortDefinition` contains an ID, label, direction, and connection kind, but no machine-readable protocol support, electrical limits, or verification source. Uploaded components inherit generic power-in and data-out ports.

Consequence: a named product can appear more fully specified than its Vizio representation actually is. A source link for the product does not establish every property or every proposed connection.

Recommendation: give important properties and connections a status such as **unknown**, **assumed**, **documented**, or **verified by a recorded review/test**. Keep the evidence source, its date, and the scope of the claim. A documented connector is different from a tested assembled link. Let users enter measured or supplier-provided facts without silently treating estimates as verified.

Start with the hardware in the chosen pilot. Broader library coverage can follow demand.

Evidence: [port contract](../../src/assets/interactions.ts#L63), [generic uploaded component ports](../../src/assets/interactions.ts#L479), [catalog representation limits](../asset-sources.md#representation-limits).

### 4. The checks can produce false confidence

A read-only behavior probe constructed two catalog components, a camera and an ECU, with:

1. A 12 V DC power connection from the camera's **power-in** port to the ECU's **power-in** port.
2. An HDMI data connection from the camera's video port to the ECU's **CAN** port.

Observed result on the reviewed commit:

```json
{"schemaAccepted":true,"findings":[]}
```

The schema checks whether a port exists and shares the connection kind. It does not check port direction or protocol compatibility. The checks engine marks both endpoints of any power link as powered, and both endpoints of any data link as connected.

Recommendation: distinguish document validity from hardware plausibility. Use declared directions and capabilities when available; return **unknown** when the required data is missing. A connected input is not evidence of a valid supply. Display what was checked and what remains unassessed. Preserve the existing freedom to edit an incomplete concept.

Other advisories also need explicit assumptions: the MIPI advisory measures straight-line separation between stored 3D poses, not routed cable length; the wireless advisory assumes a shared band from broad medium labels. These should be explained as heuristics with known inputs and limits.

Evidence: [schema port validation](../../src/model/schema.ts#L219), [power and data connectivity checks](../../src/editor/checks.ts#L74), [distance and wireless heuristics](../../src/editor/checks.ts#L203), [zero-findings UI](../../src/components/ChecksPanel.tsx#L102).

### 5. Geometry needs a clear meaning

The project deliberately separates 2D presentation positions from initialized 3D poses. Custom models are normalized to display envelopes, and much of the catalog geometry is illustrative. These are reasonable presentation choices.

Consequence: an engineer needs to know which layout is a schematic, which is a proposed placement, and whether a displayed size is a visual envelope or an actual measured dimension. Visual proximity cannot establish fit, clearance, cable length, or sensor performance.

Recommendation: make the role of each representation explicit and link views through stable component identities. Store measured dimensions separately from display scaling. Add physical placement checks only when the necessary geometry and units are trustworthy. Explain synchronization deliberately rather than expecting 2D and 3D to mean the same thing.

Evidence: [spatial initialization](../../src/spatial/layout.ts#L4), [upload normalization](../../src/spatial/customModels.ts#L14), [assistant's existing layout explanation](../../src/ai/operations.ts#L445).

### 6. Alternatives are not yet decisions

Named revisions and comparisons show how a project changed. They do not capture why one option was preferred, what requirements it improves, what it sacrifices, or what evidence supports the choice.

Recommendation: compare two candidate concepts against a small set of relevant criteria. For a wearable pilot these could include placement, interface complexity, mass, power demand, estimated cost, and unresolved dependencies. Record unknown values explicitly. Record the selected option, rationale, owner, and next experiment. Avoid a numerical score that conceals missing data.

Evidence: [revision comparison](../../src/model/diff.ts), [revision workflow](../../README.md#named-revisions).

### 7. Handoff needs context and preservation

Vizio already exports component CSVs, wiring summaries, drawings, videos, and editable bundles. The CSV currently lists item, hardware, host, mount, and connection count. It is a component inventory, with no procurement price, part number, evidence status, or requirements coverage.

Recommendation: generate one review report from the live concept: brief, functions, requirements, component list, annotated views, connections, assumptions, unresolved findings, alternatives, and questions for the reviewer. Identify the concept version and state which rule packs were enabled. Review comments should eventually link to the relevant requirement, component, connection, or assumption.

A second read-only probe verified a concrete preservation defect. A synthetic custom vehicle record with one mount was exported through `buildConceptBundle`, then parsed through `parseConceptBundle`:

```json
{"exportedMounts":1,"parsedMounts":0}
```

The bundle contains the mount metadata, but `bundleModel` rebuilds the record without its `mounts` field. This was a parser metadata probe using a synthetic GLB header; it did not test rendering or mutate browser storage. It establishes metadata loss, not the result of every possible full browser import.

Recommendation: repair this round trip before relying on bundles for custom-platform handoff. Define which project facts, catalog definitions, models, and review records belong to a portable concept snapshot. Device-global mount edits should not make an old engineering-review snapshot ambiguous.

Evidence: [CSV export](../../src/export/export.tsx#L215), [bundle export](../../src/export/bundle.ts#L35), [bundle parser record reconstruction](../../src/export/bundle.ts#L72), [device model metadata](../../src/assets/modelStore.ts#L18).

### 8. We need evidence that the workflow helps real teams

The repository documents implementation and technical verification. I did not find customer interviews, observed concept-review sessions, adoption measurements, or willingness-to-pay evidence in the reviewed material. This does not establish that such evidence does not exist elsewhere.

Recommendation: recruit a small pilot group through the user, and observe real concept-to-engineer handoffs. Start with three to five product/engineering pairs and the artifacts they already use. Learn where explanations are lost, which questions recur, which outputs reviewers trust, and whether Vizio is reused for the next revision.

Useful measures include time to the first reviewable concept, the reviewer's ability to explain the system without its author, unresolved questions with owners, and repeated use on a subsequent concept. These are proposed measures, not current performance claims. A small pilot provides learning rather than statistical market validation.

## A focused workflow to prove

```mermaid
flowchart LR
    A[Problem and operating scenario] --> B[Requirements and functions]
    B --> C[Components, connections and mounts]
    C --> D[Evidence, unknowns and alternatives]
    D --> E[Engineer review package]
    E --> F[Decisions and next experiment]
    F --> B
```

The user selected a smart motorcycle helmet as the first reference concept, with the specific purpose of recording ride footage that the rider can retrieve afterward. It is already represented in the app and exercises mounting, hardware, power, data, and user interaction within a manageable concept. The [reference concept brief](2026-10-12-smart-helmet-reference-brief.md) develops this selected purpose. Vizio's existing scene-video recording and the proposed helmet's footage recording are separate functions.

A complete review should answer:

- Who uses it, and what outcome do they need?
- Where and under what conditions is it used?
- What happens from capture to storage or preview?
- Which parts implement each function?
- How is power supplied, and what remains unknown about the power path?
- Which interfaces are supported by actual evidence?
- What remains unresolved about size, mounting, weight, heat, runtime, and usability?
- What alternative was considered, and why is this option being reviewed?
- What should the engineer decide or investigate next?

Candidate comparison: compute on the helmet versus compute on another host. Do not presume either is appropriate; evaluate the constraints and evidence. This example is a learning vehicle for the product workflow, not a validated helmet design.

## Delivery order

| Order | Milestone | Acceptance evidence |
| --- | --- | --- |
| 1 | Repair trust and preservation gaps | Direction errors cannot silently clear the relevant check; unsupported/unknown medium compatibility is surfaced honestly; custom mounts survive a bundle round trip. |
| 2 | Add a concept brief and linked requirements, assumptions, and review questions | The pilot's purpose and open questions persist, support undo, and travel with its editable export; links resolve to actual project items. |
| 3 | Export the first complete engineer review report | A reviewer can explain the intended system and identify the next engineering work from the packet. |
| 4 | Add lightweight function allocation and an option comparison | The pilot maps requirements to functions and parts, and records a reasoned alternative decision. |
| 5 | Improve reuse and review continuity | A reusable subsystem carries its relevant metadata; review comments and decisions remain attached across revisions. |

Keep each implementation milestone small enough to review. The brief and review export are the first coherent new product slice. Detailed design and an implementation plan should follow selection of the pilot and review of that slice.

Visual polish remains useful where it improves recognition and explanation. A broader catalog, full simulation, live supplier pricing, simultaneous editing, and more assistant providers should be evaluated against the pilot's observed needs before becoming commitments.

## Business hypothesis

The likely primary user is a mobility product lead or solutions engineer preparing an early review; the likely buyer is the team that repeatedly pays the cost of clarifying concepts. Both are hypotheses to test.

Potential durable value lies in reusable concept knowledge: domain-specific assembly patterns, evidence-linked interface data, and the team's history of requirements, alternatives, and reviews. Asset count and an AI chat panel alone do not establish that value.

Ask pilot users what they used last time, what the review cost them in effort or delay, who would approve a purchase, and whether the report belongs in their actual workflow. Pricing, market size, and revenue projections need evidence before we choose a business model.

## Scope and verification limits

This review inspected the current repository, design documents, roadmap, earlier project conversation, and two official product references. It ran two targeted probes against the current modules through Vite's server-side module loader, without changing application code or browser projects. Both probe outputs are recorded above.

It did not run a full test suite or production build, audit the deployed UI, test real AI responses, verify product datasheets comprehensively, or observe customers. Recommendations are separated from observed behavior. The two concrete defects remain open.

The README also contains older statements about schema version 2 and JSON-only transfer alongside newer version 3 and share/bundle instructions. Documentation should be reconciled with the current contracts as part of the preservation work.
