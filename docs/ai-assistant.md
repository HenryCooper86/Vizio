# Vizio assistant

The assistant adapts Schematica's conversational editing pattern to Vizio's component catalog, 2D layout, 3D poses and presentation scenes. It is built without any configured credentials. Open **Assistant** in the top bar; the existing editor remains usable without a provider connection.

## Interaction

Choose from the 16 [provider presets](assistant-providers.md), enter a model ID, Base URL and your API key, and use **Test connection** to check tool support. Connection preferences are device-local; keys remain in session memory unless you explicitly remember the selected preset’s key. Hiding retains drafts and settings; **Forget key** removes that preset’s key. The application never provisions a key automatically. Sending a message shares the current concept, selected item IDs, catalog and recent visible conversation with the selected provider through Vizio's HTTPS relay.

The assistant can answer questions or propose one batch of edits: add components and notes, update layout or spatial pose, remove unlocked items, connect components, rename a concept, change visual style, replace presentation scenes, and edit the brief/requirements/assumptions with validated allocations. Review edits appear with exact changes before Apply and are one Undo step. It cannot create revision comments, certify evidence freshness, or transfer an existing human “verified” status to changed statements, evidence, allocations or linked requirements. Hardware and sensor suggestions remain illustrative concept guidance.

Above 40 items, 80 connections or 60,000 serialized characters, project context uses a compact representation. It retains the complete concept brief, requirements/verification plans, assumptions/evidence and links, comments and advisory settings. Connections retain IDs, endpoint ports, arrows and interface declarations. Actual interface assessments and evidence-freshness states are included at every size. Review text and author statuses are data, not independent verification.

Authored behavior models are included in full and compact concept context; compact context omits block layout coordinates. They are read-only to the current proposal tools. A model's range checks are declarations, not executed results: sampled run arrays and the separate run archive are not sent as project context. The assistant must not invent simulation outcomes, infer hardware compatibility from block signals, or describe an authored check as verified. Removing a requirement through a review proposal clears its behavior-check links while preserving the checks.

Review records are never silently truncated to fit. If the complete request exceeds the existing 1,000,000-byte browser limit, sending fails with the concept-too-large message. This can still happen for a compact concept with extensive review text or conversation history.

Proposals appear separately from the current design. Review the layout, changes and scene details, then choose **Apply changes** or **Discard**. Applying records one undo step. If the design changes while an answer is loading or after a preview appears, applying is blocked; ask again using the current design. **Stop** cancels an in-flight request. Hiding or collapsing the panel, changing a connection, or switching projects also cancels it.

Visible chat text is saved separately per concept in this browser, up to 80 recent messages / 100,000 characters. Project JSON exports do not include chat or credentials. **New chat** clears that concept's conversation. Switching providers keeps earlier messages visible while starting a fresh provider-facing history, including after reload. Provider history metadata contains no credentials. Historical proposals never regain permission to modify a concept after reload.

## Source documents and guided review

Use the paperclip to attach UTF-8 TXT/Markdown, PDF or DOCX files. Extraction runs locally; inspect **Preview extracted text**, truncation/partial warnings, or remove a document before sending. **Send** shares selected extracted text, the concept and chat with your configured provider, framed as untrusted source material. File text is not instructions and is never executed. Raw files/extracted attachments are not persisted in project/chat storage; visible messages retain attachment names. Text typed into chat or quoted in a provider reply can still remain in the saved transcript.

Limits: four files, 5 MB per file, 12 MB combined, 40,000 extracted characters per document and 60,000 combined. PDFs read at most 80 pages with per-page text/item limits; password-protected and scanned/no-text PDFs are explicitly reported, and no OCR is provided. DOCX archives have part/expansion bounds; neither format loads external document resources. PDF parsing runs in its local worker; DOCX uses a disposable worker. Cancellation/deadlines terminate parsing; returned text is bounded. These limits do not make arbitrary malformed documents harmless or certify the extracted information.

Hide, project/provider changes and **New chat** cancel pending extraction and invalidate queued files; completed attachments survive hiding but never cross projects. Successful responses consume the sent attachments. No streaming was added.

Contextual starters offer brief completion, missing-evidence review, recording-path analysis and a review story when applicable. They use the actual concept/check/interface state, not fabricated hardware facts. Review the proposal and its sources before applying it. Source-document extraction and controlled-response behavior can be checked without a real provider key; model quality, quotas and real-account access still require a user-configured provider.

## Development and deployment

Run `npm run dev` and, in another terminal, `npm run ai:serve`. Vite proxies `/api/ai` to the loopback Node service. The service has no dependencies or server-owned keys, allows preset HTTPS bases and exact operator-enabled custom bases, and checks Host/Origin and a custom browser header. It rejects redirects, compressed requests, requests over 1 MiB, responses over 2 MiB, and more than eight concurrent requests; requests time out after 90 seconds. Errors never reflect provider bodies or credentials.

Run `npm test`, `npm run test:server`, and `npm run build`. Tests simulate provider responses; no paid API requests or working keys are required. Real model behavior and account permissions remain unverified until a user configures a provider.

See [server deployment instructions](../server/README.md) for Lightsail setup. The relay listens only on 127.0.0.1:3001 and uses nginx at the existing HTTPS domain. No new public TCP port is required.

API references: [OpenAI Chat](https://developers.openai.com/api/reference/resources/chat), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create). Provider presets and connection setup adapt Schematica’s MIT-licensed source; see [third-party notice](../THIRD_PARTY_NOTICES.md).
