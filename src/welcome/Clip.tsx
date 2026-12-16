// A recording of the app: silent, looping, fetched only as it nears the window
// and playing only while it is on screen. While the page is still (useMotion)
// it shows its first frame, with its own controls unless it is inside a link.

import { useEffect, useRef } from "react";

type Props = {
  src: string;
  poster: string;
  size: readonly [number, number];
  /** What it shows, for someone who cannot see it. */
  label: string;
  moving: boolean;
  /** False inside a link, where a control would be a button in a link. */
  controls?: boolean;
};

export function Clip({ src, poster, size, label, moving, controls = true }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || !moving || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(
      ([e]) => {
        // A browser may refuse to start it (a phone saving power); its poster stays.
        if (e.isIntersecting) void video.play()?.catch(() => {});
        else video.pause();
      },
      { threshold: 0.2 },
    );
    watch.observe(video);
    return () => {
      watch.disconnect();
      video.pause();
    };
  }, [moving, src]);
  return <video ref={ref} src={src} poster={poster} width={size[0]} height={size[1]} muted loop playsInline preload="none" controls={controls && !moving} aria-label={label} />;
}
