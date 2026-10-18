import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  // Commits are only valid for the document generation this prompt was
  // opened against; a replaced document invalidates the pending chooser.
  const opened = useRef(0);
  const current = useRef(editor);
  current.current = editor;
  const card = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false);
  const [position, setPosition] = useState<Point>(anchor);
  useLayoutEffect(() => {
    const element = card.current;
    const parent = element?.parentElement;
    if (!element || !parent || parent.classList.contains("spatial-mount-wrap"))
      return;
    const place = () => {
      const bounds = parent.getBoundingClientRect();
      const size = element.getBoundingClientRect();
      const preferred = {
        x: Math.max(8, anchor.x - 110),
        y: Math.max(8, anchor.y - 60),
      };
      const next = {
        x: bounds.width
          ? Math.max(8, Math.min(preferred.x, bounds.width - size.width - 8))
          : preferred.x,
        y: bounds.height
          ? Math.max(8, Math.min(preferred.y, bounds.height - size.height - 8))
          : preferred.y,
      };
      setPosition((current) =>
        current.x === next.x && current.y === next.y ? current : next,
      );
    };
    place();
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    observer?.observe(parent);
    observer?.observe(element);
    window.addEventListener("resize", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor.x, anchor.y, prompt?.itemId, prompt?.hostId, dismissed]);
  useEffect(() => {
    setDismissed(false);
    onHover(null);
  }, [prompt?.itemId, prompt?.hostId, onHover]);
  useEffect(() => {
    if (prompt) opened.current = current.current.generation;
  }, [prompt]);
  useEffect(() => {
    if (!prompt) return;
    card.current?.focus({ preventScroll: true });
    const close = (event: MouseEvent) => {
      if (!card.current?.contains(event.target as Node)) setDismissed(true);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [prompt]);
  if (!prompt || dismissed) return null;
  const item = editor.project.items.find(
    (i): i is ComponentItem => i.id === prompt.itemId && i.kind === "component",
  );
  const host = item ? resolveHost(editor.project, prompt.hostId) : null;
  const mounts =
    item && host && !item.mount
      ? findCompatibleMounts(editor.project, host.id, item.asset)
      : [];
  if (!item || !host || !mounts.length || item.mount) return null;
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
        left: position.x,
        top: position.y,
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
        <span title={hostName}>Mount on {hostName}</span>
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
      <div
        className="mount-options"
        role="listbox"
        aria-label="Mount positions"
      >
        {mounts.map((mount) => (
          <button
            key={mount.id}
            role="option"
            aria-selected={false}
            onMouseEnter={() => onHover(mount.id)}
            onFocus={() => onHover(mount.id)}
            onMouseLeave={() => onHover(null)}
            onClick={() => {
              if (current.current.generation !== opened.current) {
                setDismissed(true);
                onHover(null);
                return;
              }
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
