# Vizio roadmap

## Planned: Schematica-style AI assistant

Requested by the user on 2026-10-10 for a later development phase. Keep this on the backlog when planning subsequent Vizio releases. Not implemented yet.

Build on the assistant patterns in Schematica, adapted to Vizio’s vehicle assets, 2D layouts, 3D placement and saved presentation scenes:

- Conversational help developing a concept and choosing assets from the catalog.
- Propose component layouts, connections and changes to an existing design.
- Generate or revise presentation scenes, captions and timing.
- Show proposed edits in an isolated preview; apply validated changes as one undoable action and reject stale previews.
- Retain conversation history and configurable model-provider settings, following Schematica’s approach.

Reference implementation: Schematica’s `src/ai/ops.js`, `src/ai/preview.js`, `src/ai/conversations.js`, provider adapters and assistant UI. Reuse patterns with Vizio-specific commands and validation. Provider credentials and deployment configuration will be settled during implementation.
