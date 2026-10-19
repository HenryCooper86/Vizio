# Floating Panels and Provider Settings Implementation Plan

> Historical implementation plan: these original checkboxes were not maintained as a delivery ledger and are not the current backlog. See the [roadmap](../../roadmap.md) and [verification](../../verification.md) for shipped scope, selected local additions and exercised checks.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Deliver independently draggable, resizable, hideable workspace panels and Schematica's provider/connection setup in Vizio.

**Architecture:** A workspace controller owns device-local panel preferences, temporary focus mode, and responsive visibility. Shared panel frames host the existing editor content. A shared provider registry and connection store feed two explicit response adapters and the same-origin relay, preserving Vizio's proposal and Undo contracts.

**Tech Stack:** Existing React, TypeScript, Vite, Zod, Lucide, Node HTTP relay, Vitest, Testing Library, and Node tests. No additional runtime library is required.

**Spec:** [Approved design](../specs/2026-10-12-floating-panels-provider-settings-design.md)

## Global constraints

- Preserve Vizio's current studio style and Lucide icon family.
- Moving and resizing a panel leave canvas zoom and the concept unchanged. These actions do not create Undo entries.
- Never include panel geometry in concept JSON, bundles, shared links, revisions, or engineering reports.
- Keys never enter project data, chat archives, report exports, bundles, or layout preferences.
- Suggested model IDs are hints, not guarantees of account access.
- Coding-plan presets keep their actual endpoints and explanatory access requirements.
- Vizio identifies itself as Vizio.
- Keep commits under the user's configured identity with no attribution or co-author trailers.
- Preserve Schematica's MIT copyright and permission notice with substantial copied source.
- This ports provider/connection setup; Vizio's concept proposal engine remains authoritative.

## Review focus

1. Stored off-screen or malformed panel rectangles must recover to reachable controls; Task 1 owns these tests.
2. Pointer cancellation and panel arrow keys must not leave a gesture active or move a concept item; Tasks 2–3 own these tests.
3. Hiding Assistant during a pending request must retain the draft/connection and reject late results; Task 4 owns these tests.
4. A changed provider/key/URL must not receive an old discovery or probe result, or another preset's credential; Tasks 6–7 own these tests.
5. Custom/redirected targets and model-list failures must not bypass relay limits or disclose keys; Task 5 owns these tests.

## File structure

| Files | Responsibility |
| --- | --- |
| `src/workspace/panels.ts`, `panels.test.ts` | Panel IDs, defaults, finite rectangle validation, viewport bounds, preference serialization |
| `src/workspace/useWorkspace.ts` | UI state, preference persistence, focus mode, compact active panel, bring-to-front |
| `src/components/FloatingPanel.tsx`, `FloatingPanel.test.tsx` | Shared accessible drag/resize/collapse/hide frame |
| `src/components/PanelsMenu.tsx`, `workspace-panels.css` | Visibility/reset/focus controls and floating-panel presentation |
| `src/components/WorkspacePanels.tsx` | Library, Properties, Checks, and item-list composition |
| `src/App.tsx`, `Inspector.tsx`, `Library.tsx`, `ChecksPanel.tsx`, `ItemList.tsx` | Connect existing editor content to panel hosts |
| `src/canvas/Canvas.tsx`, `src/spatial/SpatialCanvas.tsx` | Explicit canvas/view chrome visibility without destroying editing or playback state |
| `src/components/AssistantPanel.tsx`, `src/ai/assistant.css` | Assistant visibility lifecycle, embedded presentation, settings integration |
| `src/components/AssistantSettings.tsx`, `AssistantSettings.test.tsx` | Focused provider/connection form and asynchronous UI state |
| `shared/assistant-providers.js`, `assistant-providers.d.ts` | One provider registry consumed by frontend and Node |
| `src/ai/settings.ts`, `settings.test.ts` | Nonsecret connection preferences, in-memory key slots, opt-in remember/forget, test state |
| `src/ai/providerApi.ts`, `providerApi.test.ts`, `client.ts` | Common bounded relay transport, discovery/probe, protocol-specific request/response handling |
| `src/ai/conversations.ts`, `conversations.test.ts` | Preserve sanitized transcripts and provider-history boundaries |
| `server/index.js`, `server/relay.test.js` | Approved targets/methods, model discovery, request limits and errors |
| `THIRD_PARTY_NOTICES.md`, `docs/assistant-providers.md`, `README.md` | Source notice and user/operator instructions |

## Task 1: Panel geometry and device preferences

**Interfaces produced:**

```ts
export type PanelId = 'library' | 'properties' | 'checks' | 'items' | 'assistant';
export type PanelRect = { x: number; y: number; width: number; height: number };
export type Bounds = { width: number; height: number };
export type Chrome = { tools: boolean; views: boolean; statusBar: boolean };
export type PanelPrefs = { visible: boolean; collapsed: boolean; rect: PanelRect };
export type WorkspacePrefs = {
  version: 1; panels: Record<PanelId, PanelPrefs>; chrome: Chrome;
};
export function defaultWorkspace(bounds: Bounds): WorkspacePrefs;
export function clampPanelRect(rect: PanelRect, bounds: Bounds): PanelRect;
export function readWorkspace(storage: Storage | null, bounds: Bounds): WorkspacePrefs;
export function saveWorkspace(storage: Storage | null, prefs: WorkspacePrefs): boolean;
```

- [ ] Add hand-derived geometry tests before implementation. Include an oversized rectangle, negative positions, a viewport smaller than normal minimum sizes, nonfinite input, and the normal case below.

```ts
expect(clampPanelRect({x:700,y:400,width:280,height:300}, {width:800,height:600}))
  .toEqual({x:508,y:288,width:280,height:300});
```

- [ ] Run `npm test -- src/workspace/panels.test.ts`; confirm failures identify missing behavior.
- [ ] Implement a 12 px workspace inset and usable minima of 240 × 160 px, reduced when the viewport cannot fit them. Use Zod to validate known fields, finite geometry, and version 1. Defaults place the library left and three right panels in a stack that fits the height; assistant starts hidden.
- [ ] Read/write only `vizio.workspace.panels.v1`. Invalid versions/JSON and blocked storage fall back to defaults or in-memory state. Do not persist a clamped rectangle merely because the viewport shrank.
- [ ] Test that preference serialization strips unknown fields and cannot alter a `Project`; run the focused tests, then commit this independently testable unit.

## Task 2: Shared floating frame and workspace controller

**Consumes:** Task 1's types and functions.

**Interfaces produced:**

```ts
type FloatingPanelProps = {
  id: PanelId; title: string; icon: ReactNode; rect: PanelRect; bounds: Bounds;
  visible: boolean; collapsed: boolean; zIndex: number; children: ReactNode;
  onRectChange(rect: PanelRect): void; onCollapse(): void; onHide(): void;
  onBringForward(): void;
};
type WorkspaceController = {
  prefs: WorkspacePrefs; focus: boolean; compact: boolean; bounds: Bounds;
  isVisible(id: PanelId): boolean; rect(id: PanelId): PanelRect; zIndex(id: PanelId): number;
  show(id: PanelId): void; hide(id: PanelId): void; toggle(id: PanelId): void;
  setRect(id: PanelId, rect: PanelRect): void; collapse(id: PanelId): void;
  bringForward(id: PanelId): void; reset(): void; setFocus(value: boolean): void;
  setChrome(key: keyof Chrome, visible: boolean): void;
};
export function useWorkspace(bounds: Bounds, compact: boolean): WorkspaceController;
```

- [ ] Add interaction tests for title dragging, control clicks that do not drag, resize minima, collapse/expand restoration, hide callbacks, and keyboard movement. Render real state in the test harness, then assert the resulting rectangle.
- [ ] Add a pointer-cancellation test: start dragging, move, cancel; assert the original rectangle is restored and the next drag works.
- [ ] Run `npm test -- src/components/FloatingPanel.test.tsx` and observe failures.
- [ ] Implement the frame using pointer capture and a saved gesture-start rectangle. Commit one rectangle on pointer-up; restore it on cancellation. Clamp display bounds. Keep expanded size when collapsed and hide the resize handle while collapsed.

```ts
function handleMoveKey(event: React.KeyboardEvent) {
  const delta = {ArrowLeft:[-16,0], ArrowRight:[16,0], ArrowUp:[0,-16], ArrowDown:[0,16]}[event.key];
  if (!delta) return;
  event.preventDefault(); event.stopPropagation();
  onRectChange(clampPanelRect({...rect, x:rect.x+delta[0], y:rect.y+delta[1]}, bounds));
}
```

- [ ] Provide separate focusable move and resize handles with descriptive keyboard instructions. Stop panel adjustment keys before editor shortcuts. Resize-handle arrows adjust dimensions by 16 px using the same bounds function.
- [ ] Implement `useWorkspace` with separate temporary focus/stacking/compact-active state and persistent preferences. Compact mode renders at most one active panel; switching viewport alone does not overwrite desktop choices.
- [ ] Test controller reset, hide/reopen, front order, focus restoration, and preference-storage failure. Run focused tests and commit.

## Task 3: Independent core panels, chrome visibility, and focus mode

**Consumes:** `WorkspaceController`, `FloatingPanel`, existing `Editor` and library callbacks.

**Interfaces produced:**

```ts
type CanvasChrome = Pick<Chrome, 'tools' | 'views'>;
// Canvas and SpatialCanvas accept chrome?: CanvasChrome (defaults both true).
// Inspector accepts embedded?: boolean; embedded mode renders properties only.
// Library accepts embedded?: boolean; embedded mode delegates its header to the frame.
// WorkspacePanels accepts workspace, editor, mode and the existing Library action props.
```

- [ ] Write a full-App regression test that hides Properties, selects an item, and confirms the panel stays hidden while selection changes. Reopen it and verify the selected item's fields are current.
- [ ] Test that closing Checks does not disable packs or change report findings, and that moving a panel does not create an editor Undo entry.
- [ ] Run the failing integration tests before changing composition.
- [ ] Replace fixed sidebar columns with a full-width canvas and sibling panel layer. Extract Checks and ItemList from Inspector. Avoid duplicate headers in embedded content; preserve standalone component defaults for existing tests.
- [ ] Implement `PanelsMenu` with labeled controls for all five panels, canvas tools, view controls, status bar, reset layout, and focus mode. Put its compact controls in Studio tools so the 320 px header continues to fit.
- [ ] Hide chrome using explicit `hidden`/visibility props while keeping playback and editor state alive. The focus-mode Restore workspace control remains focusable and above the canvas even while the header is hidden.
- [ ] Test the 2D/3D switch and restore path with real App components. Browser-check desktop stacking, compact single-panel access, open dialogs, resize, and keyboard focus. Commit the working panel interface.

## Task 4: Assistant visibility without lost drafts or connections

**Consumes:** Panel controller and Vizio's existing AssistantPanel/proposal flow.

**Interfaces produced:** `AssistantPanel` gains `visible?: boolean` and `embedded?: boolean`; defaults preserve standalone usage. The App keeps the assistant mounted after its first opening, keyed by project, while the panel frame controls visibility.

- [ ] Extend AssistantPanel tests with a deferred request, draft, and configured key. Hide it, resolve the old request, reopen it; assert cancellation, no late reply/proposal, and preserved draft/model/key.
- [ ] Verify changing project still cancels the old request and never applies its proposal to the new project.
- [ ] Run the failing tests, then separate hide from credential forgetting. Visibility effects cancel requests and manage focus; ordinary hiding does not clear settings. Project transitions reset conversation/proposal state as before.

```ts
useEffect(() => {
  if (!visible) {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  }
}, [visible]);
```

- [ ] Retain request-generation guards for promises that ignore AbortSignal. Reopening focuses the composer or setup controls; hiding returns focus to a connected opener. Update privacy copy to match the new memory lifetime.
- [ ] Run `npm test -- src/components/AssistantPanel.test.tsx src/components/StudioChrome.test.tsx src/components/ConceptReview.test.tsx`, browser-check the floating assistant, and commit.

## Task 5: Shared provider registry and approved relay routes

**Interfaces produced:**

```ts
export type ProviderSpec = {
  id: string; name: string; adapter: 'openai' | 'anthropic'; baseUrl: string;
  baseUrls: readonly string[]; models: readonly string[]; modelList: boolean;
  help: string; docsUrl: string; requestOptions?: { reasoning_split: boolean };
};
export const PROVIDERS: readonly ProviderSpec[];
export function providerById(id: string): ProviderSpec | undefined;
```

- [ ] Adapt all 16 approved presets from the pinned Schematica source into `shared/assistant-providers.js`, with matching declarations. Check each provider's current official API documentation before retaining endpoint or suggested-model assumptions. Keep subscription presets separate and preserve regional alternatives.
- [ ] Write relay tests with a controlled fetch implementation for each preset's explicit expected endpoint and auth headers, plus GET model discovery. Tests assert actual forwarded requests, not registry enumeration alone.
- [ ] Add failures for a hostile hostname suffix, userinfo/query/fragment URL, unsupported path/method, unknown provider, redirect, oversized body/response, timeout, and model-list auth/quota failure.
- [ ] Run `npm run test:server` to observe the routing failures, then implement registry-backed route resolution. Use `x-vizio-provider` and `x-vizio-base-url`; the server derives `/chat/completions`, `/messages`, or `/models` itself.
- [ ] Add exact custom bases through operator `AI_BASE_URLS`. Preserve origin/host/client checks and bounded response reads. Never forward to an unapproved target or replay a request through a different billing endpoint.
- [ ] Keep the existing generic sanitized errors and cancellation. Add Schematica's MIT notice to `THIRD_PARTY_NOTICES.md`. Run server tests and commit registry/relay support.

## Task 6: Connection store, model discovery, and tool probe

**Consumes:** Shared registry and relay contract.

**Interfaces produced:**

```ts
export type Connection = { provider: string; model: string; baseUrl: string; tools: boolean | null };
export type RequestSettings = Connection & { apiKey: string };
export function listModels(settings: RequestSettings, signal: AbortSignal): Promise<string[]>;
export function testConnection(settings: RequestSettings, signal: AbortSignal): Promise<{tools: boolean}>;
export function createSettings(storage: Storage | null): {
  get(): Connection; set(patch: Partial<Connection>): void;
  getKey(): string; setKey(key: string, remember: boolean): void; forgetKey(): void;
  remembersKey(): boolean;
  subscribe(listener: () => void): () => void;
  snapshot(): { connection: Connection; key: string; remember: boolean };
};
```

- [ ] Write settings tests for independent regular/subscription key slots, default no-storage keys, explicit remember/forget, blocked storage, invalid stored values, and invalidating tools when a connection changes.
- [ ] Write discovery/probe tests using literal OpenAI and Anthropic responses. Include empty/duplicate/oversized model lists, text-only probe answers, authentication failure, unsupported stop reasons, cancellation, and redirected responses.
- [ ] Run `npm test -- src/ai/settings.test.ts src/ai/providerApi.test.ts` and observe failures.
- [ ] Implement validated nonsecret preferences and in-memory credential slots. Persist keys only for the selected preset after explicit remember; forgetting removes memory and storage. Expose a plain request snapshot rather than serializing the store.
- [ ] Implement a bounded common relay transport. Discovery returns at most 1000 unique model IDs, each at most 200 characters. The probe sends only a small `ping` tool request, with no project context or editable operations.

```ts
const probeTool = {
  name: 'ping', description: 'Reply with pong.',
  input_schema: { type:'object', properties:{}, additionalProperties:false },
};
// OpenAI wraps this schema in tools[].function.parameters; Anthropic uses input_schema.
// Only a completed response with a correctly named tool call earns tools:true.
```

- [ ] Keep `snapshot()` stable until a store change and notify subscribers on connection/key changes; React consumers use `useSyncExternalStore`. Update `requestAssistant` to accept `RequestSettings`, select adapter from the registry, include provider request options, and omit tools when the tested capability is false. Keep the existing edit decoder, redaction, and history/context bounds. Retain the exported `Settings` name as an alias and update existing test fixtures with explicit Base URL/tools fields.
- [ ] Verify existing client tests still pass for proposals and conversation-only responses, then commit.

## Task 7: Schematica-style connection UI and provider history boundary

**Consumes:** `createSettings`, `listModels`, `testConnection`, `RequestSettings`, assistant visibility contract.

**Produces:** `AssistantSettings({ store, onClose })`, where `store` is the return type of `createSettings`; connection changes are observable through its subscription. AssistantPanel receives the device-level store from App, so switching projects does not destroy provider configuration.

- [ ] Write UI tests for provider/model/Base URL selection, manual IDs, model suggestions, discovery, Save connection, ready/text-only state, per-preset credentials, remember/forget, and setup errors.
- [ ] Add the stale-result test below with a real UI and deferred transport response.

```ts
let resolve!: (response: Response) => void;
const pending = new Promise<Response>((complete) => { resolve = complete; });
vi.stubGlobal('fetch', vi.fn(() => pending));
const store = createSettings(null);
store.set({provider:'openrouter', model:'', baseUrl:'https://openrouter.ai/api/v1'});
store.setKey('fake-key-a', false);
render(<AssistantSettings store={store} onClose={() => {}} />);
fireEvent.click(screen.getByRole('button', {name:'List models'}));
fireEvent.change(screen.getByLabelText('Provider'), {target:{value:'groq'}});
await act(async () => {
  resolve(new Response(JSON.stringify({data:[{id:'from-old-provider'}]}),
    {headers:{'content-type':'application/json'}}));
  await pending;
});
expect(screen.getByLabelText('Provider')).toHaveValue('groq');
expect(screen.queryByRole('option', {name:'from-old-provider', hidden:true})).toBeNull();
expect(store.getKey()).toBe('');
```

- [ ] Run failing tests, then implement AssistantSettings and replace the legacy three-field settings area with it. Use the registry's help and supported actions, retaining manual model input when discovery is unavailable.
- [ ] Snapshot provider/model/base/key and a request generation for async work. Only the initiating snapshot may receive a result. Abort and invalidate probes, lists, and chat requests when switching connection.
- [ ] Persist safe provider-history metadata alongside plain transcripts; migrate the old array format. The visible transcript remains available, while a changed provider starts a fresh model-facing history boundary that survives reload. Exclude keys, proposals, raw reasoning, and provider signatures.
- [ ] Add tests that a key echoed by a list/probe error is neither displayed nor archived. Verify hide/reopen retains connection state and existing proposal Apply/Discard/Undo tests pass.
- [ ] Commit the complete provider/connection UI.

## Task 8: Final verification, documentation, and integration

- [ ] Run `npm test`, `npm run test:server`, and `npm run build`; inspect complete logs and resolve failures.
- [ ] Browser-check 320, 390, tablet, and desktop widths: all controls reachable, drag/resize bounded, panels independently hideable, clear restore path, no assistant/popover layering regression.
- [ ] Check hide/reopen during an assistant request, focus mode, 2D/3D switching, presentation/storyboard visibility, settings discovery/probe states with controlled responses, and report/bundle workflows.
- [ ] Update README and `docs/assistant-providers.md` with panel controls, key lifetime, regional routes, operator-enabled custom URLs, and real-account Test connection limitations.
- [ ] Use the requesting-code-review skill for a fresh whole-change review. Fix important findings and rerun affected checks; include final CSS/device checks because unit tests do not establish layout behavior.
- [ ] Save and show actual UI screenshots. Commit and push to the previously authorized GitHub `main` only after verification and review, preserving the user's identity and no attribution/co-author trailers. Confirm remote SHA and clean working tree.

## Execution choice

Recommended: native execution in this chat, followed by a fresh final reviewer. Panel visibility, assistant lifetime, and provider settings share interfaces, so keeping implementation in one context reduces handoff errors. Subagent-driven task execution is also available if preferred.
