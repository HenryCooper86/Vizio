# Contributing

Vizio is a React, TypeScript and Vite app with no server. This page covers what a change needs before it can be merged.

## Checks

You need Node 22.12 or newer, and Python 3 for the deploy-script tests.

```
npm ci
npm test                    # vitest
npm run build               # tsc --noEmit, then vite build into dist/
python3 ops/test-release.py # deploy-script tests; run after the build
npx playwright install chromium # once
npm run smoke               # builds, then runs the browser smoke test
```

CI runs all of these on every push to `main` and every pull request. Run the smoke test before a pull request that touches the UI.

`npm run verify` runs the same checks in CI's order on your own machine (`npm run verify:quick` stops after the unit tests and the type check). `npm run hooks` turns on a pre-push hook for your clone that runs it before a push that updates `main`; `git push --no-verify` skips it once.

## Keep it small

Vizio does one thing: a maker plans a robot's parts and wiring, checks it, and shares it. A feature that doesn't serve that belongs on the v2 list in `docs/superpowers/specs/2026-11-02-vizio-maker-design.md`, not in the app. Accounts and a server are out entirely. The assistant is optional, uses the maker's own key straight from the browser, and changes a design only through a preview. The console simulates what a program does to the parts; it does not solve circuits, and it never says a design is safe.

## Add a part

1. Create a file in `src/parts/defs/` that exports a `PartDef`. Copy a similar part, such as `hc-sr04.ts`.
2. Register it in `src/parts/catalog.ts` (import it and add it to `CATALOG`, in library order).
3. Add its facts and pinned-figure tests in `src/parts/catalog.test.ts`.
4. Add it to the parts list in `README.md`. A test fails when the README and the catalog disagree.
5. Run `npx vitest run src/parts/catalog.snapshot.test.ts -u` to add its pins to the snapshot, and check the diff only adds the new part.

Every voltage, current and pin figure needs a `source` URL from the part's datasheet or official pinout. If no reliable document prints a figure, set `estimate: true` and say in a comment how you arrived at it. **Wrong pin data is the worst bug this app can have**, so a pin change without a source is not merged.

## Contributing a part

This is the lighter way to share a part: no code, and the part does not join the catalog. It goes in the community parts registry (`community/parts/`), which the editor lists under **Community parts** in the parts library. A maker who adds one gets a copy in their own parts.

1. In the editor, make the part with **Make your own part**: its name, its pins, and only the figures a document gives. Leave a figure blank rather than guess it.
2. Press **Export parts** in the library and open the file. Copy your part's entry out of its `parts` list.
3. Create `community/parts/<slug>.json`, where the slug is the part's name in lower case with hyphens (`bh1750-light-sensor.json`):

   ```json
   {
     "vizioCommunityPart": 1,
     "part": { "id": "custom-…", "name": "…", "category": "Sensors", "pins": [] },
     "by": "the name or handle to credit",
     "sources": ["https://…/datasheet.pdf"],
     "added": "2026-11-22"
   }
   ```

   Keep the part's `id` as exported. `sources` are `https` links to the maker's own documents: the datasheet, the official pinout, the product page that prints the figure. A shop listing or a forum post is not a source.
4. Run `npm test`. `src/parts/community.test.ts` reads every file in the folder and says what is wrong with one.
5. Open a pull request. In its description, say for each pin and each figure which source it came from and where (page, table or section).

A reviewer checks every pin name, pin kind and figure against the sources before merging, and merges nothing they could not find there. The rule from "Add a part" holds here too: **wrong pin data is the worst bug this app can have.** A community part's figures are still shown in the editor as entered by hand, not as traced by Vizio, because the review covers the documents a contributor chose, not the part on someone's bench.

To correct a community part, change its file and say in the pull request what the source says.

## Reporting a tested guide

Each wiring guide (`/wiring/<part>-on-<board>`) says Vizio's checks pass, which is not a test on hardware. If you built one on a real board, you can add a record that it worked. The guide's page then shows "Built and tested on a real board" with your name, the date, the Vizio version, and your evidence.

- Easiest: press **Built it? Tell us how it went** at the top of the guide. It opens an issue with the guide's address, board and part filled in; add the result, anything you changed, links to a photo or video, and the name to credit.
- Or open a pull request that adds `community/tested/<part>-on-<board>-<handle>-<date>.json`. The shape and the rules are in `community/tested/README.md`.

A reviewer opens the evidence and merges only a record it shows. Put nothing about yourself in a record beyond the name you want credited. `npm test` reads every file (`src/wiring/tested.test.ts`).

## Change a check

Read `docs/rulings-2026-11-02.md` first: it records why each rule behaves as it does. Follow the rule of one mistake, one warning: a new rule skips nets another rule already covers. A warning says what is wrong, why, and a concrete fix, and it never blocks editing.

## Change the design format

Anything loaded from storage, a file or a share link goes through `parseDesign` in `src/design/schema.ts`. Older designs must keep opening: add a migration and a fixture test rather than changing what an existing schema version means.

## Commits

Use the `area: what changed` style found in the history (`checks:`, `parts:`, `ui:`, `export:`, `docs:`, `ops:`). Keep `CHANGELOG.md` up to date for anything a user would notice.
