# Vizio: read-only AI assistant

Date: 2026-11-08. Base: main after the pin setup round.

## Why

A beginner looking at a warning, or at a finished diagram, often has one more question: "why does this matter", "what do I wire next", "is this right for my robot". An assistant that already sees the design, its warnings and its pin table can answer in context. Vizio has no server, so the maker brings their own key and the browser calls the provider directly.

## Decisions the owner made

- **Read-only, using the maker's own key** (2026-11-07, kept 2026-11-08). It explains and answers. It never edits the design.
- **Providers** (2026-11-08):
  - Claude, with the maker's Anthropic key
  - any OpenAI-compatible service, by base URL and key, so makers in mainland China can use DeepSeek, Qwen, Kimi and others
- **Release** as every round.

## Research

`/private/tmp/claude-501/-Users-admin-Vizio/ee84c9e4-6887-41bd-9038-7a0da20c6086/scratchpad/ai-research.md` covers live CORS preflights per provider, request and stream formats, key storage and CSP.

The site has no CSP today, so no server change is needed.

## Providers

### Claude

- **Request:** `POST https://api.anthropic.com/v1/messages`.
- **Headers:** `x-api-key`, `anthropic-version: 2023-06-01`, `anthropic-dangerous-direct-browser-access: true`, `content-type: application/json`.
- **Body:** `stream: true`, `max_tokens: 2048`, no thinking parameters.
- **Stream:** SSE `content_block_delta` events with `text_delta`.
- **Model:** default `claude-sonnet-5-5`. Suggestions: `claude-opus-5-5`, `claude-haiku-5-5`, `claude-fable-5-1`. The field is editable.

### OpenAI-compatible

- **Request:** `POST {baseUrl}/chat/completions` with `Authorization: Bearer <key>`.
- **Body:** `stream: true` and `messages` with a system message.
- **Stream:** SSE `data:` lines with `choices[0].delta.content`, ending at `[DONE]`. `reasoning_content` is ignored.

### Presets

A preset fills the base URL. It fills the model only where the research confirmed one; otherwise the model field is empty with a placeholder, and the maker types it.

| Preset | Base URL | Model |
|---|---|---|
| DeepSeek | `https://api.deepseek.com` | `deepseek-chat` |
| Qwen (China) | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Qwen (international) | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi (China) | `https://api.moonshot.cn/v1` | maker's |
| Kimi (international) | `https://api.moonshot.ai/v1` | maker's |
| Zhipu GLM (international) | `https://api.z.ai/api/paas/v4` | maker's |
| OpenAI | `https://api.openai.com/v1` | maker's |
| OpenRouter | `https://openrouter.ai/api/v1` | maker's |
| Ollama on this computer | `http://localhost:11434/v1` | maker's |
| Custom | maker's URL | maker's |

- **Ollama** also needs a note: start Ollama with `OLLAMA_ORIGINS=https://vizio.bionicloud.net`.
- **Zhipu's China endpoint is not offered:** its preflight blocks browsers.
- **Custom URLs** must be `https:`, or `http:` on localhost/127.0.0.1. Anything else is refused with a message.

### Errors

Each error gets a plain message in both languages:

- **A network failure with no response** (`TypeError`): "Your browser couldn't reach {provider}. It may not accept calls from web pages, or it may be blocked where you are. Try another provider."
- **401/403:** "{provider} didn't accept the key."
- **429:** "{provider} says too many requests. Wait a moment and try again."
- **Other statuses:** the status and the provider's error message, cut to 200 characters.
- **An aborted request:** stops quietly.

## Keys and privacy

- **Where the key lives:** in memory by default. "Remember on this device" (off by default) stores the provider settings and key under `vizio-maker-v1:ai` in localStorage. All storage access is wrapped in try/catch.
- **Clearing it:** "Forget key" clears the key from memory and storage.
- **Where it never goes:**
  - into designs, backups (JSON export), share links, CSV, the summary or any URL
  - anywhere except the chosen provider's request headers
- **Privacy note:** before the first question, and always visible in settings: "Your design (parts, wiring and warnings) and your questions are sent to {provider} using your key. Vizio has no server and doesn't see them."
- **Nothing is sent** until the maker presses Send.

## What the assistant sees

`assistantContext(design, lang)` is a pure function in `src/assistant/context.ts`. It builds plain text, never raw JSON:

- the design name
- parts: display name, catalog name, non-default settings
- the pin table rows (`pinTable`)
- the warnings from `runChecks(design, lang)`, with problem, why and fix
- the Power tab's per-supply totals

The text is capped at 40,000 characters. Pin rows are trimmed first, with a note saying how many were left out.

**The system prompt** (English, with "answer in Chinese" when the interface is Chinese) says:
- you are Vizio's assistant for hobby robot wiring, and you can't change the design
- Vizio's pin data and warnings come from datasheets; trust them over your memory, and say so when you disagree
- never invent a pin or a figure
- keep answers short and practical for beginners
- say when something needs a meter or the datasheet to confirm

The context is rebuilt for every message, so answers follow edits.

## The panel

- **Opening it:**
  - **Desktop:** an "Assistant" / 「助手」 button in the top bar's actions opens a side panel on the right, over the diagram's edge.
  - **Phones:** More → Assistant opens a full-height sheet.
  - The panel follows the top bar's width steps from the cleanup round. It must not bring back the wrap.
- **First use:**
  - **Setup view:** provider (Claude, or a preset or custom), base URL (OpenAI-compatible only), model, key (a password field), "Remember on this device", and the privacy note.
  - **Starting:** "Start" moves to the chat.
  - **Settings:** a gear button returns to setup.
- **Chat:**
  - **Messages:** the maker's messages and the assistant's answers. Answers stream in.
  - **Composer:** a text box, with Send (Enter sends, Shift+Enter makes a new line) and Stop while streaming.
  - **Starter questions:** shown when empty: "Explain my warnings", "Check my wiring", "What should I wire next?" (and the Chinese).
  - **New chat** clears the conversation.
  - **Storage:** the conversation lives in memory only, and is cleared on reload and when another design opens.
- **Rendering answers:**
  - Plain text with a small safe subset: paragraphs, **bold**, `code`, code blocks, and bulleted and numbered lists.
  - Built as React elements, never `innerHTML`.
  - Links are shown as text, not made clickable. No images.
- **Accessibility:**
  - The panel is a labelled region.
  - New answers are announced politely when they finish, not per chunk.
  - Focus moves to the composer on open and returns to the opening button on close.
  - Escape closes the panel.
- **Read-only shared designs** can use it.
- **Everything is in both languages.**

## Anti-goals

- The assistant changing the design, or the app acting on its text.
- A key leaving the provider request, or being stored without the opt-in.
- Any request sent before the maker presses Send. Opening the panel sends nothing.
- A server or proxy.
- Model output treated as HTML.
- Slowing the app for makers who never open it. The panel's code loads lazily on first open.

## Tests

- **Context:**
  - contains each warning and pin row
  - is capped, with the trimmed note
  - never contains the key
  - is in Chinese when `lang` is zh
- **Requests:**
  - Claude headers and body
  - OpenAI headers, URL joining (with and without a trailing slash) and body
  - the key appears only in a header, never in the URL
  - custom URL rules: http on localhost only
- **Streams:**
  - Anthropic and OpenAI SSE fixtures, including split chunks and `[DONE]`
  - an error event mid-stream
- **Storage:** memory by default, the remember opt-in, forget, and blocked storage.
- **Rendering:** `<script>` and `<img onerror>` in an answer render as text, and lists, bold and code render.
- **UI (mocked fetch):**
  - setup, ask, streamed answer, Stop, New chat
  - every error message
  - the privacy note shown
  - nothing fetched before Send
  - Chinese labels and stray-English checks
- **e2e:**
  - Playwright `page.route` mocks the provider endpoints, so no real key is used
  - desktop: set up a Claude provider, ask a starter question, and see the streamed answer
  - phone: open it from More

## Settled after the builder check *(Claude's calls)*

1. **The top bar button.**
   - **Width steps:** icon-only with an `aria-label` and tooltip below 960 px, with its label from 960 px. Below 760 px it's reached through More.
   - **Where:** it sits in the actions group just before Help.
   - **The cleanup round's one-row e2e checks** (940 px and 800 px, en and zh) must still pass. If the name field would go under its minimum, the builder adds a narrower media step, such as a shorter name basis. The bar never wraps.
2. **The desktop panel.**
   - **Layout:** an overlay docked to the right of the diagram area, about 380 px wide and at most 100 % − 16 px. The diagram doesn't resize. It's non-modal: the maker can keep editing while it's open.
   - **Warnings:** the warnings list is at the diagram's top-left, so a right-side panel doesn't cover it.
   - **Escape** closes the panel only when focus is inside it.
   - **The tutorial card:** when the panel is open, the card's placement treats the panel's rectangle as covered, in the same way it avoids the selection sheet. A test pins it.
3. **The stream versus the design.**
   - **Opening another design:** aborts the stream and clears the chat.
   - **Edits:** leave the history alone. The next message carries fresh context.
   - **Switching language:** the change applies from the next message.
4. **What is sent.**
   - **The system prompt:** the instructions plus the design context, rebuilt every turn.
   - **History:** the last 10 messages (5 exchanges), each cut to 4,000 characters.
5. **The setup form.**
   - **Saving:** one saved provider entry (the last used).
   - **Start** is disabled until there's a key, a model, and a valid URL.
   - **Model suggestions** come from a `<datalist>`.
   - **Qwen (China)** stays as a preset, with its URL editable like every preset's.
6. **Claude's limits and waiting.**
   - **The request:** `max_tokens` 2048, no thinking parameter.
   - **While waiting:** a "Thinking…" / 「思考中…」 indicator shows until the first text arrives.
   - **Cut off:** an Anthropic `stop_reason: "max_tokens"` or an OpenAI `finish_reason: "length"` adds "(The answer was cut off.)".
   - **No timeout** beyond Stop.
7. **The privacy wording elsewhere** becomes accurate when the assistant is used:
   - **README:** "has no server" stays true. Add a paragraph on the assistant: your own key, it's sent only to the provider you choose, and it's off until used.
   - **SECURITY.md:** add a sentence. The assistant sends the design summary and questions to the maker's chosen provider with their key, and the key is in memory unless they opt in to remembering it.
