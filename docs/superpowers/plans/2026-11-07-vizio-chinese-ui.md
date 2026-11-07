# Vizio Chinese Interface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything a maker reads in Vizio is available in Simplified Chinese, picked from the browser language and switchable with 中文/EN. The English output stays byte-for-byte unchanged.

**Architecture:**
- **Message modules.** Each area has a typed message module (`src/i18n/*.ts`) with an `en` and a `zh` implementation of one interface. Text that carries values is a function. The English side is today's strings, moved verbatim.
- **React** reads the current language through `LangProvider` and `useLang()`.
- **Non-React code** (checks, tables, exports, tutorial copy) takes a `lang` parameter that defaults to `"en"`.
- **Errors** keep their English text and gain codes, which the UI localizes.
- **Chinese part text** lives in `src/i18n/parts.zh.ts`, so the part defs are untouched.

**Tech Stack:** React 19, TypeScript, Vite, vitest + Testing Library, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-07-vizio-chinese-ui-design.md`. Read it before every task, especially "Settled after the builder check" and the glossary.

## Global Constraints

- **English unchanged.** English output is byte-for-byte unchanged, and every existing test passes unchanged. If a test must change, the report names it and says why. New `lang` parameters default to `"en"`.
- **Language choice.** `Lang = "en" | "zh"`, stored under the key `vizio-maker-v1:lang`, wrapped in try/catch.
  - With nothing stored, any `navigator.language` starting with `zh` (including `zh-TW`) gives `"zh"`, and anything else gives `"en"`.
  - `<html lang>` is `en` or `zh-CN`.
  - The document title is `Vizio — Plan your robot's wiring` or `Vizio — 规划机器人接线`.
- **What stays as printed.** Part names (catalog `name`), pin labels and port *type* labels (`PORT_TYPE_LABEL`) stay as printed in both languages. Everything else a maker reads gets a Chinese version, including setting labels, help and options, port labels, `socketNoun` and `todoFix`.
- **Chinese wording.**
  - Use the spec's glossary terms every time.
  - Use full-width punctuation in Chinese sentences, and put spaces around Latin names and units, as the English does.
  - Numbers, part names and pin labels are passed in as parameters and never retyped.
  - Chinese never goes through the English grammar helpers (`article`, `joinList`, plurals, possessive). Lists use 、 and 和, and a possessive is "X 的 Y".
- **No new runtime dependencies.** No change to check logic (which warnings fire, ids, order), part figures, the design schema or prices.
- **Commits** follow the `area: what changed` style, with no Co-Authored-By line and no mention of AI. Every task ends with `npm test` and `npm run build` passing.

## Review Focus

1. **Switching language mid-edit** keeps the open design, the undo/redo history, the selection and any pending wire. The warnings, the tables and the tutorial card re-render in the new language. *(Task 8 test.)*
2. **A shared link opened in a Chinese browser** shows the banner, the read-only reasons and the More menu in Chinese, and the switch still works while read-only. *(Task 3 test.)*
3. **localStorage throws:** the language still follows the browser, the switch works for the visit, and nothing crashes. *(Task 1 test.)*
4. **A damaged or unknown-part share link, or a failed import, in Chinese** shows the Chinese error, with the unknown part's type string intact. *(Task 2 test.)*
5. **A design created in Chinese, then viewed in English** keeps its Chinese default name, which is the maker's data, while all system text is English. *(Task 8 test.)*

---

### Task 1: Language core, switch, fonts and the stray-English test helper

**Files:**
- Create:
  - `src/i18n/lang.ts`
  - `src/i18n/LangProvider.tsx`
  - `src/i18n/testing.ts`
  - `src/i18n/GLOSSARY.md` (the spec's glossary table, plus the wording rules)
- Modify:
  - `src/main.tsx` (wrap App in the provider)
  - `src/App.tsx` (the document title and `<html lang>` follow the language)
  - `src/ui/TopBar.tsx` (the desktop toggle)
  - `src/ui/MoreMenu.tsx` (the phone item)
  - `src/styles.css` (CJK font fallbacks)
- Test: `src/i18n/lang.test.tsx`, `src/i18n/testing.test.ts`

**Interfaces (produces):**
```ts
// lang.ts
export type Lang = "en" | "zh";
export const LANG_KEY = "vizio-maker-v1:lang";
export function initialLang(): Lang;                 // stored → navigator.language /^zh/i → "en"
export function storeLang(l: Lang): void;            // swallows storage failures
export const HTML_LANG: Record<Lang, string>;        // { en: "en", zh: "zh-CN" }
export const DOC_TITLE: Record<Lang, string>;
export function listZh(items: string[]): string;     // "A" | "A和B" | "A、B和C"
// LangProvider.tsx
export function LangProvider(p: { initial?: Lang; children: React.ReactNode }): JSX.Element;
export function useLang(): { lang: Lang; setLang(l: Lang): void };
export function pick<T>(m: Record<Lang, T>, lang: Lang): T;     // also used by non-React callers
// testing.ts
export function strayEnglish(text: string, extra?: string[]): string[]; // ASCII words of 3+ letters that aren't allowed
```
- `strayEnglish` allows:
  - every catalog part name word, pin label, port label value from `PORT_TYPE_LABEL`, and cable type name
  - units: V, mA, A, mAh, W, Hz, kHz, MHz, ms, mm
  - `JD`, `USB`, `CSV`, `PNG`, `SVG`, `JSON`, `GND`, `Vizio`, `EN`, `PWM`, `I2C`, `SPI`, `UART`, `GPIO`, `MIPI`, `CSI`, `GMSL`, `PoE`, `RDK`, `LiPo`, `NiMH`
  - anything in `extra`
- **Without a provider**, `useLang()` returns `{ lang: "en", setLang: no-op }`, so existing tests that render components alone keep working.

**Switch UI:**
- **Desktop top bar:** a button group `中文 | EN` next to the Tutorial button. The group's `aria-label` is "Language / 语言". The current language's button has `aria-pressed="true"`.
- **More menu (narrow):** one item. In English it's labelled "中文" with `lang="zh-CN"`. In Chinese it's labelled "English" with `lang="en"`. It switches to the other language.

- [ ] **Step 1: Write failing tests.**
  - `initialLang`:
    - a stored value wins
    - `zh-CN`, `zh-TW` and `zh` give "zh"
    - `en-US` and `fr` give "en"
    - storage that throws falls back to the browser language (Review Focus 3)
  - The provider:
    - `setLang` stores the choice, updates `document.documentElement.lang` and `document.title`, and re-renders consumers
    - without a provider, `useLang()` gives "en"
  - The top-bar toggle switches and shows `aria-pressed`.
  - The More item switches and is labelled in the other language.
  - `listZh` handles 1, 2 and 3 items.
  - `strayEnglish`:
    - flags "the" and "Connect"
    - allows "Arduino Uno R3", "D9", "5V", "GND" and "mA"
- [ ] **Step 2:** Run `npx vitest run src/i18n`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add the CJK fallbacks after IBM Plex Sans: `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC"`.
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS, with existing tests unchanged.
- [ ] **Step 5: Commit.** `i18n: language choice, 中文/EN switch, CJK fonts`.

### Task 2: Errors, notices and default names

**Files:**
- Create: `src/i18n/errors.ts`, `src/design/errors.ts` (`CodedError`)
- Modify:
  - `src/storage/store.ts`
  - `src/ui/useDesign.ts`
  - `src/App.tsx`
  - `src/export/loadFail.ts`
  - `src/design/commands.ts` (price errors)
  - `src/design/schema.ts`
  - `src/share/share.ts`
  - `src/examples/obstacleCar.ts`
  - `src/tutorial/memory.ts`
  - every place that shows these messages
- Test: `src/i18n/errors.test.tsx`

**Interfaces:**
- Consumes: `Lang`, `useLang` and `pick` (Task 1).
- Produces:
  ```ts
  // design/errors.ts
  export type ErrorCode = "save-failed" | "design-damaged" | "unknown-part" | "link-unreadable" | "link-too-long" | "import-load-failed"
    | "chunk-load-failed" | "share-failed" | "other-tab-unopenable" | "price-usd" | "price-cny" | /* useDesign's refusal and conflict codes */ string;
  export class CodedError extends Error { constructor(code: ErrorCode, englishMessage: string, params?: Record<string, string>); code: ErrorCode; params: Record<string, string> }
  // i18n/errors.ts
  export function errorText(lang: Lang, code: ErrorCode | undefined, params: Record<string, string> | undefined, fallback: string): string;
  ```
  - The `ErrorCode` union is completed with exact literals from the code you find. List every one in the report.
  - `SaveResult` failures gain `code: "save-failed"`. Thrown errors become `CodedError`s carrying the **same English message**.
  - The UI shows `errorText(lang, code, params, message)`.
- Produces: `newDesign(name?)` is unchanged. Callers that make a default design pass a name from the messages for the current language:
  - Chinese: 未命名机器人
  - `obstacleCar(lang = "en")`: 避障小车 in Chinese
  - tutorial design name: 我的第一个机器人 in Chinese, with the same " 2"/" 3" numbering
  - English names unchanged

  The checks' "A part" fallback moves to Task 5.

- [ ] **Step 1: Write failing tests.**
  - Each code has Chinese text. `errorText` falls back to the given English when there's no code.
  - In a Chinese App:
    - a save failure shows the Chinese notice
    - a `#d=` link with an unknown part type shows the Chinese text containing that type string (Review Focus 4)
    - a damaged link shows Chinese
    - a failed import shows Chinese
    - a changed-in-another-tab conflict shows Chinese
  - A first visit in Chinese opens 避障小车. "New design" in Chinese gives 未命名机器人. The tutorial in Chinese gives 我的第一个机器人.
  - English: all existing tests unchanged.
- [ ] **Step 2:** Run `npx vitest run src/i18n/errors.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS.
- [ ] **Step 5: Commit.** `i18n: Chinese errors and notices through error codes, default names in the current language`.

### Task 3: Shell messages (top bar, menus, dialogs, banner, tutorial card, hint)

**Files:**
- Create: `src/i18n/ui.ts`
- Modify:
  - `src/ui/TopBar.tsx`
  - `src/ui/MoreMenu.tsx`
  - `src/ui/ExportMenu.tsx`
  - `src/ui/DesignsDialog.tsx`
  - `src/ui/ShareBanner.tsx`
  - `src/App.tsx` (share popover, notice bar)
  - `src/ui/TutorialCard.tsx` (chrome: Start, No thanks, Skip, Next, Finish, "Step N of 6", the offer text)
  - `src/ui/WireHint.tsx` (Details, Cancel; **visible text "Dismiss"/关闭 when only a note shows**, matching its accessible name)
  - `src/ui/readOnlyReason.ts`
- Test: `src/i18n/shell.test.tsx`

**Interfaces:** consumes `useLang` and `pick`. Produces `UiMessages` (shell part) in `src/i18n/ui.ts`. Task 4 adds the workspace part to the same interface.

Every visible string, `aria-label`, `title` and `sr-only` text in these files goes through the messages.

- [ ] **Step 1: Write failing tests.**
  - Render App in Chinese (`LangProvider initial="zh"`). `strayEnglish` finds nothing in:
    - the top bar
    - each menu opened
    - the Designs dialog
    - the share popover
    - the tutorial offer and a step card
    - the hint strip in its waiting state and its note-only state
  - Check visible text plus `aria-label`s and `title`s.
  - The shared read-only App in Chinese (Review Focus 2): the banner and read-only reasons are Chinese, and the switch works.
  - The WireHint note-only button shows "Dismiss" in English.
- [ ] **Step 2:** Run `npx vitest run src/i18n/shell.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS. The one existing test that asserts "Cancel" text for the note-only button changes, and the report names it.
- [ ] **Step 5: Commit.** `i18n: Chinese top bar, menus, dialogs, banner, tutorial card and hint`.

### Task 4: Chinese part text and the workspace messages

**Files:**
- Create: `src/i18n/parts.zh.ts`, `src/i18n/partText.ts`
- Modify:
  - `src/i18n/ui.ts` (workspace part)
  - `src/ui/Library.tsx` (categories, search, tile tooltips)
  - `src/ui/SelectionCard.tsx` (card chrome, description, settings labels, help and options, port labels)
  - `src/ui/WarningsPanel.tsx` (chrome only; warning text arrives from Tasks 5–6)
  - `src/ui/BottomPanel.tsx`, `src/ui/PinTable.tsx`, `src/ui/PartsList.tsx`, `src/ui/PowerBudget.tsx` (chrome, headers, the currency switch labels)
  - `src/ui/Diagram.tsx` and `src/ui/PartBox.tsx` (announcements, aria labels, the hint text, the empty-state text)
  - `src/ui/CableView.tsx`, `src/ui/WireView.tsx`
- Test: `src/i18n/parts.zh.test.ts`, `src/i18n/workspace.test.tsx`

**Interfaces:**
```ts
// partText.ts
export type PartText = {
  description: string;
  setting(id: string): { label: string; help?: string } ;
  option(settingId: string, value: string): string;
  port(portId: string): string;           // port label
  socketNoun?: { kind: string; takes: string };
  todoFix(pinId: string): string | undefined;
};
export function partText(lang: Lang, partId: string): PartText;   // en reads the PartDef as today
export function categoryLabel(lang: Lang, c: Category): string;
```
- `parts.zh.ts` holds one entry per catalog part id, with Chinese text for every field listed in the spec (Settled 1).
- `partText(lang, id)` in Chinese reads that entry.
- `partText` and `categoryLabel` are used by the UI here and by the checks in Tasks 5–6.

- [ ] **Step 1: Write failing tests.**
  - Coverage: every catalog part has a description. Every setting has a label, plus help where the English has it. Every option, every port label, every `socketNoun` and every `todoFix` has a Chinese entry, with no extra unknown ids.
  - `strayEnglish` finds nothing in any Chinese part text.
  - Rendering the workspace in Chinese, `strayEnglish` finds nothing in:
    - the library, with categories and tooltips
    - each card type (part, pin, port, wire, cable) for the example car and for one part with settings and ports, such as the RDK X5
    - the bottom panel chrome
    - the diagram's empty state and its announcements
- [ ] **Step 2:** Run `npx vitest run src/i18n/parts.zh.test.ts src/i18n/workspace.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Write the Chinese descriptions by reading each English one, using the glossary. Keep every figure as in the English, for example "9 V" and "7.2 V".
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS.
- [ ] **Step 5: Commit.** `i18n: Chinese part text and workspace`.

### Task 5: Chinese warnings, part 1 (shared helpers and rules 1–5)

**Files:**
- Create:
  - `src/i18n/checks/shared.ts` (per-language list, possessive, article-free naming, "A part" fallback, ranges and "about")
  - `src/i18n/checks/motorOnPin.ts`, `voltageMismatch.ts`, `powerWrongPlace.ts`, `tooMuchCurrent.ts`, `missingGround.ts`
- Modify:
  - `src/checks/types.ts` (`RuleContext` gains `lang: Lang`)
  - `src/checks/index.ts` (`runChecks(d: Design, lang: Lang = "en")`)
  - `src/checks/rules/shared.ts`
  - the five rule files
- Test: `src/i18n/checks/rules1to5.test.ts`, plus a shared `src/i18n/checks/fixtures.ts` (designs that raise each branch you can reach cheaply)

**Interfaces:**
- Each rule's copy becomes calls like `msgs(ctx).<name>(params)`, where `msgs = pick(motorOnPinMessages, ctx.lang)`.
- The English implementation reproduces today's text exactly. Move the code; don't rewrite it.
- Port labels, `socketNoun` and `todoFix` come through `partText(ctx.lang, …)`.
- Which warnings fire, their ids, their order, `parts`, `wires` and `estimate` must not depend on `lang`.

- [ ] **Step 1: Write failing tests.**
  - **Direct tests of every Chinese message function** in these five modules plus `shared`, with sample parameters:
    - non-empty
    - `strayEnglish` empty
    - every string parameter value and every number appears in the output
  - **Rule fixtures:**
    - `runChecks(d, "zh")` returns the same ids, severities, parts and wires as `runChecks(d)`
    - every number, pin label and part name in each English `what`, `why` and `fix` also appears in the Chinese
    - the Chinese has no stray English
- [ ] **Step 2:** Run `npx vitest run src/i18n/checks`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS, with every existing checks test unchanged.
- [ ] **Step 5: Commit.** `i18n: Chinese warnings for rules 1-5`.

### Task 6: Chinese warnings, part 2 (rules 6–9) and the App uses them

**Files:**
- Create: `src/i18n/checks/outputsFighting.ts`, `unfinished.ts`, `pinCapability.ts`, `plugFit.ts`
- Modify:
  - the four rule files
  - `src/App.tsx` (`runChecks(d.design, lang)`)
  - `src/ui/WarningsPanel.tsx` if it formats warning text
- Test: `src/i18n/checks/rules6to9.test.ts`, extending `fixtures.ts`

**Interfaces:**
- Consumes `src/i18n/checks/shared.ts` and `partText` (Tasks 4–5).
- Same rules as Task 5.
- The tutorial's step 5 reads the live `unfinished` warning. In Chinese it must say the sensor still needs GND, with "GND" and the part name passed through.

- [ ] **Step 1: Write failing tests,** the same kinds as Task 5 for these four modules. Add an App test: the tutorial at step 5 in Chinese shows the Chinese GND warning in the warnings list and the tutorial card.
- [ ] **Step 2:** Run `npx vitest run src/i18n/checks`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS.
- [ ] **Step 5: Commit.** `i18n: Chinese warnings for rules 6-9, shown in the app`.

### Task 7: Tables, exports and tutorial copy

**Files:**
- Create: `src/i18n/tables.ts`, `src/i18n/export.ts`, `src/i18n/tutorial.ts`
- Modify:
  - `src/tables/pinTable.ts` (type names)
  - `src/tables/partsList.ts`
  - `src/tables/powerCopy.ts` and `src/tables/powerBudget.ts`: constants become `lang`-taking functions, with the English constants still exported under their old names for existing importers and tests
  - `src/export/csv.ts`
  - `src/export/summary.ts` (`lang`, `<html lang>`, `<title>`, headings, print hint, and the date with `"zh-CN"` in Chinese)
  - the diagram export (empty-design text, any legend)
  - `src/tutorial/steps.ts` (`tourCopy` options gain `lang`)
  - `src/tutorial/useTutorial.ts`
  - `src/ui/ExportMenu.tsx` (pass `lang`)
  - the table components (pass `lang`)
- Test: `src/i18n/tables.test.ts`, `src/i18n/export.test.ts`, `src/i18n/tutorial.test.ts`

**Interfaces:**
- `pinTable(d, lang = "en")`, `partsList(d, currency, lang = "en")`, `powerBudget(d, lang = "en")`
- `partsListCsv(d, currency, lang = "en")`, `pinTableCsv(d, lang = "en")`, `summaryHtml(d, currency, lang = "en")`
- the diagram export's text with `lang`
- `tourCopy(s, d, warnings, opts?: { libraryShown?; touch?; lang? })`
- File names stay English.

- [ ] **Step 1: Write failing tests.**
  - Every Chinese message function in these three modules is tested directly: non-empty, no stray English, parameters carried through.
  - The Chinese CSV header row uses the glossary terms. The figures in each row equal the English rows'.
  - The Chinese summary has `<html lang="zh-CN">` and a Chinese title, and its figures equal the English. Its stray-English check ignores markup.
  - The tutorial copy for every step in Chinese, in the desktop, library-shown and touch variants, has no stray English, and its part names and pin labels match the catalog.
- [ ] **Step 2:** Run `npx vitest run src/i18n`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run src`. Expected: PASS, with existing tables, export and tutorial tests unchanged.
- [ ] **Step 5: Commit.** `i18n: Chinese tables, exports and tutorial copy`.

### Task 8: Whole-app Chinese check, smoke test, docs

**Files:**
- Create: `src/i18n/app.zh.test.tsx`, `e2e/zh.spec.ts`
- Modify: `playwright.config.ts` (a `zh` project), `README.md`, `CHANGELOG.md`, `CLAUDE.md`

- [ ] **Step 1: Write the whole-app tests** in `app.zh.test.tsx`.
  - Render App in Chinese and collect all visible text plus `aria-label`s and `title`s. `strayEnglish` finds nothing for:
    - the example car, with each bottom tab open
    - the tutorial design at each step 1 to 6 and the finish card
    - a design raising every rule (from `src/i18n/checks/fixtures.ts`), with the warnings list open and each warning selected
  - **Switching mid-edit** (Review Focus 1): make a change, select a part and start a pending wire, then switch to English and back. The design, the undo history, the selection and the pending wire are kept, and the warnings re-render.
  - **A design created in Chinese, then viewed in English** (Review Focus 5): its name stays 未命名机器人, and every other string is English.
- [ ] **Step 2: Playwright.**
  - Add the project: `zh: { ...devices["Desktop Chrome"], viewport: 1280×800, locale: "zh-CN" }` with `testMatch: /zh\.spec\.ts/`.
  - `e2e/zh.spec.ts`:
    1. The app opens with `<html lang="zh-CN">`, the Chinese title and the offer in Chinese.
    2. The tutorial end to end with real drags (reuse `dragPin` from fixtures), with the step 5 card showing the Chinese GND warning text.
    3. Pressing EN shows today's English top bar and the English offer is gone or English.
  - It uses the error-collecting fixture.
- [ ] **Step 3: Docs.**
  - README: a short section on the language (中文/EN), and that the Chinese was written without native review, so corrections are welcome.
  - CHANGELOG: an "Added" line.
  - CLAUDE.md: the `src/i18n/` layout, the rule that new user-facing text goes through a message module in both languages, and `strayEnglish`.
- [ ] **Step 4:** Run `npm test && npm run build && python3 ops/test-release.py && npx playwright test`. The full Playwright run must pass three times in a row.
- [ ] **Step 5: Commit.** `test: whole-app Chinese check and zh smoke test, docs`.
