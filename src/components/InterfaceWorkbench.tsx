import { z } from "zod";
import { useDraft } from "../storage/useDraft";
import { useRef, useState } from "react";
import type { Editor } from "../editor/useEditor";
import type { Connection } from "../model/types";
import {
  assessInterface,
  interfaceDeclarationSchema,
  INTERFACE_STATES,
  type EndpointDeclaration,
} from "../model/interfaces";
import "./engineering.css";

type EndpointDraft = {
  direction: string;
  voltageMin: string;
  voltageMax: string;
  protocols: string;
  bandwidthMbps: string;
  source: string;
};
function endpointDraft(endpoint: EndpointDeclaration = {}): EndpointDraft {
  return {
    direction: endpoint.direction ?? "",
    voltageMin: endpoint.voltageMin?.toString() ?? "",
    voltageMax: endpoint.voltageMax?.toString() ?? "",
    protocols: endpoint.protocols?.join(", ") ?? "",
    bandwidthMbps: endpoint.bandwidthMbps?.toString() ?? "",
    source: endpoint.source ?? "",
  };
}
const endpointDraftSchema = z.strictObject({
  direction: z.string().max(20),
  voltageMin: z.string().max(80),
  voltageMax: z.string().max(80),
  protocols: z.string().max(2400),
  bandwidthMbps: z.string().max(80),
  source: z.string().max(2000),
});
const formDraftSchema = z.strictObject({
  source: endpointDraftSchema,
  target: endpointDraftSchema,
  demand: z.string().max(80),
});
function InterfaceForm({
  editor,
  connection,
  reload,
}: {
  editor: Editor;
  connection: Connection;
  reload: () => void;
}) {
  const [base] = useState(() => JSON.stringify(connection));
  const [source, setSource] = useState(() =>
    endpointDraft(connection.declaration?.source),
  );
  const [target, setTarget] = useState(() =>
    endpointDraft(connection.declaration?.target),
  );
  const [demand, setDemand] = useState(
    connection.declaration?.demandMbps?.toString() ?? "",
  );
  const [message, setMessage] = useState("");
  const [copyId, setCopyId] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const assessment = assessInterface(editor.committedProject, connection);
  const stale = base !== JSON.stringify(connection);
  const disabled = editor.isGesturing || stale;
  const savedForm = JSON.stringify({
    source: endpointDraft(connection.declaration?.source),
    target: endpointDraft(connection.declaration?.target),
    demand: connection.declaration?.demandMbps?.toString() ?? "",
  });
  const draftForm = JSON.stringify({ source, target, demand });
  const recovery = useDraft(
    {
      projectId: editor.committedProject.id,
      recordId: `interface:${connection.id}`,
      field: "form",
    },
    savedForm,
    draftForm,
  );
  function parsedEndpoint(draft: EndpointDraft) {
    return Object.fromEntries(
      Object.entries(draft)
        .filter(([, value]) => value.trim() !== "")
        .map(([key, value]) => [
          key,
          key === "protocols"
            ? value
                .split(",")
                .map((p) => p.trim())
                .filter(Boolean)
            : ["voltageMin", "voltageMax", "bandwidthMbps"].includes(key)
              ? Number(value)
              : value,
        ]),
    );
  }
  const candidate = interfaceDeclarationSchema.safeParse({
    source: parsedEndpoint(source),
    target: parsedEndpoint(target),
    ...(demand.trim() ? { demandMbps: Number(demand) } : {}),
  });
  const missing = candidate.success
    ? assessInterface(editor.committedProject, {
        ...connection,
        declaration: candidate.data,
      }).missing
    : assessment.missing;
  return (
    <form
      ref={form}
      className="interface-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        const parsed = interfaceDeclarationSchema.safeParse({
          source: parsedEndpoint(source),
          target: parsedEndpoint(target),
          ...(demand.trim() ? { demandMbps: Number(demand) } : {}),
        });
        if (!parsed.success) {
          setMessage(
            parsed.error.issues
              .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
              .join("; "),
          );
          return;
        }
        editor.dispatch({
          type: "setInterface",
          id: connection.id,
          declaration: parsed.data,
        });
        setMessage(
          "Declarations saved. Assessments compare these declarations, not verified hardware.",
        );
        reload();
      }}
    >
      <p role="status">
        <strong>{INTERFACE_STATES[assessment.state]}</strong> ·{" "}
        {connection.kind} interface
      </p>
      <p>
        Unknown values stay blank. Checked means the supplied declarations
        agree, not hardware certification.
      </p>
      {draftForm !== savedForm && recovery.storage !== "ok" && (
        <p role="status">
          This draft is kept in memory only ({recovery.storage}). Save the
          declarations before closing; browser draft recovery is not available
          for these changes.
        </p>
      )}
      {recovery.recovered && (
        <div role="status">
          An unsaved interface draft is available.
          {recovery.conflict &&
            " The saved declarations changed after it was written."}
          <button
            type="button"
            onClick={() => {
              try {
                const saved = formDraftSchema.parse(
                  JSON.parse(recovery.recovered!.content),
                );
                setSource(saved.source);
                setTarget(saved.target);
                setDemand(saved.demand);
                recovery.restore();
                form.current
                  ?.querySelector<HTMLElement>(
                    '[aria-label="Source direction"]',
                  )
                  ?.focus();
              } catch {
                setMessage(
                  "The stored interface draft is invalid. Discard it to continue.",
                );
              }
            }}
          >
            Restore interface draft
          </button>
          <button type="button" onClick={recovery.discard}>
            Discard interface draft
          </button>
        </div>
      )}
      {[
        ...assessment.findings,
        ...assessment.missing.map((field) => `Missing: ${field}`),
      ].length > 0 && (
        <ul>
          {[
            ...assessment.findings,
            ...assessment.missing.map((field) => `Missing: ${field}`),
          ].map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      {stale && (
        <p role="alert">
          This connection changed while the form was open.{" "}
          <button type="button" onClick={reload}>
            Reload declarations
          </button>
        </p>
      )}
      <button
        type="button"
        disabled={!missing.length || disabled}
        onClick={() => {
          for (const label of missing) {
            const input = [
              ...(form.current?.querySelectorAll<
                HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
              >("[aria-label]") ?? []),
            ].find((e) => e.getAttribute("aria-label") === label);
            if (input && (candidate.success || !input.value.trim())) {
              input.focus();
              input.scrollIntoView?.({ block: "nearest" });
              break;
            }
          }
        }}
      >
        Complete next missing declaration
      </button>
      <fieldset disabled={disabled}>
        <div className="interface-endpoints">
          {(
            [
              ["Source", source, setSource],
              ["Target", target, setTarget],
            ] as const
          ).map(([name, draft, set]) => (
            <section key={name}>
              <h4>{name} endpoint</h4>
              <label>
                Direction
                <select
                  aria-label={`${name} direction`}
                  value={draft.direction}
                  onChange={(e) => set({ ...draft, direction: e.target.value })}
                >
                  <option value="">Unknown</option>
                  <option value="input">Input</option>
                  <option value="output">Output</option>
                  <option value="bidirectional">Bidirectional</option>
                </select>
              </label>
              {(
                [
                  ["voltageMin", "minimum voltage", "V"],
                  ["voltageMax", "maximum voltage", "V"],
                  ["bandwidthMbps", "bandwidth capacity", "Mbps"],
                ] as const
              ).map(([key, label, unit]) => (
                <label key={key}>
                  {label} ({unit})
                  <input
                    type="number"
                    min="0"
                    step="any"
                    aria-label={`${name} ${label}`}
                    value={draft[key]}
                    onChange={(e) => set({ ...draft, [key]: e.target.value })}
                  />
                </label>
              ))}
              <label>
                Protocols (comma-separated)
                <input
                  maxLength={2400}
                  aria-label={`${name} protocols`}
                  value={draft.protocols}
                  onChange={(e) => set({ ...draft, protocols: e.target.value })}
                />
              </label>
              <label>
                Evidence source
                <textarea
                  maxLength={2000}
                  aria-label={`${name} evidence source`}
                  value={draft.source}
                  onChange={(e) => set({ ...draft, source: e.target.value })}
                />
              </label>
            </section>
          ))}
        </div>
        <label>
          Required bandwidth (Mbps)
          <input
            type="number"
            min="0"
            step="any"
            aria-label="Required bandwidth"
            value={demand}
            onChange={(e) => setDemand(e.target.value)}
          />
        </label>
        <div className="engineering-actions">
          <button type="submit">Save interface declarations</button>
          <button
            type="button"
            onClick={() => {
              editor.dispatch({
                type: "setInterface",
                id: connection.id,
                declaration: undefined,
              });
              reload();
            }}
          >
            Clear declarations
          </button>
        </div>
        <label>
          Reuse declarations into blank fields
          <select
            aria-label="Reuse interface declarations"
            value={copyId}
            onChange={(e) => setCopyId(e.target.value)}
          >
            <option value="">Choose a declared connection</option>
            {editor.committedProject.connections
              .filter((c) => c.id !== connection.id && c.declaration)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label || c.id}
                </option>
              ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!copyId}
          onClick={() => {
            const copy = editor.committedProject.connections.find(
              (c) => c.id === copyId,
            )?.declaration;
            if (!copy) return;
            for (const [current, set, endpoint] of [
              [source, setSource, copy.source],
              [target, setTarget, copy.target],
            ] as const) {
              const other = endpointDraft(endpoint);
              set(
                Object.fromEntries(
                  Object.entries(current).map(([key, value]) => [
                    key,
                    value.trim() ? value : other[key as keyof EndpointDraft],
                  ]),
                ) as EndpointDraft,
              );
            }
            if (!demand.trim() && copy.demandMbps !== undefined)
              setDemand(String(copy.demandMbps));
            setMessage(
              "Copied only into blank fields. Confirm that the sources apply to this hardware before saving; reuse is not verification.",
            );
          }}
        >
          Copy into blanks
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
export function InterfaceWorkbench({ editor }: { editor: Editor }) {
  const [selected, setSelected] = useState("");
  const [version, setVersion] = useState(0);
  const project = editor.committedProject;
  const connection =
    project.connections.find((c) => c.id === selected) ??
    project.connections[0];
  const names = new Map(project.items.map((i) => [i.id, i.label || i.kind]));
  return (
    <section
      className="review-section interface-workbench"
      aria-label="Interface workbench"
    >
      <h3>Interfaces</h3>
      {!connection ? (
        <p>Connect two components to assess an interface.</p>
      ) : (
        <>
          <label>
            Connection
            <select
              aria-label="Interface connection"
              value={connection.id}
              onChange={(event) => setSelected(event.target.value)}
            >
              {project.connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label || `${names.get(c.source)} → ${names.get(c.target)}`}{" "}
                  · {INTERFACE_STATES[assessInterface(project, c).state]}
                </option>
              ))}
            </select>
          </label>
          <InterfaceForm
            key={`${project.id}:${connection.id}:${version}`}
            editor={editor}
            connection={connection}
            reload={() => setVersion((n) => n + 1)}
          />
        </>
      )}
    </section>
  );
}
