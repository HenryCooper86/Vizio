# Vizio assistant 2: the Schematica co-designer (ruling R213)

Date: 2026-12-17. Owner's request: "add an AI assistant that will be able to
modify, fix and design alongside the users, exactly like Schematica's"
(https://schematica.bionicloud.net/, github.com/HenryCooper86/Schematica,
`src/ai/` and `src/ui/assistant-*.js` there). Owner's choices (one round):

1. **Floating card**, like Schematica: draggable by its header, foldable to
   its header, position remembered; an overlay on a phone as now. This
   replaces R135's right-hand column.
2. **Attached documents: text, Markdown, PDF and Word (.docx)**, read in the
   browser (pdf.js, mammoth, loaded only when such a file is attached), and
   the assistant may make one of the maker's own parts from a datasheet.
3. **Edits like Schematica**: a "Preview changes before applying" switch, on
   by default. On: the reply's changes open a preview dialog (before/after
   diagrams, changes, what each targeted warning became, what is deleted,
   checks before/after; Apply / Discard). Off: the changes go straight into
   the design as one undo step, the reply carries "Undo this" and "Show
   changes", and the changed parts and wires are highlighted. A Fix always
   previews.

Vizio already has the engine half (R75, R154: tools over the catalog and a
draft, `applyOps`, a proposal card in the chat). This round brings the rest
of Schematica's assistant over and changes what R154's card does.

## What comes over from Schematica, and what doesn't

Comes over: the floating panel and its chrome (badge, title, history, new
thread, settings, fold, close), the provider status line ("Claude ·
claude-opus-5-5 · Ready"), the intro and eight action cards, the activity
lines with a tick per tool call and the typing dots, the composer (Enter
sends, Shift+Enter breaks a line, Send/Stop icons), "Options & sources"
(preview switch, documents, skill picker), the usage line (tokens in/out,
cached, estimated cost for Claude), the settings sheet (provider, model with
suggestions, base URL, key with show/hide, remember, effort, Save, Test
connection, List models, Forget key, help text, privacy note), the saved,
searchable conversation history, skills (Automatic plus explicit, and a
`read_skill` tool), the single-shot fallback for a model without tool
calling, a Fix button on every warning, the preview dialog with its outcome
section, direct apply with chips and highlights, adaptive thinking and
effort for Claude, prompt caching with a byte-stable first system block,
twelve tool rounds, and the "A" key (toggle the panel, when no field has
focus and no dialog is open).

Left out, because Vizio has no counterpart or no server: Blueprint, story
authoring, CVE explainer, incident logs, `read_url` (it needs Schematica's
Node backend; Vizio is a static site), RDK reference (Vizio's catalog is the
reference), the "arrange" tool (Vizio places parts with `spotFor`).

Vizio's own tools stay and grow: `search_parts`, `get_part`, `get_design`,
`run_checks`, `apply_edits`, `pin_setup_code`, plus `read_skill`,
`connect_for_me` (the deterministic planner behind "Connect it for me",
`planWithParts`, R185, run on the draft: Vizio's answer to Schematica's
"connect by bus and let the engine pick ports") and `starter_program`.

## Pin-data rules (unchanged and binding)

- The model never invents a pin: every wire names a pin by id or exact
  printed label through `applyOps`, which refuses anything ambiguous.
- `replace_part` re-attaches a wire only to a pin of the new part with the
  same id, else the same exact printed label; every other wire is dropped
  and listed. Never by position.
- An own part the assistant makes goes through `parseCustomPart` (strict),
  carries `source: "your-own-part"` and `estimate: true` like any own part,
  leaves a figure blank when the document doesn't give it, and is shown in
  the preview. Making an own part from a document always previews.
- A batch that removes any part the maker placed, or more than ten wires,
  previews even with the switch off.

## Modules

### Engine (`src/assistant/`)

- `providers.ts`: `ProviderSettings` gains `effort: "low" | "medium" |
  "high" | "xhigh"` (default `medium`). Presets gain `models` (suggestions),
  `modelList` (the endpoint lists models), `docsUrl`, and four new presets
  checked for browser access on 2026-12-17: Gemini
  (`https://generativelanguage.googleapis.com/v1beta/openai`), Groq
  (`https://api.groq.com/openai/v1`), Mistral (`https://api.mistral.ai/v1`),
  MiniMax (`https://api.minimax.io/v1`). Claude's default model becomes
  `claude-opus-5-5`; suggestions `claude-opus-5-5`, `claude-sonnet-5-5`,
  `claude-haiku-5-5`, `claude-fable-5-2`. `buildRequest(settings, key,
  system: { stable: string; dynamic: string }, messages, tools)`:
  - Claude: `system` is two text blocks, the first (stable) with
    `cache_control: { type: "ephemeral" }`; top-level `cache_control` stays;
    `max_tokens` 64000; for Claude 5.x models (`claude-(opus|sonnet|haiku)-5`
    and `claude-fable-`) `thinking: { type: "adaptive" }` and
    `output_config: { effort }`; for `claude-opus-5-5`, `claude-sonnet-5-5`
    and `claude-fable-5-*` also `fallbacks: "default"` with header
    `anthropic-beta: server-side-fallback-2026-07-01` (a content block of
    type `fallback` is replayed unchanged like any other block). Older
    Claude ids get neither thinking nor effort.
  - OpenAI-compatible: one system message (stable, a blank line, dynamic);
    `stream_options: { include_usage: true }` only for the named presets
    (not `custom` or `ollama`).
  - `probeTools(settings, key, signal): Promise<boolean>`: a tiny request
    with one `ping` tool and "Call the ping tool now."; true if the reply
    called it. HTTP failures throw `ChatFailure`.
  - `listModels(settings, key, signal): Promise<string[]>`: Claude `GET
    https://api.anthropic.com/v1/models` (`data[].id`), OpenAI-compatible
    `GET {base}/models`; sorted, unique, at most 500.
- `stream.ts`: a new event `{ type: "usage"; usage: Partial<Usage> }` from
  Claude's `message_start` (input, cache read, cache write, output) and
  `message_delta` (output), and from an OpenAI chunk's `usage`
  (`prompt_tokens`, `completion_tokens`, `prompt_tokens_details.cached_tokens`).
  The key is still scrubbed from every error text.
- `usage.ts`: `Usage = { input; output; cacheRead; cacheWrite }`,
  `addUsage`, `PRICES` per million tokens (Opus 5.5 4/20/0.20/5; Sonnet 5.5
  2/10/0.10/2.5; Haiku 5.5 0.10/0.50/0.01/0.125; Fable 5.2 8/40/0.20/10;
  cache write = 1.25 × input), `estimateCost(model, usage): number | null`
  (null for a model not in the table).
- `agent.ts`: `MAX_ROUNDS` 12. `runRequest` takes `system: { stable;
  dynamic }`, `attachment?: string` (the documents' framed text, added as an
  extra text block to the last user message of this request only, never
  kept in history), and `run(name, input): ToolResult | Promise<ToolResult>`;
  it returns `usage` summed over rounds. `runSingleShot` (same options, no
  tools): the dynamic system ends with the single-shot rules; the reply must
  be one JSON object `{ "summary": string, "ops": [...] }`; one repair round
  ("Your reply was not valid JSON…") if it isn't; then `run("apply_edits",
  { ops })` when `ops` is non-empty; the text is the summary plus, on a
  rejected batch, the errors.
- `settings.ts` (replaces `storage.ts`): `vizio-maker-v1:ai-settings` holds
  `{ v: 1, preset, kind, baseUrl, model, effort, remember, tools: boolean |
  null, connected }` (no key, always saved); `vizio-maker-v1:ai` holds the
  key only when remembered, as `{ v: 2, host, key }`, and a key is offered
  only for its own host. The old `{ settings, key }` record is migrated once.
  Every storage access is wrapped; blocked storage keeps the session in
  memory. `tools` is the last probe's answer (null untested); `connected`
  says a request on exactly these settings and key succeeded.
- `conversations.ts`: Schematica's archive. One key a conversation,
  `vizio-maker-v1:ai-chat:<id>`, and `vizio-maker-v1:ai-chat-active`;
  record `{ version: 1, id, createdAt, updatedAt, title, designId,
  designName, draft, visible: { role: "user" | "assistant" | "status" |
  "error"; text }[], totals: Usage }`; at most 50 conversations, 200
  messages, 20,000 characters a message; the oldest go first; a malformed
  record is skipped; quota failures keep the record in memory and
  `failed()` says so. `conversationContext(visible)` gives the plain
  user/assistant turns to resume from. Reopening a conversation never
  changes the design.

### Tools, operations, skills (`src/assistant/`)

- `ops.ts` gains `replace_part { part, type }`, `set_color { part, color }`
  (a named accent from `src/parts/accents.ts`, or "" to clear), and
  `make_part { ref?, spec, near? }`: a `CustomPartSpec` without its id
  (`name`, `category`, `description?`, `makesPower?`, `pins`), checked by
  `parseCustomPart`, given a new `custom-<uuid>` id, carried by the draft
  (`customParts`) and placed; `ref` names it for later operations. The
  draft's new own parts are registered so `getPart` finds them for the rest
  of the request and while the proposal waits
  (`registerAssistantParts` in `customRegistry.ts`, an add-only layer after
  the design's copies; ids are unique, so a stale entry is harmless; cleared
  by `resetCustomParts`).
- `tools.ts`: `read_skill { skill }`, `connect_for_me { part, board? }`
  (`planWithParts` on the draft; the draft becomes the plan's design; the
  result lists every wire made as "part pin — part pin", parts added, and
  each pin left with its reason), `starter_program { board? }` (the code, or
  why there is none, from `starterProgram`/`starterGap`), and `get_part`
  takes optional `settings` to list the pins for them.
- `skills.ts`: `SKILLS` (id, English name, `match` regex over English and
  Chinese, instructions): `build` (Build from a description), `fix` (Fix
  warnings), `review` (Review my wiring; read-only), `code` (Write code),
  `part` (Make a part from a datasheet), `power` (Plan the power), `wire`
  (Wire a part), `explain` (Explain my design). `selectSkills(text,
  explicit)`, `skillInstructions`, `skillCatalogue`.
- `prompt.ts`: `stableSystem()`: the role, the rules (R154's instructions
  brought up to date with the new tools and the pin-data rules above), the
  skill catalogue, the operation list; byte-identical across requests.
  `dynamicSystem(design, lang, { skill, userText, readOnly, singleShot,
  selected? })`: the language rule, the chosen skills' instructions, the
  single-shot rules when asked, the selected part, then `assistantContext`.
- `changes.ts`: `Proposal` becomes `{ base, draft, changes: string[],
  before: Warning[], after: Warning[], touched: { parts: string[]; wires:
  string[] }, removed: string[], outcome: Outcome | null, status }` with
  `touchedOf(before, after)` (added or changed parts, added wires and cables
  by id), `removedOf` (the names of removed parts, and wires removed between
  parts that stay, in the maker's words) and `fixOutcome(targets, before,
  after, base, draft)`: per target warning `fixed` | `still` (with the
  warning now) | `deleted` (it went because a part it names was removed:
  not counted as fixed), and `introduced` (problems and to-dos whose id was
  not there before). `describeChanges` says the new operations too.

### Documents (`src/assistant/documents/`)

Schematica's policy, in TypeScript: 20 documents, 10 MiB a file, 40 MiB in
all, 100,000 characters a document, 100 PDF pages, 60,000 characters of
framed context a request shared fairly between the selected documents, the
same framing ("untrusted reference data … JSON"), hidden, dependency and
credential paths skipped, UTF-8 text only, duplicates skipped by SHA-256,
cancellable imports, a 30 s timeout. PDF through `pdfjs-dist` in a module
worker, `.docx` through `mammoth` in its own worker, both loaded only when
such a file is attached, exact versions, notices in
`THIRD_PARTY_NOTICES.md`, kept out of the service worker's precache. Issues
are codes; their words are in `src/i18n/assistantDocs.ts`. A React hook and
component (`useDocuments`, `DocumentsPicker`: Add files, Add folder, a drop
area, the list with select, preview as plain text, remove, progress and
cancel) live beside it. Documents live in memory only: never in the design,
storage, history, share links or exports; cleared by a new thread and by
another design.

### The panel (`src/assistant/`, `src/App.tsx`, `src/ui/WarningsPanel.tsx`)

- Floating card, 380 px wide, at most 70% of the window's height, bottom
  right of the workspace by default; dragged by its header (pointer and
  keyboard: arrows move it 16 px when the header has focus), kept inside the
  window, folded to its header by the fold button; place and fold under
  `vizio-maker-v1:ai-panel`. Below 760 px wide it is the overlay it is now.
  `.app.with-assistant`'s margin goes.
- Header: badge, "Assistant", history, new thread, settings, fold, close.
  Under it the status line (provider · model · Set up | Untested | Ready |
  Single-shot); pressing it opens settings.
- Empty thread: the intro ("Describe a robot and it builds it; ask for a
  change or a fix and it makes it. Every reply is a single undo step.") and
  eight action cards in two columns: Build from a description, Fix
  warnings, Review my wiring, Wire a part (the selected part, else asks),
  Plan the power, Make a part from a datasheet, Write code, Explain my
  design. Cards fill the composer (with their skill chosen) or send.
- Thread: user and assistant messages (assistant text through `Answer`,
  never HTML), consecutive tool calls as one activity block of ticked lines,
  the typing dots while waiting, errors as error rows, a reply that changed
  the design with "Undo this" (live only while the design is exactly the one
  the reply made) and "Show changes" (highlights `touched` on the diagram),
  status rows "Draft applied." / "The draft was discarded; your design is
  unchanged.".
- Foot: "Options & sources" (open until the first message): "Preview
  changes before applying", the documents picker, Skill (Automatic and the
  eight). The composer. The usage line.
- Settings sheet over the body as described above, Ollama's origins note,
  and the privacy note (the design, your messages and attached documents'
  text go to the provider with your key; Vizio has no server).
- History: a list over the body with search, each row the first message,
  the design's name, the date and the last answer; open and delete
  (deletion asks in the row, no native dialog). "Reopened conversation. New
  requests use the design that is open now. Add documents again if needed."
- While a request runs, the design is read-only for the maker (the diagram,
  library and edit buttons are inert, as Schematica's canvas is), so the
  reply stays one undo step; Stop ends it. A design change from another tab
  or a load ends the request and archives the thread.
- Preview dialog (`useModalDialog`, `DialogHead`): Outcome (only for a fix:
  ✓ Fixed / ✗ Still reported / ✗ Cleared only by deleting …, ⚠ New
  problem), "This draft deletes …" (role alert), the before and after
  diagrams side by side (`DiagramStill`, light palette), the changes, the
  checks before and after (problems and to-dos), Discard draft / Apply
  changes; Apply is disabled with a note once the design has moved on.
- Each warning row gets "Fix" (beside "Ask the assistant"): it opens the
  panel and sends "Fix this warning: …" with the warning as a target; the
  result always previews with the outcome. Not offered on a read-only
  design, while a challenge hides the warnings, or with no provider set up
  (then it opens settings).
- On Apply (either way) an own part the assistant made is also saved to
  this device's library, so it shows in "Your parts".
- Challenges: unchanged; while the warnings are hidden the panel waits and
  the Fix buttons don't exist.
- Text in both languages in `src/i18n/assistantPanel.ts` (and the existing
  modules); the guide's assistant section says what is new.

## Testing

Unit: request bodies for both kinds (thinking, effort, fallbacks, cache
blocks, stream_options), usage parsing over split chunks, prices, settings
migration and key-per-host, the archive (caps, eviction, malformed records,
blocked storage), the round cap, single-shot parse and repair, every new
operation (including `replace_part` re-attachment by id then label, never
position, and `make_part` validation), `connect_for_me` on a draft,
`fixOutcome`, documents policy with an injected reader, the panel (setup,
send with a scripted fetch, activity lines, preview dialog apply/discard,
direct apply with Undo this, Fix from a warning, history reopen, drag and
fold, Chinese text with `strayEnglish`). Browser (`e2e/`): a scripted
provider through `page.route` builds a part, the preview applies it, one
undo removes it; a PDF fixture is attached and its text reaches the request.
