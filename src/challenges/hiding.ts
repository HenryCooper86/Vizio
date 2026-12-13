// While a challenge runs, the places that would show a warning (the panel and
// its badge, the marks on parts and wires, the Power tab's notes, the
// console's reasons) read this and say nothing. A context, so each place asks
// for itself and no prop has to be passed through the panels between.

import { createContext, useContext } from "react";
import "./hidden.css";

export const WarningsHiddenContext = createContext(false);

/** True while a challenge hides the warnings. */
export const useWarningsHidden = (): boolean => useContext(WarningsHiddenContext);
