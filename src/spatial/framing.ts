export function fitSceneDistance(
  size: { x: number; y: number; z: number },
  fov: number,
  aspect: number,
) {
  return (
    ((Math.max(size.x, size.y, size.z, 0.01) /
      Math.tan((fov * Math.PI) / 360)) *
      0.8) /
    Math.min(aspect, 1)
  );
}
