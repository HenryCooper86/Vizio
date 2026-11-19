import { partPreview } from "./partPreview";

export function PartThumbnail({ type }: { type: string }) {
  return <img className="part-thumbnail" data-part-icon="" alt="" src={partPreview(type)} loading="lazy" draggable={false} />;
}
