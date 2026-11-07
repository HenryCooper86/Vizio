# Vizio Shop Choice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Makers choose JD or Taobao for Buy links. The links are built from each part's stored Chinese search query, and the choice is remembered per browser. JD stays the default.

**Architecture:** `BuyLink` keeps a `query`, filled in by a `searchBuy(query)` helper. `buyUrl(buy, shop)` builds the link for the chosen shop. A `useShop` hook holds the choice, and it is passed down to the parts list and the exports alongside the currency.

**Tech Stack:** React 19, TypeScript, vitest + Testing Library. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-08-vizio-shop-choice-design.md`

## Global Constraints

- **Defaults stay the same.** JD is the default, so every existing output and test stays unchanged. New `shop` parameters default to `"jd"`.
- **Queries don't change.** For every catalog entry, `buyUrl(buy, "jd")` is byte-identical to today's `buy.url`.
- **URLs:**
  - JD: `https://search.jd.com/Search?keyword=<encodeURIComponent(q)>&enc=utf-8`
  - Taobao: `https://s.taobao.com/search?q=<encodeURIComponent(q)>`
  - Only `isShopUrl` hosts are allowed.
- **Storage:** the key `vizio-maker-v1:shop` holds `"jd"` or `"taobao"`, wrapped in try/catch.
- **Labels:** "JD" / "Taobao" in English and 京东 / 淘宝 in Chinese. The group's accessible name is "Shop for Buy links" / 「购买链接的店铺」.
- **Out of scope:** part prices, pins and figures. The pins snapshot is unchanged.
- **Commits:** `area: what changed` style, with no Co-Authored-By line and no mention of AI. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A part whose query contains characters that need encoding** (spaces, Chinese, `+`, `&`): the Taobao URL is valid and the decoded query matches. *(Task 1 test.)*
2. **A Buy link with no query** (a future official link) uses its fixed URL for either shop. *(Task 1 test.)*
3. **Switching shop while the CSV is exported** gives the chosen shop's URLs. *(Task 2 test.)*

---

### Task 1: Search queries in the data, and links for either shop

**Files:**
- Modify: `src/parts/types.ts` (`BuyLink.query?`), `src/parts/shops.ts` (`Shop`, `searchBuy`, `buyUrl`, `taobaoSearchUrl`), every part def and cable that uses `searchUrl` for `buy` (48 sites), `docs/rulings-2026-11-02.md` (R69)
- Test: `src/parts/shops.test.ts`, `src/parts/catalog.test.ts` (new cases)

**Interfaces (produces):**
```ts
export type Shop = "jd" | "taobao";
export function searchBuy(query: string): BuyLink;              // { url: searchUrl(query), shop: SEARCH_SHOP, query }
export function buyUrl(buy: BuyLink, shop: Shop): string;        // query ? that shop's search : buy.url
export function taobaoSearchUrl(query: string): string;
```

- [ ] **Step 1: Write the failing tests.**
  - Snapshot today's `def.buy.url` for every part and cable into the test as a fixed list. Do this before refactoring, so the list holds the real current URLs.
  - After the refactor, `buyUrl(buy, "jd")` must equal that list exactly.
  - `buyUrl(buy, "taobao")` must be an `isShopUrl` on `s.taobao.com`, and its decoded `q` must equal the decoded JD keyword.
  - Every catalog `buy` has a `query`.
  - A Buy link with no query returns its fixed URL for both shops.
  - The encoding cases from Review Focus 1.
- [ ] **Step 2:** Implement, then replace the 48 literals with `searchBuy(q)`, keeping each query string exactly as it is. Add R69.
- [ ] **Step 3:** Run `npm test && npm run build`, then commit: `parts: Buy links keep their search query and can point at JD or Taobao`.

### Task 2: The shop switch, the parts list and the exports

**Files:**
- Create: `src/ui/useShop.ts`
- Modify: `src/tables/partsList.ts` (rows carry the chosen URL), `src/ui/PartsList.tsx`, `src/ui/BottomPanel.tsx`, `src/App.tsx`, `src/ui/ExportMenu.tsx`, `src/export/csv.ts`, `src/export/summary.ts`, `src/i18n/ui.ts`, `src/i18n/export.ts` if needed, `README.md`, `CHANGELOG.md`
- Test: `src/ui/shop.test.tsx`

**Interfaces:**
- Consumes `Shop` and `buyUrl` (Task 1).
- Produces:
  - `useShop(): [Shop, (s: Shop) => void]`
  - `partsList(d, currency, lang = "en", shop: Shop = "jd")`, with each row's `buy.url` set to `buyUrl(def.buy, shop)`
  - `partsListCsv(d, currency, lang = "en", shop = "jd")`
  - `summaryHtml(d, currency, lang = "en", shop = "jd")`

- [ ] **Step 1: Write the failing tests.**
  - JD by default: links point at `search.jd.com`.
  - Switching to Taobao changes every Buy link's `href` to `s.taobao.com`, its accessible name says Taobao, and the sign-in note names Taobao. The choice is remembered across a re-render.
  - Blocked storage still works for the visit.
  - Chinese labels: 京东 / 淘宝, and the group name 「购买链接的店铺」.
  - The CSV and the summary use the Taobao URLs when Taobao is chosen, and are byte-identical to today with the default (Review Focus 3).
- [ ] **Step 2:** Implement. Docs: a README sentence and a CHANGELOG "Added" line.
- [ ] **Step 3:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`, then commit: `ui: choose JD or Taobao for Buy links`.
