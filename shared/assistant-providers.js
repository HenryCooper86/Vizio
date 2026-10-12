// Provider presets adapted from Schematica at 3fe606b (MIT).
// See THIRD_PARTY_NOTICES.md. Official documentation checked 2026-10-12.
// Suggestions are hints; account access and tools require a connection test.
const preset = (id, name, baseUrl, models, docsUrl, help, options = {}) => Object.freeze({
  id, name, adapter: 'openai', baseUrl, baseUrls: [], models, modelList: true, docsUrl, help, ...options,
});
const planHelp = 'Subscription access is limited to provider-approved tools. Vizio is not on the published supported list; obtain provider approval. This preset never falls back to the regular billing route.';
export const PROVIDERS = Object.freeze([
  preset('anthropic', 'Anthropic (Claude)', 'https://api.anthropic.com', ['claude-sonnet-5','claude-haiku-4-5'], 'https://platform.claude.com/docs/en/api/overview', 'Use a Claude API key. List models checks account availability.', {adapter:'anthropic'}),
  preset('openai', 'OpenAI-compatible', 'https://api.openai.com/v1', [], 'https://developers.openai.com/api/reference/resources/chat', 'Use a chat-completions API with function calling. Custom bases, including https://ollama.com/v1, must be enabled by the server operator.'),
  preset('openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1', [], 'https://openrouter.ai/docs/api/api-reference/models/get-models', 'Use an OpenRouter key. List models to choose a model, then test tool support.'),
  preset('zai', 'Z.AI (GLM)', 'https://api.z.ai/api/paas/v4', ['glm-5.3','glm-5.3-flash'], 'https://docs.z.ai/guides/overview/quick-start', 'Regular Z.AI API billing. Use the separate Coding Plan preset for subscription keys.', {modelList:false}),
  preset('kimi', 'Kimi (Moonshot)', 'https://api.moonshot.ai/v1', ['kimi-k3'], 'https://platform.kimi.ai/docs/overview', 'Use a Moonshot API key for the regular API. Kimi Code membership keys use the separate preset.'),
  preset('deepseek', 'DeepSeek', 'https://api.deepseek.com', ['deepseek-flash','deepseek-v4-pro'], 'https://api-docs.deepseek.com/', 'Use a DeepSeek API key. List models for your account.'),
  preset('bigmodel', 'BigModel (GLM API)', 'https://open.bigmodel.cn/api/paas/v4', ['glm-5.3','glm-5.3-flash'], 'https://docs.bigmodel.cn/', 'Regular BigModel API billing. Coding Plan keys use the separate preset.', {modelList:false}),
  preset('bigmodel-coding', 'BigModel Coding Plan', 'https://open.bigmodel.cn/api/coding/paas/v4', ['glm-5.3','glm-5.3-flash'], 'https://docs.bigmodel.cn/cn/coding-plan/overview', planHelp, {modelList:false}),
  preset('zai-coding', 'Z.AI Coding Plan', 'https://api.z.ai/api/coding/paas/v4', ['glm-5.3','glm-5.3-flash'], 'https://docs.z.ai/devpack/tool/others', planHelp, {modelList:false}),
  preset('kimi-code', 'Kimi Code (Coding Plan)', 'https://api.kimi.com/coding/v1', ['kimi-for-coding'], 'https://www.kimi.com/code/docs/en/', 'Use a Kimi Code membership key, not a Moonshot API key. Match your account region and supported-tool policy.', {baseUrls:['https://api.kimi.ai/coding/v1']}),
  preset('minimax', 'MiniMax API', 'https://api.minimax.io/v1', ['MiniMax-M3'], 'https://platform.minimax.io/docs/guides/text-m3-function-call', 'Use a standard API key. Match your account region: international .io, China .cn, or legacy .minimaxi.com. Subscription keys use the separate preset.', {modelList:false, baseUrls:['https://api.minimax.cn/v1','https://api.minimaxi.com/v1'], requestOptions:{reasoning_split:true}}),
  preset('minimax-token', 'MiniMax Token Plan / M Plan', 'https://api.minimax.io/v1', ['MiniMax-M3','MiniMax-M3.1-Flash-Preview'], 'https://platform.minimax.io/docs/m-plan/quickstart', 'Use a subscription key, not a regular API key. Region, models and quotas depend on your plan.', {modelList:false, baseUrls:['https://api.minimax.cn/v1','https://api.minimaxi.com/v1'], requestOptions:{reasoning_split:true}}),
  preset('qwen', 'Qwen (DashScope)', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', ['qwen-plus','qwen3.8-max'], 'https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope', 'Match the region where your Model Studio key was created. These are shared regional bases; new workspace-specific URLs must be enabled by the server operator. Use a regular API key, not a Coding Plan key.', {baseUrls:['https://dashscope.aliyuncs.com/compatible-mode/v1','https://dashscope-us.aliyuncs.com/compatible-mode/v1']}),
  preset('gemini', 'Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', ['gemini-3.8-flash'], 'https://ai.google.dev/gemini-api/docs/openai', 'Use a Gemini API key from Google AI Studio. List models through its OpenAI-compatible endpoint.'),
  preset('groq', 'Groq', 'https://api.groq.com/openai/v1', [], 'https://console.groq.com/docs/openai', 'Use a Groq API key. List models, then test the selected model for tool calling.'),
  preset('mistral', 'Mistral AI', 'https://api.mistral.ai/v1', ['mistral-small-latest'], 'https://docs.mistral.ai/api/endpoint/chat', 'Use a Mistral API key. Choose a chat model and test its tool support.'),
]);
export const providerById = id => PROVIDERS.find(provider => provider.id === id);
