import { useMemo, useRef, useState } from "react";
import { runChecks } from "./checks";
import { addPart, renameDesign } from "./design/commands";
import type { Design } from "./design/types";
import { obstacleCar } from "./examples/obstacleCar";
import { BottomPanel } from "./ui/BottomPanel";
import { Diagram } from "./ui/Diagram";
import { Library } from "./ui/Library";
import { TopBar } from "./ui/TopBar";
import { WarningsPanel } from "./ui/WarningsPanel";
import { useDesign, type StoreLike } from "./ui/useDesign";

// Roughly half a part box, so a new part lands centered on the view.
const DROP_OFFSET = { x: 80, y: 40 };
const NUDGE = 20;

/** Where a new part goes: the middle of the view, nudged off any part already there. */
function dropPoint(d: Design, center: { x: number; y: number }) {
  let at = {
    x: Math.round((center.x - DROP_OFFSET.x) / 10) * 10,
    y: Math.round((center.y - DROP_OFFSET.y) / 10) * 10,
  };
  while (d.parts.some((p) => p.x === at.x && p.y === at.y)) at = { x: at.x + NUDGE, y: at.y + NUDGE };
  return at;
}

export default function App({ initial, store }: { initial?: Design; store?: StoreLike } = {}) {
  const [start] = useState(() => initial ?? obstacleCar());
  const d = useDesign(start, { store });
  const [drawer, setDrawer] = useState(false);
  const warnings = useMemo(() => runChecks(d.design), [d.design]);
  const [highlight, setHighlight] = useState<{ parts: string[]; wires: string[] } | null>(null);
  const center = useRef({ x: 400, y: 300 });

  return (
    <div className="app">
      <TopBar
        name={d.design.name}
        onRename={(name) => d.apply(renameDesign(d.design, name))}
        canUndo={d.history.past.length > 0}
        canRedo={d.history.future.length > 0}
        onUndo={d.undo}
        onRedo={d.redo}
        saveState={d.saveState}
        saveMessage={d.saveMessage}
        onOpenLibrary={() => setDrawer(true)}
      />
      <div className="body">
        <Library
          open={drawer}
          onClose={() => setDrawer(false)}
          onAdd={(type) => {
            d.apply(addPart(d.design, type, dropPoint(d.design, center.current)).design);
            setDrawer(false);
          }}
        />
        {drawer && <div className="scrim" onClick={() => setDrawer(false)} aria-hidden />}
        <main className="main">
          <section className="diagram" aria-label="Wiring diagram">
            <Diagram
              design={d.design}
              warnings={warnings}
              selection={d.selection}
              highlight={highlight}
              readOnly={d.readOnly}
              onSelect={d.select}
              onPreview={d.preview}
              onCommit={d.commit}
              onApply={d.apply}
              onCenterChange={(p) => (center.current = p)}
            />
            <WarningsPanel warnings={warnings} onHighlight={setHighlight} onSelect={d.select} />
          </section>
          <BottomPanel
            design={d.design}
            selection={d.selection}
            readOnly={d.readOnly}
            onSelect={d.select}
            onApply={d.apply}
          />
        </main>
      </div>
    </div>
  );
}
