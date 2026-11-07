# Vizio: Chinese interface

Date: 2026-11-07. Base: main at 2ee042d (phone view deployed).

## Why

Vizio already has ¥ prices and JD buy links for makers in China, but everything they read is English. A maker who doesn't read English well can't follow a warning's "why" and "fix". The warnings are the product, so they need to be in Chinese.

## Decisions the owner made (2026-11-07)

1. **Everything a maker reads** is in Simplified Chinese:
   - the interface
   - every warning (what, why and fix)
   - the tutorial
   - part descriptions
   - the tables
   - exports (CSV headers and text, the printable summary)
2. **Picked from the browser language, with a 中文/EN switch.** The choice is remembered per browser.
3. **Part names and pin labels stay as printed**, for example "Arduino Uno R3", "HC-SR04", "D9", "5V", "GND". *(Claude's call, from that decision:)* catalog part names stay as they are in both languages. They're what makers search for in shops, and the JD links already search by them. Only descriptive text around them is translated.
4. Work through to the end. Once this round passes its final review, it's pushed to `main` and deployed.

## Goals

- A browser whose language starts with `zh` opens Vizio in Chinese. Every other language opens it in English. The switch changes the language at once, without a reload or losing the design, and remembers the choice.
- In Chinese, a maker can do everything without meeting an English sentence:
  - the first-visit offer and tutorial
  - adding parts and wiring
  - reading and fixing every warning
  - the tables
  - exporting
  - sharing
  - the phone view

  English left on screen is limited to part names, pin labels, units, port type names and brand names.
- English output stays exactly as it is today. Every existing test keeps passing unchanged.

## Non-goals

- No other languages, and no Traditional Chinese. The structure must make adding one later straightforward.
- No translated docs (README, CHANGELOG, rulings), and no translated part names or pin labels.
- No language stored in designs or share links. A shared link opens in the viewer's own language.
- No new runtime dependency (no i18n library). The app's strings are few enough, and the warnings need real per-language sentence-building, which a key-to-string library doesn't give.
- No change to check logic, part figures, the schema or prices.

## Anti-goals

- **A wrong translation of a technical fact.** "Connect to 5V" must not become "connect to 3.3V". A warning's figures, part names and pin labels come from the same data as the English. Numbers are never retyped inside Chinese strings, only passed in.
- **Half-translated sentences.** Chinese text must not be glued together from English fragments. In particular, the English grammar helpers (`article`, `joinList`, plurals) must not reach Chinese output. Chinese has its own list joiner (、 and 和).
- **English changes.** The English strings stay byte-for-byte identical, which the existing tests already pin down.
- **Language state leaking into data.** The JSON backup, share links and stored designs never contain localized *system* text. A default design name created in Chinese is the maker's own data (see Settled 2).

## The design

### Languages and choosing one

- `Lang = "en" | "zh"`. The stored choice lives under the key `vizio-maker-v1:lang`, wrapped in try/catch, like the currency preference.
- If nothing is stored, `navigator.language` starting with `zh` gives `"zh"`, and anything else gives `"en"`.
- `<html lang>` follows the choice: `en` or `zh-CN`.
- **The switch.** Desktop: a compact `中文 / EN` toggle in the top bar, next to the Tutorial button. Its accessible name is "Language / 语言". Phone: an item in the More menu that switches to the other language, labelled in that language ("English" or "中文").
- **Currency stays separate.** The currency default already looks at the browser language, but the currency switch stays independent.

### How text is organised

- **Typed message modules per area.** For example `src/i18n/ui.ts`, `checks.ts`, `tables.ts`, `export.ts`, `tutorial.ts`. Each exports one interface plus an `en` and a `zh` object that implement it.
  - Plain strings are properties. Text with values is a function taking typed parameters, such as `(part: string, pins: string[]) => string`.
  - The type checker enforces that both languages have every message with the same parameters.
- **English moves verbatim.** The English implementations are today's strings and helpers, moved, so the output is unchanged.
- **Chinese builds Chinese sentences** with its own helpers, such as a `listZh` joiner and number formatting, which stays the same as English (`5 V`, `120 mA`).
- **React reads the current language** through a `LangProvider` and a `useLang()` hook, which returns `lang`, `setLang` and the message objects.
- **Non-React code takes `lang` as a parameter**, defaulting to `"en"`, so existing callers and tests are unchanged:
  - `runChecks(design, lang)`
  - the table builders (`pinTable`, `partsList`, power budget text)
  - the exports
  - `tourCopy`
- **Checks:** `RuleContext` gains `lang`, and rules build `what`, `why` and `fix` through the checks messages. Warning ids, order and which warnings fire never depend on language.
- **Part descriptions and categories:** Chinese part descriptions live in `src/i18n/parts.zh.ts`, keyed by part id, along with category names (Boards, Motors and so on). This leaves `src/parts/defs/` and the pins snapshot untouched. A test asserts every catalog part and category has a Chinese entry. Port type labels (`PORT_TYPE_LABEL`, such as "USB-C" and "MIPI CSI-2") stay as they are.
- **Fonts:** add CJK system fallbacks after IBM Plex Sans: `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC"`. No web font download is added.
- **Exports:** the CSV and the printable summary use the current language. The summary's `<html lang>` matches. The JSON backup is data and isn't translated. Diagram PNG and SVG show only part names and pin labels, plus any legend words, which get translated.

### The Chinese wording

Use a glossary so the same English term always gets the same Chinese term. The glossary lives in `src/i18n/GLOSSARY.md` and is checked into the repo. It includes:

| English | 中文 |
|---|---|
| pin | 引脚 |
| wire (noun) | 导线 |
| wire (verb), connect | 连接 |
| cable | 线缆 |
| port | 接口 |
| board | 主板 |
| part | 元件 |
| warning | 警告 |
| problem | 问题 |
| to do / to finish | 待完成 |
| ground / GND | GND (地) |
| power / supply | 电源 |
| signal | 信号 |
| voltage | 电压 |
| current | 电流 |
| battery | 电池 |
| motor | 电机 |
| driver | 驱动板 |
| sensor | 传感器 |
| level shifter | 电平转换器 |
| pin table | 引脚表 |
| parts list | 元件清单 |
| power budget | 电源预算 |
| design | 设计 |
| share link | 分享链接 |
| export | 导出 |
| tutorial | 教程 |
| undo / redo | 撤销 / 重做 |
| estimate | 估算 |

Rules for the wording:
- Plain, short, and friendly to beginners, like the English.
- Warnings keep the three parts: what's wrong, why, and how to fix it.
- Use full-width punctuation in Chinese sentences (，。：（）), and put spaces around Latin part names and units as the English does.
- The English is written by the maintainers. The Chinese is written by Claude and isn't checked by a native editor before release, which the README says, inviting corrections. *(Claude's call: the owner asked for the round to be finished without stopping.)*

Also fold in the phone round's parked item: the hint strip's button shows "Dismiss" (in Chinese, 关闭) when only a note is showing, so its accessible name matches its visible text.


### Settled after the builder check *(Claude's calls)*

1. **Part data beyond descriptions is translated too.** `src/i18n/parts.zh.ts` holds, per part id:
   - the `description`
   - each setting's `label` and `help`, and each option's `label`
   - each port's `label` (descriptive text such as "USB-C power" or "Servo 1")
   - `socketNoun` (`kind` and `takes`)
   - any pin `todoFix`

   It also holds the display names of the categories (Boards, Motors and so on are ids that double as labels today). Pin labels and port *type* labels (`PORT_TYPE_LABEL`) stay as printed. A test asserts that every part, setting, option, port, socket noun, `todoFix` and category has a Chinese entry, so a new part can't ship half-translated.

   A lookup, `partText(lang, partId)`, gives the UI and the checks the right text. `src/parts/defs/` and the pins snapshot are unchanged.

2. **Default names follow the language at creation.** "Untitled robot", the example's "Obstacle-avoiding car" and the tutorial's "My first robot" are created in the current language: 未命名机器人, 避障小车, 我的第一个机器人. Once created, a name is the maker's own data and doesn't change with the switch. The anti-goal above means *system* text never goes into stored data. A name the maker can edit is theirs. The checks' fallback "A part" becomes a message.

3. **Errors and notices are in scope.** The full list:
   - storage: save failed
   - `useDesign`: deleted or changed in another tab, Open anyway, refusal messages
   - App: share failed, a link that can't be opened, couldn't open the other tab's version
   - `loadFail`: chunk load and import load failures
   - `commands`: the price errors
   - `schema`: a damaged design, or an unknown part
   - `share`: decode errors

   Code that throws or returns these keeps its English text, so existing tests stay unchanged, and adds a machine-readable `code` (plus params, such as the unknown part type). For thrown errors, use an error class with `code`. For `SaveResult`, use a `code` field. The UI shows each message localized through its code. Anything without a code falls back to its English text. This adds error codes. It doesn't change the design schema.

4. **No CSV import exists**, so Chinese CSV headers are safe. Export file names stay English (`<slug>-parts.csv` and so on).

5. **Dates:** the summary formats dates with `"zh-CN"` in Chinese. English keeps today's behaviour, the browser's locale. Number grouping is unchanged in both.

6. **`zh-TW`, `zh-HK` and other `zh-*` browsers get Simplified Chinese.** It reads far better to them than English does.

7. **The document title** follows the language: "Vizio — 规划机器人接线" in Chinese. The summary export's `<title>` and print instructions are translated.

8. **Checks messages are split per rule:** `src/i18n/checks/<rule>.ts`, plus a shared module for the per-language list, article and possessive helpers. In Chinese, a possessive is "X 的 D5".

9. **Coverage of every sentence.** Rule fixtures alone can't reach every branch, so every Chinese message function in every module is also unit-tested directly. Each gets sample parameters, and the test asserts no stray English and that every parameter value appears in the output. The rule fixtures then confirm the wiring end to end.

10. **Smoke:** a separate `e2e/zh.spec.ts` uses Chinese names, run by a `zh` Playwright project. The existing specs stay English and unchanged.

## Tests

- **Parity:** the type checker covers the message sets. Add a runtime test that every `zh` string and function result for sample inputs is non-empty and differs from the `en` one, except for brand-only strings.
- **No stray English in Chinese output.** Render the app in Chinese for the example car, the tutorial design at every step, and a design built to raise every rule. That design is a fixture in `src/checks/testing.ts` style: one warning per rule. Then assert:
  - The visible text contains no ASCII words of 3 or more letters except the allowed tokens (catalog part names, pin labels, port type labels, units, the shop name "JD", "USB", "CSV", "PNG", "SVG", "JSON", "GND", "Vizio", "EN").
  - The same check runs on every warning's what, why and fix from `runChecks(d, "zh")` across the rule fixtures.
- **Facts carried through:** for each rule fixture, every number, pin label and part name in the English warning also appears in the Chinese one.
- **Language choice:**
  - the stored choice wins
  - `zh-*` browsers default to Chinese
  - the switch updates `<html lang>`, stores the choice, keeps the design and undo history, and re-renders the warnings in the new language
  - blocked storage still works for the visit
- **English unchanged:** every existing test passes untouched.
- **Exports:** the CSV header row and the summary in Chinese contain the glossary terms and keep figures identical to the English.
- **Smoke (Playwright):** a `zh` project with Chromium `locale: "zh-CN"`, desktop viewport.
  - The app opens in Chinese with `<html lang="zh-CN">`.
  - The tutorial runs end to end with real drags, and step 5 shows the Chinese GND warning.
  - The switch to EN shows today's English.
  - The existing desktop and phone projects stay English.

## Left to the builder

- The exact Chinese wording within the glossary and rules. The final reviewer reads the Chinese for accuracy against the English.
- How strings are split across message modules.
- Whether the language toggle reuses the currency switch's look.
