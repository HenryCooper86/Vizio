import { useId } from "react";

// Vite fingerprints the studio renders; exports embed the bytes separately.
const images = import.meta.glob<string>("./generated/*.png", {
  query: "?url",
  import: "default",
  eager: true,
});
export function renderedArtAvailable(key: string) {
  return Boolean(images[`./generated/${key}.png`]);
}

/** Recolor only painted surfaces, retaining the rendered lighting and hardware. */
export function RenderedArt({
  assetKey,
  color,
  box = [0, 0, 100, 100],
}: {
  assetKey: string;
  color: string;
  box?: number[];
}) {
  const id = `studio-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const href = images[`./generated/${assetKey}.png`];
  const mask = images[`./generated/${assetKey}-mask.png`];
  const [x, y, width, height] = box;
  const hex = /^#[a-f\d]{6}$/i.test(color) ? color.slice(1) : "4586a5";
  const [r, g, b] = [0, 2, 4].map(
    (offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255,
  );
  const placement = { x, y, width, height, preserveAspectRatio: "none" };
  if (!href) return null;
  return (
    <g
      data-visual-style="realistic"
      data-art-style="realistic"
      data-rendered-asset={assetKey}
    >
      {mask && (
        <defs>
          <mask
            id={`${id}-mask`}
            maskUnits="userSpaceOnUse"
            {...{ x, y, width, height }}
            style={{ maskType: "luminance" }}
          >
            <image {...placement} href={mask} />
          </mask>
          <filter
            id={`${id}-paint`}
            colorInterpolationFilters="sRGB"
            x="0"
            y="0"
            width="100%"
            height="100%"
          >
            <feColorMatrix
              type="matrix"
              values={`${r * 0.3} ${r * 0.59} ${r * 0.11} 0 0 ${g * 0.3} ${g * 0.59} ${g * 0.11} 0 0 ${b * 0.3} ${b * 0.59} ${b * 0.11} 0 0 0 0 0 1 0`}
            />
          </filter>
        </defs>
      )}
      <image {...placement} href={href} />
      {mask && (
        <image
          {...placement}
          href={href}
          mask={`url(#${id}-mask)`}
          filter={`url(#${id}-paint)`}
        />
      )}
    </g>
  );
}
