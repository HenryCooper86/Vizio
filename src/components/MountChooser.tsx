import { useEffect, useRef, useState } from "react";
import { Pin, X } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { findCompatibleMounts, resolveHost } from "../assets/interactions";
import { VEHICLES, assetDefinition } from "../assets/catalog";
import type { ComponentAsset, ComponentItem, Point } from "../model/types";

/**
 * Position chooser shown after a component lands on or near a host. Canceling
 * — Escape, clicking away, or choosing free placement — always leaves the
 * free placement that already happened, so guidance never blocks intent.
 */
export function MountChooser({
  editor,
  anchor,
  onHover,
}: {
  editor: Editor;
  anchor: Point;
  onHover: (mountId: string | null) => void;
}) {
  const prompt = editor.mountPrompt;
  const card = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    setDismissed(false);
    onHover(null);
  }, [prompt?.itemId, prompt?.hostId, onHover]);
  useEffect(() => {
    if (!prompt) return;
    card.current?.focus();
    const close = (event: MouseEvent) => {
      if (!card.current?.contains(event.target as Node)) setDismissed(true);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [prompt]);
  if (!prompt || dismissed) return null;
  const item = editor.project.items.find(
    (i): i is ComponentItem =>
      i.id === prompt.itemId && i.kind === "component",
  );
  const host = item ? resolveHost(editor.project, prompt.hostId) : null;
  const mounts =
    item && host && !item.mount
      ? findCompatibleMounts(editor.project, host.id, item.asset)
      : [];
  if (!item || !host || !mounts.length || item.mount) return null;
  const screen = anchor;
  const hostName =
    host.id === editor.project.vehicle?.id
      ? editor.project.vehicle.label ||
        VEHICLES.find((v) => v.id === host.asset)?.name ||
        "platform"
      : editor.project.items.find((i) => i.id === host.id)?.label ||
        assetDefinition(host.asset as ComponentAsset)?.name ||
        "host";
  return (
    <div
      ref={card}
      className="mount-chooser"
      role="dialog"
      aria-label={`Mount ${assetDefinition(item.asset).name}`}
      tabIndex={-1}
      style={{
        left: Math.max(8, Math.min(screen.x - 110, 10000)),
        top: Math.max(8, screen.y - 60),
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          setDismissed(true);
          onHover(null);
        }
      }}
    >
      <header>
        <Pin size={13} />
        <span>
          Mount on {hostName}
        </span>
        <button
          aria-label="Close mount chooser"
          onClick={() => {
            setDismissed(true);
            onHover(null);
          }}
        >
          <X size={13} />
        </button>
      </header>
      <div className="mount-options" role="listbox" aria-label="Mount positions">
        {mounts.map((mount) => (
          <button
            key={mount.id}
            role="option"
            aria-selected={false}
            onMouseEnter={() => onHover(mount.id)}
            onFocus={() => onHover(mount.id)}
            onMouseLeave={() => onHover(null)}
            onClick={() => {
              editor.dispatch({
                type: "mount",
                id: item.id,
                hostId: host.id,
                mountId: mount.id,
              });
              setDismissed(true);
              onHover(null);
            }}
          >
            {mount.label}
          </button>
        ))}
        <button
          className="mount-free"
          onClick={() => {
            setDismissed(true);
            onHover(null);
          }}
        >
          Keep free placement
        </button>
      </div>
      <footer>Esc keeps the free placement</footer>
    </div>
  );
}
