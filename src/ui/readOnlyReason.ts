import { UI } from "../i18n/ui";
import type { Lang } from "../i18n/lang";

/** Why editing is off in a shared view, in English (kept for code and tests that name it). */
export const READ_ONLY_REASON = UI.en.topBar.readOnlyReason;

/** The same reason in `lang`. */
export const readOnlyReason = (lang: Lang): string => UI[lang].topBar.readOnlyReason;
