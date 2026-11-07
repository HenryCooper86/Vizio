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

## Keep it small

Vizio does one thing: a maker plans a robot's parts and wiring, checks it, and shares it. A feature that doesn't serve that belongs on the v2 list in `docs/superpowers/specs/2026-11-02-vizio-maker-design.md`, not in the app. Accounts, a server, an AI assistant and circuit simulation are out entirely.

## Add a part

1. Create a file in `src/parts/defs/` that exports a `PartDef`. Copy a similar part, such as `hc-sr04.ts`.
2. Register it in `src/parts/catalog.ts` (import it and add it to `CATALOG`, in library order).
3. Add its facts and pinned-figure tests in `src/parts/catalog.test.ts`.
4. Add it to the parts list in `README.md`. A test fails when the README and the catalog disagree.
5. Run `npx vitest run src/parts/catalog.snapshot.test.ts -u` to add its pins to the snapshot, and check the diff only adds the new part.

Every voltage, current and pin figure needs a `source` URL from the part's datasheet or official pinout. If no reliable document prints a figure, set `estimate: true` and say in a comment how you arrived at it. **Wrong pin data is the worst bug this app can have**, so a pin change without a source is not merged.

## Change a check

Read `docs/rulings-2026-11-02.md` first: it records why each rule behaves as it does. Follow the rule of one mistake, one warning: a new rule skips nets another rule already covers. A warning says what is wrong, why, and a concrete fix, and it never blocks editing.

## Change the design format

Anything loaded from storage, a file or a share link goes through `parseDesign` in `src/design/schema.ts`. Older designs must keep opening: add a migration and a fixture test rather than changing what an existing schema version means.

## Commits

Use the `area: what changed` style found in the history (`checks:`, `parts:`, `ui:`, `export:`, `docs:`, `ops:`). Keep `CHANGELOG.md` up to date for anything a user would notice.
