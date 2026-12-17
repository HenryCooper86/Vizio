// The provider settings sheet over the panel's body (after Schematica's
// assistant-settings): provider, model with suggestions, base URL, key with
// show/hide, remember, effort for Claude 5.x, Save, Test connection, List
// models, Forget key, the provider's help and the privacy note. The form is
// the sheet's own until Save; a key typed for one host never follows the
// address to another.

import { CircleAlert, CircleCheck, Eye, EyeOff } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { PANEL } from "../i18n/assistant";
import { ASSISTANT_PANEL } from "../i18n/assistantPanel";
import type { Lang } from "../i18n/lang";
import { listModels, probeTools } from "./connection";
import { EFFORTS, PRESETS, checkBaseUrl, keyOptional, usesEffort, type PresetId, type ProviderSettings } from "./providers";
import type { StoredSettings } from "./settings";
import { ChatFailure } from "./stream";
import { failText, hostOf, presetSettings, providerName, sameConnection } from "./useAssistant";

type Result = { kind: "ok" | "warn" | "err" | "wait"; text: string };

type Props = {
  lang: Lang;
  settings: StoredSettings;
  keyValue: string;
  /** Returns true when the saved values are enough to send. */
  onSave(form: ProviderSettings, key: string, remember: boolean, tested: boolean | null): boolean;
  onProbe(form: ProviderSettings, key: string, tools: boolean): void;
  onForget(): void;
  /** Why the sheet opened by itself (a rejected key), shown until something else is said. */
  notice?: string;
};

const formOf = (s: ProviderSettings): ProviderSettings => ({ preset: s.preset, kind: s.kind, baseUrl: s.baseUrl, model: s.model, effort: s.effort });

export function SettingsSheet({ lang, settings, keyValue, onSave, onProbe, onForget, notice }: Props) {
  const m = PANEL[lang];
  const t = ASSISTANT_PANEL[lang];
  const uid = useId();
  const [form, setForm] = useState<ProviderSettings>(() => formOf(settings));
  const [key, setKey] = useState(keyValue);
  const [remember, setRemember] = useState(settings.remember);
  const [shown, setShown] = useState(false);
  const [result, setResult] = useState<Result | null>(() => (notice ? { kind: "err", text: notice } : null));
  const [models, setModels] = useState<string[]>(PRESETS[settings.preset].models);
  const [testing, setTesting] = useState(false);
  const [listing, setListing] = useState(false);
  const tested = useRef<{ form: ProviderSettings; key: string; tools: boolean } | null>(null);
  // Any edit makes a running test's or listing's answer stale.
  const version = useRef(0);
  const ac = useRef<AbortController | null>(null);
  useEffect(() => () => ac.current?.abort(), []);
  const keyField = useRef<HTMLInputElement>(null);
  useEffect(() => keyField.current?.focus(), []);

  const preset = PRESETS[form.preset];
  const label = (id: PresetId) => m.preset[id] ?? PRESETS[id].label;
  const edit = (next: ProviderSettings) => {
    version.current++;
    tested.current = null;
    setResult(null);
    // A key typed for one host never follows the address to another.
    if (hostOf(next) !== hostOf(form)) setKey("");
    setForm(next);
  };
  const urlBad = form.kind === "openai" && form.baseUrl.trim() !== "" && checkBaseUrl(form.baseUrl) !== "ok";
  // Test and List models send the key to the address, so they wait for a good one.
  const urlUnusable = form.kind === "openai" && checkBaseUrl(form.baseUrl) !== "ok";
  const noKey = keyOptional(form);

  const save = (e: FormEvent) => {
    e.preventDefault();
    const k = key.trim();
    const probe = tested.current && sameConnection(tested.current.form, form) && tested.current.key === k ? tested.current.tools : null;
    const ok = onSave(form, k, remember, probe);
    setResult(ok ? { kind: "ok", text: t.saved } : { kind: "warn", text: t.needMore });
  };

  const errorOf = (err: unknown) => (err instanceof ChatFailure ? failText(err.chat, lang, form) : String((err as Error)?.message ?? err));

  const test = async () => {
    const v = version.current;
    const k = key.trim();
    const f = form;
    ac.current?.abort();
    const ctl = new AbortController();
    ac.current = ctl;
    setTesting(true);
    setResult({ kind: "wait", text: t.testing(f.model || t.noModel) });
    try {
      const tools = await probeTools(f, k, ctl.signal);
      if (v !== version.current) return;
      tested.current = { form: f, key: k, tools };
      onProbe(f, k, tools);
      setResult({ kind: tools ? "ok" : "warn", text: tools ? t.testOk : t.testSingle });
    } catch (err) {
      if (v !== version.current || ctl.signal.aborted) return;
      setResult({ kind: "err", text: t.testFailed(errorOf(err)) });
    } finally {
      if (ac.current === ctl) ac.current = null;
      setTesting(false);
    }
  };

  const list = async () => {
    const v = version.current;
    ac.current?.abort();
    const ctl = new AbortController();
    ac.current = ctl;
    setListing(true);
    try {
      const names = await listModels(form, key.trim(), ctl.signal);
      if (v !== version.current) return;
      if (names.length) setModels(names);
      setResult(names.length ? { kind: "ok", text: t.listed(names.length) } : { kind: "warn", text: t.listedNone });
    } catch (err) {
      if (v !== version.current || ctl.signal.aborted) return;
      setResult({ kind: "err", text: t.listFailed(errorOf(err)) });
    } finally {
      if (ac.current === ctl) ac.current = null;
      setListing(false);
    }
  };

  const forget = () => {
    version.current++;
    tested.current = null;
    onForget();
    setKey("");
    setRemember(false);
    setResult({ kind: "ok", text: t.keyForgotten });
  };

  return (
    <form className="assistant-settings" data-assistant-settings="" onSubmit={save}>
      <label>
        <span>{m.provider}</span>
        <select
          value={form.preset}
          onChange={(e) => {
            const next = presetSettings(e.target.value as PresetId);
            setModels(PRESETS[next.preset].models);
            edit({ ...next, effort: form.effort });
          }}
        >
          {(Object.keys(PRESETS) as PresetId[]).map((id) => (
            <option key={id} value={id}>
              {label(id)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{m.model}</span>
        <input
          type="text"
          className="assistant-mono"
          list={`${uid}-models`}
          value={form.model}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => edit({ ...form, model: e.target.value })}
        />
        <datalist id={`${uid}-models`}>
          {models.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </label>
      {form.kind === "openai" && (
        <label>
          <span>{m.baseUrl}</span>
          <input type="text" className="assistant-mono" value={form.baseUrl} spellCheck={false} autoComplete="off" onChange={(e) => edit({ ...form, baseUrl: e.target.value })} />
          {urlBad && <span className="field-error">{m.baseUrlBad}</span>}
        </label>
      )}
      <div className="assistant-field">
        <label htmlFor={`${uid}-key`}>{m.key}</label>
        <span className="assistant-keywrap">
          <input
            id={`${uid}-key`}
            ref={keyField}
            type={shown ? "text" : "password"}
            className="assistant-mono"
            autoComplete="off"
            spellCheck={false}
            disabled={noKey}
            placeholder={noKey ? t.noKeyNeeded : t.keyPlaceholder}
            value={key}
            onChange={(e) => {
              version.current++;
              tested.current = null;
              setKey(e.target.value);
            }}
          />
          <button
            type="button"
            className="assistant-icon-btn"
            disabled={noKey}
            aria-label={shown ? t.hideKey : t.showKey}
            title={shown ? t.hideKey : t.showKey}
            onClick={() => setShown((x) => !x)}
          >
            {shown ? <EyeOff aria-hidden size={15} /> : <Eye aria-hidden size={15} />}
          </button>
        </span>
      </div>
      <label className="assistant-row">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        <span>{m.remember}</span>
      </label>
      <p className="assistant-note">{m.rememberHint}</p>
      {usesEffort(form) && (
        <label>
          <span>{t.effort}</span>
          <select value={form.effort} onChange={(e) => edit({ ...form, effort: e.target.value as ProviderSettings["effort"] })}>
            {EFFORTS.map((x) => (
              <option key={x} value={x}>
                {t.efforts[x]}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="assistant-buttons">
        <button type="submit" className="is-primary" data-assistant-save="">
          {t.save}
        </button>
        <button type="button" disabled={testing || urlUnusable} onClick={() => void test()}>
          {t.test}
        </button>
        {preset.modelList && (
          <button type="button" disabled={listing || urlUnusable} onClick={() => void list()}>
            {t.listModels}
          </button>
        )}
        <button type="button" className="is-danger" onClick={forget}>
          {m.forgetKey}
        </button>
      </div>
      {result && (
        <div className={`assistant-result is-${result.kind}`} role="status">
          {result.kind === "ok" ? <CircleCheck aria-hidden size={14} /> : result.kind !== "wait" ? <CircleAlert aria-hidden size={14} /> : null}
          <span>{result.text}</span>
        </div>
      )}
      <p className="assistant-note">
        {t.help[form.preset]}
        {form.preset === "ollama" && ` ${m.ollamaNote}`}
      </p>
      {preset.docsUrl && (
        <p className="assistant-note">
          <a href={preset.docsUrl} target="_blank" rel="noopener noreferrer">
            {t.docsLink}
          </a>
        </p>
      )}
      <p className="assistant-note assistant-privacy">{t.privacy(providerName(form, lang))}</p>
    </form>
  );
}
