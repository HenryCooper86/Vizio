// Panel state: provider settings, the key (memory only unless remembered), the
// conversation, one AbortController. Nothing is fetched until send().

import { useCallback, useEffect, useRef, useState } from "react";
import type { Design } from "../design/types";
import { PANEL } from "../i18n/assistant";
import { ASSISTANT_EDIT } from "../i18n/assistantEdit";
import { getPart } from "../parts/catalog";
import { runRequest, type ToolCall } from "./agent";
import { makeProposal, type Proposal } from "./changes";
import { TOOLS, createExecutor } from "./tools";
import type { Lang } from "../i18n/lang";
import { systemPrompt, trimHistory } from "./context";
import { PRESETS, checkBaseUrl, keyOptional, type PresetId, type ProviderSettings } from "./providers";
import { forget, loadSaved, save } from "./storage";
import { ChatFailure, type ChatError } from "./stream";

export type Msg = {
  role: "user" | "assistant";
  content: string;
  cutOff?: boolean;
  stopped?: boolean;
  /** What the assistant did with its tools, one line each, in order. */
  steps?: string[];
  /** The changes it proposes, until the maker applies or discards them. */
  proposal?: Proposal;
  /** Why the reply ended the way it did, when that needs saying. */
  note?: "toolless" | "refusal" | { rounds: number };
};
export type Failure = ChatError | { kind: "stream"; detail: string };

export function presetSettings(preset: PresetId): ProviderSettings {
  const p = PRESETS[preset];
  return { preset, kind: p.kind, baseUrl: p.baseUrl, model: p.model };
}

/** True when the setup form is complete enough to Start. */
export function setupReady(s: ProviderSettings, key: string): boolean {
  if ((!key.trim() && !keyOptional(s)) || !s.model.trim()) return false;
  return s.kind === "anthropic" || checkBaseUrl(s.baseUrl) === "ok";
}

/** Where the key would go: the host a request is sent to. */
export function hostOf(s: ProviderSettings): string {
  if (s.kind === "anthropic") return "api.anthropic.com";
  try {
    return new URL(s.baseUrl.trim()).host;
  } catch {
    return "";
  }
}

/** Alternating, non-empty messages: drops empties and an earlier unanswered user message. */
export function requestHistory(ms: { role: "user" | "assistant"; content: string; proposal?: Pick<Proposal, "status"> }[]) {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const raw of ms) {
    // The model is told what became of a proposal, so it never takes a discarded edit for done.
    const status = raw.proposal?.status;
    const outcome = status && status !== "pending" ? ASSISTANT_EDIT.en.outcome[status] : status ? ASSISTANT_EDIT.en.outcome.discarded : "";
    const m = { role: raw.role, content: outcome ? `${raw.content.trim() || "(proposed changes)"}\n\n${outcome}` : raw.content };
    if (!m.content.trim()) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === m.role && m.role === "user") out.pop();
    out.push({ role: m.role, content: m.content });
  }
  return out;
}

const emptyReply = (m: Msg) => m.role === "assistant" && !m.content && !m.proposal && !m.steps?.length && !m.note;
const dropEmptyTail = (ms: Msg[]) => (ms.length && emptyReply(ms[ms.length - 1]!) ? ms.slice(0, -1) : ms);

/** The status line of one tool call, in the maker's language. */
export function stepText(call: ToolCall, lang: Lang): string {
  const t = ASSISTANT_EDIT[lang].status;
  const input = (call.input && typeof call.input === "object" ? call.input : {}) as Record<string, unknown>;
  switch (call.name) {
    case "search_parts":
      return t.search(String(input.query ?? "").slice(0, 60));
    case "get_part":
      return t.part(getPart(String(input.type ?? ""))?.name ?? String(input.type ?? "").slice(0, 60));
    case "get_design":
      return t.design;
    case "run_checks":
      return t.checks;
    case "apply_edits":
      return t.edits(Array.isArray(input.ops) ? input.ops.length : 0);
    case "pin_setup_code":
      return t.code;
    default:
      return t.other(call.name.slice(0, 40));
  }
}

export function useAssistant(design: Design, lang: Lang, o: { readOnly?: boolean; onApply?(next: Design): void } = {}) {
  const saved = useRef(loadSaved()).current;
  const [settings, setSettings] = useState<ProviderSettings>(saved?.settings ?? presetSettings("claude"));
  const [key, setKey] = useState(saved?.key ?? "");
  const [remember, setRemember] = useState(!!saved);
  const [view, setView] = useState<"setup" | "chat">(saved ? "chat" : "setup");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [announce, setAnnounce] = useState("");
  // The assistant may propose changes (it has tools). Off: it only reads and answers, as it always could.
  const [canEdit, setCanEdit] = useState(true);
  const opts = useRef(o);
  opts.current = o;
  const abort = useRef<AbortController | null>(null);
  const latest = useRef({ design, lang, settings, key, messages, canEdit });
  latest.current = { design, lang, settings, key, messages, canEdit };

  const stop = useCallback((reason?: "closed") => {
    const running = abort.current !== null;
    abort.current?.abort();
    abort.current = null;
    setStreaming(false);
    setMessages((ms) => {
      const ms2 = dropEmptyTail(ms);
      const tail = ms2[ms2.length - 1];
      if (reason === "closed" && running && tail && tail.role === "assistant" && tail.content && !tail.cutOff)
        return [...ms2.slice(0, -1), { ...tail, stopped: true }];
      return ms2;
    });
  }, []);

  const reset = useCallback(() => {
    stop();
    setMessages([]);
    setFailure(null);
    setAnnounce("");
  }, [stop]);

  const designId = design.id;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reset();
  }, [designId, reset]);
  useEffect(() => () => abort.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const q = text.trim();
      const cur = latest.current;
      if (!q || abort.current) return;
      if (!setupReady(cur.settings, cur.key)) return;
      // A proposal still waiting is dropped by a new message: one draft at a time.
      const earlier = cur.messages.map((m) => (m.proposal?.status === "pending" ? { ...m, proposal: { ...m.proposal, status: "discarded" as const } } : m));
      const history = trimHistory(requestHistory([...earlier, { role: "user" as const, content: q }]));
      const ac = new AbortController();
      abort.current = ac;
      setFailure(null);
      setAnnounce("");
      setMessages([...earlier, { role: "user", content: q }, { role: "assistant", content: "" }]);
      setStreaming(true);
      const patch = (f: (m: Msg) => Msg) =>
        setMessages((ms) => (ms.length ? [...ms.slice(0, -1), f(ms[ms.length - 1]!)] : ms));
      let got = "";
      let ok = false;
      // The model edits this copy; the open design is touched only by Apply.
      const base = cur.design;
      let draft = base;
      const readOnly = !!opts.current.readOnly;
      const run = createExecutor({ getDraft: () => draft, setDraft: (d) => (draft = d), lang: cur.lang, canEdit: !readOnly });
      try {
        const r = await runRequest({
          settings: cur.settings,
          key: cur.key,
          system: systemPrompt(base, cur.lang, { edit: cur.canEdit, readOnly }),
          history,
          tools: cur.canEdit ? TOOLS : undefined,
          run,
          signal: ac.signal,
          onText: (text) => {
            got = text;
            patch((m) => ({ ...m, content: text }));
          },
          onTool: (call) => {
            const line = stepText(call, cur.lang);
            patch((m) => ({ ...m, steps: [...(m.steps ?? []), line] }));
          },
        });
        if (!ac.signal.aborted) {
          if (r.stop === "max_tokens") patch((m) => ({ ...m, cutOff: true }));
          if (r.error) setFailure({ kind: "stream", detail: r.error });
          else ok = true;
          const note: Msg["note"] = r.stop === "refusal" ? "refusal" : r.stop === "rounds" ? { rounds: r.rounds } : r.toolless ? "toolless" : undefined;
          if (note) patch((m) => ({ ...m, note }));
        }
      } catch (e) {
        if (!ac.signal.aborted) setFailure(e instanceof ChatFailure ? e.chat : { kind: "unreachable" });
      } finally {
        if (abort.current === ac) {
          // Whatever reached the draft is offered, even when the reply failed part-way (a reply the maker stopped offers nothing):
          // the maker sees exactly what it holds and may discard it.
          const proposal = makeProposal(base, draft, cur.lang);
          if (proposal) patch((m) => ({ ...m, proposal }));
          abort.current = null;
          setStreaming(false);
          // Drop an assistant bubble that never got anything.
          setMessages(dropEmptyTail);
          if (ok && (got || proposal)) setAnnounce(PANEL[cur.lang].answerDone);
        }
      }
    },
    [],
  );

  /** Applies the proposal of message `index` as one undo step, if the design is still the one it was made from. */
  const settle = useCallback((index: number, how: "apply" | "discard") => {
    const cur = latest.current;
    const p = cur.messages[index]?.proposal;
    if (!p || p.status !== "pending") return;
    let status: Proposal["status"] = "discarded";
    if (how === "apply") {
      const fresh = cur.design === p.base && !opts.current.readOnly && !!opts.current.onApply;
      if (fresh) opts.current.onApply!(p.draft);
      status = fresh ? "applied" : "stale";
    }
    setMessages((ms) => ms.map((m, i) => (i === index && m.proposal ? { ...m, proposal: { ...m.proposal, status } } : m)));
    const t = ASSISTANT_EDIT[cur.lang].proposal;
    setAnnounce(status === "applied" ? t.applied : status === "stale" ? t.stale : t.discarded);
  }, []);

  const start = useCallback(() => {
    const cur = latest.current;
    if (!setupReady(cur.settings, cur.key)) return;
    // Trimmed once on entry: what is kept is what the request header carries.
    const k = cur.key.trim();
    if (k !== cur.key) setKey(k);
    if (remember) save(cur.settings, k);
    else forget();
    setView("chat");
  }, [remember]);

  const forgetKey = useCallback(() => {
    forget();
    setKey("");
    setRemember(false);
  }, []);

  return {
    settings, setSettings, key, setKey, remember, setRemember, view, setView,
    messages, streaming, failure, announce, send, stop, reset, start, forgetKey,
    canEdit, setCanEdit, settle,
  };
}
