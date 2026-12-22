// The user guide's words (guide.html, src/guide/), in both languages. The
// names of controls are read from the app's own message modules, so the guide
// always names a button as the app labels it; part names and pin labels come
// from the catalog. Lists that the app already holds (parts, examples,
// tutorials, the Export menu's items, the twelve rules' ids) are generated in
// src/guide/reference.tsx; only their descriptions are here.
//
// Light markup, turned into elements by src/guide/Rich.tsx: [[name]] is the
// name of a control or a message as the app shows it, {{key}} a key to press.

import type { RuleId } from "../checks/types";
import type { RuleKind, SectionId, ToolId } from "../guide/ids";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { WireType } from "../tables/pinTable";
import { FIRST_WIRING } from "../tutorial/defs";
import { PANEL } from "./assistant";
import { ASSISTANT_PANEL } from "./assistantPanel";
import { article, joinList } from "./checks/shared";
import { CHALLENGE_LEAD } from "./challengesLead";
import { CONNECT } from "./connect";
import { AUTOPLAY } from "./autoplay";
import { BENCH } from "./bench";
import { CONSOLE } from "./console";
import { CUSTOM_PARTS } from "./customParts";
import { FEEDBACK } from "./feedback";
import { listZh, type Lang } from "./lang";
import { pinLabelText } from "./partText";
import { PICTURE } from "./picture";
import { SERIAL } from "./serial";
import { STAGE } from "./stage";
import { tutorialListText } from "./tutorial";
import { UI, type UiMessages } from "./ui";
import { WIRING } from "./wiring";
import { WOKWI } from "./wokwi";

export type GuideRow = { term: string; text: string };
export type GuideStep = { title: string; text: string };
/** `keys`: the ways to do it, each a key or a combination pressed together. */
export type GuideShortcut = { keys: string[][]; text: string };
export type GuideQuestion = { q: string; a: string };
export type ExportItem = Exclude<keyof UiMessages["exportMenu"], "export">;

export interface GuideMessages {
  /** The page's title in the browser tab. */
  docTitle: string;
  userGuide: string;
  openEditor: string;
  /** The language button: named in the language it switches to. */
  langSwitch: string;
  skip: string;
  onThisPage: string;
  /** The section list's accessible name. */
  navLabel: string;
  backToTop: string;
  /** The link to the parts reference (parts.html), in the header and the footer. */
  partsRef: string;
  title: string;
  lede: string;
  intro: string;
  sections: Record<SectionId, string>;
  start: { intro: string; rows: GuideRow[] };
  firstWiring: { intro: string; steps: GuideStep[]; tipTitle: string; tip: string };
  areas: { intro: string; topBar: string; selectionCard: string; text: Record<"topBar" | "library" | "diagram" | "warnings" | "card" | "panel", string> };
  toolbar: { intro: string; narrow: string; tools: Record<ToolId, string> };
  parts: {
    intro: string[];
    all(n: number): string;
    count(n: number): string;
    refIntro: string;
    refLink: string;
    refEnd: string;
    /** The maker's own parts (rulings R151): after the catalog's list. */
    ownTitle: string;
    own: string[];
  };
  wire: {
    pinsTitle: string;
    pins: string;
    typesIntro: string;
    types: Record<WireType, string>;
    portsTitle: string;
    ports: string;
    moveTitle: string;
    move: string;
    flowTitle: string;
    flow: string;
    zoomTitle: string;
    zoom: string;
  };
  warnings: {
    intro: string;
    problem: string;
    problemText: string;
    todoText: string;
    paras: string[];
    glowTitle: string;
    glow: string;
    rulesTitle: string;
    rulesIntro: string;
    kind: Record<RuleKind, string>;
    rules: Record<RuleId, { name: string; what: string }>;
  };
  tables: { intro: string; pinTable: string; partsList: string; power: string };
  console: {
    intro: string;
    rows: GuideRow[];
    labTitle: string;
    lab: string;
  };
  examples: { examplesTitle: string; examplesIntro: string; tutorialsTitle: string; tutorialsIntro: string };
  save: {
    saving: string;
    savingText: string;
    designsText: string;
    shareText: string;
    exportIntro: string;
    exportItems: Record<ExportItem, string>;
  };
  assistant: { intro: string; rows: GuideRow[]; note: string };
  /** The view modes (rulings R174): the presentation view, the recorder and full screen. */
  present: { intro: string; rows: GuideRow[]; note: string };
  appearance: { paras: string[] };
  keyboard: { intro: string; shortcuts: GuideShortcut[] };
  questions: GuideQuestion[];
}

const b = (name: string) => `[[${name}]]`;
const k = (key: string) => `{{${key}}}`;

// The first tutorial's parts and pins, as the tutorial names them.
const fw = FIRST_WIRING.parts;
const partName = (key: string) => getPart(fw[key])?.name ?? fw[key];
function pinOf(key: string, pin: string, lang: Lang): string {
  const def = getPart(fw[key]);
  const found = def && resolvePins(def, defaultSettings(def)).find((p) => p.id === pin);
  return pinLabelText(lang, found?.label ?? pin);
}
const board = partName("board");
const sensor = partName("sensor");
const pins = (lang: Lang) => ({
  vcc: pinOf("sensor", "vcc", lang),
  trig: pinOf("sensor", "trig", lang),
  echo: pinOf("sensor", "echo", lang),
  gnd: pinOf("sensor", "gnd", lang),
  v5: pinOf("board", "5v", lang),
  d9: pinOf("board", "d9", lang),
  d10: pinOf("board", "d10", lang),
});

const u = UI.en;
const c = CONSOLE.en;
const se = STAGE.en;
const o = CUSTOM_PARTS.en;
const a = PANEL.en;
const ap = ASSISTANT_PANEL.en;
const p = pins("en");
const firstTitle = tutorialListText("en", "first-wiring").title;
const codeNames = u.pinSetupDialog.languageNames;

const en: GuideMessages = {
  docTitle: "How to use Vizio",
  userGuide: "User guide",
  openEditor: "Open editor",
  langSwitch: "中文",
  skip: "Skip to the guide",
  onThisPage: "On this page",
  navLabel: "Guide sections",
  backToTop: "Back to top",
  partsRef: "Parts reference",
  title: "How to use Vizio",
  lede: "Plan a robot's wiring before you build it. Place real boards and parts, wire their real pins, and Vizio tells you what's wrong as you go.",
  intro: "No account and nothing to install. Start with one board and one part, then add the rest.",
  sections: {
    "start-here": "Start here",
    "first-wiring": "Your first wiring",
    "find-your-way": "Find your way around",
    toolbar: "Top bar reference",
    parts: "Parts",
    "wire-it": "Wire it",
    warnings: "Read the warnings",
    tables: "Tables and power",
    console: "Console",
    "examples-tutorials": "Examples and tutorials",
    "save-share-export": "Save, share and export",
    "present-record": "Present and record",
    assistant: "The assistant",
    appearance: "Appearance and language",
    keyboard: "Keyboard shortcuts",
    questions: "Common questions",
  },
  start: {
    intro: "Vizio is for hobby robot makers. It knows the real pins of each board and part, so its warnings, pin table and parts list match what's on your bench.",
    rows: [
      { term: "What you need", text: "A web browser on a computer, tablet or phone. There is no account." },
      { term: "Where designs live", text: "Designs are saved in this browser on this device as you work. Nothing is uploaded unless you use the assistant." },
      { term: "Share links", text: "A share link carries the whole design inside the link itself. Whoever opens it sees it read-only and can make their own copy." },
      { term: "Your first visit", text: `Vizio opens an example car and offers a short tutorial. [[${u.tutorial.noThanks}]] keeps the car to look around.` },
    ],
  },
  firstWiring: {
    intro: `These are the steps of the first tutorial, ${b(firstTitle)}: ${article(board)} and ${article(sensor)}.`,
    steps: [
      { title: "Start a design", text: `Your first visit opens an example. For an empty design, press ${b(u.topBar.designs)}, then ${b(u.designs.newDesign)}. A new design shows a start panel with three buttons: ${b(u.start.board)}, ${b(u.start.example)} and ${b(u.start.tutorial)}.` },
      { title: "Add the board", text: `Find the ${board} in the parts library on the left and click it. Type in the search box to find a part by name. On a phone, press ${b(u.topBar.parts)} first.` },
      { title: "Add the sensor", text: `Add the ${sensor} the same way. It measures distance with sound.` },
      {
        title: "Wire the power",
        text: `Drag from the sensor's ${p.vcc} pin to the board's ${p.v5} pin. On a phone, tap ${p.vcc}, then ${p.v5}. With a keyboard, focus a pin, press ${k("Enter")}, then do the same on the other pin.`,
      },
      { title: "Wire the signals", text: `Wire ${p.trig} to ${p.d9} and ${p.echo} to ${p.d10}.` },
      {
        title: "Read the warning",
        text: `The badge at the top left of the diagram says ${b(u.warnings.badge(0, 1))}. Press it: the sensor's ${p.gnd} isn't wired yet. Every warning says what's wrong, why, and how to fix it.`,
      },
      {
        title: "Fix it",
        text: `Wire the sensor's ${p.gnd} to a GND pin on the board. The badge says ${b(u.warnings.badge(0, 0))}, and both parts glow: they are ready.`,
      },
      { title: "Follow the pin table", text: `The ${b(u.panel.pinTable)} tab under the diagram lists every wire, to follow at the bench.` },
    ],
    tipTitle: "Prefer to be guided?",
    tip: `Press ${b(u.topBar.tutorial)}, the question mark in the top bar, and choose ${b(firstTitle)}. The tutorial checks each step as you go.`,
  },
  areas: {
    intro: "The editor has six areas.",
    topBar: "Top bar",
    selectionCard: "Selection card",
    text: {
      topBar: `Undo and redo, zoom, your designs, examples, sharing, the console, the assistant, tutorials, theme, language and ${b(u.exportMenu.export)}.`,
      library: `Every part, grouped by kind. Click a part to add it, or search by name. On a phone, ${b(u.topBar.parts)} opens it. In a wide window, the button at the right of its title hides it to give the diagram the room, and ${b(u.topBar.parts)} in the top bar brings it back.`,
      diagram: "Your parts and wires. Drag a part to move it, drag empty space to pan, and scroll or pinch to zoom.",
      warnings: "The badge at the top left of the diagram counts problems and things to finish. Press it for the list.",
      card: `Select a part, pin, wire or cable to see its card at the top right of the diagram, or along the bottom on a phone. A part's card has its name, settings and wires, with ${b(u.card.duplicate)} and ${b(u.card.delete)}.`,
      panel: `Tabs for the ${b(u.panel.pinTable)}, ${b(u.panel.partsList)} and ${b(u.panel.power)}, and ${b(c.title)} and ${b(u.panel.sim3d)} once a board is placed. Drag the handle at its top to resize it; the arrow at the right of the tabs folds it away.`,
    },
  },
  toolbar: {
    intro: "The top bar's buttons, left to right. Hover over a button to see its name. A button that is switched on is tinted.",
    narrow: `In a window under 760 pixels wide, ${b(u.topBar.showFlow)} and the buttons from ${b(u.topBar.designs)} to the language move into ${b(u.topBar.more)}, and you zoom by pinching. On a phone, ${b(u.topBar.redo)} moves there too.`,
    tools: {
      undo: "Take back the last change.",
      redo: "Put back a change you took back.",
      zoomOut: "Zoom out of the diagram.",
      zoomLevel: "Shows the zoom. Press it to go back to 100%.",
      zoomIn: "Zoom in.",
      showFlow: "Moving dashes show which way power and one-way signals run.",
      fit: "Fit the whole design in view.",
      designs: "Your designs on this device: open, rename or delete one, start a new one, or import a backup.",
      examples: "Ready-made projects to open as your own copy.",
      share: "Copy a read-only link that holds the whole design.",
      console: "Simulate the board and the parts wired to it.",
      assistant: "Ask an AI about your design, with your own key.",
      tutorial: "Choose a hands-on tutorial.",
      theme: "Light, dark, or match your system. Each press moves to the next.",
      language: "Switch between English and Simplified Chinese.",
      export: "Download the parts list, pin table, diagram, a printable summary, a backup, or code for your board: the pin setup, or a starter program that tries each part.",
      parts: "On a phone: open the parts library.",
      more: "In a narrow window: the buttons that don't fit.",
    },
  },
  parts: {
    intro: [
      "Select a part on the diagram to open its card. The card describes the part, holds its settings and lists its wires.",
      "Settings are choices the real part has, such as how a board is powered or whether a jumper is fitted. Changing one changes the part's pins and what Vizio checks.",
      "Every voltage and current figure comes from the part's datasheet. A figure that is only an estimate is marked as one.",
    ],
    all: (n) => `All ${n} parts, in the library's order.`,
    count: (n) => `${n} ${n === 1 ? "part" : "parts"}`,
    refIntro: "A part's name opens its pins, figures and datasheet links in the",
    refLink: "Parts reference",
    refEnd: ".",
    ownTitle: "Your own parts",
    own: [
      `For a module Vizio doesn't have, press ${b(o.library.make)} at the end of the parts library. Give it a name and list its pins in the order they are printed: for each, its label and what kind of pin it is (ground, power in, power out, signal in, signal out or motor terminal), with the voltages and currents you know. A figure you leave blank isn't checked; Vizio never fills one in.`,
      `The part is saved on this device and listed under ${b(o.library.group)}. Place it and wire it like any other: the warnings, pin table, parts list and exports use your figures, and its card says they were entered by hand, not taken from a datasheet. To change it, press its pencil in the library or ${b(o.card.edit)} on its card; the open design takes the new version.`,
      "Each design that uses your part carries its own copy, so a share link or a JSON backup opens on any device, and deleting the part from your library leaves your designs as they are. The console doesn't simulate your own parts, and Vizio Lab doesn't run a design that has one yet.",
    ],
  },
  wire: {
    pinsTitle: "Pins and wires",
    pins: `Drag from one pin to another to add a wire. On a touch screen, tap one pin, then the other; a strip at the top names the first pin until you tap the second. With a keyboard, press ${k("Enter")} or ${k("Space")} on a pin, then on the other. ${k("Esc")} cancels a wire you started.`,
    typesIntro: "Vizio gives each wire a type from the pins it joins. Its colour and its dash pattern both show the type.",
    types: {
      power: "Carries a supply: from a battery, a regulator or a board's power pin.",
      ground: "Joins grounds.",
      signal: "Data and control: every other wire.",
    },
    portsTitle: "Ports and cables",
    ports: `Some parts have ports: sockets such as USB-C or a camera connector. Drag from one port to another to add a cable. ${u.diagram.mixed} A cable's card names the cable, and a warning says when its plugs don't fit.`,
    moveTitle: "Move, select and delete",
    move: `Drag a part to move it. Click a part, pin, wire or cable to select it. On a touch screen, one finger pans, and moves a part once it is selected. ${k("Delete")} or ${k("Backspace")} deletes the selected part, wire or cable, and so does ${b(u.card.delete)} on its card. Deleting a part deletes its wires and cables too. ${b(u.topBar.undo)} brings anything back.`,
    flowTitle: u.topBar.showFlow,
    flow: `${b(u.topBar.showFlow)} animates which way power and one-way signals run along the wires. A wire whose direction Vizio can't be sure of stays still. While the console runs, its live wires take over: only a wave or a motor's current moves, a stopped motor's wires are drawn Off, and supply and ground stay still. Zoomed far out, or with many moving wires, nothing moves. If your system asks for reduced motion, a still arrow shows the direction instead.`,
    zoomTitle: "Zoom and pan",
    zoom: `Scroll or pinch to zoom, or use the zoom buttons. ${b(u.topBar.fit)} shows the whole design. Drag empty space to pan.`,
  },
  warnings: {
    intro: "Vizio checks the design as you work. The badge counts two kinds of warning.",
    problem: "Problem",
    problemText: "Something that won't work or could damage a part, such as 5 V on a 3.3 V pin.",
    todoText: "Something not done yet, such as a part whose ground isn't wired.",
    paras: [
      `Each warning says what's wrong, why, and how to fix it. Press one to point at the parts and wires it means. Its ${b(u.warnings.learnMore)} link opens that check in the table below.`,
      "One mistake gives one warning, so a single wrong wire doesn't fill the list.",
      `Warnings never stop you editing. ${u.warnings.footer}`,
    ],
    glowTitle: "The ready glow",
    glow: `A part that is wired, powered and has nothing left to fix glows on the diagram, and its card says ${b(u.card.ready)} While the console runs, a motor's or a LiDAR's icon turns as fast as it does, and only while it does. If your system asks for reduced motion, nothing moves.`,
    rulesTitle: "The twelve checks",
    rulesIntro: "Every warning comes from one of these checks.",
    kind: { problem: "Problem", todo: u.warnings.toFinish, both: `Problem or ${u.warnings.toFinish.toLowerCase()}` },
    rules: {
      "motor-on-pin": { name: "Motor on a pin", what: "A motor wired straight to a board pin or to a board's own supply pin, or a driver's motor output wired to a signal pin, to ground, to a supply or to its channel's other output. A motor needs a driver." },
      "voltage-mismatch": { name: "Signal voltage", what: "A signal too high for the pin it reaches, such as 5 V into a 3.3 V pin, or a high too low for an input to read as high." },
      "power-wrong-place": { name: "Power in the wrong place", what: "A supply wired to ground (a short), to a signal pin, to a power pin it is too high or too low for, or to another supply at a different voltage; a DC motor on far more volts than it is rated for; or an ESP32 board powered two ways at once." },
      "too-much-current": { name: "Too much current", what: "Parts drawing more current than their supply can give, a battery too weak for everything it feeds in normal running, or motors sharing a driver channel that can't give enough for them all." },
      "missing-ground": { name: "Missing ground", what: "Two parts joined by a signal wire, or one powering the other, whose grounds aren't joined." },
      "outputs-fighting": { name: "Outputs fighting", what: "Two part outputs wired together, or two I²C parts on one bus that answer at the same address, or SPI parts on one bus that are selected at the same time." },
      unfinished: { name: "Unfinished part", what: "A part still missing a pin it needs, a part that needs power and has none, or a battery with only its + wired." },
      "pin-capability": { name: "Wrong kind of pin", what: "A board pin that can't do what the part needs, such as PWM for a servo, the board's fixed I²C pins, or an output from an input-only pin; a pin the board keeps for itself; or a button input left floating." },
      "plug-fit": { name: "Plug doesn't fit", what: "A cable between ports that don't take the same plug, between two power inputs, or to an accessory made for other boards." },
      "short-runtime": { name: "Short battery life", what: "A battery that lasts under half an hour at the design's typical draw." },
      "switch-same-side": { name: "Switch wired on one side", what: "A push button wired only on legs that are joined inside it, so pressing it changes nothing." },
      "switch-short": { name: "Switch would short", what: "A switch that would join a supply to ground, or two supplies at different voltages, when it is pressed or switched." },
    },
  },
  tables: {
    intro: "The bottom panel's tabs turn the diagram into lists.",
    pinTable: `Every wire, pin to pin, with its type: the list to follow at the bench. Under it, ${b(u.pinTable.freePins)} names each board's unused pins. Select a row to select its wire on the diagram.`,
    partsList: `Each part, how many, an approximate price and a link to buy it. Switch the prices between ${b(u.partsList.usd)} and ${b(u.partsList.cny)}, and the buy links between ${b(u.partsList.jd)} and ${b(u.partsList.taobao)}. Type over a price to change it for this design; ${b(u.partsList.reset)} puts it back.`,
    power: "One block per supply: each load's typical and peak current, what the supply can give, and how long a battery lasts. A star marks an estimate.",
  },
  console: {
    intro: `Once a board is placed, the bottom panel has a ${b(c.title)} tab, and the ${b(u.topBar.console)} button in the top bar opens it. It runs a simulated board with the parts wired to it, and plays the design's starter program by itself, typing each line for you, so the parts move and the sensors are read. Type anything, or press ${b(AUTOPLAY.en.stop)}, to take over.`,
    rows: [
      { term: c.devices, text: "The list beside the console says whether each wired part is simulated, and why not. Only ready parts are simulated." },
      { term: "Knobs", text: `Set what a part senses, such as ${b(c.knob.distance)}, ${b(c.knob.temperature)} or ${b(c.knob.pressed)}, and watch the code react.` },
      { term: "Arduino and ESP32 boards", text: "A Serial Monitor runs a sketch for the parts you wired. Type help to see its commands." },
      {
        term: "Raspberry Pi Pico 2 and Pico W",
        text: `A MicroPython prompt. ${b(c.real)} runs the real MicroPython in your browser, with a ${b(c.program)} box for longer code; ${b(c.scripted)} is a lighter stand-in.`,
      },
      { term: "Raspberry Pi 5, Pi 4 and RDK boards", text: "A Python prompt, with gpiozero on the Pi 5 and the Pi 4 and Hobot.GPIO on the RDK boards." },
      { term: c.showCode, text: "In the scripted console: shows the program the simulated board runs." },
      {
        term: u.panel.sim3d,
        text: `The tab beside the console. Give STS3215 bus servos the bus IDs 1 to 6 and it shows them as a robot arm, the SO-ARM100, moving as the console turns them, with MuJoCo physics and a cube to push. It is an illustration of what your code does, not a measurement of your arm. Without an arm it opens on the ${b(BENCH.en.scenes.bench)}: your parts in 3D on a desk, their screens showing what the console's program writes, their LEDs lit, and their buttons, switches, knobs and joysticks working under the pointer (or Space and Page Up/Down for the picked part). ${b(u.panel.larger)} gives it the panel's full height.`,
      },
    ],
    labTitle: "Vizio Lab",
    lab: `Vizio Lab runs the board in Docker on your own computer, with a real terminal: Linux for the Pi 5, the Pi 4 and the RDK boards, Arduino's tools for the Uno, the Nano, the Mega 2560 and the three ESP32 boards, and MicroPython for the Pico 2 and the Pico W. Switch the console to ${b(c.lab.lab)} and it shows the command that starts it.`,
  },
  examples: {
    examplesTitle: u.topBar.examples,
    examplesIntro: `Ready-made projects, each fully wired with no warnings. Press ${b(u.topBar.examples)} in the top bar. Opening one makes your own copy to change.`,
    tutorialsTitle: u.tutorials.title,
    tutorialsIntro: `Press ${b(u.topBar.tutorial)}, the question mark in the top bar, and choose one. Each checks your wiring step by step. Tutorials aren't available on a shared link.`,
  },
  save: {
    saving: "Saving",
    savingText: `Vizio saves as you work, in this browser on this device; the top bar says ${b(u.topBar.saved)}. Another browser or device doesn't see it.`,
    designsText: `Your designs on this device. Open, rename or delete one, start a ${b(u.designs.newDesign)}, or ${b(u.designs.importJson)} from a backup.`,
    shareText: `Copies a link that holds the whole design; no server keeps a copy. The link opens read-only, and ${b(u.banner.makeCopy)} lets the viewer change it. Changes you make later don't reach a link you've already sent.`,
    exportIntro: "The Export menu works on a shared design too. Files are written in the language you chose, and diagrams are always drawn in the light theme.",
    exportItems: {
      partsList: "A spreadsheet of the parts, how many of each, prices and buy links.",
      pinTable: "A spreadsheet of every wire.",
      diagramPng: "A picture of the diagram.",
      diagramSvg: "The diagram as a drawing that stays sharp at any size.",
      kicad: "The design as a KiCad schematic, for KiCad 8 or later: a box for each part with its pins named as printed on it, joined by net labels exactly as Vizio's nets join them. The pin numbers are Vizio's own pin names, not footprint pads, so when you give a part a footprint, check each pin against its datasheet.",
      summary: "A page to print: the diagram, the pin table, free pins, the parts list and the warnings.",
      backup: `The whole design as a file. ${b(u.designs.importJson)} in ${b(u.topBar.designs)} opens it again, on any device.`,
      embed: "A line of HTML for a blog post or a lesson page. It shows the design there as a picture that can't be changed, with what the checks say and a link that opens it in Vizio. Like a share link, it holds the whole design.",
      pinSetup: `Starter code that sets up the board's pins, in ${joinList([codeNames.arduino, codeNames.micropython, codeNames.gpiozero, codeNames.hobot], "or")}.`,
      credit: "A switch, on by default and remembered on this device. While it is on, the PNG and SVG diagrams end in the design's name, a line saying they were made with Vizio, and a QR code that opens the design read-only. A design too big for a code that scans gets no code.",
    },
  },
  assistant: {
    intro: `${b(u.topBar.assistant)} (or the A key) opens a card that floats over the workspace; drag it by its header, or fold it to the header. Describe a robot and it builds it; ask for a change or a fix and it makes it. It reads the parts, wiring, warnings and power budget, and works on a draft: with ${b(ap.previewSwitch)} on (as it is each time the page opens) you see the draft before and after, what would change and the warnings before and after, and nothing reaches your design until you press ${b(ap.apply)}. Every reply is a single undo step: ${b(ap.undoThis)} or Undo takes it back.`,
    rows: [
      { term: "Your own key", text: "Choose a provider and paste a key from it. Vizio has no key and no server of its own. Test connection says whether the model can call tools; one that can't answers in one plan (single-shot)." },
      { term: "Where it goes", text: "Your design, your messages and the text of any documents you attach go from your browser straight to that provider, with your key. The key goes nowhere else." },
      { term: a.remember, text: `Off by default: the key lasts only while the page is open. When on, it is stored in this browser until you press ${b(a.forgetKey)}.` },
      { term: u.warnings.fixWith, text: `On a warning's row: the assistant fixes that warning, and the draft is always shown first with what the fix did. ${b(u.warnings.ask)} asks about it instead.` },
      { term: ap.conversations, text: "Each conversation is saved in this browser with the design it was about, and can be searched, reopened or deleted. Opening another design starts a new one." },
    ],
    note: "Everything else in Vizio works without the assistant. The assistant can be wrong; Vizio's own warnings come from the parts' datasheets. The price on the usage line is an estimate; your provider's bill is the real figure.",
  },
  present: {
    intro: `Three buttons beside the zoom controls, above the diagram, are for showing your design to other people. In a window under 760 pixels wide they are under ${b(u.topBar.more)}.`,
    rows: [
      {
        term: se.present.start,
        text: `Shows the diagram alone, full screen where the browser allows it. The design can't be changed while it shows. The bar at the bottom goes through the parts one at a time, each with its card; it fades when the mouse rests and comes back when it moves. ${k("Esc")} or ${b(se.present.exit)} ends it.`,
      },
      {
        term: se.present.pointer,
        text: "In the presentation's bar: a bright dot under the mouse and a ring at each click, so people watching can follow it.",
      },
      {
        term: se.present.copyLink,
        text: "In the presentation's bar: copies a share link that opens the design straight in the presentation view. Like any share link, it is read-only for whoever opens it.",
      },
      {
        term: se.record.start,
        text: `Records this tab as a video. Your browser asks what to share; choose this tab. You can add your microphone, and start in the presentation view. While it records, the button is a clock; press it to stop, then save the video or share it. The video is made in your browser and nothing is uploaded. A recording stops by itself after 30 minutes.`,
      },
      {
        term: se.fullscreen.enter,
        text: `Fills the screen with Vizio. Press the button again, or ${k("Esc")}, to leave.`,
      },
    ],
    note: `${b(se.record.start)} and ${b(se.fullscreen.enter)} show only where the browser can do them. A phone's browser can't record its own tab.`,
  },
  appearance: {
    paras: [
      `The theme button in the top bar moves through ${b(u.topBar.themeChoices.light)}, ${b(u.topBar.themeChoices.dark)} and ${b(u.topBar.themeChoices.system)}; its icon shows the current one. In a narrow window the three are under ${b(u.topBar.more)}.`,
      "The language button switches between English and Simplified Chinese. It is named in the language it switches to. Part names and pin labels stay as printed on the part, and names you type stay as you typed them.",
      "Both choices are remembered in this browser. The buttons at the top of this guide change the same ones.",
    ],
  },
  keyboard: {
    intro: "Shortcuts don't act while you type in a field. On a Mac, ⌘ Z and Shift ⌘ Z work too.",
    shortcuts: [
      { keys: [["Ctrl", "Z"]], text: "Undo." },
      { keys: [["Shift", "Ctrl", "Z"], ["Ctrl", "Y"]], text: "Redo." },
      { keys: [["Delete"], ["Backspace"]], text: "Delete the selected part, wire or cable." },
      { keys: [["Esc"]], text: "Cancel a wire or cable you started, or a drag. Close a menu, the warnings list or the parts drawer." },
      { keys: [["Tab"]], text: "Move between parts, pins, ports and controls. Each part's pins are one stop." },
      { keys: [["Enter"], ["Space"]], text: "On a pin or port: start a wire or cable; on another, finish it. On a part's name: select the part and go to its card." },
      { keys: [["←"], ["→"], ["↑"], ["↓"], ["Home"], ["End"]], text: "On a pin: move between that part's pins." },
      { keys: [["↑"], ["↓"], ["Home"], ["End"]], text: "In the Export or More menu: move through the items." },
      { keys: [["←"], ["→"], ["Home"], ["End"]], text: `On the bottom panel's tabs: move between them. ${k("Enter")} or ${k("Space")} opens one.` },
      { keys: [["↑"], ["↓"]], text: "On the bottom panel's handle: make the panel taller or shorter. Double-click the handle for its tallest, and again to go back." },
      { keys: [["Enter"], ["Esc"]], text: `In a name field: ${k("Enter")} keeps the new name, ${k("Esc")} puts the old one back.` },
      { keys: [["Enter"], ["↑"], ["↓"]], text: `In the console: ${k("Enter")} runs a line, ${k("↑")} and ${k("↓")} recall earlier lines.` },
      { keys: [["←"], ["→"], ["Page Up"], ["Page Down"], ["Home"], ["End"]], text: `In the presentation view: the previous or next part (a clicker's buttons work too), the whole design, the last part. ${k("Esc")} ends the presentation.` },
    ],
  },
  questions: [
    {
      q: "Is my design uploaded?",
      a: "No. Designs stay in this browser on this device. A design leaves it only when you share a link, which carries the design inside it, or ask the assistant, which sends it to the provider you chose.",
    },
    {
      q: "How do I move a design to another device?",
      a: `Export a ${b(u.exportMenu.backup)} and open it there with ${b(u.designs.importJson)} in ${b(u.topBar.designs)}. Or open a share link there and press ${b(u.banner.makeCopy)}.`,
    },
    {
      q: "Why doesn't a part glow?",
      a: "A part glows when it is wired, has power, and no problem or unfinished warning names it. Open the warnings badge: what's left tells you what to do.",
    },
    {
      q: "Can I add my own part?",
      a: `Yes: press ${b(o.library.make)} at the end of the parts library and describe its pins. Its figures are yours, not a datasheet's, and its card says so. Designs that use it carry a copy, so they open anywhere.`,
    },
    {
      q: "Can Vizio wire a part for me?",
      a: `Yes: select the part and press ${b(CONNECT.en.button)} on its card. Vizio picks pins that all twelve checks accept and shows you the wires first; nothing changes until you add them. When the part needs something more, such as a battery for a servo or a level shifter for a 5 V sensor, it offers to add that too. A pin it leaves comes with the reason.`,
    },
    {
      q: "Where can I look up how one part wires to one board?",
      a: `The ${b(WIRING.en.label)} (linked from ${b(u.topBar.tutorial)}) have a page for each part on each board, worked out by the same checks: a diagram, the wires pin by pin, what is left and why, and starter code. Each page also says whether anyone has built it on a real board: Vizio's checks are not a test on hardware. If you build one, ${b(FEEDBACK.en.builtIt)} on the page tells us how it went.`,
    },
    {
      q: "Can I see and wire the design as the real parts?",
      a: `Press ${b(PICTURE.en.toggle)} beside the zoom controls (${b(u.topBar.more)} on a phone). Each board and module is drawn from above, and you work there as on the diagram: drag a part to move it, drag from one pin to another to wire them, select something to see its card or delete it. ${b(PICTURE.en.turn)} (or the R key) turns the selected part, Shift with an arrow nudges it, and ${b(PICTURE.en.tidy)} lets Vizio lay the picture out again. The picture's places are its own; the diagram stays as you left it. A pin is on the part where the maker's documents say which pin is where; every other one is on a dashed pin list beside the part, never at a guessed place. ${b(u.exportMenu.export)} has the picture as a PNG and an SVG. ${b(PICTURE.en.viewBread)} at its foot shows the same parts on a breadboard: a board or module whose pin order the maker's documents give plugs into the holes, the rest lie beside it, and each wire is a jumper from a free hole of its pin's strip. It marks a strip that would join pins the design keeps apart, and a pin with no free hole left. The breadboard keeps its own places, and ${b(u.exportMenu.export)} has it as a PNG and an SVG too. ${b(PICTURE.en.run)} at its foot runs the simulated board right there, without opening the console: screens show what the code writes, LEDs light, servo horns and motor shafts turn. Its push buttons, limit switches, joysticks, knobs and a board's reset button work under the pointer (hold, drag, or turn the wheel), and pressing one while nothing runs starts it. With a part selected, Space or Enter presses its control and Page Up and Page Down turn it. None of this is in the exports.`,
    },
    {
      q: "Can I open a Wokwi project?",
      a: `Yes: press ${b(u.topBar.designs)}, then ${b(WOKWI.en.title)}, and choose the project's diagram.json or paste it. Vizio opens the parts it knows as a new design and lists everything it left out and why. The file is read in your browser and sent nowhere.`,
    },
    {
      q: "How can I practise finding wiring faults?",
      a: `${b(u.topBar.tutorial)} lists ${b(CHALLENGE_LEAD.en.helpTitle)}: twelve small robots, each wired with one fault that one of the checks finds. The warnings stay hidden while you look, and a hint is there when you want one. To make one of your own, open a design with a fault in it and choose ${b(CHALLENGE_LEAD.en.shareMenu)} in ${b(u.exportMenu.export)}: give it a title and, if you like, a hint, and send the link. Whoever opens it gets their own copy to mend, with the warnings hidden until they ask.`,
    },
    {
      q: "Why does the console say a part isn't simulated?",
      a: `Only ready parts are simulated: fix its warnings and give it power first. A part with no simulation yet says ${b(c.status.noModel)}`,
    },
    {
      q: "Can Vizio put the program on my board?",
      a: `Yes, on a Raspberry Pi Pico 2 or Pico W running MicroPython, from Chrome or Edge on a computer. In ${b(u.topBar.console)} press ${b(SERIAL.en.open)}, connect the board, then press ${b(SERIAL.en.upload.put)}. Vizio checks that the board runs MicroPython (and says how to install it if not), asks before writing to a different board, keeps any main.py already on it under a new name and tells you which, then writes the starter program as main.py and restarts the board, so it runs each time the board starts. ${b(SERIAL.en.upload.stop)} stops it.`,
    },
    {
      q: "Does Vizio work on a phone?",
      a: `Yes. ${b(u.topBar.parts)} opens the library. Tap a pin, then another, to wire them. Pinch to zoom and drag with one finger to pan. ${b(u.topBar.more)} holds the buttons that don't fit.`,
    },
    {
      q: "Where do the pin figures come from?",
      a: "From each part's datasheet: every voltage and current figure records where it was read. Where a figure is an estimate, Vizio marks it with a star. Your own parts' figures are the ones you entered.",
    },
    {
      q: "Can I lose my work?",
      a: `Clearing this site's data in your browser deletes its designs. Keep a ${b(u.exportMenu.backup)} of any design you care about.`,
    },
    {
      q: "What if I edit the same design in two tabs?",
      a: `Vizio notices, and offers ${b(u.conflict.load)} or ${b(u.conflict.keepCopy)}.`,
    },
  ],
};

const uz = UI.zh;
const cz = CONSOLE.zh;
const sz = STAGE.zh;
const oz = CUSTOM_PARTS.zh;
const az = PANEL.zh;
const apz = ASSISTANT_PANEL.zh;
const pz = pins("zh");
const firstTitleZh = tutorialListText("zh", "first-wiring").title;
const codeNamesZh = uz.pinSetupDialog.languageNames;

const zh: GuideMessages = {
  docTitle: "Vizio 使用指南",
  userGuide: "使用指南",
  openEditor: "打开编辑器",
  langSwitch: "EN",
  skip: "跳到指南正文",
  onThisPage: "本页内容",
  navLabel: "指南章节",
  backToTop: "回到顶部",
  partsRef: "元件资料库",
  title: "如何使用 Vizio",
  lede: "在动手之前规划机器人的接线。放置真实的主板和元件，连接它们真实的引脚，Vizio 会随时告诉你哪里不对。",
  intro: "不需要账号，也不需要安装。先从一块主板和一个元件开始，再慢慢添加其他部分。",
  sections: {
    "start-here": "从这里开始",
    "first-wiring": "第一次接线",
    "find-your-way": "认识界面",
    toolbar: "顶栏按钮一览",
    parts: "元件",
    "wire-it": "接线",
    warnings: "读懂警告",
    tables: "表格和电源预算",
    console: "控制台",
    "examples-tutorials": "示例和教程",
    "save-share-export": "保存、分享和导出",
    "present-record": "演示和录制",
    assistant: "助手",
    appearance: "外观和语言",
    keyboard: "键盘快捷键",
    questions: "常见问题",
  },
  start: {
    intro: "Vizio 是为机器人爱好者准备的。它知道每块主板和每个元件真实的引脚，所以它的警告、引脚表和元件清单都和你工作台上的实物一致。",
    rows: [
      { term: "需要什么", text: "电脑、平板或手机上的网页浏览器。不需要账号。" },
      { term: "设计存在哪里", text: "你的设计会随时保存在这台设备的这个浏览器里。除非你使用助手，否则不会上传任何内容。" },
      { term: "分享链接", text: "分享链接把整个设计装在链接本身里。打开链接的人只能查看，也可以保存为自己的副本。" },
      { term: "第一次打开", text: `Vizio 会打开一辆示例小车，并提供一个简短的教程。选择${b(uz.tutorial.noThanks)}，可以留下小车随意看看。` },
    ],
  },
  firstWiring: {
    intro: `下面就是第一个教程“${firstTitleZh}”的步骤：一块 ${board} 和一个 ${sensor}。`,
    steps: [
      { title: "新建设计", text: `第一次打开时显示的是示例。要从空白设计开始，请按${b(uz.topBar.designs)}，再按${b(uz.designs.newDesign)}。新设计会显示一个开始面板，上面有三个按钮：${b(uz.start.board)}、${b(uz.start.example)}和${b(uz.start.tutorial)}。` },
      { title: "添加主板", text: `在左侧的元件库中找到 ${board}，点击它。在搜索框里输入名称可以快速找到元件。在手机上，先按${b(uz.topBar.parts)}。` },
      { title: "添加传感器", text: `用同样的方法添加 ${sensor}。它用声波测量距离。` },
      {
        title: "连接电源",
        text: `从传感器的 ${pz.vcc} 引脚拖到主板的 ${pz.v5} 引脚。在手机上，先点按 ${pz.vcc}，再点按 ${pz.v5}。使用键盘时，聚焦一个引脚，按 ${k("Enter")}，再对另一个引脚做同样的操作。`,
      },
      { title: "连接信号导线", text: `把 ${pz.trig} 连接到 ${pz.d9}，把 ${pz.echo} 连接到 ${pz.d10}。` },
      {
        title: "阅读警告",
        text: `接线图左上角的标记显示 ${b(uz.warnings.badge(0, 1))}。按下它：传感器的 ${pz.gnd} 还没有连接。每条警告都会说明哪里不对、为什么，以及怎么解决。`,
      },
      {
        title: "解决它",
        text: `把传感器的 ${pz.gnd} 连接到主板上的一个 GND 引脚。标记变成${b(uz.warnings.badge(0, 0))}，两个元件都会发光：它们已经就绪。`,
      },
      { title: "照着引脚表接线", text: `接线图下方的${b(uz.panel.pinTable)}标签页列出了每一条导线，方便你在工作台上照着连接。` },
    ],
    tipTitle: "想让人带着做？",
    tip: `按顶栏上的问号${b(uz.topBar.tutorial)}，选择“${firstTitleZh}”。教程会在你操作时逐步检查。`,
  },
  areas: {
    intro: "编辑器分成六个区域。",
    topBar: "顶栏",
    selectionCard: "选中卡片",
    text: {
      topBar: `撤销和重做、缩放、你的设计、示例、分享、控制台、助手、教程、主题、语言和${b(uz.exportMenu.export)}。`,
      library: `所有元件按类别排列。点击元件即可添加，也可以按名称搜索。在手机上，用${b(uz.topBar.parts)}打开它。在宽窗口中，标题右侧的按钮可以把它隐藏起来，给接线图腾出空间；顶栏上的${b(uz.topBar.parts)}可以让它回来。`,
      diagram: "你的元件和导线。拖动元件可以移动它，拖动空白处可以平移，滚动鼠标滚轮或双指缩放可以缩放。",
      warnings: "接线图左上角的标记统计问题和待完成的事项。按下它可以查看列表。",
      card: `选中元件、引脚、导线或线缆，它的卡片会出现在接线图右上角，在手机上则出现在底部。元件的卡片上有它的名称、设置和导线，以及${b(uz.card.duplicate)}和${b(uz.card.delete)}。`,
      panel: `包含${b(uz.panel.pinTable)}、${b(uz.panel.partsList)}和${b(uz.panel.power)}标签页，放置主板后还有${b(cz.title)}和${b(uz.panel.sim3d)}。拖动顶部的把手可以调整高度；标签页右侧的箭头可以把它收起来。`,
    },
  },
  toolbar: {
    intro: "顶栏上的按钮，从左到右。把鼠标停在按钮上可以看到它的名称。开启的按钮会带底色。",
    narrow: `窗口宽度小于 760 像素时，${b(uz.topBar.showFlow)}以及从${b(uz.topBar.designs)}到语言的按钮都会移到${b(uz.topBar.more)}里，缩放改用双指。在手机上，${b(uz.topBar.redo)}也会移到那里。`,
    tools: {
      undo: "撤销上一次修改。",
      redo: "恢复刚刚撤销的修改。",
      zoomOut: "缩小接线图。",
      zoomLevel: "显示当前缩放比例。按下它可以回到 100%。",
      zoomIn: "放大接线图。",
      showFlow: "用移动的虚线显示电源和单向信号的流向。",
      fit: "让整个设计显示在视图中。",
      designs: "这台设备上的设计：打开、重命名或删除，新建设计，或导入备份。",
      examples: "现成的项目，打开后得到一份属于你自己的副本。",
      share: "复制一个只读链接，链接里包含整个设计。",
      console: "模拟主板和接在它上面的元件。",
      assistant: "用你自己的密钥，向 AI 询问你的设计。",
      tutorial: "选择一个动手教程。",
      theme: "浅色、深色或跟随系统。每按一次切换到下一个。",
      language: "在英文和简体中文之间切换。",
      export: "下载元件清单、引脚表、接线图、可打印摘要、备份或主板代码（引脚设置，或逐个试一试元件的入门程序）。",
      parts: "在手机上：打开元件库。",
      more: "在窄窗口中：放不下的按钮都在这里。",
    },
  },
  parts: {
    intro: [
      "在接线图上选中一个元件，就会打开它的卡片。卡片上有元件的说明、设置和导线。",
      "设置是真实元件本身就有的选项，比如主板怎么供电、跳线帽有没有插上。改动设置会改变元件的引脚，以及 Vizio 检查的内容。",
      "每个电压和电流数值都来自元件的数据手册。只是估算的数值会标明是估算。",
    ],
    all: (n) => `全部 ${n} 个元件，按元件库中的顺序排列。`,
    count: (n) => `${n} 个元件`,
    refIntro: "点按元件名称，可在",
    refLink: "元件资料库",
    refEnd: "中查看它的引脚、数据和资料链接。",
    ownTitle: "自制元件",
    own: [
      `Vizio 里没有你的模块时，在元件库末尾按${b(oz.library.make)}。给它起个名字，按印刷的顺序列出它的引脚：每个引脚填上标签、类型（GND（地）、电源输入、电源输出、信号输入、信号输出或电机接线端），以及你知道的电压和电流。留空的数值不会被检查；Vizio 不会替你填写。`,
      `元件保存在这台设备上，列在${b(oz.library.group)}下。像其他元件一样放置和连接它：警告、引脚表、元件清单和导出都会使用你填写的数值，它的卡片也会说明这些数值是手动填写的，不是取自数据手册。要修改它，按元件库里它旁边的铅笔，或卡片上的${b(oz.card.edit)}；当前打开的设计会用上新版本。`,
      "每个用到你的元件的设计都带着自己的一份副本，所以分享链接和 JSON 备份在任何设备上都能打开；从元件库删除这个元件，也不会改变你的设计。控制台不模拟自制元件，Vizio Lab 也还不能运行含有自制元件的设计。",
    ],
  },
  wire: {
    pinsTitle: "引脚和导线",
    pins: `从一个引脚拖到另一个引脚，就会添加一条导线。在触摸屏上，先点按一个引脚，再点按另一个；在你点按第二个之前，顶部会有一条提示显示第一个引脚。使用键盘时，在一个引脚上按 ${k("Enter")} 或 ${k("空格键")}，再在另一个引脚上按一次。按 ${k("Esc")} 取消正在连接的导线。`,
    typesIntro: "Vizio 根据导线连接的引脚决定它的类型。颜色和虚线样式都能表示类型。",
    types: {
      power: "传送电源：来自电池、稳压器或主板的电源引脚。",
      ground: "连接 GND（地）。",
      signal: "数据和控制：其余所有导线。",
    },
    portsTitle: "接口和线缆",
    ports: `有些元件带有接口，比如 USB-C 或摄像头接口。从一个接口拖到另一个接口，就会添加一条线缆。${uz.diagram.mixed}线缆的卡片会写出它是哪种线缆；插头不匹配时会有警告。`,
    moveTitle: "移动、选中和删除",
    move: `拖动元件可以移动它。点击元件、引脚、导线或线缆可以选中它。在触摸屏上，单指拖动是平移；元件选中后，单指拖动会移动它。按 ${k("Delete")} 或 ${k("Backspace")} 会删除选中的元件、导线或线缆，卡片上的${b(uz.card.delete)}也一样。删除元件时，它的导线和线缆也会一起删除。${b(uz.topBar.undo)}可以把任何东西找回来。`,
    flowTitle: uz.topBar.showFlow,
    flow: `${b(uz.topBar.showFlow)}用动画显示电源和单向信号沿导线的流向。Vizio 不能确定方向的导线保持不动。控制台运行时，由它的实时导线显示：只有波形和电机电流会移动，停着的电机的导线显示为断开，电源和地线保持静止。缩得很小或者移动的导线很多时，都保持静止。如果你的系统设置了减少动态效果，会改用静止的箭头表示方向。`,
    zoomTitle: "缩放和平移",
    zoom: `滚动鼠标滚轮、双指缩放或使用缩放按钮都可以缩放。${b(uz.topBar.fit)}会显示整个设计。拖动空白处可以平移。`,
  },
  warnings: {
    intro: "Vizio 会在你操作时检查设计。标记统计两种警告。",
    problem: "问题",
    problemText: "无法正常工作或可能损坏元件的情况，比如把 5 V 接到 3.3 V 引脚上。",
    todoText: "还没做完的事，比如元件的 GND（地）还没有连接。",
    paras: [
      `每条警告都会说明哪里不对、为什么，以及怎么解决。按下一条警告，接线图会指出它说的元件和导线。其中的“${uz.warnings.learnMore}”链接会打开下面表格里对应的检查。`,
      "一个错误只给一条警告，所以接错一条导线不会让列表塞满。",
      `警告从不阻止你编辑。${uz.warnings.footer}`,
    ],
    glowTitle: "就绪时的光晕",
    glow: `已连接、已供电、没有需要修改的地方的元件会在接线图上发光，它的卡片上写着${b(uz.card.ready)}控制台运行时，电机或激光雷达的图标会按它实际的速度转动，只在它转动时才动。如果你的系统设置了减少动态效果，就都保持静止。`,
    rulesTitle: "十二项检查",
    rulesIntro: "每条警告都来自下面的某一项检查。",
    kind: { problem: "问题", todo: uz.warnings.toFinish, both: `问题或${uz.warnings.toFinish}` },
    rules: {
      "motor-on-pin": { name: "电机接在引脚上", what: "电机直接接在主板引脚或主板自己的电源引脚上，或者驱动板的电机输出接到了信号引脚、GND、电源或同一通道的另一个输出上。电机需要驱动板。" },
      "voltage-mismatch": { name: "信号电压", what: "信号电压对它连到的引脚来说太高，比如把 5 V 接进 3.3 V 引脚；或者高电平太低，输入端读不出高电平。" },
      "power-wrong-place": { name: "电源接错地方", what: "电源接到了 GND（地）上（短路）、信号引脚上、电压过高或过低的电源引脚上，或者另一个电压不同的电源上；直流电机的供电电压远高于它的额定电压；或者 ESP32 主板同时用两种方式供电。" },
      "too-much-current": { name: "电流过大", what: "元件需要的电流超过了电源能提供的电流，或者电池带不动它供电的全部元件，或者几个电机共用一个驱动通道，需要的电流超过了这个通道能提供的电流。" },
      "missing-ground": { name: "缺少共地", what: "两个元件用信号导线连接，或者一个给另一个供电，但它们的 GND（地）没有连在一起。" },
      "outputs-fighting": { name: "输出互相冲突", what: "两个元件的输出端连在了一起，同一条 I²C 总线上的两个元件地址相同，或者同一条 SPI 总线上的元件会被同时选中。" },
      unfinished: { name: "元件未接完", what: "元件还缺少需要连接的引脚，或者需要供电却没有电源，或者电池只接了正极。" },
      "pin-capability": { name: "引脚类型不对", what: "主板引脚做不到元件需要的事，比如舵机需要 PWM、需要主板固定的 I²C 引脚、或者要从仅输入的引脚输出；接到了主板自己保留的引脚；或者按钮输入悬空。" },
      "plug-fit": { name: "插头不匹配", what: "线缆两端的接口用的不是同一种插头，线缆连接了两个电源输入，或者连到了为其他主板设计的配件。" },
      "short-runtime": { name: "电池续航太短", what: "按设计的典型耗电，电池用不到半小时。" },
      "switch-same-side": { name: "开关只接了一侧", what: "按钮只接在内部相连的两个脚上，按下去什么也不会改变。" },
      "switch-short": { name: "开关会造成短路", what: "开关按下或切换时，会把电源接到 GND（地），或者把两个电压不同的电源接在一起。" },
    },
  },
  tables: {
    intro: "底部面板的标签页把接线图变成清单。",
    pinTable: `每一条导线，从引脚到引脚，并标出类型：在工作台上照着连接的清单。下方的${b(uz.pinTable.freePins)}列出每块主板没用到的引脚。选中一行，接线图上对应的导线也会被选中。`,
    partsList: `每个元件、数量、大致价格和购买链接。价格可以在${b(uz.partsList.usd)}和${b(uz.partsList.cny)}之间切换，购买链接可以在${b(uz.partsList.jd)}和${b(uz.partsList.taobao)}之间切换。直接改写价格，就会只改这个设计里的价格；${b(uz.partsList.reset)}可以恢复原价。`,
    power: "每个电源一栏：每个负载的典型电流和峰值电流、电源能提供多少电流，以及电池能用多久。星号表示估算值。",
  },
  console: {
    intro: `放置主板后，底部面板会出现${b(cz.title)}标签页，顶栏的${b(uz.topBar.console)}按钮也能打开它。它运行一块模拟主板，以及接在它上面的元件，并会自动运行这个设计的入门程序，替你逐行输入，让元件动起来、读取传感器。输入任何内容，或按${b(AUTOPLAY.zh.stop)}，就由你来操作。`,
    rows: [
      { term: cz.devices, text: "控制台旁边的列表会说明每个已连接的元件是否在模拟中，以及没有模拟的原因。只有就绪的元件才会被模拟。" },
      { term: "旋钮和开关", text: `设置元件感知到的情况，比如${b(cz.knob.distance)}、${b(cz.knob.temperature)}或${b(cz.knob.pressed)}，然后看代码如何反应。` },
      { term: "Arduino 和 ESP32 主板", text: "串口监视器运行一段为你所接元件写的程序。输入 help 可以查看它的命令。" },
      {
        term: "Raspberry Pi Pico 2 和 Raspberry Pi Pico W",
        text: `MicroPython 命令行。${b(cz.real)}在你的浏览器里运行真实的 MicroPython，并带有一个${b(cz.program)}框，用来写较长的代码；${b(cz.scripted)}是更轻便的替代方式。`,
      },
      { term: "Raspberry Pi 5、Raspberry Pi 4 和 RDK 主板", text: "Python 命令行：Raspberry Pi 5 和 Raspberry Pi 4 上用 gpiozero，RDK 主板上用 Hobot.GPIO。" },
      { term: cz.showCode, text: "在脚本模拟控制台中：显示模拟主板运行的程序。" },
      {
        term: uz.panel.sim3d,
        text: `控制台旁边的标签页。给 STS3215 总线舵机设置总线 ID 1 到 6，它就会把它们显示成一条机械臂 SO-ARM100，随控制台转动舵机而运动，物理由 MuJoCo 计算，旁边还有一个可以推动的方块。这只是演示你的代码会做什么，并不是对你的机械臂的测量。没有机械臂时它打开${b(BENCH.zh.scenes.bench)}：你的元件以 3D 摆在桌面上，屏幕显示控制台程序写出的内容，LED 会亮，按钮、开关、旋钮和摇杆都可以用鼠标操作（选中的元件也可以用空格键和 Page Up/Page Down）。${b(uz.panel.larger)}可以把面板调到最高。`,
      },
    ],
    labTitle: "Vizio Lab",
    lab: `Vizio Lab 用 Docker 在你自己的电脑上运行这块主板，并提供真实的终端：Raspberry Pi 5、Raspberry Pi 4 和 RDK 主板是 Linux，Arduino Uno、Arduino Nano、Arduino Mega 2560 Rev3 和三块 ESP32 主板是 Arduino 的工具，Raspberry Pi Pico 2 和 Raspberry Pi Pico W 是 MicroPython。把控制台切换到${b(cz.lab.lab)}，它就会显示启动它的命令。`,
  },
  examples: {
    examplesTitle: uz.topBar.examples,
    examplesIntro: `现成的项目，每个都已经接好线，没有警告。按顶栏上的${b(uz.topBar.examples)}即可打开；打开后会得到一份属于你自己的副本，可以随意修改。`,
    tutorialsTitle: uz.tutorials.title,
    tutorialsIntro: `按顶栏上的问号${b(uz.topBar.tutorial)}，选择一个教程。每个教程都会逐步检查你的接线。查看分享的设计时不能使用教程。`,
  },
  save: {
    saving: "保存",
    savingText: `Vizio 会在你操作时随时保存，存在这台设备的这个浏览器里；顶栏会显示${b(uz.topBar.saved)}。其他浏览器或设备看不到它。`,
    designsText: `这台设备上的设计。可以打开、重命名或删除，${b(uz.designs.newDesign)}，或者用${b(uz.designs.importJson)}从备份中恢复。`,
    shareText: `复制一个包含整个设计的链接；没有服务器保存副本。链接以只读方式打开，查看的人按${b(uz.banner.makeCopy)}就可以修改。你之后的修改不会出现在已经发出的链接里。`,
    exportIntro: "查看分享的设计时也可以导出。导出的文件使用你选择的语言，接线图始终以浅色主题绘制。",
    exportItems: {
      partsList: "元件、每种的数量、价格和购买链接组成的表格。",
      pinTable: "列出每一条导线的表格。",
      diagramPng: "接线图的图片。",
      diagramSvg: "接线图的矢量图，放大多少都清晰。",
      kicad: "把设计导出为 KiCad 原理图，适用于 KiCad 8 及以上版本：每个元件是一个方框，引脚名称与元件上印的一致，网络标签按 Vizio 的网络把引脚连起来。引脚编号是 Vizio 自己的引脚名，不是封装焊盘编号，所以给元件指定封装时，请对照数据手册逐个检查引脚。",
      summary: "用于打印的页面：接线图、引脚表、空闲引脚、元件清单和警告。",
      backup: `把整个设计保存为一个文件。在任何设备上用${b(uz.topBar.designs)}里的${b(uz.designs.importJson)}都能重新打开它。`,
      embed: "一行 HTML，可以放进博客文章或课程页面。设计会在那里显示为一张不能修改的图，附带检查结果和一个在 Vizio 中打开它的链接。和分享链接一样，它包含整个设计。",
      pinSetup: `设置主板引脚的起步代码，可以是${listZh([codeNamesZh.arduino, codeNamesZh.micropython, codeNamesZh.gpiozero, codeNamesZh.hobot], "或")}。`,
      credit: "一个开关，默认开启，并记在这台设备上。开启时，PNG 和 SVG 接线图的底部会有设计名称、一行“使用 Vizio 制作”，以及一个能以只读方式打开这个设计的二维码。设计太大、做不出能扫出来的二维码时，就不放二维码。",
    },
  },
  assistant: {
    intro: `${b(uz.topBar.assistant)}（或按 A 键）会打开一张浮在工作区上方的卡片；拖动标题栏可以移动它，也可以把它收起到只剩标题栏。描述一个机器人，它就会搭建出来；让它修改或修复，它就会动手。它读取元件、接线、警告和电源预算，并在草稿上修改：开启${b(apz.previewSwitch)}时（每次打开页面都是开启的），你会看到草稿修改前后的样子、将要改动的内容以及修改前后的警告；在你按下${b(apz.apply)}之前，设计不会改变。每次回复都是一步撤销：用${b(apz.undoThis)}或“撤销”就能还原。`,
    rows: [
      { term: "你自己的密钥", text: "选择一个服务商，粘贴你从那里获得的密钥。Vizio 自己没有密钥，也没有服务器。“测试连接”会告诉你这个模型能否调用工具；不能调用工具的模型会一次给出整个方案（单次模式）。" },
      { term: "数据去了哪里", text: "你的设计、你的消息以及你附上的文档文字，会带着你的密钥，从你的浏览器直接发送给那个服务商。密钥不会发送到其他任何地方。" },
      { term: az.remember, text: `默认关闭：密钥只在页面打开期间有效。开启后，密钥会保存在这个浏览器里，直到你按${b(az.forgetKey)}。` },
      { term: uz.warnings.fixWith, text: `在一条警告上：助手会修复这条警告，草稿总会先给你看，并说明修复的结果。${b(uz.warnings.ask)}则是向它提问。` },
      { term: apz.conversations, text: "每段对话都会和它所讲的设计一起保存在这个浏览器里，可以搜索、重新打开或删除。打开另一个设计会开始新的对话。" },
    ],
    note: "Vizio 的其他功能都不需要助手。助手也可能出错；Vizio 自己的警告来自元件的数据手册。用量一行里的价格只是估算，以服务商的账单为准。",
  },
  present: {
    intro: `接线图上方、缩放控件旁边的三个按钮，用来把你的设计展示给别人看。窗口宽度不足 760 像素时，它们在${b(uz.topBar.more)}里。`,
    rows: [
      {
        term: sz.present.start,
        text: `只显示接线图，浏览器允许时会进入全屏。演示期间不能修改设计。底部的控制条可以逐个查看元件，每个元件都带着它的卡片；鼠标不动时控制条会淡出，一动就回来。按 ${k("Esc")} 或${b(sz.present.exit)}结束演示。`,
      },
      {
        term: sz.present.pointer,
        text: "在演示的控制条上：鼠标下方出现一个醒目的光点，每次点击出现一个光圈，方便观众跟上你的讲解。",
      },
      {
        term: sz.present.copyLink,
        text: "在演示的控制条上：复制一个分享链接，打开后直接以演示视图显示这个设计。和其他分享链接一样，打开它的人只能查看。",
      },
      {
        term: sz.record.start,
        text: "把这个标签页录制成视频。浏览器会询问要共享的内容，请选择这个标签页。你可以同时录制麦克风，也可以以演示视图开始。录制时按钮会变成计时器；按下它停止，然后保存或分享视频。视频在你的浏览器里生成，不会上传任何内容。录制满 30 分钟会自动停止。",
      },
      {
        term: sz.fullscreen.enter,
        text: `让 Vizio 占满整个屏幕。再按一次按钮，或按 ${k("Esc")}，即可退出。`,
      },
    ],
    note: `只有浏览器支持时才会显示${b(sz.record.start)}和${b(sz.fullscreen.enter)}。手机上的浏览器无法录制自己的标签页。`,
  },
  appearance: {
    paras: [
      `顶栏上的主题按钮依次切换${b(uz.topBar.themeChoices.light)}、${b(uz.topBar.themeChoices.dark)}和${b(uz.topBar.themeChoices.system)}；它的图标显示当前的选择。在窄窗口中，这三项在${b(uz.topBar.more)}里。`,
      "语言按钮在英文和简体中文之间切换，它的名字用的是它要切换到的语言。元件名称和引脚标签保持元件上印的样子，你输入的名称也保持你输入的样子。",
      "这两项选择都会记在这个浏览器里。本指南顶部的按钮改的也是同样的选择。",
    ],
  },
  keyboard: {
    intro: "在输入框里打字时，快捷键不起作用。在 Mac 上，也可以用 ⌘ Z 和 Shift ⌘ Z。",
    shortcuts: [
      { keys: [["Ctrl", "Z"]], text: "撤销。" },
      { keys: [["Shift", "Ctrl", "Z"], ["Ctrl", "Y"]], text: "重做。" },
      { keys: [["Delete"], ["Backspace"]], text: "删除选中的元件、导线或线缆。" },
      { keys: [["Esc"]], text: "取消正在连接的导线或线缆，或正在进行的拖动。关闭菜单、警告列表或元件库抽屉。" },
      { keys: [["Tab"]], text: "在元件、引脚、接口和控件之间移动。每个元件的引脚算一站。" },
      { keys: [["Enter"], ["空格键"]], text: "在引脚或接口上：开始连接导线或线缆；在另一个上再按一次即完成。在元件名称上：选中元件并转到它的卡片。" },
      { keys: [["←"], ["→"], ["↑"], ["↓"], ["Home"], ["End"]], text: "在引脚上：在这个元件的引脚之间移动。" },
      { keys: [["↑"], ["↓"], ["Home"], ["End"]], text: "在导出菜单或更多菜单中：在各项之间移动。" },
      { keys: [["←"], ["→"], ["Home"], ["End"]], text: `在底部面板的标签页上：在标签页之间移动。按 ${k("Enter")} 或 ${k("空格键")} 打开。` },
      { keys: [["↑"], ["↓"]], text: "在底部面板的把手上：调高或调低面板。双击把手调到最高，再双击还原。" },
      { keys: [["Enter"], ["Esc"]], text: `在名称输入框中：${k("Enter")} 保留新名称，${k("Esc")} 恢复原来的名称。` },
      { keys: [["Enter"], ["↑"], ["↓"]], text: `在控制台中：${k("Enter")} 运行一行，${k("↑")} 和 ${k("↓")} 调出之前输入的行。` },
      { keys: [["←"], ["→"], ["Page Up"], ["Page Down"], ["Home"], ["End"]], text: `在演示视图中：上一个或下一个元件（翻页笔的按键也可以）、整个设计、最后一个元件。按 ${k("Esc")} 结束演示。` },
    ],
  },
  questions: [
    {
      q: "我的设计会被上传吗？",
      a: "不会。设计保存在这台设备的这个浏览器里。只有在你分享链接（设计就装在链接里）或询问助手（设计会发送给你选择的服务商）时，设计才会离开这里。",
    },
    {
      q: "怎样把设计转到另一台设备上？",
      a: `导出${b(uz.exportMenu.backup)}，在另一台设备上用${b(uz.topBar.designs)}里的${b(uz.designs.importJson)}打开它。也可以在那台设备上打开分享链接，再按${b(uz.banner.makeCopy)}。`,
    },
    {
      q: "为什么元件不发光？",
      a: "元件要已连接、已供电，而且没有任何问题或待完成的警告提到它，才会发光。打开警告标记：剩下的警告会告诉你该做什么。",
    },
    {
      q: "我能添加自己的元件吗？",
      a: `可以：在元件库末尾按${b(oz.library.make)}，描述它的引脚。它的数值是你填写的，不是取自数据手册，它的卡片也会这样说明。用到它的设计都带着一份副本，所以在哪里都能打开。`,
    },
    {
      q: "Vizio 能帮我连接元件吗？",
      a: `能：选中元件，在它的卡片上按${b(CONNECT.zh.button)}。Vizio 会挑选全部十二项检查都接受的引脚，并先把要加的导线给你看；你确认添加之前，设计不会改变。如果元件还需要别的东西，比如舵机的电池，或 5 V 传感器的电平转换器，它也会提出一并添加。它没有连接的引脚都会说明原因。`,
    },
    {
      q: "在哪里能查到某个元件怎样接到某块主板？",
      a: `${b(WIRING.zh.label)}（${b(uz.topBar.tutorial)}里有链接）为每个元件接到每块主板各准备了一页，由同一套检查计算得出：接线图、逐个引脚的导线、还剩什么和原因，以及起步代码。每一页还会说明是否有人在真实主板上搭建过：Vizio 的检查并不是在硬件上的测试。如果你按某一页搭建了，可以用页面上的${b(FEEDBACK.zh.builtIt)}告诉我们结果。`,
    },
    {
      q: "能用真实元件的样子查看和接线吗？",
      a: `按缩放控件旁边的${b(PICTURE.zh.toggle)}（手机上在${b(uz.topBar.more)}里）。每块主板和模块都按俯视图绘制，操作和接线图一样：拖动元件来移动它，从一个引脚拖到另一个引脚来接线，选中后可以查看卡片或删除。${b(PICTURE.zh.turn)}（或 R 键）旋转选中的元件，Shift 加方向键微调位置，${b(PICTURE.zh.tidy)}让 Vizio 重新排布。实物图有自己的布局，接线图保持不变。厂商文档说明了位置的引脚画在元件上；其他引脚列在元件旁边虚线框的引脚列表里，绝不猜测位置。${b(uz.exportMenu.export)}里可以把实物图导出为 PNG 和 SVG。底部的${b(PICTURE.zh.viewBread)}把同样的元件画在面包板上：厂商文档给出了引脚顺序的主板或模块插在孔里，其他元件放在旁边，每条导线都是一条跳线，从它的引脚所在那一列的空孔接出。一列孔会把设计里分开的引脚连在一起时，或者某个引脚那一列已经没有空孔时，都会标出来。面包板有自己的布局，${b(uz.exportMenu.export)}里也可以把它导出为 PNG 和 SVG。底部的${b(PICTURE.zh.run)}直接在这里运行模拟主板，不用打开控制台：屏幕显示代码写的内容，LED 会亮，舵机摇臂和电机轴会转。按钮、限位开关、摇杆、旋钮和主板的复位按钮都可以用指针操作（按住、拖动或滚动滚轮）；没有运行时按下其中一个，就会开始运行。选中一个元件后，空格键或回车键按下它的控件，向上翻页键和向下翻页键旋转它。这些都不会出现在导出的文件里。`,
    },
    {
      q: "能打开 Wokwi 项目吗？",
      a: `能：按${b(uz.topBar.designs)}，再按${b(WOKWI.zh.title)}，选择项目的 diagram.json 文件或粘贴它的内容。Vizio 会把它认识的元件作为一个新设计打开，并列出所有没有带进来的内容和原因。文件只在你的浏览器里读取，不会发送到任何地方。`,
    },
    {
      q: "怎样练习查找接线故障？",
      a: `${b(uz.topBar.tutorial)}里有${b(CHALLENGE_LEAD.zh.helpTitle)}：十二个小机器人，每个都有一处故障，由其中一项检查发现。查找时警告会隐藏起来，需要时可以要提示。想自己出题，就打开一个有故障的设计，在${b(uz.exportMenu.export)}里选${b(CHALLENGE_LEAD.zh.shareMenu)}：写一个标题，愿意的话再写一条提示，然后把链接发出去。打开链接的人会得到一份自己的副本来修，警告会一直隐藏，直到他们要求查看。`,
    },
    {
      q: "为什么控制台说某个元件没有模拟？",
      a: `只有就绪的元件才会被模拟：先解决它的警告，并给它供电。还没有模拟的元件会显示${b(cz.status.noModel)}`,
    },
    {
      q: "Vizio 能把程序写到我的主板上吗？",
      a: `可以，适用于运行 MicroPython 的 Raspberry Pi Pico 2 或 Raspberry Pi Pico W，需要在电脑上使用 Chrome 或 Edge。在${b(uz.topBar.console)}里按${b(SERIAL.zh.open)}，连接主板，再按${b(SERIAL.zh.upload.put)}。Vizio 会先检查主板是否运行 MicroPython（没有的话会说明怎样安装），写入另一种主板之前会先问你，把主板上已有的 main.py 改名保存并告诉你新名字，然后把入门程序写成 main.py 并重启主板，之后主板每次启动都会运行它。按${b(SERIAL.zh.upload.stop)}可以停止它。`,
    },
    {
      q: "Vizio 能在手机上用吗？",
      a: `能。用${b(uz.topBar.parts)}打开元件库。先点按一个引脚，再点按另一个，就能连接它们。双指缩放，单指拖动平移。放不下的按钮都在${b(uz.topBar.more)}里。`,
    },
    {
      q: "引脚的数值从哪里来？",
      a: "来自每个元件的数据手册：每个电压和电流数值都记录了出处。估算的数值，Vizio 会用星号标出。自制元件的数值就是你填写的数值。",
    },
    {
      q: "我的作品会丢失吗？",
      a: `在浏览器里清除这个网站的数据，会删除它保存的设计。重要的设计请保存一份${b(uz.exportMenu.backup)}。`,
    },
    {
      q: "如果在两个标签页里编辑同一个设计会怎样？",
      a: `Vizio 会发现，并让你选择${b(uz.conflict.load)}或${b(uz.conflict.keepCopy)}。`,
    },
  ],
};

export const GUIDE: Record<Lang, GuideMessages> = { en, zh };
