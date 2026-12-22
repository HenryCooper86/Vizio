// The place of a piece of the page that loads on its own. Without a boundary, one
// file that fails to download (a dropped connection) takes the whole page with
// it; here only the piece is lost, and it says so. A failed import stays failed
// for the life of the page in some browsers, so the way back is a reload.

import { Component, Suspense, type ReactNode } from "react";
import { LOADED } from "../i18n/loaded";
import { useLang } from "../i18n/LangProvider";

function Failed({ kind }: { kind: "piece" | "floating" | "page" }) {
  const m = LOADED[useLang().lang];
  return (
    <div className={`load-failed is-${kind}`} role="alert">
      <p>{kind === "page" ? m.page : m.piece}</p>
      <button type="button" className="icon-btn" onClick={() => window.location.reload()}>
        {m.reload}
      </button>
    </div>
  );
}

export class Boundary extends Component<{ kind: "piece" | "floating" | "page"; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Failed kind={this.props.kind} /> : this.props.children;
  }
}

function Loading() {
  return (
    <p className="piece-loading" role="status">
      {LOADED[useLang().lang].loading}
    </p>
  );
}

/** `floating` for a dialog or a card, which has no place of its own on the page: nothing shows while it loads. */
export function Loaded({ children, floating = false, fallback }: { children: ReactNode; floating?: boolean; fallback?: ReactNode }) {
  return (
    <Boundary kind={floating ? "floating" : "piece"}>
      <Suspense fallback={fallback ?? (floating ? null : <Loading />)}>{children}</Suspense>
    </Boundary>
  );
}
