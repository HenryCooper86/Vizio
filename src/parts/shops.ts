// Where Buy links may point. Links are shown as real anchors, so only https
// URLs on known shop hosts are allowed (exact host or a subdomain of it).

const MARKETPLACE_HOSTS = ["taobao.com", "tmall.com", "jd.com"];

// Brand and official-shop domains; added alongside the parts that use them.
export const OFFICIAL_SHOP_HOSTS: string[] = [];

export const SEARCH_SHOP = "JD search";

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
