// The wiring guides' pages (R181) as static HTML: one for a part on a board,
// and the index. Rendered at build time (prerender.ts) and by the dev server,
// with no script but the one-line theme reader every page has, so the whole
// page is there for a reader or a crawler that runs nothing. Every word comes
// from the app's own data: the plan and the checks' warnings, the pin setup
// export, the catalog's part text. React escapes all of it.

import { createElement as h, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DRIVER_CHANNELS, MOTOR_WINDINGS } from "../connect/channels";
import { isFeed, type LeftPin } from "../connect/plan";
import type { Design, PinRef } from "../design/types";
import { diagramSvg } from "../export/diagramSvg";
import { pinSetup } from "../export/pinSetup";
import { starterGap, starterProgram } from "../program/starterProgram";
import { addedText } from "../connect/addedText";
import { uploadPin } from "../parts/serialPorts";
import { testedGuideHref, wrongPartHref } from "../feedback/links";
import { FEEDBACK } from "../i18n/feedback";
import { CONNECT, voltsText, type TakesVolts } from "../i18n/connect";
import { HTML_LANG, type Lang } from "../i18n/lang";
import { categoryLabel, partText, pinLabelText } from "../i18n/partText";
import { WIRING, type WiringMessages } from "../i18n/wiring";
import { TESTED, testedFor, type TestedRecord } from "./tested";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins, type Category, type PartDef, type PinDef } from "../parts/types";
import { wireType } from "../tables/pinTable";
import { indexPath, pairPath, SITE, type WiringPair, type WiringResult } from "./pairs";

/** What a page needs from the build: the site's stylesheets, and (a pair's page) the link that opens its design. */
export type PageEnv = { stylesheets: string[]; share?: string; /** The tested records to show; the build's own when left out. */ tested?: readonly TestedRecord[] };

/** The pages' own few rules, on the site's tokens (the stylesheets they link before it define them); served as WIRING_CSS_PATH. */
export const WIRING_CSS_PATH = "/wiring/wiring.css";
export const WIRING_CSS = `
.wiring { max-width: 880px; margin: 0 auto; padding: 0 24px 64px; }
.wiring h1 { margin: 40px 0 12px; font-size: 1.9rem; line-height: 1.2; }
.wiring h2 { margin: 40px 0 10px; padding-top: 28px; border-top: 1px solid var(--line); font-size: 1.2rem; }
.wiring-lead { font-size: 1.05rem; }
.wiring-note { color: var(--muted); font-size: 14px; }
.wiring-diagram { margin: 12px 0 0; padding: 12px; border: 1px solid var(--line); border-radius: var(--r-surface); overflow-x: auto; }
.wiring-diagram svg { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.wiring table { width: 100%; border-collapse: collapse; font-size: 14px; }
.wiring caption { text-align: left; color: var(--muted); font-size: 13px; padding-bottom: 6px; }
.wiring th, .wiring td { text-align: left; padding: 7px 10px 7px 0; border-bottom: 1px solid var(--line); vertical-align: top; }
.wiring th { font-weight: 600; }
.wiring-left { padding-left: 20px; }
.wiring-left li { margin-bottom: 12px; }
.wiring-left p { margin: 4px 0 0; }
.wiring pre { margin: 10px 0 0; padding: 12px 14px; border: 1px solid var(--line); border-radius: var(--r-surface); background: var(--panel-2); font-size: 13px; line-height: 1.45; overflow-x: auto; }
.wiring a.wiring-open { display: inline-block; margin: 6px 0; padding: 9px 16px; border-radius: var(--r-control); background: var(--accent); color: var(--on-accent); font-weight: 600; text-decoration: none; }
.wiring a.wiring-open:hover { background: var(--accent-2); }
.wiring-links { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 8px 0 0; padding: 0; list-style: none; font-size: 14px; }
.wiring-index-part { margin: 0 0 14px; }
.wiring-index-part h3 { margin: 0 0 2px; font-size: 1rem; }
.wiring-index-cat { margin-top: 32px; }
`;

const partName = (def: PartDef) => def.name;

function pinOf(d: Design, ref: PinRef): PinDef | undefined {
  const part = d.parts.find((p) => p.id === ref.part);
  const def = part && getPart(part.type);
  return def && resolvePins(def, part.settings).find((p) => p.id === ref.pin);
}
const pinText = (d: Design, ref: PinRef, lang: Lang) => {
  const pin = pinOf(d, ref);
  return pin ? pinLabelText(lang, pin.label) : ref.pin;
};

function Head({ lang, title, description, path, other, env }: { lang: Lang; title: string; description: string; path: string; other: string; env: PageEnv }) {
  const url = `${SITE}${path}`;
  return h(
    "head",
    null,
    h("meta", { charSet: "UTF-8" }),
    h("meta", { name: "viewport", content: "width=device-width, initial-scale=1.0" }),
    h("meta", { name: "color-scheme", content: "light dark" }),
    h("link", { rel: "icon", href: "/favicon.ico", sizes: "32x32" }),
    h("link", { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }),
    h("link", { rel: "apple-touch-icon", href: "/apple-touch-icon.png" }),
    // The same first-paint theme reader as every other page (index.html; ops/README.md on a CSP).
    h("script", {
      dangerouslySetInnerHTML: {
        __html: 'try{var t=localStorage.getItem("vizio-maker-v1:theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}',
      },
    }),
    h("title", null, title),
    h("meta", { name: "description", content: description }),
    h("link", { rel: "canonical", href: url }),
    h("link", { rel: "alternate", hrefLang: HTML_LANG[lang], href: url }),
    h("link", { rel: "alternate", hrefLang: HTML_LANG[lang === "en" ? "zh" : "en"], href: `${SITE}${other}` }),
    h("meta", { property: "og:type", content: "article" }),
    h("meta", { property: "og:site_name", content: "Vizio" }),
    h("meta", { property: "og:url", content: url }),
    h("meta", { property: "og:title", content: title }),
    h("meta", { property: "og:description", content: description }),
    h("meta", { property: "og:image", content: `${SITE}/og.png` }),
    h("meta", { name: "twitter:card", content: "summary_large_image" }),
    ...env.stylesheets.map((href) => h("link", { key: href, rel: "stylesheet", href })),
  );
}

function Shell({ lang, t, other, children }: { lang: Lang; t: WiringMessages; other: string; children?: ReactNode }) {
  return h(
    "body",
    { className: "guide-page" },
    h(
      "div",
      { className: "guide", id: "guide-top" },
      h(
        "header",
        { className: "guide-header" },
        h(
          "div",
          { className: "guide-header-inner" },
          h("a", { className: "guide-brand", href: "/" }, "Vizio"),
          h("a", { className: "guide-header-label", href: indexPath(lang) }, t.label),
          h(
            "div",
            { className: "topbar-group guide-actions" },
            h("a", { className: "guide-header-link", href: "/parts.html" }, t.nav.parts),
            h("a", { className: "guide-header-link", href: other, lang: HTML_LANG[lang === "en" ? "zh" : "en"], "data-other-lang": "" }, t.nav.otherLang),
            h("a", { className: "guide-open", href: "/app" }, t.nav.openEditor),
          ),
        ),
      ),
      h(
        "main",
        { className: "wiring" },
        children,
        h("p", { className: "wiring-note" }, t.disclaimer),
        h(
          "footer",
          { className: "guide-footer" },
          h("a", { href: indexPath(lang) }, t.nav.all),
          h("a", { href: "/" }, t.nav.overview),
          h("a", { href: "/guide.html" }, t.nav.guide),
          h("a", { href: "/parts.html" }, t.nav.parts),
          h("a", { href: "/app" }, t.nav.openEditor),
        ),
      ),
    ),
  );
}

const page = (lang: Lang, head: ReactNode, body: ReactNode) => `<!doctype html>\n${renderToStaticMarkup(h("html", { lang: HTML_LANG[lang] }, head, body))}\n`;

/** A pin a check turned down: the warning's own three sentences. */
function Refused({ l, label, t }: { l: LeftPin; label: string; t: WiringMessages }) {
  const w = l.turnedDown!;
  return h("li", null, h("strong", null, label), h("p", null, w.what), h("p", null, h("em", null, t.left.why), " ", w.why), h("p", null, h("em", null, t.left.fix), " ", w.fix));
}

/** The pins the plan left, each with its reason; a motor's terminals share one entry, with the drivers' pages. */
function LeftList({ result, left, lang, t, all }: { result: WiringResult; left: LeftPin[]; lang: Lang; t: WiringMessages; all: WiringPair[] }) {
  const { plan, pair } = result;
  const board = pair.board.name;
  const label = (pin: string) => pinText(plan.design, { part: plan.part, pin }, lang);
  const motor = left.filter((l) => l.why === "no-driver");
  const kind = MOTOR_WINDINGS[pair.part.id]?.kind;
  const drivers = all.filter((p) => p.board.id === pair.board.id && DRIVER_CHANNELS[p.part.id]?.drives === kind);
  return h(
    "ul",
    { className: "wiring-left" },
    left
      .filter((l) => l.why !== "no-driver")
      .map((l) => {
        if (l.why === "check" && l.turnedDown) return h(Refused, { key: l.pin, l, label: label(l.pin), t });
        const pin = pinOf(plan.design, { part: plan.part, pin: l.pin });
        const takes: TakesVolts | null = pin && (pin.minInVolts || pin.maxInVolts) ? { min: pin.minInVolts?.value, max: pin.maxInVolts?.value } : null;
        const volts = voltsText(lang, takes) || null;
        const text =
          l.why === "no-supply"
            ? t.left.noSupply(label(l.pin), board, volts)
            : l.why === "load-supply"
              ? t.left.loadSupply(label(l.pin), volts)
              : l.why === "no-pin"
                ? (pin?.analogOut || pin?.needs?.includes("analog")) && !resolvePins(pair.board, {}).some((p) => p.caps?.includes("analog"))
                  ? t.left.noAnalog(label(l.pin), board)
                  : t.left.noPin(label(l.pin), board)
                : t.left.yours(label(l.pin));
        return h("li", { key: l.pin }, text);
      }),
    motor.length > 0 &&
      h(
        "li",
        { key: "motor" },
        t.left.noDriver(motor.map((l) => label(l.pin)), board),
        drivers.length > 0 &&
          h(Fragment, null, h("p", null, t.left.drivers(board)), h("ul", { className: "wiring-links", "data-wiring-drivers": "" }, drivers.map((p) => h("li", { key: p.slug }, h("a", { href: pairPath(p.slug, lang) }, p.part.name))))),
      ),
  );
}

/** What a part the plan added does in this wiring, from its own wires. */
function roleOf({ plan, pair }: WiringResult, id: string, lang: Lang): string {
  const t = WIRING[lang].needs;
  const d = plan.design;
  const def = getPart(d.parts.find((p) => p.id === id)!.type)!;
  if (DRIVER_CHANNELS[def.id]) return t.drives(partName(pair.part));
  // The far ends of its wires, grounds aside, the page's own part first.
  const far = d.wires
    .flatMap((w) => (w.a.part === id ? [w.b] : w.b.part === id ? [w.a] : []))
    .filter((ref) => pinOf(d, ref)?.kind !== "ground");
  if (def.category === "Power") return t.powers(far.map((ref) => `${d.parts.find((p) => p.id === ref.part)!.name} · ${pinText(d, ref, lang)}`));
  return t.shifts(far.filter((ref) => ref.part === plan.part && !isFeed(pinOf(d, ref)!)).map((ref) => pinText(d, ref, lang)), partName(pair.part));
}

/** The page for one part on one board. `all` is every pair, for the links to its neighbours. */
export function renderPairPage(result: WiringResult, lang: Lang, env: PageEnv, all: WiringPair[]): string {
  const t = WIRING[lang];
  const { pair, plan } = result;
  const part = partName(pair.part);
  const board = partName(pair.board);
  const d = plan.design;
  const records = testedFor(env.tested ?? TESTED, pair.part.id, pair.board.id);
  const wires = plan.wires.length;
  const left = plan.left.length;
  // The parts the wiring needs besides the two, as the page names them, and each type once for "About".
  const extra = plan.added.map((id) => addedText(d, id, lang));
  const extraDefs = plan.added.map((id) => getPart(d.parts.find((p) => p.id === id)!.type)!);
  // "All twelve checks pass" is the plan's own verdict (nothing left and the checks quiet), never the count of left pins alone.
  const lead = wires === 0 ? t.lead.none(part, board) : plan.complete ? (extra.length ? t.lead.completeWith(part, board, wires, extra) : t.lead.complete(part, board, wires)) : left === 0 ? t.lead.unsettled(part, board, wires) : t.lead.partial(part, board, wires, left);
  // A whole first program where one can be written, else the pins' setup and why there is no more.
  const starter = wires > 0 ? starterProgram(d, result.boardId, lang) : null;
  const code = starter ?? (wires > 0 ? pinSetup(d, result.boardId, lang) : null);
  const gap = starter || !code ? null : starterGap(d, result.boardId, result.partId, lang);
  // A board setting the wiring relies on (the RDK S100's serial switch), in the setting's own words.
  const set = d.parts.find((p) => p.id === result.boardId)!.settings;
  const usual = defaultSettings(pair.board);
  const boardText = partText(lang, pair.board.id);
  const changed = Object.keys(usual).filter((id) => id in set && set[id] !== usual[id]);
  const onUpload = uploadPin(pair.board.id);
  const uploads = d.wires.flatMap((w) => [w.a, w.b]).find((ref) => ref.part === result.boardId && ref.pin === onUpload);
  const path = pairPath(pair.slug, lang);
  const other = pairPath(pair.slug, lang === "en" ? "zh" : "en");
  const otherBoards = all.filter((p) => p.part.id === pair.part.id && p.board.id !== pair.board.id);
  const otherParts = all.filter((p) => p.board.id === pair.board.id && p.part.id !== pair.part.id);

  const body = h(
    Shell,
    { lang, t, other },
    h("h1", null, t.heading(part, board)),
    h("p", { className: "wiring-lead", "data-wiring-lead": plan.complete ? "complete" : wires ? "partial" : "none" }, lead),
    h("p", { className: "wiring-note" }, t.computed),
    h(
      "section",
      { className: "wiring-tested", "data-wiring-tested": records.length ? "yes" : "no" },
      h("h2", { id: "tested" }, records.length ? t.tested.yes : t.tested.no),
      records.length
        ? h(
            "ul",
            { className: "wiring-links" },
            records.map((r, i) =>
              h(
                "li",
                { key: i, "data-tested-record": "" },
                t.tested.record(r.by, r.date, r.vizio, r.result),
                r.changes && h(Fragment, null, " ", t.tested.changes, " ", r.changes),
                " ",
                t.tested.evidence,
                " ",
                r.evidence.flatMap((url, n) => [n ? " " : null, h("a", { key: url, href: url, rel: "noopener noreferrer nofollow" }, url)]),
              ),
            ),
          )
        : h(Fragment, null, h("p", null, t.tested.noNote), h("p", { className: "wiring-note" }, h("a", { href: testedGuideHref(`${SITE}${pairPath(pair.slug, lang)}`, pair.board.name, pair.part.name), "data-tested-report": "" }, FEEDBACK[lang].builtIt))),
    ),

    wires > 0 &&
      h(
        Fragment,
        null,
        extra.length > 0 &&
          h(
            Fragment,
            null,
            h("h2", { id: "needs" }, t.needs.heading(extra.length)),
            h("ul", { className: "wiring-needs", "data-wiring-needs": "" }, extra.map((name, i) => h("li", { key: plan.added[i] }, h("a", { href: `/parts.html#${extraDefs[i].id}` }, name), lang === "zh" ? "：" : ": ", roleOf(result, plan.added[i], lang)))),
            result.why.length > 0 && h(Fragment, null, h("p", { className: "wiring-note" }, t.needs.intro), h(LeftList, { result, left: result.why, lang, t, all })),
          ),
        h("h2", { id: "diagram" }, t.diagram.heading),
        h("div", { className: "wiring-diagram", role: "img", "aria-label": t.diagram.alt(part, board), dangerouslySetInnerHTML: { __html: diagramSvg(d, lang) } }),
        h("h2", { id: "pins" }, t.table.heading),
        h(
          "table",
          null,
          h("caption", null, extra.length ? t.table.captionAll : t.table.caption(part, board)),
          h("thead", null, h("tr", null, h("th", { scope: "col" }, extra.length ? t.table.fromAny : t.table.from(part)), h("th", { scope: "col" }, extra.length ? t.table.toAny : t.table.to(board)), h("th", { scope: "col" }, t.table.carries))),
          h(
            "tbody",
            null,
            plan.wires.map((w) => {
              const wire = d.wires.find((x) => x.id === w.id)!;
              // With only the two parts the columns say whose pin it is; with more, each pin says so itself.
              const named = (ref: PinRef) => `${d.parts.find((p) => p.id === ref.part)?.name ?? ""} · ${pinText(d, ref, lang)}`;
              const from = extra.length ? named(w.from) : pinText(d, w.from, lang);
              // A wire that stays on the part (the ILI9341's IM1-IM3 to its own 3Vo) is not the board's pin: it says whose it is.
              const to = extra.length || w.to.part === w.from.part ? named(w.to) : pinText(d, w.to, lang);
              return h("tr", { key: w.id }, h("td", null, from), h("td", null, to), h("td", null, w.bridge ? `${t.table.type.ground} (${t.table.bridgeNote})` : t.table.type[wireType(d, wire)]));
            }),
          ),
        ),
        changed.map((id) => h("p", { key: id, "data-wiring-setting": id }, t.setting(board, boardText.setting(id).label, boardText.option(id, String(set[id]))), boardText.setting(id).help)),
        uploads && h("p", { "data-wiring-upload": "" }, t.upload(board, pinText(d, uploads, lang))),
      ),

    left > 0 &&
      h(
        Fragment,
        null,
        h("h2", { id: "left" }, t.left.heading),
        h("p", { className: "wiring-note" }, t.left.intro),
        h(LeftList, { result, left: plan.left, lang, t, all }),
      ),

    plan.optional.length > 0 &&
      h(Fragment, null, h("h2", { id: "optional" }, t.optional.heading), h("p", null, CONNECT[lang].optional(plan.optional.map((pin) => pinText(d, { part: plan.part, pin }, lang))))),

    code && h(Fragment, null, h("h2", { id: "code" }, starter ? t.code.starterHeading : t.code.heading), h("p", { className: "wiring-note", "data-wiring-code": starter ? "starter" : "setup" }, (starter ? t.code.starterNote : t.code.note)(t.code.language[code.language]), gap && t.code.noStarter(gap)), h("pre", null, h("code", null, code.code))),

    env.share &&
      wires > 0 &&
      h(Fragment, null, h("h2", { id: "open" }, t.open.heading), h("a", { className: "wiring-open", href: env.share, "data-open-wiring": "" }, t.open.button), h("p", { className: "wiring-note" }, t.open.note)),

    h("h2", { id: "about" }, t.about.heading),
    ...[...new Map([pair.part, pair.board, ...extraDefs].map((x) => [x.id, x])).values()].map((def) =>
      h("p", { key: def.id }, h("strong", null, def.name), ": ", partText(lang, def.id).description, " ", h("a", { href: `/parts.html#${def.id}` }, t.about.reference(def.name))),
    ),

    h("p", { className: "wiring-note" }, h("a", { href: wrongPartHref(pair.part.name, `${SITE}${path}`), "data-report-part": "" }, FEEDBACK[lang].wrongPart)),

    otherBoards.length > 0 &&
      h(
        Fragment,
        null,
        h("h2", { id: "boards" }, t.more.otherBoards(part)),
        h("ul", { className: "wiring-links" }, otherBoards.map((p) => h("li", { key: p.slug }, h("a", { href: pairPath(p.slug, lang) }, p.board.name)))),
      ),
    otherParts.length > 0 &&
      h(
        Fragment,
        null,
        h("h2", { id: "parts" }, t.more.otherParts(board)),
        h("ul", { className: "wiring-links" }, otherParts.map((p) => h("li", { key: p.slug }, h("a", { href: pairPath(p.slug, lang) }, p.part.name)))),
      ),
  );
  return page(lang, h(Head, { lang, title: t.title(part, board), description: t.description(part, board, wires, left, plan.complete, extra), path, other, env }), body);
}

const CATEGORIES: Category[] = ["Sensors", "Displays", "Motors", "Drivers", "Helpers"];

/** The index: every part, with a link for each board. `partial` holds the slugs whose page leaves some pins. */
export function renderIndexPage(all: WiringPair[], partial: ReadonlySet<string>, lang: Lang, env: PageEnv): string {
  const t = WIRING[lang];
  const parts = [...new Map(all.map((p) => [p.part.id, p.part])).values()];
  const boards = new Set(all.map((p) => p.board.id));
  const records = env.tested ?? TESTED;
  const testedPairs = new Set(all.filter((p) => testedFor(records, p.part.id, p.board.id).length).map((p) => p.slug));
  const body = h(
    Shell,
    { lang, t, other: indexPath(lang === "en" ? "zh" : "en") },
    h("h1", null, t.index.heading),
    h("p", { className: "wiring-lead" }, t.index.lead(all.length, parts.length, boards.size)),
    h("p", { className: "wiring-note" }, t.index.partialLegend),
    h("p", { className: "wiring-note", "data-wiring-tested-count": String(testedPairs.size) }, testedPairs.size ? t.tested.count(testedPairs.size, all.length) : t.tested.none),
    CATEGORIES.map((category) =>
      h(
        "section",
        { key: category, className: "wiring-index-cat" },
        h("h2", { id: category.toLowerCase() }, categoryLabel(lang, category)),
        parts
          .filter((p) => p.category === category)
          .map((part) =>
            h(
              "div",
              { key: part.id, className: "wiring-index-part", id: part.id },
              h("h3", null, part.name),
              h(
                "ul",
                { className: "wiring-links" },
                all
                  .filter((p) => p.part.id === part.id)
                  .map((p) => h("li", { key: p.slug }, h("a", { href: pairPath(p.slug, lang) }, p.board.name), partial.has(p.slug) ? t.index.partialMark : null, testedPairs.has(p.slug) ? t.tested.mark : null)),
              ),
            ),
          ),
      ),
    ),
  );
  return page(lang, h(Head, { lang, title: t.index.title, description: t.index.description, path: indexPath(lang), other: indexPath(lang === "en" ? "zh" : "en"), env }), body);
}

