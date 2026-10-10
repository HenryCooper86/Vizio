# Vizio assistant

The assistant adapts Schematica's conversational editing pattern to Vizio's component catalog, 2D layout, 3D poses and presentation scenes. It is built without any configured credentials. Open **Assistant** in the top bar; the existing editor remains usable without a provider connection.

## Interaction

Choose OpenAI, Anthropic, OpenRouter or DeepSeek and enter a tool-capable model ID and your own API key when ready. Settings and keys stay in panel memory and clear on close or reload. The application never provisions a key automatically. Sending a message shares the current concept, selected item IDs, catalog and recent visible conversation with the selected provider through Vizio's HTTPS relay.

The assistant can answer questions or propose one batch of edits: add components and notes, update layout or spatial pose, remove unlocked items, connect components, rename a concept, change visual style, and replace presentation scenes. Vehicle selection remains in the existing editor. Hardware and sensor suggestions are illustrative concept guidance.

Proposals appear separately from the current design. Review the layout, changes and scene details, then choose **Apply changes** or **Discard**. Applying records one undo step. If the design changes while an answer is loading or after a preview appears, applying is blocked; ask again using the current design. **Stop** cancels an in-flight request. Closing the panel or changing projects also cancels it.

Visible chat text is saved separately per concept in this browser, up to 80 recent messages / 100,000 characters. Project JSON exports do not include chat or credentials. **New chat** clears that concept's conversation. Historical proposals never regain permission to modify a concept after reload.

## Development and deployment

Run `npm run dev` and, in another terminal, `npm run ai:serve`. Vite proxies `/api/ai` to the loopback Node service. The service has no dependencies or server-owned keys, allows only four fixed provider endpoints, and checks Host/Origin and a custom browser header. It rejects redirects, compressed requests, requests over 1 MiB, responses over 2 MiB, and more than eight concurrent requests; requests time out after 90 seconds. Errors never reflect provider bodies or credentials.

Run `npm test`, `npm run test:server`, and `npm run build`. Tests simulate provider responses; no paid API requests or working keys are required. Real model behavior and account permissions remain unverified until a user configures a provider.

See [server deployment instructions](../server/README.md) for Lightsail setup. The relay listens only on 127.0.0.1:3001 and uses nginx at the existing HTTPS domain. No new public TCP port is required.

API references: [OpenAI Chat](https://developers.openai.com/api/reference/resources/chat), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create). This implementation follows Schematica's patterns; no Schematica source files are copied.
