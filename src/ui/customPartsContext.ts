// How the parts library and a part's card open the form for the maker's own
// parts (CustomPartDialog), without threading callbacks through the diagram.
// Null while the open design is read-only: the form is not offered then.

import { createContext, useContext } from "react";
import type { CustomPartSpec } from "../parts/custom";

export type CustomPartActions = {
  /** Opens the form for a new part, named `name` when given (what was typed in the library's search). */
  make(name?: string): void;
  /** Opens the form for a new part that starts as `template`, a copy of the catalog part named `of`. */
  makeFrom(template: CustomPartSpec, of: string): void;
  /** Saves the library's parts to a file. */
  exportParts(): void;
  /** Adds the valid parts of a parts file to the library. */
  importParts(file: File): void;
  /** Copies a shared part (a community part) into the library, and says so. */
  addShared(spec: CustomPartSpec): void;
  /** Opens the form on the part with this id (the open design's copy, else the library's). */
  edit(id: string): void;
};

export const CustomPartsContext = createContext<CustomPartActions | null>(null);

export const useCustomPartActions = (): CustomPartActions | null => useContext(CustomPartsContext);
