import type { BuyLink, CnyPrice } from "./types";

// Where Buy links may point. Links are shown as real anchors, so only https
// URLs on known shop hosts are allowed (exact host or a subdomain of it).

const MARKETPLACE_HOSTS = ["taobao.com", "tmall.com", "jd.com"];

// Brand and official-shop domains; added alongside the parts that use them.
export const OFFICIAL_SHOP_HOSTS: string[] = [];

export const SEARCH_SHOP = "JD search";
export const SEARCH_SHOP_TAOBAO = "Taobao search";

/** Tooltip for a search-link Buy button, named after the shop in SEARCH_SHOP. */
export const SEARCH_SIGN_IN_NOTE = `${SEARCH_SHOP.replace(/ search$/i, "")} may ask you to sign in first.`;

export function isShopUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return [...MARKETPLACE_HOSTS, ...OFFICIAL_SHOP_HOSTS].some(
    (h) => host === h || host.endsWith("." + h),
  );
}

export function searchUrl(query: string): string {
  return `https://search.jd.com/Search?keyword=${encodeURIComponent(query)}&enc=utf-8`;
}

export function taobaoSearchUrl(query: string): string {
  return `https://s.taobao.com/search?q=${encodeURIComponent(query)}`;
}

export type Shop = "jd" | "taobao";

/** A search Buy link that keeps its query, so either shop can be searched. */
export function searchBuy(query: string): BuyLink {
  return { url: searchUrl(query), shop: SEARCH_SHOP, query };
}

/** The link's URL for the chosen shop; a link with no query is fixed. */
export function buyUrl(buy: BuyLink, shop: Shop): string {
  if (buy.query === undefined) return buy.url;
  return shop === "taobao" ? taobaoSearchUrl(buy.query) : searchUrl(buy.query);
}

// USD to CNY rate for estimated prices: the PBOC's USD/CNY central parity
// fixing of 6.7459 on 2026-09-22 (secondary report, investingLive:
// https://investinglive.com/central-banks/pboc-sets-usd-cny-central-rate-at-6-7459-vs-estimate-at-6-6989/;
// the PBOC's own page was not read). It is the latest fixing found, not the
// market rate on the day a price was estimated; see ruling R62.
export const USD_TO_CNY = 6.7459;

// A ¥ price converted from a USD price, because no Chinese listing could be
// read. `source` is the JD search for the part: a place to check, not where
// the number came from.
export function estimatedCny(priceUsd: number, query: string): CnyPrice {
  return {
    value: Math.round(priceUsd * USD_TO_CNY),
    source: searchUrl(query),
    checked: "2026-11-06",
    estimate: true,
  };
}
