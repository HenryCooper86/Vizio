# Helmet concept review

The user requested implementation on October 12, 2026: fix wiring checks and custom-platform bundle transfer first, then build a concept brief, linked requirements and assumptions, and an engineering review report. The selected reference concept records ride footage for later retrieval.

## Scope

Keep the existing editor, history, storage and exports. Incorrect wiring remains editable and produces advisories. Existing version 1–3 documents continue opening. Review metadata is optional within the current version 3 document, following existing optional presentation/advisory extensions. Older builds cannot read the new metadata; use the updated application when transferring it.

## Wiring and bundles

Assess source/target direction independently. Only plausible outgoing data links clear a sensor-output omission; only plausible incoming supply links clear a power omission. Declared port mediums expose known mismatches; generic endpoint capabilities produce an explicit unknown finding. Source-side outgoing power domains do not count as received feeds. Checks remain advisory and honor existing packs.

Parse and validate bundled mount definitions before the project. Use the bundle's definitions for validation and derived placement, independent of the destination device registry. Preserve mounts through model restoration and publish restored metadata to the registry before saving the imported project. Reject malformed mount definitions without mutating device metadata.

## Concept review data

An optional `review` block contains a brief, requirements, and assumptions. The brief stores target user, problem, outcome, operating scenario, constraints, and engineering-review question. Requirements store an identity, statement, verification plan, and item/connection links. Assumptions store an identity, statement, evidence status (unknown/assumed/documented/verified), evidence text, and item/connection/requirement links. Evidence text records provenance; a status is a user declaration, not automatic certification.

Require bounded text and collections, unique identities and resolving references. Deleting an object or connection removes affected links while retaining the requirement/assumption statement; Undo restores the deletion and links together. Deleting a requirement removes its links from assumptions. Stale dialog state must not overwrite changes on project switching.

## Interface and helmet reference

Add Concept brief in the top bar. Use a scrolling dialog with brief fields, editable requirement and assumption cards, accessible link selectors, add/remove controls, and review-report preview/export. Text fields commit on blur or Enter and cancel on Escape; multi-line fields commit on blur. Each committed edit is one undo action; drafts are not mistaken for saved changes.

Seed newly created motorcycle-helmet templates with the confirmed recording outcome, proposed operating scenario, requirements and unknown assumptions. Keep the current camera, radar, IMU and battery for compatibility, explaining optional sensors and the missing recorder/storage/control functions through linked requirements rather than silently declaring a selected physical design. Existing saved helmet projects are untouched.

## Review report

Provide a readable HTML preview plus a standalone HTML download including the current 2D concept drawing and a Markdown download. Generate all content from the current document. Include document identity/update time, brief, requirements and verification plans, assumptions/evidence, resolved link names, components, mounts, wiring and port names, advisory settings and findings, and unallocated functions/open questions. Encode user text safely; downloaded reports have no scripts or remote dependencies. Printing the HTML supports PDF through the browser. This is a review packet, not engineering certification.

## Acceptance

Regression tests reproduce the input-to-input power, incompatible medium, incoming sensor link, mixed outgoing domains, and portable custom mounts defects. Validate malformed bundles and destination-registry independence. Test metadata round trips through repository, JSON/share/bundle, deletion cleanup and Undo, invalid/stale edits, hostile report text, disabled check packs, and live UI edits/report updates. Run the full frontend suite, relay suite, TypeScript/production build, and browser verification of the helmet workflow and narrow-screen dialog.
