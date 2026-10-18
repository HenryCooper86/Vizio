import { useEffect, useMemo, useRef, useState } from "react";
import { createId } from "../model/id";
import { BEHAVIOR_LIMITS, BLOCK_SPECS, createBehaviorBlock } from "./model";
import type {
  BehaviorBlock,
  BehaviorDiagnostic,
  BehaviorModel,
  BlockKind,
} from "./types";
import { BlockInspector } from "./BlockInspector";

const NODE_WIDTH = 136;
const PORT_SPACING = 20;
const PORT_SIZE = 18;
const portTop = (index: number) => 26 + index * PORT_SPACING;
const nodeHeight = (inputs: number) => Math.max(60, portTop(inputs) + 10);
const portCenterY = (index: number) => portTop(index) + PORT_SIZE / 2;

type DragState = {
  blockId: string;
  pointerId: number;
  originX: number;
  originY: number;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  moved: boolean;
};

/**
 * Tap- and keyboard-reachable block canvas. Connections are made through
 * explicit port buttons (an output button starts a connection, input buttons
 * complete it), wires carry a fat transparent hit path for one-tap removal,
 * and block moves are pointer-captured gestures: the preview stays local,
 * one committed move is one project undo step, and pointercancel, Escape or
 * a foreign pointer simply reverts it.
 */
export function DiagramEditor({
  model,
  locked,
  diagnostics,
  updateModel,
  focusBlock,
}: {
  model: BehaviorModel;
  locked: boolean;
  diagnostics: BehaviorDiagnostic[];
  updateModel: (change: (model: BehaviorModel) => BehaviorModel) => boolean;
  focusBlock: { blockId: string; nonce: number } | null;
}) {
  const [kind, setKind] = useState<BlockKind>("step");
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [pendingSource, setPendingSource] = useState<string | null>(null);
  const [connectionHint, setConnectionHint] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // A focus request from the diagnostics list selects and scrolls to a block.
  useEffect(() => {
    if (!focusBlock) return;
    setSelectedBlockId(focusBlock.blockId);
    const node = canvasRef.current?.querySelector<HTMLElement>(
      `[data-block-id="${focusBlock.blockId}"]`,
    );
    node?.scrollIntoView({ block: "center", inline: "center" });
  }, [focusBlock]);

  // Escape during a live drag reverts it, wherever focus currently sits.
  useEffect(() => {
    if (!drag) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setDrag(null);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [drag]);

  useEffect(() => {
    if (selectedBlockId && !model.blocks.some((b) => b.id === selectedBlockId))
      setSelectedBlockId(null);
  }, [model.blocks, selectedBlockId]);

  const selected = model.blocks.find((b) => b.id === selectedBlockId) ?? null;

  const displayBlocks = useMemo(
    () =>
      model.blocks.map((block) =>
        drag?.blockId === block.id ? { ...block, x: drag.x, y: drag.y } : block,
      ),
    [model.blocks, drag],
  );

  const bounds = useMemo(() => {
    const xs = displayBlocks.map((b) => b.x);
    const ys = displayBlocks.map((b) => b.y);
    const minX = Math.min(0, ...xs) - 24;
    const minY = Math.min(0, ...ys) - 24;
    const maxX = Math.max(460, ...xs) + NODE_WIDTH + 40;
    const maxY = Math.max(240, ...ys) + nodeHeight(3) + 40;
    return { minX, minY, width: maxX - minX, height: maxY - minY };
  }, [displayBlocks]);

  const wireGeometry = useMemo(() => {
    const byId = new Map(
      displayBlocks.map((block) => [
        block.id,
        {
          block,
          height: nodeHeight(BLOCK_SPECS[block.kind].inputs.length),
        },
      ]),
    );
    return model.wires.flatMap((wire) => {
      const source = byId.get(wire.source);
      const target = byId.get(wire.target);
      if (!source || !target) return [];
      const inputIndex = BLOCK_SPECS[target.block.kind].inputs.indexOf(
        wire.input,
      );
      if (inputIndex < 0) return [];
      return [
        {
          wire,
          sourceName: source.block.name,
          targetName: target.block.name,
          from: {
            x: source.block.x - bounds.minX + NODE_WIDTH,
            y: source.block.y - bounds.minY + source.height / 2,
          },
          to: {
            x: target.block.x - bounds.minX,
            y: target.block.y - bounds.minY + portCenterY(inputIndex),
          },
        },
      ];
    });
  }, [displayBlocks, model.wires, bounds.minX, bounds.minY]);

  const wirePath = (
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => {
    const bend = Math.max(26, Math.abs(to.x - from.x) * 0.45);
    return `M${from.x} ${from.y} C${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`;
  };

  const removeWire = (wireId: string) => {
    updateModel((current) => ({
      ...current,
      wires: current.wires.filter((wire) => wire.id !== wireId),
    }));
  };

  /** Deleting a block keeps every authored check/override meaningful: wires
   * go, and scenario references keep their parameter but lose blockId. */
  const removeBlock = (blockId: string) => {
    const dropReference = <T extends { blockId?: string }>(entry: T): T => {
      const { blockId: _dropped, ...rest } = entry;
      return rest as T;
    };
    const removed = updateModel((current) => ({
      ...current,
      blocks: current.blocks.filter((block) => block.id !== blockId),
      wires: current.wires.filter(
        (wire) => wire.source !== blockId && wire.target !== blockId,
      ),
      scenarios: current.scenarios.map((scenario) => ({
        ...scenario,
        overrides: scenario.overrides.map((override) =>
          override.blockId === blockId ? dropReference(override) : override,
        ),
        assertions: scenario.assertions.map((assertion) =>
          assertion.blockId === blockId ? dropReference(assertion) : assertion,
        ),
      })),
    }));
    if (removed) {
      setSelectedBlockId(null);
      setPendingSource(null);
    }
  };

  const addBlock = () => {
    const occupied = (x: number, y: number) =>
      model.blocks.some(
        (block) => Math.abs(block.x - x) < 150 && Math.abs(block.y - y) < 90,
      );
    let x = 30;
    let y = 30;
    for (let row = 0; row < 24 && occupied(x, y); row++) {
      x = 30 + (row % 5) * 165;
      y = 30 + Math.floor(row / 5) * 130;
    }
    const block = createBehaviorBlock(kind, x, y);
    if (
      updateModel((current) => ({
        ...current,
        blocks: [...current.blocks, block],
      }))
    )
      setSelectedBlockId(block.id);
  };

  const startDrag = (
    block: BehaviorBlock,
    event: React.PointerEvent<HTMLElement>,
  ) => {
    // One gesture at a time: a second finger never replaces the pointer
    // that owns the active drag.
    if (drag) return;
    if (locked || event.button !== 0) return;
    if ((event.target as Element).closest("button")) return;
    setSelectedBlockId(block.id);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      blockId: block.id,
      pointerId: event.pointerId,
      originX: block.x,
      originY: block.y,
      fromX: event.clientX,
      fromY: event.clientY,
      x: block.x,
      y: block.y,
      moved: false,
    });
  };

  const moveDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const x = Math.min(
      10000,
      Math.max(0, drag.originX + event.clientX - drag.fromX),
    );
    const y = Math.min(
      10000,
      Math.max(0, drag.originY + event.clientY - drag.fromY),
    );
    setDrag({
      ...drag,
      x,
      y,
      moved: drag.moved || x !== drag.originX || y !== drag.originY,
    });
  };

  const commitDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const finished = drag;
    setDrag(null);
    if (!finished.moved) return;
    updateModel((current) => ({
      ...current,
      blocks: current.blocks.map((block) =>
        block.id === finished.blockId
          ? { ...block, x: finished.x, y: finished.y }
          : block,
      ),
    }));
  };

  const startConnection = (block: BehaviorBlock) => {
    if (locked) return;
    setSelectedBlockId(block.id);
    setConnectionHint(null);
    setPendingSource((current) => (current === block.id ? null : block.id));
  };

  const completeConnection = (block: BehaviorBlock, input: string) => {
    if (locked) return;
    setSelectedBlockId(block.id);
    if (!pendingSource) {
      setConnectionHint(
        "Choose an output port first: tap a block's output button, then an input port.",
      );
      return;
    }
    if (pendingSource === block.id) {
      setConnectionHint("A block cannot feed its own input directly.");
      setPendingSource(null);
      return;
    }
    if (
      model.wires.some(
        (wire) => wire.target === block.id && wire.input === input,
      )
    ) {
      setConnectionHint(
        `Input ${input} of ${block.name} already has a signal. Remove that wire first.`,
      );
      setPendingSource(null);
      return;
    }
    const source = pendingSource;
    setPendingSource(null);
    updateModel((current) => ({
      ...current,
      wires: [
        ...current.wires,
        { id: createId(), source, target: block.id, input },
      ],
    }));
  };

  const catalogGroups = useMemo(() => {
    const groups: { category: string; kinds: BlockKind[] }[] = [];
    for (const [blockKind, spec] of Object.entries(BLOCK_SPECS) as [
      BlockKind,
      (typeof BLOCK_SPECS)[BlockKind],
    ][]) {
      const group = groups.find((entry) => entry.category === spec.category);
      if (group) group.kinds.push(blockKind);
      else groups.push({ category: spec.category, kinds: [blockKind] });
    }
    return groups;
  }, []);

  const categories = [
    ...new Set(model.blocks.map((block) => BLOCK_SPECS[block.kind].category)),
  ];
  const unplacedDiagnostics = diagnostics.filter(
    (diagnostic) =>
      !diagnostic.blockId ||
      !model.blocks.some((block) => block.id === diagnostic.blockId),
  );

  return (
    <div className="behavior-panel">
      <div className="behavior-catalog">
        <label className="behavior-select">
          <span className="behavior-mini-label">Add block</span>
          <select
            value={kind}
            disabled={locked}
            onChange={(event) => setKind(event.target.value as BlockKind)}
            aria-label="Block kind to add"
          >
            {catalogGroups.map((group) => (
              <optgroup key={group.category} label={group.category}>
                {group.kinds.map((blockKind) => (
                  <option key={blockKind} value={blockKind}>
                    {BLOCK_SPECS[blockKind].name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button
          className="behavior-icon-button"
          onClick={addBlock}
          disabled={locked || model.blocks.length >= BEHAVIOR_LIMITS.blocks}
        >
          Add to diagram
        </button>
        <span className="behavior-hint">
          {model.blocks.length}/{BEHAVIOR_LIMITS.blocks} blocks
          {categories.length > 0 ? ` · ${categories.join(", ")}` : ""}
        </span>
      </div>

      {pendingSource && (
        <p className="behavior-connection-bar" role="status">
          Connecting from{" "}
          <strong>
            {model.blocks.find((b) => b.id === pendingSource)?.name ??
              "the source"}
          </strong>{" "}
          — tap an input port (green), or press Escape to cancel.
        </p>
      )}
      {connectionHint && !pendingSource && (
        <p className="behavior-hint" role="status">
          {connectionHint}
        </p>
      )}

      <div
        className="behavior-canvas"
        ref={canvasRef}
        role="application"
        aria-label={`Block diagram of ${model.name}. Drag block headers to move, use port buttons to connect, press Delete to remove the selected block.`}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Escape" && (pendingSource || connectionHint)) {
            // Cancelling a pending connection must not also close the
            // dialog and discard any live run.
            event.preventDefault();
            event.stopPropagation();
            setPendingSource(null);
            setConnectionHint(null);
          }
          if (
            (event.key === "Delete" || event.key === "Backspace") &&
            selectedBlockId &&
            !locked
          ) {
            event.preventDefault();
            removeBlock(selectedBlockId);
          }
        }}
      >
        {model.blocks.length === 0 ? (
          <p className="behavior-empty">
            Empty diagram — add a source block, then wire outputs to inputs.
          </p>
        ) : (
          <div
            className="behavior-canvas-inner"
            style={{ width: bounds.width, height: bounds.height }}
          >
            <svg
              className="behavior-wires"
              viewBox={`0 0 ${bounds.width} ${bounds.height}`}
              aria-hidden
            >
              {wireGeometry.map(
                ({ wire, from, to, sourceName, targetName }) => (
                  <g key={wire.id}>
                    <path
                      className="behavior-wire-hit"
                      d={wirePath(from, to)}
                      onPointerDown={(event) => {
                        if (locked) return;
                        event.preventDefault();
                        event.stopPropagation();
                        removeWire(wire.id);
                      }}
                    >
                      <title>{`Wire ${sourceName} → ${targetName}.${wire.input} — tap to remove`}</title>
                    </path>
                    <path className="behavior-wire" d={wirePath(from, to)} />
                  </g>
                ),
              )}
            </svg>
            {displayBlocks.map((block) => {
              const spec = BLOCK_SPECS[block.kind];
              const height = nodeHeight(spec.inputs.length);
              const isDragging = drag?.blockId === block.id;
              return (
                <div
                  key={block.id}
                  data-block-id={block.id}
                  className={[
                    "behavior-node",
                    selectedBlockId === block.id ? "selected" : "",
                    isDragging ? "dragging" : "",
                    pendingSource === block.id ? "pending-source" : "",
                    locked ? "behavior-node-locked" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{
                    left: block.x - bounds.minX,
                    top: block.y - bounds.minY,
                    width: NODE_WIDTH,
                    height,
                  }}
                >
                  <div
                    className="behavior-node-handle"
                    onPointerDown={(event) => startDrag(block, event)}
                    onPointerMove={moveDrag}
                    onPointerUp={commitDrag}
                    onPointerCancel={(event) => {
                      if (drag && event.pointerId === drag.pointerId)
                        setDrag(null);
                    }}
                  >
                    <span className="behavior-node-kind">{spec.name}</span>
                    <strong className="behavior-node-title">
                      {block.name}
                    </strong>
                  </div>
                  {spec.inputs.map((input, index) => {
                    const occupied = model.wires.some(
                      (wire) =>
                        wire.target === block.id && wire.input === input,
                    );
                    return (
                      <button
                        key={input}
                        className={[
                          "behavior-port",
                          "behavior-port-in",
                          pendingSource ? "ready" : "",
                          occupied ? "occupied" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        style={{ top: portTop(index) }}
                        disabled={locked}
                        aria-label={`Input ${input} of ${block.name}${occupied ? " (already connected)" : ""}`}
                        onClick={() => completeConnection(block, input)}
                      >
                        <span aria-hidden />
                      </button>
                    );
                  })}
                  {spec.output && (
                    <button
                      className={[
                        "behavior-port",
                        "behavior-port-out",
                        pendingSource === block.id ? "source" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={{ top: height / 2 - PORT_SIZE / 2 }}
                      disabled={locked}
                      aria-label={`Output of ${block.name} — starts a connection`}
                      onClick={() => startConnection(block)}
                    >
                      <span aria-hidden />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {locked && (
        <p className="behavior-hint" role="status">
          Pause or reset the running simulation to edit the diagram.
        </p>
      )}

      {diagnostics.length > 0 && (
        <div>
          <div className="section-title">
            <span>Diagram issues ({diagnostics.length})</span>
          </div>
          {diagnostics.slice(0, 8).map((diagnostic, index) => {
            const block = diagnostic.blockId
              ? model.blocks.find((b) => b.id === diagnostic.blockId)
              : undefined;
            return (
              <p className="behavior-diagnostic" key={index}>
                <span>
                  {diagnostic.message}
                  {block ? " " : ""}
                  {block && (
                    <button
                      type="button"
                      onClick={() => setSelectedBlockId(block.id)}
                    >
                      {block.name}
                    </button>
                  )}
                </span>
              </p>
            );
          })}
          {diagnostics.length > 8 && (
            <p className="behavior-hint">
              …and {diagnostics.length - 8} more shown in Results before
              running.
            </p>
          )}
          {unplacedDiagnostics.length === diagnostics.length &&
            diagnostics.length > 0 && (
              <p className="behavior-hint">
                Model-level issues (solver settings, IDs) are fixed on the Model
                tab.
              </p>
            )}
        </div>
      )}

      {selected && (
        <BlockInspector
          block={selected}
          model={model}
          locked={locked}
          diagnostics={diagnostics}
          onPatch={(patch) =>
            updateModel((current) => ({
              ...current,
              blocks: current.blocks.map((block) =>
                block.id === selected.id ? { ...block, ...patch } : block,
              ),
            }))
          }
          onRemove={() => removeBlock(selected.id)}
          onRemoveWire={removeWire}
        />
      )}
    </div>
  );
}
