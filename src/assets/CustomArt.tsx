import { modelMeta, safeModelPreview } from "./modelStore";

/**
 * Artwork for uploaded models: the stored isometric preview when the model is
 * on this device, otherwise a neutral crate glyph that keeps projects legible
 * after an upload is deleted or a JSON import travels between devices.
 * Previews are filtered to embedded raster images, so a legacy record can
 * never make the canvas request a remote or scripted resource.
 */
export function CustomArt({
  customModelId,
  color,
}: {
  customModelId?: string;
  color: string;
}) {
  const meta = modelMeta(customModelId);
  const preview = safeModelPreview(meta?.preview);
  if (preview)
    return (
      <image
        x={0}
        y={0}
        width={100}
        height={100}
        href={preview}
        preserveAspectRatio="xMidYMid meet"
      />
    );
  return (
    <g stroke="#304350" strokeWidth={1.3} strokeLinejoin="round">
      <path d="M50 10 88 30V72L50 92 12 72V30Z" fill="#E7EDF1" />
      <path d="M50 10 88 30 50 50 12 30Z" fill={color} opacity={0.45} />
      <path d="M12 30 50 50 88 30" fill="none" opacity={0.45} />
      <path d="M50 50V92" fill="none" opacity={0.45} />
      <path d="M31 20 69 41M38 16 76 37" fill="none" opacity={0.35} />
    </g>
  );
}
