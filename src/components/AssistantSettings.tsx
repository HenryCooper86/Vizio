import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Check,
  KeyRound,
  List,
  LoaderCircle,
  PlugZap,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { PROVIDERS, providerById } from "../../shared/assistant-providers.js";
import { type SettingsStore } from "../ai/settings";
import { validateConnection } from "../ai/transport";
import { listModels, testConnection } from "../ai/providerApi";
export function AssistantSettings({
  store,
  onClose,
  visible = true,
}: {
  store: SettingsStore;
  onClose: () => void;
  visible?: boolean;
}) {
  const snapshot = useSyncExternalStore(store.subscribe, store.snapshot),
    connection = snapshot.connection,
    provider = providerById(connection.provider)!;
  const uid = useId(),
    request = useRef<AbortController | null>(null);
  const [models, setModels] = useState<string[]>([]),
    [busy, setBusy] = useState<"list" | "test" | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    request.current?.abort();
    request.current = null;
    setBusy(null);
    setError("");
    setNotice("");
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [snapshot, visible]);
  useEffect(() => {
    setModels([]);
  }, [connection.provider, connection.baseUrl]);
  function change(action: () => void) {
    try {
      action();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Check your connection settings.",
      );
    }
  }
  async function run(kind: "list" | "test") {
    request.current?.abort();
    const controller = new AbortController(),
      started = store.snapshot(),
      settings = { ...started.connection, apiKey: started.key };
    request.current = controller;
    setBusy(kind);
    setError("");
    setNotice("");
    const active = () =>
      request.current === controller &&
      !controller.signal.aborted &&
      store.snapshot() === started;
    try {
      if (kind === "list") {
        const result = await listModels(settings, controller.signal);
        if (!active()) return;
        setModels(result);
        setNotice(
          result.length
            ? `${result.length} models available. Choose a model ID below.`
            : "No models listed. Enter a model ID manually.",
        );
      } else {
        const result = await testConnection(settings, controller.signal);
        if (!active()) return;
        store.set({ tools: result.tools });
      }
    } catch (cause) {
      if (active())
        setError(
          (cause instanceof Error
            ? cause.message
            : "Could not connect. Check your settings."
          )
            .split(settings.apiKey || "\u0000")
            .join("[API key removed]")
            .slice(0, 700),
        );
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(null);
      }
    }
  }
  const configured = !!connection.model.trim() && !!snapshot.key;
  const status = !configured
    ? "Setup required"
    : connection.tools === true
      ? "Ready · tool calling verified"
      : connection.tools === false
        ? "Text only · edits unavailable"
        : "Untested · test tool calling";
  return (
    <section
      className="assistant-settings"
      aria-label="Assistant settings"
      hidden={!visible}
    >
      <div className="assistant-settings-title">
        <strong>
          <KeyRound size={15} /> Connect a provider
        </strong>
        <span
          role="status"
          className={`connection-state ${connection.tools === true ? "ready" : connection.tools === false ? "text-only" : "untested"}`}
        >
          {status}
        </span>
      </div>
      <label htmlFor={`${uid}-provider`}>Provider</label>
      <select
        id={`${uid}-provider`}
        value={connection.provider}
        onChange={(e) => change(() => store.set({ provider: e.target.value }))}
      >
        {PROVIDERS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <p className="provider-help">
        {provider.help}{" "}
        <a href={provider.docsUrl} target="_blank" rel="noreferrer">
          Provider guide <ExternalLink size={11} />
        </a>
      </p>
      <label htmlFor={`${uid}-base`}>Base URL</label>
      <input
        id={`${uid}-base`}
        list={`${uid}-bases`}
        value={connection.baseUrl}
        maxLength={2048}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => change(() => store.set({ baseUrl: e.target.value }))}
      />
      <datalist id={`${uid}-bases`}>
        {[provider.baseUrl, ...provider.baseUrls].map((base) => (
          <option key={base} value={base} />
        ))}
      </datalist>
      <label htmlFor={`${uid}-model`}>Model</label>
      <input
        id={`${uid}-model`}
        list={`${uid}-models`}
        value={connection.model}
        placeholder="Enter a model ID"
        maxLength={200}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => change(() => store.set({ model: e.target.value }))}
      />
      <datalist id={`${uid}-models`}>
        {[...new Set([...provider.models, ...models])].map((model) => (
          <option key={model} value={model} />
        ))}
      </datalist>
      <p className="assistant-model-hint">
        Suggestions depend on your account. You can enter any model ID.
      </p>
      <label htmlFor={`${uid}-key`}>API key</label>
      <input
        id={`${uid}-key`}
        type="password"
        value={snapshot.key}
        maxLength={4096}
        placeholder="Paste your provider API key"
        autoComplete="new-password"
        spellCheck={false}
        onChange={(e) =>
          change(() => store.setKey(e.target.value, snapshot.remember))
        }
      />
      <label className="assistant-remember">
        <input
          type="checkbox"
          checked={snapshot.remember}
          onChange={(e) => store.setKey(snapshot.key, e.target.checked)}
        />
        Remember the key on this device
      </label>
      <p>
        Keys stay in memory for this browser session, including while the
        assistant is hidden. Remembering saves this preset’s key in this
        browser. Forget key removes it. Keys never enter your project or chat.
      </p>
      <div className="assistant-connection-actions">
        {provider.modelList && (
          <button
            className="assistant-secondary"
            disabled={!!busy}
            onClick={() => void run("list")}
          >
            {busy === "list" ? (
              <LoaderCircle className="spin" size={14} />
            ) : (
              <List size={14} />
            )}
            List models
          </button>
        )}
        <button
          className="assistant-secondary"
          disabled={!!busy}
          onClick={() => void run("test")}
        >
          {busy === "test" ? (
            <LoaderCircle className="spin" size={14} />
          ) : (
            <PlugZap size={14} />
          )}
          Test connection
        </button>
        <button
          className="primary-button"
          onClick={() =>
            change(() => {
              validateConnection({ ...connection, apiKey: snapshot.key });
              onClose();
            })
          }
        >
          <Check size={14} />
          Save connection
        </button>
        <button
          className="assistant-secondary"
          onClick={() => store.forgetKey()}
        >
          <Trash2 size={14} />
          Forget key
        </button>
      </div>
      <p className="assistant-probe-note">
        Test connection sends a small tool probe to this provider. It uses no
        concept data and may count against your provider quota.
      </p>
      {notice && <p className="assistant-notice">{notice}</p>}
      {error && (
        <p className="assistant-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
