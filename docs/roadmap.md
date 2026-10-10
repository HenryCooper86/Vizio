# Vizio roadmap

## Built: Schematica-style AI assistant

Implemented on 2026-10-10 with provider configuration intentionally left empty, as requested. See [assistant guide](ai-assistant.md).

- Conversational concept help using Vizio's catalog and current project context.
- Validated proposals for component layouts, 3D poses, connections, notes, style and saved presentation scenes.
- Isolated preview, explicit Apply/Discard, one-step Undo and stale-preview rejection.
- Per-concept conversation history and configurable OpenAI, Anthropic, OpenRouter and DeepSeek providers.
- Browser-session credentials and a fixed-endpoint HTTPS relay; no shared server key.

Follow-up: configure a provider when ready and verify real model responses against representative automotive, helmet and drone concepts. Broader provider coverage, streaming answers and multiple named conversations can follow that validation.
