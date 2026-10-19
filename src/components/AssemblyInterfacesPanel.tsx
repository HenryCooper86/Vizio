import { useState } from "react";
import { Check, MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import { portsOf } from "../assets/interactions";
import { assemblyName, nextBoundaryLabel } from "../assemblies/recipe";
import { createId } from "../model/id";
import type {
  AssemblyBoundaryPort,
  AssemblyInstance,
  ComponentItem,
} from "../model/types";
import type { Editor } from "../editor/useEditor";
import "./assembly-interfaces.css";

/**
 * Logical assembly boundaries in this concept: inspect and edit the metadata
 * an inserted assembly carried (name, members, boundary endpoint labels) and
 * bind each boundary port to an actual member component's catalog endpoint.
 * Wiring still happens through the normal connection tool — selecting a port
 * selects its real component, never a synthetic endpoint.
 */
export function AssemblyInterfacesPanel({ editor }: { editor: Editor }) {
  const project = editor.project;
  const assemblies = project.assemblies ?? [];
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState<{
    assemblyId: string;
    itemId: string;
    portId: string;
  } | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const disabled = editor.isGesturing;

  const membersOf = (assembly: AssemblyInstance): ComponentItem[] =>
    project.items
      .filter(
        (item): item is ComponentItem =>
          item.kind === "component" && assembly.itemIds.includes(item.id),
      )
      // Only components with catalog endpoints can hold a boundary port.
      .filter((item) => portsOf(item.asset).length > 0);

  /** One history entry per boundary edit; a rejected edit changes nothing. */
  function commit(next: AssemblyInstance[], failure: string) {
    const after = editor.dispatch({
      type: "setAssemblyInstances",
      assemblies: next,
    });
    setError(after && after !== project ? null : failure);
  }

  function rename(assembly: AssemblyInstance) {
    const draft = (renaming?.id === assembly.id ? renaming.name : "").trim();
    setRenaming(null);
    if (!draft || disabled) return;
    commit(
      assemblies.map((a) =>
        a.id === assembly.id ? { ...a, name: assemblyName(draft) } : a,
      ),
      "The assembly could not be renamed.",
    );
  }

  function relabel(assembly: AssemblyInstance, port: AssemblyBoundaryPort) {
    const draft = (labels[port.id] ?? "").replace(/\s+/g, " ").trim();
    setLabels((current) => {
      const next = { ...current };
      delete next[port.id];
      return next;
    });
    if (!draft || draft === port.label || disabled) return;
    commit(
      assemblies.map((a) =>
        a.id === assembly.id
          ? {
              ...a,
              ports: a.ports.map((candidate) =>
                candidate.id === port.id
                  ? { ...candidate, label: draft.slice(0, 100) }
                  : candidate,
              ),
            }
          : a,
      ),
      "The boundary label could not be saved.",
    );
  }

  function rebind(
    assembly: AssemblyInstance,
    port: AssemblyBoundaryPort,
    itemId: string,
    portId: string,
  ) {
    if (disabled || !itemId || !portId) return;
    if (
      assembly.ports.some(
        (candidate) =>
          candidate.id !== port.id &&
          candidate.itemId === itemId &&
          candidate.portId === portId,
      )
    ) {
      setError("This assembly already exposes that endpoint.");
      return;
    }
    commit(
      assemblies.map((a) =>
        a.id === assembly.id
          ? {
              ...a,
              ports: a.ports.map((candidate) =>
                candidate.id === port.id
                  ? { ...candidate, itemId, portId }
                  : candidate,
              ),
            }
          : a,
      ),
      "The boundary endpoint could not be moved.",
    );
  }

  function removePort(assembly: AssemblyInstance, port: AssemblyBoundaryPort) {
    if (disabled) return;
    commit(
      assemblies.map((a) =>
        a.id === assembly.id
          ? { ...a, ports: a.ports.filter((candidate) => candidate.id !== port.id) }
          : a,
      ),
      "The boundary endpoint could not be removed.",
    );
  }

  function addPort(assembly: AssemblyInstance) {
    if (!adding || adding.assemblyId !== assembly.id || disabled) return;
    const { itemId, portId } = adding;
    const item = membersOf(assembly).find((member) => member.id === itemId);
    const port = item
      ? portsOf(item.asset).find((candidate) => candidate.id === portId)
      : undefined;
    if (!item || !port) {
      setError("Choose a component and one of its actual endpoints.");
      return;
    }
    if (
      assembly.ports.some(
        (candidate) =>
          candidate.itemId === itemId && candidate.portId === portId,
      )
    ) {
      setError("This assembly already exposes that endpoint.");
      return;
    }
    const label = nextBoundaryLabel(
      item.label,
      port.label,
      new Set(assembly.ports.map((candidate) => candidate.label)),
    );
    commit(
      assemblies.map((a) =>
        a.id === assembly.id
          ? {
              ...a,
              ports: [
                ...a.ports,
                { id: createId(), label, itemId, portId },
              ].slice(0, 64),
            }
          : a,
      ),
      "The boundary endpoint could not be added.",
    );
    setAdding(null);
  }

  function removeAssembly(assembly: AssemblyInstance) {
    setConfirmingDelete(null);
    if (disabled) return;
    // Only the boundary metadata goes; the member items stay on the canvas.
    commit(
      assemblies.filter((a) => a.id !== assembly.id),
      "The assembly boundary could not be removed.",
    );
  }

  return (
    <section className="assembly-interfaces" aria-label="Assembly interfaces">
      <div className="assembly-interfaces-head">
        <h3>Assembly interfaces</h3>
        <p>
          Boundary endpoints name real component ports. Select one to wire it
          with the normal connection tool — boundaries never create their own
          endpoints.
        </p>
      </div>
      {error && (
        <p role="alert" className="assembly-interfaces-error">
          {error}
        </p>
      )}
      {assemblies.map((assembly) => {
        const members = membersOf(assembly);
        const exposed = new Set(
          assembly.ports.map((port) => `${port.itemId} ${port.portId}`),
        );
        const startAdd = () => {
          const first = members.find(
            (member) =>
              portsOf(member.asset).some(
                (port) => !exposed.has(`${member.id} ${port.id}`),
              ),
          );
          const port = first
            ? portsOf(first.asset).find(
                (port) => !exposed.has(`${first.id} ${port.id}`),
              )
            : undefined;
          setError(null);
          if (first && port)
            setAdding({
              assemblyId: assembly.id,
              itemId: first.id,
              portId: port.id,
            });
          else
            setError(
              "Every member endpoint is already exposed on this boundary.",
            );
        };
        return (
          <article
            key={assembly.id}
            className="assembly-interface"
            aria-label={`Assembly boundary ${assembly.name}`}
          >
            <header>
              {renaming?.id === assembly.id ? (
                <>
                  <input
                    type="text"
                    aria-label="Rename assembly boundary"
                    value={renaming.name}
                    maxLength={80}
                    autoFocus
                    onChange={(e) =>
                      setRenaming({ id: assembly.id, name: e.target.value })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") rename(assembly);
                      if (e.key === "Escape") setRenaming(null);
                    }}
                  />
                  <button
                    className="icon-button"
                    aria-label="Confirm boundary rename"
                    disabled={disabled}
                    onClick={() => rename(assembly)}
                  >
                    <Check size={15} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Cancel boundary rename"
                    onClick={() => setRenaming(null)}
                  >
                    <X size={15} />
                  </button>
                </>
              ) : (
                <>
                  <strong title={assembly.name}>{assembly.name}</strong>
                  <span>
                    {assembly.itemIds.length} member
                    {assembly.itemIds.length === 1 ? "" : "s"} ·{" "}
                    {assembly.ports.length} boundary port
                    {assembly.ports.length === 1 ? "" : "s"}
                  </span>
                  <button
                    className="icon-button"
                    aria-label={`Rename ${assembly.name}`}
                    disabled={disabled}
                    onClick={() =>
                      setRenaming({ id: assembly.id, name: assembly.name })
                    }
                  >
                    <Pencil size={15} />
                  </button>
                  {confirmingDelete === assembly.id ? (
                    <span className="assembly-interface-confirm">
                      Remove boundary?
                      <button
                        className="text-button"
                        aria-label={`Confirm remove ${assembly.name} boundary`}
                        disabled={disabled}
                        onClick={() => removeAssembly(assembly)}
                      >
                        Yes
                      </button>
                      <button
                        className="text-button"
                        aria-label={`Cancel remove ${assembly.name} boundary`}
                        onClick={() => setConfirmingDelete(null)}
                      >
                        No
                      </button>
                    </span>
                  ) : (
                    <button
                      className="icon-button"
                      aria-label={`Remove ${assembly.name} boundary`}
                      disabled={disabled}
                      onClick={() => setConfirmingDelete(assembly.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </>
              )}
            </header>
            {assembly.ports.length === 0 && !members.length ? (
              <p className="assembly-interface-empty">
                No member components with wiring endpoints.
              </p>
            ) : (
              <ul>
                {assembly.ports.map((port) => {
                  const portItem = project.items.find(
                    (item) => item.id === port.itemId,
                  );
                  const asset =
                    portItem?.kind === "component" ? portItem.asset : undefined;
                  const catalog = asset ? portsOf(asset) : [];
                  const definition = catalog.find(
                    (candidate) => candidate.id === port.portId,
                  );
                  return (
                    <li key={port.id} className="assembly-interface-port">
                      <input
                        type="text"
                        aria-label={`Boundary label for ${port.label}`}
                        maxLength={100}
                        value={labels[port.id] ?? port.label}
                        disabled={disabled}
                        onChange={(e) =>
                          setLabels((current) => ({
                            ...current,
                            [port.id]: e.target.value,
                          }))
                        }
                        onBlur={() => relabel(assembly, port)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") relabel(assembly, port);
                          if (e.key === "Escape") {
                            setLabels((current) => {
                              const next = { ...current };
                              delete next[port.id];
                              return next;
                            });
                          }
                        }}
                      />
                      <select
                        aria-label={`Endpoint component for ${port.label}`}
                        value={port.itemId}
                        disabled={disabled || members.length < 2}
                        onChange={(e) => {
                          const item = members.find(
                            (member) => member.id === e.target.value,
                          );
                          const firstPort = item
                            ? portsOf(item.asset).find(
                                (candidate) =>
                                  !exposed.has(
                                    `${item.id} ${candidate.id}`,
                                  ) ||
                                  (item.id === port.itemId &&
                                    candidate.id === port.portId),
                              )
                            : undefined;
                          if (item && firstPort)
                            rebind(assembly, port, item.id, firstPort.id);
                          else
                            setError(
                              "Every endpoint of that component is already exposed.",
                            );
                        }}
                      >
                        {members.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`Endpoint port for ${port.label}`}
                        value={port.portId}
                        disabled={disabled || !catalog.length}
                        onChange={(e) =>
                          rebind(assembly, port, port.itemId, e.target.value)
                        }
                      >
                        {(catalog.length
                          ? catalog
                          : [{ id: port.portId, label: port.portId }]
                        ).map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>
                            {candidate.label}
                          </option>
                        ))}
                      </select>
                      <span className="assembly-interface-kind">
                        {definition
                          ? `${definition.kind} ${definition.direction}`
                          : ""}
                      </span>
                      <button
                        className="text-button"
                        aria-label={`Select ${portItem?.label ?? "endpoint"} on canvas`}
                        disabled={disabled}
                        onClick={() => editor.setSelection(port.itemId)}
                      >
                        <MapPin size={13} />
                        Select
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Remove boundary port ${port.label}`}
                        disabled={disabled}
                        onClick={() => removePort(assembly, port)}
                      >
                        <X size={14} />
                      </button>
                    </li>
                  );
                })}
                {adding?.assemblyId === assembly.id ? (
                  <li className="assembly-interface-port assembly-interface-port--new">
                    <span className="assembly-interface-new-label">
                      New endpoint
                    </span>
                    <select
                      aria-label="New endpoint component"
                      value={adding.itemId}
                      disabled={disabled}
                      onChange={(e) => {
                        const item = members.find(
                          (member) => member.id === e.target.value,
                        );
                        const firstPort = item
                          ? portsOf(item.asset)[0]
                          : undefined;
                        if (item && firstPort)
                          setAdding({
                            assemblyId: assembly.id,
                            itemId: item.id,
                            portId: firstPort.id,
                          });
                      }}
                    >
                      {members.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="New endpoint port"
                      value={adding.portId}
                      disabled={disabled}
                      onChange={(e) =>
                        setAdding({ ...adding, portId: e.target.value })
                      }
                    >
                      {portsOf(
                        members.find((member) => member.id === adding.itemId)
                          ?.asset ?? "",
                      ).map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.label}
                        </option>
                      ))}
                    </select>
                    <button
                      className="text-button"
                      aria-label="Confirm new boundary port"
                      disabled={disabled}
                      onClick={() => addPort(assembly)}
                    >
                      <Check size={13} />
                      Add
                    </button>
                    <button
                      className="icon-button"
                      aria-label="Cancel new boundary port"
                      onClick={() => setAdding(null)}
                    >
                      <X size={14} />
                    </button>
                  </li>
                ) : (
                  <li>
                    <button
                      className="text-button assembly-interface-add"
                      aria-label={`Add boundary port to ${assembly.name}`}
                      disabled={disabled || !members.length}
                      onClick={startAdd}
                    >
                      <Plus size={13} />
                      Add endpoint
                    </button>
                  </li>
                )}
              </ul>
            )}
          </article>
        );
      })}
      {!assemblies.length && (
        <p className="assembly-interfaces-none">
          No assembly boundaries in this concept yet. Inserting a saved
          assembly creates one with its boundary endpoints.
        </p>
      )}
    </section>
  );
}
