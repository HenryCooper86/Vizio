// The tools the assistant's model may call (rulings R154, R213). Every one
// reads Vizio's own data: the catalog's pins and figures, the draft design,
// the checks, the planner behind "Connect it for me", the starter program.
// None reaches the network, and the ones that change anything change the
// draft, which the maker then previews, applies or discards.
//
// Tool results are text for the model, in English whatever the interface
// language (ids, labels and figures are the same in both); what the maker
// sees of a tool call is a status line from the panel's messages.

import { runChecks } from "../checks";
import { planWithParts } from "../connect/withParts";
import type { ConnectRefusal, LeftPin } from "../connect/plan";
import type { Design, PinRef, PlacedPart } from "../design/types";
import { pinSetup } from "../export/pinSetup";
import type { Lang } from "../i18n/lang";
import { partText } from "../i18n/partText";
import { CATALOG, getPart, searchParts } from "../parts/catalog";
import { CUSTOM_CATEGORIES, CUSTOM_PIN_KINDS, INPUT_NEEDS, OUTPUT_NEEDS, isCustomPartId } from "../parts/custom";
import { registeredCustomParts } from "../parts/customRegistry";
import { PART_ACCENTS } from "../parts/accents";
import { defaultSettings, resolvePins, type Figure, type PartDef, type PinDef, type SettingValues } from "../parts/types";
import { programPlan } from "../program/plan";
import { pixelPinOf, reasonText, starterProgram } from "../program/starterProgram";
import { wordsFor } from "../program/words";
import { warningLines } from "./context";
import { OP_NAMES, applyOps, resolvePart } from "./ops";
import { SKILLS, skillCatalogue } from "./skills";

export type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> };
export type ToolName =
  | "search_parts"
  | "get_part"
  | "get_design"
  | "run_checks"
  | "apply_edits"
  | "pin_setup_code"
  | "read_skill"
  | "connect_for_me"
  | "starter_program";
/** The tools that change the draft: refused on a read-only design. */
export const EDIT_TOOLS: readonly ToolName[] = ["apply_edits", "connect_for_me"];

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const pinEnd = obj({ part: { type: "string" }, pin: { type: "string" } }, ["part", "pin"]);
const portEnd = obj({ part: { type: "string" }, port: { type: "string" } }, ["part", "port"]);

/** The spec make_part takes, as JSON Schema: the own-part form's fields, every figure optional. */
const specSchema = {
  type: "object",
  properties: {
    name: { type: "string", description: "At most 60 characters." },
    category: { type: "string", enum: [...CUSTOM_CATEGORIES] },
    description: { type: "string", description: "At most 200 characters." },
    makesPower: { type: "boolean", description: "True for a battery or supply: its power-out pins are live without being fed." },
    pins: {
      type: "array",
      description: "1 to 40 pins.",
      items: {
        type: "object",
        properties: {
          id: { type: "string", description: "p1, p2, … (given in order when left out)." },
          label: { type: "string", description: "As printed, at most 16 characters, unique." },
          kind: { type: "string", enum: [...CUSTOM_PIN_KINDS] },
          required: { type: "boolean" },
          minV: { type: "number" },
          maxV: { type: "number" },
          peakMa: { type: "number" },
          typicalMa: { type: "number" },
          volts: { type: "number" },
          maxMa: { type: "number" },
          from: { type: "string" },
          level: { type: "number" },
          follows: { type: "string" },
          tolerant5V: { type: "boolean" },
          needs: { type: "string", enum: [...new Set([...INPUT_NEEDS, ...OUTPUT_NEEDS])] },
        },
        required: ["label", "kind"],
      },
    },
  },
  required: ["name", "category", "pins"],
};

/** The operations, as apply_edits's description and the single-shot rules list them. */
export const OPS_TEXT = [
  "- add_part { type, ref?, name?, near? }: place a part. `ref` is a name you choose so later operations in this batch can refer to it; `near` is a part to place it beside.",
  "- remove_part { part }: remove a part with its wires and cables.",
  "- rename_part { part, name }",
  "- replace_part { part, type }: put another type of part in its place. Its settings become the new type's defaults. Each wire moves to the new part's pin with the same id, else the same printed label exactly; every other wire is dropped. The result lists what was kept and dropped.",
  "- set_setting { part, setting, value }: a part's setting, as get_part lists them.",
  "- set_note { part, note }: the maker's note on a part (empty clears it).",
  `- set_color { part, color }: the part's colour on the diagram, one of ${PART_ACCENTS.join(", ")}; "" gives back its usual colour.`,
  "- connect { from: { part, pin }, to: { part, pin } }: add a wire between two pins.",
  "- disconnect { from: { part, pin }, to: { part, pin } }: remove the wire between two pins.",
  "- plug_cable { from: { part, port }, to: { part, port } }: plug a cable between two ports (cameras, power sockets, bus servos).",
  "- unplug_cable { part, port }",
  `- make_part { ref?, spec, near? }: make one of the maker's own parts and place it. spec = { name, category (${CUSTOM_CATEGORIES.join(", ")}), description?, makesPower?, pins: [{ id?, label, kind, required?, …figures }] }. Pin kinds and their optional figures: ground; power-in (minV, maxV, peakMa, typicalMa); power-out (volts, maxMa, from: a power-in pin id); signal-in (level volts or follows: a power-in pin id, tolerant5V, needs: ${INPUT_NEEDS.join("|")}); signal-out (level or follows, needs: ${OUTPUT_NEEDS.join("|")}); motor (peakMa, typicalMa); motor-out (from). Leave out every figure the source doesn't give. \`ref\` names the placed part, and also its type for add_part or replace_part later in the batch.`,
].join("\n");

export const TOOLS: ToolDef[] = [
  {
    name: "search_parts",
    description:
      "Find parts in Vizio's catalog (and the maker's own parts) by what they are or do, e.g. \"servo\", \"distance sensor\", \"motor driver\", \"esp32\". Returns up to 15 matches with the part type id to use in get_part and add_part. Search by function, not by a part number you remember.",
    input_schema: obj({ query: { type: "string", description: "One to three plain words." } }, ["query"]),
  },
  {
    name: "get_part",
    description:
      "Everything Vizio knows about one part type: every pin (its id, printed label, what it is, voltages and currents from the datasheet), its settings, and its cable ports. Call this before wiring a part you have not looked up in this conversation; never wire from memory of a board's pinout. Pins can depend on settings: pass `settings` to list them for those values.",
    input_schema: obj(
      {
        type: { type: "string", description: "A part type id from search_parts or get_design, e.g. \"hc-sr04\"." },
        settings: { type: "object", description: "Optional setting values by setting id, as the part's settings list them; the rest stay at their defaults." },
      },
      ["type"],
    ),
  },
  {
    name: "get_design",
    description:
      "The draft design as it stands now, including any edits you have made in this reply: every part with its id, type, settings and note, every wire and cable, and the current warnings. The design in the system prompt is the design as it was when the maker sent their message.",
    input_schema: obj({}),
  },
  {
    name: "run_checks",
    description: "Runs Vizio's checks on the draft design and returns the warnings (problems and things to finish), each with what is wrong, why, and how to fix it.",
    input_schema: obj({}),
  },
  {
    name: "apply_edits",
    description: [
      "Changes the draft design with a batch of operations, all or nothing: if any operation is wrong, none is applied and you get one error per bad operation. The maker previews the result and applies or discards it (or it goes in as one undo step when they chose not to preview).",
      "Operations (the `op` field picks one):",
      OPS_TEXT,
      "A part is named by its ref from this batch, its id, or its exact name in the design. A pin is named by its id or its printed label. The result includes the warnings after the change.",
    ].join("\n"),
    input_schema: obj(
      {
        ops: {
          type: "array",
          items: {
            type: "object",
            properties: {
              op: { type: "string", enum: [...OP_NAMES] },
              type: { type: "string" },
              ref: { type: "string" },
              name: { type: "string" },
              near: { type: "string" },
              part: { type: "string" },
              setting: { type: "string" },
              value: { type: ["string", "number", "boolean"] },
              note: { type: "string" },
              color: { type: "string", enum: [...PART_ACCENTS, ""] },
              port: { type: "string" },
              from: { anyOf: [pinEnd, portEnd] },
              to: { anyOf: [pinEnd, portEnd] },
              spec: specSchema,
            },
            required: ["op"],
          },
        },
      },
      ["ops"],
    ),
  },
  {
    name: "connect_for_me",
    description:
      "Wires one placed part in the draft the way the part card's \"Connect it for me\" does: power, ground and signals to free board pins chosen from Vizio's pin data, each wire kept only if the checks raise nothing new, adding a level shifter, a supply or a motor driver when the part can't be finished without one. Returns the wires made, the parts added, and each pin it left with the reason. Prefer it to wiring a part pin by pin.",
    input_schema: obj(
      {
        part: { type: "string", description: "The part's name or id in the draft." },
        board: { type: "string", description: "The board to wire it to, by name or id. Leave out when the design has one board, or the part is already wired to one." },
      },
      ["part"],
    ),
  },
  {
    name: "pin_setup_code",
    description:
      "The starter code Vizio generates for a board in the draft design from its wiring (Arduino C++ for the Arduino and ESP32 boards, MicroPython for the Pico 2, Python for the Raspberry Pi and RDK boards): the pin numbers and setup lines for every wired part. Use it as the base for any code you write, so pin numbers come from the design and not from memory.",
    input_schema: obj({ board: { type: "string", description: "The board's name or id in the design. Leave out when the design has one board." } }),
  },
  {
    name: "starter_program",
    description:
      "Vizio's whole first program for a board in the draft, from its wiring: it tries each wired part once (outputs start at rest, things move once after a warning). Returns the code, and each wired part it leaves out with the reason. Build on it rather than writing pin numbers yourself.",
    input_schema: obj({ board: { type: "string", description: "The board's name or id in the design. Leave out when the design has one board." } }),
  },
  {
    name: "read_skill",
    description: `Focused guidance for one kind of task. Skills: ${skillCatalogue()}. Read-only; call it when a request needs a skill whose guidance is not already in your instructions.`,
    input_schema: obj({ skill: { type: "string", enum: SKILLS.map((s) => s.id) } }, ["skill"]),
  },
];

const fig = (f: Figure | undefined, unit: string): string | null => (f ? `${f.estimate ? "about " : ""}${f.value} ${unit}` : null);

function pinLine(p: PinDef): string {
  const facts: (string | null)[] = [p.kind];
  if (p.caps?.length) facts.push(`can: ${p.caps.join("/")}`);
  if (p.routable?.length) facts.push(`routable: ${p.routable.join("/")}`);
  if (p.logic) facts.push("followsPin" in p.logic ? `logic level follows pin ${p.logic.followsPin}` : `logic ${fig(p.logic, "V")}`);
  if (p.tolerant5V) facts.push("5 V tolerant");
  if (p.volts) facts.push(`gives ${fig(p.volts, "V")}`);
  if (p.maxCurrentMa) facts.push(`up to ${fig(p.maxCurrentMa, "mA")}`);
  if (p.minInVolts || p.maxInVolts) facts.push(`accepts ${p.minInVolts?.value ?? "?"}–${p.maxInVolts?.value ?? "?"} V`);
  if (p.drawMa) facts.push(`draws up to ${fig(p.drawMa, "mA")}`);
  if (p.typicalMa) facts.push(`typically ${fig(p.typicalMa, "mA")}`);
  if (p.needs?.length) facts.push(`needs a board pin with ${p.needs.join("/")}`);
  if (p.analogOut) facts.push("analog voltage out: wire to an analog input");
  if (p.analogOnly) facts.push("analog input only");
  if (p.noInternalPull) facts.push("no internal pull-up or pull-down");
  if (p.required) facts.push("must be wired");
  if (p.port) facts.push(`inside port ${p.port.id}: takes a cable, not a wire`);
  return `- ${p.id} = "${p.label}": ${facts.filter(Boolean).join("; ")}`;
}

/**
 * The settings `raw` asks for, over the part's defaults, or the message
 * saying which one is wrong. Only ids the part lists, and only values each
 * takes, as setSetting checks them.
 */
function settingsFor(def: PartDef, raw: unknown): { settings: SettingValues; asked: string[] } | { error: string } {
  const settings = defaultSettings(def);
  if (raw === undefined || raw === null) return { settings, asked: [] };
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "settings must be an object of setting id to value" };
  const asked: string[] = [];
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const s = def.settings?.find((x) => x.id === key);
    if (!s) return { error: `${def.name} has no setting "${key}"; its settings are: ${def.settings?.map((x) => x.id).join(", ") || "(none)"}` };
    const fits =
      (s.type === "boolean" && typeof value === "boolean") ||
      (s.type === "number" && typeof value === "number" && Number.isFinite(value) && value >= s.min && value <= s.max) ||
      (s.type === "choice" && typeof value === "string" && s.options.some((x) => x.value === value));
    if (!fits) {
      const allowed = s.type === "boolean" ? "true or false" : s.type === "number" ? `a number from ${s.min} to ${s.max} ${s.unit}` : `one of ${s.options.map((x) => x.value).join(" | ")}`;
      return { error: `${def.name}'s setting ${s.id} takes ${allowed}` };
    }
    settings[s.id] = value as SettingValues[string];
    asked.push(`${s.id}=${String(value)}`);
  }
  return { settings, asked };
}

function partSheet(def: PartDef, lang: Lang, settings: SettingValues = defaultSettings(def), asked: string[] = []): string {
  const own = isCustomPartId(def.id);
  const text = partText(lang, def.id);
  const lines = [
    `${def.name} (type ${def.id}, ${def.category})${own ? " — the maker's own part: its figures were entered by hand, not taken from a datasheet" : ""}`,
    def.description ? text.description || def.description : "",
  ];
  if (def.settings?.length) {
    lines.push("Settings (defaults shown):");
    for (const s of def.settings)
      lines.push(
        `- ${s.id} (${s.label}): ${s.type === "boolean" ? `true/false, default ${s.default}` : s.type === "number" ? `${s.min}–${s.max} ${s.unit}, default ${s.default}` : `one of ${s.options.map((o) => o.value).join(" | ")}, default ${s.default}`}`,
      );
    lines.push(asked.length ? `Pins below are for ${asked.join(", ")} (other settings at their defaults).` : "Pins below are for the default settings; some settings change them (pass settings to see).");
  }
  if (def.ports?.length) {
    lines.push("Ports (take cables):");
    for (const p of def.ports) lines.push(`- ${p.id} = "${p.label}": ${p.type}${p.required ? "; must be plugged" : ""}`);
  }
  if (def.channelMaxMa) lines.push(`Each motor channel is rated for ${fig(def.channelMaxMa, "mA")}.`);
  if (def.motorMaxVolts) lines.push(`The motor is rated for up to ${fig(def.motorMaxVolts, "V")}.`);
  lines.push("Pins:");
  for (const p of resolvePins(def, settings)) lines.push(pinLine(p));
  if (def.ties?.length) lines.push(`Joined inside the part: ${def.ties.map((t) => t.join("=")).join("; ")}`);
  return lines.filter(Boolean).join("\n");
}

/** The catalog, the maker's saved own parts, then own parts only the draft carries (made in this request). */
function allParts(d: Design): PartDef[] {
  const out = [...CATALOG, ...registeredCustomParts()];
  const listed = new Set(out.map((p) => p.id));
  for (const s of d.customParts ?? []) {
    const def = !listed.has(s.id) ? getPart(s.id) : undefined;
    if (def) out.push(def);
  }
  return out;
}

function search(d: Design, query: string, lang: Lang): string {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return "Give a query.";
  const catalog = new Set([...searchParts(query, lang), ...searchParts(query, "en")]);
  const hay = (p: PartDef) => `${p.id} ${p.name} ${p.category} ${p.description} ${p.keywords.join(" ")}`.toLowerCase();
  // Every word first; then any word, so "ultrasonic distance" still finds the HC-SR04.
  const all = allParts(d);
  const every = all.filter((p) => catalog.has(p) || words.every((w) => hay(p).includes(w)));
  const any = all.filter((p) => !every.includes(p) && words.some((w) => hay(p).includes(w)));
  const hits = [...every, ...any].slice(0, 15);
  if (!hits.length) return `No part matches "${query}". Vizio's catalog is small: try one plainer word (motor, servo, sensor, driver, battery, display), or tell the maker the part isn't in Vizio and that they can make their own part from the library.`;
  return hits.map((p) => `- ${p.id}: ${p.name} [${p.category}]${isCustomPartId(p.id) ? " (the maker's own part)" : ""} — ${p.description.slice(0, 140)}`).join("\n");
}

const SHEETS_MAX_CHARS = 12_000;

/**
 * For a model that can't call tools, what it would have looked up: the type id of every part, and the pins
 * of the parts already placed and of those the message seems to name.
 */
export function partsForSingleShot(d: Design, userText: string, lang: Lang): string {
  const all = allParts(d);
  const words = [...new Set(userText.toLowerCase().match(/[a-z0-9-]{3,}/g) ?? [])].filter((w) => !["add", "and", "the", "with", "for", "this", "that", "please", "part", "wire", "connect", "board"].includes(w));
  const score = (p: PartDef) => {
    const names = `${p.id} ${p.name} ${p.keywords.join(" ")}`.toLowerCase();
    return words.filter((w) => names.includes(w)).length;
  };
  const asked = all.map((p) => ({ p, n: score(p) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 5).map((x) => x.p);
  const placed = all.filter((p) => d.parts.some((q) => q.type === p.id));
  let sheets = "";
  for (const p of new Set([...asked, ...placed])) {
    const sheet = `${partSheet(p, lang)}\n\n`;
    if (sheets.length + sheet.length <= SHEETS_MAX_CHARS) sheets += sheet;
  }
  return `## Parts you can add (type id: name)\n${all.map((p) => `- ${p.id}: ${p.name}`).join("\n")}${sheets ? `\n\n## Part data\n${sheets.trimEnd()}` : ""}`;
}

/** The draft with every id the edit operations take. */
export function designText(d: Design, lang: Lang): string {
  const name = (id: string) => d.parts.find((p) => p.id === id)?.name ?? id;
  const label = (partId: string, pinId: string) => {
    const part = d.parts.find((p) => p.id === partId);
    const def = part && getPart(part.type);
    return (def && resolvePins(def, part.settings).find((x) => x.id === pinId)?.label) ?? pinId;
  };
  const parts = d.parts.map((p) => {
    const settings = Object.entries(p.settings).map(([k, v]) => `${k}=${v}`);
    return `- "${p.name}" id ${p.id}, type ${p.type}${settings.length ? `, settings ${settings.join(" ")}` : ""}${p.note ? `, note: ${p.note.replace(/\s+/g, " ")}` : ""}`;
  });
  const wires = d.wires.map((w) => `- ${name(w.a.part)} [${w.a.pin} "${label(w.a.part, w.a.pin)}"] — ${name(w.b.part)} [${w.b.pin} "${label(w.b.part, w.b.pin)}"]`);
  const cables = d.cables.map((c) => `- ${name(c.a.part)} port ${c.a.port} — ${name(c.b.part)} port ${c.b.port}`);
  const warns = warningLines(d, lang);
  return [
    `Design "${d.name}"`,
    "Parts:",
    ...(parts.length ? parts : ["(none)"]),
    "Wires (part [pin id \"label\"]):",
    ...(wires.length ? wires : ["(none)"]),
    ...(cables.length ? ["Cables:", ...cables] : []),
    "Warnings:",
    ...(warns.length ? warns : ["(none)"]),
  ].join("\n");
}

function checksText(d: Design, lang: Lang): string {
  const all = runChecks(d, lang);
  const problems = all.filter((w) => w.severity === "problem").length;
  const lines = warningLines(d, lang);
  return lines.length ? `${problems} problem(s), ${all.length - problems} to finish:\n${lines.join("\n")}` : "No warnings: nothing wrong and nothing left to finish.";
}

export type ToolResult = { text: string; isError: boolean };
const RESULT_MAX = 24_000;
const ok = (text: string): ToolResult => ({ text: text.length > RESULT_MAX ? `${text.slice(0, RESULT_MAX)}\n(cut for length)` : text, isError: false });
const bad = (text: string): ToolResult => ({ text, isError: true });

const READ_ONLY = "This design is a shared, read-only copy: it can't be changed. Tell the maker to press \"Make my own copy\" first, and describe the change in words instead.";

const isBoard = (p: PlacedPart) => getPart(p.type)?.category === "Boards";

/** The board a tool call means: the one named (by id or name, any case), else the first. */
function boardOf(d: Design, raw: unknown): { board: PlacedPart } | { error: string } {
  const boards = d.parts.filter(isBoard);
  if (!boards.length) return { error: "The design has no board yet." };
  if (raw === undefined || raw === null || raw === "") return { board: boards[0]! };
  const want = String(raw).toLowerCase();
  const byId = boards.find((b) => b.id === raw);
  if (byId) return { board: byId };
  const named = boards.filter((b) => b.name.toLowerCase() === want);
  // Two boards with one name: guessing would wire or write code for the wrong one.
  if (named.length > 1) return { error: `More than one board is named "${String(raw)}": ${named.map((b) => `${b.name} (id ${b.id})`).join(", ")}. Say which, by id.` };
  const board = named[0];
  return board ? { board } : { error: `No board "${String(raw)}". The boards are: ${boards.map((b) => b.name).join(", ")}` };
}

/** "Part PinLabel", as printed. */
function endText(d: Design, ref: PinRef): string {
  const part = d.parts.find((p) => p.id === ref.part);
  const def = part && getPart(part.type);
  const label = (def && resolvePins(def, part.settings).find((x) => x.id === ref.pin)?.label) ?? ref.pin;
  return `${part?.name ?? ref.part} ${label}`;
}

const LEFT_WHY: Record<LeftPin["why"], string> = {
  check: "every place for it would raise a warning",
  "no-supply": "nothing in the design gives a voltage it takes",
  "load-supply": "it feeds motors or servos, so it needs a battery or supply that fits, and there is none",
  "no-driver": "it is a motor and no driver has a free channel for it",
  "no-pin": "the board has no free pin that can do what it needs",
  yours: "where it goes is the maker's choice",
};

const REFUSAL: Record<ConnectRefusal["reason"], string> = {
  "no-part": "there is no such part, or Vizio doesn't know its type",
  board: "it is a board: other parts are connected to it, not it to them",
  supply: "it is a battery or supply: what it feeds is the maker's choice; wire it with connect operations",
  cables: "everything it needs is a cable: use plug_cable",
  between: "it is a level shifter, which sits between two parts; which ones is the maker's choice",
  "no-board": "it has signal pins and the design has no board: add one first",
  "which-board": "the design has more than one board and the part is wired to none: name the board",
  done: "nothing is missing and no check names it",
};

function connectText(before: Design, partId: string, board: string | undefined): { text: string; design: Design | null; isError: boolean } {
  const part = before.parts.find((p) => p.id === partId)!;
  const r = planWithParts(before, partId, { board, lang: "en" });
  if (!r.ok) {
    const boards = r.boards?.length ? ` The boards are: ${r.boards.map((id) => before.parts.find((p) => p.id === id)?.name ?? id).join(", ")}.` : "";
    return { text: `Connect it for me did nothing for ${part.name}: ${REFUSAL[r.reason]}.${boards}`, design: null, isError: r.reason !== "done" };
  }
  const d = r.design;
  const lines: string[] = [];
  const boardName = r.board ? (d.parts.find((p) => p.id === r.board)?.name ?? r.board) : null;
  lines.push(`Connect it for me, ${part.name}${boardName ? ` to ${boardName}` : ""}:`);
  if (r.added.length) lines.push(`Parts added: ${r.added.map((id) => d.parts.find((p) => p.id === id)?.name ?? id).join(", ")}`);
  lines.push(r.wires.length ? `Wires made (${r.wires.length}):` : "No wires made.");
  for (const w of r.wires) lines.push(`- ${endText(d, w.from)} — ${endText(d, w.to)}${w.bridge ? " (joins a supply's ground to the board's)" : ""}`);
  for (const l of r.left)
    lines.push(`- left ${endText(d, { part: partId, pin: l.pin })} [${l.why}]: ${LEFT_WHY[l.why]}${l.turnedDown ? ` (it would raise: ${l.turnedDown.what})` : ""}`);
  if (r.optional.length) lines.push(`Optional pins not wired: ${r.optional.map((pin) => endText(d, { part: partId, pin })).join(", ")}`);
  lines.push(r.complete ? "The part is finished: no pin left and no warning names it." : `Still said about it: ${r.remaining.map((w) => w.what).join(" ") || "(nothing)"}`);
  const changed = r.wires.length > 0 || r.added.length > 0;
  return { text: lines.join("\n"), design: changed ? d : null, isError: false };
}

function programText(d: Design, board: PlacedPart): ToolResult {
  const name = (id: string) => d.parts.find((p) => p.id === id)?.name ?? id;
  const plan = programPlan(d, board.id, "en");
  if (!plan) return bad(`Vizio has no program for ${board.name}.`);
  const w = wordsFor(d, plan, "en");
  const pixel = pixelPinOf(plan.setup.language);
  const left = plan.left.map((l) => `- ${name(l.id)}: ${reasonText(l.reason, w, pixel)}`);
  const sp = starterProgram(d, board.id, "en");
  if (!sp) return bad([`Nothing wired to ${board.name} is something the starter program can use yet.`, ...(left.length ? ["Left out:", ...left] : [])].join("\n"));
  return ok([`${sp.filename} (${sp.language}) for ${board.name}:`, sp.code, ...(left.length ? ["Parts it leaves out, and why:", ...left] : [])].join("\n"));
}

/**
 * Runs tool calls against a draft the caller owns. `canEdit` false (a shared,
 * read-only design) refuses the tools that edit with the reason, so the model
 * says so instead of proposing what can't be applied.
 */
export function createExecutor(o: { getDraft(): Design; setDraft(d: Design): void; lang: Lang; canEdit: boolean }) {
  return function run(name: string, input: unknown): ToolResult {
    const args = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
    const d = o.getDraft();
    switch (name as ToolName) {
      case "search_parts":
        return ok(search(d, typeof args.query === "string" ? args.query : "", o.lang));
      case "get_part": {
        const def = typeof args.type === "string" ? getPart(args.type) : undefined;
        if (!def) return bad(`Unknown part type "${String(args.type)}". Use an id from search_parts.`);
        const s = settingsFor(def, args.settings);
        return "error" in s ? bad(s.error) : ok(partSheet(def, o.lang, s.settings, s.asked));
      }
      case "get_design":
        return ok(designText(d, o.lang));
      case "run_checks":
        return ok(checksText(d, o.lang));
      case "apply_edits": {
        if (!o.canEdit) return bad(READ_ONLY);
        const r = applyOps(d, args.ops);
        if (!r.ok) return bad(`Batch rejected, nothing applied:\n${r.errors.join("\n")}`);
        o.setDraft(r.design);
        const notes = r.notes.length ? `\n${r.notes.join("\n")}` : "";
        return ok(`Applied ${r.applied} operation(s) to the draft. The maker will preview or apply it.${notes}\nChecks now: ${checksText(r.design, o.lang)}`);
      }
      case "connect_for_me": {
        if (!o.canEdit) return bad(READ_ONLY);
        const found = resolvePart(d, args.part);
        if ("error" in found) return bad(found.error);
        let board: string | undefined;
        if (args.board !== undefined && args.board !== null && args.board !== "") {
          const b = boardOf(d, args.board);
          if ("error" in b) return bad(b.error);
          board = b.board.id;
        }
        const r = connectText(d, found.part.id, board);
        if (r.design) o.setDraft(r.design);
        return r.isError ? bad(r.text) : ok(r.design ? `${r.text}\nChecks now: ${checksText(r.design, o.lang)}` : r.text);
      }
      case "pin_setup_code": {
        const b = boardOf(d, args.board);
        if ("error" in b) return bad(`${b.error} There is no code to generate.`);
        const code = pinSetup(d, b.board.id, o.lang);
        return code ? ok(`${code.filename} (${code.language}) for ${b.board.name}:\n${code.code}`) : bad(`Vizio has no pin setup code for ${b.board.name}.`);
      }
      case "starter_program": {
        const b = boardOf(d, args.board);
        return "error" in b ? bad(`${b.error} There is no program to write.`) : programText(d, b.board);
      }
      case "read_skill": {
        const skill = SKILLS.find((s) => s.id === args.skill);
        return skill ? ok(`${skill.name}\n${skill.instructions}`) : bad(`Unknown skill "${String(args.skill)}". The skills are: ${skillCatalogue()}`);
      }
      default:
        return bad(`Unknown tool "${name}".`);
    }
  };
}

