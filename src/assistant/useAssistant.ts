// Panel state: provider settings, the key (memory only unless remembered), the
// conversation, one AbortController. Nothing is fetched until send().

import { useCallback, useEffect, useRef, useState } from "react";
import type { Design } from "../design/types";
import { PANEL } from "../i18n/assistant";
import type { Lang } from "../i18n/lang";
import { systemPrompt, trimHistory } from "./context";
import { PRESETS, buildRequest, checkBaseUrl, keyOptional, type PresetId, type ProviderSettings } from "./providers";
import { forget, loadSaved, save } from "./storage";
import { ChatFailure, streamChat, type ChatError } from "./stream";

export type Msg = { role: "user" | "assistant"; content: string; cutOff?: boolean; stopped?: boolean };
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
export function requestHistory(ms: { role: "user" | "assistant"; content: string }[]) {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of ms) {
    if (!m.content.trim()) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === m.role && m.role === "user") out.pop();
    out.push({ role: m.role, content: m.content });
  }
  return out;
}

const dropEmptyTail = (ms: Msg[]) =>
  ms.length && ms[ms.length - 1]!.role === "assistant" && !ms[ms.length - 1]!.content ? ms.slice(0, -1) : ms;

export function useAssistant(design: Design, lang: Lang) {
  const saved = useRef(loadSaved()).current;
  const [settings, setSettings] = useState<ProviderSettings>(saved?.settings ?? presetSettings("claude"));
  const [key, setKey] = useState(saved?.key ?? "");
  const [remember, setRemember] = useState(!!saved);
  const [view, setView] = useState<"setup" | "chat">(saved ? "chat" : "setup");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [announce, setAnnounce] = useState("");
  const abort = useRef<AbortController | null>(null);
  const latest = useRef({ design, lang, settings, key, messages });
  latest.current = { design, lang, settings, key, messages };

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
      const history = trimHistory(requestHistory([...cur.messages, { role: "user" as const, content: q }]));
      const ac = new AbortController();
      abort.current = ac;
      setFailure(null);
      setAnnounce("");
      setMessages([...cur.messages, { role: "user", content: q }, { role: "assistant", content: "" }]);
      setStreaming(true);
      const patch = (f: (m: Msg) => Msg) =>
        setMessages((ms) => (ms.length ? [...ms.slice(0, -1), f(ms[ms.length - 1]!)] : ms));
      let got = "";
      let ok = false;
      try {
        const req = buildRequest(cur.settings, cur.key, systemPrompt(cur.design, cur.lang), history);
        for await (const ev of streamChat(req, cur.settings.kind, ac.signal)) {
          if (ac.signal.aborted) break;
          if (ev.type === "text") {
            got += ev.text;
            const g = got;
            patch((m) => ({ ...m, content: g }));
          } else if (ev.type === "cut-off") patch((m) => ({ ...m, cutOff: true }));
          else if (ev.type === "error") setFailure({ kind: "stream", detail: ev.message });
          else if (ev.type === "done") ok = true;
        }
      } catch (e) {
        if (!ac.signal.aborted) setFailure(e instanceof ChatFailure ? e.chat : { kind: "unreachable" });
      } finally {
        if (abort.current === ac) {
          abort.current = null;
          setStreaming(false);
          // Drop an assistant bubble that never got text.
          if (!got) setMessages(dropEmptyTail);
          if (ok && got) setAnnounce(PANEL[cur.lang].answerDone);
        }
      }
    },
    [],
  );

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
  };
}
