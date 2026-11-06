import { OFFICIAL_SHOP_HOSTS, SEARCH_SHOP, isShopUrl, searchUrl } from "./shops";

describe("isShopUrl", () => {
  it("accepts marketplace and official-shop https URLs", () => {
    expect(isShopUrl("https://item.taobao.com/x")).toBe(true);
    expect(isShopUrl("https://www.jd.com/")).toBe(true);
    expect(isShopUrl("https://detail.tmall.com/x")).toBe(true);
    expect(isShopUrl("https://taobao.com/")).toBe(true);
    for (const host of OFFICIAL_SHOP_HOSTS)
      expect(isShopUrl(`https://${host}/x`), host).toBe(true);
  });

  it("rejects other schemes, look-alike hosts and unrelated hosts", () => {
    expect(isShopUrl("http://item.taobao.com/x")).toBe(false);
    expect(isShopUrl("https://taobao.com.evil.cn/")).toBe(false);
    expect(isShopUrl("https://eviltaobao.com/")).toBe(false);
    expect(isShopUrl("https://user@evil.cn@item.taobao.com.evil.cn/")).toBe(false);
    expect(isShopUrl("javascript:alert(1)")).toBe(false);
    expect(isShopUrl("https://example.com")).toBe(false);
    expect(isShopUrl("not a url")).toBe(false);
  });
});

describe("searchUrl", () => {
  it("is a shop URL carrying the URL-encoded query", () => {
    const q = "L298N 电机驱动模块";
    const url = searchUrl(q);
    expect(isShopUrl(url)).toBe(true);
    expect(url).toContain(encodeURIComponent(q));
    expect(SEARCH_SHOP).toBe("JD search");
  });
});
