# Floating workspace panels and assistant provider settings

Date: 2026-10-12

Status: proposed design for review; product implementation has not started.

## Outcome and agreed direction

Give the canvas more room without losing access to its tools. Separate the three right-side sections marked in the supplied screenshot into independent panels: Properties, Prototype checks, and On the canvas. Make the asset library and assistant independently hideable too.

The user selected **draggable and resizable** floating panels and asked to reuse Schematica's assistant provider setup. Preserve Vizio's current studio style and Lucide icon family.

Success means a user can arrange, resize, collapse, hide, and reopen a panel without changing the concept; work in a clear canvas; and configure the additional providers through a working frontend and relay.

## Source and baseline

- Vizio baseline: `75de60ea6d185b0898615543b9c4df63b44ea572`.
- Schematica source: `3fe606b3d398d935cca6b4c10fa064bce32a424b`. Its local checkout and GitHub `main` matched when inspected.
- References: [provider settings](https://github.com/HenryCooper86/Schematica/blob/3fe606b3d398d935cca6b4c10fa064bce32a424b/src/ai/settings.js), [settings UI](https://github.com/HenryCooper86/Schematica/blob/3fe606b3d398d935cca6b4c10fa064bce32a424b/src/ui/assistant-ui.js), [provider guide](https://github.com/HenryCooper86/Schematica/blob/3fe606b3d398d935cca6b4c10fa064bce32a424b/docs/assistant-providers.md).
- Schematica is MIT licensed. Preserve its copyright and permission notice with any substantial copied source.

Currently, `Inspector` contains Properties, `ChecksPanel`, and `ItemList` inside one sidebar. The library and properties occupy fixed desktop columns and become drawers on smaller screens. The assistant is a separate fixed panel. Hiding panels is therefore inconsistent across desktop and mobile.

Vizio currently exposes four provider IDs with fixed relay endpoints. Schematica separates provider presets from wire-format adapters, supports configurable connections, and has model suggestions, discovery, and connection tests. Adding dropdown entries alone would leave Vizio's relay rejecting the new providers.

## Workspace composition

Use a full-width canvas workspace with a floating-panel layer above it. The canvas retains its current 2D/3D editing behavior and coordinate system.

| Panel | Default desktop placement | Content |
| --- | --- | --- |
| Asset library | Left, tall | Existing component, vehicle, and custom-model library |
| Properties | Upper right | Selected item, connection, or multi-selection properties |
| Prototype checks | Middle right | Findings, advisory packs, and thresholds |
| On the canvas | Lower right | Items and connections, selection and lock indicators |
| Assistant | Right when opened | Conversation, settings, composer, and proposed edits |

The four core panels initially remain visible on desktop, with gaps around their cards. The assistant starts hidden. Default right-side heights adapt to the workspace height, and content scrolls within each panel.

Opening the assistant brings it forward without permanently hiding the other panels. The user can move it aside. Clicking any panel brings that panel forward. Panel stacking remains below application dialogs and above the drawing.

`Inspector` becomes the properties content only. Checks and item listing render through their own panel hosts. The data and actions remain connected to the same editor.

## Shared panel behavior

Each panel uses a common frame with a title, Lucide icon, drag handle, collapse control, hide control, and resize handle.

- Drag from the title bar; controls and text fields do not initiate dragging.
- Resize using the corner handle. Each panel has a usable minimum size and remains within the current workspace bounds.
- Collapse retains the title bar and restores the previous expanded size.
- Hide removes the panel from the view and keyboard order. It does not delete content or alter the project.
- Reopen through **Panels** in the header, or within **Studio tools** on compact screens.
- **Reset panel layout** restores default positions and sizes and reopens the four core panels. Assistant visibility remains as chosen.
- Selection updates Properties and On the canvas without forcing a user-hidden panel open.
- Moving and resizing a panel leave canvas zoom and the concept unchanged. These actions do not create Undo entries.

Drag and resize handles are keyboard operable, with instructions available to assistive technology. Arrow keys adjust the focused handle's position or dimensions; Escape cancels an active adjustment. Handle events must not reach the editor's item-nudge shortcuts.

During a panel move or resize, pointer capture keeps the interaction stable. Interrupted gestures restore or commit one coherent panel rectangle, never leave a captured pointer or partially hidden control behind.

## Visibility and persistence

Store layout preferences separately from the project in a versioned device-local workspace preference record. Persist panel visibility, expanded rectangles, and collapsed state. Never include panel geometry in concept JSON, bundles, shared links, revisions, or engineering reports.

Malformed, obsolete, blocked, or full preference storage falls back to a usable in-memory layout. Restored rectangles are bounded to the viewport, keeping their headers and hide controls reachable. Desktop preferred rectangles are retained when a temporary smaller viewport requires a constrained layout.

On small screens, use one active bounded panel at a time with the same hide/reopen controls, rather than displaying four large cards over a narrow canvas. Its content scrolls and its controls remain reachable. Desktop visibility and layout preferences are preserved when switching between sizes.

## Other workspace bars and focus mode

Panel controls also expose hide/show choices for canvas tools, view controls, and the status bar. Existing 3D presentation/storyboard controls participate in canvas-control visibility without changing their underlying playback or scene state.

**Focus canvas** temporarily hides floating panels and workspace chrome, including the main header. A clearly visible **Restore workspace** button remains on the canvas, with keyboard access. Restoring returns the previous visibility choices, not a different layout. Focus mode does not persist across reloads.

Brief, engineering review, project management, and revision dialogs remain dialogs. They are not converted into draggable utility panels.

## Assistant settings to adapt from Schematica

Port the provider and connection experience into Vizio's React assistant. Keep Vizio's project context, catalog, proposal preview, Apply/Discard flow, stale-project guard, and Undo behavior.

| Preset | Adapter |
| --- | --- |
| Anthropic | Anthropic Messages |
| OpenAI-compatible | Chat Completions |
| OpenRouter | Chat Completions |
| Z.AI (GLM) | Chat Completions |
| Kimi (Moonshot) | Chat Completions |
| DeepSeek | Chat Completions |
| BigModel (GLM API) | Chat Completions |
| BigModel Coding Plan | Chat Completions |
| Z.AI Coding Plan | Chat Completions |
| Kimi Code | Chat Completions |
| MiniMax API | Chat Completions |
| MiniMax Token Plan / M Plan | Chat Completions |
| Qwen (DashScope) | Chat Completions |
| Google Gemini | Chat Completions |
| Groq | Chat Completions |
| Mistral AI | Chat Completions |

The OpenAI-compatible preset supports operator-enabled compatible endpoints, including Ollama Cloud. Provider presets retain separate credential slots, including regular-API and subscription presets that share a hostname.

Settings include:

- Provider, model ID with suggestions, and Base URL with regional alternatives.
- **List models** where supported, while always allowing a manually entered model ID.
- **Test connection** to check connectivity and whether the selected model can call tools. A text-only result remains distinct from tool support; it must not be labeled ready to edit.
- **Save connection**, **Forget key**, and opt-in **Remember the key on this device**.
- An honest setup/untested/ready/text-only state and clear provider-specific errors.

Suggested model IDs are hints, not guarantees of account access. Discovery and a user-triggered connection test resolve actual availability. Check current official API documentation when implementing the adapters and routes.

Changing provider, model, URL, or key invalidates the previous test result. Late test/model-list responses may only update the exact connection snapshot that started them. Switching providers cancels the previous request and starts a fresh model-facing history boundary; the visible transcript can remain available.

Coding-plan presets keep their actual endpoints and explanatory access requirements. They do not imply subscription eligibility or silently fall back to a different billing route. Vizio identifies itself as Vizio.

## Assistant lifecycle and credentials

Hiding the assistant retains its draft, transcript, and connection state. It cancels any in-flight provider request and removes focus from hidden controls. Reopening continues the same project conversation.

Move connection state out of the visible panel's mount lifetime. Keys remain in memory for the current browser session by default. Remembering is explicitly opt-in and scoped to the active preset. Forgetting a key removes its stored and in-memory slot and invalidates its connected state.

Update the current UI promise that keys clear when the panel closes: hiding a panel is different from forgetting a connection. Keys never enter project data, chat archives, report exports, bundles, or layout preferences. The connection UI explains where keys are retained and how to forget them.

Project changes cancel obsolete requests and discard obsolete proposals. Project conversation state remains separate from device-level provider configuration. Visible chat archives contain plain user/assistant content and safe connection metadata, never credentials or raw provider reasoning/signatures.

## Provider registry and relay

Use one shared provider registry for frontend presets and server route metadata. Keep the two response adapters explicit instead of making provider-specific conditionals throughout the assistant.

Extend the same-origin relay to support the approved Base URLs, regional variants, Chat Completions, Anthropic Messages, and supported model-list routes. Custom endpoints require exact server-operator configuration. Do not reuse Schematica's deployed worker URL or rely on unrestricted client-supplied targets.

Preserve the existing origin/host checks, request and response limits, cancellation, timeouts, sanitized errors, and credential handling. Reject redirects and unsupported target paths. Provider authentication, quota, and policy errors remain associated with the chosen connection.

Test connection uses a small dedicated tool probe; it must not send a full concept or create a concept edit. Model discovery returns bounded model IDs suitable for the model field. Neither runs automatically without a user action.

## Implementation sequence

1. Extract Properties, Checks, and On the canvas into independent panel hosts; add shared panel state and frame behavior.
2. Integrate the library and assistant with visibility controls, responsive behavior, preferences, and focus mode.
3. Adapt Schematica's provider registry and settings state, model discovery, and connection testing; extend relay routes and UI together.
4. Verify editing, provider routing, panel interactions, exports, Undo, and responsive behavior; review the final patch before integration.

The detailed implementation plan follows approval of this design.

## Verification and acceptance

- Independently hide/reopen every panel; drag, resize, collapse, restore, and reset layouts.
- Open Properties, Checks, On the canvas, and Assistant together; confirm stacking and pointer access.
- Verify mouse, touch, keyboard, interrupted gestures, and focus restoration without moving/deleting concept items.
- Verify small, tablet, and desktop viewports; panel headers stay reachable after resize and preference restoration.
- Hide all chrome and restore the previous workspace. Check 2D/3D editing and presentation controls afterward.
- Hide/reopen Assistant without losing its draft or connection; ensure hidden requests cancel and old proposals remain guarded.
- Exercise provider switching, regional URLs, separate key slots, opt-in remember/forget, blocked storage, stale async results, and manual model IDs.
- Test each preset's relay route and adapter using controlled provider responses, including authentication, quota, unsupported tools, invalid responses, cancellation, and timeouts.
- Run frontend tests, relay tests, and the production build. Real provider-account access remains verified by the user's own Test connection action; automated fixtures do not establish live account eligibility.
- Preserve bundle imports/exports, reports, project persistence, revisions, and Undo. Keep commits under the user's configured identity with no attribution or co-author trailers.

## Scope boundaries

This ports Schematica's provider/connection experience, not its entire board editor, agent tool set, research/document ingestion, or project-account backend. Those systems operate on a different model. This change keeps Vizio's current concept assistant and adds the requested provider access and workspace flexibility.
