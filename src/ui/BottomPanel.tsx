// The pin table, parts list, power budget and (with a board placed) the console, as tabs at every
// width. The height is resizable by drag or keyboard, the tab and collapsed state are remembered.

import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import type { Design } from "../design/types";
import { CONSOLE } from "../i18n/console";
import { useLang, useUi } from "../i18n/LangProvider";
import type { UiMessages } from "../i18n/ui";
import type { Currency } from "../parts/types";
import type { Shop } from "../parts/shops";
import { PanelActionsContext } from "./panelActions";
import { PartsList } from "./PartsList";
import { PinTable } from "./PinTable";
import { PowerBudget } from "./PowerBudget";
import type { Selection } from "./useDesign";

const KEY = "vizio-maker-v1:panel-height";
const MIN = 120;
const STEP = 24;
const DEFAULT = 220;
const TAB_KEY = "vizio-maker-v1:panel";

// Four fifths of the window on a desktop (a terminal wants room); three fifths on a phone, where the
// diagram would otherwise all but vanish.
const maxHeight = () => Math.max(MIN, Math.round(window.innerHeight * (window.innerWidth <= 640 ? 0.6 : 0.8)));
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

type Tab = "pins" | "parts" | "power" | "console";
const TAB_IDS: Tab[] = ["pins", "parts", "power", "console"];

function loadTab(): { tab: Tab; collapsed: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(TAB_KEY) ?? "null");
    if (v && TAB_IDS.includes(v.tab)) return { tab: v.tab, collapsed: v.collapsed === true };
  } catch {
    /* unreadable: the defaults */
  }
  return { tab: "pins", collapsed: false };
}

type Props = {
  design: Design;
  selection: Selection;
  readOnly: boolean;
  currency: Currency;
  onCurrency(c: Currency): void;
  shop?: Shop;
  onShop?(s: Shop): void;
  onSelect(s: Selection): void;
  onApply(d: Design): void;
  /** True when a board is placed: the Console tab is listed. */
  hasConsole?: boolean;
  /** The console, rendered inside its tab panel and kept mounted (hidden) while another tab shows. */
  console?: ReactNode;
  /** Bumped by App to select the Console tab and expand the panel. */
  consoleRequest?: number;
  /** Told whenever the Console tab is selected and the panel expanded. */
  onConsoleActive?(active: boolean): void;
};

const TABS: { id: Tab; label: (ui: UiMessages) => string }[] = [
  { id: "pins", label: (ui) => ui.panel.pinTable },
  { id: "parts", label: (ui) => ui.panel.partsList },
  { id: "power", label: (ui) => ui.panel.power },
];

/** The tabs a tutorial step can point at. */
const TOUR_TABS: Partial<Record<Tab, string>> = { pins: "pin-table-tab", power: "power-tab" };

export function BottomPanel(p: Props) {
  const ui = useUi();
  const { lang } = useLang();
  const first = useRef(loadTab()).current;
  const [chosen, setChosen] = useState<Tab>(first.tab);
  const [collapsed, setCollapsed] = useState(first.collapsed);
  const [height, setHeight] = useState(loadHeight);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const id = useId();
  const drag = useRef<{ y: number; h: number } | null>(null);
  const remembered = useRef(height);

  const tabs = [...TABS, ...(p.hasConsole ? [{ id: "console" as Tab, label: () => CONSOLE[lang].title }] : [])];
  const tab: Tab = chosen === "console" && !p.hasConsole ? "pins" : chosen;
  const consoleActive = tab === "console" && !collapsed;

  const remember = (t: Tab, c: boolean) => {
    try {
      localStorage.setItem(TAB_KEY, JSON.stringify({ tab: t, collapsed: c }));
    } catch {
      /* remembering the tab is a convenience only */
    }
  };
  /** The tab holding the roving tab stop while focus is in the tablist; null when it follows the selected tab. */
  const [focusTab, setFocusTab] = useState<Tab | null>(null);
  const select = (t: Tab) => {
    setChosen(t);
    setCollapsed(false);
    remember(t, false);
    // On a phone the console wants room: raise the panel to the phone's top height (60 %) if it is shorter.
    if (t === "console" && window.innerWidth <= 640 && height < maxHeight()) resize(maxHeight());
  };
  const toggle = () => {
    setCollapsed(!collapsed);
    remember(chosen, !collapsed);
  };

  const onActive = useRef(p.onConsoleActive);
  onActive.current = p.onConsoleActive;
  useEffect(() => {
    onActive.current?.(consoleActive);
  }, [consoleActive]);
  const lastRequest = useRef(p.consoleRequest ?? 0);
  useEffect(() => {
    const n = p.consoleRequest ?? 0;
    if (n === lastRequest.current) return;
    lastRequest.current = n;
    if (!p.hasConsole) return;
    // The Console button toggles, as an IDE's terminal button does: a second press collapses the panel.
    if (chosen === "console" && !collapsed) toggle();
    else select("console");
    // select/toggle only set state and storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.consoleRequest, p.hasConsole]);
  // The board was removed while the Console tab was remembered: forget it, or placing a board later
  // would reopen the console (and start a lab connection) with no click.
  useEffect(() => {
    if (!p.hasConsole && chosen === "console") {
      setChosen("pins");
      remember("pins", collapsed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.hasConsole]);

  useEffect(() => {
    const onResize = () => setHeight((h) => clamp(h));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const resize = (n: number) => {
    const h = clamp(n);
    setHeight(h);
    remembered.current = h;
    try {
      localStorage.setItem(KEY, String(h));
    } catch {
      /* remembering the height is a convenience only */
    }
  };
  /** Double-click on the handle: the tallest the panel goes, or back to the remembered height. */
  const toggleMax = () => {
    if (height >= maxHeight()) setHeight(clamp(remembered.current));
    else {
      remembered.current = height;
      setHeight(maxHeight());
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
  // Manual activation: the arrow keys, Home and End move focus (and the roving tab stop) only;
  // Enter, Space or a click selects, so arrowing past Console never opens it or starts a connection.
  const onTabKey = (e: KeyboardEvent) => {
    const i = Math.max(0, tabs.findIndex((t) => t.id === (focusTab ?? tab)));
    let n = i;
    if (e.key === "ArrowRight") n = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") n = (i + tabs.length - 1) % tabs.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = tabs.length - 1;
    else return;
    e.preventDefault();
    setFocusTab(tabs[n].id);
    document.getElementById(`${id}-tab-${tabs[n].id}`)?.focus();
  };

  const content =
    tab === "pins" ? (
      <PinTable design={p.design} selection={p.selection} onSelect={p.onSelect} />
    ) : tab === "parts" ? (
      <PartsList
        design={p.design}
        readOnly={p.readOnly}
        currency={p.currency}
        onCurrency={p.onCurrency}
        shop={p.shop}
        onShop={p.onShop}
        onApply={p.onApply}
      />
    ) : tab === "power" ? (
      <PowerBudget design={p.design} />
    ) : null;
  const tour = collapsed ? undefined : tab === "pins" ? "pin-table" : tab === "power" ? "power" : undefined;

  return (
    <section
      className={`bottom-panel${collapsed ? " is-collapsed" : ""}`}
      aria-label={ui.panel.region}
      style={collapsed ? undefined : { height }}
    >
      {!collapsed && (
        <div
          className="panel-handle"
          role="separator"
          aria-orientation="horizontal"
          aria-label={ui.panel.resize}
          aria-valuemin={MIN}
          aria-valuemax={maxHeight()}
          aria-valuenow={height}
          title={ui.panel.maximize}
          tabIndex={0}
          onKeyDown={onSepKey}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onDoubleClick={toggleMax}
        />
      )}
      <div className="panel-bar">
        <div role="tablist" aria-label={ui.panel.tabs} className="panel-tabs" onKeyDown={onTabKey}>
          {tabs.map((t) => (
            <button
              key={t.id}
              id={`${id}-tab-${t.id}`}
              type="button"
              role="tab"
              data-tour={TOUR_TABS[t.id]}
              aria-selected={tab === t.id}
              aria-controls={tab === t.id || t.id === "console" ? `${id}-panel-${t.id}` : undefined}
              tabIndex={(focusTab ?? tab) === t.id ? 0 : -1}
              onFocus={() => setFocusTab(t.id)}
              onBlur={() => setFocusTab(null)}
              onClick={() => select(t.id)}
            >
              {t.label(ui)}
            </button>
          ))}
        </div>
        <div className="panel-actions" ref={setActions} />
        <button
          type="button"
          className="icon-btn panel-collapse"
          aria-expanded={!collapsed}
          aria-label={collapsed ? ui.panel.expand : ui.panel.collapse}
          title={collapsed ? ui.panel.expand : ui.panel.collapse}
          onClick={toggle}
        >
          {collapsed ? <ChevronUp aria-hidden size={16} /> : <ChevronDown aria-hidden size={16} />}
        </button>
      </div>
      {content && (
        <div
          role="tabpanel"
          id={`${id}-panel-${tab}`}
          aria-labelledby={`${id}-tab-${tab}`}
          className="panel-body"
          hidden={collapsed}
          data-tour={tour}
        >
          {content}
        </div>
      )}
      {p.hasConsole && (
        <div
          role="tabpanel"
          id={`${id}-panel-console`}
          aria-labelledby={`${id}-tab-console`}
          className="panel-body is-console"
          hidden={!consoleActive}
        >
          <PanelActionsContext.Provider value={actions}>{p.console}</PanelActionsContext.Provider>
        </div>
      )}
    </section>
  );
}
