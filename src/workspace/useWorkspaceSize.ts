import { useEffect, useRef, useState } from "react";
import type { Bounds } from "./panels";

export function useWorkspaceSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState<Bounds>(() => ({
    width: window.innerWidth || 1200,
    height: Math.max(240, (window.innerHeight || 900) - 190),
  }));
  const [compact, setCompact] = useState(() => window.innerWidth < 760);
  useEffect(() => {
    const update = () => {
      const rect = ref.current?.getBoundingClientRect();
      const next = {
        width: rect?.width || window.innerWidth || 1200,
        height:
          rect?.height || Math.max(240, (window.innerHeight || 900) - 190),
      };
      setBounds((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      );
      setCompact(window.innerWidth < 760);
    };
    update();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (ref.current) observer?.observe(ref.current);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);
  return { ref, bounds, compact };
}
