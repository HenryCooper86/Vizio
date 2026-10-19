# Saved 3D presentations and named revisions

> Historical implementation scope. Scenes/revisions and subsequent assemblies/assistant workflows have shipped; original “later work” statements below describe this dated plan, not the current backlog. See the [roadmap](../roadmap.md) and [verification](../verification.md) for current delivery status.

## Outcome

Adapt the Schematica workflows reviewed with the user into Vizio: saved 3D views with captions and timing, repeatable playback/recording, and named recoverable project snapshots. Existing local projects and JSON imports remain readable. The user approved starting this implementation after the reuse assessment.

## Scope and design

- Add optional presentation scenes to schema v2. Each scene contains a stable ID, name, caption, duration, world-space camera position/target, explosion mode/amount, grid and orbit state. Cap at 30 scenes, captions at 500 characters and durations at 1–30 seconds. Scene edits are document commands and support Undo; playback state is temporary.
- Extend Present & record with scene capture, metadata editing, reorder/delete, update view, play/pause and record sequence. Play once and retain the final view. Captions are composited into video frames. Sequences longer than the recorder’s two-minute limit remain playable; explain the limit when recording is unavailable.
- Smoothly interpolate saved camera positions, targets and explosion values. Cancel stale transitions on manual interaction or another scene. Manual explosion/orbit/video controls continue to work.
- Store named project revisions in a separate IndexedDB store with bounded retention. Preview before restore. A restore first saves the current committed project as recovery, rejects stale asynchronous results, and then updates the same project in one undoable action. Report storage failure without losing the active concept.
- First release is 3D scenes; 2D stories, reusable assemblies, component schedules and assistant integration remain later work from the assessment.

## Implementation and verification

1. Root: types, input validation, undoable commands and synchronous editor restore guard; migration and stale-edit tests.
2. Independent revision work: transactional storage, preview/restore dialog, header integration and storage/UI tests.
3. Independent renderer work: view capture/transition API and caption compositing, including cancellation and resource tests.
4. Independent storyboard work: scene authoring/playback UI and recorder integration with lifecycle tests.
5. Integrate and inspect each change. Verify existing tests, production build, actual browser scene save/reload, playback/recorded captions, revision restore/recovery, and mobile layout.
6. Commit/push the finished release, deploy through the existing Lightsail script, check served build hashes and inspect the live controls.

## Compatibility and reuse

Use Schematica’s world-space view, immutable revision and transaction ideas with Vizio’s React/TypeScript/document model. Keep this implementation local to Vizio; do not couple deployment or storage to Schematica. No hardware specifications are transferred in this change. Existing model geometry and assets remain the source for exploded layers.
