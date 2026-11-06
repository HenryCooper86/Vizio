# Vizio RMB prices and buy links: design

Date: 2026-11-06. Status: draft for the owner's approval. Builder check done; settled points are marked "Builder-check call".

## Why

Many Vizio makers buy their parts in China (the RDK boards, servos and modules are sold on Taobao and JD). Today the parts list shows only approximate USD prices, which are often well above what a maker in China pays, and it gives no way to go from "I need an L298N" to buying one. The owner wants Chinese RMB prices and a link on each part that opens a shop where it can be bought.

This stays inside Vizio's one idea: the maker leaves with a parts list they can act on. It is not a store Vizio runs: Vizio sells nothing, takes no orders and keeps no accounts.

## Decisions the owner made (2026-11-06)

1. **Buy links: official shop where one exists, otherwise a search.** A part whose maker runs an official shop listing (for example D-Robotics' shop for RDK boards) links to that listing. Every other part links to a marketplace search for that exact part.
2. **A USD/¥ switch.** The parts list gets a currency switch. It defaults to ¥ RMB when the browser's language is Chinese and to USD otherwise. Totals, the CSV export and the HTML summary follow it. Price overrides are kept per currency.
4. **Ship with marked estimates** (asked after the builder check, since Chinese marketplaces often block automated reading). Prices and official links the builder can actually open and read are recorded as confirmed. Every other ¥ price is filled in as `estimate: true` with how it was derived, shown with a "*" like other estimates, and those parts use a search link. The owner may correct prices later in the catalog.
3. **Researched China prices.** Each part and each paid cable type gets a typical RMB price from a real Chinese listing (Taobao, JD, Tmall or an official shop), recorded with the listing's URL and the date it was checked, like the pin figures.

## Goals

- A ¥ price for every catalog part and every cable type that has a USD price above 0, sourced and dated.
- A **Buy** link on every part row and paid cable row of the parts list (except a part with no Chinese seller, see below), opening the shop in a new tab.
- A currency switch (USD / ¥) on the parts list, remembered per browser, with a Chinese-language default of ¥.
- Price overrides kept separately per currency, saved in the design; old designs still open.
- The CSV export and HTML summary use the chosen currency and include the buy links.

## Non-goals

- No checkout, cart, orders, accounts, affiliate codes or tracking parameters of any kind.
- No live price fetching. Prices are static catalog data with a "checked" date; they will drift and the UI says they are approximate.
- No exchange-rate conversion between the two price lists. Each currency has its own figures.
- No interface translation. Chinese-language UI is a separate future round; only the currency default looks at the browser language.
- No per-shop choice by the maker (Taobao vs JD) in this round.

## Anti-goals

- **A broken or wrong link.** A link that opens the wrong product, a dead page or a scam listing is worse than no link. Official-listing links must be checked by opening them; anything that can't be confirmed falls back to a search link.
- **A link a design can change.** Links come only from the catalog, never from design data, so a shared link can't send a viewer anywhere. Only `https:` URLs on an allow-list of shop hosts are rendered.
- **False precision.** Prices are labelled approximate, as today.

## What the maker sees

- **Parts list:** a small "USD | ¥" switch above the table. Unit and line prices and the total show in the chosen currency (`$12.00` or `¥85`). ¥ prices are whole yuan. Each part row and each cable row with a price above 0 has a **Buy** link (an icon plus visible text "Buy", with an accessible name such as "Buy L298N motor driver on Taobao (opens in a new tab)"). Cables that come in the box ($0 / ¥0) have no link.
- **Override:** the unit price stays editable as today, in the chosen currency. An override made in ¥ doesn't change the USD figure and vice versa. "Reset" resets only the current currency.
- **Read-only shared view:** shows the switch and the links (they change nothing); overrides can't be edited, as today.
- **CSV:** the price column headers name the currency ("Unit price (¥ RMB approx.)"); a final "Buy link" column holds the URL.
- **HTML summary:** prices in the chosen currency; each part name in the parts table links to its shop (the summary's content security policy already allows ordinary links; no scripts are added).

## Data

On `PartDef` and `CableType`, alongside `priceUsd`:

```ts
priceCny: { value: number; source: string; checked: string; estimate?: boolean }; // whole yuan; listing URL; "2026-11-06"
buy: { url: string; shop: string; checked?: string };          // official listing, or a search link
```

- `priceCny.source` is the listing the price was read from. It needn't be the `buy` URL, and it doesn't need to be in `sources` (those are datasheets); it must be `https:` on an allowed host.
- If no Chinese listing can be read, the price is still filled in but marked `estimate: true` with a comment saying how it was derived. A conversion from USD is the last resort and must say so.
- `buy` for an official listing: the URL of the maker's own store listing, `shop` names it ("D-Robotics official store on Taobao"), `checked` is the date it was opened and confirmed to show this exact product.
- `buy` for everything else: a marketplace search URL built from a per-part query, `shop` names the marketplace ("Taobao search"). Queries use the words Chinese sellers list the part under, for example "L298N 电机驱动模块", "SG90 舵机", "HC-SR04 超声波模块". The builder picks the marketplace whose search page opens without login in a normal browser; if Taobao search needs login, JD search is used instead and the copy names JD.
- Allowed hosts for any URL in `priceCny.source` or `buy.url`: taobao.com, tmall.com, jd.com and their subdomains, plus each official shop's own domain where a maker sells directly (for example d-robotics.cc). A catalog test enforces this list and `https:`.
- Cable types with `priceUsd: 0` get `priceCny.value: 0` and no `buy`.

## Overrides and the design format

- `Design` gains `pricesCny: Record<string, number>` next to `prices` (which stays USD). *(Builder-check call:)* the schema stays at version 2: the field is optional in the zod schema and `parseDesign` fills `{}` when it is missing. The current schema's `z.object` strips unknown keys, so a link or file made by the new app still opens in an older deployed build (it just loses the ¥ overrides). Old fixtures keep passing; the share-link length test for the example must still pass (an empty `pricesCny` may be left out of saved designs and links).
- `setPrice` takes the currency. Validation matches the USD rules (finite, ≥ 0); ¥ overrides round to whole yuan and have their own cap, `PRICE_CNY_MAX = 100_000`. *(Builder-check call.)*

## Exports and the currency

*(Builder-check call.)* `partsList`, the CSV export and `summaryHtml` take a `currency: "usd" | "cny"` parameter (default `"usd"` so existing callers and tests keep working). The export buttons pass the currency the parts list is currently showing, so a download always matches the screen, including in a read-only shared view.

## Parts nobody sells in China

*(Builder-check call.)* Every part keeps a ¥ price (an estimate if needed). The Buy link is optional only for a part with no Chinese seller at all, which the builder records as a ruling; such a row shows no link rather than a search that returns unrelated products.

## The switch

- A per-browser preference in `localStorage` under `vizio-maker-v1:currency` (`"usd"` or `"cny"`), wrapped in try/catch like the panel height. With nothing stored, `navigator.language` starting with `zh` gives ¥, anything else USD.
- It is not stored in the design: two people looking at one shared link may each see their own currency.

## Tests

- Catalog: every part and paid cable type has `priceCny` (positive whole number), `checked` as an ISO date, `buy` with an allowed `https:` host; free cables have neither price nor link; each figure pinned like other figures.
- Schema: a design saved without `pricesCny` opens with `{}`; a ¥ override round-trips through save, file export and share link; out-of-range ¥ overrides are dropped.
- Parts list table: totals in each currency from catalog figures; overrides per currency don't leak.
- UI: the switch changes every price and the total; it is remembered; a `zh-CN` browser defaults to ¥; every Buy link has `target="_blank"`, `rel="noopener noreferrer"` and an accessible name; no link for $0 cables; read-only view shows links but no editing.
- Exports: CSV headers and link column in both currencies; summary links escaped and present; the CSP meta tag is unchanged.

## Constraints

- No new dependencies. No changes to checks or warnings.
- Every price and official link is research recorded in the catalog with its source and date; any judgment call goes into `docs/rulings-2026-11-02.md` as a new numbered ruling.
- README and CHANGELOG mention ¥ prices, the switch and buy links.

## Left to the builder

- Exact prices and search queries, within the sourcing rules above.
- The switch's look within the existing panel styles.
- Whether Taobao or JD search is the fallback, by the login rule above.
