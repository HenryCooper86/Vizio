// The tools the assistant's model may call (rulings R154). Every one reads
// Vizio's own data: the catalog's pins and figures, the draft design, the
// checks. None reaches the network, and the only one that changes anything
// changes the draft, which the maker then applies or discards.
//
// Tool results are text for the model, in English whatever the interface
// language (ids, labels and figures are the same in both); what the maker
// sees of a tool call is a status line from the panel's messages.

import { runChecks } from "../checks";
import type { Design } from "../design/types";
import { pinSetup } from "../export/pinSetup";
import type { Lang } from "../i18n/lang";
import { partText } from "../i18n/partText";
import { CATALOG, getPart, searchParts } from "../parts/catalog";
import { isCustomPartId } from "../parts/custom";
import { registeredCustomParts } from "../parts/customRegistry";
import { resolvePins, type Figure, type PartDef, type PinDef } from "../parts/types";
import { warningLines } from "./context";
import { OP_NAMES, applyOps } from "./ops";

export type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> };
export type ToolName = "search_parts" | "get_part" | "get_design" | "run_checks" | "apply_edits" | "pin_setup_code";

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const pinEnd = obj({ part: { type: "string" }, pin: { type: "string" } }, ["part", "pin"]);
const portEnd = obj({ part: { type: "string" }, port: { type: "string" } }, ["part", "port"]);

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
      "Everything Vizio knows about one part type: every pin (its id, printed label, what it is, voltages and currents from the datasheet), its settings, and its cable ports. Call this before wiring a part you have not looked up in this conversation; never wire from memory of a board's pinout.",
    input_schema: obj({ type: { type: "string", description: "A part type id from search_parts or get_design, e.g. \"hc-sr04\"." } }, ["type"]),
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
      "Changes the draft design with a batch of operations, all or nothing: if any operation is wrong, none is applied and you get one error per bad operation. The maker sees the result as a proposal and chooses to apply or discard it; nothing reaches their design until they apply it.",
      "Operations (the `op` field picks one):",
      '- add_part { type, ref?, name?, near? }: place a part. `ref` is a name you choose so later operations in this batch can refer to it; `near` is a part to place it beside.',
      "- remove_part { part }: remove a part with its wires and cables.",
      "- rename_part { part, name }",
      "- set_setting { part, setting, value }: a part's setting, as get_part lists them.",
      "- set_note { part, note }: the maker's note on a part (empty clears it).",
      "- connect { from: { part, pin }, to: { part, pin } }: add a wire between two pins.",
      "- disconnect { from: { part, pin }, to: { part, pin } }: remove the wire between two pins.",
      "- plug_cable { from: { part, port }, to: { part, port } }: plug a cable between two ports (cameras, power sockets, bus servos).",
      "- unplug_cable { part, port }",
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
              port: { type: "string" },
              from: { anyOf: [pinEnd, portEnd] },
              to: { anyOf: [pinEnd, portEnd] },
            },
            required: ["op"],
          },
        },
      },
      ["ops"],
    ),
  },
  {
    name: "pin_setup_code",
    description:
      "The starter code Vizio generates for a board in the draft design from its wiring (Arduino C++ for the Arduino and ESP32 boards, MicroPython for the Pico 2, Python for the Raspberry Pi and RDK boards): the pin numbers and setup lines for every wired part. Use it as the base for any code you write, so pin numbers come from the design and not from memory.",
    input_schema: obj({ board: { type: "string", description: "The board's name or id in the design. Leave out when the design has one board." } }),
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

function partSheet(def: PartDef, lang: Lang): string {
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
    lines.push("Pins below are for the default settings; some settings change them.");
  }
  if (def.ports?.length) {
    lines.push("Ports (take cables):");
    for (const p of def.ports) lines.push(`- ${p.id} = "${p.label}": ${p.type}${p.required ? "; must be plugged" : ""}`);
  }
  if (def.channelMaxMa) lines.push(`Each motor channel is rated for ${fig(def.channelMaxMa, "mA")}.`);
  lines.push("Pins:");
  for (const p of resolvePins(def, {})) lines.push(pinLine(p));
  if (def.ties?.length) lines.push(`Joined inside the part: ${def.ties.map((t) => t.join("=")).join("; ")}`);
  return lines.filter(Boolean).join("\n");
}

const allParts = (): PartDef[] => [...CATALOG, ...registeredCustomParts()];

function search(query: string, lang: Lang): string {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return "Give a query.";
  const catalog = new Set([...searchParts(query, lang), ...searchParts(query, "en")]);
  const hay = (p: PartDef) => `${p.id} ${p.name} ${p.category} ${p.description} ${p.keywords.join(" ")}`.toLowerCase();
  // Every word first; then any word, so "ultrasonic distance" still finds the HC-SR04.
  const every = allParts().filter((p) => catalog.has(p) || words.every((w) => hay(p).includes(w)));
  const any = allParts().filter((p) => !every.includes(p) && words.some((w) => hay(p).includes(w)));
  const hits = [...every, ...any].slice(0, 15);
  if (!hits.length) return `No part matches "${query}". Vizio's catalog is small: try one plainer word (motor, servo, sensor, driver, battery, display), or tell the maker the part isn't in Vizio and that they can make their own part from the library.`;
  return hits.map((p) => `- ${p.id}: ${p.name} [${p.category}]${isCustomPartId(p.id) ? " (the maker's own part)" : ""} — ${p.description.slice(0, 140)}`).join("\n");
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

/**
 * Runs tool calls against a draft the caller owns. `canEdit` false (a shared,
 * read-only design) refuses apply_edits with the reason, so the model says
 * so instead of proposing what can't be applied.
 */
export function createExecutor(o: { getDraft(): Design; setDraft(d: Design): void; lang: Lang; canEdit: boolean }) {
  return function run(name: string, input: unknown): ToolResult {
    const args = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
    const d = o.getDraft();
    switch (name as ToolName) {
      case "search_parts":
        return ok(search(typeof args.query === "string" ? args.query : "", o.lang));
      case "get_part": {
        const def = typeof args.type === "string" ? getPart(args.type) : undefined;
        return def ? ok(partSheet(def, o.lang)) : bad(`Unknown part type "${String(args.type)}". Use an id from search_parts.`);
      }
      case "get_design":
        return ok(designText(d, o.lang));
      case "run_checks":
        return ok(checksText(d, o.lang));
      case "apply_edits": {
        if (!o.canEdit) return bad("This design is a shared, read-only copy: it can't be changed. Tell the maker to press \"Make my own copy\" first, and describe the change in words instead.");
        const r = applyOps(d, args.ops);
        if (!r.ok) return bad(`Batch rejected, nothing applied:\n${r.errors.join("\n")}`);
        o.setDraft(r.design);
        return ok(`Applied ${r.applied} operation(s) to the draft. The maker will be asked to apply or discard it.\nChecks now: ${checksText(r.design, o.lang)}`);
      }
      case "pin_setup_code": {
        const boards = d.parts.filter((p) => getPart(p.type)?.category === "Boards");
        if (!boards.length) return bad("The design has no board yet, so there is no code to generate.");
        const want = typeof args.board === "string" ? args.board.toLowerCase() : "";
        const board = want ? boards.find((b) => b.id === args.board || b.name.toLowerCase() === want) : boards[0];
        if (!board) return bad(`No board "${String(args.board)}". The boards are: ${boards.map((b) => b.name).join(", ")}`);
        const code = pinSetup(d, board.id, o.lang);
        return code ? ok(`${code.filename} (${code.language}) for ${board.name}:\n${code.code}`) : bad(`Vizio has no pin setup code for ${board.name}.`);
      }
      default:
        return bad(`Unknown tool "${name}".`);
    }
  };
}
