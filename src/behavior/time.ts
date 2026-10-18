/** Account only for floating-point representation, never a fixed seconds-wide window. */
export function sameSimulationTime(a: number, b: number): boolean {
  return (
    a === b ||
    Math.abs(a - b) <= 4 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b))
  );
}

export function firstSampleAtOrAfter(time: number, stepSize: number): number {
  const quotient = time / stepSize;
  const nearest = Math.round(quotient);
  return sameSimulationTime(time, nearest * stepSize)
    ? nearest
    : Math.ceil(quotient);
}

export function lastSampleAtOrBefore(time: number, stepSize: number): number {
  const quotient = time / stepSize;
  const nearest = Math.round(quotient);
  return sameSimulationTime(time, nearest * stepSize)
    ? nearest
    : Math.floor(quotient);
}
