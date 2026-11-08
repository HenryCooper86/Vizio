# Vizio Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A read-only assistant panel. It answers the maker's questions about the open design using their own key, with Claude or any OpenAI-compatible service, straight from the browser.

**Architecture:**
- **Pure core** in `src/assistant/`: context, providers, streams and storage.
- **UI:**
  - `src/assistant/AssistantPanel.tsx` (setup and chat) and `src/assistant/Answer.tsx` (the safe renderer)
  - loaded lazily from `App.tsx` on first open
  - opened from the top bar on desktop and from More on phones

**Tech Stack:** React 19, TypeScript, fetch with ReadableStream, vitest, Playwright `page.route`.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-assistant-design.md`. Read the "Settled after the builder check" section too.

**Research:** `/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/ai-research.md`

## Global Constraints

- **The key:**
  - It goes only into the chosen provider's request headers.
  - It's stored only under `vizio-maker-v1:ai` after the opt-in, wrapped in try/catch.
  - It's never in a URL, design, backup, share link or export.
- **Requests:**
  - Nothing is fetched before the maker presses Send.
  - There's no server or proxy, and no new runtime dependency (plain fetch).
- **Text:**
  - Model output is never `innerHTML`.
  - All user-facing text is in English and Chinese through a message module (`src/i18n/assistant.ts`). English elsewhere is unchanged.
- **The top bar** stays one row from 760 px (the cleanup round's e2e).
- **Commits:** `area: what changed`, no Co-Authored-By line, no mention of AI vendors in commit subjects beyond the feature name "assistant". Stage only your files.
- **Each task ends with** `npm test && npm run build` green. Task 3 also runs `npx playwright test`.

## Review Focus

1. **A provider that blocks browsers** (fetch throws `TypeError`): the clear "couldn't reach" message, with no stuck spinner. *(Task 2.)*
2. **An answer containing `<img src=x onerror=…>` or a `javascript:` link:** rendered as text. *(Task 2.)*
3. **Opening another design mid-stream:** the request is aborted and the chat cleared. *(Task 3.)*
4. **A storage that throws:** the assistant works for the visit, and "Remember" quietly doesn't persist. *(Task 1.)*
5. **A Chinese interface:** the system prompt asks for Chinese answers, and every label is Chinese. *(Tasks 1 and 2.)*

---

### Task 1: The pure core

**Files:**
- Create: `src/assistant/context.ts`, `src/assistant/providers.ts`, `src/assistant/stream.ts`, `src/assistant/storage.ts`, `src/i18n/assistant.ts` (the system prompt parts and context headings), plus tests beside each

**Interfaces (produces):**
```ts
// providers.ts
export type ProviderKind = "anthropic" | "openai";
export type PresetId = "claude" | "deepseek" | "qwen-cn" | "qwen-intl" | "kimi-cn" | "kimi-intl" | "zhipu-intl" | "openai" | "openrouter" | "ollama" | "custom";
export type ProviderSettings = { preset: PresetId; kind: ProviderKind; baseUrl: string; model: string };
export const PRESETS: Record<PresetId, { kind: ProviderKind; baseUrl: string; model: string; label: string }>;
export function checkBaseUrl(url: string): "ok" | "not-https"; // http allowed only for localhost / 127.0.0.1
export type ChatMessage = { role: "user" | "assistant"; content: string };
export function buildRequest(s: ProviderSettings, key: string, system: string, history: ChatMessage[]): { url: string; init: RequestInit };
// stream.ts
export type StreamEvent = { type: "text"; text: string } | { type: "cut-off" } | { type: "error"; message: string } | { type: "done" };
export function parseSse(kind: ProviderKind): (chunk: string) => StreamEvent[]; // stateful across split chunks
export async function* streamChat(req: { url: string; init: RequestInit }, kind: ProviderKind, signal: AbortSignal): AsyncGenerator<StreamEvent>;
export type ChatError = { kind: "unreachable" | "key" | "rate" | "other"; status?: number; detail?: string };
// storage.ts
export function loadSaved(): { settings: ProviderSettings; key: string } | null;
export function save(settings: ProviderSettings, key: string): boolean; // false when storage throws
export function forget(): void;
// context.ts
export function assistantContext(d: Design, lang: Lang): string; // ≤ 40,000 chars
export function systemPrompt(d: Design, lang: Lang): string;      // instructions + context
export function trimHistory(h: ChatMessage[]): ChatMessage[];      // last 10, each ≤ 4,000 chars
```

- [ ] **Step 1: Failing tests** (from the spec's Tests list for context, requests, streams and storage):
  - Claude's exact headers, including `anthropic-dangerous-direct-browser-access: true`, with `max_tokens` 2048 and `stream: true`.
  - OpenAI URL joining with and without a trailing slash.
  - The key appears only in headers.
  - SSE split across chunks, `[DONE]`, an error event, and `stop_reason: "max_tokens"` / `finish_reason: "length"` giving `cut-off`.
  - Storage: memory by default, the opt-in, forget, and throwing storage.
  - The context: capped with the trimmed note, contains the warnings, and is zh in Chinese.
  - `trimHistory`.
- [ ] **Step 2: Implement.** The preset table comes from the spec.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `assistant: context, providers, streams and key storage`.

### Task 2: The panel (setup, chat, safe answers)

**Files:**
- Create: `src/assistant/AssistantPanel.tsx`, `src/assistant/Answer.tsx`, `src/assistant/useAssistant.ts` (state, abort, history), `src/assistant/assistant.test.tsx`
- Modify: `src/i18n/assistant.ts` (UI labels), `src/styles.css`

**Interfaces:**
- Consumes: Task 1.
- Produces: `<AssistantPanel design={Design} lang={Lang} onClose={() => void} />` (default export, for lazy loading). `useAssistant` exposes `reset()` for design switches.

- [ ] **Step 1: Failing tests** (mocked `fetch` with ReadableStream bodies):
  - **Setup:**
    - Start is disabled until key, model and a valid URL are set.
    - The privacy note shows.
    - Remember is off by default.
  - **Chat:**
    - the starter questions
    - Send streams the answer, with "Thinking…" before the first text
    - Stop aborts
    - New chat clears
    - the cut-off note
  - **Errors:** TypeError gives "couldn't reach"; 401, 429 and 500 each give their message.
  - **No early fetch:** none happens before Send.
  - **Answer rendering:**
    - Bold, code, code blocks and lists render.
    - `<script>`, `<img onerror>` and `[x](javascript:…)` show as text.
  - **Accessibility:**
    - Focus goes to the composer on open.
    - Escape inside closes it.
    - A finished answer is announced once.
  - **Chinese:** the Chinese labels, plus `strayEnglish` over the panel (allowing provider and model names).
- [ ] **Step 2: Implement.**
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `assistant: setup and chat panel with safe answer rendering`.

### Task 3: Wiring it in, docs, smoke

**Files:**
- Modify:
  - `src/App.tsx` (lazy `React.lazy` mount, open state; reset and abort when another design opens)
  - `src/ui/TopBar.tsx` and `src/styles.css` (the button and width steps)
  - `src/ui/MoreMenu.tsx`
  - `src/ui/tourTargets.ts` / `TutorialCard.tsx` (avoid the panel)
  - `src/i18n/ui.ts` (button label)
  - `README.md`, `SECURITY.md`, `CHANGELOG.md`, `CLAUDE.md` (a `src/assistant/` bullet)
  - `docs/rulings-2026-11-02.md` (R74: the providers offered and why Zhipu China isn't, key storage, no CSP change)
  - `e2e/smoke.spec.ts`, `e2e/phone.spec.ts`, `e2e/zh.spec.ts`
- Test: `src/ui/assistantShell.test.tsx`

- [ ] **Step 1: Failing tests:**
  - **The button:**
    - It opens and closes the panel and returns focus.
    - It's icon-only below 960 px with an aria-label.
    - Phone: More → Assistant.
  - **Design switch:** opening another design while a stream runs aborts it and clears the chat.
  - **Tutorial card:** it avoids an open panel.
  - **Read-only shared designs** can open it.
  - **Loading:** the bundle loads the panel lazily. Assert with a dynamic-import test or a build-output check that the panel isn't in the main chunk.
  - **e2e** with `page.route("https://api.anthropic.com/**")` returning a canned SSE stream:
    - desktop: set up, ask "Explain my warnings", and the answer appears
    - phone: open from More
    - zh: the labels
    - the top bar one-row checks still pass
- [ ] **Step 2: Implement, then the docs.**
- [ ] **Step 3:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`, then commit: `ui: assistant button and panel; docs`.
