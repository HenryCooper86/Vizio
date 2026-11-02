import { useState } from "react";
import { addPart, renameDesign } from "./design/commands";
import type { Design } from "./design/types";
import { obstacleCar } from "./examples/obstacleCar";
import { Library } from "./ui/Library";
import { TopBar } from "./ui/TopBar";
import { useDesign, type StoreLike } from "./ui/useDesign";

// Fixed canvas point until the diagram has a viewport (Task 15).
const DROP_POINT = { x: 400, y: 300 };

export default function App({ initial, store }: { initial?: Design; store?: StoreLike } = {}) {
  const [start] = useState(() => initial ?? obstacleCar());
  const d = useDesign(start, { store });
  const [drawer, setDrawer] = useState(false);
  const n = d.design.parts.length;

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
            d.apply(addPart(d.design, type, DROP_POINT).design);
            setDrawer(false);
          }}
        />
        {drawer && <div className="scrim" onClick={() => setDrawer(false)} aria-hidden />}
        <main className="main">
          <section className="diagram" aria-label="Wiring diagram">
            <p className="placeholder">
              {n} {n === 1 ? "part" : "parts"} placed
            </p>
          </section>
          <section className="bottom-panel" aria-label="Pin table and parts list">
            <p className="placeholder">Pin table and parts list appear here.</p>
          </section>
        </main>
      </div>
    </div>
  );
}
