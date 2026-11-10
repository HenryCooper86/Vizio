// The Lab's terminal: xterm.js on the panel's remaining height. It lives in
// its own lazy chunk (with its stylesheet), loaded only once a companion has
// answered, so the hosted site carries none of it otherwise. Output goes in
// through `subscribe`, so the hook can buffer what arrives before this chunk
// has loaded. xterm renders bytes as text cells; nothing here touches HTML.

import "@xterm/xterm/css/xterm.css";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal as XTerm, type ITheme } from "@xterm/xterm";
import { useEffect, useRef } from "react";
import { DARK, LIGHT, type Palette } from "../../ui/palette";

type Props = {
  onData(data: string): void;
  onResize(cols: number, rows: number): void;
  /** Registers a writer for the companion's output; returns how to stop. */
  subscribe(write: (data: string) => void): () => void;
  theme: "light" | "dark";
  label: string;
};

/** The terminal wears the diagram's palette: panel colours, the accent as the cursor. */
function xtermTheme(p: Palette, theme: "light" | "dark"): ITheme {
  return {
    background: theme === "dark" ? "#1b2229" : "#ffffff",
    foreground: p.text,
    cursor: p.accent,
    cursorAccent: theme === "dark" ? "#1b2229" : "#ffffff",
    selectionBackground: theme === "dark" ? "#33404b" : "#d0d5da",
  };
}

export default function Terminal({ onData, onResize, subscribe, theme, label }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<XTerm | null>(null);
  const handlers = useRef({ onData, onResize });
  handlers.current = { onData, onResize };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const t = new XTerm({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 13,
      cursorBlink: true,
      scrollback: 2000,
      theme: xtermTheme(theme === "dark" ? DARK : LIGHT, theme),
    });
    const fit = new FitAddon();
    t.loadAddon(fit);
    t.open(el);
    term.current = t;
    const refit = () => {
      try {
        fit.fit();
      } catch {
        /* hidden or zero-sized: fits when it has a size */
      }
    };
    refit();
    t.focus();
    const d1 = t.onData((d) => handlers.current.onData(d));
    const d2 = t.onResize(({ cols, rows }) => handlers.current.onResize(cols, rows));
    handlers.current.onResize(t.cols, t.rows);
    const off = subscribe((data) => t.write(data));
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(refit) : null;
    ro?.observe(el);
    // The column around it changes size when the panel is dragged, maximised or expanded from collapsed.
    if (el.parentElement) ro?.observe(el.parentElement);
    return () => {
      ro?.disconnect();
      off();
      d1.dispose();
      d2.dispose();
      t.dispose();
      term.current = null;
    };
    // The terminal is made once per mount; theme changes are applied below.
  }, [subscribe]);

  useEffect(() => {
    if (term.current) term.current.options.theme = xtermTheme(theme === "dark" ? DARK : LIGHT, theme);
  }, [theme]);

  return <div className="console-terminal" ref={host} role="group" aria-label={label} />;
}
