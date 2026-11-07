// The pin table, parts list and power budget. Tabs on narrow screens, side by side when wide.
// The height is resizable by drag or keyboard and remembered per viewer.

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { Design } from "../design/types";
import type { Currency } from "../parts/types";
import { PartsList } from "./PartsList";
import { PinTable } from "./PinTable";
import { PowerBudget } from "./PowerBudget";
import type { Selection } from "./useDesign";

const KEY = "vizio-maker-v1:panel-height";
const MIN = 120;
const STEP = 24;
const DEFAULT = 220;
const WIDE = 1100;

const maxHeight = () => Math.max(MIN, Math.round(window.innerHeight * 0.6));
const clamp = (n: number) => Math.min(maxHeight(), Math.max(MIN, Math.round(n)));

function loadHeight(): number {
  try {
    const n = Number(localStorage.getItem(KEY));
    if (n > 0) return clamp(n);
  } catch {
    /* storage unavailable: use the default */
  }
  return clamp(DEFAULT);
}

type Props = {
  design: Design;
  selection: Selection;
  readOnly: boolean;
  currency: Currency;
  onCurrency(c: Currency): void;
  onSelect(s: Selection): void;
  onApply(d: Design): void;
};

type Tab = "pins" | "parts" | "power";
const TABS: { id: Tab; label: string }[] = [
  { id: "pins", label: "Pin table" },
  { id: "parts", label: "Parts list" },
  { id: "power", label: "Power" },
];

export function BottomPanel(p: Props) {
  const [tab, setTab] = useState<Tab>("pins");
  const [height, setHeight] = useState(loadHeight);
  const [wide, setWide] = useState(() => window.innerWidth > WIDE);
  const id = useId();
  const drag = useRef<{ y: number; h: number } | null>(null);

  useEffect(() => {
    const onResize = () => {
      setWide(window.innerWidth > WIDE);
      setHeight((h) => clamp(h));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const resize = (n: number) => {
    const h = clamp(n);
    setHeight(h);
    try {
      localStorage.setItem(KEY, String(h));
    } catch {
      /* remembering the height is a convenience only */
    }
  };
  const onSepKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp") resize(height + STEP);
    else if (e.key === "ArrowDown") resize(height - STEP);
    else return;
    e.preventDefault();
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, h: height };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (drag.current) resize(drag.current.h + (drag.current.y - e.clientY));
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* capture already gone */
    }
  };
  const onTabKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    let n = i;
    if (e.key === "ArrowRight") n = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") n = (i + TABS.length - 1) % TABS.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = TABS.length - 1;
    else return;
    e.preventDefault();
    setTab(TABS[n].id);
    document.getElementById(`${id}-tab-${TABS[n].id}`)?.focus();
  };

  const pins = <PinTable design={p.design} selection={p.selection} onSelect={p.onSelect} />;
  const parts = (
    <PartsList
      design={p.design}
      readOnly={p.readOnly}
      currency={p.currency}
      onCurrency={p.onCurrency}
      onApply={p.onApply}
    />
  );
  const power = <PowerBudget design={p.design} />;

  return (
    <section className="bottom-panel" aria-label="Pin table, parts list and power" style={{ height }}>
      <div
        className="panel-handle"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize panel"
        aria-valuemin={MIN}
        aria-valuemax={maxHeight()}
        aria-valuenow={height}
        tabIndex={0}
        onKeyDown={onSepKey}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
      {wide ? (
        <div className="panel-cols">
          <section aria-label="Pin table" data-tour="pin-table">
            <h2 className="panel-title">Pin table</h2>
            {pins}
          </section>
          <section aria-label="Parts list">
            <h2 className="panel-title">Parts list</h2>
            {parts}
          </section>
          <section aria-label="Power">
            <h2 className="panel-title">Power</h2>
            {power}
          </section>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Bottom panel" className="panel-tabs" onKeyDown={onTabKey}>
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`${id}-tab-${t.id}`}
                type="button"
                role="tab"
                data-tour={t.id === "pins" ? "pin-table-tab" : undefined}
                aria-selected={tab === t.id}
                aria-controls={`${id}-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`${id}-panel-${tab}`}
            aria-labelledby={`${id}-tab-${tab}`}
            className="panel-body"
          >
            {tab === "pins" ? pins : tab === "parts" ? parts : power}
          </div>
        </>
      )}
    </section>
  );
}
