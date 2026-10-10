# Vizio roadmap

## Planned: interactive prototyping — mounts and hardware wiring

Designed on 2026-10-10 after user review: assets must interact, adding a camera to a helmet must offer position choices, and connections must state how components are wired and to what hardware. See the [design](superpowers/specs/2026-10-10-vizio-prototyping-design.md) and [implementation plan](superpowers/plans/2026-10-10-vizio-prototyping.md).

- Guided mounting: catalog-declared mount points on vehicles, helmets, and future hardware, with a chooser, ghost previews, platform-following items, and detach.
- Hardware-typed connections: power/data/control/wireless/mechanical kinds with curated mediums (CAN, Ethernet, MIPI CSI-2, GMSL2, 12 V DC, …) and optional component ports.
- Advisory prototype checks and a copyable/downloadable wiring summary; schema version 3 with v1/v2 read support.

## Built: Schematica-style AI assistant

Implemented on 2026-10-10 with provider configuration intentionally left empty, as requested. See [assistant guide](ai-assistant.md).

- Conversational concept help using Vizio's catalog and current project context.
- Validated proposals for component layouts, 3D poses, connections, notes, style and saved presentation scenes.
- Isolated preview, explicit Apply/Discard, one-step Undo and stale-preview rejection.
- Per-concept conversation history and configurable OpenAI, Anthropic, OpenRouter and DeepSeek providers.
- Browser-session credentials and a fixed-endpoint HTTPS relay; no shared server key.

Follow-up: configure a provider when ready and verify real model responses against representative automotive, helmet and drone concepts. Broader provider coverage, streaming answers and multiple named conversations can follow that validation.
