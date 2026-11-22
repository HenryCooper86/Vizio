// A presentation link (rulings R174): an ordinary share link whose address
// also carries `?present=1`, so the design opens straight in the presentation
// view. The design is still the whole of the `#d=` fragment; a copy of Vizio
// that doesn't know the parameter opens the same link as a plain shared view.

export const PRESENT_PARAM = "present";

/** True when the page's address asks for the presentation view. */
export function presentRequested(search: string): boolean {
  try {
    return new URLSearchParams(search).has(PRESENT_PARAM);
  } catch {
    return false;
  }
}

/** The address a presentation link's fragment is added to. */
export const presentBase = (origin: string, pathname: string): string => `${origin}${pathname}?${PRESENT_PARAM}=1`;

/** `search` without the presentation parameter, its other parameters kept: "" or "?a=b". */
export function withoutPresent(search: string): string {
  const q = new URLSearchParams(search);
  q.delete(PRESENT_PARAM);
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}
