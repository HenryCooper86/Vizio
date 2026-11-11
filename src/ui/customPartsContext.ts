// How the parts library and a part's card open the form for the maker's own
// parts (CustomPartDialog), without threading callbacks through the diagram.
// Null while the open design is read-only: the form is not offered then.

import { createContext, useContext } from "react";

export type CustomPartActions = {
  /** Opens the form for a new part. */
  make(): void;
  /** Opens the form on the part with this id (the open design's copy, else the library's). */
  edit(id: string): void;
};

export const CustomPartsContext = createContext<CustomPartActions | null>(null);

export const useCustomPartActions = (): CustomPartActions | null => useContext(CustomPartsContext);
