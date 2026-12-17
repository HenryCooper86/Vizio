// The words of the assistant's floating panel (ruling R213, after
// Schematica's): its header, the provider status line, the intro and action
// cards, the thread's own rows, the options under it, the usage line, the
// settings sheet, the saved conversations and the preview dialog. Part names,
// warning texts, file names and numbers come in as parameters.

import type { SkillId } from "../assistant/skills";
import type { Effort, PresetId } from "../assistant/providers";
import type { Lang } from "./lang";

export type ConnectionState = "unset" | "untested" | "ready" | "single";

export interface AssistantPanelMessages {
  history: string;
  newThread: string;
  fold: string;
  unfold: string;
  closeTitle: string;
  /** The header is the handle: its name for a keyboard user. */
  move: string;
  /** The drag header's role description and the hint a screen reader reads after it. */
  moveRole: string;
  moveHint: string;
  states: Record<ConnectionState, string>;
  statusTitle(meta: string, state: string): string;
  noModel: string;
  intro: string;
  skillName: Record<SkillId, string>;
  skillDesc: Record<SkillId, string>;
  /** What each action card puts in the box or sends. */
  prompts: {
    build: string;
    fix: string;
    review: string;
    wire(part: string): string;
    wireAsk: string;
    power: string;
    part: string;
    code: string;
    explain: string;
  };
  noWarnings: string;
  thinking: string;
  undoThis: string;
  showChanges: string;
  applied: string;
  discarded: string;
  stale: string;
  /** An own part the reply made is in the design but the library could not keep it. */
  ownNotKept(names: string): string;
  noReply: string;
  stopped: string;
  /** A user message's attached documents: "Sources: a.pdf (1,200/9,000)". */
  sources(list: string): string;
  source(name: string, used: number, total: number, partial: boolean): string;
  notJson: string;
  setUpFirst: string;
  options: string;
  sourceCount(n: number): string;
  previewSwitch: string;
  skill: string;
  automatic: string;
  composer: string;
  placeholder: string;
  hintSend: string;
  hintBreak: string;
  sendTitle: string;
  stopTitle: string;
  usage(input: number, output: number, cached: number, cost: number | null): string;
  usageLast(last: string, thread: string): string;
  usageThread(thread: string): string;
  // The settings sheet.
  apiKey: string;
  keyPlaceholder: string;
  noKeyNeeded: string;
  showKey: string;
  hideKey: string;
  effort: string;
  efforts: Record<Effort, string>;
  save: string;
  test: string;
  listModels: string;
  testing(model: string): string;
  testOk: string;
  testSingle: string;
  testFailed(error: string): string;
  listed(n: number): string;
  listedNone: string;
  listFailed(error: string): string;
  saved: string;
  needMore: string;
  keyForgotten: string;
  docsLink: string;
  help: Record<PresetId, string>;
  privacy(provider: string): string;
  // History.
  conversations: string;
  back: string;
  historyNote: string;
  search: string;
  empty: string;
  noMatch: string;
  untitled: string;
  untitledDesign: string;
  draft(text: string): string;
  deleteLabel(title: string): string;
  confirmDelete: string;
  deleteYes: string;
  deleteNo: string;
  reopened: string;
  historyFailed: string;
  // The preview dialog.
  previewTitle: string;
  previewLead: string;
  outcome: string;
  fixed(what: string): string;
  still(what: string): string;
  deletedOnly(parts: string, what: string): string;
  newProblem(what: string): string;
  newTodo(what: string): string;
  deletes(n: number): string;
  before: string;
  after: string;
  beforeAlt: string;
  afterAlt: string;
  nothingPlaced: string;
  changes: string;
  checks: string;
  checkCount(problems: number, todos: number): string;
  problem: string;
  todo: string;
  none: string;
  discard: string;
  apply: string;
  staleNote: string;
  partsJoin(names: string[]): string;
}

const n = (x: number) => x.toLocaleString("en-US");
const money = (c: number) => c.toFixed(c < 0.01 ? 4 : 2);

const EN: AssistantPanelMessages = {
  history: "Conversation history",
  newThread: "New thread",
  fold: "Fold the assistant",
  unfold: "Unfold the assistant",
  closeTitle: "Close (A)",
  move: "Assistant",
  moveRole: "movable card header",
  moveHint: "Drag here, or press the arrow keys, to move the card.",
  states: { unset: "Set up", untested: "Untested", ready: "Ready", single: "Single-shot" },
  statusTitle: (meta, state) => `${meta} · ${state}. Press for settings.`,
  noModel: "no model",
  intro: "Describe a robot and it builds it; ask for a change or a fix and it makes it. Every reply is a single undo step.",
  skillName: {
    build: "Build from a description",
    fix: "Fix warnings",
    review: "Review my wiring",
    code: "Write code",
    part: "Make a part from a datasheet",
    power: "Plan the power",
    wire: "Wire a part",
    explain: "Explain my design",
  },
  skillDesc: {
    build: "Parts and wiring from a few lines",
    fix: "Clear the problems and to-dos",
    review: "A read-through; nothing changes",
    code: "A first program for your board",
    part: "Attach the datasheet first",
    power: "Supplies, batteries and the budget",
    wire: "The selected part, to the board",
    explain: "What each part and wire does",
  },
  prompts: {
    build: "Build this for me: ",
    fix: "Fix the warnings in my design. Change only what each warning's fix calls for, then tell me what is left.",
    review: "Review my wiring: power, logic levels and each part's pins, most serious first. Don't change anything.",
    wire: (part) => `Wire ${part} for me.`,
    wireAsk: "Wire this part for me: ",
    power: "Plan the power for my design: what feeds each part, and whether the supplies and batteries are enough.",
    part: "Make one of my own parts from the attached datasheet: ",
    code: "Write a short program for my board that tries out each part I've wired. Start from the starter program.",
    explain: "Explain my design: what each part does and how it is wired.",
  },
  noWarnings: "Your design has no warnings to fix.",
  thinking: "Thinking",
  undoThis: "Undo this",
  showChanges: "Show changes",
  applied: "Draft applied.",
  discarded: "The draft was discarded; your design is unchanged.",
  stale: "Your design changed while the assistant worked, so its draft was not applied.",
  ownNotKept: (names) => `The change was applied, but ${names} could not be kept in Your parts (the list is full or this browser would not save it). The part is still in this design.`,
  noReply: "(no reply)",
  stopped: "(Stopped.)",
  sources: (list) => `Sources: ${list}`,
  source: (name, used, total, partial) => `${name} (${n(used)}/${n(total)} characters${partial ? ", partial" : ""})`,
  notJson: "The model didn't answer with a plan Vizio could read, twice. Try again, or choose a model with tool calling.",
  setUpFirst: "Add a provider and key first.",
  options: "Options & sources",
  sourceCount: (c) => (c === 1 ? " · 1 source" : ` · ${c} sources`),
  previewSwitch: "Preview changes before applying",
  skill: "Skill",
  automatic: "Automatic",
  composer: "Message the assistant",
  placeholder: "Describe a robot, or ask for a change",
  hintSend: "send",
  hintBreak: "new line",
  sendTitle: "Send (Enter)",
  stopTitle: "Stop the request",
  usage: (i, o, c, cost) => `${n(i)} in · ${n(o)} out${c ? ` · ${n(c)} cached` : ""}${cost !== null ? ` · ≈ $${money(cost)} (estimate)` : ""}`,
  usageLast: (last, thread) => `last: ${last} · thread: ${thread}`,
  usageThread: (thread) => `thread: ${thread}`,
  apiKey: "API key",
  keyPlaceholder: "paste your key",
  noKeyNeeded: "no key needed",
  showKey: "Show key",
  hideKey: "Hide key",
  effort: "Effort",
  efforts: { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high" },
  save: "Save",
  test: "Test connection",
  listModels: "List models",
  testing: (model) => `Connecting to ${model}…`,
  testOk: "Connected. This model calls tools.",
  testSingle: "Connected. This model can't call tools, so the assistant will answer in one plan (single-shot).",
  testFailed: (error) => `Test failed: ${error}`,
  listed: (c) => (c === 1 ? "1 model listed; pick it in the Model field." : `${c} models listed; pick one in the Model field.`),
  listedNone: "The endpoint listed no models. Choose a suggestion or type a model id from your account.",
  listFailed: (error) => `Could not list models: ${error}`,
  saved: "Settings saved.",
  needMore: "Add a model and, for this provider, a key.",
  keyForgotten: "Key forgotten.",
  docsLink: "Where to get a key",
  help: {
    claude: "Claude answers calls from this page. Make a key in the Anthropic Console; Opus 5.5 is the default model.",
    deepseek: "DeepSeek's API is OpenAI-compatible. Make a key on its platform.",
    "qwen-cn": "Alibaba Cloud Model Studio (Beijing). Make a key in its console.",
    "qwen-intl": "Alibaba Cloud Model Studio (international). Make a key in its console.",
    "kimi-cn": "Moonshot's Kimi, China site. Type a model id from your account.",
    "kimi-intl": "Moonshot's Kimi, international site. Type a model id from your account.",
    "zhipu-intl": "Zhipu GLM on z.ai. Type a model id from your account.",
    openai: "OpenAI's API. Type a model id, or press List models.",
    openrouter: "OpenRouter reaches many models with one key. Press List models to choose.",
    gemini: "Google Gemini through its OpenAI-compatible address. Make a key in Google AI Studio.",
    groq: "Groq's OpenAI-compatible API. Make a key in the Groq console.",
    mistral: "Mistral AI's API. Make a key in its console.",
    minimax: "MiniMax's OpenAI-compatible API. Make a key in its console.",
    ollama: "A model running on this computer through Ollama; no key needed.",
    custom: "Any server with an OpenAI-compatible /chat/completions that accepts calls from this site.",
  },
  privacy: (p) =>
    `Your design (parts, wiring and warnings), your messages and attached documents' text are sent to ${p} with your key. Vizio has no server and doesn't see them. The key is stored in this browser only when you choose Remember.`,
  conversations: "Conversations",
  back: "Back to conversation",
  historyNote: "Saved in this browser only. Clearing site data removes this history. Reopening a conversation doesn't bring back its design or attached documents.",
  search: "Search conversations",
  empty: "No saved conversations yet. Send a message to start one.",
  noMatch: "No matching conversations.",
  untitled: "Untitled conversation",
  untitledDesign: "Untitled design",
  draft: (text) => `Draft: ${text}`,
  deleteLabel: (title) => `Delete conversation: ${title}`,
  confirmDelete: "Delete this conversation from this browser?",
  deleteYes: "Delete",
  deleteNo: "Keep",
  reopened: "Reopened conversation. New requests use the design that is open now. Add documents again if needed.",
  historyFailed: "Conversation history could not be saved on this device. Keep this tab open to keep unsaved messages.",
  previewTitle: "Preview the assistant's changes",
  previewLead: "Your design is unchanged. Look over the draft before applying it.",
  outcome: "Outcome",
  fixed: (what) => `Fixed: ${what}`,
  still: (what) => `Still reported: ${what}`,
  deletedOnly: (parts, what) => `Cleared only by deleting ${parts}: ${what}`,
  newProblem: (what) => `New problem: ${what}`,
  newTodo: (what) => `New to-do: ${what}`,
  deletes: (c) => (c === 1 ? "This draft deletes 1 thing" : `This draft deletes ${c} things`),
  before: "Before",
  after: "After",
  beforeAlt: "Your design now",
  afterAlt: "Your design with the changes",
  nothingPlaced: "(nothing placed)",
  changes: "Changes",
  checks: "Checks before and after",
  checkCount: (p, t) => `${p === 1 ? "1 problem" : `${p} problems`}, ${t} to finish`,
  problem: "Problem",
  todo: "To finish",
  none: "No warnings",
  discard: "Discard draft",
  apply: "Apply changes",
  staleNote: "Your design changed after this draft was made, so it can't be applied. Ask again for a new one.",
  partsJoin: (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`),
};

const ZH: AssistantPanelMessages = {
  history: "对话记录",
  newThread: "新对话",
  fold: "收起助手",
  unfold: "展开助手",
  closeTitle: "关闭（A）",
  move: "助手",
  moveRole: "可移动的卡片标题栏",
  moveHint: "拖动这里，或按方向键，来移动卡片。",
  states: { unset: "待设置", untested: "未测试", ready: "就绪", single: "单次模式" },
  statusTitle: (meta, state) => `${meta} · ${state}。按下打开设置。`,
  noModel: "未选模型",
  intro: "描述一个机器人，它就会搭建出来；让它修改或修复，它就会动手。每次回复都是一步撤销。",
  skillName: {
    build: "按描述搭建",
    fix: "修复警告",
    review: "审查我的接线",
    code: "编写代码",
    part: "按数据手册制作元件",
    power: "规划供电",
    wire: "连接一个元件",
    explain: "讲解我的设计",
  },
  skillDesc: {
    build: "用几句话得到元件和接线",
    fix: "清除问题和待办",
    review: "只看不改",
    code: "为你的主板写第一个程序",
    part: "请先附上数据手册",
    power: "电源、电池和供电预算",
    wire: "把选中的元件接到主板",
    explain: "每个元件和每条导线的作用",
  },
  prompts: {
    build: "帮我搭建：",
    fix: "修复我设计里的警告。只做每条警告的解决方法要求的修改，然后告诉我还剩什么。",
    review: "审查我的接线：供电、逻辑电平和每个元件的引脚，最严重的先说。不要改动任何地方。",
    wire: (part) => `帮我把 ${part} 接好。`,
    wireAsk: "帮我接这个元件：",
    power: "为我的设计规划供电：每个元件由什么供电，电源和电池是否够用。",
    part: "根据附上的数据手册，制作一个我自己的元件：",
    code: "为我的主板写一小段程序，把我接好的每个元件都试一遍。请从入门程序开始。",
    explain: "讲解我的设计：每个元件做什么，它是怎么接的。",
  },
  noWarnings: "你的设计没有需要修复的警告。",
  thinking: "思考中",
  undoThis: "撤销这一步",
  showChanges: "显示改动",
  applied: "草稿已应用。",
  discarded: "草稿已放弃；你的设计没有改变。",
  stale: "助手工作期间你的设计变了，所以没有应用它的草稿。",
  ownNotKept: (names) => `改动已应用，但${names}没能保存到“你的元件”（列表已满，或这个浏览器不让保存）。这个元件仍在当前设计里。`,
  noReply: "（没有回复）",
  stopped: "（已停止。）",
  sources: (list) => `资料：${list}`,
  source: (name, used, total, partial) => `${name}（${n(used)}/${n(total)} 个字符${partial ? "，部分" : ""}）`,
  notJson: "模型两次都没有给出 Vizio 能读懂的方案。请再试一次，或换一个支持工具调用的模型。",
  setUpFirst: "请先设置服务商和密钥。",
  options: "选项和资料",
  sourceCount: (c) => ` · ${c} 份资料`,
  previewSwitch: "应用前先预览修改",
  skill: "技能",
  automatic: "自动",
  composer: "给助手发消息",
  placeholder: "描述一个机器人，或提出修改",
  hintSend: "发送",
  hintBreak: "换行",
  sendTitle: "发送（Enter）",
  stopTitle: "停止请求",
  usage: (i, o, c, cost) => `输入 ${n(i)} · 输出 ${n(o)}${c ? ` · 缓存 ${n(c)}` : ""}${cost !== null ? ` · 约 $${money(cost)}（估算）` : ""}`,
  usageLast: (last, thread) => `本次：${last} · 本对话：${thread}`,
  usageThread: (thread) => `本对话：${thread}`,
  apiKey: "API 密钥",
  keyPlaceholder: "粘贴你的密钥",
  noKeyNeeded: "不需要密钥",
  showKey: "显示密钥",
  hideKey: "隐藏密钥",
  effort: "思考力度",
  efforts: { low: "低", medium: "中", high: "高", xhigh: "极高" },
  save: "保存",
  test: "测试连接",
  listModels: "列出模型",
  testing: (model) => `正在连接 ${model}…`,
  testOk: "已连接。这个模型可以调用工具。",
  testSingle: "已连接。这个模型不能调用工具，助手会用一次给出完整方案的单次模式回答。",
  testFailed: (error) => `测试失败：${error}`,
  listed: (c) => `列出了 ${c} 个模型；请在“模型”一栏里选择。`,
  listedNone: "接口没有列出模型。请选一个建议的模型，或输入你账户里的模型 ID。",
  listFailed: (error) => `无法列出模型：${error}`,
  saved: "设置已保存。",
  needMore: "请填写模型，以及这个服务商需要的密钥。",
  keyForgotten: "已忘记密钥。",
  docsLink: "在哪里获取密钥",
  help: {
    claude: "Claude 接受来自这个页面的请求。请在 Anthropic 控制台创建密钥；默认模型是 Opus 5.5。",
    deepseek: "DeepSeek 的接口与 OpenAI 兼容。请在它的开放平台创建密钥。",
    "qwen-cn": "阿里云百炼（北京）。请在它的控制台创建密钥。",
    "qwen-intl": "阿里云百炼（国际）。请在它的控制台创建密钥。",
    "kimi-cn": "月之暗面 Kimi 中国站。请输入你账户里的模型 ID。",
    "kimi-intl": "月之暗面 Kimi 国际站。请输入你账户里的模型 ID。",
    "zhipu-intl": "z.ai 上的智谱 GLM。请输入你账户里的模型 ID。",
    openai: "OpenAI 的接口。请输入模型 ID，或按“列出模型”。",
    openrouter: "OpenRouter 用一个密钥连接很多模型。按“列出模型”来选择。",
    gemini: "通过 Google Gemini 与 OpenAI 兼容的地址连接。请在 Google AI Studio 创建密钥。",
    groq: "Groq 与 OpenAI 兼容的接口。请在 Groq 控制台创建密钥。",
    mistral: "Mistral AI 的接口。请在它的控制台创建密钥。",
    minimax: "MiniMax 与 OpenAI 兼容的接口。请在它的控制台创建密钥。",
    ollama: "通过 Ollama 在这台电脑上运行的模型，不需要密钥。",
    custom: "任何提供与 OpenAI 兼容的 /chat/completions、并接受来自这个网站请求的服务器。",
  },
  privacy: (p) => `你的设计（元件、接线和警告）、你的消息以及附加资料的文字，会用你的密钥发送给 ${p}。Vizio 没有服务器，也看不到这些内容。只有你选择记住时，密钥才会保存在这个浏览器里。`,
  conversations: "对话",
  back: "返回对话",
  historyNote: "只保存在这个浏览器里。清除网站数据会删除这些记录。重新打开一段对话不会恢复它当时的设计或附加资料。",
  search: "搜索对话",
  empty: "还没有保存的对话。发送一条消息就会开始一段。",
  noMatch: "没有匹配的对话。",
  untitled: "未命名对话",
  untitledDesign: "未命名设计",
  draft: (text) => `草稿：${text}`,
  deleteLabel: (title) => `删除对话：${title}`,
  confirmDelete: "从这个浏览器删除这段对话？",
  deleteYes: "删除",
  deleteNo: "保留",
  reopened: "已重新打开对话。新的请求使用现在打开的设计。如有需要，请重新添加资料。",
  historyFailed: "无法在这台设备上保存对话记录。请保持这个标签页打开，以免丢失未保存的消息。",
  previewTitle: "预览助手的修改",
  previewLead: "你的设计还没有改变。请先查看草稿，再决定是否应用。",
  outcome: "结果",
  fixed: (what) => `已修复：${what}`,
  still: (what) => `仍然存在：${what}`,
  deletedOnly: (parts, what) => `只是因为删除了 ${parts} 才消失：${what}`,
  newProblem: (what) => `新问题：${what}`,
  newTodo: (what) => `新待办：${what}`,
  deletes: (c) => `这份草稿会删除 ${c} 项`,
  before: "修改前",
  after: "修改后",
  beforeAlt: "你现在的设计",
  afterAlt: "包含修改的设计",
  nothingPlaced: "（没有放置任何元件）",
  changes: "改动",
  checks: "修改前后的检查",
  checkCount: (p, t) => `${p} 个问题，${t} 个待办`,
  problem: "问题",
  todo: "待办",
  none: "没有警告",
  discard: "放弃草稿",
  apply: "应用修改",
  staleNote: "这份草稿生成之后你的设计又变了，所以无法应用。请重新提问，生成新的草稿。",
  partsJoin: (names) => names.join("、"),
};

export const ASSISTANT_PANEL: Record<Lang, AssistantPanelMessages> = { en: EN, zh: ZH };
