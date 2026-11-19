// The overview's recordings play while they are on screen and stop when they
// leave it. With reduced motion, or without IntersectionObserver, each waits
// for its own Play control, which the markup leaves visible for that case.

import { useEffect } from "react";

export function useClips(): void {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const clips = Array.from(document.querySelectorAll<HTMLVideoElement>(".welcome-clip video"));
    const watch = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const video = e.target as HTMLVideoElement;
          if (e.isIntersecting) {
            void video.play().catch(() => {
              video.controls = true;
            });
          } else video.pause();
        }
      },
      { threshold: 0.35 },
    );
    for (const video of clips) {
      video.controls = false;
      watch.observe(video);
    }
    return () => {
      watch.disconnect();
      for (const video of clips) video.controls = true;
    };
  }, []);
}
