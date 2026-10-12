# Smart motorcycle helmet: Vizio reference concept

Date: October 12, 2026
Status: product brief and proposed review workflow; hardware choices and application implementation are still open.

## Confirmed purpose

Vizio's primary outcome is to help product teams turn a mobility idea into a concept an engineer can review. The user selected the smart motorcycle helmet as our first reference concept and selected this device outcome:

**Record ride footage that the rider can retrieve afterward.**

Vizio's existing 3D presentation-video recording captures the editor's scene. Recording footage on the proposed helmet requires camera hardware, processing, storage, firmware, user controls, and a retrieval path. These are separate functions.

The first success criterion for Vizio is whether it can explain that complete device concept, expose its unresolved decisions, and produce a useful engineering-review package. This brief does not establish a functioning physical recorder.

## Why the current template is insufficient

The current `helmet` template contains a motorcycle helmet, micro camera, compact radar, IMU, and compact LiPo battery. Its two connections supply illustrative 12 V power to the camera and radar. There is no compute component, data path, storage role, start/stop control, recording indicator, or footage-retrieval path. The voltage label is template metadata; it is not evidence that a selected battery and camera are electrically compatible.

For the selected recording purpose, radar and IMU are optional until linked to a requirement. Compute, storage, controls, and retrieval are essential functions even if a future product integrates several into one module.

Evidence: [current helmet template](../../src/model/templates.ts#L126), [connection medium vocabulary](../../src/assets/interactions.ts#L46). A fresh read-only invocation of `createTemplate('helmet')` confirmed its component and connection inventory on commit `d3c5d09`.

## The product story

Working scenario: a rider prepares the device before a ride, starts recording, receives a clear recording-state indication, stops recording, and retrieves a playable file afterward. This is a proposed operating scenario to refine with riders; the user has confirmed the recording/retrieval outcome, not these interaction details.

The product team must explain how the device moves through these states:

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Recording: Start capture
    Recording --> Finalizing: Stop capture
    Finalizing --> Stored: Finish file
    Stored --> Retrieved: Transfer footage
    Retrieved --> Ready
    Recording --> AttentionNeeded: Power or storage problem
    AttentionNeeded --> Ready: Defined recovery
```

The diagram describes intended behavior. It does not simulate recording or prove the recovery path works.

## The system we need to explain

| Function | Input and output | What must be represented in the concept |
| --- | --- | --- |
| Capture | Scene → image stream | Camera role, intended view, configuration and host interface. |
| Encode and manage recording | Image stream → video file | Compute role, firmware/software dependencies and file lifecycle. |
| Store | Video file → retained footage | Storage role, capacity assumption, retention/overwrite policy and failure behavior. |
| Control and indicate | User action → recording state and feedback | Start/stop method, state indication and response to errors. |
| Supply power | Energy source → device supply rails | Battery, regulation/management role, supply assumptions and component limits. |
| Retrieve | Stored footage → file on the rider's destination device | Transfer method, destination, user steps and a playable-file check. |
| Mount and package | Components → proposed physical arrangement | Host, placement, enclosure and unresolved mechanical constraints. |

A function may share hardware with another function. The representation should preserve the roles even when one integrated camera module supplies compute and storage. Links in this table are logical relationships until actual interfaces are documented.

No MCU, compute board, storage SKU, battery configuration, codec, or camera interface is selected by this brief. Existing catalog products can be evaluated as candidates; their presence in Vizio does not make them appropriate for this design.

## Three architecture approaches to compare

| Approach | Benefit to investigate | Questions it creates |
| --- | --- | --- |
| Self-contained recorder on the helmet | A concept with a direct capture-to-local-storage path | Can the intended packaging satisfy mass, size, thermal, power, mounting, and usability constraints? |
| Camera on the helmet, recorder on another host | Separation of camera placement from compute, storage, and battery placement | Which data/power link, connector arrangement, host location, and retrieval workflow can support it? |
| Development-board bench demonstrator | Makes capture, file handling, and retrieval observable before wearable packaging is decided | Which supported camera, board, software, and storage combination can demonstrate the required functions? Which facts remain untested when moving to a wearable arrangement? |

Recommendation for the first Vizio reference: explain a self-contained recorder using generic functional roles, and retain the separate-recorder arrangement as an explicit alternative. A bench demonstrator is a possible later validation activity. These are proposed design choices, not confirmed hardware decisions.

## Requirements and open decisions

| ID | Proposed requirement or decision | Evidence needed for review |
| --- | --- | --- |
| H-01 | The rider can record and later retrieve footage | Describe the capture-to-file-to-retrieval path; eventually demonstrate a playable recorded file. |
| H-02 | Recording state and start/stop behavior are understandable | Interaction description and a user walkthrough; the control method remains open. |
| H-03 | File finalization and error recovery are defined | Specify behavior for stopping, low power, and full storage; eventually test the selected implementation. |
| H-04 | Image quality, recording duration, and storage behavior meet the use case | Agree target values with the product team, then document capacity and power estimates with their sources. Targets are currently unknown. |
| H-05 | Every required function maps to hardware or a software role | A function allocation with no silently omitted storage, regulation, control, or retrieval role. |
| H-06 | Proposed connections distinguish known support from assumptions | Sources for endpoint interfaces and electrical limits; unknown values remain explicitly unknown. |
| H-07 | Physical placement has a reviewable rationale | Annotated views and open questions about packaging, mounting, mass, heat, intended view, and user interaction. |
| H-08 | The chosen retrieval method fits the rider's workflow | Compare wired transfer, removable media, or wireless transfer as appropriate; select based on the actual destination and hardware. |

These are draft requirements for discussion. They are not numerical engineering specifications. H-01 is grounded in the user's selected outcome; the remaining requirements propose how to make that outcome reviewable.

## The Vizio workflow to prove

1. **Write the brief.** Capture the user, recording/retrieval outcome, scenario, constraints, and the decision requested from the engineer.
2. **Describe the functions.** Keep the function list beside the visual layout and link roles to components. Use explicit unallocated roles where catalog support is missing.
3. **Arrange and connect.** Create 2D/3D views and declare logical connections, intended mediums, and evidence status. Preserve free editing when facts are incomplete.
4. **Review unknowns and alternatives.** Compare self-contained and separate-recorder options, with assumptions and owners for unresolved questions.
5. **Export the review.** Produce a single report with the brief, functions, requirements, visual views, parts, wiring, assumptions, unresolved findings, and the review decision requested.
6. **Record the review outcome.** Preserve the decision and next investigation against the relevant concept revision.

The first coherent new application slice is a concept brief plus linked requirements/assumptions/questions and a review-report export. Function allocation and option comparison can initially be expressed through the reference brief, then receive dedicated application support in a subsequent slice.

The two defects in the [project review](2026-10-12-vizio-product-review.md#4-the-checks-can-produce-false-confidence) remain prerequisites for dependable advisory and custom-platform handoff behavior.

## Proposed acceptance criteria for that first slice

- A team can enter the confirmed outcome, scenario, constraints, and engineering-review question into the concept.
- Each requirement, assumption, and open question can refer to existing items or connections; removed objects do not leave unexplained dangling references.
- Edits participate in undo and autosave, and the new information survives JSON, share-link, and bundle transfer. Existing projects still open.
- The export draws from the current concept and identifies its revision/state, advisory settings, missing information, and unresolved questions.
- An engineer receiving the report can explain the intended recording and retrieval path and identify the next work without the concept author supplying essential missing context.

These are proposed acceptance criteria; implementation design and backward-compatibility details still need review.

## What to resolve next

The highest-value next decisions are the intended footage use, destination device and retrieval method, target recording duration/quality, and whether the first physical demonstration should be a bench recorder or a wearable assembly. Collect those facts before selecting SKUs or assigning numerical limits.

The next product-design discussion can use this brief to choose the smallest Vizio application changes that make the concept independently reviewable.
