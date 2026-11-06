# Vizio RMB Prices and Buy Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A ¥ RMB price and a Buy link for every catalog part and paid cable, a USD/¥ switch on the parts list, per-currency price overrides, and exports that follow the chosen currency.

**Architecture:** Static catalog data (`priceCny`, `buy`) on `PartDef` and `CableType`, checked by catalog invariants. `partsList(design, currency)` returns rows in either currency; an optional `pricesCny` on `Design` holds ¥ overrides (schema stays 2). A `useCurrency` hook in `App` owns the per-browser choice and passes it to the parts list and the export menu.

**Tech Stack:** React 19, TypeScript, Vite, vitest + Testing Library, zod. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-06-vizio-rmb-store-design.md` (read it before every task).

## Global Constraints

- No new dependencies. No changes to `src/checks/` or warnings.
- `Currency = "usd" | "cny"`. ¥ prices are whole yuan. `PRICE_CNY_MAX = 100_000`.
- Every URL in `priceCny.source` or `buy.url` is `https:` on an allowed host: taobao.com, tmall.com, jd.com and their subdomains, or an official maker shop domain listed in `OFFICIAL_SHOP_HOSTS`. Links come only from the catalog, never from design data.
- A ¥ price not read from a real listing is `estimate: true` with a comment saying how it was derived; USD conversion is the last resort and says so. Official `buy` links are used only when opened and confirmed to show the exact product (`checked` date); otherwise a search link.
- A part with no Chinese seller keeps an estimated ¥ price and has no `buy`; each such part gets a numbered ruling in `docs/rulings-2026-11-02.md`.
- Cables with `priceUsd: 0` have `priceCny.value: 0` and no `buy`.
- Buy links: `target="_blank"`, `rel="noopener noreferrer"`, visible text "Buy", accessible name "Buy <name> on <shop> (opens in a new tab)".
- Currency preference key: `vizio-maker-v1:currency` (`"usd"`/`"cny"`), try/catch around storage; no stored value → `navigator.language` starting with `zh` gives `"cny"`, else `"usd"`.
- Commits: `area: what changed` style, no Co-Authored-By, no AI mention. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **A shared link or file carrying a crafted `pricesCny`** (negative, NaN, huge, unknown type): parsing drops bad entries the way `prices` does; nothing renders a non-number. *(Task 4 test.)*
2. **Storage blocked** (private window throws on `localStorage`): the switch still works for the session and defaults by language. *(Task 5 test.)*
3. **A ¥ override typed with decimals or a "¥" sign** ("85.5", "¥85"): rejected with the ¥ error, never stored as 85.5. *(Task 4 test.)*
4. **Old designs and the bundled example** open with no `pricesCny` and the example's share link stays within its length test. *(Task 4 test.)*
5. **Summary with a part name containing HTML** in ¥ mode: link text and href escaped, CSP unchanged. *(Task 6 test.)*

---

### Task 1: Shop data types, URL rules and catalog invariants

**Files:**
- Modify: `src/parts/types.ts`, `src/parts/ports.ts` (types only)
- Create: `src/parts/shops.ts`
- Modify: `src/parts/catalog.test.ts`

**Interfaces:**
- Produces in `src/parts/types.ts`:
  ```ts
  export type Currency = "usd" | "cny";
  export type CnyPrice = { value: number; source: string; checked: string; estimate?: boolean };
  export type BuyLink = { url: string; shop: string; checked?: string };
  ```
  and optional `priceCny?: CnyPrice; buy?: BuyLink;` on `PartDef` and on `CableType` (optional now; Task 3 makes the invariant require `priceCny`).
- Produces in `src/parts/shops.ts`: `OFFICIAL_SHOP_HOSTS: string[]`, `isShopUrl(url: string): boolean` (https and an allowed host or subdomain), `searchUrl(query: string): string`, `SEARCH_SHOP: string` (e.g. "Taobao search" or "JD search").
- Produces in `catalog.test.ts`: `PENDING_STORE: Set<string>` of part and cable-type ids the store invariants skip (initially all).

- [ ] **Step 1: Decide the search marketplace.** Fetch `https://s.taobao.com/search?q=L298N` without cookies. If it redirects to a login page, `searchUrl` uses `https://search.jd.com/Search?keyword=<encodeURIComponent(q)>&enc=utf-8` and `SEARCH_SHOP = "JD search"`; otherwise Taobao. Record the result as a ruling.
- [ ] **Step 2: Write failing tests** in a new `src/parts/shops.test.ts`: `isShopUrl` accepts `https://item.taobao.com/x`, `https://www.jd.com/`, `https://detail.tmall.com/x`, each official host; rejects `http://item.taobao.com/x`, `https://taobao.com.evil.cn/`, `javascript:alert(1)`, `https://example.com`. `searchUrl("L298N 电机驱动模块")` is an `isShopUrl` URL that contains the query URL-encoded.
- [ ] **Step 3: Write the store invariants** in `catalog.test.ts` (skipping `PENDING_STORE`): every part and cable type with `priceUsd > 0` has `priceCny` with a positive integer `value`, `checked` matching `/^\d{4}-\d{2}-\d{2}$/` and `isShopUrl(source)`; `buy`, when present, has `isShopUrl(url)`; cables with `priceUsd === 0` have `priceCny.value === 0` and no `buy`.
- [ ] **Step 4: Implement** the types and `shops.ts`. Run `npx vitest run src/parts`; PASS. Temporarily un-pend `l298n`, see the invariant fail, restore.
- [ ] **Step 5: `npm test && npm run build`**, commit: `parts: shop link rules and RMB price fields`.

### Task 2: ¥ prices and Buy links for boards and RDK accessories

**Files:** the ten board defs; `rdk-*` camera, adapter, power and PoE defs; `src/parts/catalog.test.ts`; `src/parts/shops.ts` (official hosts); `docs/rulings-2026-11-02.md`.

**Interfaces:** consumes Task 1's types, `isShopUrl`, `searchUrl`, `SEARCH_SHOP`, `PENDING_STORE`.

- [ ] **Step 1:** For each part, look for the maker's official Chinese store listing (D-Robotics, Raspberry Pi's authorised Chinese distributors, Espressif's official Taobao store, Arduino's official China store) and a Chinese listing price. Record what was actually read; anything not read becomes `estimate: true` with a derivation comment, and the part uses `buy: { url: searchUrl(<Chinese query>), shop: SEARCH_SHOP }`.
- [ ] **Step 2: Write failing pinned tests** for each part's `priceCny.value`, `estimate` flag and whether `buy` is official or search (pin the official URL's host), and remove these ids from `PENDING_STORE`.
- [ ] **Step 3: Add the data**; add each official shop domain used to `OFFICIAL_SHOP_HOSTS`.
- [ ] **Step 4: Run** the catalog tests; PASS. If the part snapshot test changes (it shouldn't: prices aren't pins), stop and report.
- [ ] **Step 5: Rulings** for every estimate and every part left without a link; `npm test && npm run build`; commit: `parts: RMB prices and buy links for boards and RDK accessories`.

### Task 3: ¥ prices and Buy links for every other part and cable

**Files:** the remaining part defs; `src/parts/ports.ts` (cable data); `src/parts/catalog.test.ts` (delete `PENDING_STORE`, make `priceCny` required by the invariant on every part and cable type); `docs/rulings-2026-11-02.md`.

- [ ] **Step 1:** Same research and recording rules as Task 2, for motors, drivers, sensors, cameras, power parts, helpers and every cable type. Search queries use the words Chinese sellers list under (e.g. "TT马达 减速电机", "SG90 舵机", "HC-SR04 超声波模块").
- [ ] **Step 2: Write failing pinned tests**; delete `PENDING_STORE`.
- [ ] **Step 3: Add the data.**
- [ ] **Step 4: Run** the catalog tests; PASS.
- [ ] **Step 5: Rulings**, `npm test && npm run build`, commit: `parts: RMB prices and buy links for every part and cable`.

### Task 4: Per-currency prices in the design and the parts list table

**Files:**
- Modify: `src/design/types.ts`, `src/design/schema.ts`, `src/design/commands.ts`, `src/tables/partsList.ts`
- Modify (mechanical, keep behavior): `src/ui/PartsList.tsx`, `src/export/csv.ts`, `src/export/summary.ts` callers for renamed fields
- Test: `src/design/schema.test.ts`, `src/design/commands.test.ts`, `src/tables/tables.test.ts`, `src/examples/obstacleCar.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // design/types.ts
  pricesCny?: Record<string, number>; // ¥ overrides by part or cable type, whole yuan
  export const PRICE_CNY_MAX = 100_000;
  // design/commands.ts
  export function setPrice(d: Design, type: string, input: string, currency?: Currency): { design: Design; error: string | null };
  // tables/partsList.ts
  export type PartRow = { kind: "part" | "cable"; type: string; name: string; qty: number; unit: number; line: number; overridden: boolean; estimate: boolean; buy?: BuyLink };
  export function partsList(d: Design, currency?: Currency): { rows: PartRow[]; total: number; estimate: boolean };
  ```
  `currency` defaults to `"usd"`. `estimate` is true when a row's ¥ catalog price is an estimate and not overridden (always false in USD). `buy` comes from the catalog. ¥ error copy: "Enter a price between ¥0 and ¥100,000." (USD error unchanged).

- [ ] **Step 1: Write failing tests:**
  - `schema.test.ts`: a design without `pricesCny` parses with `pricesCny` absent or `{}` and every existing test passes; a crafted `pricesCny` with `-1`, `NaN` (as a string), `1e9`, and an unknown type drops all four (Review Focus 1).
  - `commands.test.ts`: `setPrice(d, "l298n", "85", "cny")` stores 85 in `pricesCny` and leaves `prices` untouched; `"85.5"` returns the ¥ error (¥ overrides are whole yuan; Review Focus 3); `"¥85"` returns the ¥ error; `"100001"` returns the ¥ error; `""` removes only the ¥ override.
  - `tables.test.ts`: `partsList(d, "cny")` totals equal the sum of catalog `priceCny.value × qty`; a ¥ override changes only the ¥ total; rows carry `buy` from the catalog; `estimate` true for an estimated ¥ price.
  - `obstacleCar.test.ts`: the share-link length test still passes, and the saved example has no `pricesCny` key (Review Focus 4).
- [ ] **Step 2: Run**; FAIL.
- [ ] **Step 3: Implement**; rename `unitUsd/lineUsd/totalUsd` to `unit/line/total` across callers with `"usd"` behavior unchanged; don't save an empty `pricesCny`.
- [ ] **Step 4: Run** the four test files and the existing parts-list UI and export tests; PASS.
- [ ] **Step 5: `npm test && npm run build`**, commit: `design: RMB price overrides and a parts list in either currency`.

### Task 5: Currency switch and Buy links in the UI

**Files:**
- Create: `src/ui/useCurrency.ts`
- Modify: `src/App.tsx`, `src/ui/BottomPanel.tsx`, `src/ui/PartsList.tsx`, `src/ui/TopBar.tsx`/`src/ui/ExportMenu.tsx` (pass currency through), `src/styles.css`
- Test: `src/ui/panels.test.tsx`, `src/ui/exportMenu.test.tsx`

**Interfaces:**
- Produces: `export function useCurrency(): [Currency, (c: Currency) => void]` (state + `vizio-maker-v1:currency` storage + language default); `PartsList` props gain `currency: Currency; onCurrency(c: Currency): void`; `ExportMenu` receives `currency: Currency` and passes it to `partsListCsv` and `summaryHtml` (their new parameter comes in Task 6; until then pass it and let Task 6 use it — add the parameter with a `"usd"` default here if TypeScript needs it).
- Copy: switch is a two-button group labelled "Currency" with buttons "USD" and "¥ RMB" (`aria-pressed`); ¥ amounts formatted `¥85` (`Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 })`); estimated ¥ unit prices get the same "*" + visually hidden "(estimate)" pattern as the Power tab (`star` in `src/tables/powerCopy.ts`) and a "* estimate" note under the table when any is shown.

- [ ] **Step 1: Write failing tests** in `panels.test.tsx`: the switch changes every unit, line and total price for the obstacle car; the choice survives a remount (stored); with nothing stored and `navigator.language = "zh-CN"` (stub) it starts in ¥; with `localStorage.getItem/setItem` throwing it still switches (Review Focus 2); each part row has a Buy link with `target="_blank"`, `rel="noopener noreferrer"`, text "Buy" and the accessible name from Global Constraints; a $0 cable row has none; a read-only panel shows links and the switch but no price inputs. In `exportMenu.test.tsx`: the parts CSV download is called with the current currency.
- [ ] **Step 2: Run**; FAIL.
- [ ] **Step 3: Implement.** `App` calls `useCurrency()` once and passes it down.
- [ ] **Step 4: Run**; PASS. Start `npm run dev` and look at the parts list in both currencies (or report that the visual check is owed).
- [ ] **Step 5: `npm test && npm run build`**, commit: `ui: currency switch and buy links in the parts list`.

### Task 6: Exports and docs

**Files:**
- Modify: `src/export/csv.ts`, `src/export/summary.ts`, `src/export/export.test.ts`, `src/export/csvCells.test.ts` if needed
- Modify: `README.md`, `CHANGELOG.md`

**Interfaces:**
- Produces: `partsListCsv(d: Design, currency?: Currency): string`; `summaryHtml(d: Design, currency?: Currency): string` (default `"usd"`).
- CSV header: `["Part", "Quantity", "Unit price (USD approx.)", "Line total (USD approx.)", "Buy link"]`, or in ¥ `["Part", "Quantity", "Unit price (¥ RMB approx.)", "Line total (¥ RMB approx.)", "Estimate", "Buy link"]`. Price cells stay plain numbers; "Estimate" holds "yes" or is empty.
- Summary: parts table prices in the chosen currency; each part name with a `buy` is `<a href="<esc(url)>" rel="noopener noreferrer">` around the escaped name; the CSP meta tag is unchanged.

- [ ] **Step 1: Write failing tests:** CSV headers and the link column in both currencies, the Estimate column only in ¥; summary in ¥ shows `¥` amounts and links for parts with `buy`; a part renamed `<b>&</b>` in ¥ mode is escaped in link text and the raw string appears nowhere (Review Focus 5); the CSP meta content equals its current value.
- [ ] **Step 2: Run**; FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run**; PASS.
- [ ] **Step 5: Docs.** README: in "Sharing and privacy" or a new "Prices and buying" section: ¥ prices from Chinese listings (approximate, dated, * = estimate), the USD/¥ switch, Buy links open official shops or a marketplace search, Vizio sells nothing and adds no tracking. CHANGELOG "Unreleased": the same in one line each.
- [ ] **Step 6: `npm test && npm run build && python3 ops/test-release.py`**, commit: `export: prices in the chosen currency with buy links, and docs`.
