import { createContext } from "react";

/** The element in the bottom panel's tab bar where the active tab's actions go (Restart, Show code); null outside the panel. */
export const PanelActionsContext = createContext<HTMLElement | null>(null);
