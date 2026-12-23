// The pin table, parts list, power budget and (with a board placed) the console and the 3D view, as
// tabs at every width. The height is resizable by drag or keyboard, the tab and collapsed state are remembered.

import { warmSim3d } from "../sim3d/warm";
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
/** The least height the 3D tab opens at; a shorter panel is raised to it. */
const SIM3D_MIN = 380;
/** With no height of the maker's own, the 3D tab opens at this share of the window (R193): a robot wants room to be seen. */
const SIM3D_SHARE = 0.55;
/** "0" once the maker turns the console beside the 3D view off; a convenience kept on this device. */
const BESIDE_KEY = "vizio-maker-v1:panel-beside";
/** From this window width the console fits beside the 3D view; below it the two stay separate tabs. */
export const BESIDE_MIN = 900;
function loadBeside(): boolean {
  try {
    return localStorage.getItem(BESIDE_KEY) !== "0";
  } catch {
    return true;
  }
}

// Four fifths of the window on a desktop (a terminal wants room); three fifths on a phone, where the
// diagram would otherwise all but vanish.
// Never more than the room there is: the diagram above keeps its minimum height (styles.css),
// so a taller height would not be drawn and the handle would have a dead stretch.
const DIAGRAM_MIN_HEIGHT = 240;
const maxHeight = (panel?: HTMLElement | null) => {
  const share = Math.round(window.innerHeight * (window.innerWidth <= 640 ? 0.6 : 0.8));
  const column = panel?.parentElement?.clientHeight ?? 0; // 0 before layout (and in tests)
  const toolsHeight = panel?.parentElement?.querySelector<HTMLElement>(".drawing-bar")?.offsetHeight ?? 0;
  return Math.max(MIN, column > 0 ? Math.min(share, column - DIAGRAM_MIN_HEIGHT - toolsHeight) : share);
};
const clamp = (n: number, panel?: HTMLElement | null) => Math.min(maxHeight(panel), Math.max(MIN, Math.round(n)));

function loadHeight(): number {
  try {
    const n = Number(localStorage.getItem(KEY));
    if (n > 0) return clamp(n);
  } catch {
    /* storage unavailable: use the default */
  }
  return clamp(DEFAULT);
}

type Tab = "pins" | "parts" | "power" | "console" | "sim3d";
const TAB_IDS: Tab[] = ["pins", "parts", "power", "console", "sim3d"];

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
  onBuildFocus?(id: string | null): void;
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
  /** Told whenever the console shows: its tab is selected and the panel expanded, or it is `beside` the 3D view. */
  onConsoleActive?(active: boolean, beside: boolean): void;
  /** The console shows the real board's monitor: with no height of the maker's own, its tab opens as tall as the 3D one. */
  consoleTall?: boolean;
  /** True when a board is placed: the 3D tab is listed, after Console. */
  hasSim3d?: boolean;
  /** The 3D view, rendered inside its tab panel and kept mounted (hidden) while another tab shows. */
  sim3d?: ReactNode;
  /** Told whenever the 3D tab is selected and the panel expanded. */
  onSim3dActive?(active: boolean): void;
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
  // The height the maker chose; what is drawn is that height clamped to the room there is now,
  // so a window made smaller and then larger again gives the chosen height back.
  const [wanted, setHeight] = useState(loadHeight);
  const section = useRef<HTMLElement>(null);
  const [, redraw] = useState(0);
  const top = () => maxHeight(section.current);
  const height = clamp(wanted, section.current);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const id = useId();
  const drag = useRef<{ y: number; h: number } | null>(null);
  const remembered = useRef(wanted);

  const tabs = [
    ...TABS,
    ...(p.hasConsole ? [{ id: "console" as Tab, label: () => CONSOLE[lang].title }] : []),
    ...(p.hasSim3d ? [{ id: "sim3d" as Tab, label: (u: UiMessages) => u.panel.sim3d }] : []),
  ];
  const tab: Tab = (chosen === "console" && !p.hasConsole) || (chosen === "sim3d" && !p.hasSim3d) ? "pins" : chosen;
  const sim3dActive = tab === "sim3d" && !collapsed;
  // The console beside the 3D view (R160): a command and what it does to the arm, in one look.
  const [beside, setBeside] = useState(loadBeside);
  const canBeside = sim3dActive && !!p.hasConsole && window.innerWidth >= BESIDE_MIN;
  const split = canBeside && beside;
  const consoleActive = (tab === "console" && !collapsed) || split;
  const toggleBeside = () => {
    setBeside(!beside);
    try {
      localStorage.setItem(BESIDE_KEY, beside ? "0" : "1");
    } catch {
      /* a convenience only */
    }
  };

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
    // On a phone the console (and the 3D view) wants room: raise the panel to the phone's top height (60 %) if it is shorter.
    if ((t === "console" || t === "sim3d") && window.innerWidth <= 640 && height < top()) resize(top());
  };
  const toggle = () => {
    setCollapsed(!collapsed);
    remember(chosen, !collapsed);
  };

  const onActive = useRef(p.onConsoleActive);
  onActive.current = p.onConsoleActive;
  useEffect(() => {
    onActive.current?.(consoleActive, split);
  }, [consoleActive, split]);
  const on3dActive = useRef(p.onSim3dActive);
  on3dActive.current = p.onSim3dActive;
  useEffect(() => {
    on3dActive.current?.(sim3dActive);
  }, [sim3dActive]);
  // The 3D view needs enough height to show an arm (R160), however its tab came to show.
  // With no height the maker set (nothing stored), it opens taller and gives the height back when the tab is left;
  // the raise is not stored, so only a drag, a key or Larger view makes the height theirs.
  // The real board's monitor is raised the same way (R223): its buttons, messages and log need the room.
  const tall = sim3dActive || (!!p.consoleTall && tab === "console" && !collapsed);
  const autoRaised = useRef(false);
  useEffect(() => {
    const own = (() => {
      try {
        return localStorage.getItem(KEY) !== null;
      } catch {
        return true;
      }
    })();
    if (tall && !own && window.innerWidth > 640) {
      autoRaised.current = true;
      setHeight(clamp(Math.max(SIM3D_MIN, window.innerHeight * SIM3D_SHARE), section.current));
    } else if (sim3dActive && clamp(wanted, section.current) < SIM3D_MIN) resize(SIM3D_MIN);
    else if (!tall && autoRaised.current) {
      autoRaised.current = false;
      if (!own) setHeight(clamp(DEFAULT, section.current));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim3dActive, tall]);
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
  // The same for the 3D tab, which would otherwise load the physics with no click.
  useEffect(() => {
    if (!p.hasSim3d && chosen === "sim3d") {
      setChosen("pins");
      remember("pins", collapsed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.hasSim3d]);

  useEffect(() => {
    const onResize = () => redraw((n) => n + 1);
    window.addEventListener("resize", onResize);
    redraw((n) => n + 1); // once laid out, the real room is known
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const resize = (n: number) => {
    const h = clamp(n, section.current);
    setHeight(h);
    // The tallest height is what a double-click toggles away from, never what it returns to.
    if (h < top()) remembered.current = h;
    try {
      localStorage.setItem(KEY, String(h));
    } catch {
      /* remembering the height is a convenience only */
    }
  };
  /** Double-click on the handle: the tallest the panel goes, or back to the remembered height. */
  const toggleMax = () => {
    if (height >= top()) setHeight(clamp(remembered.current < top() ? remembered.current : DEFAULT, section.current));
    else {
      remembered.current = height;
      setHeight(top());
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
      <PinTable key={p.design.id} design={p.design} selection={p.selection} onSelect={p.onSelect}
        onApply={p.readOnly ? undefined : p.onApply}
        onBuildFocus={collapsed ? undefined : p.onBuildFocus}
        onBuildOpen={() => {
          const minimum = window.innerWidth <= 640 ? 340 : 250;
          if (height < minimum) setHeight(clamp(minimum, section.current));
        }} />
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
      ref={section}
      className={`bottom-panel${collapsed ? " is-collapsed" : ""}${split ? " is-split" : ""}`}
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
          aria-valuemax={top()}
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
              aria-controls={tab === t.id || t.id === "console" || t.id === "sim3d" ? `${id}-panel-${t.id}` : undefined}
              tabIndex={(focusTab ?? tab) === t.id ? 0 : -1}
              onFocus={() => {
                setFocusTab(t.id);
                if (t.id === "sim3d") warmSim3d();
              }}
              onPointerEnter={t.id === "sim3d" ? warmSim3d : undefined}
              onBlur={() => setFocusTab(null)}
              onClick={() => select(t.id)}
            >
              {t.label(ui)}
            </button>
          ))}
        </div>
        <div className="panel-actions" ref={setActions} />
        {canBeside && (
          <button type="button" className="icon-btn" aria-pressed={beside} onClick={toggleBeside}>
            {ui.panel.beside}
          </button>
        )}
        {sim3dActive && (
          // The 3D view wants room: the same toggle as a double-click on the handle.
          <button type="button" className="icon-btn" aria-pressed={height >= top()} onClick={toggleMax}>
            {ui.panel.larger}
          </button>
        )}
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
      {p.hasSim3d && (
        <div
          role="tabpanel"
          id={`${id}-panel-sim3d`}
          aria-labelledby={`${id}-tab-sim3d`}
          className="panel-body is-sim3d"
          hidden={!sim3dActive}
        >
          {p.sim3d}
        </div>
      )}
    </section>
  );
}
