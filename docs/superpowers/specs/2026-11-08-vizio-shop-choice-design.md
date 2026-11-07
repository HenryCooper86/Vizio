# Vizio: choose the shop for Buy links

Date: 2026-11-08. Base: main at 14a3ca7.

## Why

Every Buy link is a JD search today (ruling R61). Many makers in China shop on Taobao instead. The search terms are already written in Chinese for every part, so the same query can go to either shop.

## Decisions the owner made (2026-11-08)

1. **JD or Taobao**, chosen by a switch beside the currency switch in the parts list, remembered per browser.
2. **Release.** As in every round: push and deploy after the final review passes.

## The design

- **Data.** Each part's and cable's `buy` keeps its search *query*. A helper `searchBuy(query): BuyLink` replaces the 48 `{ url: searchUrl(q), shop: SEARCH_SHOP }` literals.
  - `BuyLink` gains `query?: string`.
  - Official links (none today; `OFFICIAL_SHOP_HOSTS` is empty) stay as fixed URLs, with no query.
  - The part data's prices, pins and figures don't change. The catalog pins snapshot doesn't change.
- **Shops.** `Shop = "jd" | "taobao"`.
  - JD: `https://search.jd.com/Search?keyword=<q>&enc=utf-8` (unchanged).
  - Taobao: `https://s.taobao.com/search?q=<q>`.
  - `isShopUrl` already allows both hosts.
  - `buyUrl(buy, shop)` returns the link for the chosen shop when the link has a query, and the fixed URL otherwise.
- **The choice.**
  - The `vizio-maker-v1:shop` key holds `"jd"` or `"taobao"`, wrapped in try/catch. The default is `"jd"`, so nothing changes for anyone until they switch.
  - The switch is a two-button group like the USD / ¥ one: "JD / Taobao" in English, "京东 / 淘宝" in Chinese.
  - The group's accessible name is "Shop for Buy links" / 「购买链接的店铺」.
  - The switch shows wherever the parts list shows Buy links: in both currencies, at every width.
- **Where it applies.**
  - **Parts list:** the Buy links, their accessible names ("Buy X on JD search" / "on Taobao search", and the Chinese equivalents), and the sign-in note. Both shops usually ask for sign-in, so both get the note.
  - **Exports:** the CSV parts list and the printable summary use the chosen shop. `partsList`, `partsListCsv` and `summaryHtml` take the shop, defaulting to `"jd"` so existing calls and tests don't change.
- **Ruling R69.** Taobao is offered as a choice, not the default, because of R61's sign-in finding.

## Anti-goals

- **A changed query.** Any part's query must stay the same as today: the JD URLs, decoded, are byte-identical.
- **Links outside the allowed hosts.**
- **Changes for makers who never switch.** JD stays the default.

## Tests

- **Data:**
  - Every part and cable with `buy` has a query.
  - `buyUrl(buy, "jd")` equals today's URL for every catalog entry (a snapshot comparison against the current `def.buy.url` before the refactor).
  - `buyUrl(buy, "taobao")` is an `isShopUrl` on s.taobao.com carrying the same query.
- **Choice:** JD by default. Switching changes every Buy link's `href`, accessible name and note, and the choice is remembered. Storage that throws still works for the visit. Chinese labels are covered.
- **Exports:** the CSV and the summary use the Taobao URLs when Taobao is chosen, and are unchanged by default.

## Left to the builder

- Where the shop state lives: a `useShop` hook beside `useCurrency`, passed the same way the currency is.
