// Which shop the Buy links search. Remembered per viewer; JD is the default.
// Storage can be unavailable, so it only ever helps.

import { useCallback, useState } from "react";
import type { Shop } from "../parts/shops";

const KEY = "vizio-maker-v1:shop";

function initial(): Shop {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "jd" || v === "taobao") return v;
  } catch {
    /* storage unavailable: JD */
  }
  return "jd";
}

export function useShop(): [Shop, (s: Shop) => void] {
  const [shop, set] = useState<Shop>(initial);
  const setShop = useCallback((s: Shop) => {
    set(s);
    try {
      localStorage.setItem(KEY, s);
    } catch {
      /* the choice still applies for this visit */
    }
  }, []);
  return [shop, setShop];
}
