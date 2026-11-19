import { Maximize, Waves, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useUi } from "../i18n/LangProvider";
import type { ZoomSource } from "./Diagram";

type Props = {
  compact: boolean;
  showFlow: boolean;
  onShowFlow(on: boolean): void;
  /** The diagram's zoom level (1 = 100%), what changed it, and the controls that change it. */
  zoom: number;
  zoomSource?: ZoomSource;
  onZoomIn(): void;
  onZoomOut(): void;
  onZoomReset(): void;
  onFit(): void;
};

const ZOOM_NEWS_DELAY_MS = 500;

export function ViewControls(p: Props) {
  const t = useUi().topBar;
  const percent = Math.round(p.zoom * 100);
  // Say a new zoom level politely. The fit a design opens with is just where
  // the view starts, and wheel steps are said once they settle.
  const [zoomNews, setZoomNews] = useState("");
  const source = p.zoomSource ?? "control";
  const said = useRef(percent);
  useEffect(() => {
    if (source === "load") {
      said.current = percent;
      return;
    }
    if (percent === said.current) return;
    const say = () => {
      said.current = percent;
      setZoomNews(t.zoomNews(percent));
    };
    if (source !== "wheel") return say();
    const timer = setTimeout(say, ZOOM_NEWS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [percent, source, t]);
  return (
    <div className="view-controls" role="group" aria-label={t.zoom}>
      {!p.compact && (
        <>
          <button type="button" className="icon-btn" aria-label={t.zoomOut} title={t.zoomOut} onClick={p.onZoomOut}>
            <ZoomOut aria-hidden size={16} />
          </button>
          <button
            type="button"
            className="icon-btn zoom-level"
            aria-label={t.zoomLevel(percent)}
            title={t.resetZoomTitle}
            onClick={p.onZoomReset}
          >
            {percent}%
          </button>
          <button type="button" className="icon-btn" aria-label={t.zoomIn} title={t.zoomIn} onClick={p.onZoomIn}>
            <ZoomIn aria-hidden size={16} />
          </button>
          <button
            type="button"
            className="icon-btn flow-btn"
            aria-label={t.showFlow}
            title={t.showFlowTitle}
            aria-pressed={!!p.showFlow}
            onClick={() => p.onShowFlow(!p.showFlow)}
          >
            <Waves aria-hidden size={16} />
            <span>{t.showFlow}</span>
          </button>
        </>
      )}
      <button type="button" className="icon-btn" aria-label={t.fit} title={t.fitTitle} onClick={p.onFit}>
        <Maximize aria-hidden size={16} />
      </button>
      <span className="sr-only" aria-live="polite" data-zoom-announce="">
        {zoomNews}
      </span>
    </div>
  );
}
