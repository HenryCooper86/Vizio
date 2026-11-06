// Which currency the parts list shows. Remembered per viewer; a Chinese-language
// browser starts in ¥. Storage can be unavailable, so it only ever helps.

import { useCallback, useState } from "react";
import type { Currency } from "../parts/types";

const KEY = "vizio-maker-v1:currency";

function initial(): Currency {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "usd" || v === "cny") return v;
  } catch {
    /* storage unavailable: use the language default */
  }
  try {
    if (typeof navigator !== "undefined" && /^zh\b/i.test(navigator.language)) return "cny";
  } catch {
    /* no language: USD */
  }
  return "usd";
}

export function useCurrency(): [Currency, (c: Currency) => void] {
  const [currency, set] = useState<Currency>(initial);
  const setCurrency = useCallback((c: Currency) => {
    set(c);
    try {
      localStorage.setItem(KEY, c);
    } catch {
      /* the choice still applies for this visit */
    }
  }, []);
  return [currency, setCurrency];
}
