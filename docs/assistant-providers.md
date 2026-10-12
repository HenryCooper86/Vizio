# Assistant providers and connections

Open **Assistant**, then its connection controls. Choose a provider, Base URL, model ID and key. Manual model IDs always work; suggestions are hints about available models, not a guarantee of account access. **List models** is available where the provider offers discovery. **Save connection** closes setup without claiming a successful test.

**Test connection** sends only a small `ping` tool probe, never your concept or editable operations. It may count against your provider quota. A completed tool call shows **Ready**; a completed text response shows **Text only**, where chat works but edit tools are omitted. **Untested** means tool capability has not been checked. Changing model, provider, URL or key invalidates the test. Cancelled or late responses cannot update a different connection.

## Presets

| Preset                      | Base URL                                                  | Notes                                                                       |
| --------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------- |
| Anthropic (Claude)          | `https://api.anthropic.com`                               | Messages adapter; account model discovery                                   |
| OpenAI-compatible           | `https://api.openai.com/v1`                               | Chat Completions; operator-enabled compatible bases, including Ollama Cloud |
| OpenRouter                  | `https://openrouter.ai/api/v1`                            | Choose a model through discovery                                            |
| Z.AI (GLM)                  | `https://api.z.ai/api/paas/v4`                            | Regular API key and billing                                                 |
| Kimi (Moonshot)             | `https://api.moonshot.ai/v1`                              | Regular Moonshot API key                                                    |
| DeepSeek                    | `https://api.deepseek.com`                                | Account model discovery                                                     |
| BigModel (GLM API)          | `https://open.bigmodel.cn/api/paas/v4`                    | Regular API key and billing                                                 |
| BigModel Coding Plan        | `https://open.bigmodel.cn/api/coding/paas/v4`             | Separate subscription key slot                                              |
| Z.AI Coding Plan            | `https://api.z.ai/api/coding/paas/v4`                     | Separate subscription key slot                                              |
| Kimi Code                   | `https://api.kimi.com/coding/v1`                          | Membership key; international alternative `https://api.kimi.ai/coding/v1`   |
| MiniMax API                 | `https://api.minimax.io/v1`                               | Regular key; China `.cn` and legacy `.minimaxi.com` alternatives            |
| MiniMax Token Plan / M Plan | `https://api.minimax.io/v1`                               | Subscription key, separate from regular API even on the same base           |
| Qwen (DashScope)            | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`  | Shared Singapore base; China and US alternatives; key region must match     |
| Google Gemini               | `https://generativelanguage.googleapis.com/v1beta/openai` | Gemini key and OpenAI compatibility                                         |
| Groq                        | `https://api.groq.com/openai/v1`                          | Select a chat model through discovery                                       |
| Mistral AI                  | `https://api.mistral.ai/v1`                               | Select a chat model with function calling                                   |

All presets except Anthropic use Chat Completions. MiniMax requests split reasoning fields; visible chat and archives contain plain answer text, not raw reasoning or signatures. Vizio makes separate concept-aware requests rather than continuing a provider’s internal tool execution loop.

Subscription availability depends on provider policy and supported applications. [Z.AI’s supported-tool policy](https://docs.z.ai/devpack/tool/others) and [BigModel’s plan policy](https://docs.bigmodel.cn/cn/coding-plan/overview) restrict plan benefits to approved tools; Vizio is not on their published lists. Provider approval is required. No preset impersonates another application or falls back to regular billing. [Kimi Code](https://www.kimi.com/code/docs/en/) and [MiniMax M Plan](https://platform.minimax.io/docs/m-plan/quickstart) require their own subscription credentials and account permissions.

[Qwen’s current API guide](https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope) recommends workspace-specific regional domains. Set that exact base in the relay’s `AI_BASE_URLS` configuration before using it. [MiniMax’s guide](https://platform.minimax.io/docs/guides/text-m3-function-call) currently documents `.io` and `.cn`; the pinned Schematica legacy alternative remains selectable. Regional alternatives are suggestions; the chosen URL is never changed automatically.

## Keys and history

Keys are separate per preset and remain in memory for this browser session by default. **Remember the key on this device** stores only the active preset’s key in browser storage; this is opt-in and plain browser storage, not encrypted storage. **Forget key** removes its remembered and in-memory key and invalidates capability. Turning remember off also removes its stored key. Blocked or full storage still permits session use.

Hiding the assistant retains its draft, visible conversation and connection but cancels active requests. Switching projects resets the project conversation and proposals while keeping device connection settings. Changing provider starts a fresh model-facing history boundary; earlier messages remain visible and the boundary survives reload. Keys never enter project JSON, reports, bundles, layout preferences or chat archives. Applying a proposal remains an explicit, undoable action.

## Relay and verification

Both adapters use Vizio’s same-origin relay. Custom bases require exact operator configuration via `AI_BASE_URLS`; use [relay setup](../server/README.md). The relay rejects arbitrary paths, unapproved URLs and redirects and retains request/response bounds, timeout and sanitized errors. Models and probes run only after a user action.

Automated tests use controlled responses and fake credentials. Real-account access, live model behavior, quotas and subscriptions remain unverified until the user tests their own chosen connection. Official API documentation was checked on 2026-10-12. Presets and connection setup are adapted from [Schematica at the pinned revision](https://github.com/HenryCooper86/Schematica/tree/3fe606b3d398d935cca6b4c10fa064bce32a424b); its MIT notice is preserved in [THIRD_PARTY_NOTICES](../THIRD_PARTY_NOTICES.md).
